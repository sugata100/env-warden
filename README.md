# @sugata100/env-warden

[![npm](https://img.shields.io/npm/v/@sugata100/env-warden.svg)](https://www.npmjs.com/package/@sugata100/env-warden)
[![CI](https://github.com/sugata100/env-warden/actions/workflows/ci.yml/badge.svg)](https://github.com/sugata100/env-warden/actions/workflows/ci.yml)

Small, zero-dependency CLI for checking `.env` and `.env.example` against your JS/TS codebase.

Scans `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.vue`, and `.svelte` files for `process.env` and `import.meta.env` usage (dot, bracket, and destructuring syntax) while ignoring comments. Requires Node.js 18+.

## Usage

```bash
npx @sugata100/env-warden
```

Example output:

```text
env-warden v1.0.2

✖ Missing in .env (1)
  • API_URLS  → Did you mean "API_URL"?
      src/app.js:1

⚠ Undocumented in .env.example (2)
  • API_URL
  • API_URLS
  Tip: run with --fix to add missing keys to .env.example

ℹ Unused in .env (1)
  • LEGACY_KEY (.env:2)

Scanned 12 files in 11ms | 1 missing, 1 typo, 2 undocumented, 1 unused
```

## Options

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--dir <path>` | Directory to scan | Current working directory |
| `--env <file>` | Path to env file | `.env` |
| `--example <file>` | Path to example env file | `.env.example` |
| `--ignore <csv>` | Extra directories to skip | - |
| `--fix` | Append undocumented keys to `.env.example` as `KEY=` | `false` |
| `--strict` | Exit `1` on undocumented, empty, or unused keys | `false` |
| `--json` | Output JSON | `false` |
| `-h, --help` | Show help | - |
| `-v, --version` | Show version | - |

## CI usage

```yaml
- name: Check env variables
  run: npx @sugata100/env-warden --strict
```

## Note on secrets

`env-warden` only checks key names and whether values are empty. It never prints secret values, and `--fix` only writes empty `KEY=` placeholders to `.env.example`.

## License

MIT
