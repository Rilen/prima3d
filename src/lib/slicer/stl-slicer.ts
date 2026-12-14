/**
 * Fatiador planar 100% client-side (sem WASM, sem binários nativos).
 *
 * Pipeline:
 *   STL (binário ou ASCII) -> malha triangular
 *     -> interseção com planos Z (contornos fechados)
 *     -> normalização de orientação e aninhamento (ilhas / furos)
 *     -> perímetros por offset (miter)
 *     -> preenchimento por varredura (scanline) alternando 45°/135°
 *     -> sequência de movimentos de máquina (origem no centro da mesa)
 *
 * Nenhuma dependência externa: compatível com Vercel (roda no navegador).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Bounds3 {
  min: Vec3;
  max: Vec3;
}

export interface ParsedStl {
  /** 9 floats por triângulo (3 vértices x 3 coordenadas). */
  positions: Float32Array;
  triangleCount: number;
  bounds: Bounds3;
  format: "binary" | "ascii";
  /** Triângulos descartados por serem degenerados. */
  skippedTriangles: number;
}

export type SliceMove =
  | { kind: "travel"; x: number; y: number; feed: number }
  | { kind: "extrude"; x: number; y: number; feed: number };

export interface SliceLayer {
  index: number;
  /** Altura do bico ao imprimir esta camada (mm). */
  z: number;
  moves: SliceMove[];
}

export interface SliceOptions {
  layerHeight: number;
  /** 0..1 */
  infillDensity: number;
  wallCount: number;
  extrusionWidth: number;
  /** Ângulo base do preenchimento em graus; alterna +90° a cada camada. */
  infillAngleDeg: number;
  /** Espessura sólida no topo/base (mm). Padrão: 0.8 mm. */
  solidTopBottomMm?: number;
  /** Gera suporte sob saliências quando true. */
  supports?: boolean;
  /** Quantidade de cópias na mesa (inteiro 1..12). Padrão: 1. */
  copies?: number;
  /** Folga entre as caixas delimitadoras das cópias (mm). Padrão: 6 mm. */
  copySpacingMm?: number;
  /** Velocidade de deslocamento sem extrusão (mm/min). */
  travelSpeedMmPerMin?: number;
  /** Velocidade de impressão na 1.ª camada (mm/min). */
  firstLayerSpeedMmPerMin?: number;
  /** Velocidade de impressão na 2.ª camada (mm/min). */
  secondLayerSpeedMmPerMin?: number;
  /** Velocidade de impressão nas demais camadas (mm/min). */
  otherLayerSpeedMmPerMin?: number;
  /** Gera brim (borda de ancoragem) contornando a base na 1.ª camada. */
  brimEnabled?: boolean;
  /** Largura do brim em mm (0..20). */
  brimWidthMm?: number;
  bedWidth: number;
  bedDepth: number;
  bedHeight: number;
}

export interface SliceModelInfo {
  width: number;
  depth: number;
  height: number;
  fitsBed: boolean;
  /** Quanto o modelo excede a mesa em X/Y (mm), 0 se couber. */
  overflowX: number;
  overflowY: number;
  overflowZ: number;
}

/** Limite de cópias por impressão (volume útil da CubeX). */
export const MAX_COPIES = 12;

/** Folga padrão entre peças vizinhas na grade (mm). */
export const DEFAULT_COPY_SPACING_MM = 6;

export interface CopyArrangement {
  copies: number;
  cols: number;
  rows: number;
  spacingMm: number;
  /** Largura/profundidade totais do arranjo, incluindo as folgas (mm). */
  totalWidth: number;
  totalDepth: number;
  /** Centro de cada cópia em coordenadas de máquina (mesa centrada). */
  offsets: Vec2[];
}

export function clampCopies(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 1;
  return Math.min(MAX_COPIES, Math.max(1, Math.floor(value)));
}

interface CopyGrid {
  cols: number;
  rows: number;
  totalWidth: number;
  totalDepth: number;
}

/**
 * Escolhe uma grade equilibrada (cols x rows) para `copies` peças.
 * Prioriza caber na mesa; entre as opções, prefere menos espaços vazios e a
 * proporção mais próxima da mesa da CubeX.
 */
function chooseCopyGrid(
  copies: number,
  width: number,
  depth: number,
  spacing: number,
  bedWidth: number,
  bedDepth: number,
): CopyGrid {
  const bedRatio = bedWidth / Math.max(bedDepth, 1e-9);
  let best: CopyGrid | null = null;
  let bestScore: number[] = [];

  for (let cols = 1; cols <= copies; cols++) {
    const rows = Math.ceil(copies / cols);
    const totalWidth = cols * width + (cols - 1) * spacing;
    const totalDepth = rows * depth + (rows - 1) * spacing;
    const overflow =
      Math.max(0, totalWidth - bedWidth) +
      Math.max(0, totalDepth - bedDepth);
    const unused = cols * rows - copies;
    const aspect = Math.abs(totalWidth / Math.max(totalDepth, 1e-9) - bedRatio);
    const score = [overflow > 0 ? 1 : 0, overflow, unused, aspect];

    let better = !best;
    for (let i = 0; !better && i < score.length; i++) {
      if (score[i] < bestScore[i] - 1e-9) better = true;
      else if (score[i] > bestScore[i] + 1e-9) break;
    }
    if (better) {
      best = { cols, rows, totalWidth, totalDepth };
      bestScore = score;
    }
  }

  return best!;
}

