import React from 'react';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { FloatingAiAssistant } from './components/ai/FloatingAiAssistant';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AiChatProvider } from './contexts/AiChatContext';
import { AuthProvider } from './contexts/AuthContext';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { BlockDetailPage } from './pages/BlockDetailPage';
import { DashboardPage } from './pages/DashboardPage';
import { DoseRulesPage } from './pages/DoseRulesPage';
import { InventoryDetailPage } from './pages/InventoryDetailPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import {
  ApprovalsPage,
  RealizationsPage,
  ReportsPage,
  SchedulesPage,
} from './pages/OperationsPages';
import { OrchardDetailPage } from './pages/OrchardDetailPage';
import { OrchardsPage } from './pages/OrchardsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';

setupIonicReact({
  mode: 'md',
});

const AiAliasRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/ai-assistant${location.search}`} replace />;
};

export const App: React.FC = () => {
  return (
    <IonApp>
      <AuthProvider>
        <AiChatProvider>
          <IonReactRouter>
            <IonRouterOutlet>
              <Routes>
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/preview" element={<Navigate to="/dashboard" replace />} />

              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orchards"
                element={
                  <ProtectedRoute>
                    <OrchardsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orchards/:id"
                element={
                  <ProtectedRoute>
                    <OrchardDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/blocks/:id"
                element={
                  <ProtectedRoute>
                    <BlockDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inventory"
                element={
                  <ProtectedRoute>
                    <InventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inventory/:id"
                element={
                  <ProtectedRoute>
                    <InventoryDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dose-rules"
                element={
                  <ProtectedRoute>
                    <DoseRulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/detections"
                element={
                  <ProtectedRoute>
                    <Navigate to="/ai-assistant?tab=detect" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/schedules"
                element={
                  <ProtectedRoute>
                    <SchedulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/approvals"
                element={
                  <ProtectedRoute>
                    <ApprovalsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/realizations"
                element={
                  <ProtectedRoute>
                    <RealizationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute>
                    <ReportsPage />
                  </ProtectedRoute>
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
                  <ProtectedRoute>
                    <AiAssistantPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </IonRouterOutlet>
          <FloatingAiAssistant />
        </IonReactRouter>
        </AiChatProvider>
      </AuthProvider>
    </IonApp>
  );
};

export default App;
