import React, { useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonContent, IonPage, IonSpinner } from '@ionic/react';

import { Link, Navigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { useAuth } from '../hooks/useAuth';

export const ForgotPasswordPage: React.FC = () => {
  const { user, resetPassword, supabaseConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSentMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Masukkan alamat email akun Anda terlebih dahulu.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Format email tidak valid.');
      return;
    }

    setSubmitting(true);
    const { error } = await resetPassword(trimmedEmail);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    setSentMessage(
      'Tautan pemulihan kata sandi telah dikirim jika email tersebut terdaftar pada Agrowana.',
    );
  };

  return (
    <IonPage>
      <IonContent>
        <div className="tp-auth-bg flex min-h-full w-full flex-col justify-center overflow-x-hidden px-4 py-8 sm:px-6">
          <div className="mx-auto w-full max-w-[420px] space-y-5">
            <div className="text-center">
              <div className="mb-3 flex justify-center">
                <AgrowanaLogo size="lg" surface="light" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2D24]">
                Lupa Kata Sandi
              </h1>
              <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-[#7C887D]">
                Kami akan mengirimkan tautan pemulihan ke alamat email pengelola kebun Anda.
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
                      <code>frontend/.env.local</code> untuk mengaktifkan pemulihan kata sandi.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-[24px] border border-[#E5EBE2] bg-white p-6 shadow-[0_14px_38px_rgba(21,61,41,0.08)] sm:p-7">
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="block text-xs font-bold text-[#1F2D24]">
                    Email Terdaftar
                  </label>
                  <div className="relative flex items-center">
                    <AppIcon
                      name="mail-outline"
                      className="pointer-events-none absolute left-3.5 text-lg text-[#7C887D]"
                    />
                    <input
                      id="reset-email"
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

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-base" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {sentMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-2xl border border-[#BBD9AF] bg-[#EAF4E4] px-3.5 py-2.5 text-xs font-medium text-[#153D29]"
                  >
                    <AppIcon name="checkmark-circle-outline" className="mt-0.5 shrink-0 text-base" />
                    <span>{sentMessage}</span>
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
                      <span>Mengirim tautan...</span>
                    </>
                  ) : (
                    <>
                      <AppIcon name="send-outline" className="text-base" />
                      <span>Kirim Tautan Pemulihan</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 border-t border-[#E5EBE2] pt-4 text-center">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#245B35] no-underline hover:underline"
                >
                  <AppIcon name="arrow-back-outline" className="text-sm" />
                  <span>Kembali ke halaman masuk</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};
