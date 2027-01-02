import React, { useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonContent, IonPage, IonSpinner } from '@ionic/react';

import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { useAuth } from '../hooks/useAuth';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, signUp, supabaseConfigured } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      setErrorMessage('Nama lengkap, email, dan kata sandi wajib diisi.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Format email tidak valid.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Kata sandi minimal 8 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    const { error, needsEmailConfirmation } = await signUp(trimmedName, trimmedEmail, password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    if (needsEmailConfirmation) {
      setSuccessMessage(
        'Registrasi berhasil. Silakan periksa email Anda untuk verifikasi sebelum masuk.',
      );
      return;
    }

    navigate('/dashboard', { replace: true });
  };

  return (
    <IonPage>
      <IonContent>
        <div className="tp-auth-bg relative flex min-h-full w-full flex-col justify-center overflow-x-hidden px-4 py-8 sm:px-6">
          <div className="relative z-10 mx-auto w-full max-w-[440px] space-y-5">
            <div className="text-center">
              <div className="mb-3 flex justify-center">
                <AgrowanaLogo size="lg" surface="light" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2D24]">
                Registrasi Pengelola Kebun
              </h1>
              <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-[#7C887D]">
                Buat akun tunggal Pengelola Kebun untuk mulai mengelola lahan Anda.
              </p>
            </div>

            {!supabaseConfigured && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                <div className="flex items-start gap-2.5">
                  <AppIcon
                    name="warning-outline"
                    className="mt-0.5 shrink-0 text-base text-amber-700"
                  />
                  <div>
                    <p className="font-bold">Supabase Auth belum dikonfigurasi</p>
                    <p className="mt-0.5">
                      Lengkapi <code>VITE_SUPABASE_URL</code> dan{' '}
                      <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (atau{' '}
                      <code>VITE_SUPABASE_ANON_KEY</code>) di{' '}
                      <code>frontend/.env.local</code> untuk mengaktifkan registrasi.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-[24px] border border-[#E5EBE2] bg-white p-6 shadow-[0_14px_38px_rgba(21,61,41,0.08)] sm:p-7">
              <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-[#EAF4E4] px-3 py-1 text-[11px] font-bold tracking-wide text-[#245B35]">
                <AppIcon name="shield-checkmark-outline" className="text-sm" />
                <span>PERAN AKUN: PENGELOLA KEBUN</span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="reg-name" className="block text-xs font-bold text-[#1F2D24]">
                    Nama Lengkap
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="person-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="reg-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Contoh: Budi Santoso"
                      className="w-full rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] py-3.5 pr-4 pl-11 text-sm text-[#1F2D24] placeholder-[#7C887D]/70 transition outline-none focus:border-[#245B35] focus:bg-white focus:ring-4 focus:ring-[#245B35]/10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-email" className="block text-xs font-bold text-[#1F2D24]">
                    Email
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="mail-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="pengelola@kebunjeruk.id"
                      className="w-full rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] py-3.5 pr-4 pl-11 text-sm text-[#1F2D24] placeholder-[#7C887D]/70 transition outline-none focus:border-[#245B35] focus:bg-white focus:ring-4 focus:ring-[#245B35]/10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="block text-xs font-bold text-[#1F2D24]">
                    Kata Sandi
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="lock-closed-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-bold text-[#1F2D24]"
                  >
                    Konfirmasi Kata Sandi
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="lock-closed-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="reg-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="w-full rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] py-3.5 pr-11 pl-11 text-sm text-[#1F2D24] placeholder-[#7C887D]/70 transition outline-none focus:border-[#245B35] focus:bg-white focus:ring-4 focus:ring-[#245B35]/10"
                      required
                    />
                    <button
                      type="button"
                      aria-label={
                        showConfirmPassword
                          ? 'Sembunyikan konfirmasi kata sandi'
                          : 'Lihat konfirmasi kata sandi'
                      }
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent text-[#7C887D] transition hover:bg-[#EAF4E4] hover:text-[#245B35]"
                    >
                      <AppIcon
                        name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                        className="text-lg"
                      />
                    </button>
                  </div>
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

                {successMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-2xl border border-[#BBD9AF] bg-[#EAF4E4] px-3.5 py-2.5 text-xs font-medium text-[#153D29]"
                  >
                    <AppIcon name="checkmark-circle-outline" className="mt-0.5 shrink-0 text-base" />
                    <span>{successMessage}</span>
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
                      <span>Mendaftarkan...</span>
                    </>
                  ) : (
                    <>
                      <AppIcon name="person-add-outline" className="text-lg" />
                      <span>Daftar sebagai Pengelola Kebun</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 border-t border-[#E5EBE2] pt-4 text-center text-xs text-[#7C887D]">
                Sudah punya akun?{' '}
                <Link to="/login" className="font-bold text-[#245B35] no-underline hover:underline">
                  Masuk ke akun
                </Link>
              </div>
            </div>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};
