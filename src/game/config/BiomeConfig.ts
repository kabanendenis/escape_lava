import { BiomeDefinition, BiomeId } from '../types';

export const BIOMES: BiomeDefinition[] = [
  {
    id: 'magma',
    nameRu: 'Магмовые пещеры',
    startFloor: 1,
    skyTop: '#18090f',
    skyBottom: '#2f1118',
    farColor: 0x240c14,
    midColor: 0x3a161c,
    accentColor: 0xff5722,
    platformTopColor: '#ff7043',
    platformBodyColor: '#341a22',
    platformEdgeColor: '#ff3d00',
    particleColor: 0xff7a29,
  },
  {
    id: 'fortress',
    nameRu: 'Обсидиановая крепость',
    startFloor: 21,
    skyTop: '#100d24',
    skyBottom: '#22183d',
    farColor: 0x191233,
    midColor: 0x2a1f4d,
    accentColor: 0xa855f7,
    platformTopColor: '#c084fc',
    platformBodyColor: '#251e42',
    platformEdgeColor: '#7c3aed',
    particleColor: 0xc084fc,
  },
  {
    id: 'crystal',
    nameRu: 'Кристальный шпиль',
    startFloor: 51,
    skyTop: '#071622',
    skyBottom: '#0f2c3f',
    farColor: 0x0c2130,
    midColor: 0x16394f,
    accentColor: 0x22d3ee,
    platformTopColor: '#38e8ff',
    platformBodyColor: '#143144',
    platformEdgeColor: '#06b6d4',
    particleColor: 0x67e8f9,
  },
  {
    id: 'sky',
    nameRu: 'Звёздный разлом',
    startFloor: 101,
    skyTop: '#08071a',
    skyBottom: '#1a1340',
    farColor: 0x131130,
    midColor: 0x241d52,
    accentColor: 0xfbbf24,
    platformTopColor: '#fde047',
    platformBodyColor: '#241c4a',
    platformEdgeColor: '#f59e0b',
    particleColor: 0xfef08a,
  },
];

export function getBiomeForFloor(floor: number): BiomeDefinition {
  let result = BIOMES[0];
  for (const biome of BIOMES) {
    if (floor >= biome.startFloor) {
      result = biome;
    }
  }
  return result;
}

export function getBiomeById(id: BiomeId): BiomeDefinition {
  return BIOMES.find((biome) => biome.id === id) ?? BIOMES[0];
}
