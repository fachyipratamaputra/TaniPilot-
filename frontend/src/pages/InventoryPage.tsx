import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonChip, IonContent, IonHeader, IonInput, IonItem, IonList, IonModal, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonTitle, IonToast, IonToolbar } from '@ionic/react';

import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { InventoryCategory, InventoryItem, StockMovement } from '../types';
import { INVENTORY_CATEGORY_LABELS, MOVEMENT_TYPE_LABELS } from '../utils/labels';

export const InventoryPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filterCategory, setFilterCategory] = useState<InventoryCategory | 'ALL'>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  // Create product form
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('FERTILIZER');
  const [activeIngredient, setActiveIngredient] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [unit, setUnit] = useState('kg');
  const [minimumStock, setMinimumStock] = useState('10');
  const [notes, setNotes] = useState('');

  // Movement form
  const [movementItemId, setMovementItemId] = useState('');
  const [movementType, setMovementType] = useState<'IN' | 'ADJUSTMENT'>('IN');
  const [quantityChange, setQuantityChange] = useState('');
  const [referenceNote, setReferenceNote] = useState('');

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadData = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [itemData, movementData] = await Promise.all([
        apiClient.getInventory(accessToken, {
          category: filterCategory === 'ALL' ? undefined : filterCategory,
          lowStockOnly,
        }),
        apiClient.getStockMovements(accessToken),
      ]);
      setItems(itemData);
      setMovements(movementData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat data stok.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken, filterCategory, lowStockOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    if (productName.trim().length < 2) {
      showToast('Nama produk wajib diisi (minimal 2 karakter).', 'warning');
      return;
    }
    if (!unit.trim()) {
      showToast('Satuan stok wajib diisi.', 'warning');
      return;
    }
    const parsedInitial = initialStock.trim() ? Number(initialStock) : 0;
    if (!Number.isFinite(parsedInitial) || parsedInitial < 0) {
      showToast('Stok awal tidak boleh bernilai negatif.', 'warning');
      return;
    }
    const parsedMin = Number(minimumStock);
    if (!minimumStock.trim() || !Number.isFinite(parsedMin) || parsedMin < 0) {
      showToast('Stok minimum wajib diisi dengan angka >= 0.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await apiClient.createInventoryItem(accessToken, {
        productName: productName.trim(),
        category,
        activeIngredient: activeIngredient.trim() || undefined,
        initialStock: parsedInitial,
        unit: unit.trim(),
        minimumStock: parsedMin,
        notes: notes.trim() || undefined,
      });
      showToast('Produk stok berhasil ditambahkan.');
      setCreateModalOpen(false);
      setProductName('');
      setActiveIngredient('');
      setInitialStock('0');
      setNotes('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah produk stok.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !movementItemId) return;

    const parsedChange = Number(quantityChange);
    if (!quantityChange.trim() || !Number.isFinite(parsedChange) || parsedChange === 0) {
      showToast('Jumlah perubahan stok harus berupa angka selain 0.', 'warning');
      return;
    }
    if (movementType === 'IN' && parsedChange <= 0) {
      showToast('Barang masuk (IN) harus bernilai lebih dari 0.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.recordStockMovement(accessToken, {
        itemId: movementItemId,
        movementType,
        quantityChange: parsedChange,
        referenceNote: referenceNote.trim() || undefined,
      });
      showToast(
        res.item.isLowStock
          ? `Mutasi tercatat. Peringatan: stok "${res.item.productName}" berada di batas minimum!`
          : 'Mutasi stok berhasil dicatat.',
        res.item.isLowStock ? 'warning' : 'success',
      );
      setMovementModalOpen(false);
      setQuantityChange('');
      setReferenceNote('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat mutasi stok.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const openMovementForItem = (itemId?: string) => {
    setMovementItemId(itemId ?? items[0]?.id ?? '');
    setMovementType('IN');
    setQuantityChange('');
    setReferenceNote('');
    setMovementModalOpen(true);
  };

  const lowStockItems = items.filter((item) => item.isLowStock);

  return (
    <MainLayout title="Stok Bahan">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="tp-hero-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-extrabold text-white">Stok Pupuk &amp; Pestisida</h1>
            <p className="mt-1 text-xs text-[#E7F2E2] sm:text-sm">
              Setiap barang masuk dan penyesuaian tercatat otomatis dalam riwayat mutasi stok.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <IonButton
              fill="solid"
              color="light"
              disabled={items.length === 0}
              onClick={() => openMovementForItem()}
            >
              <AppIcon slot="start" name="swap-vertical-outline" />
              Mutasi Stok
            </IonButton>
            <IonButton color="tertiary" onClick={() => setCreateModalOpen(true)}>
              <AppIcon slot="start" name="add-outline" />
              Tambah Produk
            </IonButton>
          </div>
        </div>

        {lowStockItems.length > 0 && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <AppIcon name="warning-outline" className="mt-0.5 shrink-0 text-xl text-amber-700" />
            <div>
              <p className="font-bold">
                Peringatan Stok Rendah ({lowStockItems.length} produk mencapai/di bawah batas minimum)
              </p>
              <p className="mt-0.5 text-xs">
                {lowStockItems
                  .map((i) => `${i.productName} (${i.currentStock}/${i.minimumStock} ${i.unit})`)
                  .join(' • ')}
              </p>
            </div>
          </div>
        )}

        {/* Filter */}
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'FERTILIZER', 'PESTICIDE', 'PLANT_CARE'] as const).map((cat) => (
            <IonChip
              key={cat}
              color={filterCategory === cat ? 'primary' : 'medium'}
              outline={filterCategory !== cat}
              onClick={() => setFilterCategory(cat)}
            >
              <span>{cat === 'ALL' ? 'Semua Kategori' : INVENTORY_CATEGORY_LABELS[cat]}</span>
            </IonChip>
          ))}
          <IonChip
            color={lowStockOnly ? 'warning' : 'medium'}
            outline={!lowStockOnly}
            onClick={() => setLowStockOnly((v) => !v)}
          >
            <span>Stok Rendah Saja</span>
          </IonChip>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat stok bahan...</span>
          </div>
        ) : loadError ? (
          <IonCard className="border-red-200 bg-red-50">
            <IonCardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <AppIcon name="alert-circle-outline" className="text-4xl text-red-600" />
              <p className="text-sm font-semibold text-red-900">{loadError}</p>
              <IonButton size="small" color="danger" fill="outline" onClick={loadData}>
                <AppIcon slot="start" name="refresh-outline" />
                Coba Lagi
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : items.length === 0 ? (
          <IonCard>
            <IonCardContent className="py-10 text-center">
              <AppIcon name="cube-outline" className="mx-auto text-4xl text-[#245B35]" />
              <p className="mt-3 text-base font-bold text-slate-800">Belum ada produk stok</p>
              <p className="mt-1 text-sm text-slate-600">
                Tambahkan pupuk, pestisida, atau produk perawatan tanaman Anda.
              </p>
            </IonCardContent>
          </IonCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <IonCard key={item.id}>
                <IonCardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {INVENTORY_CATEGORY_LABELS[item.category]}
                      </p>
                      <IonCardTitle className="text-base font-bold text-[#1F2D24]">
                        {item.productName}
                      </IonCardTitle>
                    </div>
                    {item.isLowStock ? (
                      <IonBadge color="warning">Stok Rendah</IonBadge>
                    ) : (
                      <IonBadge color="success">Aman</IonBadge>
                    )}
                  </div>
                </IonCardHeader>
                <IonCardContent className="space-y-3 text-sm">
                  {item.activeIngredient && (
                    <p className="text-xs text-slate-600">
                      Bahan aktif: <strong>{item.activeIngredient}</strong>
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="text-slate-500">Stok Saat Ini</p>
                      <p className="text-base font-bold text-[#1F2D24]">
                        {item.currentStock} {item.unit}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Stok Minimum</p>
                      <p className="text-base font-bold text-slate-700">
                        {item.minimumStock} {item.unit}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <IonButton size="small" onClick={() => navigate(`/inventory/${item.id}`)}>
                      <AppIcon slot="start" name="open-outline" />
                      Detail &amp; Ubah
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="secondary"
                      onClick={() => openMovementForItem(item.id)}
                    >
                      + Mutasi
                    </IonButton>
                  </div>
                </IonCardContent>
              </IonCard>
            ))}
          </div>
        )}

        {/* Riwayat Mutasi Terbaru */}
        <IonCard>
          <IonCardHeader>
            <IonCardTitle className="text-base font-bold text-[#1F2D24]">
              Riwayat Mutasi Stok Terbaru
            </IonCardTitle>
          </IonCardHeader>
          <IonCardContent>
            {movements.length === 0 ? (
              <p className="text-sm text-[#7C887D]">Belum ada mutasi stok tercatat.</p>
            ) : (
              <>
                <div className="space-y-2.5 md:hidden">
                  {movements.slice(0, 20).map((m) => (
                    <div
                      key={m.id}
                      className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[#1F2D24]">
                            {m.item?.productName ?? m.itemId}
                          </p>
                          <p className="text-[11px] text-[#7C887D]">
                            {MOVEMENT_TYPE_LABELS[m.movementType]} •{' '}
                            {new Date(m.createdAt).toLocaleString('id-ID')}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-extrabold ${
                            m.quantityChange >= 0 ? 'text-[#245B35]' : 'text-red-700'
                          }`}
                        >
                          {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}{' '}
                          {m.item?.unit ?? ''}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#7C887D]">
                        <span className="truncate">{m.referenceNote || '-'}</span>
                        <span className="shrink-0 font-bold text-[#1F2D24]">
                          Saldo: {m.balanceAfter} {m.item?.unit ?? ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5EBE2] text-[#7C887D]">
                        <th className="py-2 pr-3">Tanggal</th>
                        <th className="py-2 pr-3">Produk</th>
                        <th className="py-2 pr-3">Jenis</th>
                        <th className="py-2 pr-3">Perubahan</th>
                        <th className="py-2 pr-3">Saldo Akhir</th>
                        <th className="py-2">Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.slice(0, 20).map((m) => (
                        <tr key={m.id} className="border-b border-[#E5EBE2]/60">
                          <td className="py-2.5 pr-3 whitespace-nowrap text-[#7C887D]">
                            {new Date(m.createdAt).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-[#1F2D24]">
                            {m.item?.productName ?? m.itemId}
                          </td>
                          <td className="py-2.5 pr-3">{MOVEMENT_TYPE_LABELS[m.movementType]}</td>
                          <td
                            className={`py-2.5 pr-3 font-bold ${
                              m.quantityChange >= 0 ? 'text-[#245B35]' : 'text-red-700'
                            }`}
                          >
                            {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}{' '}
                            {m.item?.unit ?? ''}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-[#1F2D24]">
                            {m.balanceAfter} {m.item?.unit ?? ''}
                          </td>
                          <td className="py-2.5 text-[#7C887D]">{m.referenceNote || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </IonCardContent>
        </IonCard>
      </div>

      {/* Modal Tambah Produk */}
      <IonModal isOpen={createModalOpen} onDidDismiss={() => setCreateModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>Tambah Produk Stok</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setCreateModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleCreateProduct} className="space-y-4">
            <IonList lines="full" className="rounded-xl border border-slate-200">
              <IonItem>
                <IonInput
                  label="Nama Produk *"
                  labelPlacement="stacked"
                  value={productName}
                  placeholder="Contoh: Pupuk NPK 16-16-16"
                  onIonInput={(e) => setProductName(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonSelect
                  label="Kategori *"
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
                  label="Bahan Aktif (opsional)"
                  labelPlacement="stacked"
                  value={activeIngredient}
                  placeholder="Contoh: Abamektin 18 g/L"
                  onIonInput={(e) => setActiveIngredient(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Stok Awal"
                  labelPlacement="stacked"
                  type="number"
                  step="0.01"
                  value={initialStock}
                  onIonInput={(e) => setInitialStock(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Satuan *"
                  labelPlacement="stacked"
                  value={unit}
                  placeholder="kg / liter / ml / botol"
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
                  rows={2}
                  value={notes}
                  onIonInput={(e) => setNotes(String(e.detail.value ?? ''))}
                />
              </IonItem>
            </IonList>
            <IonButton type="submit" expand="block" color="primary" disabled={saving}>
              {saving ? <IonSpinner name="crescent" className="mr-2" /> : null}
              Simpan Produk
            </IonButton>
          </form>
        </IonContent>
      </IonModal>

      {/* Modal Mutasi Stok */}
      <IonModal isOpen={movementModalOpen} onDidDismiss={() => setMovementModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>Catat Mutasi Stok</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setMovementModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleRecordMovement} className="space-y-4">
            <IonList lines="full" className="rounded-xl border border-slate-200">
              <IonItem>
                <IonSelect
                  label="Produk *"
                  labelPlacement="stacked"
                  value={movementItemId}
                  onIonChange={(e) => setMovementItemId(String(e.detail.value))}
                >
                  {items.map((i) => (
                    <IonSelectOption key={i.id} value={i.id}>
                      {i.productName} ({i.currentStock} {i.unit})
                    </IonSelectOption>
                  ))}
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonSelect
                  label="Jenis Mutasi *"
                  labelPlacement="stacked"
                  value={movementType}
                  onIonChange={(e) => setMovementType(e.detail.value as 'IN' | 'ADJUSTMENT')}
                >
                  <IonSelectOption value="IN">Barang Masuk (IN)</IonSelectOption>
                  <IonSelectOption value="ADJUSTMENT">Penyesuaian Stok (ADJUSTMENT)</IonSelectOption>
                </IonSelect>
              </IonItem>
              <IonItem>
                <IonInput
                  label="Jumlah Perubahan *"
                  labelPlacement="stacked"
                  type="number"
                  step="0.01"
                  value={quantityChange}
                  placeholder={movementType === 'IN' ? 'Contoh: 25' : 'Contoh: -2 atau +5'}
                  onIonInput={(e) => setQuantityChange(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem lines="none">
                <IonTextarea
                  label="Catatan Referensi"
                  labelPlacement="stacked"
                  rows={2}
                  value={referenceNote}
                  placeholder="Contoh: Pembelian nota #102 / stok opname"
                  onIonInput={(e) => setReferenceNote(String(e.detail.value ?? ''))}
                />
              </IonItem>
            </IonList>
            <IonButton type="submit" expand="block" color="primary" disabled={saving}>
              {saving ? <IonSpinner name="crescent" className="mr-2" /> : null}
              Simpan Mutasi Stok
            </IonButton>
          </form>
        </IonContent>
      </IonModal>

      <IonToast
        isOpen={toast.open}
        message={toast.message}
        color={toast.color}
        duration={3500}
        onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </MainLayout>
  );
};
