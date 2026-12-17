import path from 'node:path';

const ANSI = {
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

function makeColors(enabled) {
  const paint = (code) => (text) => (enabled ? `${code}${text}${ANSI.reset}` : text);
  return {
    bold: paint(ANSI.bold),
    dim: paint(ANSI.dim),
    red: paint(ANSI.red),
    green: paint(ANSI.green),
    yellow: paint(ANSI.yellow),
    cyan: paint(ANSI.cyan),
    boldRed: paint(ANSI.bold + ANSI.red),
    boldCyan: paint(ANSI.bold + ANSI.cyan),
  };
}

export function computeExitCode(analysis, { strict = false, fixedKeys = [] } = {}) {
  if (analysis.missingInEnv.length > 0) return 1;

  if (strict) {
    const fixed = new Set(fixedKeys);
    const stillUndocumented = analysis.undocumentedInExample.filter((k) => !fixed.has(k));
    if (
      stillUndocumented.length > 0 ||
      analysis.emptyInEnv.length > 0 ||
      analysis.unusedInEnv.length > 0
    ) {
      return 1;
    }
  }

  return 0;
}

export function formatReport(result, options = {}) {
  if (options.json) {
    return JSON.stringify(result, null, 2);
  }

  const c = makeColors(shouldUseColor(options.color));
  const { meta, files, analysis, fix } = result;
  const lines = [];

  lines.push(c.boldCyan(`env-warden${options.version ? ` v${options.version}` : ''}`));
  lines.push('');

  const relEnv = path.relative(meta.dir, files.env.path) || files.env.path;
  const relExample = path.relative(meta.dir, files.example.path) || files.example.path;

  const missingEnvFile = !files.env.exists;
  const missingExampleFile = !files.example.exists && !fix?.created;

  if (missingEnvFile) {
    lines.push(`${c.yellow('⚠')} Env file not found: ${c.dim(relEnv)}`);
  }
  if (missingExampleFile) {
    lines.push(`${c.yellow('⚠')} Example env file not found: ${c.dim(relExample)}`);
  }
  if (missingEnvFile || missingExampleFile) {
    lines.push('');
  }

  if (analysis.missingInEnv.length > 0) {
    lines.push(c.boldRed(`✖ Missing in ${relEnv} (${analysis.missingInEnv.length})`));
    for (const item of analysis.missingInEnv) {
      const hint = item.suggestion ? `  ${c.yellow(`→ Did you mean "${item.suggestion}"?`)}` : '';
      lines.push(`  ${c.red('•')} ${c.bold(item.key)}${hint}`);

      const limit = 5;
      for (const ref of item.references.slice(0, limit)) {
        lines.push(`      ${c.dim(`${ref.file}:${ref.line}`)}`);
      }
      if (item.references.length > limit) {
        lines.push(`      ${c.dim(`...and ${item.references.length - limit} more`)}`);
      }
    }
    lines.push('');
  }

  const fixed = new Set(fix?.addedKeys ?? []);
  const undocumented = analysis.undocumentedInExample.filter((k) => !fixed.has(k));

  if (undocumented.length > 0) {
    lines.push(c.yellow(`⚠ Undocumented in ${relExample} (${undocumented.length})`));
    for (const key of undocumented) {
      lines.push(`  ${c.yellow('•')} ${key}`);
    }
    lines.push(`  ${c.dim(`Tip: run with --fix to add missing keys to ${relExample}`)}`);
    lines.push('');
  }

  if (analysis.emptyInEnv.length > 0) {
    lines.push(c.yellow(`⚠ Empty values in ${relEnv} (${analysis.emptyInEnv.length})`));
    for (const item of analysis.emptyInEnv) {
      lines.push(`  ${c.yellow('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`);
    }
    lines.push('');
  }

  if (analysis.unusedInEnv.length > 0) {
    lines.push(c.cyan(`ℹ Unused in ${relEnv} (${analysis.unusedInEnv.length})`));
    for (const item of analysis.unusedInEnv) {
      lines.push(`  ${c.cyan('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`);
    }
    lines.push('');
  }

  if (fix?.modified) {
    const action = fix.created ? 'Created' : 'Updated';
    lines.push(
      `${c.green('✔')} ${action} ${c.bold(relExample)} with ${fix.addedKeys.length} key(s) ${c.dim('(empty values only)')}:`
    );
    for (const key of fix.addedKeys) {
      lines.push(`  ${c.green('+')} ${key}=`);
    }
    lines.push('');
  }

  const hasIssues =
    analysis.missingInEnv.length > 0 ||
    undocumented.length > 0 ||
    analysis.emptyInEnv.length > 0 ||
    analysis.unusedInEnv.length > 0;

  if (!hasIssues) {
    lines.push(c.green('✔ All environment variables are configured and documented.'));
    lines.push('');
  }

  const stats = [
    `${analysis.missingInEnv.length} missing`,
    `${analysis.typos.length} ${analysis.typos.length === 1 ? 'typo' : 'typos'}`,
  ];
  if (undocumented.length > 0) stats.push(`${undocumented.length} undocumented`);
  if (analysis.emptyInEnv.length > 0) stats.push(`${analysis.emptyInEnv.length} empty`);
  stats.push(`${analysis.unusedInEnv.length} unused`);

  const fileWord = meta.filesScanned === 1 ? 'file' : 'files';
  lines.push(c.dim(`Scanned ${meta.filesScanned} ${fileWord} in ${meta.durationMs}ms | ${stats.join(', ')}`));

  return lines.join('\n');
}
