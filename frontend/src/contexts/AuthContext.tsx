import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { apiClient } from '../services/api';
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
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!supabaseClient) {
      setLoading(false);
      return;
    }

    let active = true;
    supabaseClient.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setLoading(false);
    });

    const { data: subscription } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.access_token) {
      return;
    }
    apiClient.getAuthSession(session.access_token).catch(() => undefined);
  }, [session?.access_token]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabaseClient) {
      return { error: 'Supabase belum dikonfigurasi pada environment frontend.' };
    }
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    return { error: error ? error.message : null };
  }, []);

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
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: mapSessionToUser(session),
      session,
      accessToken: session?.access_token ?? null,
      loading,
      supabaseConfigured: isSupabaseConfigured,
      signIn,
      signUp,
      resetPassword,
      signOut,
    }),
    [loading, resetPassword, session, signIn, signOut, signUp],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
