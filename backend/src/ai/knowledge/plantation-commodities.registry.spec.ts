import {
  detectPlantationCommodity,
  getCommodityDefinition,
} from './plantation-commodities.registry';

describe('plantation commodity registry', () => {
  it.each([
    ['mangga', 'MANGO'],
    ['pisang', 'BANANA'],
    ['jambu biji', 'GUAVA'],
  ])('detects %s as %s', (text, expected) => {
    expect(detectPlantationCommodity(text)?.code).toBe(expected);
  });

  it('normalizes the stored crystal guava code to the canonical GUAVA definition', () => {
    expect(getCommodityDefinition('CRYSTAL_GUAVA')?.code).toBe('GUAVA');
    expect(detectPlantationCommodity(undefined, 'CRYSTAL_GUAVA')?.code).toBe('GUAVA');
  });

  it('does not classify jambu air as Psidium guajava', () => {
    expect(detectPlantationCommodity('jambu air')).toBeNull();
  });
});
