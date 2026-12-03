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
import { EXTRUSION, TEMPERATURES } from "@/lib/bfb/cubex-profiles";

export interface BfbOptions {
  layerHeight: number;
  extrusionWidth: number;
  firstLayerTempC?: number;
  otherLayerTempC?: number;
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

export function postProcessToBfb(
  plan: SlicePlan,
  options: BfbOptions,
): BfbDocument {
  if (!plan.layers.length) {
    throw new Error("Nada para converter: o fatiamento não produziu camadas.");
  }

  const layerHeight = options.layerHeight;
  const extrusionWidth = options.extrusionWidth ?? EXTRUSION.extrusionWidth;
  const firstTemp = options.firstLayerTempC ?? TEMPERATURES.firstLayerC;
  const otherTemp = options.otherLayerTempC ?? TEMPERATURES.otherLayersC;
  const mmPerRev: number =
    options.extruderMmPerRevolution ?? EXTRUSION.extruderMmPerRevolution;
  const flowComp: number =
    options.flowCompensation ?? EXTRUSION.flowCompensation;
  const bedHeight = options.bedHeight ?? 240;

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

    turnOff();
    if (layer.z !== lastZ) {
      push(`G1 Z${fmt(layer.z)} F600`);
      lastZ = layer.z;
    }
    if (li === 1) push(`M104 S${fmt(otherTemp, 0)}`);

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
        const feedPart = move.feed !== lastFeed ? ` F${fmt(move.feed, 0)}` : "";
        push(`G1 X${fmt(move.x)} Y${fmt(move.y)}${feedPart}`);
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

      const feedPart = move.feed !== lastFeed ? ` F${fmt(move.feed, 0)}` : "";
      push(`G1 X${fmt(move.x)} Y${fmt(move.y)}${feedPart}`);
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
  push(`G1 Z${fmt(safeZ)} F300`);
  push("G1 X0 Y0 F4800");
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
