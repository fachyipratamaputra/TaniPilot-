# Kontrak Integrasi Atomik `ApprovalWorkflowRepository.editPlan` (Koordinasi Yosef)

> **Status Integrasi:** `SELESAI & AKTIF` (`usesAtomicEditPlan: true`) — Terintegrasi dan terverifikasi pada Firestore Emulator serta Live Gemini Function Calling per **29 Desember 2026**.
> **Catatan Koordinasi:** Patch backward-compatible telah diterapkan di `backend/src/approvals/approval-workflow.repository.ts` dan perlu ditinjau Yosef sebelum push ke remote. Belum dilakukan cutover ke Cloud Firestore production.

---

## 1. Implementasi Aktual Setelah Patch

Lokasi: `backend/src/approvals/approval-workflow.repository.ts` (method `editPlan` + interface `EditWorkPlanOptions`).

1. `editPlan(ownerId, scheduleId, changes, options?)` menerima parameter opsional ke-4 backward-compatible:
   - `allowedStatuses?: WorkScheduleStatus[]`
   - `actorType?: 'USER' | 'AI_AGENT'`
   - `revisionReason?: string | null`
2. **Satu transaksi Firestore atomik (`this.db.runTransaction`):** pembacaan & validasi kepemilikan (`this.getOwned(..., tx)`), validasi status (`this.requireStatus(schedule, allowedStatuses)`), pembaruan field + reset status ke `'DRAFT'`, serta penulisan audit log `EDIT_WORK_PLAN` (`this.activity.appendAuditLog(..., tx)`) berlangsung dalam satu transaksi.
3. **Defense-in-depth khusus `AI_AGENT`:**
   - Saat `actorType === 'AI_AGENT'`, `allowedStatuses` difilter agar **hanya** mengizinkan `AI_EDITABLE_STATUSES = ['DRAFT', 'PENDING_APPROVAL']`.
   - Status `APPROVED`, `REJECTED`, `COMPLETED`, dan `CANCELLED` ditolak `ConflictException` di dalam transaksi meskipun pemanggil salah mengirim opsi `'APPROVED'`.
4. **Kompatibilitas pemanggil manusia lama:** `ApprovalsController.edit` (`PATCH /approvals/:scheduleId`) tetap memanggil `editPlan(user.id, id, body)` dengan 3 argumen → default `actorType: 'USER'`, `allowedStatuses: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED']`, `revisionReason: null`.
5. **Atribusi aktor & `revisionReason`:** `EDIT_WORK_PLAN` mencatat `actorType: 'AI_AGENT'` untuk revisi AI dan `'USER'` untuk revisi manusia; `details.revisionReason` disimpan (dipangkas aman maks. 500 karakter, atau `null` bila kosong).
6. **Aktivasi adapter Putra (`backend/src/ai/ai.module.ts`):** `options` diteruskan ke `workflow.editPlan(...)` dan `usesAtomicEditPlan: true` telah aktif, sehingga audit log sekunder `REVISE_DRAFT_WORK_PLAN` tidak lagi ditulis (tidak ada duplikasi audit).

### Perbandingan Kontrak vs Implementasi Aktual

| Aspek | Target Kontrak | Implementasi Aktual | Status |
| --- | --- | --- | --- |
| Signature `editPlan` | 4 parameter (+ `options?`) | 4 parameter (+ `options?: EditWorkPlanOptions`) | `PASS` |
| `allowedStatuses` | AI hanya `['DRAFT', 'PENDING_APPROVAL']`; default manusia tetap | Diterapkan + defense-in-depth filter khusus `AI_AGENT` | `PASS` |
| `actorType` pada `EDIT_WORK_PLAN` | `options?.actorType ?? 'USER'` | `actorType` diteruskan atomik ke `appendAuditLog(..., tx)` | `PASS` |
| `revisionReason` pada `details` | Trim maks. 500 karakter / `null` | `options?.revisionReason?.trim().slice(0, 500) \|\| null` | `PASS` |
| Validasi owner dalam transaksi | `this.getOwned(..., tx)` | Tetap `this.getOwned(..., tx)` | `PASS` |
| Update + audit dalam 1 transaksi | 1 `this.db.runTransaction` | `tx.update` + `appendAuditLog(..., tx)` dalam 1 transaksi | `PASS` |
| Adapter Putra (`usesAtomicEditPlan`) | Aktif hanya setelah repo atomik lolos uji | `usesAtomicEditPlan: true` di `backend/src/ai/ai.module.ts` | `PASS` |