/**
 * Distribui as cópias em grade, centralizada na origem da mesa.
 * Peças são posicionadas linha por linha até completar `copies`.
 */
export function layoutCopies(params: {
  copies: number;
  width: number;
  depth: number;
  spacingMm?: number;
  bedWidth: number;
  bedDepth: number;
}): CopyArrangement {
  const copies = clampCopies(params.copies);
  const spacing = Math.max(0, params.spacingMm ?? DEFAULT_COPY_SPACING_MM);
  const width = Math.max(0, params.width);
  const depth = Math.max(0, params.depth);
  const grid = chooseCopyGrid(
    copies,
    width,
    depth,
    spacing,
    params.bedWidth,
    params.bedDepth,
  );

  const offsets: Vec2[] = [];
  for (let i = 0; i < copies; i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    offsets.push({
      x: -grid.totalWidth / 2 + width / 2 + col * (width + spacing),
      y: -grid.totalDepth / 2 + depth / 2 + row * (depth + spacing),
    });
  }

  return {
    copies,
    cols: grid.cols,
    rows: grid.rows,
    spacingMm: spacing,
    totalWidth: grid.totalWidth,
    totalDepth: grid.totalDepth,
    offsets,
  };
}

export interface SliceStats {
  layerCount: number;
  moveCount: number;
  contourCount: number;
  supportSegments: number;
  extrusionMm: number;
  filamentMeters: number;
  estimatedSeconds: number;
}

export interface SlicePlan {
  layers: SliceLayer[];
  model: SliceModelInfo;
  stats: SliceStats;
}

export class StlParseError extends Error {}

const EPS = 1e-6;
const QUANT = 1000; // 0.001 mm
const FILAMENT_AREA = Math.PI * (1.75 / 2) ** 2; // mm²

/* ------------------------------------------------------------------ */
/* Parse STL                                                           */
/* ------------------------------------------------------------------ */

function looksLikeAscii(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder("ascii").decode(buffer.slice(0, 5));
  if (head !== "solid") return false;
  const probe = new TextDecoder("ascii").decode(
    buffer.slice(0, Math.min(buffer.byteLength, 2048)),
  );
  return /facet\s+normal/i.test(probe) || /vertex\s+/i.test(probe);
}

function parseBinaryStl(buffer: ArrayBuffer): ParsedStl {
  const view = new DataView(buffer);
  const triangleCount = view.getUint32(80, true);
  if (triangleCount === 0) throw new StlParseError("STL binário sem triângulos.");
  if (84 + triangleCount * 50 > buffer.byteLength) {
    throw new StlParseError(
      "Arquivo STL binário truncado ou inválido (tamanho não confere).",
    );
  }
  const positions = new Float32Array(triangleCount * 9);
  let skipped = 0;
  const bounds = emptyBounds();
  let out = 0;

  for (let i = 0; i < triangleCount; i++) {
    const base = 84 + i * 50 + 12; // pula o vetor normal
    const ax = view.getFloat32(base, true);
    const ay = view.getFloat32(base + 4, true);
    const az = view.getFloat32(base + 8, true);
    const bx = view.getFloat32(base + 12, true);
    const by = view.getFloat32(base + 16, true);
    const bz = view.getFloat32(base + 20, true);
    const cx = view.getFloat32(base + 24, true);
    const cy = view.getFloat32(base + 28, true);
    const cz = view.getFloat32(base + 32, true);

    if (!isFinite(ax + ay + az + bx + by + bz + cx + cy + cz)) {
      skipped++;
      continue;
    }

    positions[out++] = ax;
    positions[out++] = ay;
    positions[out++] = az;
    positions[out++] = bx;
    positions[out++] = by;
    positions[out++] = bz;
    positions[out++] = cx;
    positions[out++] = cy;
    positions[out++] = cz;

    growBounds(bounds, ax, ay, az);
    growBounds(bounds, bx, by, bz);
    growBounds(bounds, cx, cy, cz);
  }

  if (out === 0) throw new StlParseError("Nenhum triângulo válido no STL.");

  return {
    positions: positions.slice(0, out),
    triangleCount: out / 9,
    bounds,
    format: "binary",
    skippedTriangles: skipped,
  };
}

