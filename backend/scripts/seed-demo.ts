/** Data contoh untuk demo. Hanya berjalan di emulator: npx ts-node scripts/seed-demo.ts <USER_ID> */
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_PROJECT_ID = 'demo-tanipilot';

import { Test } from '@nestjs/testing';
import { DatabaseModule } from '../src/database/database.module';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';

async function main() {
  const owner = process.argv[2];
  if (!owner) throw new Error('Isi USER_ID Supabase: npx ts-node scripts/seed-demo.ts <USER_ID>');
  if (!/^(127\.0\.0\.1|localhost):/.test(process.env.FIRESTORE_EMULATOR_HOST!)) {
    throw new Error('Seed hanya boleh ke emulator lokal.');
  }
  const app = await Test.createTestingModule({
    imports: [DatabaseModule],
  }).compile();
  await app.init();
  const farm = app.get(FarmRepository);
  const orchard = await farm.createOrchard(owner, {
    name: 'Kebun Demo',
    location: 'Bekasi',
    latitude: -6.2383,
    longitude: 106.9756,
    totalAreaHa: 1,
    primaryCrop: 'CITRUS',
    conditionNotes: null,
    isSimulation: false,
  });
  const block = await farm.createBlock(owner, {
    orchardId: orchard.id,
    name: 'Blok A',
    areaHa: 0.5,
    cropType: 'CITRUS',
    plantCount: 100,
    plantAgeMonths: 18,
    plantedAt: null,
    latitude: null,
    longitude: null,
    conditionNotes: 'Data sintetis untuk demo',
    isSimulation: false,
  });
  const item = await app.get(InventoryRepository).createItem(owner, {
    productName: 'NPK Demo',
    category: 'FERTILIZER',
    activeIngredient: null,
    currentStock: 50,
    unit: 'kg',
    minimumStock: 5,
    notes: 'Data sintetis',
    isSimulation: false,
  });
  await app.get(WorkRepository).saveDraft(owner, {
    blockId: block.id,
    inventoryItemId: item.id,
    title: 'Pemupukan Blok A',
    workType: 'FERTILIZATION',
    scheduledAt: new Date(Date.now() + 86_400_000),
    plannedQuantity: 10,
    plannedUnit: 'kg',
    recommendationReason: 'Contoh draft untuk demo.',
  });
  console.log('Data demo dibuat: kebun, Blok A, stok NPK 50 kg, dan 1 draft.');
  await app.close();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
