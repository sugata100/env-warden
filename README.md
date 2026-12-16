# @sugata100/env-warden

Catch missing, undocumented, empty, and misspelled environment variables in milliseconds—before they crash production.

[![npm version](https://img.shields.io/npm/v/@sugata100/env-warden.svg)](https://www.npmjs.com/package/@sugata100/env-warden)
[![CI](https://github.com/sugata100/env-warden/actions/workflows/ci.yml/badge.svg)](https://github.com/sugata100/env-warden/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](./package.json)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)

`@sugata100/env-warden` statically scans your JavaScript, TypeScript, React, Next.js, Vite, Vue, and Svelte source files against `.env` and `.env.example`—with **zero runtime dependencies**.

## Quick Start

```bash
npx @sugata100/env-warden
```

## Example Output

```text
env-warden v1.0.0

✖ Missing in .env (2)
  • API_URLS  → Did you mean "API_URL"?
      src/api/client.ts:14
  • STRIPE_WEBHOOK_SECRET
      src/app/api/webhook/route.ts:8

⚠ Undocumented in .env.example (1)
  • STRIPE_WEBHOOK_SECRET
  Tip: run with --fix to append missing keys to .env.example

ℹ Unused in .env (1)
  • LEGACY_REDIS_URL (.env:9)

Scanned 42 files in 18ms | 2 missing, 1 typo, 1 undocumented, 1 unused
```

## CLI Options

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--dir <path>` | Target project directory | Current working directory |
| `--env <file>` | Path to active environment file | `.env` |
| `--example <file>` | Path to template/example environment file | `.env.example` |
| `--ignore <csv>` | Additional comma-separated directories to ignore | — |
| `--fix` | Safely append undocumented keys to `.env.example` as `KEY=` | `false` |
| `--strict` | Fail (exit `1`) on undocumented, empty, or unused keys | `false` |
| `--json` | Output machine-readable JSON for CI/CD pipelines | `false` |
| `-h, --help` | Display help menu | — |
| `-v, --version` | Display package version | — |

## CI/CD Integration (GitHub Actions)

Add `@sugata100/env-warden` to your workflow to block deployments when required environment variables are missing:

```yaml
- name: Check environment variables
  run: npx @sugata100/env-warden --strict
```

## Security Guarantee

`@sugata100/env-warden` **never** reads, prints, or copies secret values from your `.env` file. When running with `--fix`, only empty `KEY=` placeholders are appended to `.env.example`.

## License

MIT © [Sugata Patra](https://github.com/sugata100)
