import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { apiClient } from '../services/api';
import { getErrorStatus, isNetworkFetchError, isTimeoutError } from '../services/apiBase';
import { isSupabaseConfigured, supabaseClient } from '../services/supabase';
import type { ManagerUser } from '../types';
import { AuthContext, AuthContextValue } from './auth-context';

function mapSessionToUser(session: Session | null): ManagerUser | null {
  if (!session?.user?.email) {
    return null;
  }
  const metadataName = session.user.user_metadata?.full_name;
  return {
    id: session.user.id,
    email: session.user.email,
    fullName:
      typeof metadataName === 'string' && metadataName.trim() ? metadataName : session.user.email,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [initError, setInitError] = useState<string | null>(null);
  const [initAttempt, setInitAttempt] = useState(0);

  useEffect(() => {
    if (!supabaseClient) {
      setInitError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setInitError(null);

    supabaseClient.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSession(null);
          setInitError(null);
          setLoading(false);
          return;
        }
        setSession(data.session ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setInitError(
          'Gagal memverifikasi sesi aplikasi. Periksa koneksi internet Anda lalu coba lagi.',
        );
        setLoading(false);
      });

    const { data: subscription } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setInitError(null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [initAttempt]);

  const retryInit = useCallback(() => {
    setInitAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const token = session?.access_token;
    if (!token) {
      setIsDemo(false);
      return;
    }
    let active = true;
    apiClient
      .getAuthSession(token)
      .then((res) => {
        if (!active) return;
        setIsDemo(Boolean(res.isDemo));
      })
      .catch(() => {
        // Jangan mengubah state isDemo ke true jika verifikasi backend gagal.
      });
    return () => {
      active = false;
    };
  }, [session?.access_token, session?.user?.id]);

  // Pastikan flag isDemo langsung direset saat identitas pengguna berganti atau keluar.
  useEffect(() => {
    if (!session?.user?.id) {
      setIsDemo(false);
    }
  }, [session?.user?.id]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabaseClient) {
      return { error: 'Supabase belum dikonfigurasi pada environment frontend.' };
    }
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (!error) {
      setIsDemo(false);
    }
    return { error: error ? error.message : null };
  }, []);

  const signInDemo = useCallback(async () => {
    if (!supabaseClient) {
      return { error: 'Supabase belum dikonfigurasi pada environment frontend.' };
    }
    try {
      const demo = await apiClient.startDemoSession();
      const { error } = await supabaseClient.auth.setSession({
        access_token: demo.session.access_token,
        refresh_token: demo.session.refresh_token,
      });
      if (error) {
        if (isTimeoutError(error)) {
          return {
            error:
              'Permintaan membutuhkan waktu terlalu lama. Server mungkin sedang sibuk, silakan coba beberapa saat lagi.',
          };
        }
        if (isNetworkFetchError(error)) {
          return {
            error:
              'Tidak dapat terhubung ke server kebun. Periksa koneksi internet Anda lalu coba lagi.',
          };
        }
        return { error: 'Proses pembentukan sesi login gagal. Silakan coba lagi.' };
      }
      setIsDemo(true);
      return { error: null };
    } catch (err) {
      if (isTimeoutError(err)) {
        return {
          error:
            'Permintaan membutuhkan waktu terlalu lama. Server mungkin sedang sibuk, silakan coba beberapa saat lagi.',
        };
      }
      const status = getErrorStatus(err);
      if (status === 401 || status === 403) {
        return {
          error: 'Autentikasi atau akses ditolak. Silakan coba lagi atau hubungi pengelola aplikasi.',
        };
      }
      if (status === 429) {
        return { error: 'Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.' };
      }
      if (status === 404) {
        return { error: 'Endpoint Mode Demo belum tersedia pada backend yang sedang dipakai.' };
      }
      if (status !== undefined && status >= 500) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          msg.includes('belum diaktifkan') ||
          msg.includes('konfigurasi akun demo') ||
          (msg.includes('supabase') && (msg.includes('tidak dapat dijangkau') || msg.includes('gangguan')))
        ) {
          return { error: (err as Error).message };
        }
        return { error: 'Server sedang mengalami gangguan sementara. Silakan coba beberapa saat lagi.' };
      }
      if (isNetworkFetchError(err)) {
        return {
          error:
            'Tidak dapat terhubung ke server kebun. Periksa koneksi internet Anda lalu coba lagi.',
        };
      }
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Mode demo belum dapat digunakan saat ini. Silakan coba lagi.',
      };
    }
  }, []);

  const resetDemoData = useCallback(async () => {
    const token = session?.access_token;
    if (!token || !isDemo) {
      return { error: 'Reset data demo hanya tersedia pada sesi Mode Demo.' };
    }
    try {
      await apiClient.resetDemoData(token);
      return { error: null };
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memulai ulang data demo. Silakan coba lagi.',
      };
    }
  }, [isDemo, session?.access_token]);

  const signUp = useCallback(async (fullName: string, email: string, password: string) => {
    if (!supabaseClient) {
      return {
        error: 'Supabase belum dikonfigurasi pada environment frontend.',
        needsEmailConfirmation: false,
      };
    }

    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: 'ORCHARD_MANAGER',
        },
      },
    });

    if (error) {
      return { error: error.message, needsEmailConfirmation: false };
    }

    return {
      error: null,
      needsEmailConfirmation: !data.session,
    };
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!supabaseClient) {
      return { error: 'Supabase belum dikonfigurasi pada environment frontend.' };
    }
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    return { error: error ? error.message : null };
  }, []);

  const signOut = useCallback(async () => {
    setIsDemo(false);
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: mapSessionToUser(session),
      session,
      accessToken: session?.access_token ?? null,
      loading,
      initError,
      retryInit,
      isDemo,
      supabaseConfigured: isSupabaseConfigured,
      signIn,
      signInDemo,
      resetDemoData,
      signUp,
      resetPassword,
      signOut,
    }),
    [
      initError,
      isDemo,
      loading,
      resetDemoData,
      resetPassword,
      retryInit,
      session,
      signIn,
      signInDemo,
      signOut,
      signUp,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
