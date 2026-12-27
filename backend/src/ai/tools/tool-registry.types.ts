import { FunctionDeclaration } from '@google/genai';
import type { PendingActionConfirmation } from '../contracts/conversation-persistence.port';
import {
  ToolIntegrationStatus,
  ToolOwnerModule,
  ToolSafetyLevel,
} from '../contracts/external-modules.contracts';

export type ToolExecutionStatus =
  | 'SUCCESS'
  | 'ERROR'
  | 'NOT_INTEGRATED'
  | 'BLOCKED'
  | 'CONFIRMATION_REQUIRED';

export interface ToolExecutionResult {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  status: ToolExecutionStatus;
  ownerModule: ToolOwnerModule;
  integrationStatus: ToolIntegrationStatus;
  sourceLabel: string;
  durationMs: number;
  data?: unknown;
  error?: string;
  pendingConfirmation?: PendingActionConfirmation;
}

export interface ToolValidationOutcome {
  ok: boolean;
  normalizedArgs?: Record<string, unknown>;
  error?: string;
}

export interface RegisteredToolDefinition {
  name: string;
  ownerModule: ToolOwnerModule;
  integrationStatus: ToolIntegrationStatus;
  safetyLevel: ToolSafetyLevel;
  sourceLabel: string;
  declaration: FunctionDeclaration;
  /** Validasi & normalisasi parameter sebelum eksekusi */
  validate?: (args: Record<string, unknown>) => ToolValidationOutcome;
  /** Handler eksekusi aktual (null jika WAITING_INTEGRATION) */
  execute?: (ownerId: string, args: Record<string, unknown>) => Promise<unknown>;
  /** Alias legacy yang tetap didukung untuk kompatibilitas mundur */
  legacyAliases?: string[];
}

export interface ToolRegistryCatalogItem {
  name: string;
  ownerModule: ToolOwnerModule;
  integrationStatus: ToolIntegrationStatus;
  safetyLevel: ToolSafetyLevel;
  sourceLabel: string;
  description: string;
  legacyAliases: string[];
}
