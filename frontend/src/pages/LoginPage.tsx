import React, { useState } from 'react';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonPage,
  IonSpinner,
  IonText,
} from '@ionic/react';
import { leafOutline, logInOutline, shieldCheckmarkOutline, warningOutline } from 'ionicons/icons';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, signIn, resetPassword, supabaseConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Email dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    const { error } = await signIn(email.trim(), password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    navigate('/dashboard', { replace: true });
  };

  const handleForgotPassword = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    if (!email.trim()) {
      setErrorMessage('Masukkan email terlebih dahulu untuk pemulihan kata sandi.');
      return;
    }
    const { error } = await resetPassword(email.trim());
    if (error) {
      setErrorMessage(error);
    } else {
      setInfoMessage('Tautan pemulihan kata sandi telah dikirim jika email terdaftar.');
    }
  };

  return (
    <IonPage>
      <IonContent className="ion-padding">
        <div className="mx-auto flex min-h-full max-w-md flex-col justify-center py-6">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1b6b3a] text-white shadow-md">
              <IonIcon icon={leafOutline} className="text-3xl" />
            </div>
            <h1 className="text-2xl font-bold text-[#102116]">TaniPilot</h1>
            <p className="mt-1 text-sm text-slate-600">
              AI Agent untuk Pengelolaan Perkebunan dengan Persetujuan Manusia
            </p>
          </div>

          {!supabaseConfigured && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <IonIcon icon={warningOutline} className="mt-0.5 shrink-0 text-base text-amber-700" />
                <div>
                  <p className="font-bold">Supabase Auth belum dikonfigurasi</p>
                  <p className="mt-0.5">
                    Isi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                    (atau <code>VITE_SUPABASE_ANON_KEY</code>) di{' '}
                    <code>frontend/.env.local</code> untuk mengaktifkan login pengelola kebun.
                  </p>
                </div>
              </div>
            </div>
          )}

          <IonCard>
            <IonCardContent className="p-5">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-[#1b6b3a]">
                <IonIcon icon={shieldCheckmarkOutline} />
                <span>AKUN PENGELOLA KEBUN</span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <IonList lines="full" className="rounded-xl border border-slate-200">
                  <IonItem>
                    <IonInput
                      label="Email"
                      labelPlacement="stacked"
                      type="email"
                      value={email}
                      placeholder="pengelola@kebunjeruk.id"
                      onIonInput={(e) => setEmail(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                  <IonItem lines="none">
                    <IonInput
                      label="Kata Sandi"
                      labelPlacement="stacked"
                      type="password"
                      value={password}
                      placeholder="Masukkan kata sandi"
                      onIonInput={(e) => setPassword(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                </IonList>

                {errorMessage && (
                  <IonText color="danger" className="block text-xs font-medium">
                    {errorMessage}
                  </IonText>
                )}

                {infoMessage && (
                  <IonText color="success" className="block text-xs font-medium">
                    {infoMessage}
                  </IonText>
                )}

                <IonButton
                  type="submit"
                  expand="block"
                  color="primary"
                  disabled={submitting || !supabaseConfigured}
                >
                  {submitting ? (
                    <IonSpinner name="crescent" className="mr-2" />
                  ) : (
                    <IonIcon slot="start" icon={logInOutline} />
                  )}
                  Masuk sebagai Pengelola Kebun
                </IonButton>

                {supabaseConfigured && (
                  <IonButton
                    type="button"
                    fill="clear"
                    size="small"
                    expand="block"
                    onClick={handleForgotPassword}
                  >
                    Lupa kata sandi? Kirim tautan pemulihan
                  </IonButton>
                )}
              </form>

              <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-center text-sm">
                <p className="text-slate-600">
                  Belum punya akun pengelola?{' '}
                  <Link to="/register" className="font-semibold text-[#1b6b3a] no-underline">
                    Daftar di sini
                  </Link>
                </p>
                <IonButton
                  expand="block"
                  fill="outline"
                  color="secondary"
                  size="small"
                  onClick={() => navigate('/preview')}
                >
                  Buka Pratinjau Fondasi &amp; DATA SIMULASI (Tahap 1)
                </IonButton>
              </div>
            </IonCardContent>
          </IonCard>
        </div>
      </IonContent>
    </IonPage>
  );
};
