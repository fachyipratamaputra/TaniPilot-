import { useContext } from 'react';
import { AiChatContext, type AiChatContextValue } from '../contexts/ai-chat-context';

export function useAiChat(): AiChatContextValue {
  const ctx = useContext(AiChatContext);
  if (!ctx) {
    throw new Error('useAiChat harus digunakan di dalam AiChatProvider.');
  }
  return ctx;
}
