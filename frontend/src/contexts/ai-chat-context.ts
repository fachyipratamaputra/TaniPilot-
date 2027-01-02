import { createContext } from 'react';
import type {
  AiChatContextRef,
  AiChatCorrection,
  AiConversationContext,
  AiConversationSummary,
  AiMessage,
  Block,
  UserLocationContext,
  WeatherForecast,
  WorkSchedule,
} from '../types';

export interface SendAiMessageOptions {
  overrideText?: string;
  contextRef?: AiChatContextRef;
  correction?: AiChatCorrection;
  confirmPendingAction?: boolean;
  cancelPendingAction?: boolean;
}

export type UserLocationStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

export interface AiChatContextValue {
  conversations: AiConversationSummary[];
  draftSchedules: WorkSchedule[];
  draftLoadError: string | null;
  blocks: Block[];
  weather: WeatherForecast | null;
  userLocation: UserLocationContext | null;
  locationStatus: UserLocationStatus;
  locationError: string | null;
  activeConversationId: string | null;
  activeContext: AiConversationContext | null;
  pendingContextRef: AiChatContextRef | null;
  messages: AiMessage[];
  visibleMessages: AiMessage[];
  loadingWorkspace: boolean;
  loadingMessages: boolean;
  sending: boolean;
  phaseIndex: number;
  inlineError: string | null;
  canRetryLastMessage: boolean;
  lastCreatedDraftCount: number;
  setPendingContextRef: (ref: AiChatContextRef | null) => void;
  clearInlineError: () => void;
  clearDraftCountNotice: () => void;
  refreshWorkspace: () => Promise<void>;
  requestUserLocation: (options?: { force?: boolean }) => Promise<UserLocationContext | null>;
  openConversation: (id: string) => Promise<void>;
  startNewConversation: () => void;
  deleteConversation: (id: string) => Promise<{ ok: boolean; error?: string }>;
  sendMessage: (text: string, options?: SendAiMessageOptions) => Promise<{ ok: boolean; createdDrafts: number }>;
  retryLastMessage: () => Promise<{ ok: boolean; createdDrafts: number }>;
}

export const AiChatContext = createContext<AiChatContextValue | undefined>(undefined);
