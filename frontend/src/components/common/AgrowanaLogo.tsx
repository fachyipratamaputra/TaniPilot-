import React, { useState } from 'react';
import agrowanaLogo from '../../assets/branding/agrowana-logo.png';

export type AgrowanaLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type AgrowanaLogoSurface = 'light' | 'dark' | 'transparent';

interface AgrowanaLogoProps {
  size?: AgrowanaLogoSize;
  surface?: AgrowanaLogoSurface;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<AgrowanaLogoSize, string> = {
  xs: 'h-8 w-8 rounded-lg',
  sm: 'h-10 w-10 rounded-xl',
  md: 'h-14 w-14 rounded-2xl',
  lg: 'h-20 w-20 rounded-2xl',
  xl: 'h-24 w-24 rounded-3xl',
};

const SURFACE_CLASSES: Record<AgrowanaLogoSurface, string> = {
  light: 'bg-white border border-[#E5EBE2] shadow-sm',
  dark: 'bg-white/95 border border-white/40 shadow-md',
  transparent: 'bg-transparent',
};

/**
 * Menampilkan satu aset logo Agrowana pada seluruh surface aplikasi.
 */
export const AgrowanaLogo: React.FC<AgrowanaLogoProps> = ({
  size = 'md',
  surface = 'light',
  className = '',
  alt = 'Logo AGROWANA',
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size];
  const surfaceClass = SURFACE_CLASSES[surface];

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden p-1.5 ${sizeClass} ${surfaceClass} ${className}`}
    >
      {!imageFailed ? (
        <img
          src={agrowanaLogo}
          alt={alt}
          onError={() => setImageFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : null}
    </div>
  );
};
