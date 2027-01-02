import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppIcon } from './AppIcon';
import { APP_ICON_REGISTRY } from './appIconRegistry';

describe('AppIcon', () => {
  it('keeps all 64 registered names mapped to the same vector icon family', () => {
    expect(Object.keys(APP_ICON_REGISTRY)).toHaveLength(64);
    expect(Object.values(APP_ICON_REGISTRY).every((icon) => typeof icon === 'string')).toBe(true);
  });

  it('registers the print and team icons used by reports and About', () => {
    expect(APP_ICON_REGISTRY['print-outline']).toBeTruthy();
    expect(APP_ICON_REGISTRY['people-outline']).toBeTruthy();
  });

  it('renders a vector icon with accessible label, class, size, and color', () => {
    const { container } = render(
      <AppIcon
        name="grid-outline"
        alt="Dashboard"
        size={24}
        color="#245B35"
        className="custom-icon"
      />,
    );
    const icon = container.querySelector('ion-icon');

    expect(icon).toBeTruthy();
    expect(icon?.getAttribute('aria-label')).toBe('Dashboard');
    expect(icon?.getAttribute('aria-hidden')).toBeNull();
    expect(icon?.className).toContain('custom-icon');
    expect((icon as HTMLElement | null)?.style.fontSize).toBe('24px');
    expect((icon as HTMLElement | null)?.style.color).toBe('rgb(36, 91, 53)');
  });

  it('renders an empty accessible placeholder for an unknown name', () => {
    const { container } = render(<AppIcon name="not-added" className="text-xl" />);
    const placeholder = container.querySelector('span');

    expect(container.querySelector('img')).toBeNull();
    expect(placeholder?.getAttribute('aria-hidden')).toBe('true');
    expect(placeholder?.className).toBe('text-xl');
    expect(placeholder?.style.width).toBe('1em');
    expect(placeholder?.style.height).toBe('1em');
  });
});
