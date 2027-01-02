import React, { Suspense, lazy } from 'react';
import { IonApp, IonRouterOutlet, IonSplitPane, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { hasSeenOnboarding } from './components/common/onboardingHelpers';
import { RouteLoadingFallback } from './components/common/RouteLoadingFallback';
import { SplashScreen } from './components/common/SplashScreen';
import { AndroidUpdatePrompt } from './components/app-update/AndroidUpdatePrompt';
import { MobileBottomNav } from './components/navigation/MobileBottomNav';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AiChatProvider } from './contexts/AiChatContext';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './hooks/useAuth';
import {
  APP_MAIN_CONTENT_ID,
  AppShellContext,
} from './layouts/app-shell-context';
import { AppSidebarMenu } from './layouts/MainLayout';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';

// Lazy-loaded auth pages (secondary entry points)
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);

// Lazy-loaded feature pages (downloaded on demand per route)
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const OrchardsPage = lazy(() =>
  import('./pages/OrchardsPage').then((m) => ({ default: m.OrchardsPage })),
);
const OrchardDetailPage = lazy(() =>
  import('./pages/OrchardDetailPage').then((m) => ({ default: m.OrchardDetailPage })),
);
const BlockDetailPage = lazy(() =>
  import('./pages/BlockDetailPage').then((m) => ({ default: m.BlockDetailPage })),
);
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })),
);
const InventoryDetailPage = lazy(() =>
  import('./pages/InventoryDetailPage').then((m) => ({ default: m.InventoryDetailPage })),
);
const DoseRulesPage = lazy(() =>
  import('./pages/DoseRulesPage').then((m) => ({ default: m.DoseRulesPage })),
);
const SchedulesPage = lazy(() =>
  import('./pages/OperationsPages').then((m) => ({ default: m.SchedulesPage })),
);
const ApprovalsPage = lazy(() =>
  import('./pages/OperationsPages').then((m) => ({ default: m.ApprovalsPage })),
);
const RealizationsPage = lazy(() =>
  import('./pages/OperationsPages').then((m) => ({ default: m.RealizationsPage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const RecommendationsHistoryPage = lazy(() =>
  import('./pages/RecommendationsHistoryPage').then((m) => ({
    default: m.RecommendationsHistoryPage,
  })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })),
);

// Lazy-loaded global floating AI assistant (only fetched after user signs in)
const FloatingAiAssistant = lazy(() =>
  import('./components/ai/FloatingAiAssistant').then((m) => ({ default: m.FloatingAiAssistant })),
);

setupIonicReact({
  mode: 'md',
});

const PUBLIC_AUTH_ROUTES = ['/onboarding', '/login', '/register', '/forgot-password'];

const withSuspense = (node: React.ReactNode) => (
  <Suspense fallback={<RouteLoadingFallback />}>{node}</Suspense>
);

const AiAliasRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/ai-assistant${location.search}`} replace />;
};

const RootRedirect: React.FC = () => {
  const { user } = useAuth();
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to={hasSeenOnboarding() ? '/login' : '/onboarding'} replace />;
};

const AuthenticatedFloatingAi: React.FC = () => {
  const { user, accessToken } = useAuth();
  if (!user || !accessToken) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <FloatingAiAssistant />
    </Suspense>
  );
};

/**
 * Shell aplikasi tunggal: IonSplitPane, IonMenu, dan MobileBottomNav hanya di-mount
 * sekali di luar IonRouterOutlet agar perpindahan halaman mobile tetap mulus tanpa
 * duplikasi ID, menu registry corruption, atau overlay yang memblokir klik.
 */
const AppShell: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const isPublicRoute = PUBLIC_AUTH_ROUTES.some(
    (route) => location.pathname === route || location.pathname.startsWith(`${route}/`),
  );
  const showShell = Boolean(user) && !isPublicRoute;

  return (
    <AppShellContext.Provider value={true}>
      <IonSplitPane contentId={APP_MAIN_CONTENT_ID} when="lg" disabled={!showShell}>
        {showShell && <AppSidebarMenu />}
        <IonRouterOutlet id={APP_MAIN_CONTENT_ID} animated={false}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={withSuspense(<RegisterPage />)} />
            <Route path="/forgot-password" element={withSuspense(<ForgotPasswordPage />)} />
            <Route path="/preview" element={<Navigate to="/dashboard" replace />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>{withSuspense(<DashboardPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/orchards"
              element={
                <ProtectedRoute>{withSuspense(<OrchardsPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/orchards/:id"
              element={
                <ProtectedRoute>{withSuspense(<OrchardDetailPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/blocks/:id"
              element={
                <ProtectedRoute>{withSuspense(<BlockDetailPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/inventory"
              element={
                <ProtectedRoute>{withSuspense(<InventoryPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/inventory/:id"
              element={
                <ProtectedRoute>{withSuspense(<InventoryDetailPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/dose-rules"
              element={
                <ProtectedRoute>{withSuspense(<DoseRulesPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>{withSuspense(<ProfilePage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>{withSuspense(<SettingsPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/settings/about"
              element={
                <ProtectedRoute>{withSuspense(<AboutPage />)}</ProtectedRoute>
              }
            />

            <Route
              path="/detections"
              element={
                <ProtectedRoute>
                  <Navigate to="/ai-assistant" replace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/schedules"
              element={
                <ProtectedRoute>{withSuspense(<SchedulesPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/approvals"
              element={
                <ProtectedRoute>{withSuspense(<ApprovalsPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/realizations"
              element={
                <ProtectedRoute>{withSuspense(<RealizationsPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute>{withSuspense(<ReportsPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/recommendations"
              element={
                <ProtectedRoute>{withSuspense(<RecommendationsHistoryPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/recommendations/:id"
              element={
                <ProtectedRoute>{withSuspense(<RecommendationsHistoryPage />)}</ProtectedRoute>
              }
            />
            <Route
              path="/ai"
              element={
                <ProtectedRoute>
                  <AiAliasRedirect />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ai-assistant"
              element={
                <ProtectedRoute>{withSuspense(<AiAssistantPage />)}</ProtectedRoute>
              }
            />

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </IonRouterOutlet>
      </IonSplitPane>
      {showShell && <MobileBottomNav role="ORCHARD_MANAGER" />}
      <AuthenticatedFloatingAi />
    </AppShellContext.Provider>
  );
};

/**
 * Gerbang inisialisasi aplikasi: menahan render halaman login/dashboard sampai
 * status autentikasi benar-benar diketahui (menghindari flash layar).
 */
const AppRouterGate: React.FC = () => {
  const { loading, initError, retryInit } = useAuth();

  if (loading || initError) {
    return <SplashScreen error={initError} onRetry={retryInit} />;
  }

  return (
    <IonReactRouter>
      <AppShell />
    </IonReactRouter>
  );
};

export const App: React.FC = () => {
  return (
    <IonApp>
      <AndroidUpdatePrompt />
      <AuthProvider>
        <AiChatProvider>
          <AppRouterGate />
        </AiChatProvider>
      </AuthProvider>
    </IonApp>
  );
};

export default App;
