import { readFile } from 'node:fs/promises';

const LINE_RE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function stripInlineComment(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      break;
    }
    out += ch;
  }
  return out.trim();
}

function readQuoted(lines, start, firstRaw, quote) {
  let buf = firstRaw.slice(1);
  let idx = start;

  while (true) {
    let val = '';
    for (let i = 0; i < buf.length; i++) {
      const ch = buf[i];
      if (ch === '\\' && quote === '"' && i + 1 < buf.length) {
        val += buf[i + 1];
        i++;
        continue;
      }
      if (ch === quote) {
        return { value: val, endIndex: idx };
      }
      val += ch;
    }

    idx++;
    if (idx >= lines.length) {
      return { value: buf, endIndex: lines.length - 1 };
    }
    buf += '\n' + lines[idx];
  }
}

export function parseEnvContent(content) {
  const entries = new Map();
  // Strip UTF-8 BOM if present
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = LINE_RE.exec(trimmed);
    if (!match) continue;

    const key = match[1];
    const rawVal = match[2];
    let val = '';

    if (rawVal[0] === '"' || rawVal[0] === "'" || rawVal[0] === '`') {
      const quoted = readQuoted(lines, i, rawVal, rawVal[0]);
      val = quoted.value;
      i = quoted.endIndex;
    } else {
      val = stripInlineComment(rawVal);
    }

    entries.set(key, {
      line: lineNum,
      isEmpty: val.trim() === '',
    });
  }

  const keys = [...entries.keys()];
  const emptyKeys = [];
  for (const [key, meta] of entries) {
    if (meta.isEmpty) {
      emptyKeys.push({ key, line: meta.line });
    }
  }

  return { entries, keys, emptyKeys };
}

export async function parseEnvFile(filePath) {
  try {
    const content = await readFile(filePath, 'utf8');
    return {
      exists: true,
      filePath,
      ...parseEnvContent(content),
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return {
        exists: false,
        filePath,
        entries: new Map(),
        keys: [],
        emptyKeys: [],
      };
    }
    throw new Error(`Could not read "${filePath}": ${err.message}`);
  }
}
