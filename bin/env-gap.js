#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { compare } = require('../lib/envgap.js');

const HELP = `env-gap: compare a .env file with its template. Values are never printed.

Usage:
  env-gap [template] [env] [options]      defaults: .env.example .env

Options:
  --allow-extra          keys only in the env file are notes, not warnings
  --allow-empty <keys>   comma-separated keys that may be empty
  --strict               warnings also fail the run
  --json                 print the report as JSON
  -h, --help             show this help

Exit code: 0 ok, 1 problems found, 2 bad usage or unreadable file.`;

function main(argv) {
  const files = []; const opt = {}; const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { console.log(HELP); return 0; }
    if (a === '--allow-extra') { opt.allowExtra = true; continue; }
    if (a === '--strict' || a === '--json') { flags[a.slice(2)] = true; continue; }
    if (a === '--allow-empty') {
      const v = argv[++i];
      if (!v || v.startsWith('-')) { console.error('--allow-empty needs a comma-separated list of keys'); return 2; }
      opt.allowEmpty = v.split(',').map((s) => s.trim()).filter(Boolean); continue;
    }
    if (a.startsWith('-')) { console.error(`Unknown option ${a}\n\n${HELP}`); return 2; }
    files.push(a);
  }
  if (files.length > 2) { console.error(HELP); return 2; }
  const template = files[0] || '.env.example'; const env = files[1] || '.env';
  let t, e;
  try { t = fs.readFileSync(template, 'utf8'); } catch (err) { console.error(`${template}: cannot read (${err.code || err.message})`); return 2; }
  try { e = fs.readFileSync(env, 'utf8'); } catch (err) { console.error(`${env}: cannot read (${err.code || err.message})`); return 2; }
  const r = compare(t, e, opt);
  const n = (s) => r.problems.filter((p) => p.severity === s).length;
  const failed = n('error') > 0 || (flags.strict && n('warning') > 0);
  if (flags.json) { console.log(JSON.stringify({ template, env, ...r, ok: !failed }, null, 2)); return failed ? 1 : 0; }
  console.log(`${env} against ${template}: ${r.envKeys} keys against ${r.templateKeys}, ${n('error')} errors, ${n('warning')} warnings, ${n('info')} notes`);
  for (const p of r.problems) {
    const where = `${p.file === 'template' ? template : env}:${p.line}`;
    console.log(`  ${p.severity.padEnd(7)} ${p.rule.padEnd(18)} ${(p.key || '-').padEnd(24)} ${where}  ${p.message}`);
  }
  return failed ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
