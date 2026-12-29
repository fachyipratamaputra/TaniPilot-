const mockCert = jest.fn((sa: unknown) => ({ kind: 'cert', sa }));
const mockApplicationDefault = jest.fn(() => ({ kind: 'adc' }));
const mockInitializeApp = jest.fn<unknown, unknown[]>(() => ({ name: 'tanipilot' }));
const mockDeleteApp = jest.fn<Promise<void>, unknown[]>(async () => undefined);
const mockGetApps = jest.fn(() => [] as Array<{ name: string }>);
const mockGetFirestore = jest.fn<unknown, unknown[]>(() => ({ collection: jest.fn() }));

jest.mock('firebase-admin/app', () => ({
  cert: (sa: unknown) => mockCert(sa),
  applicationDefault: () => mockApplicationDefault(),
  initializeApp: (...args: unknown[]) => mockInitializeApp(...args),
  deleteApp: (...args: unknown[]) => mockDeleteApp(...args),
  getApps: () => mockGetApps(),
}));

jest.mock('firebase-admin/firestore', () => ({
  getFirestore: (...args: unknown[]) => mockGetFirestore(...args),
}));

import {
  FirestoreService,
  normalizePrivateKey,
  resolveFirebaseCredential,
} from './firestore.service';

const FAKE_KEY_ESCAPED =
  '-----BEGIN PRIVATE KEY-----\\nFAKE_TEST_KEY_LINE_1\\nFAKE_TEST_KEY_LINE_2\\n-----END PRIVATE KEY-----\\n';
const FAKE_KEY_NORMALIZED =
  '-----BEGIN PRIVATE KEY-----\nFAKE_TEST_KEY_LINE_1\nFAKE_TEST_KEY_LINE_2\n-----END PRIVATE KEY-----\n';
const FAKE_CLIENT_EMAIL = 'firebase-admin@tanipilot-test.iam.gserviceaccount.com';
const FAKE_PROJECT_ID = 'tanipilot-test';

