import React, { useCallback, useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSpinner,
  IonTextarea,
  IonToast,
} from '@ionic/react';
import {
  addOutline,
  alertCircleOutline,
  calendarOutline,
  chatbubblesOutline,
  cloudOutline,
  constructOutline,
  refreshOutline,
  sendOutline,
  sparklesOutline,
} from 'ionicons/icons';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type {
  AiConversationSummary,
  AiMessage,
  AiRuntimeStatus,
  WeatherForecast,
  WorkSchedule,
} from '../types';
import { WORK_SCHEDULE_STATUS_LABELS, WORK_TYPE_LABELS } from '../utils/labels';

export const AiAssistantPage: React.FC = () => {
  const { accessToken } = useAuth();

  const [aiStatus, setAiStatus] = useState<AiRuntimeStatus | null>(null);
  const [weather, setWeather] = useState<WeatherForecast | null>(null);
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [draftSchedules, setDraftSchedules] = useState<WorkSchedule[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);

  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadWorkspace = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [statusData, convList, draftList, weatherData] = await Promise.all([
        apiClient.getAiStatus(accessToken),
        apiClient.getAiConversations(accessToken),
        apiClient.getWorkSchedules(accessToken, { status: 'DRAFT' }),
        apiClient.getWeatherForecast(accessToken).catch(() => null),
      ]);
      setAiStatus(statusData);
      setConversations(convList);
      setDraftSchedules(draftList);
      setWeather(weatherData);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat ruang kerja AI Agent.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const openConversation = async (id: string) => {
    if (!accessToken) return;
    setActiveConversationId(id);
    setLoadingMessages(true);
    try {
      const detail = await apiClient.getAiConversation(accessToken, id);
      setMessages(detail.messages);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat percakapan.', 'danger');
    } finally {
      setLoadingMessages(false);
    }
  };

  const startNewConversation = () => {
    setActiveConversationId(null);
    setMessages([]);
  };

  const handleSend = async () => {
    if (!accessToken) return;
    const trimmed = inputMessage.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      const response = await apiClient.sendAiChatMessage(accessToken, {
        conversationId: activeConversationId ?? undefined,
        message: trimmed,
      });

      setActiveConversationId(response.conversationId);
      setInputMessage('');
      const detail = await apiClient.getAiConversation(accessToken, response.conversationId);
      setMessages(detail.messages);

      const [convList, draftList] = await Promise.all([
        apiClient.getAiConversations(accessToken),
        apiClient.getWorkSchedules(accessToken, { status: 'DRAFT' }),
      ]);
      setConversations(convList);
      setDraftSchedules(draftList);

      if (response.createdDrafts.length > 0) {
        showToast(
          `AI menyimpan ${response.createdDrafts.length} draft rencana pekerjaan (status DRAFT, belum mengurangi stok).`,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim pesan ke AI Agent.', 'danger');
    } finally {
      setSending(false);
    }
  };

  return (
    <MainLayout title="TaniPilot AI Assistant">
      <div className="mx-auto max-w-6xl space-y-5 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#102116]">TaniPilot AI Agent (Tahap 3)</h1>
            <p className="text-sm text-slate-600">
              Orkestrasi Gemini + Function Calling untuk membaca kebun, cuaca Open-Meteo, stok,
              aturan dosis terverifikasi, dan menyusun DRAFT rencana kerja.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {aiStatus && (
              <IonBadge color={aiStatus.apiKeyConfigured ? 'success' : 'warning'}>
                {aiStatus.model} • {aiStatus.apiKeyConfigured ? 'API Key Siap' : 'Key Belum Ada'}
              </IonBadge>
            )}
            <IonButton
              fill="outline"
              size="small"
              onClick={() => void loadWorkspace()}
              disabled={loading}
            >
              <IonIcon slot="start" icon={refreshOutline} />
              Segarkan
            </IonButton>
          </div>
        </div>

        {aiStatus && !aiStatus.apiKeyConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <IonIcon icon={alertCircleOutline} className="mt-0.5 text-lg shrink-0" />
              <p>
                <strong>GEMINI_API_KEY</strong> belum dikonfigurasi di <code>backend/.env</code>.
                Tambahkan API key Gemini Free Tier untuk mengaktifkan chat dan function calling AI.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Sidebar: Conversations & Weather */}
          <div className="space-y-4">
            <IonCard className="m-0">
              <IonCardHeader>
                <div className="flex items-center gap-2">
                  <IonIcon icon={cloudOutline} className="text-lg text-[#1b6b3a]" />
                  <IonCardTitle className="text-sm font-bold text-[#102116]">
                    Cuaca Open-Meteo
                  </IonCardTitle>
                </div>
              </IonCardHeader>
              <IonCardContent className="text-xs text-slate-700">
                {!weather ? (
                  <p className="text-slate-500">Data cuaca belum dapat dimuat.</p>
                ) : weather.needsLocation ? (
                  <p className="text-amber-800">{weather.message}</p>
                ) : weather.current ? (
                  <div className="space-y-1">
                    <p className="font-semibold text-[#102116]">{weather.locationName}</p>
                    <p>Suhu saat ini: {weather.current.temperatureC ?? '-'} °C</p>
                    <p>Curah hujan: {weather.current.precipitationMm ?? 0} mm</p>
                    <p>Angin: {weather.current.windSpeedKmh ?? '-'} km/jam</p>
                  </div>
                ) : (
                  <p className="text-slate-500">Prakiraan cuaca saat ini belum tersedia.</p>
                )}
              </IonCardContent>
            </IonCard>

            <IonCard className="m-0">
              <IonCardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IonIcon icon={chatbubblesOutline} className="text-lg text-[#1b6b3a]" />
                    <IonCardTitle className="text-sm font-bold text-[#102116]">
                      Riwayat Percakapan
                    </IonCardTitle>
                  </div>
                  <IonButton size="small" fill="clear" onClick={startNewConversation}>
                    <IonIcon slot="start" icon={addOutline} />
                    Baru
                  </IonButton>
                </div>
              </IonCardHeader>
              <IonCardContent className="p-0">
                {loading ? (
                  <div className="flex justify-center py-6">
                    <IonSpinner name="crescent" />
                  </div>
                ) : conversations.length === 0 ? (
                  <p className="px-4 pb-4 text-xs text-slate-500">Belum ada percakapan tersimpan.</p>
                ) : (
                  <IonList lines="full">
                    {conversations.map((conv) => (
                      <IonItem
                        key={conv.id}
                        button
                        color={activeConversationId === conv.id ? 'light' : undefined}
                        onClick={() => void openConversation(conv.id)}
                      >
                        <IonLabel>
                          <p className="truncate text-sm font-semibold">{conv.title}</p>
                          <p className="text-[11px] text-slate-500">{conv.messageCount} pesan</p>
                        </IonLabel>
                      </IonItem>
                    ))}
                  </IonList>
                )}
              </IonCardContent>
            </IonCard>
          </div>

          {/* Chat Area */}
          <div className="space-y-4 lg:col-span-2">
            <IonCard className="m-0">
              <IonCardHeader>
                <div className="flex items-center gap-2">
                  <IonIcon icon={sparklesOutline} className="text-lg text-[#1b6b3a]" />
                  <IonCardTitle className="text-sm font-bold text-[#102116]">
                    Percakapan dengan TaniPilot AI Agent
                  </IonCardTitle>
                </div>
              </IonCardHeader>
              <IonCardContent className="space-y-4">
                <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {loadingMessages ? (
                    <div className="flex justify-center py-10">
                      <IonSpinner name="crescent" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="space-y-2 py-8 text-center text-xs text-slate-500">
                      <p className="font-semibold text-slate-700">Mulai percakapan baru</p>
                      <p>
                        Contoh: &ldquo;Periksa stok pupuk, cuaca kebun, dan buatkan DRAFT rencana
                        inspeksi minggu depan.&rdquo;
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      if (msg.role === 'TOOL') {
                        return (
                          <div
                            key={msg.id}
                            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600"
                          >
                            <IonIcon icon={constructOutline} className="text-slate-500 shrink-0" />
                            <span>{msg.content}</span>
                          </div>
                        );
                      }
                      const isUser = msg.role === 'USER';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                              isUser
                                ? 'bg-[#1b6b3a] text-white'
                                : 'border border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            {msg.content}
                            {!isUser &&
                              msg.metadata?.createdDrafts &&
                              msg.metadata.createdDrafts.length > 0 && (
                                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900">
                                  Menyimpan {msg.metadata.createdDrafts.length} draft rencana kerja
                                  (status DRAFT, belum mengurangi stok).
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="space-y-2">
                  <IonTextarea
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1 text-sm"
                    rows={3}
                    placeholder="Tulis instruksi atau pertanyaan untuk TaniPilot AI Agent..."
                    value={inputMessage}
                    onIonInput={(e) => setInputMessage(String(e.detail.value ?? ''))}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      AI hanya membuat rencana berstatus DRAFT dan tidak mengurangi stok secara
                      otomatis.
                    </p>
                    <IonButton
                      color="primary"
                      size="small"
                      disabled={sending || !inputMessage.trim()}
                      onClick={() => void handleSend()}
                    >
                      {sending ? (
                        <>
                          <IonSpinner name="crescent" className="mr-1.5" />
                          Memproses...
                        </>
                      ) : (
                        <>
                          <IonIcon slot="start" icon={sendOutline} />
                          Kirim
                        </>
                      )}
                    </IonButton>
                  </div>
                </div>
              </IonCardContent>
            </IonCard>

            <IonCard className="m-0">
              <IonCardHeader>
                <div className="flex items-center gap-2">
                  <IonIcon icon={calendarOutline} className="text-lg text-[#1b6b3a]" />
                  <IonCardTitle className="text-sm font-bold text-[#102116]">
                    Draft Rencana Pekerjaan dari AI ({draftSchedules.length})
                  </IonCardTitle>
                </div>
              </IonCardHeader>
              <IonCardContent className="space-y-2.5">
                {draftSchedules.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada draft rencana pekerjaan tersimpan. Persetujuan manusia akan
                    diaktifkan pada Tahap 4.
                  </p>
                ) : (
                  draftSchedules.map((draft) => (
                    <div
                      key={draft.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#102116]">{draft.title}</p>
                        <IonBadge color="warning">
                          {WORK_SCHEDULE_STATUS_LABELS[draft.status]}
                        </IonBadge>
                      </div>
                      <p className="mt-1">
                        {WORK_TYPE_LABELS[draft.workType]} • {draft.block?.name ?? 'Blok'} •{' '}
                        {new Date(draft.scheduledAt).toLocaleString('id-ID')}
                      </p>
                      {draft.recommendationReason && (
                        <p className="mt-1 text-slate-600">{draft.recommendationReason}</p>
                      )}
                      {draft.limitations && (
                        <p className="mt-1 text-[11px] text-amber-800">
                          Keterbatasan: {draft.limitations}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </IonCardContent>
            </IonCard>
          </div>
        </div>

        <IonToast
          isOpen={toast.open}
          message={toast.message}
          color={toast.color}
          duration={4000}
          onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
        />
      </div>
    </MainLayout>
  );
};
