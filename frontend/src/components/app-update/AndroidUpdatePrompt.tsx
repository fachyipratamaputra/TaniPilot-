import { type FC, useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  checkForAppUpdate,
  isOfficialApkDownloadUrl,
  type AppUpdate,
} from '../../services/appUpdate';

const DISMISSED_VERSION_KEY = 'tanipilot.android-update.dismissed-version';

function wasDismissed(version: string): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_VERSION_KEY) === version;
  } catch (error) {
    console.warn('Status penundaan pembaruan tidak dapat dibaca.', error);
    return false;
  }
}

export const AndroidUpdatePrompt: FC = () => {
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const dismissedVersionRef = useRef<string | null>(null);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') {
      return undefined;
    }

    let active = true;
    let listener: PluginListenerHandle | undefined;

    const check = async () => {
      try {
        const appInfo = await App.getInfo();
        const result = await checkForAppUpdate(appInfo.version);
        if (
          !active ||
          !result ||
          dismissedVersionRef.current === result.latestVersion ||
          wasDismissed(result.latestVersion)
        ) {
          if (active && !result) {
            setUpdate(null);
          }
          return;
        }
        setUpdate(result);
      } catch (error) {
        console.warn('Pembaruan Agrowana tidak dapat diperiksa saat ini.', error);
      }
    };

    void check();

    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void check();
      }
    })
      .then((handle) => {
        if (active) {
          listener = handle;
        } else {
          void handle.remove();
        }
      })
      .catch((error: unknown) => {
        console.warn('Lifecycle pemeriksaan pembaruan tidak tersedia.', error);
      });

    return () => {
      active = false;
      if (listener) {
        void listener.remove();
      }
    };
  }, []);

  const handleLater = () => {
    if (!update) {
      return;
    }
    dismissedVersionRef.current = update.latestVersion;
    try {
      sessionStorage.setItem(DISMISSED_VERSION_KEY, update.latestVersion);
    } catch (error) {
      console.warn('Status penundaan pembaruan tidak dapat disimpan.', error);
    }
    setUpdate(null);
  };

  const handleUpdateNow = async () => {
    if (!update || opening) {
      return;
    }
    setOpenError(null);
    if (!isOfficialApkDownloadUrl(update.downloadUrl, update.tagName)) {
      setOpenError('Tautan APK tidak valid. Silakan coba kembali nanti.');
      return;
    }

    setOpening(true);
    try {
      await Browser.open({ url: update.downloadUrl });
    } catch (error) {
      console.warn('Browser tidak dapat membuka unduhan pembaruan.', error);
      setOpenError('Unduhan tidak dapat dibuka. Periksa koneksi lalu coba lagi.');
    } finally {
      setOpening(false);
    }
  };

  if (!update) {
    return null;
  }

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="android-update-title"
      className="fixed inset-x-4 z-[10000] mx-auto max-w-lg rounded-2xl border border-[#D8E8D2] bg-white p-5 shadow-[0_16px_48px_rgba(21,61,41,0.22)]"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF4E4] text-xl text-[#245B35]">
          ↑
        </div>
        <div className="min-w-0 flex-1">
          <h2
            id="android-update-title"
            className="text-base font-extrabold text-[#153D29]"
          >
            Pembaruan Agrowana Tersedia
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#657468]">
            Versi saat ini: {update.currentVersion}
            <br />
            Versi terbaru: {update.latestVersion}
          </p>
        </div>
      </div>

      <p className="mt-4 text-sm font-semibold text-[#245B35]">
        {update.releaseName}
      </p>
      <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-[#657468]">
        {update.changelog}
      </p>
      <p className="mt-3 text-xs leading-5 text-[#7C887D]">
        Pembaruan akan diunduh dari GitHub. Android akan meminta konfirmasi
        sebelum pemasangan.
      </p>

      {openError && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {openError}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={handleLater}
          className="min-h-11 rounded-xl border border-[#DCE5D8] px-4 py-2 text-sm font-bold text-[#425448] transition hover:bg-[#F6F8F3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245B35]"
        >
          Nanti
        </button>
        <button
          type="button"
          onClick={() => void handleUpdateNow()}
          disabled={opening}
          className="min-h-11 rounded-xl bg-[#245B35] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#153D29] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245B35]"
        >
          {opening ? 'Membuka...' : 'Update Sekarang'}
        </button>
      </div>
    </section>
  );
};
