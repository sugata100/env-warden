import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnvContent } from './envParser.js';

const HEADER_COMMENT = '# Added by env-warden';

export async function fixEnvExample(exampleFilePath, keysToAdd) {
  const uniqueRequested = Array.from(new Set(keysToAdd)).sort((a, b) =>
    a.localeCompare(b)
  );

  if (uniqueRequested.length === 0) {
    return {
      modified: false,
      created: false,
      filePath: exampleFilePath,
      addedKeys: [],
    };
  }

  let existingContent = '';
  let exists = true;

  try {
    existingContent = await readFile(exampleFilePath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      exists = false;
    } else {
      throw new Error(
        `Failed to read "${exampleFilePath}" before applying --fix: ${error.message}`
      );
    }
  }

  const parsedExisting = exists
    ? parseEnvContent(existingContent)
    : { entries: new Map() };

  const missingKeys = uniqueRequested.filter(
    (key) => !parsedExisting.entries.has(key)
  );

  if (missingKeys.length === 0) {
    return {
      modified: false,
      created: false,
      filePath: exampleFilePath,
      addedKeys: [],
    };
  }

  const appendedLines = [
    HEADER_COMMENT,
    ...missingKeys.map((key) => `${key}=`),
  ].join('\n');

  let nextContent;
  if (!exists || existingContent.trim() === '') {
    nextContent = `${appendedLines}\n`;
  } else {
    const trailingSeparator = existingContent.endsWith('\n') ? '\n' : '\n\n';
    nextContent = `${existingContent}${trailingSeparator}${appendedLines}\n`;
  }

  await mkdir(path.dirname(exampleFilePath), { recursive: true });
  await writeFile(exampleFilePath, nextContent, 'utf8');

  return {
    modified: true,
    created: !exists,
    filePath: exampleFilePath,
    addedKeys: missingKeys,
  };
}
