const RELEASE_API_URL =
  'https://api.github.com/repos/fachyipratamaputra/TaniPilot-/releases/latest';
const RELEASE_PAGE_PREFIX =
  '/fachyipratamaputra/TaniPilot-/releases/tag/';
const RELEASE_DOWNLOAD_PREFIX =
  '/fachyipratamaputra/TaniPilot-/releases/download/';
const CACHE_KEY = 'tanipilot.android-update.v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;
const ACCEPTED_APK_CONTENT_TYPES = new Set([
  'application/vnd.android.package-archive',
  'application/octet-stream',
]);

interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  normalized: string;
}

interface ReleaseCandidate {
  latestVersion: string;
  releaseName: string;
  changelog: string;
  tagName: string;
  releaseUrl: string;
  downloadUrl: string;
}

interface CachedResult {
  checkedAt: number;
  release: ReleaseCandidate | null;
}

export interface AppUpdate extends ReleaseCandidate {
  currentVersion: string;
}

let pendingRequest: Promise<CachedResult> | null = null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseVersion(value: string): ParsedVersion | null {
  const match =
    /^(?:v)?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      value,
    );
  if (!match) {
    return null;
  }

  const [, majorValue, minorValue, patchValue, prereleaseValue] = match;
  const major = Number(majorValue);
  const minor = Number(minorValue);
  const patch = Number(patchValue);
  if (![major, minor, patch].every(Number.isSafeInteger)) {
    return null;
  }

  const prerelease = prereleaseValue?.split('.') ?? [];
  if (
    prerelease.some(
      (identifier) =>
        /^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith('0'),
    )
  ) {
    return null;
  }

  return {
    major,
    minor,
    patch,
    prerelease,
    normalized: `${major}.${minor}.${patch}${
      prerelease.length > 0 ? `-${prerelease.join('.')}` : ''
    }`,
  };
}

export function compareSemverVersions(left: string, right: string): number | null {
  const leftVersion = parseVersion(left);
  const rightVersion = parseVersion(right);
  if (!leftVersion || !rightVersion) {
    return null;
  }

  for (const key of ['major', 'minor', 'patch'] as const) {
    if (leftVersion[key] !== rightVersion[key]) {
      return leftVersion[key] > rightVersion[key] ? 1 : -1;
    }
  }

  if (leftVersion.prerelease.length === 0 || rightVersion.prerelease.length === 0) {
    if (leftVersion.prerelease.length !== rightVersion.prerelease.length) {
      return leftVersion.prerelease.length === 0 ? 1 : -1;
    }
    return 0;
  }

  const identifierCount = Math.max(
    leftVersion.prerelease.length,
    rightVersion.prerelease.length,
  );
  for (let index = 0; index < identifierCount; index += 1) {
    const leftIdentifier = leftVersion.prerelease[index];
    const rightIdentifier = rightVersion.prerelease[index];
    if (leftIdentifier === undefined || rightIdentifier === undefined) {
      return leftIdentifier === undefined ? -1 : 1;
    }
    if (leftIdentifier === rightIdentifier) {
      continue;
    }

    const leftIsNumeric = /^\d+$/.test(leftIdentifier);
    const rightIsNumeric = /^\d+$/.test(rightIdentifier);
    if (leftIsNumeric && rightIsNumeric) {
      if (leftIdentifier.length !== rightIdentifier.length) {
        return leftIdentifier.length > rightIdentifier.length ? 1 : -1;
      }
      if (leftIdentifier !== rightIdentifier) {
        return leftIdentifier > rightIdentifier ? 1 : -1;
      }
      continue;
    }
    if (leftIsNumeric !== rightIsNumeric) {
      return leftIsNumeric ? -1 : 1;
    }
    return leftIdentifier > rightIdentifier ? 1 : -1;
  }

  return 0;
}

function isOfficialGitHubUrl(urlValue: string, expectedPath: string): boolean {
  try {
    const url = new URL(urlValue);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === expectedPath
    );
  } catch {
    return false;
  }
}

function expectedApkName(version: ParsedVersion): string {
  return `Agrowana-v${version.major}.${version.minor}.${version.patch}.apk`;
}

function isOfficialReleasePageUrl(releaseUrl: string, tagName: string): boolean {
  return isOfficialGitHubUrl(
    releaseUrl,
    `${RELEASE_PAGE_PREFIX}${encodeURIComponent(tagName)}`,
  );
}

export function isOfficialApkDownloadUrl(
  downloadUrl: string,
  tagName: string,
): boolean {
  const version = parseVersion(tagName);
  if (!version || version.prerelease.length > 0) {
    return false;
  }
  const apkName = expectedApkName(version);
  return isOfficialGitHubUrl(
    downloadUrl,
    `${RELEASE_DOWNLOAD_PREFIX}${encodeURIComponent(tagName)}/${apkName}`,
  );
}

