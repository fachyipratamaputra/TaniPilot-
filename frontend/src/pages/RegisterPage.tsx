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
import { leafOutline, personAddOutline, warningOutline } from 'ionicons/icons';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, signUp, supabaseConfigured } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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

    if (!fullName.trim() || !email.trim() || !password) {
      setErrorMessage('Nama lengkap, email, dan kata sandi wajib diisi.');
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
    const { error, needsEmailConfirmation } = await signUp(fullName.trim(), email.trim(), password);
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
      <IonContent className="ion-padding">
        <div className="mx-auto flex min-h-full max-w-md flex-col justify-center py-6">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1b6b3a] text-white shadow-md">
              <IonIcon icon={leafOutline} className="text-3xl" />
            </div>
            <h1 className="text-2xl font-bold text-[#102116]">Registrasi Pengelola Kebun</h1>
            <p className="mt-1 text-sm text-slate-600">
              Buat akun tunggal Pengelola Kebun untuk TaniPilot
            </p>
          </div>

          {!supabaseConfigured && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <IonIcon icon={warningOutline} className="mt-0.5 shrink-0 text-base text-amber-700" />
                <div>
                  <p className="font-bold">Supabase Auth belum dikonfigurasi</p>
                  <p className="mt-0.5">
                    Lengkapi <code>VITE_SUPABASE_URL</code> dan{' '}
                    <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (atau{' '}
                    <code>VITE_SUPABASE_ANON_KEY</code>) di <code>frontend/.env.local</code> untuk
                    mengaktifkan registrasi.
                  </p>
                </div>
              </div>
            </div>
          )}

          <IonCard>
            <IonCardContent className="p-5">
              <form onSubmit={handleSubmit} className="space-y-4">
                <IonList lines="full" className="rounded-xl border border-slate-200">
                  <IonItem>
                    <IonInput
                      label="Nama Pengelola"
                      labelPlacement="stacked"
                      value={fullName}
                      placeholder="Contoh: Budi Santoso"
                      onIonInput={(e) => setFullName(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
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
                  <IonItem>
                    <IonInput
                      label="Kata Sandi"
                      labelPlacement="stacked"
                      type="password"
                      value={password}
                      placeholder="Minimal 8 karakter"
                      onIonInput={(e) => setPassword(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                  <IonItem lines="none">
                    <IonInput
                      label="Konfirmasi Kata Sandi"
                      labelPlacement="stacked"
                      type="password"
                      value={confirmPassword}
                      placeholder="Ulangi kata sandi"
                      onIonInput={(e) => setConfirmPassword(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                </IonList>

                {errorMessage && (
                  <IonText color="danger" className="block text-xs font-medium">
                    {errorMessage}
                  </IonText>
                )}

                {successMessage && (
                  <IonText color="success" className="block text-xs font-medium">
                    {successMessage}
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
                    <IonIcon slot="start" icon={personAddOutline} />
                  )}
                  Daftar sebagai Pengelola Kebun
                </IonButton>
              </form>

              <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm">
                <p className="text-slate-600">
                  Sudah punya akun?{' '}
                  <Link to="/login" className="font-semibold text-[#1b6b3a] no-underline">
                    Masuk ke akun
                  </Link>
                </p>
              </div>
            </IonCardContent>
          </IonCard>
        </div>
      </IonContent>
    </IonPage>
  );
};
