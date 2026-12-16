import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

let cachedVersion = null;

/**
 * Read package version from package.json without relying on JSON import
 * assertions/attributes (ensuring clean compatibility across Node 18, 20, and 22+).
 * @returns {string}
 */
export function getVersion() {
  if (cachedVersion) {
    return cachedVersion;
  }

  const pkgUrl = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgUrl, 'utf8'));
  cachedVersion = pkg.version;
  return cachedVersion;
}

/**
 * Parse CLI arguments using Node.js built-in node:util parseArgs.
 * @param {string[]} argv
 */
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
      `Unexpected positional argument(s): ${positionals.join(', ')}. Use --dir <path> to specify a target directory.`
    );
  }

  if (values.dir !== undefined && values.dir.trim() === '') {
    throw new Error('Flag "--dir" requires a non-empty directory path.');
  }

  if (values.env.trim() === '') {
    throw new Error('Flag "--env" requires a non-empty file path.');
  }

  if (values.example.trim() === '') {
    throw new Error('Flag "--example" requires a non-empty file path.');
  }

  const ignore = values.ignore
    ? values.ignore
        .split(',')
        .map((segment) => segment.trim())
        .filter(Boolean)
    : [];

  return {
    dir: path.resolve(values.dir ?? process.cwd()),
    env: values.env,
    example: values.example,
    ignore,
    fix: Boolean(values.fix),
    strict: Boolean(values.strict),
    json: Boolean(values.json),
    help: Boolean(values.help),
    version: Boolean(values.version),
  };
}

/**
 * Return formatted CLI usage text.
 * @returns {string}
 */
export function getHelpText() {
  return [
    `env-warden v${getVersion()} — Static analyzer for environment variables`,
    '',
    'Usage:',
    '  npx @sugata100/env-warden [options]',
    '',
    'Options:',
    '  --dir <path>       Target project directory (default: current working directory)',
    '  --env <file>       Path to active env file (default: ".env")',
    '  --example <file>   Path to example/template env file (default: ".env.example")',
    '  --ignore <csv>     Additional comma-separated directories to ignore',
    '  --fix              Safely append undocumented keys to .env.example as KEY=',
    '  --strict           Treat undocumented, empty, or unused keys as errors (exit 1)',
    '  --json             Output machine-readable JSON for CI/CD integrations',
    '  -h, --help         Display this help menu',
    '  -v, --version      Display the package version',
    '',
    'Exit Codes:',
    '  0  Healthy (no missing variables, or warnings only in non-strict mode)',
    '  1  Missing variables found (or any warnings when --strict is enabled)',
    '  2  Fatal CLI argument or filesystem error',
    '',
    'Examples:',
    '  npx @sugata100/env-warden',
    '  npx @sugata100/env-warden --dir ./apps/web --env .env.local --strict',
    '  npx @sugata100/env-warden --fix',
    '  npx @sugata100/env-warden --ignore "generated,storybook-static" --json',
  ].join('\n');
}
