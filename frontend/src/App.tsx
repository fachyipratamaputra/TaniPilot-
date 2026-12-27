import React from 'react';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Navigate, Route, Routes } from 'react-router-dom';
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
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';
import { OrchardDetailPage } from './pages/OrchardDetailPage';
import { OrchardsPage } from './pages/OrchardsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';

setupIonicReact({
  mode: 'md',
});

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
                  <ModulePlaceholderPage
                    title="Jadwal Pekerjaan"
                    stage="Tahap 4 — Human Approval"
                    description="Daftar dan kalender pekerjaan pemupukan, penyemprotan, inspeksi, dan pemangkasan."
                    plannedFeatures={[
                      'Draft jadwal dari AI hanya menjadi aktif setelah disetujui pengelola',
                      'Tampilan daftar dan kalender kegiatan',
                    ]}
                  />
                }
              />
              <Route
                path="/approvals"
                element={
                  <ModulePlaceholderPage
                    title="Persetujuan Rencana AI"
                    stage="Tahap 4 — Human Approval"
                    description="Tinjau rencana kerja AI lengkap dengan konteks cuaca, stok, aturan dosis, dan keterbatasan."
                    plannedFeatures={[
                      'Tombol Setujui, Ubah, atau Tolak beserta catatan keputusan',
                      'Audit log setiap keputusan pengelola',
                    ]}
                  />
                }
              />
              <Route
                path="/realizations"
                element={
                  <ModulePlaceholderPage
                    title="Realisasi Pekerjaan"
                    stage="Tahap 4 — Human Approval"
                    description="Konfirmasi pelaksanaan lapangan dan pemakaian bahan aktual sebelum stok dikurangi."
                    plannedFeatures={[
                      'Pengurangan stok transaksional & idempoten berdasarkan pemakaian aktual',
                      'Catatan hasil pengamatan dan foto dokumentasi opsional',
                    ]}
                  />
                }
              />
              <Route
                path="/reports"
                element={
                  <ModulePlaceholderPage
                    title="Laporan Perkebunan"
                    stage="Tahap 5 — Penyelesaian"
                    description="Rekap pekerjaan, deteksi, penggunaan pupuk/pestisida, dan pergerakan stok."
                    plannedFeatures={[
                      'Kartu statistik, tabel aktivitas per blok, dan grafik ringkasan',
                    ]}
                  />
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