function parseAsciiStl(buffer: ArrayBuffer): ParsedStl {
  const text = new TextDecoder("utf-8").decode(buffer);
  const re =
    /vertex\s+(-?[\d.]+(?:e[-+]?\d+)?)\s+(-?[\d.]+(?:e[-+]?\d+)?)\s+(-?[\d.]+(?:e[-+]?\d+)?)/gi;
  const values: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    values.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
  }
  if (values.length < 9) {
    throw new StlParseError("STL ASCII sem vértices suficientes.");
  }
  const usable = values.length - (values.length % 9);
  const positions = new Float32Array(usable);
  const bounds = emptyBounds();
  let out = 0;
  let skipped = 0;

  for (let i = 0; i < usable; i += 9) {
    let ok = true;
    for (let k = 0; k < 9; k++) {
      if (!isFinite(values[i + k])) ok = false;
    }
    if (!ok) {
      skipped++;
      continue;
    }
    for (let k = 0; k < 9; k += 3) {
      const x = values[i + k];
      const y = values[i + k + 1];
      const z = values[i + k + 2];
      growBounds(bounds, x, y, z);
    }
    for (let k = 0; k < 9; k++) positions[out++] = values[i + k];
  }

  if (out === 0) throw new StlParseError("Nenhum triângulo válido no STL.");

  return {
    positions: positions.slice(0, out),
    triangleCount: out / 9,
    bounds,
    format: "ascii",
    skippedTriangles: skipped,
  };
}

/** Extensão aceita pela interface (validação pura, testável em Node). */
export function isStlFileName(name: string): boolean {
  return /\.stl$/i.test(name.trim());
}

export function parseStl(buffer: ArrayBuffer): ParsedStl {
  if (buffer.byteLength < 15) {
    throw new StlParseError("Arquivo vazio ou pequeno demais para ser um STL.");
  }
  const expectedLength =
    buffer.byteLength >= 84
      ? 84 + new DataView(buffer).getUint32(80, true) * 50
      : -1;

  if (expectedLength === buffer.byteLength) return parseBinaryStl(buffer);
  if (looksLikeAscii(buffer)) return parseAsciiStl(buffer);
  if (buffer.byteLength >= 84) return parseBinaryStl(buffer);

  throw new StlParseError(
    "Formato não reconhecido. Envie um STL binário ou ASCII válido.",
  );
}

function emptyBounds(): Bounds3 {
  return {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  };
}

function growBounds(b: Bounds3, x: number, y: number, z: number) {
  if (x < b.min.x) b.min.x = x;
  if (y < b.min.y) b.min.y = y;
  if (z < b.min.z) b.min.z = z;
  if (x > b.max.x) b.max.x = x;
  if (y > b.max.y) b.max.y = y;
  if (z > b.max.z) b.max.z = z;
}

/* ------------------------------------------------------------------ */
/* Corte por plano                                                     */
/* ------------------------------------------------------------------ */

interface RawSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

function slicePlane(
  positions: Float32Array,
  triangleIndices: number[],
  z: number,
): RawSegment[] {
  const segments: RawSegment[] = [];
  const zPlane = z;

  for (const t of triangleIndices) {
    const o = t * 9;
    const ax = positions[o];
    const ay = positions[o + 1];
    const az = positions[o + 2];
    const bx = positions[o + 3];
    const by = positions[o + 4];
    const bz = positions[o + 5];
    const cx = positions[o + 6];
    const cy = positions[o + 7];
    const cz = positions[o + 8];

    const da = az - zPlane;
    const db = bz - zPlane;
    const dc = cz - zPlane;

    // Normal horizontal: orienta o segmento com o material à esquerda.
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(nx) < 1e-12 && Math.abs(ny) < 1e-12) continue;

    const pts: Vec2[] = [];

    // Aresta A-B
    if ((da > 0) !== (db > 0) && Math.abs(da - db) > 1e-12) {
      const u = da / (da - db);
      pts.push({ x: ax + u * (bx - ax), y: ay + u * (by - ay) });
    }
    // Aresta B-C
    if ((db > 0) !== (dc > 0) && Math.abs(db - dc) > 1e-12) {
      const u = db / (db - dc);
      pts.push({ x: bx + u * (cx - bx), y: by + u * (cy - by) });
    }
    // Aresta C-A
    if ((dc > 0) !== (da > 0) && Math.abs(dc - da) > 1e-12) {
      const u = dc / (dc - da);
      pts.push({ x: cx + u * (ax - cx), y: cy + u * (ay - cy) });
    }

    if (pts.length < 2) continue;
    let p = pts[0];
    let q = pts[1];

    // Direção desejada: normal horizontal rotacionada +90°: (-ny, nx).
    const dot = (q.x - p.x) * -ny + (q.y - p.y) * nx;
    if (dot < 0) [p, q] = [q, p];

    const dx = q.x - p.x;
    const dy = q.y - p.y;
    if (dx * dx + dy * dy < 1e-12) continue;

    segments.push({ ax: p.x, ay: p.y, bx: q.x, by: q.y });
  }

  return segments;
}

