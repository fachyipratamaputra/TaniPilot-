import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { SplashScreen } from './common/SplashScreen';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading, initError, retryInit } = useAuth();
  const location = useLocation();

  if (loading || initError) {
    return <SplashScreen error={initError} onRetry={retryInit} />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
};
