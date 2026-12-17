#!/usr/bin/env node

import { parseCliArgs, getHelpText, getVersion } from '../src/args.js';
import { runWarden } from '../src/index.js';
import { formatReport } from '../src/reporter.js';

// Exit codes: 0 = ok, 1 = env issues found, 2 = bad flags or fs error
async function main() {
  let opts;

  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`env-warden error: ${err.message}\n`);
    process.stderr.write('Run "env-warden --help" for usage.\n');
    process.exitCode = 2;
    return;
  }

  if (opts.help) {
    process.stdout.write(getHelpText() + '\n');
    process.exitCode = 0;
    return;
  }

  if (opts.version) {
    process.stdout.write(getVersion() + '\n');
    process.exitCode = 0;
    return;
  }

  try {
    const result = await runWarden(opts);
    const out = formatReport(result, {
      json: opts.json,
      strict: opts.strict,
      version: getVersion(),
    });
    process.stdout.write(out + '\n');
    process.exitCode = result.exitCode;
  } catch (err) {
    if (opts.json) {
      process.stdout.write(
        JSON.stringify({ error: err.message, exitCode: 2 }, null, 2) + '\n'
      );
    } else {
      process.stderr.write(`env-warden fatal error: ${err.message}\n`);
    }
    process.exitCode = 2;
  }
}

await main();
