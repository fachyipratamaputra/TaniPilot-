/**
 * Enum domain Agrowana. Nilai string-nya identik dengan enum pada schema PostgreSQL lama
 * sehingga DTO, respons API, dan data hasil migrasi tetap sama.
 * Urutan deklarasi penting: PostgreSQL mengurutkan enum menurut urutan deklarasi.
 */
export const AccountRole = { ORCHARD_MANAGER: 'ORCHARD_MANAGER' } as const;
export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole];

export const CropType = {
  CITRUS: 'CITRUS',
  MANGO: 'MANGO',
  BANANA: 'BANANA',
  GUAVA: 'GUAVA',
  /** Legacy Firestore/PostgreSQL value; new records should use GUAVA. */
  CRYSTAL_GUAVA: 'CRYSTAL_GUAVA',
  OIL_PALM: 'OIL_PALM',
  RUBBER: 'RUBBER',
  COFFEE: 'COFFEE',
  COCOA: 'COCOA',
  TEA: 'TEA',
  COCONUT: 'COCONUT',
  SUGARCANE: 'SUGARCANE',
  OTHER: 'OTHER',
} as const;
export type CropType = (typeof CropType)[keyof typeof CropType];

export const BlockGrowthStage = {
  VEGETATIVE: 'VEGETATIVE',
  FLOWERING: 'FLOWERING',
  FRUIT_DEVELOPMENT: 'FRUIT_DEVELOPMENT',
  HARVEST: 'HARVEST',
  POST_HARVEST: 'POST_HARVEST',
  DORMANT: 'DORMANT',
  UNKNOWN: 'UNKNOWN',
} as const;
export type BlockGrowthStage = (typeof BlockGrowthStage)[keyof typeof BlockGrowthStage];

export const BlockActiveStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type BlockActiveStatus = (typeof BlockActiveStatus)[keyof typeof BlockActiveStatus];

export const InventoryCategory = {
  FERTILIZER: 'FERTILIZER',
  PESTICIDE: 'PESTICIDE',
  PLANT_CARE: 'PLANT_CARE',
} as const;
export type InventoryCategory = (typeof InventoryCategory)[keyof typeof InventoryCategory];

export const MovementType = {
  IN: 'IN',
  OUT_REALIZATION: 'OUT_REALIZATION',
  ADJUSTMENT: 'ADJUSTMENT',
} as const;
export type MovementType = (typeof MovementType)[keyof typeof MovementType];

export const VerificationStatus = {
  VERIFIED: 'VERIFIED',
  PENDING_REVIEW: 'PENDING_REVIEW',
  SIMULATION_ONLY: 'SIMULATION_ONLY',
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

export const WorkType = {
  FERTILIZATION: 'FERTILIZATION',
  SPRAYING: 'SPRAYING',
  INSPECTION: 'INSPECTION',
  PRUNING: 'PRUNING',
  OTHER_CARE: 'OTHER_CARE',
} as const;
export type WorkType = (typeof WorkType)[keyof typeof WorkType];

export const WorkScheduleStatus = {
  DRAFT: 'DRAFT',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type WorkScheduleStatus = (typeof WorkScheduleStatus)[keyof typeof WorkScheduleStatus];

export const ApprovalDecision = {
  APPROVED: 'APPROVED',
  MODIFIED: 'MODIFIED',
  REJECTED: 'REJECTED',
} as const;
export type ApprovalDecision = (typeof ApprovalDecision)[keyof typeof ApprovalDecision];

export const MessageRole = {
  USER: 'USER',
  ASSISTANT: 'ASSISTANT',
  TOOL: 'TOOL',
  SYSTEM: 'SYSTEM',
} as const;
export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];