/* ------------------------------------------------------------------ */
/* Encadeamento de segmentos em polígonos                              */
/* ------------------------------------------------------------------ */

type Contour = Vec2[];

function pointKey(x: number, y: number): number {
  const qx = Math.round(x * QUANT);
  const qy = Math.round(y * QUANT);
  return (qx + 1_000_000) * 4_000_000 + (qy + 1_000_000);
}

function chainSegments(segments: RawSegment[]): Contour[] {
  const n = segments.length;
  if (n === 0) return [];

  const adjacency = new Map<number, number[]>();
  const addKey = (k: number, idx: number) => {
    const list = adjacency.get(k);
    if (list) list.push(idx);
    else adjacency.set(k, [idx]);
  };

  for (let i = 0; i < n; i++) {
    addKey(pointKey(segments[i].ax, segments[i].ay), i);
    if (
      pointKey(segments[i].ax, segments[i].ay) !==
      pointKey(segments[i].bx, segments[i].by)
    ) {
      addKey(pointKey(segments[i].bx, segments[i].by), i);
    }
  }

  const used = new Uint8Array(n);
  const contours: Contour[] = [];

  const takeNext = (key: number): RawSegment | null => {
    const list = adjacency.get(key);
    if (!list) return null;
    while (list.length > 0) {
      const idx = list.pop()!;
      if (!used[idx]) {
        used[idx] = 1;
        const s = segments[idx];
        // Garante que o segmento comece no ponto atual.
        if (pointKey(s.ax, s.ay) === key) return s;
        return { ax: s.bx, ay: s.by, bx: s.ax, by: s.ay };
      }
    }
    return null;
  };

  for (let i = 0; i < n; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const seed = segments[i];
    const contour: Contour = [{ x: seed.ax, y: seed.ay }, { x: seed.bx, y: seed.by }];
    let endKey = pointKey(seed.bx, seed.by);
    const startKey = pointKey(seed.ax, seed.ay);
    let guard = n + 2;

    while (endKey !== startKey && guard-- > 0) {
      const next = takeNext(endKey);
      if (!next) break;
      contour.push({ x: next.bx, y: next.by });
      endKey = pointKey(next.bx, next.by);
    }

    const cleaned = simplifyContour(contour);
    if (cleaned.length >= 3 && Math.abs(signedArea(cleaned)) > 1e-4) {
      contours.push(cleaned);
    }
  }

  return contours;
}

function simplifyContour(points: Contour): Contour {
  const out: Vec2[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-4) out.push(p);
  }
  while (
    out.length >= 2 &&
    Math.hypot(
      out[0].x - out[out.length - 1].x,
      out[0].y - out[out.length - 1].y,
    ) < 1e-4
  ) {
    out.pop();
  }
  if (out.length < 3) return out;

  // Remove vértices colineares.
  const result: Vec2[] = [];
  for (let i = 0; i < out.length; i++) {
    const prev = out[(i - 1 + out.length) % out.length];
    const cur = out[i];
    const next = out[(i + 1) % out.length];
    const cross =
      (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x);
    const len =
      Math.hypot(cur.x - prev.x, cur.y - prev.y) +
      Math.hypot(next.x - cur.x, next.y - cur.y);
    if (Math.abs(cross) > 1e-7 * Math.max(len, 1e-9)) result.push(cur);
  }
  return result.length >= 3 ? result : out;
}

function signedArea(poly: Contour): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function pointInPolygon(pt: Vec2, poly: Contour): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    const intersects =
      pi.y > pt.y !== pj.y > pt.y &&
      pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Normaliza orientação: contornos externos em CCW, furos em CW.
 * Usa aninhamento (par/ímpar) para não depender das normais do STL.
 */
function normalizeOrientation(contours: Contour[]): Contour[] {
  const sorted = contours
    .map((c) => ({ c, area: Math.abs(signedArea(c)) }))
    .sort((a, b) => b.area - a.area);

  const placed: { poly: Contour; depth: number }[] = [];

  for (const item of sorted) {
    const probe = item.c[0];
    let depth = 0;
    for (const p of placed) {
      if (p.depth < 0) continue;
      if (pointInPolygon(probe, p.poly)) depth++;
    }
    const ccw = signedArea(item.c) > 0;
    const wantCcw = depth % 2 === 0;
    const poly = ccw === wantCcw ? item.c : [...item.c].reverse();
    placed.push({ poly, depth });
  }

  return placed.map((p) => p.poly);
}

/* ------------------------------------------------------------------ */
/* Offset de perímetros                                                */
/* ------------------------------------------------------------------ */

