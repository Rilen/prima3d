/**
 * Pós-processador BFB para a Cubify CubeX (firmware v1.07).
 *
 * Replica a função do CubeItMod sem depender de binários do Windows:
 * converte o plano de fatiamento em comandos do dialeto BFB.
 *
 * Dialeto (fonte: RepRap wiki / arquivos BFB originais da CubeX):
 *   M104 S<°C>  temperatura do bico ativo
 *   M109 S<°C>  temperatura + espera
 *   M108 S<rpm> velocidade do motor do extrusor (RPM, aceita decimal)
 *   M101        liga extrusão (equivale ao E... linear)
 *   M103        desliga extrusão / permite deslocamento sem vazar
 *   G1 X.. Y.. Z.. F..  movimento linear; origem no centro da mesa
 *
 * Formato de arquivo: ASCII, sem BOM, linhas terminadas em CRLF.
 */

import type { SlicePlan } from "@/lib/slicer/stl-slicer";
import {
  EXTRUSION,
  TEMPERATURES,
  clampTempC,
  clampSpeedMmPerMin,
} from "@/lib/bfb/cubex-profiles";

export interface BfbOptions {
  layerHeight: number;
  extrusionWidth: number;
  firstLayerTempC?: number;
  secondLayerTempC?: number;
  otherLayerTempC?: number;
  firstLayerSpeedMmPerMin?: number;
  secondLayerSpeedMmPerMin?: number;
  otherLayerSpeedMmPerMin?: number;
  travelSpeedMmPerMin?: number;
  extruderMmPerRevolution?: number;
  flowCompensation?: number;
  bedHeight?: number;
}

export interface BfbStats {
  lines: number;
  bytes: number;
  layerCount: number;
  estimatedSeconds: number;
  filamentMeters: number;
  maxZ: number;
}

export interface BfbDocument {
  /** Conteúdo final, com CRLF e sem BOM. */
  content: string;
  /** Bytes prontos para download (UTF-8, apenas ASCII). */
  bytes: Uint8Array;
  stats: BfbStats;
}

const FILAMENT_AREA = Math.PI * (EXTRUSION.filamentNominal / 2) ** 2;

/**
 * RPM do extrusor para uma taxa de avanço.
 *
 * volume/min  = largura * altura_camada * F(mm/min)
 * filamento   = volume / área do filamento * compensação de fluxo
 * RPM         = filamento / (mm por unidade de RPM do motor)
 */
export function computeExtruderRpm(
  feedMmPerMin: number,
  layerHeight: number,
  extrusionWidth: number,
  extruderMmPerRevolution: number = EXTRUSION.extruderMmPerRevolution,
  flowCompensation: number = EXTRUSION.flowCompensation,
): number {
  const volumePerMin = extrusionWidth * layerHeight * Math.max(0, feedMmPerMin);
  const filamentPerMin = (volumePerMin / FILAMENT_AREA) * flowCompensation;
  const rpm = filamentPerMin / Math.max(0.1, extruderMmPerRevolution);
  return Math.min(255, Math.max(0.5, Math.round(rpm * 10) / 10));
}

function fmt(v: number, decimals = 3): string {
  if (decimals === 0) return Math.round(v).toString();
  return v.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
}

function linearMove(x: number, y: number, z: number, feed: number): string {
  return `G1 X${fmt(x)} Y${fmt(y)} Z${fmt(z)} F${fmt(feed, 0)}`;
}

