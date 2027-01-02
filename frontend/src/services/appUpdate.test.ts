import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkForAppUpdate,
  compareSemverVersions,
  isOfficialApkDownloadUrl,
} from './appUpdate';

const releasePayload = (overrides: Record<string, unknown> = {}) => ({
  tag_name: 'v1.1.0',
  name: 'Agrowana Android v1.1.0',
  body: 'Peningkatan stabilitas aplikasi.',
  html_url: 'https://github.com/fachyipratamaputra/TaniPilot-/releases/tag/v1.1.0',
  draft: false,
  prerelease: false,
  assets: [
    {
      name: 'Agrowana-v1.1.0.apk',
      browser_download_url:
        'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v1.1.0/Agrowana-v1.1.0.apk',
      content_type: 'application/vnd.android.package-archive',
      size: 1024,
    },
  ],
  ...overrides,
});

const apiResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status });

describe('app update version comparison', () => {
  it.each([
    ['1.0.1', '1.0.0', 1],
    ['1.1.0', '1.0.9', 1],
    ['2.0.0', '1.9.9', 1],
    ['v1.0.0', '1.0.0', 0],
    ['1.0.0', 'v1.0.0', 0],
    ['1.0.0', '1.0.1', -1],
    ['1.0.0-beta.2', '1.0.0-beta.10', -1],
    ['1.0.0', '1.0.0-rc.1', 1],
  ])('compares %s against %s', (left, right, expected) => {
    expect(compareSemverVersions(left, right)).toBe(expected);
  });

  it.each(['1.0', '01.0.0', 'v1.0.0-01', 'not-a-version'])(
    'does not compare invalid version %s',
    (version) => {
      expect(compareSemverVersions(version, '1.0.0')).toBeNull();
    },
  );
});

describe('checkForAppUpdate', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns a valid APK release when its version is newer', async () => {
    vi.mocked(fetch).mockResolvedValue(apiResponse(releasePayload()));

    await expect(checkForAppUpdate('1.0.0')).resolves.toMatchObject({
      currentVersion: '1.0.0',
      latestVersion: '1.1.0',
      downloadUrl:
        'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v1.1.0/Agrowana-v1.1.0.apk',
    });
  });

  it('accepts a stable release tag without a v prefix', async () => {
    const payload = releasePayload({
      tag_name: '1.1.0',
      html_url: 'https://github.com/fachyipratamaputra/TaniPilot-/releases/tag/1.1.0',
      assets: [
        {
          name: 'Agrowana-v1.1.0.apk',
          browser_download_url:
            'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/1.1.0/Agrowana-v1.1.0.apk',
          content_type: 'application/vnd.android.package-archive',
          size: 1024,
        },
      ],
    });
    vi.mocked(fetch).mockResolvedValue(apiResponse(payload));

    await expect(checkForAppUpdate('1.0.0')).resolves.toMatchObject({
      latestVersion: '1.1.0',
    });
  });

  it('offers the stable release over an installed prerelease with the same core version', async () => {
    vi.mocked(fetch).mockResolvedValue(apiResponse(releasePayload()));
    await expect(checkForAppUpdate('1.1.0-beta.1')).resolves.toMatchObject({
      latestVersion: '1.1.0',
    });
  });

  it.each(['1.1.0', '1.2.0'])(
    'returns no update when installed version is %s',
    async (installedVersion) => {
      vi.mocked(fetch).mockResolvedValue(apiResponse(releasePayload()));
      await expect(checkForAppUpdate(installedVersion)).resolves.toBeNull();
    },
  );

  it('does not offer a draft or prerelease', async () => {
    for (const flags of [{ draft: true }, { prerelease: true }]) {
      window.localStorage.clear();
      vi.mocked(fetch).mockResolvedValue(apiResponse(releasePayload(flags)));
      await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
    }
  });

  it('does not offer a release without the conventionally named APK', async () => {
    const payload = releasePayload({
      assets: [
        {
          name: 'source-code.zip',
          browser_download_url: 'https://github.com/example/source-code.zip',
          content_type: 'application/zip',
          size: 42,
        },
      ],
    });
    vi.mocked(fetch).mockResolvedValue(apiResponse(payload));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('does not offer an APK using the retired TaniPilot asset name', async () => {
    const payload = releasePayload({
      assets: [
        {
          name: 'TaniPilot-v1.1.0.apk',
          browser_download_url:
            'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v1.1.0/TaniPilot-v1.1.0.apk',
          content_type: 'application/vnd.android.package-archive',
          size: 1024,
        },
      ],
    });
    vi.mocked(fetch).mockResolvedValue(apiResponse(payload));

    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('does not offer a matching APK name with an untrusted download URL', async () => {
    const payload = releasePayload({
      assets: [
        {
          name: 'Agrowana-v1.1.0.apk',
          browser_download_url: 'https://evil.example/Agrowana-v1.1.0.apk',
          content_type: 'application/vnd.android.package-archive',
          size: 42,
        },
      ],
    });
    vi.mocked(fetch).mockResolvedValue(apiResponse(payload));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('does not treat an invalid release response as an update', async () => {
    vi.mocked(fetch).mockResolvedValue(apiResponse({ invalid: true }));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('does not treat malformed JSON as an update', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{invalid json'));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('does not offer an update when the releases API has no published release', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('', { status: 404 }));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('applies the request timeout and remains non-fatal when it expires', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(fetch).mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('timed out')));
        }),
    );

    const result = checkForAppUpdate('1.0.0');
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(result).resolves.toBeNull();
    vi.useRealTimers();
  });

  it('does not fail when the API responds with an error status', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(fetch).mockResolvedValue(new Response('', { status: 503 }));
    await expect(checkForAppUpdate('1.0.0')).resolves.toBeNull();
  });

  it('reuses a fresh cached result instead of requesting the API again', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(apiResponse(releasePayload()));

    await Promise.all([
      checkForAppUpdate('1.0.0'),
      checkForAppUpdate('1.0.0'),
    ]);
    await checkForAppUpdate('1.0.0');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retains the last valid cached update when the API fails', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(apiResponse(releasePayload()));
    await checkForAppUpdate('1.0.0');
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));

    await expect(checkForAppUpdate('1.0.0')).resolves.toMatchObject({
      latestVersion: '1.1.0',
    });
  });

  it('rejects invalid installed versions without requesting the API', async () => {
    await expect(checkForAppUpdate('invalid')).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('official APK URL validation', () => {
  it('accepts only the expected official release asset URL', () => {
    expect(
      isOfficialApkDownloadUrl(
        'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v1.1.0/Agrowana-v1.1.0.apk',
        'v1.1.0',
      ),
    ).toBe(true);
    expect(
      isOfficialApkDownloadUrl('https://github.com.evil.example/Agrowana-v1.1.0.apk', 'v1.1.0'),
    ).toBe(false);
  });
});
