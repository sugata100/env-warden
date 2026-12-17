import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

let pkgVersion = null;

// Read package.json with fs instead of JSON import attributes so Node 18 works cleanly.
export function getVersion() {
  if (!pkgVersion) {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    pkgVersion = JSON.parse(raw).version;
  }
  return pkgVersion;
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

  if (positionals.length > 0) {
    throw new Error(
      `Unexpected argument(s): ${positionals.join(', ')}. Pass a directory with --dir <path>.`
    );
  }

  if (values.dir !== undefined && !values.dir.trim()) {
    throw new Error('--dir cannot be empty.');
  }
  if (!values.env.trim()) {
    throw new Error('--env cannot be empty.');
  }
  if (!values.example.trim()) {
    throw new Error('--example cannot be empty.');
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
  return [
    `env-warden v${getVersion()}`,
    '',
    'Usage:',
    '  npx @sugata100/env-warden [options]',
    '',
    'Options:',
    '  --dir <path>       Directory to scan (default: cwd)',
    '  --env <file>       Env file path (default: .env)',
    '  --example <file>   Example env file path (default: .env.example)',
    '  --ignore <csv>     Extra directories to skip (comma-separated)',
    '  --fix              Append missing keys to .env.example as KEY=',
    '  --strict           Exit 1 on undocumented, empty, or unused keys',
    '  --json             Print JSON output',
    '  -h, --help         Show help',
    '  -v, --version      Show version',
    '',
    'Exit codes:',
    '  0  No errors',
    '  1  Missing keys (or warnings with --strict)',
    '  2  Invalid flags or filesystem error',
  ].join('\n');
}
