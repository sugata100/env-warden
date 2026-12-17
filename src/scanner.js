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

const DOT_RE =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\.([A-Za-z_][A-Za-z0-9_]*)\b/g;

const BRACKET_RE =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\s*\[\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1\s*\]/g;

const DESTRUCTURE_RE =
  /\{([^{};]+)\}\s*(?::\s*[^=;]+)?=\s*(?:process\.env|import\.meta\.env)\b/g;

// Blank out comments with spaces instead of removing them so line numbers stay exact.
export function stripCommentsPreservingLines(source, { stripHtmlComments = false } = {}) {
  const len = source.length;
  const out = new Array(len);
  const stack = ['code'];
  const braceDepths = [];

  let i = 0;
  while (i < len) {
    const state = stack[stack.length - 1];
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r') {
          out[i] = ' ';
          i++;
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
          i++;
        }
        continue;
      }

      if (stripHtmlComments && source.startsWith('<!--', i)) {
        for (let k = 0; k < 4; k++) out[i + k] = ' ';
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
          i++;
        }
        continue;
      }

      if (ch === "'") {
        stack.push('single');
        out[i++] = ch;
        continue;
      }
      if (ch === '"') {
        stack.push('double');
        out[i++] = ch;
        continue;
      }
      if (ch === '`') {
        stack.push('template');
        out[i++] = ch;
        continue;
      }

      if (ch === '{' && braceDepths.length > 0) {
        braceDepths[braceDepths.length - 1]++;
      } else if (ch === '}' && braceDepths.length > 0) {
        if (braceDepths[braceDepths.length - 1] === 0) {
          braceDepths.pop();
          stack.pop();
        } else {
          braceDepths[braceDepths.length - 1]--;
        }
      }

      out[i++] = ch;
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
        stack.pop();
      }
      out[i++] = ch;
      continue;
    }

    // template literal
    if (ch === '\\' && i + 1 < len) {
      out[i] = ch;
      out[i + 1] = source[i + 1];
      i += 2;
      continue;
    }
    if (ch === '$' && next === '{') {
      out[i] = ch;
      out[i + 1] = next;
      stack.push('code');
      braceDepths.push(0);
      i += 2;
      continue;
    }
    if (ch === '`') {
      stack.pop();
    }
    out[i++] = ch;
  }

  return out.join('');
}

function getLineOffsets(text) {
  const offsets = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') offsets.push(i + 1);
  }
  return offsets;
}

function lineFromOffset(offsets, idx) {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid] <= idx) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hi + 1;
}

function splitDestructureParts(body) {
  const parts = [];
  let start = 0;
  let parens = 0;
  let brackets = 0;
  let braces = 0;
  let quote = null;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];

    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      parens++;
    } else if (ch === ')') {
      parens = Math.max(0, parens - 1);
    } else if (ch === '[') {
      brackets++;
    } else if (ch === ']') {
      brackets = Math.max(0, brackets - 1);
    } else if (ch === '{') {
      braces++;
    } else if (ch === '}') {
      braces = Math.max(0, braces - 1);
    } else if (ch === ',' && parens === 0 && brackets === 0 && braces === 0) {
      parts.push({ text: body.slice(start, i), offset: start });
      start = i + 1;
    }
  }

  if (start < body.length) {
    parts.push({ text: body.slice(start), offset: start });
  }

  return parts;
}

export function extractEnvReferences(source, filePath, options = {}) {
  const ignoreKeys = options.ignoreKeys ?? DEFAULT_IGNORED_KEYS;
  const ext = path.extname(filePath).toLowerCase();
  const cleaned = stripCommentsPreservingLines(source, {
    stripHtmlComments: ext === '.vue' || ext === '.svelte',
  });

  const offsets = getLineOffsets(cleaned);
  const refs = [];
  const seen = new Set();

  const add = (key, idx) => {
    if (!key || ignoreKeys.has(key)) return;
    const line = lineFromOffset(offsets, idx);
    const id = `${key}:${line}`;
    if (seen.has(id)) return;
    seen.add(id);
    refs.push({ key, file: filePath, line });
  };

  DOT_RE.lastIndex = 0;
  let m;
  while ((m = DOT_RE.exec(cleaned)) !== null) {
    add(m[1], m.index);
  }

  BRACKET_RE.lastIndex = 0;
  while ((m = BRACKET_RE.exec(cleaned)) !== null) {
    add(m[2], m.index);
  }

  DESTRUCTURE_RE.lastIndex = 0;
  while ((m = DESTRUCTURE_RE.exec(cleaned)) !== null) {
    const body = m[1];
    const bodyStart = m.index + m[0].indexOf('{') + 1;

    for (const part of splitDestructureParts(body)) {
      const trimmed = part.text.trimStart();
      if (!trimmed || trimmed.startsWith('...')) continue;

      const keyMatch = /^(?:(['"])([A-Za-z_][A-Za-z0-9_]*)\1|([A-Za-z_][A-Za-z0-9_]*))/.exec(
        trimmed
      );
      if (!keyMatch) continue;

      const key = keyMatch[2] ?? keyMatch[3];
      const pad = part.text.length - trimmed.length;
      add(key, bodyStart + part.offset + pad);
    }
  }

  return refs;
}

export async function scanDirectory(rootDir, options = {}) {
  const t0 = performance.now();
  const extensions = options.extensions ?? DEFAULT_EXTENSIONS;
  const ignoreKeys = options.ignoreKeys ?? DEFAULT_IGNORED_KEYS;
  const ignoredDirs = new Set(DEFAULT_IGNORED_DIRS);

  if (options.ignoreDirs) {
    for (const d of options.ignoreDirs) {
      const clean = d.trim().replace(/^[/\\]+|[/\\]+$/g, '');
      if (clean) ignoredDirs.add(clean);
    }
  }

  const files = [];

  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full);

      if (entry.isDirectory()) {
        const posixRel = rel.split(path.sep).join('/');
        if (ignoredDirs.has(entry.name) || ignoredDirs.has(posixRel)) {
          continue;
        }
        await walk(full);
      } else if (entry.isFile()) {
        if (extensions.has(path.extname(entry.name).toLowerCase())) {
          files.push({ full, rel });
        }
      }
    }
  }

  await walk(rootDir);

  const references = new Map();
  const batchSize = 32;

  for (let i = 0; i < files.length; i += batchSize) {
    const batch = files.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async ({ full, rel }) => {
        const src = await readFile(full, 'utf8');
        return extractEnvReferences(src, rel, { ignoreKeys });
      })
    );

    for (const list of results) {
      for (const ref of list) {
        if (!references.has(ref.key)) references.set(ref.key, []);
        references.get(ref.key).push({ file: ref.file, line: ref.line });
      }
    }
  }

  for (const list of references.values()) {
    list.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }

  return {
    references,
    filesScanned: files.length,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}
