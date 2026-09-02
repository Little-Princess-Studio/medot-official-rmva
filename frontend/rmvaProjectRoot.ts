import { getSeparator, joinPaths, normalizePath } from '@core/utils/path';
import { readRmConf } from './readRmConf';

const DEFAULT_RMVA_PROJECT_DIRECTORY = 'RMProject';

function isAbsolutePath(path: string): boolean {
  return path.startsWith(getSeparator()) || /^[A-Za-z]:[\\/]/.test(path);
}

function collapsePath(path: string): string {
  const separator = getSeparator();
  const normalized = normalizePath(path);
  const drive = /^[A-Za-z]:/.exec(normalized)?.[0] ?? '';
  const rooted = drive !== '' || normalized.startsWith(separator);
  const remainder = drive === '' ? normalized : normalized.slice(drive.length);
  const parts: string[] = [];

  for (const part of remainder.split(separator)) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
      else parts.push(part);
      continue;
    }
    parts.push(part);
  }

  const prefix = drive !== '' ? `${drive}${separator}` : rooted ? separator : '';
  return `${prefix}${parts.join(separator)}`;
}

function isWithinProject(projectRoot: string, candidate: string): boolean {
  const separator = getSeparator();
  const comparisonRoot = separator === '\\' ? projectRoot.toLowerCase() : projectRoot;
  const comparisonCandidate = separator === '\\' ? candidate.toLowerCase() : candidate;
  return comparisonCandidate === comparisonRoot || comparisonCandidate.startsWith(`${comparisonRoot}${separator}`);
}

export async function resolveRmvaProjectRoot(projectPath: string): Promise<string> {
  const projectRoot = collapsePath(projectPath);
  const fallback = collapsePath(joinPaths(projectRoot, DEFAULT_RMVA_PROJECT_DIRECTORY));
  let configuredPath: string;
  try {
    configuredPath = (await readRmConf(projectRoot))?.projectPath?.trim() ?? '';
  } catch {
    return fallback;
  }
  if (configuredPath === '') return fallback;

  const candidate = collapsePath(
    isAbsolutePath(configuredPath) ? configuredPath : joinPaths(projectRoot, configuredPath)
  );
  return isWithinProject(projectRoot, candidate) ? candidate : fallback;
}
