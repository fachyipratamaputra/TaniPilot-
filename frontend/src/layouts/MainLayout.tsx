import React from 'react';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonMenu,
  IonMenuButton,
  IonMenuToggle,
  IonPage,
  IonSplitPane,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import {
  analyticsOutline,
  calendarOutline,
  cameraOutline,
  checkmarkDoneCircleOutline,
  clipboardOutline,
  cubeOutline,
  flaskOutline,
  gridOutline,
  leafOutline,
  logOutOutline,
  personCircleOutline,
  settingsOutline,
  sparklesOutline,
} from 'ionicons/icons';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

interface NavItem {
  label: string;
  path: string;
  icon: string;
  badge?: string;
}

const PRIMARY_NAV: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: gridOutline },
  { label: 'Kebun & Blok', path: '/orchards', icon: leafOutline },
  { label: 'Deteksi Tanaman', path: '/detections', icon: cameraOutline },
  { label: 'Stok Bahan', path: '/inventory', icon: cubeOutline },
  { label: 'Aturan Dosis', path: '/dose-rules', icon: flaskOutline },
  { label: 'Jadwal Kerja', path: '/schedules', icon: calendarOutline },
  { label: 'Persetujuan', path: '/approvals', icon: checkmarkDoneCircleOutline },
  { label: 'Realisasi', path: '/realizations', icon: clipboardOutline },
  { label: 'Laporan', path: '/reports', icon: analyticsOutline },
  { label: 'TaniPilot AI', path: '/ai-assistant', icon: sparklesOutline, badge: 'Agent' },
];

const ACCOUNT_NAV: NavItem[] = [
  { label: 'Profil Pengelola', path: '/profile', icon: personCircleOutline },
  { label: 'Pengaturan', path: '/settings', icon: settingsOutline },
];

const MOBILE_BAR_NAV: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: gridOutline },
  { label: 'Kebun', path: '/orchards', icon: leafOutline },
  { label: 'Deteksi', path: '/detections', icon: cameraOutline },
  { label: 'Persetujuan', path: '/approvals', icon: checkmarkDoneCircleOutline },
  { label: 'AI Agent', path: '/ai-assistant', icon: sparklesOutline },
];

interface MainLayoutProps {
  title: string;
  previewMode?: boolean;
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({
  title,
  previewMode = false,
  children,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <IonSplitPane contentId="tanipilot-main-content" when="lg">
      <IonMenu contentId="tanipilot-main-content" type="overlay">
        <IonHeader>
          <IonToolbar color="primary">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white">
                <IonIcon icon={leafOutline} className="text-xl" />
              </div>
              <div>
                <p className="text-base font-bold leading-tight text-white">TaniPilot</p>
                <p className="text-[11px] text-emerald-100">Pengelola Perkebunan AI</p>
              </div>
            </div>
          </IonToolbar>
        </IonHeader>

        <IonContent>
          <IonList lines="none" className="py-2">
            <IonListHeader className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Operasional Kebun
            </IonListHeader>
            {PRIMARY_NAV.map((item) => {
              const targetPath = previewMode && item.path === '/dashboard' ? '/preview' : item.path;
              const isActive = location.pathname === targetPath;
              return (
                <IonMenuToggle key={item.path} autoHide={false}>
                  <IonItem
                    button
                    detail={false}
                    color={isActive ? 'light' : undefined}
                    className={isActive ? 'font-semibold text-[#1b6b3a]' : 'text-slate-700'}
                    onClick={() => navigate(targetPath)}
                  >
                    <IonIcon
                      slot="start"
                      icon={item.icon}
                      color={isActive ? 'primary' : 'medium'}
                    />
                    <IonLabel>{item.label}</IonLabel>
                    {item.badge ? (
                      <IonBadge slot="end" color="primary">
                        {item.badge}
                      </IonBadge>
                    ) : null}
                  </IonItem>
                </IonMenuToggle>
              );
            })}

            <IonListHeader className="mt-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Akun Pengelola
            </IonListHeader>
            {ACCOUNT_NAV.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <IonMenuToggle key={item.path} autoHide={false}>
                  <IonItem
                    button
                    detail={false}
                    color={isActive ? 'light' : undefined}
                    onClick={() => navigate(item.path)}
                  >
                    <IonIcon
                      slot="start"
                      icon={item.icon}
                      color={isActive ? 'primary' : 'medium'}
                    />
                    <IonLabel>{item.label}</IonLabel>
                  </IonItem>
                </IonMenuToggle>
              );
            })}
          </IonList>
        </IonContent>

        <IonFooter className="border-t border-slate-200 bg-white p-3">
          {user ? (
            <div className="space-y-2">
              <div className="px-1">
                <p className="truncate text-sm font-semibold text-slate-800">{user.fullName}</p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              <IonButton
                expand="block"
                fill="outline"
                color="medium"
                size="small"
                onClick={handleLogout}
              >
                <IonIcon slot="start" icon={logOutOutline} />
                Keluar
              </IonButton>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="px-1 text-xs text-amber-800">Mode Pratinjau Tahap 1 (Belum Login)</p>
              <IonButton
                expand="block"
                color="primary"
                size="small"
                onClick={() => navigate('/login')}
              >
                Masuk Pengelola
              </IonButton>
            </div>
          )}
        </IonFooter>
      </IonMenu>

      <IonPage id="tanipilot-main-content">
        <IonHeader>
          <IonToolbar>
            <IonButtons slot="start">
              <IonMenuButton />
            </IonButtons>
            <IonTitle className="text-base font-bold text-[#102116]">{title}</IonTitle>
            <IonButtons slot="end" className="pr-2">
              {previewMode ? (
                <span className="tp-badge-simulation">PRATINJAU LOKAL</span>
              ) : (
                <IonBadge color="success" className="px-2.5 py-1 text-[11px]">
                  Pengelola Kebun
                </IonBadge>
              )}
            </IonButtons>
          </IonToolbar>
        </IonHeader>

        <IonContent className="ion-padding">{children}</IonContent>

        {/* Bottom navigation bar on mobile/tablet screens */}
        <IonFooter className="border-t border-slate-200 bg-white lg:hidden">
          <nav
            aria-label="Navigasi Cepat Mobile"
            className="grid grid-cols-5 items-center py-1.5"
          >
            {MOBILE_BAR_NAV.map((item) => {
              const targetPath = previewMode && item.path === '/dashboard' ? '/preview' : item.path;
              const isActive = location.pathname === targetPath;
              return (
                <Link
                  key={item.path}
                  to={targetPath}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] no-underline ${
                    isActive ? 'font-bold text-[#1b6b3a]' : 'text-slate-500'
                  }`}
                >
                  <IonIcon icon={item.icon} className="text-lg" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </IonFooter>
      </IonPage>
    </IonSplitPane>
  );
};
