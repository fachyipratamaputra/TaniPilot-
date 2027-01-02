import React, { useContext, useRef } from 'react';

import { AppIcon } from '../components/common/AppIcon';
import { menuController } from '@ionic/core/components';
import { IonBadge, IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonItem, IonLabel, IonList, IonListHeader, IonMenu, IonPage, IonSplitPane, IonTitle, IonToolbar } from '@ionic/react';

import { useLocation, useNavigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { MobileBottomNav } from '../components/navigation/MobileBottomNav';
import { useAuth } from '../hooks/useAuth';

import {
  APP_MAIN_CONTENT_ID,
  APP_MAIN_MENU_ID,
  AppShellContext,
} from './app-shell-context';

interface NavItem {
  label: string;
  path: string;
  icon: string;
  badge?: string;
}

const PRIMARY_NAV: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: 'grid-outline' },
  { label: 'Kebun & Blok', path: '/orchards', icon: 'leaf-outline' },
  { label: 'Stok Bahan', path: '/inventory', icon: 'cube-outline' },
  { label: 'Aturan Dosis', path: '/dose-rules', icon: 'flask-outline' },
  { label: 'Jadwal Kerja', path: '/schedules', icon: 'calendar-outline' },
  { label: 'Persetujuan', path: '/approvals', icon: 'checkmark-done-circle-outline' },
  { label: 'Realisasi', path: '/realizations', icon: 'clipboard-outline' },
  { label: 'Laporan', path: '/reports', icon: 'analytics-outline' },
  { label: 'Rekomendasi AI', path: '/recommendations', icon: 'sparkles-outline' },
];

const ACCOUNT_NAV: NavItem[] = [
  { label: 'Profil Pengelola', path: '/profile', icon: 'person-circle-outline' },
  { label: 'Pengaturan', path: '/settings', icon: 'settings-outline' },
];

const isNavItemActive = (pathname: string, targetPath: string): boolean => {
  if (targetPath === '/dashboard') {
    return pathname === '/dashboard' || pathname === '/preview';
  }
  if (targetPath === '/orchards') {
    return (
      pathname === '/orchards' ||
      pathname.startsWith('/orchards/') ||
      pathname.startsWith('/blocks/')
    );
  }
  return pathname === targetPath || pathname.startsWith(`${targetPath}/`);
};

interface AppSidebarMenuProps {
  previewMode?: boolean;
}

