import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import packageJson from '../../package.json';
import { AboutPage } from './AboutPage';

vi.mock('../layouts/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

describe('AboutPage', () => {
  it('uses the approved logo and package version without inventing team details', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'AGROWANA' })).toBeTruthy();
    expect(screen.getByText(`v${packageJson.version}`)).toBeTruthy();
    expect(screen.getByText('Foto tim belum ditambahkan.')).toBeTruthy();
    expect(screen.getByText('Nama, peran, dan kontribusi anggota tim belum ditambahkan.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Logo AGROWANA' })).toBeTruthy();
  });
});
