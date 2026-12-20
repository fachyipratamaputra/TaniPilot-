import React, { useCallback, useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonToast,
} from '@ionic/react';
import {
  alertCircleOutline,
  arrowBackOutline,
  refreshOutline,
  saveOutline,
} from 'ionicons/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { InventoryCategory, InventoryItem } from '../types';
import { MOVEMENT_TYPE_LABELS } from '../utils/labels';

export const InventoryDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { accessToken } = useAuth();
  const navigate = useNavigate();

  const [item, setItem] = useState<InventoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('FERTILIZER');
  const [activeIngredient, setActiveIngredient] = useState('');
  const [unit, setUnit] = useState('');
  const [minimumStock, setMinimumStock] = useState('');
  const [notes, setNotes] = useState('');

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadItem = useCallback(async () => {
    if (!accessToken || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getInventoryItem(accessToken, id);
      setItem(data);
      setProductName(data.productName);
      setCategory(data.category);
      setActiveIngredient(data.activeIngredient ?? '');
      setUnit(data.unit);
      setMinimumStock(String(data.minimumStock));
      setNotes(data.notes ?? '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat detail produk.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !id) return;

    if (productName.trim().length < 2) {
      showToast('Nama produk wajib diisi (minimal 2 karakter).', 'warning');
      return;
    }
    if (!unit.trim()) {
      showToast('Satuan stok wajib diisi.', 'warning');
      return;
    }
    const parsedMin = Number(minimumStock);
    if (!minimumStock.trim() || !Number.isFinite(parsedMin) || parsedMin < 0) {
      showToast('Stok minimum wajib diisi dengan angka >= 0.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await apiClient.updateInventoryItem(accessToken, id, {
        productName: productName.trim(),
        category,
        activeIngredient: activeIngredient.trim(),
        unit: unit.trim(),
        minimumStock: parsedMin,
        notes: notes.trim(),
      });
      showToast('Data produk berhasil diperbarui.');
      await loadItem();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui produk.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MainLayout title={item ? item.productName : 'Detail Produk Stok'}>
      <div className="mx-auto max-w-4xl space-y-5 pb-10">
        <div>
          <IonButton fill="outline" size="small" onClick={() => navigate('/inventory')}>
            <IonIcon slot="start" icon={arrowBackOutline} />
            Kembali ke Manajemen Stok
          </IonButton>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat detail produk...</span>
          </div>
        ) : loadError ? (
          <IonCard className="border-red-200 bg-red-50">
            <IonCardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <IonIcon icon={alertCircleOutline} className="text-4xl text-red-600" />
              <p className="text-sm font-semibold text-red-900">{loadError}</p>
              <IonButton size="small" color="danger" fill="outline" onClick={loadItem}>
                <IonIcon slot="start" icon={refreshOutline} />
                Coba Lagi
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : !item ? (
          <IonCard>
            <IonCardContent className="py-8 text-center text-sm text-slate-600">
              Produk stok tidak ditemukan.
            </IonCardContent>
          </IonCard>
        ) : (
          <>
            <IonCard>
              <IonCardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <IonCardTitle className="text-xl font-bold text-[#102116]">
                    {item.productName}
                  </IonCardTitle>
                  <IonBadge color={item.isLowStock ? 'warning' : 'success'}>
                    Stok: {item.currentStock} {item.unit}
                  </IonBadge>
                </div>
              </IonCardHeader>
              <IonCardContent>
                <form onSubmit={handleSave} className="space-y-4">
                  <IonList lines="full" className="rounded-xl border border-slate-200">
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
                      <IonSelect
                        label="Kategori"
                        labelPlacement="stacked"
                        value={category}
                        onIonChange={(e) => setCategory(e.detail.value as InventoryCategory)}
                      >
                        <IonSelectOption value="FERTILIZER">Pupuk</IonSelectOption>
                        <IonSelectOption value="PESTICIDE">Pestisida</IonSelectOption>
                        <IonSelectOption value="PLANT_CARE">Perawatan Tanaman</IonSelectOption>
                      </IonSelect>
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
                        label="Satuan *"
                        labelPlacement="stacked"
                        value={unit}
                        onIonInput={(e) => setUnit(String(e.detail.value ?? ''))}
                        required
                      />
                    </IonItem>
                    <IonItem>
                      <IonInput
                        label="Stok Minimum *"
                        labelPlacement="stacked"
                        type="number"
                        step="0.01"
                        value={minimumStock}
                        onIonInput={(e) => setMinimumStock(String(e.detail.value ?? ''))}
                        required
                      />
                    </IonItem>
                    <IonItem lines="none">
                      <IonTextarea
                        label="Catatan"
                        labelPlacement="stacked"
                        rows={3}
                        value={notes}
                        onIonInput={(e) => setNotes(String(e.detail.value ?? ''))}
                      />
                    </IonItem>
                  </IonList>

                  <IonButton type="submit" color="primary" disabled={saving}>
                    {saving ? (
                      <IonSpinner name="crescent" className="mr-2" />
                    ) : (
                      <IonIcon slot="start" icon={saveOutline} />
                    )}
                    Simpan Perubahan Produk
                  </IonButton>
                </form>
              </IonCardContent>
            </IonCard>

            <IonCard>
              <IonCardHeader>
                <IonCardTitle className="text-base font-bold text-[#102116]">
                  Riwayat Mutasi Produk Ini
                </IonCardTitle>
              </IonCardHeader>
              <IonCardContent>
                {!item.movements || item.movements.length === 0 ? (
                  <p className="text-sm text-slate-500">Belum ada mutasi untuk produk ini.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {item.movements.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">
                            {MOVEMENT_TYPE_LABELS[m.movementType]} ({m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange} {item.unit})
                          </p>
                          <p className="text-slate-500">{m.referenceNote || 'Tanpa catatan'}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-[#102116]">
                            Saldo: {m.balanceAfter} {item.unit}
                          </p>
                          <p className="text-slate-500">
                            {new Date(m.createdAt).toLocaleString('id-ID')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </IonCardContent>
            </IonCard>
          </>
        )}
      </div>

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
