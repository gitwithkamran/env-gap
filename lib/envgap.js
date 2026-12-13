'use strict';
// env-gap core: compare a .env file with its template (.env.example) without ever exposing values.

const KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const PLACEHOLDER = /^(changeme|change_me|change-me|todo|tbd|xxx+|your[_-].*|<.*>|replace[_-]?me|example|placeholder|secret|password)$/i;

// Parse dotenv text into entries. Values are kept only to classify them
// (empty / placeholder / set); callers never print them.
function parse(text) {
  const entries = []; const problems = [];
  const lines = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const line = raw.trim(); const n = i + 1;
    if (line === '' || line.startsWith('#')) continue;
    const body = line.replace(/^export\s+/, '');
    const eq = body.indexOf('=');
    if (eq === -1) { problems.push({ rule: 'invalid-line', line: n, key: null, message: 'No "=" on this line' }); continue; }
    const key = body.slice(0, eq).trim();
    if (!KEY.test(key)) { problems.push({ rule: 'invalid-key', line: n, key: null, message: 'Key has spaces or characters that are not allowed' }); continue; }
    let value = body.slice(eq + 1).trim();
    const q = value[0];
    if (q === '"' || q === "'" || q === '`') {
      // Quoted value, possibly spanning several lines.
      let rest = value.slice(1); let end = closing(rest, q); const start = n;
      while (end === -1 && i + 1 < lines.length) { i++; rest += '\n' + lines[i]; end = closing(rest, q); }
      if (end === -1) { problems.push({ rule: 'unclosed-quote', line: start, key, message: `Value starts with ${q} but the quote never closes` }); value = rest; }
      else value = rest.slice(0, end);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    entries.push({ key, value, line: n });
  }
  return { entries, problems };
}

function closing(s, q) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && q === '"') { i++; continue; }
    if (s[i] === q) return i;
  }
  return -1;
}

function state(value) {
  if (value === '') return 'empty';
  if (PLACEHOLDER.test(value)) return 'placeholder';
  return 'set';
}

// Compare the template with the real file.
function compare(templateText, envText, options) {
  const o = Object.assign({ allowExtra: false, allowEmpty: [] }, options);
  const t = parse(templateText); const e = parse(envText);
  const problems = [];
  const add = (file, rule, severity, key, line, message) => problems.push({ file, rule, severity, key, line, message });
  t.problems.forEach((p) => add('template', p.rule, 'error', p.key, p.line, p.message));
  e.problems.forEach((p) => add('env', p.rule, 'error', p.key, p.line, p.message));

  const seen = (list, file) => {
    const map = new Map();
    for (const x of list) {
      if (map.has(x.key)) add(file, 'duplicate', 'warning', x.key, x.line, `Defined again (first on line ${map.get(x.key).line}); the last one wins`);
      map.set(x.key, x);
    }
    return map;
  };
  const tm = seen(t.entries, 'template'); const em = seen(e.entries, 'env');

  for (const [key, x] of tm) {
    if (!em.has(key)) { add('template', 'missing', 'error', key, x.line, 'In the template but not in the env file'); continue; }
    const s = state(em.get(key).value);
    // An empty value is fine when the template leaves it empty too (optional setting).
    const optional = state(x.value) === 'empty' || o.allowEmpty.includes(key);
    if (s === 'empty' && !optional) add('env', 'empty', 'error', key, em.get(key).line, 'Has no value');
    if (s === 'placeholder') add('env', 'placeholder', 'warning', key, em.get(key).line, 'Still holds a placeholder value');
  }
  for (const [key, x] of em) {
    if (!tm.has(key)) add('env', 'extra', o.allowExtra ? 'info' : 'warning', key, x.line, 'In the env file but not in the template');
  }
  // A template should not carry real-looking secrets.
  for (const [key, x] of tm) {
    if (looksSecret(key, x.value)) add('template', 'secret-in-template', 'warning', key, x.line, 'Template value looks like a real secret; templates get committed');
  }
  const order = { error: 0, warning: 1, info: 2 };
  problems.sort((a, b) => order[a.severity] - order[b.severity] || a.key?.localeCompare(b.key ?? '') || 0);
  return { templateKeys: tm.size, envKeys: em.size, problems };
}

function looksSecret(key, value) {
  if (state(value) !== 'set') return false;
  if (!/(secret|token|password|passwd|api[_-]?key|private[_-]?key|credential)/i.test(key)) return false;
  if (value.length < 16) return false;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((r) => r.test(value)).length;
  return classes >= 2 && !/\s/.test(value);
}

module.exports = { parse, compare, state, looksSecret };