---

## 2. Kontrak Tipe (`EditWorkPlanOptions`)

Selaras dengan `EditWorkPlanAtomicOptions` di `backend/src/ai/tools/draft-revision-guard.ts`:

```ts
export interface EditWorkPlanOptions {
  /** Daftar status yang diizinkan untuk diedit. Default manusia: DRAFT/PENDING_APPROVAL/APPROVED. */
  allowedStatuses?: WorkScheduleStatus[];
  /** Identitas pelaku perubahan pada audit log transaksi. Default: 'USER'. */
  actorType?: 'USER' | 'AI_AGENT';
  /** Alasan revisi opsional untuk audit trail (maks. 500 karakter). */
  revisionReason?: string | null;
}
```

### Enam Kriteria Penerimaan Wajib
1. **`allowedStatuses`:** AI mengirim `['DRAFT', 'PENDING_APPROVAL']`; repository memfilter ulang sehingga `AI_AGENT` tidak pernah dapat mengedit `APPROVED` / `REJECTED` / `COMPLETED` / `CANCELLED`.
2. **`actorType`:** Tercatat `'AI_AGENT'` untuk AI dan `'USER'` untuk pemanggil manusia lama.
3. **`revisionReason`:** Disimpan di `details.revisionReason` (maks. 500 karakter, `null` jika kosong).
4. **Ownership validation:** `this.getOwned(..., tx)` mencegah akses lintas `ownerId` (`ForbiddenException`).
5. **Atomic status check & update:** Pembacaan, validasi status, update + reset `'DRAFT'`, dan audit log berjalan atomik dalam satu transaksi Firestore.
6. **Zero duplicate & zero fake audit log:** Transaksi gagal tidak menulis audit log; saat `usesAtomicEditPlan: true`, tepat 1 `EDIT_WORK_PLAN` (`AI_AGENT`) yang tertulis tanpa duplikasi `REVISE_DRAFT_WORK_PLAN`.

---

## 3. Status Verifikasi & Bukti Pengujian (29 Desember 2026)

| Kriteria | Status | Bukti Pengujian |
| --- | --- | --- |
| `AI_AGENT` tercatat sebagai actor pada `EDIT_WORK_PLAN` | `PASS` | Unit (`atomic-edit-plan-regression.spec.ts`), Emulator E2E (`tahap6-demo-integration.e2e-spec.ts`), Live Gemini FC (`EDIT_WORK_PLAN: AI_AGENT`) |
| Owner lain tidak bisa mengubah draft (`ForbiddenException`) | `PASS` | Unit test pre-check & transaksi + repo harness |
| Status `APPROVED` tidak bisa diedit oleh AI | `PASS` | Unit test (termasuk TOCTOU & opsi salah `['APPROVED']`) + Emulator E2E skenario `F` |
| Status `DRAFT` dan `PENDING_APPROVAL` kembali ke `DRAFT` | `PASS` | Emulator E2E skenario `F` (memverifikasi `previousStatus` `'DRAFT'` dan `'PENDING_APPROVAL'`) |
| Race condition AI vs AI lintas instance | `PASS` | Emulator E2E skenario `F` (`Promise.all` pada `PENDING_APPROVAL` → `previousStatus` terurut `['DRAFT', 'PENDING_APPROVAL']`, 2 `EDIT_WORK_PLAN` `AI_AGENT`) |
| Race condition AI vs Human (`editPlan` vs `decide('APPROVED')`) | `PASS` | Emulator E2E skenario `F` (`Promise.allSettled` → tepat 1 menang, tidak pernah `DRAFT` menimpa `APPROVED`) |
| Audit event tidak terduplikasi | `PASS` | Emulator E2E & Live Gemini FC (hanya `EDIT_WORK_PLAN` `AI_AGENT`, tanpa `REVISE_DRAFT_WORK_PLAN`) |
| `revisionReason` tersimpan di `details` (maks. 500 karakter) | `PASS` | Unit test truncation 500 char & Emulator E2E skenario `F` |
| Kompatibilitas pemanggil manusia lama (3 argumen) | `PASS` | Unit test & `approval-flow.e2e-spec.ts` |
| Stok inventaris tidak berubah | `PASS` | Emulator E2E & Live Gemini FC (`80 -> 80`) |
| AI tidak dapat melakukan self-approval | `PASS` | Live Gemini FC & E2E (`approve_work_plan` → `BLOCKED`) |

