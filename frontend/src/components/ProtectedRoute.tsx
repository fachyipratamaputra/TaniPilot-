import React from 'react';
import { IonSpinner } from '@ionic/react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5]">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <IonSpinner name="crescent" color="primary" />
          <p className="text-sm font-medium">Memverifikasi sesi pengelola kebun...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
};
