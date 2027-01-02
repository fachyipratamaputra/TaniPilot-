import { createContext } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { ManagerUser } from '../types';

export interface AuthContextValue {
  user: ManagerUser | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  initError?: string | null;
  retryInit?: () => void;
  supabaseConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<{ error: string | null; needsEmailConfirmation: boolean }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
