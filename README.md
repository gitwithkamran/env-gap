# env-gap

Compare a `.env` file with its template (`.env.example`) and list what is missing, empty or left as a placeholder. Values are never printed, so the report is safe to paste into an issue or a CI log. No dependencies, works offline, Node 18+.

```
$ env-gap
.env against .env.example: 4 keys against 4, 1 errors, 3 warnings, 0 notes
  error   missing            DATABASE_URL             .env.example:1  In the template but not in the env file
  warning extra              DEBUG                    .env:3  In the env file but not in the template
  warning duplicate          PORT                     .env:5  Defined again (first on line 1); the last one wins
  warning placeholder        STRIPE_SECRET_KEY        .env:2  Still holds a placeholder value
```

The usual story: someone adds a setting, updates `.env.example`, and a teammate's app fails at runtime because their `.env` never got the new key. `env-gap` catches that before the app starts.

## Install

```
git clone https://github.com/gitwithkamran/env-gap
cd env-gap
node bin/env-gap.js path/to/.env.example path/to/.env
```

Or `npm link`, then run `env-gap` inside any project; with no arguments it compares `.env.example` with `.env` in the current folder. It is not published to npm.

## What it reports

| Rule | Level | Meaning |
|---|---|---|
| `missing` | error | Key is in the template but not in the env file |
| `empty` | error | Key has no value, and the template gives it one |
| `invalid-line`, `invalid-key`, `unclosed-quote` | error | A line that cannot be read as `KEY=value` |
| `placeholder` | warning | Value is still `changeme`, `your_...`, `<...>`, `TODO` and similar |
| `extra` | warning | Key is in the env file but not in the template |
| `duplicate` | warning | Key is defined twice in one file |
| `secret-in-template` | warning | A `*_KEY`, `*_TOKEN`, `*_SECRET` or `*PASSWORD*` entry in the template holds a long mixed-character value |

A key that is empty in the template is treated as optional, so leaving it empty in the env file is fine.

## Options

- `--allow-extra`: extra keys become notes.
- `--allow-empty KEY1,KEY2`: these keys may be empty.
- `--strict`: warnings fail the run too.
- `--json`: machine-readable report.

Exit code `0` means no errors, `1` problems found, `2` bad usage or a file that cannot be read.

## In CI

```yaml
- run: node env-gap/bin/env-gap.js .env.example .env.ci --strict
```

## Limits

- It compares key names and whether a value is present. It does not check that a value is correct, a valid URL, or the right type.
- `secret-in-template` is a guess from the key name and the value's shape. It will miss some real secrets and may flag a harmless example. It is not a secret scanner.
- Variable expansion (`${OTHER}`) is not evaluated; such a value simply counts as set.
- The parser follows common dotenv rules (comments, `export`, quotes, multi-line quoted values). Loaders differ in edge cases.

## Use as a library

```js
const { compare } = require('./lib/envgap.js');
const { problems } = compare(templateText, envText, { allowExtra: true });
```

## Tests

`npm test` runs 11 tests with Node's built-in runner: the parser, every rule, the options, the command line's exit codes, and a check that no report or output ever contains a value.

## Video

A 5-minute walkthrough on the Explained by Kamran channel (goes public on 15 December 2026): what `.env` and `.env.example` are, real runs of the tool on sample files with fake values, `--strict` and `--json`, and what it cannot do.

https://www.youtube.com/watch?v=4T3vWoQkIro

## License

MIT
