import React from 'react';
import { AppIcon } from '../common/AppIcon';
import { IonBadge } from '@ionic/react';

import type { PlantDetection } from '../../types';

function getConfidenceLabel(level?: string | null): string | null {
  switch (level) {
    case 'MEDIUM':
      return 'Sedang';
    case 'LOW':
      return 'Rendah';
    case 'UNKNOWN':
      return 'Belum Dapat Dinilai';
    default:
      return null;
  }
}

export const PlantDetectionMeta: React.FC<{ detection: PlantDetection }> = ({ detection }) => {
  const confidenceLabel = getConfidenceLabel(detection.confidenceLevel);
  const references = detection.references ?? [];
  const actions = detection.recommendedActions ?? [];
  const ragMeta = detection.ragMeta;

  return (
    <>
      {detection.needsRetake && detection.retakeGuidance && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-900">
          <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-base" />
          <div>
            <p className="font-semibold">Mohon Ambil Foto Ulang</p>
            <p className="mt-0.5 leading-relaxed">{detection.retakeGuidance}</p>
          </div>
        </div>
      )}

      {!detection.needsRetake && detection.needsCropInfo && detection.cropInfoPrompt && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-base" />
          <div>
            <p className="font-semibold">Informasi Tanaman Diperlukan</p>
            <p className="mt-0.5 leading-relaxed">{detection.cropInfoPrompt}</p>
          </div>
        </div>
      )}

      {detection.visualCondition && (
        <div>
          <p className="text-xs font-semibold text-slate-500">Kondisi Visual:</p>
          <p className="text-xs leading-relaxed text-slate-700">{detection.visualCondition}</p>
        </div>
      )}

      {(confidenceLabel || detection.confidenceRationale) && (
        <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#245B35]">Tingkat Keyakinan:</span>
            {confidenceLabel && (
              <IonBadge
                color={
                  detection.confidenceLevel === 'MEDIUM'
                    ? 'success'
                    : detection.confidenceLevel === 'LOW'
                      ? 'warning'
                      : 'medium'
                }
                className="text-[10px]"
              >
                {confidenceLabel}
              </IonBadge>
            )}
          </div>
          {detection.confidenceRationale && (
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
              {detection.confidenceRationale}
            </p>
          )}
        </div>
      )}

      {actions.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#1F2D24]">
            <AppIcon name="checkmark-circle-outline" className="text-sm text-[#245B35]" />
            Rekomendasi Tindakan (Berdasarkan Referensi)
          </p>
          <ul className="space-y-1.5 text-xs text-slate-700">
            {actions.map((item, idx) => (
              <li key={`${item.sourceId}-${idx}`} className="leading-relaxed">
                <span>• {item.action} </span>
                {item.sourceUrl && (
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-[#245B35] underline"
                  >
                    ({item.sourceName})
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {references.length > 0 ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#245B35]">
            <AppIcon name="book-outline" className="text-sm" />
            Sumber Referensi Terverifikasi ({references.length})
          </p>
          <div className="space-y-2">
            {references.map((ref) => (
              <div key={ref.id} className="rounded-md border border-emerald-100 bg-white p-2 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1F2D24]">{ref.issueName}</p>
                    <p className="text-slate-500">
                      {ref.source} • Diakses {ref.accessedAt}
                    </p>
                  </div>
                  {ref.url && (
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-[#245B35] hover:bg-emerald-100"
                    >
                      Buka
                      <AppIcon name="open-outline" className="text-[11px]" />
                    </a>
                  )}
                </div>
                {ref.matchedTerms && ref.matchedTerms.length > 0 && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    Kata kunci cocok: {ref.matchedTerms.slice(0, 6).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        ragMeta &&
        !ragMeta.found &&
        ragMeta.limitationMessage && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
            <span className="font-semibold">Status Referensi: </span>
            {ragMeta.limitationMessage}
          </div>
        )
      )}
    </>
  );
};
