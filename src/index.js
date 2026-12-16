import { stat } from 'node:fs/promises';
import path from 'node:path';
import { analyzeEnv, levenshteinDistance } from './analyzer.js';
import { parseEnvContent, parseEnvFile } from './envParser.js';
import { fixEnvExample } from './fixer.js';
import { computeExitCode, formatReport } from './reporter.js';
import { extractEnvReferences, scanDirectory } from './scanner.js';

export async function runWarden(options = {}) {
  const dir = path.resolve(options.dir ?? process.cwd());
  const envFilePath = path.resolve(dir, options.env ?? '.env');
  const exampleFilePath = path.resolve(dir, options.example ?? '.env.example');
  const ignoreDirs = options.ignore ?? [];
  const strict = Boolean(options.strict);
  const fix = Boolean(options.fix);

  let dirStats;
  try {
    dirStats = await stat(dir);
  } catch (error) {
    throw new Error(`Target directory does not exist: "${dir}" (${error.code ?? error.message})`);
  }

  if (!dirStats.isDirectory()) {
    throw new Error(`Target path is not a directory: "${dir}"`);
  }

  const [scanResult, envResult, exampleResult] = await Promise.all([
    scanDirectory(dir, {
      ignoreDirs,
      ignoreKeys: options.ignoreKeys,
    }),
    parseEnvFile(envFilePath),
    parseEnvFile(exampleFilePath),
  ]);

  const analysis = analyzeEnv({
    codeReferences: scanResult.references,
    envFile: envResult,
    exampleFile: exampleResult,
  });

  let fixResult = null;
  if (fix) {
    fixResult = await fixEnvExample(
      exampleFilePath,
      analysis.undocumentedInExample
    );
  }

  const exitCode = computeExitCode(analysis, {
    strict,
    fixedKeys: fixResult?.addedKeys ?? [],
  });

  return {
    meta: {
      dir,
      filesScanned: scanResult.filesScanned,
      durationMs: scanResult.durationMs,
      strict,
    },
    files: {
      env: {
        path: envFilePath,
        exists: envResult.exists,
        keyCount: envResult.keys.length,
      },
      example: {
        path: exampleFilePath,
        exists: exampleResult.exists || Boolean(fixResult?.created),
        keyCount:
          exampleResult.keys.length + (fixResult?.addedKeys.length ?? 0),
      },
    },
    analysis,
    fix: fixResult,
    exitCode,
  };
}

export {
  analyzeEnv,
  computeExitCode,
  extractEnvReferences,
  fixEnvExample,
  formatReport,
  levenshteinDistance,
  parseEnvContent,
  parseEnvFile,
  scanDirectory,
};
