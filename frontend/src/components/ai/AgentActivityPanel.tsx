import React from 'react';
import { AppIcon } from '../common/AppIcon';
import { IonBadge, IonSpinner } from '@ionic/react';

import type { AiToolExecution } from '../../types';
import {
  buildFarmerActivityItems,
  type FarmerActivityCategory,
  type FarmerActivityTone,
} from './aiUiHelpers';

interface AgentActivityPanelProps {
  toolExecutions?: AiToolExecution[];
  isProcessing?: boolean;
  processingLabel?: string;
  defaultOpen?: boolean;
  showEmptyState?: boolean;
}

const CATEGORY_ICONS: Record<FarmerActivityCategory, string> = {
  orchard: 'leaf-outline',
  weather: 'cloud-outline',
  knowledge: 'book-outline',
  image_search: 'image-outline',
  plant_analysis: 'camera-outline',
  inventory: 'cube-outline',
  dose: 'flask-outline',
  schedule: 'calendar-outline',
  approval: 'clipboard-outline',
  report: 'document-text-outline',
  general: 'information-circle-outline',
};

const TONE_BADGE_COLOR: Record<FarmerActivityTone, string> = {
  success: 'success',
  warning: 'warning',
  medium: 'medium',
  danger: 'danger',
  primary: 'primary',
};

const TONE_STATUS_ICON: Record<FarmerActivityTone, string> = {
  success: 'checkmark-circle-outline',
  warning: 'help-circle-outline',
  medium: 'information-circle-outline',
  danger: 'alert-circle-outline',
  primary: 'time-outline',
};

export const AgentActivityPanel: React.FC<AgentActivityPanelProps> = ({
  toolExecutions = [],
  isProcessing = false,
  processingLabel = 'Sedang memproses informasi kebun Anda...',
  defaultOpen = false,
  showEmptyState = false,
}) => {
  const items = buildFarmerActivityItems(toolExecutions);

  if (!isProcessing && items.length === 0 && !showEmptyState) {
    return null;
  }

  const summaryCountText = isProcessing
    ? 'Sedang diproses'
    : items.length > 0
      ? `${items.length} langkah`
      : 'Belum ada aktivitas';

  return (
    <details
      open={defaultOpen || isProcessing}
      className="group rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-[#1F2D24] select-none [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          {isProcessing ? (
            <IonSpinner name="crescent" className="h-3.5 w-3.5 text-[#245B35]" />
          ) : (
            <AppIcon name="clipboard-outline" className="text-sm text-[#245B35]" />
          )}
          <span>Aktivitas AI Agent</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <IonBadge
            color={isProcessing ? 'primary' : items.length > 0 ? 'light' : 'medium'}
            className="text-[10px] font-medium"
          >
            {summaryCountText}
          </IonBadge>
          <AppIcon
            name="chevron-down-outline"
            className="text-xs text-slate-500 transition-transform group-open:rotate-180"
          />
        </span>
      </summary>

      <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5">
        {isProcessing && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-[11px] text-[#245B35]">
            <IonSpinner name="dots" color="primary" className="shrink-0" />
            <span>{processingLabel}</span>
          </div>
        )}

        {!isProcessing && items.length === 0 && (
          <p className="rounded-lg bg-white px-3 py-2.5 text-[11px] text-slate-500">
            Belum ada aktivitas pemeriksaan data untuk jawaban ini.
          </p>
        )}

        {items.length > 0 && (
          <ol className="space-y-1.5">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[#245B35]">
                      <AppIcon name={CATEGORY_ICONS[item.category]} className="text-xs" />
                    </span>
                    <p className="text-[11px] font-semibold text-[#1F2D24]">{item.title}</p>
                  </div>
                  <IonBadge
                    color={TONE_BADGE_COLOR[item.tone]}
                    className="inline-flex shrink-0 items-center gap-1 text-[9px]"
                  >
                    <AppIcon name={TONE_STATUS_ICON[item.tone]} className="text-[10px]" />
                    <span>{item.statusLabel}</span>
                  </IonBadge>
                </div>

                {item.sourceLabel && (
                  <p className="mt-1 pl-8 text-[10px] font-medium text-slate-500">
                    Sumber: {item.sourceLabel}
                  </p>
                )}

                {item.summary && (
                  <p className="mt-1 pl-8 text-[11px] leading-relaxed text-slate-600">
                    {item.summary}
                  </p>
                )}

                {item.errorMessage && (
                  <p className="mt-1 pl-8 text-[11px] leading-relaxed text-amber-800">
                    {item.errorMessage}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
};
