import React, { useCallback, useEffect, useState } from 'react';
import {
  IonAlert,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonCheckbox,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToast,
  IonToolbar,
} from '@ionic/react';
import {
  addOutline,
  alertCircleOutline,
  createOutline,
  flaskOutline,
  refreshOutline,
  shieldCheckmarkOutline,
  trashOutline,
} from 'ionicons/icons';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { CropType, DoseRule, VerificationStatus } from '../types';
import { CROP_LABELS, VERIFICATION_STATUS_LABELS } from '../utils/labels';

export const DoseRulesPage: React.FC = () => {
  const { accessToken } = useAuth();
  const [rules, setRules] = useState<DoseRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DoseRule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DoseRule | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const [targetCrop, setTargetCrop] = useState<CropType>('CITRUS');
  const [targetPestOrDisease, setTargetPestOrDisease] = useState('');
  const [productName, setProductName] = useState('');
  const [activeIngredient, setActiveIngredient] = useState('');
  const [doseAmount, setDoseAmount] = useState('');
  const [doseUnit, setDoseUnit] = useState('ml/liter air');
  const [applicationMethod, setApplicationMethod] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [safetyNotes, setSafetyNotes] = useState('');
  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>('PENDING_REVIEW');
  const [isSimulation, setIsSimulation] = useState(false);

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadRules = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getDoseRules(accessToken, { verifiedOnly });
      setRules(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat aturan dosis.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken, verifiedOnly]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const openCreateModal = () => {
    setEditing(null);
    setTargetCrop('CITRUS');
    setTargetPestOrDisease('');
    setProductName('');
    setActiveIngredient('');
    setDoseAmount('');
    setDoseUnit('ml/liter air');
    setApplicationMethod('');
    setSourceReference('');
    setSafetyNotes('');
    setVerificationStatus('PENDING_REVIEW');
    setIsSimulation(false);
    setModalOpen(true);
  };

  const openEditModal = (rule: DoseRule) => {
    setEditing(rule);
    setTargetCrop(rule.targetCrop);
    setTargetPestOrDisease(rule.targetPestOrDisease);
    setProductName(rule.productName);
    setActiveIngredient(rule.activeIngredient ?? '');
    setDoseAmount(String(rule.doseAmount));
    setDoseUnit(rule.doseUnit);
    setApplicationMethod(rule.applicationMethod);
    setSourceReference(rule.sourceReference);
    setSafetyNotes(rule.safetyNotes ?? '');
    setVerificationStatus(rule.verificationStatus);
    setIsSimulation(rule.isSimulation);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    if (targetPestOrDisease.trim().length < 2 || productName.trim().length < 2) {
      showToast('Hama/penyakit sasaran dan nama produk wajib diisi (minimal 2 karakter).', 'warning');
      return;
    }
    const parsedDose = Number(doseAmount);
    if (!doseAmount.trim() || !Number.isFinite(parsedDose) || parsedDose <= 0) {
      showToast('Dosis harus berupa angka lebih dari 0.', 'warning');
      return;
    }
    if (!doseUnit.trim()) {
      showToast('Satuan dosis wajib diisi.', 'warning');
      return;
    }
    if (applicationMethod.trim().length < 3 || sourceReference.trim().length < 3) {
      showToast('Metode penggunaan dan sumber label/anjuran wajib diisi (minimal 3 karakter).', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        targetCrop,
        targetPestOrDisease: targetPestOrDisease.trim(),
        productName: productName.trim(),
        activeIngredient: editing ? activeIngredient.trim() : activeIngredient.trim() || undefined,
        doseAmount: parsedDose,
        doseUnit: doseUnit.trim(),
        applicationMethod: applicationMethod.trim(),
        sourceReference: sourceReference.trim(),
        safetyNotes: editing ? safetyNotes.trim() : safetyNotes.trim() || undefined,
        verificationStatus: isSimulation ? 'SIMULATION_ONLY' : verificationStatus,
        isSimulation,
      };
      if (editing) {
        await apiClient.updateDoseRule(accessToken, editing.id, payload);
        showToast('Aturan dosis berhasil diperbarui.');
      } else {
        await apiClient.createDoseRule(accessToken, payload);
        showToast('Aturan dosis berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan aturan dosis.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!accessToken || !deleteTarget) return;
    try {
      await apiClient.deleteDoseRule(accessToken, deleteTarget.id);
      showToast('Aturan dosis berhasil dihapus.');
      setDeleteTarget(null);
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus aturan dosis.', 'danger');
    }
  };

  return (
    <MainLayout title="Aturan Dosis">
      <div className="mx-auto max-w-6xl space-y-5 pb-10">
        <div className="tp-surface-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold text-[#102116]">Aturan Dosis Terverifikasi</h1>
            <p className="mt-1 text-sm text-slate-600">
              AI Agent tidak boleh membuat dosis sendiri dan hanya menggunakan aturan berstatus
              Terverifikasi (non-simulasi).
            </p>
          </div>
          <IonButton color="primary" onClick={openCreateModal}>
            <IonIcon slot="start" icon={addOutline} />
            Tambah Aturan Dosis
          </IonButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <IonChip
            color={!verifiedOnly ? 'primary' : 'medium'}
            outline={verifiedOnly}
            onClick={() => setVerifiedOnly(false)}
          >
            <span>Semua Aturan</span>
          </IonChip>
          <IonChip
            color={verifiedOnly ? 'success' : 'medium'}
            outline={!verifiedOnly}
            onClick={() => setVerifiedOnly(true)}
          >
            <IonIcon icon={shieldCheckmarkOutline} />
            <span>Terverifikasi untuk AI</span>
          </IonChip>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat aturan dosis...</span>
          </div>
        ) : loadError ? (
          <IonCard className="border-red-200 bg-red-50">
            <IonCardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <IonIcon icon={alertCircleOutline} className="text-4xl text-red-600" />
              <p className="text-sm font-semibold text-red-900">{loadError}</p>
              <IonButton size="small" color="danger" fill="outline" onClick={loadRules}>
                <IonIcon slot="start" icon={refreshOutline} />
                Coba Lagi
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : rules.length === 0 ? (
          <IonCard>
            <IonCardContent className="py-10 text-center">
              <IonIcon icon={flaskOutline} className="mx-auto text-4xl text-[#1b6b3a]" />
              <p className="mt-3 text-base font-bold text-slate-800">Belum ada aturan dosis</p>
              <p className="mt-1 text-sm text-slate-600">
                Masukkan aturan dosis dari label resmi produk beserta status verifikasinya.
              </p>
            </IonCardContent>
          </IonCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rules.map((rule) => (
              <IonCard key={rule.id} className={rule.isSimulation ? 'border-amber-300' : ''}>
                <IonCardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {CROP_LABELS[rule.targetCrop]} • Sasaran: {rule.targetPestOrDisease}
                      </p>
                      <IonCardTitle className="text-base font-bold text-[#102116]">
                        {rule.productName}
                      </IonCardTitle>
                    </div>
                    <IonBadge
                      color={
                        rule.verificationStatus === 'VERIFIED'
                          ? 'success'
                          : rule.verificationStatus === 'SIMULATION_ONLY'
                            ? 'warning'
                            : 'medium'
                      }
                    >
                      {VERIFICATION_STATUS_LABELS[rule.verificationStatus]}
                    </IonBadge>
                  </div>
                </IonCardHeader>
                <IonCardContent className="space-y-2.5 text-xs text-slate-600">
                  {rule.isSimulation && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 font-semibold text-amber-900">
                      DATA SIMULASI — Tidak boleh digunakan sebagai rekomendasi bahan kimia nyata.
                    </p>
                  )}
                  <p className="text-sm font-bold text-[#1b6b3a]">
                    Dosis: {rule.doseAmount} {rule.doseUnit}
                  </p>
                  {rule.activeIngredient && (
                    <p>
                      Bahan aktif: <strong>{rule.activeIngredient}</strong>
                    </p>
                  )}
                  <p>
                    Metode: <strong>{rule.applicationMethod}</strong>
                  </p>
                  <p>
                    Sumber label/anjuran: <strong>{rule.sourceReference}</strong>
                  </p>
                  {rule.safetyNotes && <p>Keselamatan: {rule.safetyNotes}</p>}
                  <div className="flex gap-2 pt-2">
                    <IonButton
                      size="small"
                      fill="outline"
                      color="medium"
                      onClick={() => openEditModal(rule)}
                    >
                      <IonIcon slot="start" icon={createOutline} />
                      Ubah
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="danger"
                      onClick={() => setDeleteTarget(rule)}
                    >
                      <IonIcon slot="start" icon={trashOutline} />
                      Hapus
                    </IonButton>
                  </div>
                </IonCardContent>
              </IonCard>
            ))}
          </div>
        )}
      </div>

      <IonModal isOpen={modalOpen} onDidDismiss={() => setModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>{editing ? 'Ubah Aturan Dosis' : 'Tambah Aturan Dosis'}</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleSave} className="space-y-4">
            <IonList lines="full" className="rounded-xl border border-slate-200">
              <IonItem>
                <IonSelect
                  label="Tanaman Sasaran *"
                  labelPlacement="stacked"
                  value={targetCrop}
                  onIonChange={(e) => setTargetCrop(e.detail.value as CropType)}
                >
                  <IonSelectOption value="CITRUS">Jeruk</IonSelectOption>
                  <IonSelectOption value="MANGO">Mangga</IonSelectOption>
                  <IonSelectOption value="BANANA">Pisang</IonSelectOption>
                  <IonSelectOption value="GUAVA">Jambu</IonSelectOption>
                  <IonSelectOption value="OTHER">Lainnya</IonSelectOption>
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonInput
                  label="Hama / Penyakit / Kebutuhan Sasaran *"
                  labelPlacement="stacked"
                  value={targetPestOrDisease}
                  placeholder="Contoh: Kutu daun / Pemupukan fase vegetatif"
                  onIonInput={(e) => setTargetPestOrDisease(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Nama Produk *"
                  labelPlacement="stacked"
                  value={productName}
                  onIonInput={(e) => setProductName(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Bahan Aktif"
                  labelPlacement="stacked"
                  value={activeIngredient}
                  onIonInput={(e) => setActiveIngredient(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Dosis *"
                  labelPlacement="stacked"
                  type="number"
                  step="0.01"
                  value={doseAmount}
                  onIonInput={(e) => setDoseAmount(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Satuan Dosis *"
                  labelPlacement="stacked"
                  value={doseUnit}
                  placeholder="ml/liter air atau gram/pohon"
                  onIonInput={(e) => setDoseUnit(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Metode Penggunaan *"
                  labelPlacement="stacked"
                  value={applicationMethod}
                  placeholder="Semprot daun / tabur melingkar"
                  onIonInput={(e) => setApplicationMethod(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Sumber Aturan / Label Produk *"
                  labelPlacement="stacked"
                  value={sourceReference}
                  placeholder="Contoh: Label kemasan resmi produk ..."
                  onIonInput={(e) => setSourceReference(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonTextarea
                  label="Catatan Keselamatan"
                  labelPlacement="stacked"
                  rows={2}
                  value={safetyNotes}
                  onIonInput={(e) => setSafetyNotes(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonCheckbox
                  checked={isSimulation}
                  onIonChange={(e) => {
                    const checked = Boolean(e.detail.checked);
                    setIsSimulation(checked);
                    if (checked) {
                      setVerificationStatus('SIMULATION_ONLY');
                    } else if (verificationStatus === 'SIMULATION_ONLY') {
                      setVerificationStatus('PENDING_REVIEW');
                    }
                  }}
                >
                  Tandai sebagai DATA SIMULASI (tidak dipakai untuk bahan kimia nyata)
                </IonCheckbox>
              </IonItem>
              {!isSimulation && (
                <IonItem lines="none">
                  <IonSelect
                    label="Status Verifikasi"
                    labelPlacement="stacked"
                    value={verificationStatus}
                    onIonChange={(e) => setVerificationStatus(e.detail.value as VerificationStatus)}
                  >
                    <IonSelectOption value="PENDING_REVIEW">Menunggu Verifikasi</IonSelectOption>
                    <IonSelectOption value="VERIFIED">Terverifikasi (Siap Dipakai AI)</IonSelectOption>
                  </IonSelect>
                </IonItem>
              )}
            </IonList>

            <IonButton type="submit" expand="block" color="primary" disabled={saving}>
              {saving ? <IonSpinner name="crescent" className="mr-2" /> : null}
              {editing ? 'Simpan Perubahan' : 'Simpan Aturan Dosis'}
            </IonButton>
          </form>
        </IonContent>
      </IonModal>

      <IonAlert
        isOpen={Boolean(deleteTarget)}
        onDidDismiss={() => setDeleteTarget(null)}
        header="Hapus Aturan Dosis?"
        message={`Aturan untuk "${deleteTarget?.productName ?? ''}" akan dihapus.`}
        buttons={[
          { text: 'Batal', role: 'cancel' },
          { text: 'Hapus', role: 'destructive', handler: handleDelete },
        ]}
      />

      <IonToast
        isOpen={toast.open}
        message={toast.message}
        color={toast.color}
        duration={3000}
        onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </MainLayout>
  );
};
