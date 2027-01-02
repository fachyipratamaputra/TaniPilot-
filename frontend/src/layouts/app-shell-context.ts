import { createContext } from 'react';

export const APP_MAIN_CONTENT_ID = 'tanipilot-main-content';
export const APP_MAIN_MENU_ID = 'tanipilot-main-menu';

/**
 * Penanda bahwa halaman sedang dirender di dalam AppShell tunggal di App.tsx,
 * sehingga IonSplitPane, IonMenu, dan MobileBottomNav hanya di-mount SEKALI
 * (mencegah duplikasi id, menu registry corruption, dan klik terblokir).
 */
export const AppShellContext = createContext<boolean>(false);
