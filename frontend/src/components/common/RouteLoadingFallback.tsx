import React from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { AgrowanaLogo } from './AgrowanaLogo';

interface RouteLoadingFallbackProps {
  /** Bungkus dalam IonPage ketika dipakai di dalam IonRouterOutlet agar StackManager selalu memiliki elemen halaman valid. */
  asPage?: boolean;
}

/**
 * Fallback ringan saat chunk halaman (React.lazy) sedang diunduh.
 * Konsisten dengan palet dan tipografi Agrowana tanpa memicu flash penuh z-[2000].
 */
export const RouteLoadingFallback: React.FC<RouteLoadingFallbackProps> = ({ asPage = false }) => {
  const inner = (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#F6F8F3] px-6 text-center"
    >
      <div className="tp-logo-breathe mb-4 rounded-2xl">
        <AgrowanaLogo size="md" surface="light" />
      </div>
      <div aria-label="Memuat halaman" className="flex items-center justify-center gap-1.5">
        <span className="tp-dot-1 h-2 w-2 rounded-full bg-[#245B35]" />
        <span className="tp-dot-2 h-2 w-2 rounded-full bg-[#4E8C4F]" />
        <span className="tp-dot-3 h-2 w-2 rounded-full bg-[#8BCB65]" />
      </div>
      <p className="mt-3 text-xs font-semibold text-[#7C887D]">Memuat halaman...</p>
    </div>
  );

  if (!asPage) {
    return inner;
  }

  return (
    <IonPage>
      <IonContent>{inner}</IonContent>
    </IonPage>
  );
};
