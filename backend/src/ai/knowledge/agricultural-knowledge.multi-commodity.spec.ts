import { AgriculturalKnowledgeService } from './agricultural-knowledge.service';

describe('AgriculturalKnowledgeService multi-commodity retrieval', () => {
  const service = new AgriculturalKnowledgeService();

  it.each([
    [
      'MANGO',
      'Bagaimana perawatan blok mangga berusia dua tahun ketika curah hujan tinggi?',
      'tnau-mango-cultivation-guide',
    ],
    [
      'BANANA',
      'Buat jadwal perawatan pisang fase vegetatif dengan pengelolaan anakan dan drainase.',
      'tnau-banana-cultivation-guide',
    ],
    [
      'GUAVA',
      'Daun jambu menunjukkan bercak. Apa yang perlu diperiksa?',
      'tnau-guava-cultivation-guide',
    ],
  ])('retrieves only %s references for its crop-specific query', async (cropType, query, id) => {
    const result = await service.retrieveKnowledge({
      ownerId: 'owner-test',
      cropType,
      query,
    });

    expect(result.items.some((item) => item.id === id)).toBe(true);
    expect(result.items.every((item) => item.cropTypes?.includes(cropType))).toBe(true);
  });

  it('uses the guava knowledge base for the legacy CRYSTAL_GUAVA crop code', async () => {
    const result = await service.retrieveKnowledge({
      ownerId: 'owner-test',
      cropType: 'CRYSTAL_GUAVA',
      query: 'perawatan jambu kristal dan pemangkasan',
    });

    expect(result.items.some((item) => item.id === 'tnau-guava-cultivation-guide')).toBe(true);
    expect(result.items.some((item) => item.cropTypes?.includes('CITRUS'))).toBe(false);
  });

  it('does not return citrus references for a mango-scoped request', async () => {
    const result = await service.retrieveKnowledge({
      ownerId: 'owner-test',
      cropType: 'MANGO',
      query: 'gejala HLB pada daun jeruk',
    });

    expect(result.items.some((item) => item.cropTypes?.includes('CITRUS'))).toBe(false);
  });
});