function parseApiRelease(value: unknown): ReleaseCandidate | null {
  if (
    !isRecord(value) ||
    typeof value.tag_name !== 'string' ||
    typeof value.draft !== 'boolean' ||
    typeof value.prerelease !== 'boolean' ||
    !Array.isArray(value.assets) ||
    (value.name !== null && typeof value.name !== 'string') ||
    (value.body !== null && typeof value.body !== 'string') ||
    typeof value.html_url !== 'string'
  ) {
    throw new Error('GitHub Releases API mengembalikan format release yang tidak valid.');
  }

  if (value.draft || value.prerelease) {
    return null;
  }

  const version = parseVersion(value.tag_name);
  if (
    !version ||
    version.prerelease.length > 0 ||
    !isOfficialReleasePageUrl(value.html_url, value.tag_name)
  ) {
    return null;
  }

  const apkName = expectedApkName(version);
  const asset = value.assets.find(
    (candidate) => isRecord(candidate) && candidate.name === apkName,
  );
  if (
    !isRecord(asset) ||
    typeof asset.browser_download_url !== 'string' ||
    typeof asset.content_type !== 'string' ||
    typeof asset.size !== 'number' ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    !ACCEPTED_APK_CONTENT_TYPES.has(asset.content_type.toLowerCase()) ||
    !isOfficialApkDownloadUrl(asset.browser_download_url, value.tag_name)
  ) {
    return null;
  }

  return {
    latestVersion: version.normalized,
    releaseName:
      typeof value.name === 'string' && value.name.trim()
        ? value.name.trim()
        : `Agrowana Android ${version.normalized}`,
    changelog:
      typeof value.body === 'string' && value.body.trim()
        ? value.body.trim()
        : 'Peningkatan dan perbaikan aplikasi.',
    tagName: value.tag_name,
    releaseUrl: value.html_url,
    downloadUrl: asset.browser_download_url,
  };
}

function parseCachedRelease(value: unknown): ReleaseCandidate | null {
  if (
    !isRecord(value) ||
    typeof value.latestVersion !== 'string' ||
    typeof value.releaseName !== 'string' ||
    typeof value.changelog !== 'string' ||
    typeof value.tagName !== 'string' ||
    typeof value.releaseUrl !== 'string' ||
    typeof value.downloadUrl !== 'string'
  ) {
    return null;
  }

  const version = parseVersion(value.tagName);
  if (
    !version ||
    version.prerelease.length > 0 ||
    version.normalized !== value.latestVersion ||
    !isOfficialReleasePageUrl(value.releaseUrl, value.tagName) ||
    !isOfficialApkDownloadUrl(value.downloadUrl, value.tagName)
  ) {
    return null;
  }

  return {
    latestVersion: value.latestVersion,
    releaseName: value.releaseName,
    changelog: value.changelog,
    tagName: value.tagName,
    releaseUrl: value.releaseUrl,
    downloadUrl: value.downloadUrl,
  };
}

function readCache(): CachedResult | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) {
      return null;
    }
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || typeof value.checkedAt !== 'number' || !Number.isFinite(value.checkedAt)) {
      return null;
    }
    const release =
      value.release === null ? null : parseCachedRelease(value.release);
    if (value.release !== null && !release) {
      return null;
    }
    return {
      checkedAt: value.checkedAt,
      release,
    };
  } catch {
    return null;
  }
}

function writeCache(value: CachedResult): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch (error) {
    console.warn('Cache pemeriksaan pembaruan tidak dapat disimpan.', error);
  }
}

async function fetchLatestRelease(): Promise<CachedResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(RELEASE_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (response.status === 404) {
      const result = { checkedAt: Date.now(), release: null };
      writeCache(result);
      return result;
    }
    if (!response.ok) {
      throw new Error(`GitHub Releases API merespons HTTP ${response.status}.`);
    }

    const release = parseApiRelease(await response.json());
    const result = { checkedAt: Date.now(), release };
    writeCache(result);
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function getLatestRelease(): Promise<ReleaseCandidate | null> {
  const cached = readCache();
  const cacheAge = cached ? Date.now() - cached.checkedAt : -1;
  if (cached && cacheAge >= 0 && cacheAge < CACHE_TTL_MS) {
    return cached.release;
  }

  if (!pendingRequest) {
    pendingRequest = fetchLatestRelease().catch((error: unknown) => {
      console.warn('Pemeriksaan pembaruan Agrowana gagal.', error);
      return cached ?? { checkedAt: 0, release: null };
    });
  }

  const request = pendingRequest;
  try {
    return (await request).release;
  } finally {
    if (pendingRequest === request) {
      pendingRequest = null;
    }
  }
}

export async function checkForAppUpdate(
  installedVersion: string,
): Promise<AppUpdate | null> {
  const parsedInstalledVersion = parseVersion(installedVersion);
  if (!parsedInstalledVersion) {
    return null;
  }

  const release = await getLatestRelease();
  if (!release) {
    return null;
  }

  const comparison = compareSemverVersions(
    release.latestVersion,
    parsedInstalledVersion.normalized,
  );
  if (comparison === null || comparison <= 0) {
    return null;
  }

  return {
    ...release,
    currentVersion: parsedInstalledVersion.normalized,
  };
}
