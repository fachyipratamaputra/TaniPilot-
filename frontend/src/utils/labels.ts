import type {
  CropType,
  InventoryCategory,
  MovementType,
  VerificationStatus,
  WorkScheduleStatus,
  WorkType,
} from '../types';

export const CROP_LABELS: Record<CropType, string> = {
  CITRUS: 'Jeruk',
  MANGO: 'Mangga',
  BANANA: 'Pisang',
  GUAVA: 'Jambu',
  CRYSTAL_GUAVA: 'Jambu Kristal',
  OIL_PALM: 'Kelapa Sawit',
  RUBBER: 'Karet',
  COFFEE: 'Kopi',
  COCOA: 'Kakao',
  TEA: 'Teh',
  COCONUT: 'Kelapa',
  SUGARCANE: 'Tebu',
  OTHER: 'Lainnya',
};

export const GROWTH_STAGE_LABELS = {
  VEGETATIVE: 'Vegetatif',
  FLOWERING: 'Berbunga',
  FRUIT_DEVELOPMENT: 'Perkembangan buah',
  HARVEST: 'Panen',
  POST_HARVEST: 'Pascapanen',
  DORMANT: 'Dormansi',
  UNKNOWN: 'Belum diketahui',
} as const;

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  FERTILIZER: 'Pupuk',
  PESTICIDE: 'Pestisida',
  PLANT_CARE: 'Perawatan Tanaman',
};

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  IN: 'Barang Masuk',
  OUT_REALIZATION: 'Pemakaian Realisasi',
  ADJUSTMENT: 'Penyesuaian',
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  VERIFIED: 'Terverifikasi',
  PENDING_REVIEW: 'Menunggu Verifikasi',
  SIMULATION_ONLY: 'DATA SIMULASI',
};

export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  FERTILIZATION: 'Pemupukan',
  SPRAYING: 'Penyemprotan',
  INSPECTION: 'Inspeksi',
  PRUNING: 'Pemangkasan',
  OTHER_CARE: 'Perawatan Lainnya',
};

export const WORK_SCHEDULE_STATUS_LABELS: Record<WorkScheduleStatus, string> = {
  DRAFT: 'DRAFT (Menunggu Tahap 4)',
  PENDING_APPROVAL: 'Menunggu Persetujuan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};