function offsetContour(
  poly: Contour,
  delta: number,
  allowGrow = false,
): Contour | null {
  if (Math.abs(delta) < 1e-9) return poly;
  const n = poly.length;
  const srcArea = signedArea(poly);
  if (Math.abs(srcArea) < 1e-6) return null;
  const out: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const prev = poly[(i - 1 + n) % n];
    const cur = poly[i];
    const next = poly[(i + 1) % n];

    const e1 = normalize(cur.x - prev.x, cur.y - prev.y);
    const e2 = normalize(next.x - cur.x, next.y - cur.y);
    if (!e1 || !e2) continue;

    const n1 = { x: -e1.y, y: e1.x };
    const n2 = { x: -e2.y, y: e2.x };
    const p1 = { x: cur.x + n1.x * delta, y: cur.y + n1.y * delta };
    const p2 = { x: cur.x + n2.x * delta, y: cur.y + n2.y * delta };

    const cross = e1.x * e2.y - e1.y * e2.x;
    let point: Vec2;

    if (Math.abs(cross) < 1e-9) {
      if (e1.x * e2.x + e1.y * e2.y > 0) {
        point = p1;
      } else {
        // Espigão de 180°: usa normal média.
        const m = normalize(n1.x + n2.x, n1.y + n2.y);
        point = m
          ? { x: cur.x + m.x * delta, y: cur.y + m.y * delta }
          : p1;
      }
    } else {
      const t = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / cross;
      point = { x: p1.x + t * e1.x, y: p1.y + t * e1.y };
    }

    // Limite de miter para cantos muito agudos.
    const miter = Math.hypot(point.x - cur.x, point.y - cur.y);
    const maxMiter = Math.abs(delta) * 4;
    if (miter > maxMiter) {
      const m = normalize(n1.x + n2.x, n1.y + n2.y);
      point = m
        ? { x: cur.x + m.x * delta, y: cur.y + m.y * delta }
        : p1;
    }
    out.push(point);
  }

  if (out.length < 3) return null;
  const simplified = simplifyContour(out);
  if (simplified.length < 3) return null;

  const newArea = signedArea(simplified);
  if (Math.sign(newArea) !== Math.sign(srcArea)) return null;
  if (Math.abs(newArea) < 1e-4) return null;

  // Contornos externos (CCW) encolhem ao deslocar para dentro do material;
  // furos (CW) crescem ao deslocar para fora da cavidade. Qualquer mudança
  // de área no sentido oposto indica autointerseção / offset inválido.
  // allowGrow libera o crescimento (usado no brim, que expande para fora).
  const grew = Math.abs(newArea) > Math.abs(srcArea);
  if (grew === srcArea > 0 && !allowGrow) return null;

  return simplified;
}

function offsetPolygons(
  polys: Contour[],
  delta: number,
): Contour[] | null {
  const result: Contour[] = [];
  for (const p of polys) {
    const o = offsetContour(p, delta);
    if (!o) return null;
    result.push(o);
  }
  return result;
}

function normalize(x: number, y: number): Vec2 | null {
  const len = Math.hypot(x, y);
  if (len < 1e-12) return null;
  return { x: x / len, y: y / len };
}

/* ------------------------------------------------------------------ */
/* Preenchimento                                                       */
/* ------------------------------------------------------------------ */

interface Segment2 {
  a: Vec2;
  b: Vec2;
}

function rotate(p: Vec2, cos: number, sin: number): Vec2 {
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
}

function infillSegments(
  region: Contour[],
  spacing: number,
  angleRad: number,
): Segment2[] {
  if (spacing <= 0 || region.length === 0) return [];

  // Rotaciona para o referencial do preenchimento (-ângulo).
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const rotated = region.map((poly) => poly.map((p) => rotate(p, cos, sin)));

  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of rotated) {
    for (const p of poly) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!isFinite(minY) || !isFinite(maxY) || maxY - minY < spacing * 0.5) {
    return [];
  }

  const segments: Segment2[] = [];
  const startY = minY + spacing / 2;
  const cosBack = Math.cos(angleRad);
  const sinBack = Math.sin(angleRad);

  for (let y = startY; y < maxY; y += spacing) {
    const xs: number[] = [];
    for (const poly of rotated) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const p1 = poly[j];
        const p2 = poly[i];
        if (p1.y <= y === p2.y <= y) continue;
        const t = (y - p1.y) / (p2.y - p1.y);
        xs.push(p1.x + t * (p2.x - p1.x));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (xs[i + 1] - xs[i] < 0.15) continue;
      segments.push({
        a: rotate({ x: xs[i], y }, cosBack, sinBack),
        b: rotate({ x: xs[i + 1], y }, cosBack, sinBack),
      });
    }
  }

  return segments;
}

