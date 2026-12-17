#!/usr/bin/env node

import { parseCliArgs, getHelpText, getVersion } from '../src/args.js';
import { runWarden } from '../src/index.js';
import { formatReport } from '../src/reporter.js';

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
    return;
  }

  if (opts.version) {
    process.stdout.write(getVersion() + '\n');
    return;
  }

  try {
    const res = await runWarden(opts);
    const out = formatReport(res, {
      json: opts.json,
      strict: opts.strict,
      version: getVersion(),
    });
    process.stdout.write(out + '\n');
    process.exitCode = res.exitCode;
  } catch (err) {
    if (opts.json) {
      process.stdout.write(JSON.stringify({ error: err.message, exitCode: 2 }, null, 2) + '\n');
    } else {
      process.stderr.write(`env-warden: ${err.message}\n`);
    }
    process.exitCode = 2;
  }
}

await main();