export const AppSidebarMenu: React.FC<AppSidebarMenuProps> = ({ previewMode = false }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isDemo, signOut } = useAuth();
  const navigatingRef = useRef(false);

  const closeMenuIfOverlay = async () => {
    try {
      await menuController.close(APP_MAIN_MENU_ID);
    } catch {
      // Abaikan bila menu belum siap di lingkungan non-browser (jsdom)
    }
  };

  const handleNavigate = (targetPath: string) => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    void closeMenuIfOverlay().finally(() => {
      navigatingRef.current = false;
      if (location.pathname !== targetPath) {
        navigate(targetPath, { replace: true });
      }
    });
  };

  const handleLogout = async () => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    try {
      await closeMenuIfOverlay();
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      navigatingRef.current = false;
    }
  };

  return (
    <IonMenu menuId={APP_MAIN_MENU_ID} contentId={APP_MAIN_CONTENT_ID} type="overlay">
      <IonHeader className="ion-no-border">
        <IonToolbar
          style={
            {
              '--background': 'linear-gradient(135deg, #153D29 0%, #245B35 100%)',
              '--color': '#ffffff',
            } as React.CSSProperties
          }
        >
          <div className="flex items-center gap-3 px-4 py-3">
            <AgrowanaLogo size="sm" surface="dark" />
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold tracking-tight text-white">
                Agrowana
              </p>
              <p className="truncate text-[11px] font-medium text-[#DCEAD5]">
                Asisten Perkebunan AI
              </p>
            </div>
          </div>
        </IonToolbar>
      </IonHeader>

      <IonContent>
        <IonList lines="none" className="px-2 py-3">
          <IonListHeader className="px-3 text-[10px] font-bold tracking-[0.14em] text-[#7C887D] uppercase">
            Operasional Kebun
          </IonListHeader>
          {PRIMARY_NAV.map((item) => {
            const targetPath = previewMode && item.path === '/dashboard' ? '/preview' : item.path;
            const isActive = isNavItemActive(location.pathname, targetPath);
            return (
              <IonItem
                key={item.path}
                button
                detail={false}
                color={isActive ? 'light' : undefined}
                className={`my-0.5 min-h-[44px] overflow-hidden rounded-xl ${
                  isActive ? 'font-bold text-[#245B35]' : 'font-medium text-[#1F2D24]'
                }`}
                onClick={() => handleNavigate(targetPath)}
              >
                <AppIcon slot="start" name={item.icon} />
                <IonLabel className="text-sm">{item.label}</IonLabel>
                {item.badge ? (
                  <IonBadge slot="end" color="primary">
                    {item.badge}
                  </IonBadge>
                ) : null}
              </IonItem>
            );
          })}

          <IonListHeader className="mt-4 px-3 text-[10px] font-bold tracking-[0.14em] text-[#7C887D] uppercase">
            Akun Pengelola
          </IonListHeader>
          {ACCOUNT_NAV.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <IonItem
                key={item.path}
                button
                detail={false}
                color={isActive ? 'light' : undefined}
                className={`my-0.5 min-h-[44px] overflow-hidden rounded-xl ${
                  isActive ? 'font-bold text-[#245B35]' : 'font-medium text-[#1F2D24]'
                }`}
                onClick={() => handleNavigate(item.path)}
              >
                <AppIcon slot="start" name={item.icon} />
                <IonLabel className="text-sm">{item.label}</IonLabel>
              </IonItem>
            );
          })}
        </IonList>
      </IonContent>

      <IonFooter className="border-t border-[#E5EBE2] bg-white p-3.5">
        {user ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5 rounded-2xl bg-[#F6F8F3] p-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4E4] text-sm font-extrabold text-[#245B35]">
                {(user.fullName || user.email).slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[#1F2D24]">{user.fullName}</p>
                <p className="truncate text-[10px] text-[#7C887D]">
                  {isDemo ? 'Mode Demo · DATA DEMO' : user.email}
                </p>
              </div>
            </div>
            <IonButton
              expand="block"
              fill="outline"
              color="medium"
              size="small"
              onClick={handleLogout}
            >
              <AppIcon slot="start" name="log-out-outline" />
              {isDemo ? 'Keluar dari Mode Demo' : 'Keluar'}
            </IonButton>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="px-1 text-xs text-[#7C887D]">Belum masuk ke akun pengelola</p>
            <IonButton
              expand="block"
              color="primary"
              size="small"
              onClick={() => handleNavigate('/login')}
            >
              Masuk Pengelola
            </IonButton>
          </div>
        )}
      </IonFooter>
    </IonMenu>
  );
};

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
  const isInsideShell = useContext(AppShellContext);
  const navigate = useNavigate();
  const { user, isDemo } = useAuth();

  const pageNode = (
    <IonPage id={isInsideShell ? undefined : APP_MAIN_CONTENT_ID}>
      <IonHeader className="ion-no-border border-b border-[#E5EBE2]">
        <IonToolbar className="px-1">
          <IonButtons slot="start">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => void menuController.open(APP_MAIN_MENU_ID)}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[#1F2D24] transition hover:bg-[#EAF4E4]"
            >
              <AppIcon name="menu-outline" className="text-xl" />
            </button>
          </IonButtons>
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden pr-2 lg:hidden">
            <AgrowanaLogo size="sm" surface="light" />
            <span className="truncate text-sm font-extrabold text-[#1F2D24]">{title}</span>
            <IonTitle className="sr-only">{title}</IonTitle>
          </div>
          <IonTitle className="hidden text-base font-extrabold text-[#1F2D24] lg:block">
            {title}
          </IonTitle>
          <IonButtons slot="end" className="pr-2">
            {isDemo ? (
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900"
              >
                <AppIcon name="sparkles-outline" className="text-xs" />
                <span>Mode Demo</span>
              </button>
            ) : (
              <IonBadge
                color="light"
                className="hidden border border-[#245B35]/15 bg-[#EAF4E4] px-3 py-1 text-[11px] font-bold text-[#245B35] sm:inline-flex"
              >
                Pengelola Kebun
              </IonBadge>
            )}
            {user && (
              <button
                type="button"
                aria-label="Buka profil"
                onClick={() => navigate('/profile')}
                className="ml-1.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#E5EBE2] bg-[#EAF4E4] text-xs font-extrabold text-[#245B35] lg:hidden"
              >
                {(user.fullName || user.email).slice(0, 1).toUpperCase()}
              </button>
            )}
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className="ion-padding">
        <div className="tp-content-pad">{children}</div>
      </IonContent>

      {!isInsideShell && <MobileBottomNav role="ORCHARD_MANAGER" />}
    </IonPage>
  );

  if (isInsideShell) {
    return pageNode;
  }

  return (
    <IonSplitPane contentId={APP_MAIN_CONTENT_ID} when="lg">
      <AppSidebarMenu previewMode={previewMode} />
      {pageNode}
    </IonSplitPane>
  );
};
