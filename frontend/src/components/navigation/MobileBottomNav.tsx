import React from 'react';

import { AppIcon } from '../common/AppIcon';

import { useLocation, useNavigate } from 'react-router-dom';
import type { AccountRole } from '../../types';

interface BottomNavItem {
  id: string;
  label: string;
  path: string;
  icon: string;
  activeIcon: string;
  matchPrefixes: string[];
  featured?: boolean;
}

const ORCHARD_MANAGER_BOTTOM_NAV: BottomNavItem[] = [
  {
    id: 'home',
    label: 'Home',
    path: '/dashboard',
    icon: 'home-outline',
    activeIcon: 'home',
    matchPrefixes: ['/dashboard', '/preview'],
  },
  {
    id: 'orchards',
    label: 'Kebun',
    path: '/orchards',
    icon: 'leaf-outline',
    activeIcon: 'leaf',
    matchPrefixes: ['/orchards', '/blocks'],
  },
  {
    id: 'ai',
    label: 'AI Agent',
    path: '/ai-assistant',
    icon: 'sparkles',
    activeIcon: 'sparkles',
    matchPrefixes: ['/ai-assistant', '/ai', '/detections', '/recommendations'],
    featured: true,
  },
  {
    id: 'activity',
    label: 'Aktivitas',
    path: '/schedules',
    icon: 'calendar-outline',
    activeIcon: 'calendar',
    matchPrefixes: ['/schedules', '/approvals', '/realizations', '/reports', '/inventory', '/dose-rules'],
  },
  {
    id: 'profile',
    label: 'Profil',
    path: '/profile',
    icon: 'person-outline',
    activeIcon: 'person',
    matchPrefixes: ['/profile', '/settings'],
  },
];

const ROLE_BOTTOM_NAV: Record<AccountRole, BottomNavItem[]> = {
  ORCHARD_MANAGER: ORCHARD_MANAGER_BOTTOM_NAV,
};

interface MobileBottomNavProps {
  role?: AccountRole;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  role = 'ORCHARD_MANAGER',
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const items = ROLE_BOTTOM_NAV[role] ?? ORCHARD_MANAGER_BOTTOM_NAV;

  const handleNavClick = (path: string) => {
    if (location.pathname !== path) {
      navigate(path, { replace: true });
    }
  };

  return (
    <nav
      aria-label="Navigasi Utama Mobile"
      className="tp-bottom-nav fixed inset-x-0 bottom-0 z-[900] touch-manipulation border-t border-[#E5EBE2] bg-white/95 shadow-[0_-8px_28px_rgba(21,61,41,0.08)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pt-1.5 pb-2">
        {items.map((item) => {
          const isActive = item.matchPrefixes.some(
            (prefix) =>
              location.pathname === prefix || location.pathname.startsWith(`${prefix}/`),
          );

          if (item.featured) {
            return (
              <div key={item.id} className="flex flex-col items-center justify-end">
                <button
                  type="button"
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavClick(item.path)}
                  className={`-mt-6 flex h-14 w-14 cursor-pointer touch-manipulation items-center justify-center rounded-full border-4 border-white text-white shadow-[0_8px_22px_rgba(36,91,53,0.34)] transition active:scale-95 ${
                    isActive
                      ? 'bg-[#153D29] ring-2 ring-[#8BCB65]'
                      : 'bg-gradient-to-br from-[#245B35] to-[#153D29] hover:brightness-110'
                  }`}
                >
                  <AppIcon name={item.activeIcon} className="text-2xl text-[#EAF4E4]" />
                </button>
                <span
                  className={`mt-1 text-[10px] leading-none font-bold ${
                    isActive ? 'text-[#245B35]' : 'text-[#7C887D]'
                  }`}
                >
                  {item.label}
                </span>
              </div>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleNavClick(item.path)}
              className="flex min-h-[48px] cursor-pointer touch-manipulation flex-col items-center justify-center gap-1 rounded-2xl border-0 bg-transparent px-1 py-1 transition active:scale-95"
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-full transition ${
                  isActive ? 'bg-[#EAF4E4] text-[#245B35]' : 'text-[#7C887D]'
                }`}
              >
                <AppIcon
                  name={isActive ? item.activeIcon : item.icon}
                  className="text-xl"
                />
              </span>
              <span
                className={`text-[10px] leading-none font-semibold ${
                  isActive ? 'font-bold text-[#245B35]' : 'text-[#7C887D]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
