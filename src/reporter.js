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
  if (typeof forceColor === 'boolean') {
    return forceColor;
  }
  if ('NO_COLOR' in process.env) {
    return false;
  }
  return Boolean(process.stdout.isTTY);
}

function createStyler(enabled) {
  const wrap = (code) => (text) =>
    enabled ? `${code}${text}${ANSI.reset}` : text;

  return {
    bold: wrap(ANSI.bold),
    dim: wrap(ANSI.dim),
    red: wrap(ANSI.red),
    green: wrap(ANSI.green),
    yellow: wrap(ANSI.yellow),
    cyan: wrap(ANSI.cyan),
    boldRed: (text) =>
      enabled ? `${ANSI.bold}${ANSI.red}${text}${ANSI.reset}` : text,
    boldCyan: (text) =>
      enabled ? `${ANSI.bold}${ANSI.cyan}${text}${ANSI.reset}` : text,
  };
}

export function computeExitCode(analysis, options = {}) {
  const { strict = false, fixedKeys = [] } = options;

  if (analysis.missingInEnv.length > 0) {
    return 1;
  }

  if (strict) {
    const fixedSet = new Set(fixedKeys);
    const remainingUndocumented = analysis.undocumentedInExample.filter(
      (key) => !fixedSet.has(key)
    );

    const hasWarnings =
      remainingUndocumented.length > 0 ||
      analysis.emptyInEnv.length > 0 ||
      analysis.unusedInEnv.length > 0;

    if (hasWarnings) {
      return 1;
    }
  }

  return 0;
}

export function formatReport(result, options = {}) {
  if (options.json) {
    return JSON.stringify(result, null, 2);
  }

  const c = createStyler(shouldUseColor(options.color));
  const { meta, files, analysis, fix } = result;
  const lines = [];

  const versionTag = options.version ? ` v${options.version}` : '';
  lines.push(`${c.boldCyan(`env-warden${versionTag}`)}`);
  lines.push('');

  const relEnv = path.relative(meta.dir, files.env.path) || files.env.path;
  const relExample =
    path.relative(meta.dir, files.example.path) || files.example.path;

  if (!files.env.exists) {
    lines.push(
      `${c.yellow('⚠')} Active env file not found: ${c.dim(relEnv)}`
    );
  }
  if (!files.example.exists && !(fix && fix.created)) {
    lines.push(
      `${c.yellow('⚠')} Example env file not found: ${c.dim(relExample)}`
    );
  }
  if (!files.env.exists || (!files.example.exists && !(fix && fix.created))) {
    lines.push('');
  }

  if (analysis.missingInEnv.length > 0) {
    lines.push(
      `${c.boldRed(`✖ Missing in ${relEnv} (${analysis.missingInEnv.length})`)}`
    );
    for (const item of analysis.missingInEnv) {
      const suggestionText = item.suggestion
        ? `  ${c.yellow(`→ Did you mean "${item.suggestion}"?`)}`
        : '';
      lines.push(`  ${c.red('•')} ${c.bold(item.key)}${suggestionText}`);

      const maxShown = 5;
      const shownRefs = item.references.slice(0, maxShown);
      for (const ref of shownRefs) {
        lines.push(`      ${c.dim(`${ref.file}:${ref.line}`)}`);
      }
      if (item.references.length > maxShown) {
        lines.push(
          `      ${c.dim(`...and ${item.references.length - maxShown} more reference(s)`)}`
        );
      }
    }
    lines.push('');
  }

  const fixedSet = new Set(fix?.addedKeys ?? []);
  const remainingUndocumented = analysis.undocumentedInExample.filter(
    (key) => !fixedSet.has(key)
  );

  if (remainingUndocumented.length > 0) {
    lines.push(
      `${c.yellow(`⚠ Undocumented in ${relExample} (${remainingUndocumented.length})`)}`
    );
    for (const key of remainingUndocumented) {
      lines.push(`  ${c.yellow('•')} ${key}`);
    }
    lines.push(
      `  ${c.dim(`Tip: run with --fix to append missing keys to ${relExample}`)}`
    );
    lines.push('');
  }

  if (analysis.emptyInEnv.length > 0) {
    lines.push(
      `${c.yellow(`⚠ Empty values in ${relEnv} (${analysis.emptyInEnv.length})`)}`
    );
    for (const item of analysis.emptyInEnv) {
      lines.push(
        `  ${c.yellow('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`
      );
    }
    lines.push('');
  }

  if (analysis.unusedInEnv.length > 0) {
    lines.push(
      `${c.cyan(`ℹ Unused in ${relEnv} (${analysis.unusedInEnv.length})`)}`
    );
    for (const item of analysis.unusedInEnv) {
      lines.push(
        `  ${c.cyan('•')} ${item.key} ${c.dim(`(${relEnv}:${item.line})`)}`
      );
    }
    lines.push('');
  }

  if (fix && fix.modified) {
    const verb = fix.created ? 'Created' : 'Updated';
    lines.push(
      `${c.green('✔')} ${verb} ${c.bold(relExample)} with ${fix.addedKeys.length} key(s) ${c.dim('(empty values only)')}:`
    );
    for (const key of fix.addedKeys) {
      lines.push(`  ${c.green('+')} ${key}=`);
    }
    lines.push('');
  }

  const hasAnyIssue =
    analysis.missingInEnv.length > 0 ||
    remainingUndocumented.length > 0 ||
    analysis.emptyInEnv.length > 0 ||
    analysis.unusedInEnv.length > 0;

  if (!hasAnyIssue) {
    lines.push(
      `${c.green('✔ All environment variables are configured and documented!')}`
    );
    lines.push('');
  }

  const summaryParts = [
    `${analysis.missingInEnv.length} missing`,
    `${analysis.typos.length} ${analysis.typos.length === 1 ? 'typo' : 'typos'}`,
  ];

  if (remainingUndocumented.length > 0) {
    summaryParts.push(`${remainingUndocumented.length} undocumented`);
  }
  if (analysis.emptyInEnv.length > 0) {
    summaryParts.push(`${analysis.emptyInEnv.length} empty`);
  }
  summaryParts.push(`${analysis.unusedInEnv.length} unused`);

  const fileLabel = meta.filesScanned === 1 ? 'file' : 'files';
  const summaryLine = `Scanned ${meta.filesScanned} ${fileLabel} in ${meta.durationMs}ms | ${summaryParts.join(', ')}`;
  lines.push(c.dim(summaryLine));

  return lines.join('\n');
}
