# @sugata100/env-warden

Checks `.env` and `.env.example` against `process.env` and `import.meta.env` usage in JS/TS/Vue/Svelte projects. Zero dependencies, Node 18+.

```bash
npx @sugata100/env-warden
```

Catches missing keys (with typo and `VITE_`/`NEXT_PUBLIC_` prefix hints), undocumented keys, empty values, and unused keys. It only inspects key names and whether values are empty; secret values are never printed or copied.

## Flags

```text
--dir <path>       directory to scan (default: cwd)
--env <file>       env file (default: .env)
--example <file>   example env file (default: .env.example)
--ignore <csv>     extra dirs to skip
--fix              append undocumented keys to .env.example as KEY=
--strict           exit 1 on undocumented, empty, or unused keys
--json             json output
-h, --help         show help
-v, --version      show version
```

In CI:

```yaml
- run: npx @sugata100/env-warden --strict
```

MIT
