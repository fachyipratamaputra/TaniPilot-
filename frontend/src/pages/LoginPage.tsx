import React, { useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonContent, IonPage, IonSpinner } from '@ionic/react';

import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { useAuth } from '../hooks/useAuth';

function mapAuthErrorToIndonesian(rawError: string): string {
  const lower = rawError.toLowerCase();
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return 'Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum diverifikasi. Silakan periksa kotak masuk email Anda terlebih dahulu.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Koneksi bermasalah. Periksa jaringan internet Anda lalu coba lagi.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.';
  }
  return rawError;
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, signIn, supabaseConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Email wajib diisi.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Format email tidak valid.');
      return;
    }
    if (!password) {
      setErrorMessage('Password wajib diisi.');
      return;
    }

    setSubmitting(true);
    const { error } = await signIn(trimmedEmail, password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(mapAuthErrorToIndonesian(error));
      return;
    }

    navigate('/dashboard', { replace: true });
  };

  return (
    <IonPage>
      <IonContent>
        <div className="tp-auth-bg relative flex min-h-full w-full flex-col justify-center overflow-x-hidden px-4 py-8 sm:px-6">
          {/* Subtle decorative botanical backdrop banner on top */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden opacity-20"
          >
            <picture>
              <source srcSet="/assets/plantation-hero.webp" type="image/webp" />
              <img
                src="/assets/plantation-hero.jpg"
                alt=""
                decoding="async"
                className="h-full w-full object-cover"
              />
            </picture>
            <div className="absolute inset-0 bg-gradient-to-b from-[#153D29]/40 via-[#EDF5E7]/75 to-[#EDF5E7]" />
          </div>

          <div className="relative z-10 mx-auto w-full max-w-[420px] space-y-5">
            {/* Brand Header */}
            <div className="text-center">
              <div className="mb-3.5 flex justify-center">
                <AgrowanaLogo size="lg" surface="light" />
              </div>
              <p className="text-[11px] font-extrabold tracking-[0.2em] text-[#245B35] uppercase">
                Agrowana
              </p>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1F2D24] sm:text-[26px]">
                Selamat Datang
              </h1>
              <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-[#7C887D]">
                Masuk ke Agrowana dan kelola perkebunan Anda dengan lebih cerdas.
              </p>
            </div>

            {!supabaseConfigured && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-xs">
                <div className="flex items-start gap-2.5">
                  <AppIcon
                    name="warning-outline"
                    className="mt-0.5 shrink-0 text-base text-amber-700"
                  />
                  <div>
                    <p className="font-bold">Supabase Auth belum dikonfigurasi</p>
                    <p className="mt-0.5 leading-relaxed">
                      Isi <code>VITE_SUPABASE_URL</code> dan{' '}
                      <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (atau{' '}
                      <code>VITE_SUPABASE_ANON_KEY</code>) di{' '}
                      <code>frontend/.env.local</code> untuk mengaktifkan login pengelola kebun.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Main Card */}
            <div className="rounded-[24px] border border-[#E5EBE2] bg-white p-6 shadow-[0_14px_38px_rgba(21,61,41,0.08)] sm:p-7">
              <div className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-[#EAF4E4] px-3 py-1 text-[11px] font-bold tracking-wide text-[#245B35]">
                <AppIcon name="shield-checkmark-outline" className="text-sm" />
                <span>AKUN PENGELOLA KEBUN</span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {/* Email */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-bold text-[#1F2D24]"
                  >
                    Email
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="mail-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="pengelola@perkebunan.id"
                      className="w-full rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] py-3.5 pr-4 pl-11 text-sm text-[#1F2D24] placeholder-[#7C887D]/70 transition outline-none focus:border-[#245B35] focus:bg-white focus:ring-4 focus:ring-[#245B35]/10"
                      required
                    />
                  </div>
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold text-[#1F2D24]"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="lock-closed-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] py-3.5 pr-11 pl-11 text-sm text-[#1F2D24] placeholder-[#7C887D]/70 transition outline-none focus:border-[#245B35] focus:bg-white focus:ring-4 focus:ring-[#245B35]/10"
                      required
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent text-[#7C887D] transition hover:bg-[#EAF4E4] hover:text-[#245B35]"
                    >
                      <AppIcon
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        className="text-lg"
                      />
                    </button>
                  </div>
                </div>

                {/* Session info + Forgot password */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                  <span className="font-medium text-[#7C887D]">
                    Sesi tersimpan aman otomatis
                  </span>

                  <Link
                    to="/forgot-password"
                    className="font-bold text-[#245B35] no-underline hover:underline"
                  >
                    Lupa kata sandi?
                  </Link>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-base" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !supabaseConfigured}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-0 bg-[#245B35] px-5 py-3.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(36,91,53,0.22)] transition hover:bg-[#153D29] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {submitting ? (
                    <>
                      <IonSpinner name="crescent" className="h-4 w-4 text-white" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <AppIcon name="log-in-outline" className="text-lg" />
                      <span>Masuk ke Agrowana</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 border-t border-[#E5EBE2] pt-4 text-center text-xs text-[#7C887D]">
                Belum punya akun pengelola?{' '}
                <Link
                  to="/register"
                  className="font-bold text-[#245B35] no-underline hover:underline"
                >
                  Daftar di sini
                </Link>
              </div>
            </div>

            <div className="text-center">
              <Link
                to="/onboarding"
                className="text-xs font-medium text-[#7C887D] no-underline hover:text-[#245B35]"
              >
                Lihat pengenalan Agrowana
              </Link>
            </div>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};
