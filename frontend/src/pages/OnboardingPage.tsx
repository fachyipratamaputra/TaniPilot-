import React, { useState } from 'react';

import { AppIcon } from '../components/common/AppIcon';

import { Navigate, useNavigate } from 'react-router-dom';
import { markOnboardingSeen } from '../components/common/onboardingHelpers';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { useAuth } from '../hooks/useAuth';

interface OnboardingSlide {
  eyebrow: string;
  headline: string;
  description: string;
}

const SLIDES: OnboardingSlide[] = [
  {
    eyebrow: 'Manajemen Perkebunan Modern',
    headline: 'YOUR PLANTATION, SMARTER.',
    description:
      'Kelola beragam komoditas perkebunan, pantau kondisi lapangan, dan ambil keputusan lebih cerdas dengan bantuan AI.',
  },
  {
    eyebrow: 'Cuaca & Analisis Visual',
    headline: 'PANTAU KONDISI SETIAP SAAT.',
    description:
      'Dapatkan prakiraan cuaca BMKG & Open-Meteo serta indikasi visual awal tanaman langsung dari kamera perangkat.',
  },
  {
    eyebrow: 'Human-in-the-Loop',
    headline: 'KENDALI PENUH DI TANGAN ANDA.',
    description:
      'Setiap draft rencana perawatan dari AI Agent selalu menunggu tinjauan dan persetujuan Anda sebelum dilaksanakan.',
  },
];

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [slideIndex, setSlideIndex] = useState(0);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const current = SLIDES[slideIndex];
  const isLast = slideIndex === SLIDES.length - 1;

  const finishOnboarding = () => {
    markOnboardingSeen();
    navigate('/login', { replace: true });
  };

  const handlePrimaryCta = () => {
    if (isLast) {
      finishOnboarding();
      return;
    }
    setSlideIndex((prev) => Math.min(prev + 1, SLIDES.length - 1));
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#153D29]">
      {/* Full-screen plantation photography (WebP primary with JPEG fallback) */}
      <picture className="pointer-events-none absolute inset-0 h-full w-full">
        <source srcSet="/assets/plantation-hero.webp" type="image/webp" />
        <img
          src="/assets/plantation-hero.jpg"
          alt="Hamparan perkebunan hijau Agrowana"
          decoding="async"
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
      </picture>

      {/* Rich dark green gradient overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(21,61,41,0.52) 0%, rgba(21,61,41,0.28) 34%, rgba(21,61,41,0.82) 70%, rgba(12,38,25,0.96) 100%)',
        }}
      />

      {/* Top bar: Brand + Skip */}
      <header
        className="relative z-10 flex items-center justify-between px-5 sm:px-8"
        style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top, 0px))' }}
      >
        <div className="flex items-center gap-2.5 rounded-2xl bg-white/14 px-3 py-2 backdrop-blur-md">
          <AgrowanaLogo size="xs" surface="dark" />
          <span className="text-sm font-extrabold tracking-[0.14em] text-white uppercase">
            AGROWANA
          </span>
        </div>

        <button
          type="button"
          onClick={finishOnboarding}
          className="cursor-pointer rounded-full border border-white/25 bg-white/12 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
        >
          Lewati
        </button>
      </header>

      {/* Bottom editorial content */}
      <main
        className="relative z-10 mt-auto w-full px-6 sm:mx-auto sm:max-w-lg"
        style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <div key={slideIndex} className="tp-fade-in-up space-y-4">
          <span className="inline-flex items-center rounded-full bg-[#8BCB65]/22 px-3 py-1 text-[11px] font-bold tracking-wide text-[#EAF4E4] uppercase backdrop-blur-xs">
            {current.eyebrow}
          </span>

          <h1 className="text-3xl leading-[1.08] font-extrabold tracking-tight text-white sm:text-4xl">
            {current.headline}
          </h1>

          <p className="max-w-md text-sm leading-relaxed text-[#E3EFE0] sm:text-base">
            {current.description}
          </p>
        </div>

        {/* Slide Indicators */}
        <div
          aria-label="Indikator halaman pengenalan"
          className="mt-7 flex items-center gap-2"
        >
          {SLIDES.map((slide, idx) => (
            <button
              key={slide.headline}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => setSlideIndex(idx)}
              className={`h-2 cursor-pointer rounded-full border-0 transition-all duration-300 ${
                idx === slideIndex
                  ? 'w-8 bg-[#8BCB65]'
                  : 'w-2 bg-white/35 hover:bg-white/60'
              }`}
            />
          ))}
        </div>

        {/* Primary CTA */}
        <div className="mt-7 space-y-3">
          <button
            type="button"
            onClick={handlePrimaryCta}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-0 bg-[#8BCB65] px-6 py-4 text-sm font-extrabold text-[#153D29] shadow-[0_12px_30px_rgba(0,0,0,0.28)] transition hover:bg-[#9BD578] active:scale-[0.99]"
          >
            <span>{isLast ? 'Mulai Sekarang' : 'Lanjut'}</span>
            <AppIcon name="arrow-forward-outline" className="text-lg" />
          </button>

          {!isLast && (
            <button
              type="button"
              onClick={finishOnboarding}
              className="w-full cursor-pointer border-0 bg-transparent py-2 text-xs font-semibold text-[#DCEAD5] transition hover:text-white"
            >
              Sudah punya akun? Masuk sekarang
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