### Hasil Validasi Terbaru (29 Desember 2026)
- Backend Typecheck (`npm run typecheck`): `PASS` (`EXIT 0`)
- Backend Build (`npm run build`): `PASS` (`EXIT 0`)
- Backend Unit Tests (`npm test`): `PASS` (**21/21 suites, 206/206 tests**)
- Backend ESLint (`npm run lint`): `PASS` (`EXIT 0`, **0 error, 0 warning**)
- Firestore Emulator E2E (`npm run test:emulator`, `demo-tanipilot`): `PASS` (**10/10 suites, 55/55 tests**, termasuk validasi runtime fail-closed `actorType`/`decision`/`changes` dan snapshot transaksional `saveApproval`)
- Live Gemini Function Calling + Open-Meteo (`scripts/verify-live-gemini-fc.ts`, `demo-tanipilot`, `gemini-3.5-flash-lite`): `PASS` (`EXIT 0`, `get_care_rules`: `"2 aturan perawatan dibaca (CITRUS • IRRIGATION) [data contoh]."`, `draftCountInEmulator: 1`, `stockUnchanged: true` `80 -> 80`, `selfApproveBlocked: true`, `auditActions`: `EDIT_WORK_PLAN` `AI_AGENT`, `SUBMIT_FOR_APPROVAL` `AI_AGENT`, `CREATE_DRAFT_WORK_PLAN` `AI_AGENT`)
- Frontend Typecheck (`npm run typecheck`): `PASS` (`EXIT 0`)
- Frontend Build (`npm run build`): `PASS` (`EXIT 0`)
- Frontend Vitest (`npm test`): `PASS` (**7/7 files, 41/41 tests, `EXIT 0`, tanpa unhandled errors**)
- Frontend ESLint (`npm run lint`): `PASS` (`EXIT 0`, **0 error, 0 warning**)

---

## 4. Batasan yang Masih Terbuka (Bukan Klaim Production-Ready)
- **Pengujian Firestore Emulator:** seluruh pengujian E2E & live FC memakai **Firestore Emulator (`demo-tanipilot`)** dan data demo sintetis. **Cutover ke Cloud Firestore production belum dilakukan.**
- **Review Yosef:** perubahan pada `backend/src/approvals/approval-workflow.repository.ts` perlu ditinjau Yosef sebelum push ke remote.
- **Server LoRA (`TANIPILOT_MODEL_URL`):** belum aktif / belum live-verified secara lokal.
- **Authenticated browser E2E:** masih menunggu akun QA.
- **Validasi runtime `actorType` — SELESAI:** `normalizeActorType` pada `ApprovalWorkflowRepository` menolak nilai selain `'USER' | 'AI_AGENT'` secara fail-closed (`BadRequestException` sebagai rejected `Promise` melalui method `async`).
