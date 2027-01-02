import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsPage } from './ReportsPage';
import type { Orchard, StockMovement, WorkRealizationRecord, WorkSchedule } from '../types';

const mocks = vi.hoisted(() => ({
  isDemo: false,
  printCurrentPage: vi.fn().mockResolvedValue(undefined),
  getOrchards: vi.fn(),
  getBlocks: vi.fn(),
  getReportSchedulesPage: vi.fn(),
  getReportRealizationsPage: vi.fn(),
  getReportStockMovementsPage: vi.fn(),
  getReportAuditLogsPage: vi.fn(),
}));

vi.mock('../services/androidPrint', () => ({ printCurrentPage: mocks.printCurrentPage }));
vi.mock('../services/api', () => ({ apiClient: mocks }));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ accessToken: 'test-token', isDemo: mocks.isDemo }),
}));
vi.mock('../layouts/MainLayout', () => ({
  MainLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const orchard: Orchard = {
  id: 'orchard-1',
  ownerId: 'owner-1',
  name: 'Kebun Uji',
  location: 'Bandung',
  latitude: null,
  longitude: null,
  totalAreaHa: 2.5,
  primaryCrop: 'CITRUS',
  conditionNotes: null,
  isSimulation: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const schedule: WorkSchedule = {
  id: 'schedule-1',
  ownerId: 'owner-1',
  blockId: 'block-1',
  inventoryItemId: 'item-1',
  doseRuleId: null,
  title: 'Pemupukan rutin',
  workType: 'FERTILIZATION',
  scheduledAt: '2026-05-10T00:00:00.000Z',
  plannedQuantity: 4,
  plannedUnit: 'kg',
  recommendationReason: 'Rekomendasi AI dari kondisi kebun.',
  limitations: null,
  generatedByAi: true,
  status: 'COMPLETED',
  isSimulation: false,
  createdAt: '2026-05-01T00:00:00.000Z',
  updatedAt: '2026-05-10T00:00:00.000Z',
  inventoryItem: {
    id: 'item-1',
    productName: 'Kompos',
    currentStock: 8,
    unit: 'kg',
  },
};

const realization: WorkRealizationRecord = {
  id: 'realization-1',
  ownerId: 'owner-1',
  workScheduleId: 'schedule-1',
  idempotencyKey: 'key-1',
  actualDate: '2026-05-11T00:00:00.000Z',
  actualQuantityUsed: 3.5,
  quantityUnit: 'kg',
  observations: 'Kondisi tanaman membaik.',
  notes: null,
  photoStoragePath: null,
  createdAt: '2026-05-11T00:00:00.000Z',
};

const movement: StockMovement = {
  id: 'movement-1',
  ownerId: 'owner-1',
  itemId: 'item-1',
  realizationId: 'realization-1',
  movementType: 'OUT_REALIZATION',
  quantityChange: -3.5,
  balanceAfter: 8,
  referenceNote: null,
  createdAt: '2026-05-11T00:00:00.000Z',
  item: { id: 'item-1', productName: 'Kompos', unit: 'kg', category: 'FERTILIZER' },
};

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDemo = false;
    mocks.getOrchards.mockResolvedValue([orchard]);
    mocks.getBlocks.mockResolvedValue([]);
    mocks.getReportSchedulesPage.mockResolvedValue({
      items: [schedule],
      nextCursor: null,
      hasMore: false,
    });
    mocks.getReportRealizationsPage.mockResolvedValue({
      items: [{ id: realization.id, realization, schedule }],
      nextCursor: null,
      hasMore: false,
    });
    mocks.getReportStockMovementsPage.mockResolvedValue({
      items: [movement],
      nextCursor: null,
      hasMore: false,
    });
    mocks.getReportAuditLogsPage.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
  });

  it('renders actual orchard, work, realization, stock, and AI data and prints through the platform bridge', async () => {
    mocks.getBlocks.mockResolvedValue([
      {
        id: 'block-1',
        orchardId: 'orchard-1',
        ownerId: 'owner-1',
        name: 'Blok A',
        areaHa: 1.2,
        cropType: 'CITRUS',
        plantCount: 20,
        plantAgeMonths: 18,
        plantedAt: null,
        latitude: null,
        longitude: null,
        conditionNotes: null,
        isSimulation: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Kebun Uji')).toBeTruthy();
    expect(screen.getByText('Blok A')).toBeTruthy();
    expect(screen.getAllByText('Pemupukan rutin').length).toBeGreaterThan(0);
    expect(screen.getByText('3.5 kg')).toBeTruthy();
    expect(screen.getByText('Kondisi tanaman membaik.')).toBeTruthy();
    expect(screen.getAllByText('Kompos').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rekomendasi AI dari kondisi kebun.').length).toBeGreaterThan(0);
    expect(screen.getByText(/Pencatatan penyiraman belum tersedia/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Cetak \/ Simpan PDF/i }));
    await waitFor(() =>
      expect(mocks.printCurrentPage).toHaveBeenCalledWith('AGROWANA - Laporan Perkebunan'),
    );
  });

  it('shows explicit unavailable-data text when backend datasets are empty', async () => {
    mocks.getOrchards.mockResolvedValue([]);
    mocks.getBlocks.mockResolvedValue([]);
    mocks.getReportSchedulesPage.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
    mocks.getReportRealizationsPage.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
    mocks.getReportStockMovementsPage.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Identitas kebun belum tersedia.')).toBeTruthy();
    expect(screen.getByText('Riwayat aktivitas pada periode ini belum tersedia.')).toBeTruthy();
    expect(screen.getByText('Riwayat pemakaian stok belum tersedia.')).toBeTruthy();
  });

  it('loads subsequent pages and disables printing when a later page fails', async () => {
    mocks.getReportSchedulesPage
      .mockResolvedValueOnce({
        items: [schedule],
        nextCursor: 'next-page',
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error('Halaman berikutnya gagal'));

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Laporan belum lengkap')).toBeTruthy();
    expect(mocks.getReportSchedulesPage).toHaveBeenNthCalledWith(
      2,
      'test-token',
      { fromDate: undefined, toDate: undefined, cursor: 'next-page' },
    );
    expect(screen.getByText(/Halaman berikutnya gagal/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cetak \/ Simpan PDF/i })).toHaveProperty(
      'disabled',
      true,
    );
    expect(mocks.printCurrentPage).not.toHaveBeenCalled();
  });

  it('sends the selected period to backend pagination filters', async () => {
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );
    await screen.findByText('Semua halaman laporan berhasil dimuat');

    fireEvent.change(screen.getByLabelText('Dari tanggal'), {
      target: { value: '2026-03-01' },
    });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), {
      target: { value: '2026-03-31' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Terapkan periode/i }));
    await waitFor(() =>
      expect(mocks.getReportSchedulesPage).toHaveBeenLastCalledWith('test-token', {
        fromDate: '2026-03-01',
        toDate: '2026-03-31',
        cursor: undefined,
      }),
    );
    expect(screen.getByText(/batas tanggal UTC/)).toBeTruthy();
  });

  it('prints complete deduplicated data combined from multiple pages across all report sources', async () => {
    const schedule2: WorkSchedule = {
      ...schedule,
      id: 'schedule-2',
      title: 'Pemupukan susulan halaman 2',
      scheduledAt: '2026-05-15T00:00:00.000Z',
    };
    const realization2: WorkRealizationRecord = {
      ...realization,
      id: 'realization-2',
      workScheduleId: 'schedule-2',
      idempotencyKey: 'key-2',
      actualDate: '2026-05-16T00:00:00.000Z',
      actualQuantityUsed: 5,
      observations: 'Hasil halaman 2.',
    };
    const movementIn: StockMovement = {
      ...movement,
      id: 'movement-in',
      realizationId: null,
      movementType: 'IN',
      quantityChange: 20,
      balanceAfter: 28,
      createdAt: '2026-05-05T00:00:00.000Z',
    };
    const movement2: StockMovement = {
      ...movement,
      id: 'movement-2',
      realizationId: 'realization-2',
      quantityChange: -5,
      balanceAfter: 3,
      createdAt: '2026-05-16T00:00:00.000Z',
    };

    mocks.getReportSchedulesPage
      .mockResolvedValueOnce({ items: [schedule], nextCursor: 's-2', hasMore: true })
      .mockResolvedValueOnce({ items: [schedule, schedule2], nextCursor: null, hasMore: false });
    mocks.getReportRealizationsPage
      .mockResolvedValueOnce({
        items: [{ id: realization.id, realization, schedule }],
        nextCursor: 'r-2',
        hasMore: true,
      })
      .mockResolvedValueOnce({
        items: [{ id: realization2.id, realization: realization2, schedule: schedule2 }],
        nextCursor: null,
        hasMore: false,
      });
    mocks.getReportStockMovementsPage
      .mockResolvedValueOnce({ items: [movement, movementIn], nextCursor: 'm-2', hasMore: true })
      .mockResolvedValueOnce({ items: [movement, movement2], nextCursor: null, hasMore: false });
    mocks.getReportAuditLogsPage
      .mockResolvedValueOnce({
        items: [{ id: 'audit-1', actorType: 'USER', action: 'ACTION_PAGE_1', entityType: 'WorkSchedule', entityId: 'schedule-1', details: null, createdAt: '2026-05-10T00:00:00.000Z' }],
        nextCursor: 'a-2',
        hasMore: true,
      })
      .mockResolvedValueOnce({
        items: [{ id: 'audit-2', actorType: 'AI_AGENT', action: 'ACTION_PAGE_2', entityType: 'RecommendationSession', entityId: 'rec-1', details: null, createdAt: '2026-05-15T00:00:00.000Z' }],
        nextCursor: null,
        hasMore: false,
      });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Semua halaman laporan berhasil dimuat')).toBeTruthy();
    expect(screen.getByText('Jadwal aktivitas: 2 halaman, 2 data')).toBeTruthy();
    expect(screen.getByText('Realisasi kegiatan: 2 halaman, 2 data')).toBeTruthy();
    expect(screen.getByText('Mutasi stok: 2 halaman, 3 data')).toBeTruthy();
    expect(screen.getByText('Audit aktivitas: 2 halaman, 2 data')).toBeTruthy();
    expect(screen.getAllByText('Pemupukan susulan halaman 2').length).toBeGreaterThan(0);
    expect(screen.getByText('Hasil halaman 2.')).toBeTruthy();
    expect(screen.getByText('ACTION_PAGE_1')).toBeTruthy();
    expect(screen.getByText('ACTION_PAGE_2')).toBeTruthy();
    expect(
      screen.getByText(/Menampilkan 2 pemakaian realisasi dari 3 total mutasi stok/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Cetak \/ Simpan PDF/i }));
    await waitFor(() =>
      expect(mocks.printCurrentPage).toHaveBeenCalledWith('AGROWANA - Laporan Perkebunan'),
    );
  });

  it('rejects inverted date ranges without overwriting the loaded period label and warns on unapplied changes', async () => {
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );
    await screen.findByText('Semua halaman laporan berhasil dimuat');

    fireEvent.change(screen.getByLabelText('Dari tanggal'), {
      target: { value: '2026-05-20' },
    });
    expect(screen.getByText(/Rentang tanggal berubah/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Sampai tanggal'), {
      target: { value: '2026-05-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Terapkan periode/i }));

    expect(await screen.findByText(/Tanggal awal tidak boleh melewati tanggal akhir/)).toBeTruthy();
    expect(screen.getByText(/Periode: Semua data yang tersedia/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cetak \/ Simpan PDF/i })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('offers a direct reload button when pagination is incomplete', async () => {
    mocks.getReportAuditLogsPage
      .mockResolvedValueOnce({
        items: [],
        nextCursor: 'a-2',
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error('Timeout halaman audit'))
      .mockResolvedValueOnce({
        items: [],
        nextCursor: null,
        hasMore: false,
      });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Laporan belum lengkap')).toBeTruthy();
    expect(screen.getByText(/Audit aktivitas: 1 halaman, 0 data \(belum lengkap\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Muat ulang laporan/i }));
    expect(await screen.findByText('Semua halaman laporan berhasil dimuat')).toBeTruthy();
  });

  it('shows DATA DEMO marker inside printable report when demo session is active', async () => {
    mocks.isDemo = true;
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/DATA DEMO — Laporan ini dibuat dari akun Mode Demo/i),
    ).toBeTruthy();
  });
});
