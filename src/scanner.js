import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.svelte',
]);

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '.vercel',
  '.cache',
]);

export const DEFAULT_IGNORED_KEYS = new Set([
  'NODE_ENV',
  'MODE',
  'DEV',
  'PROD',
  'SSR',
  'BASE_URL',
  'CI',
  'TZ',
  'PORT',
]);

const DOT_NOTATION_REGEX =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\.([A-Za-z_][A-Za-z0-9_]*)\b/g;

const BRACKET_NOTATION_REGEX =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\s*\[\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1\s*\]/g;

const DESTRUCTURING_REGEX =
  /\{([^{};]+)\}\s*(?::\s*[^=;]+)?=\s*(?:process\.env|import\.meta\.env)\b/g;

export function stripCommentsPreservingLines(source, options = {}) {
  const { stripHtmlComments = false } = options;
  const len = source.length;
  const out = new Array(len);
  const stateStack = ['code'];
  const exprBraceDepths = [];

  let i = 0;
  while (i < len) {
    const state = stateStack[stateStack.length - 1];
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r') {
          out[i] = ' ';
          i += 1;
        }
        continue;
      }

      if (ch === '/' && next === '*') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        while (i < len) {
          if (source[i] === '*' && source[i + 1] === '/') {
            out[i] = ' ';
            out[i + 1] = ' ';
            i += 2;
            break;
          }
          out[i] = source[i] === '\n' || source[i] === '\r' ? source[i] : ' ';
          i += 1;
        }
        continue;
      }

      if (stripHtmlComments && source.startsWith('<!--', i)) {
        for (let k = 0; k < 4; k += 1) {
          out[i + k] = ' ';
        }
        i += 4;
        while (i < len) {
          if (source.startsWith('-->', i)) {
            out[i] = ' ';
            out[i + 1] = ' ';
            out[i + 2] = ' ';
            i += 3;
            break;
          }
          out[i] = source[i] === '\n' || source[i] === '\r' ? source[i] : ' ';
          i += 1;
        }
        continue;
      }

      if (ch === "'") {
        stateStack.push('single');
        out[i] = ch;
        i += 1;
        continue;
      }

      if (ch === '"') {
        stateStack.push('double');
        out[i] = ch;
        i += 1;
        continue;
      }

      if (ch === '`') {
        stateStack.push('template');
        out[i] = ch;
        i += 1;
        continue;
      }

      if (ch === '{' && exprBraceDepths.length > 0) {
        exprBraceDepths[exprBraceDepths.length - 1] += 1;
      } else if (ch === '}' && exprBraceDepths.length > 0) {
        if (exprBraceDepths[exprBraceDepths.length - 1] === 0) {
          exprBraceDepths.pop();
          stateStack.pop();
        } else {
          exprBraceDepths[exprBraceDepths.length - 1] -= 1;
        }
      }

      out[i] = ch;
      i += 1;
      continue;
    }

    if (state === 'single' || state === 'double') {
      const quote = state === 'single' ? "'" : '"';
      if (ch === '\\' && i + 1 < len) {
        out[i] = ch;
        out[i + 1] = source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote || ch === '\n') {
        stateStack.pop();
      }
      out[i] = ch;
      i += 1;
      continue;
    }

    if (state === 'template') {
      if (ch === '\\' && i + 1 < len) {
        out[i] = ch;
        out[i + 1] = source[i + 1];
        i += 2;
        continue;
      }
      if (ch === '$' && next === '{') {
        out[i] = ch;
        out[i + 1] = next;
        stateStack.push('code');
        exprBraceDepths.push(0);
        i += 2;
        continue;
      }
      if (ch === '`') {
        stateStack.pop();
      }
      out[i] = ch;
      i += 1;
    }
  }

  return out.join('');
}

function buildLineOffsets(text) {
  const offsets = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

function offsetToLine(offsets, index) {
  let low = 0;
  let high = offsets.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (offsets[mid] <= index) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return high + 1;
}

function splitDestructuringEntries(body) {
  const entries = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let quote = null;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];

    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (
      ch === ',' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0
    ) {
      entries.push({ text: body.slice(start, i), startOffset: start });
      start = i + 1;
    }
  }

  if (start < body.length) {
    entries.push({ text: body.slice(start), startOffset: start });
  }

  return entries;
}

