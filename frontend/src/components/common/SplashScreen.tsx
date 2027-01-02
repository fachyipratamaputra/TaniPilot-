import React from 'react';
import { AppIcon } from './AppIcon';
import { IonButton } from '@ionic/react';

import { AgrowanaLogo } from './AgrowanaLogo';

interface SplashScreenProps {
  error?: string | null;
  onRetry?: () => void;
  title?: string;
  description?: string;
}

/**
 * Splash Screen / Initial Loading Agrowana.
 * Terinspirasi dari pengalaman pembuka card putih elegan dengan gradient hijau lembut,
 * menampilkan status inisialisasi & verifikasi sesi autentikasi yang sebenarnya.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({
  error = null,
  onRetry,
  title = 'Menyiapkan Agrowana Anda',
  description = 'Sebentar, Agrowana sedang menyiapkan workspace perkebunan Anda.',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={!error}
      className="tp-splash-bg fixed inset-0 z-[2000] flex min-h-[100dvh] w-full items-center justify-center px-5"
      style={{
        paddingTop: 'max(2rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(2rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="tp-splash-card tp-fade-in-up w-full max-w-[360px] px-7 py-10 text-center sm:max-w-[390px] sm:px-9 sm:py-11">
        <div className="mb-5 flex justify-center">
          <div className={error ? '' : 'tp-logo-breathe rounded-3xl'}>
            <AgrowanaLogo size="lg" surface="light" />
          </div>
        </div>

        <p className="text-[11px] font-extrabold tracking-[0.22em] text-[#245B35] uppercase">
          AGROWANA
        </p>

        {error ? (
          <div className="mt-4 space-y-4">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <AppIcon name="alert-circle-outline" className="text-2xl" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-[#1F2D24]">
                Gagal Menyiapkan Aplikasi
              </h1>
              <p className="text-sm leading-relaxed text-[#7C887D]">{error}</p>
            </div>
            {onRetry && (
              <IonButton expand="block" color="primary" onClick={onRetry}>
                <AppIcon slot="start" name="refresh-outline" />
                Coba Lagi
              </IonButton>
            )}
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <h1 className="text-xl font-bold tracking-tight text-[#1F2D24]">
              {title}
            </h1>
            <p className="mx-auto max-w-[280px] text-sm leading-relaxed text-[#7C887D]">
              {description}
            </p>

            <div
              aria-label="Memuat aplikasi"
              className="flex items-center justify-center gap-2 pt-4"
            >
              <span className="tp-dot-1 h-2.5 w-2.5 rounded-full bg-[#245B35]" />
              <span className="tp-dot-2 h-2.5 w-2.5 rounded-full bg-[#4E8C4F]" />
              <span className="tp-dot-3 h-2.5 w-2.5 rounded-full bg-[#8BCB65]" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
