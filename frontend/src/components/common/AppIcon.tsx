import React from 'react';
import { IonIcon } from '@ionic/react';
import { APP_ICON_REGISTRY } from './appIconRegistry';

interface AppIconProps extends React.HTMLAttributes<HTMLElement> {
  name: string;
  size?: number | string;
  color?: string;
  alt?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size,
  alt = '',
  className = '',
  color,
  style,
  ...iconProps
}) => {
  const icon = APP_ICON_REGISTRY[name];
  const iconStyle: React.CSSProperties = {
    color: color ?? style?.color,
    ...style,
    ...(size !== undefined ? { fontSize: size, height: size, width: size } : {}),
  };

  if (!icon) {
    return (
      <span
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        className={className}
        role={alt ? 'img' : undefined}
        style={{
          display: 'inline-block',
          flexShrink: 0,
          width: size ?? '1em',
          height: size ?? '1em',
          ...iconStyle,
        }}
      />
    );
  }

  return (
    <IonIcon
      {...iconProps}
      icon={icon}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      role={alt ? 'img' : undefined}
      className={className}
      style={iconStyle}
    />
  );
};
