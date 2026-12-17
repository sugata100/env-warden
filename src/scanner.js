import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte',
]);

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '.nuxt', 'coverage', '.vercel', '.cache',
]);

export const DEFAULT_IGNORED_KEYS = new Set([
  'NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL', 'CI', 'TZ', 'PORT',
]);

const DOT_RE =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\.([A-Za-z_][A-Za-z0-9_]*)\b/g;

const BRACKET_RE =
  /(?<![A-Za-z0-9_$])(?:process\.env|import\.meta\.env)\s*\[\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1\s*\]/g;

const DESTRUCTURE_RE =
  /\{([^{};]+)\}\s*(?::\s*[^=;]+)?=\s*(?:process\.env|import\.meta\.env)\b/g;

// replace comment chars with spaces instead of deleting them, otherwise reported line numbers are wrong
export function stripCommentsPreservingLines(source, { stripHtmlComments = false } = {}) {
  const len = source.length;
  const out = new Array(len);
  const stack = ['code'];
  const exprDepths = [];

  let i = 0;
  while (i < len) {
    const mode = stack[stack.length - 1];
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (mode === 'code') {
      if (ch === '/' && next === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r') {
          out[i++] = ' ';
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

      if (ch === '{' && exprDepths.length) {
        exprDepths[exprDepths.length - 1]++;
      } else if (ch === '}' && exprDepths.length) {
        if (exprDepths[exprDepths.length - 1] === 0) {
          exprDepths.pop();
          stack.pop();
        } else {
          exprDepths[exprDepths.length - 1]--;
        }
      }

      out[i++] = ch;
      continue;
    }

    if (mode === 'single' || mode === 'double') {
      const q = mode === 'single' ? "'" : '"';
      if (ch === '\\' && i + 1 < len) {
        out[i] = ch;
        out[i + 1] = source[i + 1];
        i += 2;
        continue;
      }
      if (ch === q || ch === '\n') stack.pop();
      out[i++] = ch;
      continue;
    }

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
      exprDepths.push(0);
      i += 2;
      continue;
    }
    if (ch === '`') stack.pop();
    out[i++] = ch;
  }

  return out.join('');
}

function lineOffsets(text) {
  const arr = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') arr.push(i + 1);
  }
  return arr;
}

function offsetToLine(offsets, idx) {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid] <= idx) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1;
}

function splitTopLevelCommas(body) {
  const parts = [];
  let start = 0;
  let p = 0;
  let b = 0;
  let c = 0;
  let quote = null;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(') p++;
    else if (ch === ')') p = Math.max(0, p - 1);
    else if (ch === '[') b++;
    else if (ch === ']') b = Math.max(0, b - 1);
    else if (ch === '{') c++;
    else if (ch === '}') c = Math.max(0, c - 1);
    else if (ch === ',' && p === 0 && b === 0 && c === 0) {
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

  const offsets = lineOffsets(cleaned);
  const refs = [];
  const seen = new Set();

  function add(key, idx) {
    if (!key || ignoreKeys.has(key)) return;
    const line = offsetToLine(offsets, idx);
    const k = `${key}:${line}`;
    if (seen.has(k)) return;
    seen.add(k);
    refs.push({ key, file: filePath, line });
  }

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

    for (const part of splitTopLevelCommas(body)) {
      const trimmed = part.text.trimStart();
      if (!trimmed || trimmed.startsWith('...')) continue;

      const km = /^(?:(['"])([A-Za-z_][A-Za-z0-9_]*)\1|([A-Za-z_][A-Za-z0-9_]*))/.exec(trimmed);
      if (!km) continue;

      const key = km[2] ?? km[3];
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
        if (ignoredDirs.has(entry.name) || ignoredDirs.has(posixRel)) continue;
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
    const lists = await Promise.all(
      batch.map(async ({ full, rel }) => {
        const src = await readFile(full, 'utf8');
        return extractEnvReferences(src, rel, { ignoreKeys });
      })
    );

    for (const list of lists) {
      for (const ref of list) {
        let bucket = references.get(ref.key);
        if (!bucket) {
          bucket = [];
          references.set(ref.key, bucket);
        }
        bucket.push({ file: ref.file, line: ref.line });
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