describe('FirestoreService credential resolution', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.FIRESTORE_EMULATOR_HOST;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    delete process.env.FIREBASE_PROJECT_ID;
    mockGetApps.mockReturnValue([]);
    mockInitializeApp.mockImplementation((_opts: unknown, name: string) => ({ name }));
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('normalizes escaped newlines and optional surrounding quotes in private keys', () => {
    expect(normalizePrivateKey(FAKE_KEY_ESCAPED)).toBe(FAKE_KEY_NORMALIZED);
    expect(normalizePrivateKey(`"${FAKE_KEY_ESCAPED}"`)).toBe(FAKE_KEY_NORMALIZED);
    expect(normalizePrivateKey(`'${FAKE_KEY_ESCAPED}'`)).toBe(FAKE_KEY_NORMALIZED);
  });

  it('uses FIREBASE_SERVICE_ACCOUNT_JSON with cert() and normalizes private_key', () => {
    const json = JSON.stringify({
      project_id: 'sa-project-id',
      client_email: FAKE_CLIENT_EMAIL,
      private_key: FAKE_KEY_ESCAPED,
    });

    const resolved = resolveFirebaseCredential(
      { FIREBASE_SERVICE_ACCOUNT_JSON: json },
      FAKE_PROJECT_ID,
    );

    expect(resolved.mode).toBe('service_account_json');
    expect(mockCert).toHaveBeenCalledTimes(1);
    expect(mockCert).toHaveBeenCalledWith({
      projectId: 'sa-project-id',
      clientEmail: FAKE_CLIENT_EMAIL,
      privateKey: FAKE_KEY_NORMALIZED,
    });
    expect(mockApplicationDefault).not.toHaveBeenCalled();
  });

  it('uses separate FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY with cert()', () => {
    const resolved = resolveFirebaseCredential(
      {
        FIREBASE_CLIENT_EMAIL: FAKE_CLIENT_EMAIL,
        FIREBASE_PRIVATE_KEY: `"${FAKE_KEY_ESCAPED}"`,
      },
      FAKE_PROJECT_ID,
    );

    expect(resolved.mode).toBe('service_account_env');
    expect(mockCert).toHaveBeenCalledTimes(1);
    expect(mockCert).toHaveBeenCalledWith({
      projectId: FAKE_PROJECT_ID,
      clientEmail: FAKE_CLIENT_EMAIL,
      privateKey: FAKE_KEY_NORMALIZED,
    });
    expect(mockApplicationDefault).not.toHaveBeenCalled();
  });

  it('rejects invalid or incomplete FIREBASE_SERVICE_ACCOUNT_JSON without leaking secret contents', () => {
    const sensitiveFragment = 'ULTRA_SECRET_DO_NOT_LEAK_12345';
    let caughtMessage = '';
    try {
      resolveFirebaseCredential(
        { FIREBASE_SERVICE_ACCOUNT_JSON: `{"private_key":"${sensitiveFragment}` },
        FAKE_PROJECT_ID,
      );
    } catch (error) {
      caughtMessage = error instanceof Error ? error.message : String(error);
    }
    expect(caughtMessage).toContain('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(caughtMessage).not.toContain(sensitiveFragment);

    let incompleteMessage = '';
    try {
      resolveFirebaseCredential(
        { FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: FAKE_CLIENT_EMAIL }) },
        FAKE_PROJECT_ID,
      );
    } catch (error) {
      incompleteMessage = error instanceof Error ? error.message : String(error);
    }
    expect(incompleteMessage).toContain('client_email');
    expect(incompleteMessage).toContain('private_key');
    expect(incompleteMessage).not.toContain(FAKE_CLIENT_EMAIL);
  });

  it('rejects partial separate credentials cleanly without leaking values', () => {
    expect(() =>
      resolveFirebaseCredential({ FIREBASE_CLIENT_EMAIL: FAKE_CLIENT_EMAIL }, FAKE_PROJECT_ID),
    ).toThrow(/FIREBASE_PRIVATE_KEY/);

    expect(() =>
      resolveFirebaseCredential({ FIREBASE_PRIVATE_KEY: FAKE_KEY_ESCAPED }, FAKE_PROJECT_ID),
    ).toThrow(/FIREBASE_CLIENT_EMAIL/);
  });

  it('prioritizes FIRESTORE_EMULATOR_HOST over all other credential sources', () => {
    const resolved = resolveFirebaseCredential(
      {
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        FIREBASE_SERVICE_ACCOUNT_JSON: 'not-even-parsed-in-emulator-mode',
        FIREBASE_CLIENT_EMAIL: FAKE_CLIENT_EMAIL,
        FIREBASE_PRIVATE_KEY: FAKE_KEY_ESCAPED,
      },
      FAKE_PROJECT_ID,
    );

    expect(resolved.mode).toBe('emulator');
    expect(resolved.credential).toBeUndefined();
    expect(mockCert).not.toHaveBeenCalled();
    expect(mockApplicationDefault).not.toHaveBeenCalled();
  });

  it('prioritizes FIREBASE_SERVICE_ACCOUNT_JSON over separate env vars', () => {
    const json = JSON.stringify({
      project_id: 'json-wins',
      client_email: FAKE_CLIENT_EMAIL,
      private_key: FAKE_KEY_ESCAPED,
    });

    const resolved = resolveFirebaseCredential(
      {
        FIREBASE_SERVICE_ACCOUNT_JSON: json,
        FIREBASE_CLIENT_EMAIL: 'other@example.iam.gserviceaccount.com',
        FIREBASE_PRIVATE_KEY: FAKE_KEY_ESCAPED,
      },
      FAKE_PROJECT_ID,
    );

    expect(resolved.mode).toBe('service_account_json');
    expect(mockCert).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'json-wins' }),
    );
  });

  it('falls back to applicationDefault() when no emulator or env credential is provided', () => {
    const resolved = resolveFirebaseCredential({}, FAKE_PROJECT_ID);

    expect(resolved.mode).toBe('application_default');
    expect(mockApplicationDefault).toHaveBeenCalledTimes(1);
    expect(mockCert).not.toHaveBeenCalled();
  });

  it('reuses existing named "tanipilot" app to avoid duplicate initialization during warm invocations', async () => {
    process.env.FIREBASE_PROJECT_ID = FAKE_PROJECT_ID;
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

    const first = new FirestoreService();
    expect(mockInitializeApp).toHaveBeenCalledTimes(1);
    expect(mockInitializeApp).toHaveBeenCalledWith({ projectId: FAKE_PROJECT_ID }, 'tanipilot');

    mockGetApps.mockReturnValue([{ name: 'tanipilot' }]);
    const second = new FirestoreService();
    expect(mockInitializeApp).toHaveBeenCalledTimes(1);

    await first.onModuleDestroy();
    expect(mockDeleteApp).not.toHaveBeenCalled();
    await second.onModuleDestroy();
    expect(mockDeleteApp).toHaveBeenCalledTimes(1);
  });
});
