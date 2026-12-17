import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

let cachedVer = null;

// fs instead of json import attributes so node 18 doesnt complain
export function getVersion() {
  if (!cachedVer) {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    cachedVer = pkg.version;
  }
  return cachedVer;
}

export function parseCliArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      env: { type: 'string', default: '.env' },
      example: { type: 'string', default: '.env.example' },
      ignore: { type: 'string' },
      fix: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });

  if (positionals.length) {
    throw new Error(`Unexpected arg(s): ${positionals.join(', ')}. Use --dir <path>.`);
  }
  if (values.dir !== undefined && !values.dir.trim()) {
    throw new Error('--dir cannot be empty');
  }
  if (!values.env.trim()) {
    throw new Error('--env cannot be empty');
  }
  if (!values.example.trim()) {
    throw new Error('--example cannot be empty');
  }

  const ignore = values.ignore
    ? values.ignore.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    dir: path.resolve(values.dir ?? process.cwd()),
    env: values.env,
    example: values.example,
    ignore,
    fix: values.fix,
    strict: values.strict,
    json: values.json,
    help: values.help,
    version: values.version,
  };
}

export function getHelpText() {
  return `env-warden v${getVersion()}

Usage:
  npx @sugata100/env-warden [options]

Options:
  --dir <path>       directory to scan (default: cwd)
  --env <file>       env file (default: .env)
  --example <file>   example env file (default: .env.example)
  --ignore <csv>     extra dirs to skip
  --fix              append undocumented keys to .env.example as KEY=
  --strict           exit 1 on undocumented, empty, or unused keys
  --json             json output
  -h, --help         show help
  -v, --version      show version`;
}
