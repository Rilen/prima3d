/**
 * Perfis de fatiamento pré-configurados para a Cubify CubeX (Faculdade CNEC).
 *
 * Parâmetros de fábrica usados quando o `.ini` original não está disponível:
 *  - Volume de impressão: 230 (X) x 270 (Y) x 240 (Z) mm, origem no centro da mesa.
 *  - Bico: 0.5 mm  ->  largura de extrusão efetiva de 0.48 mm.
 *  - Filamento: PLA 1.75 mm, extrusor calibrado em 1.70 mm (compensação de fluxo).
 *  - Mesa: sem aquecimento ativo; adesivo líquido.
 */

export type ProfileId = "fast" | "standard" | "fine";

export type MaterialId = "pla" | "petg";

export interface CubeXProfile {
  id: ProfileId;
  label: string;
  description: string;
  /** Altura de camada em mm. */
  layerHeight: number;
  /** Densidade de preenchimento (0..1). */
  infillDensity: number;
  /** Suporte habilitado por padrão? */
  supports: boolean;
  /** Permite o usuário alternar suporte? */
  supportsOptional: boolean;
  /** Velocidade normal de impressão (demais camadas), mm/min. */
  printSpeedMmPerMin: number;
  /** Velocidade de deslocamento sem extrusão (mm/min). */
  travelSpeedMmPerMin: number;
}

export interface MaterialProfile {
  id: MaterialId;
  label: string;
  /** Temperatura do bico na 1.ª camada (°C). */
  firstLayerTempC: number;
  /** Temperatura do bico na 2.ª camada (°C). Padrão igual à das demais camadas. */
  secondLayerTempC: number;
  /** Temperatura do bico nas demais camadas (°C). */
  otherLayerTempC: number;
}

export interface SliceSettings {
  profileId: ProfileId;
  layerHeight: number;
  infillDensity: number;
  supports: boolean;
  /** Cópias na mesma impressão (1..12). */
  copies: number;
  /** Velocidade de deslocamento sem extrusão (mm/min). */
  travelSpeedMmPerMin: number;
  /** Material do filamento (afeta temperaturas do bico). */
  materialId: MaterialId;
  /** Temperatura do bico na 1.ª camada (°C). */
  firstLayerTempC: number;
  /** Temperatura do bico na 2.ª camada (°C). */
  secondLayerTempC: number;
  /** Temperatura do bico nas demais camadas (°C). */
  otherLayerTempC: number;
  /** Velocidade de impressão na 1.ª camada (mm/min). */
  firstLayerSpeedMmPerMin: number;
  /** Velocidade de impressão na 2.ª camada (mm/min). */
  secondLayerSpeedMmPerMin: number;
  /** Velocidade de impressão nas demais camadas (mm/min). */
  otherLayerSpeedMmPerMin: number;
  /** Gera brim (borda de ancoragem) na 1.ª camada. */
  brimEnabled: boolean;
  /** Largura do brim em mm (0..20). */
  brimWidthMm: number;
}

export const PRINT_PROFILES: readonly CubeXProfile[] = [
  {
    id: "fast",
    label: "PLA Rápido / Rascunho",
    description: "Camada 0,25 mm · 15% de preenchimento · sem suporte",
    layerHeight: 0.25,
    infillDensity: 0.15,
    supports: false,
    supportsOptional: false,
    printSpeedMmPerMin: 2400,
    travelSpeedMmPerMin: 3000,
  },
  {
    id: "standard",
    label: "PLA Padrão (Recomendado CNEC)",
    description: "Camada 0,20 mm · 20% de preenchimento · suporte opcional",
    layerHeight: 0.2,
    infillDensity: 0.2,
    supports: false,
    supportsOptional: true,
    printSpeedMmPerMin: 1800,
    travelSpeedMmPerMin: 3000,
  },
  {
    id: "fine",
    label: "PLA Alta Definição",
    description: "Camada 0,15 mm · 25% de preenchimento · suporte opcional",
    layerHeight: 0.15,
    infillDensity: 0.25,
    supports: false,
    supportsOptional: true,
    printSpeedMmPerMin: 1200,
    travelSpeedMmPerMin: 3000,
  },
] as const;

export function getProfile(id: ProfileId): CubeXProfile {
  const profile = PRINT_PROFILES.find((p) => p.id === id);
  if (!profile) throw new Error(`Perfil desconhecido: ${id}`);
  return profile;
}

/** Materiais de filamento suportados pela CubeX (temperaturas do bico). */
export const CUBEX_MATERIALS: readonly MaterialProfile[] = [
  {
    id: "pla",
    label: "PLA 1,75 mm",
    firstLayerTempC: 205,
    secondLayerTempC: 195,
    otherLayerTempC: 195,
  },
  {
    id: "petg",
    label: "PETG 1,75 mm",
    firstLayerTempC: 247,
    secondLayerTempC: 242,
    otherLayerTempC: 242,
  },
] as const;