export function postProcessToBfb(
  plan: SlicePlan,
  options: BfbOptions,
): BfbDocument {
  if (!plan.layers.length) {
    throw new Error("Nada para converter: o fatiamento não produziu camadas.");
  }

  const layerHeight = options.layerHeight;
  const extrusionWidth = options.extrusionWidth ?? EXTRUSION.extrusionWidth;
  const firstTemp = clampTempC(
    options.firstLayerTempC ?? TEMPERATURES.firstLayerC,
  );
  const secondTemp = clampTempC(
    options.secondLayerTempC ?? options.otherLayerTempC ?? TEMPERATURES.otherLayersC,
  );
  const otherTemp = clampTempC(
    options.otherLayerTempC ?? TEMPERATURES.otherLayersC,
  );
  const travelSpeed = clampSpeedMmPerMin(
    options.travelSpeedMmPerMin ?? 3000,
  );
  const mmPerRev: number =
    options.extruderMmPerRevolution ?? EXTRUSION.extruderMmPerRevolution;
  const flowComp: number =
    options.flowCompensation ?? EXTRUSION.flowCompensation;
  const bedHeight = options.bedHeight ?? 240;

  for (const layer of plan.layers) {
    if (!Number.isFinite(layer.z) || layer.z < 0) {
      throw new Error("Altura de camada inválida no plano de fatiamento.");
    }
    if (layer.z > bedHeight + 1e-6) {
      throw new Error(
        `A peça excede a altura útil da CubeX (${fmt(layer.z, 2)} mm > ${fmt(bedHeight, 0)} mm). Reduza ou reoriente o modelo antes de converter.`,
      );
    }
  }

  const lines: string[] = [];
  const push = (line: string) => lines.push(line);

  // --- Cabeçalho BFB padrão (sem tags de cartucho/DRM) ---
  push("^Firmware:v1.07");
  push("^Checksum: NO");
  push("G21");
  push("G90");

  let extruding = false;
  let currentRpm = 0;
  let lastZ = -1;

  const turnOff = () => {
    if (extruding) {
      push("M103");
      extruding = false;
    }
  };

  push(`M104 S${fmt(firstTemp, 0)}`);
  push(`M109 S${fmt(firstTemp, 0)}`);
  push("M103");

  let lastX = 0;
  let lastY = 0;
  let lastFeed = -1;

  for (let li = 0; li < plan.layers.length; li++) {
    const layer = plan.layers[li];
    const layerZ = layer.z;

    turnOff();
    if (layerZ !== lastZ) {
      push(linearMove(lastX, lastY, layerZ, 600));
      lastZ = layerZ;
    }
    if (li === 1) push(`M104 S${fmt(secondTemp, 0)}`);
    if (li === 2) push(`M104 S${fmt(otherTemp, 0)}`);

    for (const move of layer.moves) {
      if (move.kind === "travel") {
        turnOff();
        if (
          Math.abs(move.x - lastX) < 1e-4 &&
          Math.abs(move.y - lastY) < 1e-4 &&
          move.feed === lastFeed
        ) {
          continue;
        }
        push(linearMove(move.x, move.y, layerZ, move.feed));
        lastX = move.x;
        lastY = move.y;
        lastFeed = move.feed;
        continue;
      }

      // Extrusão
      const rpm = computeExtruderRpm(
        move.feed,
        layerHeight,
        extrusionWidth,
        mmPerRev,
        flowComp,
      );
      if (!extruding) {
        push(`M108 S${fmt(rpm, 1)}`);
        push("M101");
        extruding = true;
        currentRpm = rpm;
      } else if (Math.abs(rpm - currentRpm) >= 0.5) {
        push(`M108 S${fmt(rpm, 1)}`);
        currentRpm = rpm;
      }

      push(linearMove(move.x, move.y, layerZ, move.feed));
      lastX = move.x;
      lastY = move.y;
      lastFeed = move.feed;
    }
  }

  // --- Finalização segura ---
  turnOff();
  push("M104 S0");
  push("M103");
  const topZ = plan.layers[plan.layers.length - 1]?.z ?? 0;
  const safeZ = Math.min(bedHeight, Math.max(topZ + 30, 30));
  push(linearMove(lastX, lastY, safeZ, 300));
  push(linearMove(0, 0, safeZ, travelSpeed));
  push("M103");

  // --- Serialização: CRLF, sem BOM, somente ASCII ---
  const content = lines.map((l) => l.replace(/[^\x20-\x7E]/g, "")).join("\r\n") + "\r\n";
  const bytes = new TextEncoder().encode(content);

  return {
    content,
    bytes,
    stats: {
      lines: lines.length,
      bytes: bytes.byteLength,
      layerCount: plan.layers.length,
      estimatedSeconds: plan.stats.estimatedSeconds,
      filamentMeters: plan.stats.filamentMeters,
      maxZ: lastZ,
    },
  };
}

/** Nome de arquivo seguro para o pendrive FAT32 da CubeX. */
export function sanitizeBfbFileName(originalName: string): string {
  const base = originalName
    .replace(/\.(stl|STL)$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return `${base || "prima3d"}.bfb`;
}
