/**
 * Geradores de malhas STL para os testes automatizados.
 *
 * Cada sólido é fechado e com faces orientadas para fora (normais corretas),
 * para que os resultados do fatiador sejam comparáveis com um modelo real.
 */

export type Vec3Tuple = [number, number, number];
export type Triangle = [
  Vec3Tuple,
  Vec3Tuple,
  Vec3Tuple,
];

function cross(
  a: Vec3Tuple,
  b: Vec3Tuple,
  c: Vec3Tuple,
): Vec3Tuple {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function dot(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Adiciona um quadrilátero com a ordem corrigida para a normal desejada. */
export function addQuad(
  out: Triangle[],
  a: Vec3Tuple,
  b: Vec3Tuple,
  c: Vec3Tuple,
  d: Vec3Tuple,
  normal: Vec3Tuple,
): void {
  const n = cross(a, b, c);
  const flip = dot(n, normal) < 0;
  const p = flip ? [a, d, c, b] : [a, b, c, d];
  out.push([p[0], p[1], p[2]]);
  out.push([p[0], p[2], p[3]]);
}

export interface BoxSpec {
  min: Vec3Tuple;
  max: Vec3Tuple;
}

/** Caixa fechada (12 triângulos). */
export function boxTriangles({ min, max }: BoxSpec): Triangle[] {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const tris: Triangle[] = [];

  // Base e topo.
  addQuad(tris, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  addQuad(tris, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  // Paredes.
  addQuad(tris, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  addQuad(tris, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  addQuad(tris, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
  addQuad(tris, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);

  return tris;
}

export interface PlateWithHoleSpec {
  /** Largura externa (X) e profundidade externa (Y). */
  size: number;
  /** Lado do furo quadrado central. */
  hole: number;
  /** Espessura (Z). */
  thickness: number;
  /** Deslocamento da base em Z (mm). Padrão: 0. */
  zOffset?: number;
}

/**
 * Placa 20x20 com furo quadrado central, como sólido único:
 * paredes externas, paredes do furo e anéis superior/inferior.
 */
export function plateWithHoleTriangles({
  size,
  hole,
  thickness,
  zOffset = 0,
}: PlateWithHoleSpec): Triangle[] {
  const half = size / 2;
  const h = hole / 2;
  const z0 = zOffset;
  const z1 = zOffset + thickness;
  const tris: Triangle[] = [];

  const outer: [number, number][] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  const inner: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];

  // Paredes externas.
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = outer[i];
    const [bx, by] = outer[(i + 1) % 4];
    const n: Vec3Tuple = [by - ay, -(bx - ax), 0];
    addQuad(
      tris,
      [ax, ay, z0],
      [bx, by, z0],
      [bx, by, z1],
      [ax, ay, z1],
      n,
    );
  }

  // Paredes do furo (normal aponta para dentro do vazio).
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = inner[i];
    const [bx, by] = inner[(i + 1) % 4];
    addQuad(
      tris,
      [ax, ay, z0],
      [bx, by, z0],
      [bx, by, z1],
      [ax, ay, z1],
      [-(by - ay), bx - ax, 0],
    );
  }

  // Anéis superior e inferior (4 faixas entre o contorno externo e o furo).
  for (let i = 0; i < 4; i++) {
    const [o0x, o0y] = outer[i];
    const [o1x, o1y] = outer[(i + 1) % 4];
    const [i0x, i0y] = inner[i];
    const [i1x, i1y] = inner[(i + 1) % 4];
    addQuad(
      tris,
      [o0x, o0y, z1],
      [o1x, o1y, z1],
      [i1x, i1y, z1],
      [i0x, i0y, z1],
      [0, 0, 1],
    );
    addQuad(tris, [o0x, o0y, z0], [o1x, o1y, z0], [i1x, i1y, z0], [i0x, i0y, z0], [0, 0, -1]);
  }

  return tris;
}

/**
 * Peça em "T": base 20x20x2, coluna 6x6 de z=2 a z=8 e placa superior
 * 20x20 de z=8 a z=10. Os volumes são disjuntos (faces encostadas), então
 * o fatiador enxerga uma peça por camada, com saliência real.
 */
export function tShapeTriangles(): Triangle[] {
  return [
    ...boxTriangles({ min: [0, 0, 0], max: [20, 20, 2] }),
    ...boxTriangles({ min: [7, 7, 2], max: [13, 13, 8] }),
    ...boxTriangles({ min: [0, 0, 8], max: [20, 20, 10] }),
  ];
}

/** Serializa triângulos em STL binário (header de 80 bytes + atributos). */
export function buildBinaryStl(triangles: Triangle[]): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  view.setUint32(80, triangles.length, true);

  let offset = 84;
  for (const tri of triangles) {
    const n = cross(tri[0], tri[1], tri[2]);
    for (const value of n) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    for (const vertex of tri) {
      for (const value of vertex) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }

  return buffer;
}

/** Serializa triângulos em STL ASCII. */
export function buildAsciiStl(triangles: Triangle[], name = "prima3d"): string {
  const lines: string[] = [`solid ${name}`];
  for (const tri of triangles) {
    const n = cross(tri[0], tri[1], tri[2]);
    lines.push(`  facet normal ${n.join(" ")}`);
    lines.push("    outer loop");
    for (const v of tri) lines.push(`      vertex ${v.join(" ")}`);
    lines.push("    endloop");
    lines.push("  endfacet");
  }
  lines.push(`endsolid ${name}`);
  return lines.join("\n");
}

export function asciiToBuffer(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(0, bytes.byteLength) as ArrayBuffer;
}