/** Lista ordenada de materiais para o seletor de UI. */
export const MATERIAL_LIST: readonly MaterialProfile[] = CUBEX_MATERIALS;

export function getMaterial(id: MaterialId): MaterialProfile {
  const material = CUBEX_MATERIALS.find((m) => m.id === id);
  if (!material) throw new Error(`Material desconhecido: ${id}`);
  return material;
}

/** Limites seguros de temperatura do bico (°C). Acima de alertC exibe aviso na UI. */
export const TEMP_LIMITS = {
  minC: 170,
  maxC: 255,
  alertC: 247,
} as const;

/** Limites seguros de velocidade de impressão e deslocamento (mm/min). */
export const SPEED_LIMITS = {
  minMmPerMin: 300,
  maxMmPerMin: 4800,
} as const;

/** Velocidade conservadora da 1.ª camada para aderência na base (mm/min). */
export const FIRST_LAYER_SPEED_MM_PER_MIN = 600;

/** Limites seguros de largura do brim (mm). */
export const BRIM_LIMITS = {
  minMm: 0,
  maxMm: 20,
} as const;

export function clampBrimWidthMm(value: number): number {
  return Math.min(BRIM_LIMITS.maxMm, Math.max(BRIM_LIMITS.minMm, Math.round(value)));
}

export function clampTempC(value: number): number {
  return Math.min(TEMP_LIMITS.maxC, Math.max(TEMP_LIMITS.minC, Math.round(value)));
}

export function clampSpeedMmPerMin(value: number): number {
  return Math.min(
    SPEED_LIMITS.maxMmPerMin,
    Math.max(SPEED_LIMITS.minMmPerMin, Math.round(value)),
  );
}

export function settingsFromProfile(id: ProfileId, materialId: MaterialId = "pla"): SliceSettings {
  const profile = getProfile(id);
  const material = getMaterial(materialId);
  const normalSpeed = profile.printSpeedMmPerMin;
  return {
    profileId: profile.id,
    layerHeight: profile.layerHeight,
    infillDensity: profile.infillDensity,
    supports: profile.supports,
    copies: 1,
    travelSpeedMmPerMin: profile.travelSpeedMmPerMin,
    materialId: material.id,
    firstLayerTempC: material.firstLayerTempC,
    secondLayerTempC: material.secondLayerTempC ?? material.otherLayerTempC,
    otherLayerTempC: material.otherLayerTempC,
    firstLayerSpeedMmPerMin: FIRST_LAYER_SPEED_MM_PER_MIN,
    secondLayerSpeedMmPerMin: Math.round(normalSpeed / 2),
    otherLayerSpeedMmPerMin: normalSpeed,
    brimEnabled: false,
    brimWidthMm: 6,
  };
}

/** Mesa da CubeX em mm (origem no centro). */
export const CUBEX_BED = {
  width: 230,
  depth: 270,
  height: 240,
  /** Limites em coordenadas de máquina (X/Y centrados). */
  minX: -115,
  maxX: 115,
  minY: -135,
  maxY: 135,
} as const;

/** Bico e filamento. */
export const EXTRUSION = {
  nozzleDiameter: 0.5,
  extrusionWidth: 0.48,
  filamentNominal: 1.75,
  filamentCalibrated: 1.7,
  /** Fluxo compensado: extrusor calibrado em 1.70 mm precisa empurrar ~6% a mais. */
  flowCompensation: (1.75 / 1.7) ** 2,
  /**
   * Constante de calibração do extrusor para o M108 (RPM): milímetros de filamento
   * avançados por unidade de velocidade do motor. Derivada de arquivos BFB de
   * referência gerados pelo CubeItMod para PLA (M108 S ~ 25-50). Ajuste com um
   * cubo de calibração se o fluxo sair subextrudado/superextrudado.
   */
  extruderMmPerRevolution: 2.5,
} as const;

/** Temperaturas do PLA na CubeX (primeira camada / demais). */
export const TEMPERATURES = {
  firstLayerC: 205,
  otherLayersC: 195,
} as const;

/** Velocidades em mm/min. */
export const SPEEDS = {
  firstLayerPerimeter: 1200,
  perimeter: 1800,
  infill: 2400,
  travel: 3000,
  /** Primeira camada mais lenta para aderência. */
  firstLayerInfill: 1500,
} as const;

export const WALLS = {
  /** Número de perímetros (paredes) por camada. */
  count: 2,
  /** Espessura sólida no topo e na base (mm). */
  topBottomMm: 0.8,
} as const;
