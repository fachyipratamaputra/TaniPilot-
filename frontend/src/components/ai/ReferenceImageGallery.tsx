import React, { useState } from 'react';

import { AppIcon } from '../common/AppIcon';

import type { AgriculturalImageReference } from '../../types';

interface ReferenceImageGalleryProps {
  images: AgriculturalImageReference[];
  compact?: boolean;
}

const MEDIA_TYPE_LABELS: Record<AgriculturalImageReference['mediaType'], string> = {
  FIELD_PHOTO: 'Foto Lapangan',
  SCIENTIFIC_ILLUSTRATION: 'Ilustrasi Ilmiah',
  DIAGRAM: 'Diagram',
  EDUCATIONAL_IMAGE: 'Gambar Edukasi',
};

const REFERENCE_TYPE_META: Record<
  NonNullable<AgriculturalImageReference['referenceType']>,
  { label: string; className: string }
> = {
  DISEASE_SYMPTOM_REFERENCE: {
    label: 'Referensi Gejala/Hama',
    className: 'bg-amber-50 text-amber-900 ring-1 ring-amber-200',
  },
  GENERAL_CROP_REFERENCE: {
    label: 'Referensi Tanaman Umum',
    className: 'bg-sky-50 text-sky-900 ring-1 ring-sky-200',
  },
};

const COMPARISON_ROLE_META: Record<
  NonNullable<AgriculturalImageReference['comparisonRole']>,
  { label: string; className: string }
> = {
  HEALTHY: { label: 'Sehat (Pembanding)', className: 'bg-emerald-100 text-emerald-900' },
  DISEASED: { label: 'Gejala Penyakit', className: 'bg-amber-100 text-amber-900' },
  DAMAGE: { label: 'Kerusakan Tanaman', className: 'bg-orange-100 text-orange-900' },
  PEST: { label: 'Hama', className: 'bg-rose-100 text-rose-900' },
  GENERAL: { label: 'Referensi Visual', className: 'bg-slate-100 text-slate-700' },
};

function isSafeHttpsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const ReferenceImageCard: React.FC<{
  item: AgriculturalImageReference;
  compact?: boolean;
}> = ({ item, compact }) => {
  const [failed, setFailed] = useState(false);
  const safeImgUrl = isSafeHttpsUrl(item.thumbnailUrl || item.imageUrl)
    ? (item.thumbnailUrl || item.imageUrl)
    : null;
  const safePageUrl = isSafeHttpsUrl(item.pageUrl) ? item.pageUrl : null;
  const roleMeta = item.comparisonRole ? COMPARISON_ROLE_META[item.comparisonRole] : null;
  const referenceMeta = item.referenceType ? REFERENCE_TYPE_META[item.referenceType] : null;

  return (
    <figure className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-slate-100 ${
          compact ? 'h-36' : 'h-48'
        }`}
      >
        {safeImgUrl && !failed ? (
          <img
            src={safeImgUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-center text-slate-500">
            <AppIcon name="image-outline" className="text-2xl text-slate-400" />
            <p className="text-[11px] font-medium">
              Gambar referensi belum dapat dimuat langsung.
            </p>
            {safePageUrl && (
              <a
                href={safePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#245B35] underline"
              >
                <span>Lihat di halaman sumber</span>
                <AppIcon name="open-outline" className="text-xs" />
              </a>
            )}
          </div>
        )}
      </div>

      <figcaption className="space-y-1.5 p-2.5 text-left">
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
            {MEDIA_TYPE_LABELS[item.mediaType] ?? 'Referensi'}
          </span>
          {referenceMeta && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${referenceMeta.className}`}>
              {referenceMeta.label}
            </span>
          )}
          {roleMeta && item.comparisonRole !== 'GENERAL' && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${roleMeta.className}`}>
              {roleMeta.label}
            </span>
          )}
        </div>

        <p className={`font-bold text-[#1F2D24] ${compact ? 'text-[11px]' : 'text-xs'}`}>
          {item.title}
        </p>

        <p className="text-[10px] font-semibold text-[#245B35]">
          {item.pestOrDisease} • {item.cropName}
        </p>

        {!compact && item.description && (
          <p className="text-[11px] leading-snug text-slate-600">{item.description}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/80 pt-1.5 text-[10px] text-slate-500">
          <span className="truncate" title={item.sourceName}>
            Sumber: {item.sourceName}
            {item.license ? ` (${item.license})` : ''}
          </span>
          {safePageUrl && (
            <a
              href={safePageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#245B35] hover:underline"
            >
              <span>Buka Referensi</span>
              <AppIcon name="open-outline" className="text-[11px]" />
            </a>
          )}
        </div>
      </figcaption>
    </figure>
  );
};

export const ReferenceImageGallery: React.FC<ReferenceImageGalleryProps> = ({
  images,
  compact = false,
}) => {
  if (!images || images.length === 0) return null;

  return (
    <section
      aria-label="Galeri Gambar Referensi Perkebunan"
      className="space-y-2 pt-1"
    >
      <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {images.map((item) => (
          <ReferenceImageCard key={item.id || item.imageUrl} item={item} compact={compact} />
        ))}
      </div>
      <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[10px] leading-snug text-slate-500">
        Gambar referensi edukasi dari sumber ilmiah/terbuka untuk membantu pengamatan visual,
        bukan bukti diagnosis pasti tanaman di kebun Anda.
      </p>
    </section>
  );
};