/** Ordena segmentos em zigue-zague, alternando o sentido por linha. */
function zigzag(segments: Segment2[]): Segment2[] {
  const indexed = segments.map((s, i) => ({ s, i, y: (s.a.y + s.b.y) / 2 }));
  indexed.sort((p, q) => p.y - q.y || p.i - q.i);

  const ordered: Segment2[] = [];
  let row = 0;
  let rowY = Number.NaN;
  for (const item of indexed) {
    if (Number.isNaN(rowY) || Math.abs(item.y - rowY) > 1e-4) {
      row++;
      rowY = item.y;
    }
    ordered.push(row % 2 === 0 ? item.s : { a: item.s.b, b: item.s.a });
  }
  return ordered;
}

/* ------------------------------------------------------------------ */
/* Suporte: máscaras de camada + colunas verticais                     */
/* ------------------------------------------------------------------ */

interface RasterGrid {
  minX: number;
  minY: number;
  cell: number;
  cols: number;
  rows: number;
}

function makeGrid(b: Bounds3, cell = 1, margin = 2): RasterGrid {
  const minX = b.min.x - margin;
  const minY = b.min.y - margin;
  return {
    minX,
    minY,
    cell,
    cols: Math.ceil((b.max.x - b.min.x + margin * 2) / cell),
    rows: Math.ceil((b.max.y - b.min.y + margin * 2) / cell),
  };
}

/** Rasteriza polígonos (regra par/ímpar) em uma máscara de células. */
function rasterizeContours(contours: Contour[], grid: RasterGrid): Uint8Array {
  const mask = new Uint8Array(grid.cols * grid.rows);
  const xs: number[] = [];

  for (let r = 0; r < grid.rows; r++) {
    const y = grid.minY + (r + 0.5) * grid.cell;
    xs.length = 0;
    for (const poly of contours) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const p1 = poly[j];
        const p2 = poly[i];
        if (p1.y <= y === p2.y <= y) continue;
        xs.push(p1.x + ((y - p1.y) / (p2.y - p1.y)) * (p2.x - p1.x));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil((xs[i] - grid.minX) / grid.cell - 0.5));
      const c1 = Math.min(
        grid.cols - 1,
        Math.floor((xs[i + 1] - grid.minX) / grid.cell - 0.5),
      );
      const rowOffset = r * grid.cols;
      for (let c = c0; c <= c1; c++) mask[rowOffset + c] = 1;
    }
  }
  return mask;
}

/**
 * Para cada camada, células que recebem suporte:
 * overhang (ocupada acima, vazia abaixo) propagado para baixo, sempre
 * removendo células ocupadas pelo próprio modelo.
 */
function computeSupportMasks(masks: Uint8Array[]): Uint8Array[] {
  const layers = masks.length;
  const cellCount = masks[0]?.length ?? 0;
  const support: Uint8Array[] = Array.from({ length: layers }, () =>
    new Uint8Array(cellCount),
  );

  for (let l = layers - 1; l >= 1; l--) {
    const above = support[l];
    const current = masks[l];
    const below = masks[l - 1];
    const target = support[l - 1];
    for (let c = 0; c < cellCount; c++) {
      if (below[c]) continue;
      if (above[c] || (current[c] && !below[c])) target[c] = 1;
    }
  }

  return support;
}

/** Linhas horizontais esparsas dentro da máscara de suporte. */
function supportSegments(
  mask: Uint8Array,
  grid: RasterGrid,
  spacingCells: number,
): Segment2[] {
  const segments: Segment2[] = [];
  for (let r = 0; r < grid.rows; r += spacingCells) {
    const y = grid.minY + (r + 0.5) * grid.cell;
    const rowOffset = r * grid.cols;
    let runStart = -1;
    for (let c = 0; c <= grid.cols; c++) {
      const filled = c < grid.cols && mask[rowOffset + c] === 1;
      if (filled && runStart < 0) runStart = c;
      if (!filled && runStart >= 0) {
        const x0 = grid.minX + runStart * grid.cell;
        const x1 = grid.minX + c * grid.cell;
        if (x1 - x0 >= 1.5) {
          segments.push({ a: { x: x0, y }, b: { x: x1, y } });
        }
        runStart = -1;
      }
    }
  }
  return segments;
}

/* ------------------------------------------------------------------ */
/* Fatiamento                                                          */
/* ------------------------------------------------------------------ */

