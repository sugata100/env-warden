import path from 'node:path';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

export function shouldUseColor(forceColor) {
  if (typeof forceColor === 'boolean') return forceColor;
  if ('NO_COLOR' in process.env) return false;
  return Boolean(process.stdout.isTTY);
}

function colors(on) {
  const wrap = (code) => (s) => (on ? `${code}${s}${C.reset}` : s);
  return {
    bold: wrap(C.bold),
    dim: wrap(C.dim),
    red: wrap(C.red),
    green: wrap(C.green),
    yellow: wrap(C.yellow),
    cyan: wrap(C.cyan),
    boldRed: wrap(C.bold + C.red),
    boldCyan: wrap(C.bold + C.cyan),
  };
}

export function computeExitCode(analysis, { strict = false, fixedKeys = [] } = {}) {
  if (analysis.missingInEnv.length > 0) return 1;

  if (strict) {
    const fixed = new Set(fixedKeys);
    const left = analysis.undocumentedInExample.filter((k) => !fixed.has(k));
    if (left.length || analysis.emptyInEnv.length || analysis.unusedInEnv.length) {
      return 1;
    }
  }

  return 0;
}

export function formatReport(result, options = {}) {
  if (options.json) return JSON.stringify(result, null, 2);

  const c = colors(shouldUseColor(options.color));
  const { meta, files, analysis, fix } = result;
  const lines = [];

  lines.push(c.boldCyan(`env-warden${options.version ? ` v${options.version}` : ''}`));
  lines.push('');

  const relEnv = path.relative(meta.dir, files.env.path) || files.env.path;
  const relExample = path.relative(meta.dir, files.example.path) || files.example.path;

  const noEnv = !files.env.exists;
  const noExample = !files.example.exists && !fix?.created;
  if (noEnv) lines.push(`${c.yellow('⚠')} Env file not found: ${c.dim(relEnv)}`);
  if (noExample) lines.push(`${c.yellow('⚠')} Example env file not found: ${c.dim(relExample)}`);
  if (noEnv || noExample) lines.push('');

  if (analysis.missingInEnv.length) {
    lines.push(c.boldRed(`✖ Missing in ${relEnv} (${analysis.missingInEnv.length})`));
    for (const item of analysis.missingInEnv) {
      const hint = item.suggestion ? `  ${c.yellow(`→ Did you mean "${item.suggestion}"?`)}` : '';
      lines.push(`  ${c.red('•')} ${c.bold(item.key)}${hint}`);

      for (const ref of item.references.slice(0, 5)) {
        lines.push(`      ${c.dim(`${ref.file}:${ref.line}`)}`);
      }
      if (item.references.length > 5) {
        lines.push(`      ${c.dim(`...and ${item.references.length - 5} more`)}`);
      }
    }
    lines.push('');
  }

  const fixed = new Set(fix?.addedKeys ?? []);
  const undocumented = analysis.undocumentedInExample.filter((k) => !fixed.has(k));

  if (undocumented.length) {
    lines.push(c.yellow(`⚠ Undocumented in ${relExample} (${undocumented.length})`));
    for (const key of undocumented) {
      lines.push(`  ${c.yellow('•')} ${key}`);
    }
    lines.push(`  ${c.dim(`Tip: run with --fix to add missing keys to ${relExample}`)}`);
    lines.push('');
  }

  if (analysis.emptyInEnv.length) {
    lines.push(c.yellow(`⚠ Empty values in ${relEnv} (${analysis.emptyInEnv.length})`));
    for (const item of analysis.emptyInEnv) {
      lines.push(`  ${c.yellow('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`);
    }
    lines.push('');
  }

  if (analysis.unusedInEnv.length) {
    lines.push(c.cyan(`ℹ Unused in ${relEnv} (${analysis.unusedInEnv.length})`));
    for (const item of analysis.unusedInEnv) {
      lines.push(`  ${c.cyan('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`);
    }
    lines.push('');
  }

  if (fix?.modified) {
    const verb = fix.created ? 'Created' : 'Updated';
    lines.push(
      `${c.green('✔')} ${verb} ${c.bold(relExample)} with ${fix.addedKeys.length} key(s) ${c.dim('(empty values only)')}:`
    );
    for (const key of fix.addedKeys) {
      lines.push(`  ${c.green('+')} ${key}=`);
    }
    lines.push('');
  }

  const hasIssues =
    analysis.missingInEnv.length ||
    undocumented.length ||
    analysis.emptyInEnv.length ||
    analysis.unusedInEnv.length;

  if (!hasIssues) {
    lines.push(c.green('✔ All environment variables are configured and documented.'));
    lines.push('');
  }

  const summary = [
    `${analysis.missingInEnv.length} missing`,
    `${analysis.typos.length} ${analysis.typos.length === 1 ? 'typo' : 'typos'}`,
  ];
  if (undocumented.length) summary.push(`${undocumented.length} undocumented`);
  if (analysis.emptyInEnv.length) summary.push(`${analysis.emptyInEnv.length} empty`);
  summary.push(`${analysis.unusedInEnv.length} unused`);

  const filesWord = meta.filesScanned === 1 ? 'file' : 'files';
  lines.push(c.dim(`Scanned ${meta.filesScanned} ${filesWord} in ${meta.durationMs}ms | ${summary.join(', ')}`));

  return lines.join('\n');
}
