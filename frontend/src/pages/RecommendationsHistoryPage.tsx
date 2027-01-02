import React, { useEffect, useMemo, useState } from 'react';
import { IonSpinner } from '@ionic/react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppIcon } from '../components/common/AppIcon';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { Block, CropType, Orchard, RecommendationSession } from '../types';
import { CROP_LABELS } from '../utils/labels';

const STATUS_LABELS: Record<RecommendationSession['status'], string> = {
  WAITING_FEEDBACK: 'Menunggu masukan',
  FEEDBACK_RECEIVED: 'Masukan diterima',
  COMPLETED: 'Selesai',
};

const formatCropLabel = (crop: CropType | null | undefined) =>
  crop ? (CROP_LABELS[crop] ?? crop) : 'Belum tersedia';

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return 'Belum tersedia';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Belum tersedia' : date.toLocaleString('id-ID');
};

const RecommendationContentView: React.FC<{
  title: string;
  content: RecommendationSession['initialRecommendation'] | null;
}> = ({ title, content }) => (
  <section className="rounded-2xl border border-[#E5EBE2] bg-white p-4">
    <h3 className="text-sm font-extrabold text-[#1F2D24]">{title}</h3>
    {!content ? (
      <p className="mt-2 text-sm text-[#7C887D]">Belum tersedia.</p>
    ) : (
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-[#465348]">
        <p>{content.summary || 'Ringkasan belum tersedia.'}</p>
        {content.irrigation && <p><strong>Penyiraman:</strong> {content.irrigation}</p>}
        {content.fertilization && <p><strong>Pemupukan:</strong> {content.fertilization}</p>}
        {content.disease && <p><strong>Kesehatan tanaman:</strong> {content.disease}</p>}
      </div>
    )}
  </section>
);

export const RecommendationsHistoryPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [sessions, setSessions] = useState<RecommendationSession[]>([]);
  const [orchards, setOrchards] = useState<Orchard[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [selectedOrchardId, setSelectedOrchardId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metadataWarning, setMetadataWarning] = useState('');
  const [feedbackType, setFeedbackType] = useState<'CONFIRM' | 'CORRECTION'>('CONFIRM');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setMetadataWarning('');
      if (!accessToken) {
        setSessions([]);
        setOrchards([]);
        setBlocks([]);
        setError('Sesi akun belum tersedia. Silakan masuk kembali.');
        setLoading(false);
        return;
      }

      try {
        const recommendationPromise = id
          ? apiClient.getRecommendation(accessToken, id).then((session) => [session])
          : apiClient.getRecommendations(accessToken, selectedOrchardId || undefined);

        const [recommendationData, orchardResult, blockResult] = await Promise.all([
          recommendationPromise,
          apiClient.getOrchards(accessToken).then(
            (value) => ({ ok: true as const, value }),
            (reason: unknown) => ({ ok: false as const, reason }),
          ),
          apiClient.getBlocks(accessToken).then(
            (value) => ({ ok: true as const, value }),
            (reason: unknown) => ({ ok: false as const, reason }),
          ),
        ]);
        if (!active) return;
        setSessions(recommendationData);
        setOrchards(orchardResult.ok ? orchardResult.value : []);
        setBlocks(blockResult.ok ? blockResult.value : []);
        const missingMeta: string[] = [];
        if (!orchardResult.ok) missingMeta.push('data kebun');
        if (!blockResult.ok) missingMeta.push('data blok');
        if (missingMeta.length > 0) {
          setMetadataWarning(
            `Rekomendasi berhasil dimuat, tetapi ${missingMeta.join(' dan ')} gagal dimuat sehingga sebagian nama lokasi belum tersedia.`,
          );
        }
      } catch (loadError) {
        if (!active) return;
        setSessions([]);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Riwayat rekomendasi gagal dimuat dari server.',
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [accessToken, id, selectedOrchardId]);

  const orchardById = useMemo(
    () => new Map(orchards.map((orchard) => [orchard.id, orchard])),
    [orchards],
  );
  const blockById = useMemo(
    () => new Map(blocks.map((block) => [block.id, block])),
    [blocks],
  );
  const session = id ? sessions[0] : null;

  const handleSubmitFeedback = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !session || submittingFeedback) return;
    setFeedbackError('');
    setFeedbackSuccess('');

    const trimmedNote = feedbackNote.trim();
    if (feedbackType === 'CORRECTION' && !trimmedNote) {
      setFeedbackError('Catatan kondisi lapangan wajib diisi untuk koreksi.');
      return;
    }

    setSubmittingFeedback(true);
    try {
      const result = await apiClient.submitRecommendationFeedback(accessToken, session.id, {
        feedbackId: `fb-${session.id}-${Date.now()}`,
        type: feedbackType,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
      setSessions([result.session]);
      setFeedbackNote('');
      setFeedbackSuccess('Masukan Anda berhasil disimpan di server.');
    } catch (submitErr) {
      setFeedbackError(
        submitErr instanceof Error
          ? submitErr.message
          : 'Gagal menyimpan masukan. Silakan coba lagi.',
      );
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <MainLayout title={id ? 'Detail Rekomendasi AI' : 'Riwayat Rekomendasi AI'}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7C887D]">
              AI Agent · Data tersimpan
            </p>
            <h1 className="mt-1 text-2xl font-black text-[#1F2D24]">
              {id ? 'Detail rekomendasi' : 'Riwayat rekomendasi'}
            </h1>
          </div>
          {id ? (
            <button
              type="button"
              onClick={() => navigate('/recommendations')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D9E2D5] bg-white px-4 py-2.5 text-sm font-bold text-[#245B35]"
            >
              <AppIcon name="arrow-back-outline" />
              Kembali ke riwayat
            </button>
          ) : (
            <label className="grid gap-1 text-xs font-semibold text-[#59665B]">
              Filter kebun
              <select
                value={selectedOrchardId}
                onChange={(event) => setSelectedOrchardId(event.target.value)}
                className="rounded-xl border border-[#D9E2D5] bg-white px-3 py-2 text-sm text-[#1F2D24]"
              >
                <option value="">Semua kebun</option>
                {orchards.map((orchard) => (
                  <option key={orchard.id} value={orchard.id}>
                    {orchard.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <section className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4 text-xs leading-relaxed text-[#465348]">
          <p>
            Halaman ini hanya menampilkan <strong>sesi rekomendasi AI yang tersimpan di server</strong>{' '}
            (status <code>WAITING_FEEDBACK</code>, <code>FEEDBACK_RECEIVED</code>,{' '}
            <code>COMPLETED</code>), terpisah dari{' '}
            <Link to="/ai-assistant" className="font-bold text-[#245B35] underline">
              riwayat percakapan AI
            </Link>
            . Membuka riwayat tidak mengubah status rekomendasi.
          </p>
          <p className="mt-1">
            Untuk rencana kerja AI yang mengikuti alur persetujuan (<code>DRAFT</code>,{' '}
            <code>PENDING_APPROVAL</code>, <code>APPROVED</code>, <code>REJECTED</code>), buka{' '}
            <Link to="/schedules" className="font-bold text-[#245B35] underline">
              Jadwal Kerja
            </Link>{' '}
            atau{' '}
            <Link to="/approvals" className="font-bold text-[#245B35] underline">
              Persetujuan
            </Link>
            .
          </p>
        </section>

        {metadataWarning && (
          <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {metadataWarning}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            Memuat rekomendasi tersimpan…
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        ) : id && !session ? (
          <div role="status" className="rounded-2xl border border-[#E5EBE2] bg-white p-5 text-sm text-[#59665B]">
            Rekomendasi tidak ditemukan pada akun ini.
          </div>
        ) : id && session ? (
          (() => {
            const orchard = orchardById.get(session.orchardId);
            const block = session.blockId ? blockById.get(session.blockId) : undefined;
            return (
              <>
                <section className="tp-surface-card space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#7C887D]">
                        Dibuat {formatDateTime(session.initialAt)}
                      </p>
                      <h2 className="mt-1 text-lg font-extrabold text-[#1F2D24]">
                        {orchard?.name ?? 'Nama kebun belum tersedia'}
                        {block ? ` · ${block.name}` : session.blockId ? ' · Nama blok belum tersedia' : ''}
                      </h2>
                      <p className="mt-1 text-sm text-[#59665B]">
                        Komoditas: {formatCropLabel(block?.cropType ?? orchard?.primaryCrop)}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#EAF4E4] px-3 py-1.5 text-xs font-extrabold text-[#245B35]">
                      {STATUS_LABELS[session.status]} ({session.status})
                    </span>
                  </div>
                  {session.isSimulation && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                      Catatan: rekomendasi ini ditandai sebagai data simulasi oleh backend.
                    </p>
                  )}
                  {session.lastReassessFailedAt && session.status === 'FEEDBACK_RECEIVED' && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Penilaian ulang terakhir gagal pada {formatDateTime(session.lastReassessFailedAt)}.
                      Rekomendasi awal dan masukan Anda tetap tersimpan.
                    </p>
                  )}
                  {session.context.weatherSource && (
                    <p className="text-xs text-[#59665B]">
                      Cuaca saat dibuat: {session.context.weatherSource}
                      {session.context.weatherFetchedAt
                        ? ` · ${formatDateTime(session.context.weatherFetchedAt)}`
                        : ''}
                    </p>
                  )}
                  {session.context.symptoms.length > 0 && (
                    <p className="text-xs text-[#59665B]">
                      <strong>Gejala tercatat:</strong> {session.context.symptoms.join(', ')}
                    </p>
                  )}
                  {session.context.referenceIds.length > 0 && (
                    <p className="text-xs text-[#59665B]">
                      <strong>Referensi:</strong> {session.context.referenceIds.join(', ')}
                    </p>
                  )}
                  {session.context.careRuleIds.length > 0 && (
                    <p className="text-xs text-[#59665B]">
                      <strong>Aturan perawatan terkait:</strong> {session.context.careRuleIds.join(', ')}
                    </p>
                  )}
                </section>

                <RecommendationContentView title="Rekomendasi awal" content={session.initialRecommendation} />
                {session.feedback ? (
                  <section className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
                    <h3 className="text-sm font-extrabold text-[#1F2D24]">
                      Masukan pengguna · {session.feedback.type === 'CONFIRM' ? 'Konfirmasi' : 'Koreksi'}
                    </h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-[#465348]">
                      {session.feedback.note || 'Tidak ada catatan tambahan.'}
                    </p>
                    <p className="mt-1 text-xs text-[#7C887D]">
                      {formatDateTime(session.feedbackAt)}
                    </p>
                  </section>
                ) : session.status === 'WAITING_FEEDBACK' ? (
                  <section className="rounded-2xl border border-[#C6DFBA] bg-[#F6F8F3] p-4">
                    <h3 className="text-sm font-extrabold text-[#1F2D24]">
                      Kirim masukan kondisi lapangan
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#59665B]">
                      Masukan tersimpan sebagai bagian dari riwayat rekomendasi dan tidak otomatis membuat jadwal kerja atau mengubah stok.
                    </p>
                    <form onSubmit={(event) => void handleSubmitFeedback(event)} className="mt-3 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setFeedbackType('CONFIRM')}
                          className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold ${
                            feedbackType === 'CONFIRM'
                              ? 'border-[#245B35] bg-[#245B35] text-white'
                              : 'border-[#D9E2D5] bg-white text-[#465348]'
                          }`}
                        >
                          Konfirmasi sesuai
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackType('CORRECTION')}
                          className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold ${
                            feedbackType === 'CORRECTION'
                              ? 'border-[#245B35] bg-[#245B35] text-white'
                              : 'border-[#D9E2D5] bg-white text-[#465348]'
                          }`}
                        >
                          Koreksi kondisi
                        </button>
                      </div>
                      <label className="grid gap-1 text-xs font-semibold text-[#465348]">
                        Catatan lapangan {feedbackType === 'CORRECTION' ? '(wajib)' : '(opsional)'}
                        <textarea
                          value={feedbackNote}
                          onChange={(event) => setFeedbackNote(event.target.value)}
                          rows={3}
                          placeholder="Contoh: Tanah di kebun masih lembap, hujan turun tipis pagi ini."
                          className="w-full rounded-xl border border-[#D9E2D5] bg-white px-3 py-2 text-sm text-[#1F2D24]"
                        />
                      </label>
                      {feedbackError && (
                        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                          {feedbackError}
                        </p>
                      )}
                      {feedbackSuccess && (
                        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                          {feedbackSuccess}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={submittingFeedback}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-0 bg-[#245B35] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                      >
                        {submittingFeedback ? 'Menyimpan...' : 'Kirim masukan'}
                      </button>
                    </form>
                  </section>
                ) : null}
                {session.status === 'COMPLETED' && (
                  <RecommendationContentView
                    title="Rekomendasi akhir setelah masukan"
                    content={session.finalRecommendation}
                  />
                )}
              </>
            );
          })()
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl border border-[#E5EBE2] bg-white p-5 text-sm text-[#59665B]">
            Belum ada rekomendasi tersimpan di akun ini. Percakapan AI tidak ditampilkan sebagai
            rekomendasi kecuali backend telah menyimpannya.
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((item) => {
              const orchard = orchardById.get(item.orchardId);
              const block = item.blockId ? blockById.get(item.blockId) : undefined;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => navigate(`/recommendations/${encodeURIComponent(item.id)}`)}
                  className="tp-surface-card block w-full space-y-2 p-4 text-left transition hover:border-[#B8CBB0]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-[#1F2D24]">
                      {orchard?.name ?? 'Nama kebun belum tersedia'}
                      {block ? ` · ${block.name}` : item.blockId ? ' · Nama blok belum tersedia' : ''}
                    </h2>
                    <span className="rounded-full bg-[#EAF4E4] px-2.5 py-1 text-[10px] font-bold text-[#245B35]">
                      {STATUS_LABELS[item.status]} ({item.status})
                    </span>
                  </div>
                  <p className="text-xs text-[#59665B]">
                    {formatCropLabel(block?.cropType ?? orchard?.primaryCrop)}
                    {' · '}{formatDateTime(item.initialAt)}
                  </p>
                  <p className="line-clamp-3 text-sm leading-relaxed text-[#465348]">
                    {item.initialRecommendation.summary}
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#245B35]">
                    Lihat detail <AppIcon name="arrow-forward-outline" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </MainLayout>
  );
};