export function extractEnvReferences(source, filePath, options = {}) {
  const ignoreKeys = options.ignoreKeys ?? DEFAULT_IGNORED_KEYS;
  const ext = path.extname(filePath).toLowerCase();
  const cleaned = stripCommentsPreservingLines(source, {
    stripHtmlComments: ext === '.vue' || ext === '.svelte',
  });

  const lineOffsets = buildLineOffsets(cleaned);
  const results = [];
  const seen = new Set();

  const record = (key, index) => {
    if (!key || ignoreKeys.has(key)) {
      return;
    }
    const line = offsetToLine(lineOffsets, index);
    const dedupeKey = `${key}:${line}`;
    if (seen.has(dedupeKey)) {
      return;
    }
    seen.add(dedupeKey);
    results.push({ key, file: filePath, line });
  };

  DOT_NOTATION_REGEX.lastIndex = 0;
  let match;
  while ((match = DOT_NOTATION_REGEX.exec(cleaned)) !== null) {
    record(match[1], match.index);
  }

  BRACKET_NOTATION_REGEX.lastIndex = 0;
  while ((match = BRACKET_NOTATION_REGEX.exec(cleaned)) !== null) {
    record(match[2], match.index);
  }

  DESTRUCTURING_REGEX.lastIndex = 0;
  while ((match = DESTRUCTURING_REGEX.exec(cleaned)) !== null) {
    const body = match[1];
    const bodyStartIndex = match.index + match[0].indexOf('{') + 1;
    const segments = splitDestructuringEntries(body);

    for (const segment of segments) {
      const trimmedLeft = segment.text.trimStart();
      if (!trimmedLeft || trimmedLeft.startsWith('...')) {
        continue;
      }

      const keyMatch = /^(?:(['"])([A-Za-z_][A-Za-z0-9_]*)\1|([A-Za-z_][A-Za-z0-9_]*))/.exec(
        trimmedLeft
      );
      if (!keyMatch) {
        continue;
      }

      const keyName = keyMatch[2] ?? keyMatch[3];
      const leadingWhitespace = segment.text.length - trimmedLeft.length;
      const keyAbsoluteOffset =
        bodyStartIndex + segment.startOffset + leadingWhitespace;

      record(keyName, keyAbsoluteOffset);
    }
  }

  return results;
}

export async function scanDirectory(rootDir, options = {}) {
  const startedAt = performance.now();
  const extensions = options.extensions ?? DEFAULT_EXTENSIONS;
  const ignoreKeys = options.ignoreKeys ?? DEFAULT_IGNORED_KEYS;
  const ignoredDirs = new Set(DEFAULT_IGNORED_DIRS);

  if (options.ignoreDirs) {
    for (const dir of options.ignoreDirs) {
      const normalized = dir.trim().replace(/^[/\\]+|[/\\]+$/g, '');
      if (normalized) {
        ignoredDirs.add(normalized);
      }
    }
  }

  const filePaths = [];

  async function walk(currentDir) {
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(rootDir, fullPath);

      if (entry.isDirectory()) {
        const normalizedRel = relativePath.split(path.sep).join('/');
        if (ignoredDirs.has(entry.name) || ignoredDirs.has(normalizedRel)) {
          continue;
        }
        await walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (extensions.has(ext)) {
          filePaths.push({ fullPath, relativePath });
        }
      }
    }
  }

  await walk(rootDir);

  const references = new Map();

  const BATCH_SIZE = 32;
  for (let i = 0; i < filePaths.length; i += BATCH_SIZE) {
    const batch = filePaths.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async ({ fullPath, relativePath }) => {
        const content = await readFile(fullPath, 'utf8');
        return extractEnvReferences(content, relativePath, { ignoreKeys });
      })
    );

    for (const fileRefs of batchResults) {
      for (const ref of fileRefs) {
        if (!references.has(ref.key)) {
          references.set(ref.key, []);
        }
        references.get(ref.key).push({ file: ref.file, line: ref.line });
      }
    }
  }

  for (const list of references.values()) {
    list.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }

  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

  return {
    references,
    filesScanned: filePaths.length,
    durationMs,
  };
}