export function sliceModel(stl: ParsedStl, opts: SliceOptions): SlicePlan {
  const { layerHeight } = opts;
  if (!(layerHeight > 0)) throw new Error("Altura de camada inválida.");
  const width = opts.extrusionWidth > 0 ? opts.extrusionWidth : 0.48;
  const wallCount = Math.max(0, Math.floor(opts.wallCount));
  const density = Math.min(1, Math.max(0.02, opts.infillDensity));

  const b = stl.bounds;
  const modelWidth = b.max.x - b.min.x;
  const modelDepth = b.max.y - b.min.y;
  const modelHeight = b.max.z - b.min.z;

  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;

  const arrangement = layoutCopies({
    copies: opts.copies ?? 1,
    width: modelWidth,
    depth: modelDepth,
    spacingMm: opts.copySpacingMm,
    bedWidth: opts.bedWidth,
    bedDepth: opts.bedDepth,
  });

  const levelCount = Math.max(1, Math.ceil(modelHeight / layerHeight - 1e-9));

  // Buckets de triângulos por camada: evita varrer a malha inteira por plano.
  const buckets: number[][] = Array.from({ length: levelCount }, () => []);
  const positions = stl.positions;
  const triCount = stl.triangleCount;

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    const z0 = positions[o + 2];
    const z1 = positions[o + 5];
    const z2 = positions[o + 8];
    const zMin = Math.min(z0, z1, z2);
    const zMax = Math.max(z0, z1, z2);
    if (zMax - zMin < EPS) continue;

    const first = Math.max(0, Math.floor((zMin - b.min.z) / layerHeight));
    const last = Math.min(
      levelCount - 1,
      Math.floor((zMax - b.min.z) / layerHeight),
    );
    for (let l = first; l <= last; l++) buckets[l].push(t);
  }

  // --- Passo 1: contornos de todas as camadas ---
  const layerContours: Contour[][] = [];
  for (let level = 0; level < levelCount; level++) {
    // Plano no meio da camada; bico imprime em (level + 1) * altura.
    const sliceZ = b.min.z + (level + 0.5) * layerHeight;
    const contours = normalizeOrientation(
      chainSegments(slicePlane(positions, buckets[level], sliceZ)),
    );
    layerContours.push(contours);
  }

  // --- Passo 1b: cópias na grade, já em coordenadas de máquina ---
  const machineContours: Contour[][] = layerContours.map((contours) =>
    arrangement.offsets.flatMap((offset) =>
      contours.map((poly) =>
        poly.map((p) => ({
          x: p.x - cx + offset.x,
          y: p.y - cy + offset.y,
        })),
      ),
    ),
  );
  let contourCount = 0;
  for (const contours of machineContours) contourCount += contours.length;

  // --- Passo 2: suportes (opcional) ---
  const supportPaths: Segment2[][] = Array.from(
    { length: levelCount },
    () => [],
  );
  let supportSegmentCount = 0;
  if (opts.supports) {
    const arrangementBounds: Bounds3 = {
      min: {
        x: -arrangement.totalWidth / 2,
        y: -arrangement.totalDepth / 2,
        z: b.min.z,
      },
      max: {
        x: arrangement.totalWidth / 2,
        y: arrangement.totalDepth / 2,
        z: b.max.z,
      },
    };
    const grid = makeGrid(arrangementBounds, 1, 2);
    const masks = machineContours.map((c) => rasterizeContours(c, grid));
    const supportMasks = computeSupportMasks(masks);
    for (let level = 0; level < levelCount; level++) {
      supportPaths[level] = supportSegments(supportMasks[level], grid, 3);
      supportSegmentCount += supportPaths[level].length;
    }
  }

  // --- Passo 3: movimentos ---
  // No mínimo 3 camadas sólidas na base e no topo para evitar pillowing /
  // falhas de fechamento superior, especialmente em PETG.
  const solidLayers = Math.max(
    3,
    Math.ceil((opts.solidTopBottomMm ?? 0.8) / layerHeight - 1e-9),
  );

  const layers: SliceLayer[] = [];
  let moveCount = 0;
  let extrusionMm = 0;
  let estimatedSeconds = 0;

  for (let level = 0; level < levelCount; level++) {
    // Z da máquina é relativo à base do modelo, independente do Z no STL.
    const z = (level + 1) * layerHeight;
    const isFirst = level === 0;
    const contours = machineContours[level];

    // Contornos já estão em coordenadas de máquina (mesa centrada).
    const toMachine = (p: Vec2): Vec2 => p;

    const moves: SliceMove[] = [];
    const addTravel = (p: Vec2, feed: number) => {
      moves.push({ kind: "travel", x: round3(p.x), y: round3(p.y), feed });
    };
    const addExtrude = (p: Vec2, feed: number, prev?: Vec2) => {
      moves.push({ kind: "extrude", x: round3(p.x), y: round3(p.y), feed });
      if (prev) extrusionMm += Math.hypot(p.x - prev.x, p.y - prev.y);
    };

    const isSecond = level === 1;
    const wallFeed = isFirst
      ? opts.firstLayerSpeedMmPerMin ?? 600
      : isSecond
        ? opts.secondLayerSpeedMmPerMin ?? 1200
        : opts.otherLayerSpeedMmPerMin ?? 2400;
    const infillFeed = wallFeed;
    const travelFeed = opts.travelSpeedMmPerMin ?? 3000;

    // --- Brim (borda de ancoragem) na 1.ª camada ---
    const brimWidth = Math.max(0, Math.min(20, opts.brimWidthMm ?? 0));
    if (isFirst && opts.brimEnabled && brimWidth > 0) {
      const bedHalfW = opts.bedWidth / 2;
      const bedHalfD = opts.bedDepth / 2;
      for (const contour of contours) {
        if (signedArea(contour) <= 0 || contour.length < 3) continue;
        let cminX = Infinity;
        let cmaxX = -Infinity;
        let cminY = Infinity;
        let cmaxY = -Infinity;
        for (const p of contour) {
          if (p.x < cminX) cminX = p.x;
          if (p.x > cmaxX) cmaxX = p.x;
          if (p.y < cminY) cminY = p.y;
          if (p.y > cmaxY) cmaxY = p.y;
        }
        // Folga até a borda da mesa em cada eixo (lado mais restritivo).
        const roomX = Math.min(cminX + bedHalfW, bedHalfW - cmaxX);
        const roomY = Math.min(cminY + bedHalfD, bedHalfD - cmaxY);
        const maxBrim = Math.min(brimWidth, roomX, roomY);
        if (maxBrim < width * 0.5) continue;
        for (let d = width * 0.5; d <= maxBrim + 1e-6; d += width) {
          const ring = offsetContour(contour, -d, true);
          if (!ring || ring.length < 3) continue;
          addTravel(ring[0], travelFeed);
          let bp = ring[0];
          for (let i = 1; i < ring.length; i++) {
            addExtrude(ring[i], wallFeed, bp);
            bp = ring[i];
          }
          addExtrude(ring[0], wallFeed, bp);
        }
      }
    }

    // --- Perímetros ---
    for (let wall = 0; wall < wallCount; wall++) {
      const delta = width * (wall + 0.5);
      const offset = offsetPolygons(contours, delta);
      if (!offset) break;

      for (const loop of offset) {
        if (loop.length < 3) continue;
        const pts = loop.map(toMachine);
        addTravel(pts[0], travelFeed);
        let prev = pts[0];
        for (let i = 1; i < pts.length; i++) {
          addExtrude(pts[i], wallFeed, prev);
          prev = pts[i];
        }
        addExtrude(pts[0], wallFeed, prev); // fecha o laço
      }
    }

    // --- Preenchimento ---
    let region = contours;
    if (wallCount > 0) {
      const inner = offsetPolygons(contours, width * wallCount);
      if (inner) region = inner;
    }

    // Camadas de topo/base são sólidas (100%), como em um slicer convencional.
    const isSolidLayer =
      level < solidLayers || level >= levelCount - solidLayers;
    if (region.length > 0) {
      const spacing = isSolidLayer
        ? width
        : Math.max(width * 1.02, width / density);
      const angle = ((opts.infillAngleDeg + level * 90) * Math.PI) / 180;
      const grid = zigzag(infillSegments(region, spacing, angle));

      for (const seg of grid) {
        const a = toMachine(seg.a);
        const c = toMachine(seg.b);
        addTravel(a, travelFeed);
        addExtrude(c, infillFeed, a);
      }
    }

    // --- Suportes ---
    for (const seg of supportPaths[level]) {
      const a = toMachine(seg.a);
      const c = toMachine(seg.b);
      addTravel(a, travelFeed);
      addExtrude(c, isFirst ? 1500 : 2000, a);
    }

    moveCount += moves.length;
    // Tempo estimado (perímetros + preenchimento + suportes + deslocamentos).
    for (let i = 1; i < moves.length; i++) {
      const m = moves[i];
      const p = moves[i - 1];
      const dist = Math.hypot(m.x - p.x, m.y - p.y);
      if (dist > 0) estimatedSeconds += (dist / m.feed) * 60;
    }

    if (moves.length > 0) layers.push({ index: level, z, moves });
  }

  const overflowX = Math.max(0, arrangement.totalWidth - opts.bedWidth);
  const overflowY = Math.max(0, arrangement.totalDepth - opts.bedDepth);
  const overflowZ = Math.max(0, modelHeight - opts.bedHeight);

  return {
    layers,
    model: {
      width: arrangement.totalWidth,
      depth: arrangement.totalDepth,
      height: modelHeight,
      fitsBed: overflowX === 0 && overflowY === 0 && overflowZ === 0,
      overflowX,
      overflowY,
      overflowZ,
    },
    stats: {
      layerCount: layers.length,
      moveCount,
      contourCount,
      supportSegments: supportSegmentCount,
      extrusionMm,
      filamentMeters: (extrusionMm * width * layerHeight) / FILAMENT_AREA / 1000,
      estimatedSeconds,
    },
  };
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}
