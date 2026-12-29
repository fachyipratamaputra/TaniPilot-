import React from 'react';
import { IonBadge, IonIcon, IonSpinner } from '@ionic/react';
import {
  alertCircleOutline,
  bookOutline,
  calendarOutline,
  cameraOutline,
  checkmarkCircleOutline,
  chevronDownOutline,
  clipboardOutline,
  cloudOutline,
  cubeOutline,
  documentTextOutline,
  flaskOutline,
  helpCircleOutline,
  imageOutline,
  informationCircleOutline,
  leafOutline,
  timeOutline,
} from 'ionicons/icons';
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
  orchard: leafOutline,
  weather: cloudOutline,
  knowledge: bookOutline,
  image_search: imageOutline,
  plant_analysis: cameraOutline,
  inventory: cubeOutline,
  dose: flaskOutline,
  schedule: calendarOutline,
  approval: clipboardOutline,
  report: documentTextOutline,
  general: informationCircleOutline,
};

const TONE_BADGE_COLOR: Record<FarmerActivityTone, string> = {
  success: 'success',
  warning: 'warning',
  medium: 'medium',
  danger: 'danger',
  primary: 'primary',
};

const TONE_STATUS_ICON: Record<FarmerActivityTone, string> = {
  success: checkmarkCircleOutline,
  warning: helpCircleOutline,
  medium: informationCircleOutline,
  danger: alertCircleOutline,
  primary: timeOutline,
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
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-[#102116] select-none [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          {isProcessing ? (
            <IonSpinner name="crescent" className="h-3.5 w-3.5 text-[#1b6b3a]" />
          ) : (
            <IonIcon icon={clipboardOutline} className="text-sm text-[#1b6b3a]" />
          )}
          <span>Aktivitas TaniPilot AI</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <IonBadge
            color={isProcessing ? 'primary' : items.length > 0 ? 'light' : 'medium'}
            className="text-[10px] font-medium"
          >
            {summaryCountText}
          </IonBadge>
          <IonIcon
            icon={chevronDownOutline}
            className="text-xs text-slate-500 transition-transform group-open:rotate-180"
          />
        </span>
      </summary>

      <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5">
        {isProcessing && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-[11px] text-[#1b6b3a]">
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
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[#1b6b3a]">
                      <IonIcon icon={CATEGORY_ICONS[item.category]} className="text-xs" />
                    </span>
                    <p className="text-[11px] font-semibold text-[#102116]">{item.title}</p>
                  </div>
                  <IonBadge
                    color={TONE_BADGE_COLOR[item.tone]}
                    className="inline-flex shrink-0 items-center gap-1 text-[9px]"
                  >
                    <IonIcon icon={TONE_STATUS_ICON[item.tone]} className="text-[10px]" />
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
