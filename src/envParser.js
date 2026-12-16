import { readFile } from 'node:fs/promises';

const KEY_LINE_REGEX = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function parseUnquotedValue(raw) {
  let result = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      break;
    }
    result += ch;
  }
  return result.trim();
}

function parseQuotedValue(lines, startIndex, firstLineRaw, quoteChar) {
  let buffer = firstLineRaw.slice(1);
  let lineIndex = startIndex;

  while (true) {
    let value = '';
    for (let i = 0; i < buffer.length; i += 1) {
      const ch = buffer[i];
      if (ch === '\\' && quoteChar === '"' && i + 1 < buffer.length) {
        value += buffer[i + 1];
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        return { value, endIndex: lineIndex };
      }
      value += ch;
    }

    lineIndex += 1;
    if (lineIndex >= lines.length) {
      return { value: buffer, endIndex: lines.length - 1 };
    }
    buffer = `${buffer}\n${lines[lineIndex]}`;
  }
}

export function parseEnvContent(content) {
  const entries = new Map();
  const normalized = content.replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const trimmed = lines[i].trim();

    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }

    const match = KEY_LINE_REGEX.exec(trimmed);
    if (!match) {
      continue;
    }

    const key = match[1];
    const rawValue = match[2];
    let parsedValue = '';

    if (
      rawValue.startsWith('"') ||
      rawValue.startsWith("'") ||
      rawValue.startsWith('`')
    ) {
      const quoteChar = rawValue[0];
      const quoted = parseQuotedValue(lines, i, rawValue, quoteChar);
      parsedValue = quoted.value;
      i = quoted.endIndex;
    } else {
      parsedValue = parseUnquotedValue(rawValue);
    }

    entries.set(key, {
      line: lineNumber,
      isEmpty: parsedValue.trim() === '',
    });
  }

  const keys = Array.from(entries.keys());
  const emptyKeys = [];
  for (const [key, meta] of entries.entries()) {
    if (meta.isEmpty) {
      emptyKeys.push({ key, line: meta.line });
    }
  }

  return { entries, keys, emptyKeys };
}

export async function parseEnvFile(filePath) {
  try {
    const content = await readFile(filePath, 'utf8');
    const parsed = parseEnvContent(content);
    return {
      exists: true,
      filePath,
      ...parsed,
    };
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return {
        exists: false,
        filePath,
        entries: new Map(),
        keys: [],
        emptyKeys: [],
      };
    }
    throw new Error(`Failed to read env file "${filePath}": ${error.message}`);
  }
}
