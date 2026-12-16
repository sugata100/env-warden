#!/usr/bin/env node

import { parseCliArgs, getHelpText, getVersion } from '../src/args.js';
import { runWarden } from '../src/index.js';
import { formatReport } from '../src/reporter.js';

/**
 * CLI entry point for env-warden.
 * Exit codes:
 *   0 - Healthy (no missing variables, or only warnings in non-strict mode)
 *   1 - Missing variables found (or any warnings when --strict is enabled)
 *   2 - Fatal CLI argument or filesystem error
 */
async function main() {
  let options;

  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`env-warden error: ${error.message}\n`);
    process.stderr.write('Run "env-warden --help" for usage information.\n');
    process.exitCode = 2;
    return;
  }

  if (options.help) {
    process.stdout.write(`${getHelpText()}\n`);
    process.exitCode = 0;
    return;
  }

  if (options.version) {
    process.stdout.write(`${getVersion()}\n`);
    process.exitCode = 0;
    return;
  }

  try {
    const result = await runWarden(options);
    const output = formatReport(result, {
      json: options.json,
      strict: options.strict,
      version: getVersion(),
    });

    process.stdout.write(`${output}\n`);
    process.exitCode = result.exitCode;
  } catch (error) {
    if (options.json) {
      process.stdout.write(
        `${JSON.stringify({ error: error.message, exitCode: 2 }, null, 2)}\n`
      );
    } else {
      process.stderr.write(`env-warden fatal error: ${error.message}\n`);
    }
    process.exitCode = 2;
  }
}

await main();
