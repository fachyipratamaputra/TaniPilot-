import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';

describe('TaniPilot App Routing & Auth Pages', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders login page by default with Pengelola Kebun identity', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);
    expect(await screen.findByText('TaniPilot')).toBeTruthy();
    expect(screen.getByText(/AKUN PENGELOLA KEBUN/i)).toBeTruthy();
  });

  it.each(['/dashboard', '/orchards', '/inventory', '/dose-rules', '/detections', '/ai-assistant'])(
    'redirects unauthenticated access from %s to /login',
    async (path) => {
      window.history.pushState({}, '', path);
      render(<App />);
      expect(await screen.findByText(/AKUN PENGELOLA KEBUN/i)).toBeTruthy();
    },
  );

  it('renders register page at /register', async () => {
    window.history.pushState({}, '', '/register');
    render(<App />);
    expect(await screen.findByText(/Registrasi Pengelola Kebun/i)).toBeTruthy();
  });
});
