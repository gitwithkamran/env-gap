'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parse, compare, state, looksSecret } = require('../lib/envgap.js');

const rules = (r) => r.problems.map((p) => `${p.rule}:${p.key}`);

test('parses plain, quoted, export and commented lines', () => {
  const { entries, problems } = parse('# note\nA=1\nexport B = two words # trailing\nC="x # not a comment"\nD=\'single\'\n\nE=\n');
  assert.deepStrictEqual(problems, []);
  assert.deepStrictEqual(entries.map((e) => [e.key, e.value]), [['A', '1'], ['B', 'two words'], ['C', 'x # not a comment'], ['D', 'single'], ['E', '']]);
});

test('handles BOM, CRLF and multi-line quoted values', () => {
  const { entries, problems } = parse('﻿A=1\r\nKEY="line one\r\nline two"\r\nB=2\r\n');
  assert.deepStrictEqual(problems, []);
  assert.deepStrictEqual(entries.map((e) => e.key), ['A', 'KEY', 'B']);
  assert.strictEqual(entries[1].value, 'line one\nline two');
});

test('reports lines it cannot read, with line numbers', () => {
  const { entries, problems } = parse('GOOD=1\njust words\nBAD KEY=2\nOPEN="never closed\n');
  assert.deepStrictEqual(entries.map((e) => e.key), ['GOOD', 'OPEN']);
  assert.deepStrictEqual(problems.map((p) => [p.rule, p.line]), [['invalid-line', 2], ['invalid-key', 3], ['unclosed-quote', 4]]);
});

test('classifies values', () => {
  assert.strictEqual(state(''), 'empty');
  for (const v of ['changeme', 'your_api_key', '<token>', 'TODO', 'xxxx']) assert.strictEqual(state(v), 'placeholder', v);
  assert.strictEqual(state('postgres://localhost/db'), 'set');
});

test('finds missing, empty, placeholder, extra and duplicate keys', () => {
  const r = compare('DB_URL=\nAPI_KEY=your_api_key\nPORT=3000\nOPTIONAL=\n', 'PORT=\nAPI_KEY=changeme\nAPI_KEY=changeme\nDEBUG=1\nOPTIONAL=\n');
  assert.deepStrictEqual(rules(r).sort(), ['duplicate:API_KEY', 'empty:PORT', 'extra:DEBUG', 'missing:DB_URL', 'placeholder:API_KEY'].sort());
  assert.strictEqual(r.problems[0].severity, 'error');
});

test('an empty value is allowed when the template leaves it empty', () => {
  assert.deepStrictEqual(compare('SENTRY_DSN=\n', 'SENTRY_DSN=\n').problems, []);
});

test('--allow-empty and --allow-extra relax the rules', () => {
  const r = compare('PORT=3000\n', 'PORT=\nDEBUG=1\n', { allowEmpty: ['PORT'], allowExtra: true });
  assert.deepStrictEqual(r.problems.map((p) => [p.rule, p.severity]), [['extra', 'info']]);
});

test('a matching pair is clean', () => {
  const r = compare('A=\nB=example\n', 'B=real value\nA=something\n');
  assert.deepStrictEqual(r.problems, []);
  assert.deepStrictEqual([r.templateKeys, r.envKeys], [2, 2]);
});

test('warns when the template holds a real-looking secret', () => {
  assert.ok(looksSecret('STRIPE_SECRET_KEY', 'sk_live_51Hx9aBcD3fGh1JkL'));
  assert.ok(!looksSecret('STRIPE_SECRET_KEY', 'your_api_key'));
  assert.ok(!looksSecret('APP_NAME', 'sk_live_51Hx9aBcD3fGh1JkL'));
  assert.ok(rules(compare('API_TOKEN=Ab12Cd34Ef56Gh78Ij90\n', 'API_TOKEN=Zz99Yy88Xx77Ww66Vv55\n')).includes('secret-in-template:API_TOKEN'));
});

test('no report ever contains a value', () => {
  const secret = 'Sup3rS3cretValue123456';
  const r = compare(`TOKEN=${secret}\nA=\n`, `TOKEN=${secret}\nTOKEN=${secret}\nEXTRA=${secret}\n`);
  assert.ok(r.problems.length >= 3);
  assert.ok(!JSON.stringify(r).includes(secret));
});

test('command line: defaults, exit codes, --json, --strict and no values in output', () => {
  const bin = path.join(__dirname, '..', 'bin', 'env-gap.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'envgap-'));
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8' });
  fs.writeFileSync(path.join(dir, '.env.example'), 'DB_URL=\nPORT=3000\n');
  assert.strictEqual(run([]).status, 2, 'missing .env is a usage error');
  fs.writeFileSync(path.join(dir, '.env'), 'PORT=8080\nLEAKME=hunter2hunter2\n');
  const bad = run([]);
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /missing\s+DB_URL/);
  assert.ok(!bad.stdout.includes('hunter2') && !bad.stdout.includes('8080'));
  const json = JSON.parse(run(['--json']).stdout);
  assert.strictEqual(json.ok, false);
  fs.writeFileSync(path.join(dir, '.env'), 'PORT=8080\nDB_URL=postgres://x\nEXTRA=1\n');
  assert.strictEqual(run([]).status, 0, 'warnings alone pass');
  assert.strictEqual(run(['--strict']).status, 1, 'warnings fail with --strict');
  assert.strictEqual(run(['--strict', '--allow-extra']).status, 0);
  assert.strictEqual(run(['.env.example', '.env', 'third']).status, 2);
  assert.strictEqual(run(['--allow-empty']).status, 2);
  assert.match(run(['--help']).stdout, /Usage/);
  fs.rmSync(dir, { recursive: true, force: true });
});
