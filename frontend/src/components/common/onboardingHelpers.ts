export const ONBOARDING_STORAGE_KEY = 'tanipilot_onboarding_seen_v1';

export function hasSeenOnboarding(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    }
  } catch {
    // Abaikan jika localStorage dibatasi browser
  }
}
