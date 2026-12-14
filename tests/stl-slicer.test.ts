import { describe, expect, it } from "vitest";
import {
  StlParseError,
  isStlFileName,
  parseStl,
  sliceModel,
  type SliceLayer,
  type SliceOptions,
  type SlicePlan,
} from "@/lib/slicer/stl-slicer";
import {
  asciiToBuffer,
  boxTriangles,
  buildAsciiStl,
  buildBinaryStl,
  plateWithHoleTriangles,
  tShapeTriangles,
} from "./helpers/stl-fixtures";

const BED = { bedWidth: 230, bedDepth: 270, bedHeight: 240 };

function baseOptions(overrides: Partial<SliceOptions> = {}): SliceOptions {
  return {
    layerHeight: 0.2,
    infillDensity: 0.2,
    wallCount: 2,
    extrusionWidth: 0.48,
    infillAngleDeg: 45,
    solidTopBottomMm: 0.8,
    supports: false,
    ...BED,
    ...overrides,
  };
}

function extrudeLength(layer: SliceLayer): number {
  let total = 0;
  let prev: { x: number; y: number } | null = null;
  for (const move of layer.moves) {
    if (move.kind === "travel") {
      prev = { x: move.x, y: move.y };
      continue;
    }
    if (prev) total += Math.hypot(move.x - prev.x, move.y - prev.y);
    prev = { x: move.x, y: move.y };
  }
  return total;
}

/** Extrai laços fechados (perímetros) das sequências de movimentos. */
function extractLoops(layer: SliceLayer): { x: number; y: number }[][] {
  const loops: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] | null = null;

  for (const move of layer.moves) {
    if (move.kind === "travel") {
      current = [{ x: move.x, y: move.y }];
      continue;
    }
    if (!current) continue;
    const point = { x: move.x, y: move.y };
    const start = current[0];
    if (
      current.length >= 3 &&
      Math.hypot(point.x - start.x, point.y - start.y) < 1e-3
    ) {
      loops.push(current);
      current = null;
      continue;
    }
    current.push(point);
  }

  return loops;
}

function loopArea(loop: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    area += p.x * q.y - q.x * p.y;
  }
  return area / 2;
}

/** Conta segmentos de extrusão em diagonal crescente (45°) e decrescente (135°). */
function diagonalDirections(layer: SliceLayer): { up: number; down: number } {
  let up = 0;
  let down = 0;
  let prev: { x: number; y: number } | null = null;

  for (const move of layer.moves) {
    if (move.kind === "travel") {
      prev = { x: move.x, y: move.y };
      continue;
    }
    if (prev) {
      const dx = move.x - prev.x;
      const dy = move.y - prev.y;
      const len = Math.hypot(dx, dy);
      if (len > 1 && Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.05 * len) {
        if (dx * dy > 0) up++;
        else down++;
      }
    }
    prev = { x: move.x, y: move.y };
  }

  return { up, down };
}

function cubePlan(overrides: Partial<SliceOptions> = {}): SlicePlan {
  const stl = parseStl(
    buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
  );
  return sliceModel(stl, baseOptions(overrides));
}

function cubePlanWithBaseZ(
  baseZ: number,
  overrides: Partial<SliceOptions> = {},
): SlicePlan {
  const stl = parseStl(
    buildBinaryStl(
      boxTriangles({ min: [0, 0, baseZ], max: [20, 20, baseZ + 10] }),
    ),
  );
  return sliceModel(stl, baseOptions(overrides));
}

describe("parseStl", () => {
  it("lê STL binário e reconhece formato, triângulos e dimensões", () => {
    const parsed = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
    );

    expect(parsed.format).toBe("binary");
    expect(parsed.triangleCount).toBe(12);
    expect(parsed.skippedTriangles).toBe(0);
    expect(parsed.positions.length).toBe(12 * 9);
    expect(parsed.bounds.min).toEqual({ x: 0, y: 0, z: 0 });
    expect(parsed.bounds.max).toEqual({ x: 20, y: 20, z: 10 });
  });

  it("lê STL ASCII válido", () => {
    const text = buildAsciiStl(
      boxTriangles({ min: [-5, -5, 0], max: [5, 5, 4] }),
      "calibracao",
    );
    const parsed = parseStl(asciiToBuffer(text));

    expect(parsed.format).toBe("ascii");
    expect(parsed.triangleCount).toBe(12);
    expect(parsed.bounds.max.x).toBe(5);
    expect(parsed.bounds.min.x).toBe(-5);
    expect(parsed.bounds.max.z).toBe(4);
  });

  it("rejeita arquivo vazio", () => {
    expect(() => parseStl(new ArrayBuffer(0))).toThrow(StlParseError);
    expect(() => parseStl(new ArrayBuffer(8))).toThrow(/vazio|pequeno/i);
  });

  it("rejeita STL binário truncado", () => {
    const full = new Uint8Array(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [1, 1, 1] })),
    );
    const truncated = full.slice(0, full.byteLength - 40).buffer;

    expect(() => parseStl(truncated)).toThrow(StlParseError);
  });

  it("rejeita STL binário sem triângulos", () => {
    const buffer = new ArrayBuffer(84);
    new DataView(buffer).setUint32(80, 0, true);

    expect(() => parseStl(buffer)).toThrow(/sem triângulos/i);
  });

  it("rejeita STL ASCII sem vértices", () => {
    expect(() => parseStl(asciiToBuffer("solid vazio\nendsolid vazio\n"))).toThrow(
      StlParseError,
    );
  });

  it("valida extensão de arquivo aceita pela interface", () => {
    expect(isStlFileName("cubo.stl")).toBe(true);
    expect(isStlFileName("PEÇA.STL")).toBe(true);
    expect(isStlFileName("modelo.obj")).toBe(false);
    expect(isStlFileName("stl")).toBe(false);
    expect(isStlFileName("cubo.stl.txt")).toBe(false);
  });
});

describe("sliceModel — cubo sólido 20x20x10", () => {
  const plan = cubePlan();

  it("gera 50 camadas de 0,2 mm com um contorno por camada", () => {
    expect(plan.stats.layerCount).toBe(50);
    expect(plan.layers).toHaveLength(50);
    expect(plan.stats.contourCount).toBe(50);
    expect(plan.layers[0].z).toBeCloseTo(0.2, 6);
    expect(plan.layers[49].z).toBeCloseTo(10, 6);
  });

  it("respeita o volume da mesa", () => {
    expect(plan.model).toMatchObject({
      width: 20,
      depth: 20,
      height: 10,
      fitsBed: true,
      overflowX: 0,
      overflowY: 0,
      overflowZ: 0,
    });
  });

  it("desenha dois perímetros fechados por camada", () => {
    const loops = extractLoops(plan.layers[20]);

    expect(loops).toHaveLength(2);
    for (const loop of loops) {
      expect(loop.length).toBeGreaterThanOrEqual(4);
      expect(loopArea(loop)).toBeGreaterThan(0); // contorno externo em CCW
    }
    // O segundo perímetro fica dentro do primeiro.
    const [outer, inner] = loops.map((l) => Math.abs(loopArea(l)));
    expect(inner).toBeLessThan(outer);
    expect(outer).toBeLessThan(20 * 20);
  });

  it("alterna o ângulo do preenchimento a cada camada", () => {
    const even = diagonalDirections(plan.layers[25]);
    const odd = diagonalDirections(plan.layers[26]);

    expect(even.up + even.down).toBeGreaterThan(0);
    expect(odd.up + odd.down).toBeGreaterThan(0);
    expect(even.up === 0 || even.down === 0).toBe(true);
    expect(odd.up === 0 || odd.down === 0).toBe(true);
    // Camadas consecutivas usam diagonais opostas (45° / 135°).
    expect(Math.sign(even.up - even.down)).toBe(-Math.sign(odd.up - odd.down));
  });

  it("usa camadas sólidas na base e no topo, e esparsas no meio", () => {
    const solidBottom = extrudeLength(plan.layers[0]);
    const solidTop = extrudeLength(plan.layers[49]);
    const sparse = extrudeLength(plan.layers[25]);
    const nearSurface = extrudeLength(plan.layers[3]);
    const aboveShell = extrudeLength(plan.layers[5]);

    expect(solidBottom).toBeGreaterThan(sparse * 1.5);
    expect(solidTop).toBeGreaterThan(sparse * 1.5);
    // 0,8 mm de casca = 4 camadas de 0,2 mm.
    expect(nearSurface).toBeGreaterThan(aboveShell * 1.3);
    expect(plan.stats.extrusionMm).toBeGreaterThan(0);
    expect(plan.stats.filamentMeters).toBeGreaterThan(0);
    expect(plan.stats.estimatedSeconds).toBeGreaterThan(0);
  });

  it("mantém todos os movimentos dentro da mesa (origem no centro)", () => {
    for (const layer of plan.layers) {
      for (const move of layer.moves) {
        expect(Math.abs(move.x)).toBeLessThanOrEqual(115);
        expect(Math.abs(move.y)).toBeLessThanOrEqual(135);
      }
    }
  });
});

describe("sliceModel — referencial Z relativo à base do STL", () => {
  const plans = new Map([-1, 0, 1].map((z) => [z, cubePlanWithBaseZ(z)]));

  it("gera a primeira camada em Z=0,20 mm para base em Z=0, +1 e −1 mm", () => {
    for (const baseZ of [-1, 0, 1]) {
      const plan = plans.get(baseZ)!;
      expect(plan.stats.layerCount).toBe(50);
      expect(plan.layers[0].z).toBeCloseTo(0.2, 6);
      expect(plan.layers[49].z).toBeCloseTo(10, 6);
    }
  });

  it("mantém trajetórias de impressão equivalentes entre os três STLs", () => {
    const reference = plans.get(0)!;
    for (const baseZ of [-1, 1]) {
      const plan = plans.get(baseZ)!;
      expect(plan.stats.layerCount).toBe(reference.stats.layerCount);
      expect(plan.stats.contourCount).toBe(reference.stats.contourCount);
      expect(plan.stats.moveCount).toBe(reference.stats.moveCount);
      expect(plan.stats.extrusionMm).toBeCloseTo(
        reference.stats.extrusionMm,
        6,
      );
      for (const level of [0, 25, 49]) {
        expect(plan.layers[level].z).toBeCloseTo(
          reference.layers[level].z,
          6,
        );
        expect(plan.layers[level].moves).toEqual(
          reference.layers[level].moves,
        );
      }
    }
  });

  it("mantém o Z dentro dos limites da máquina", () => {
    for (const plan of plans.values()) {
      for (const layer of plan.layers) {
        expect(layer.z).toBeGreaterThan(0);
        expect(layer.z).toBeLessThanOrEqual(BED.bedHeight);
      }
    }
  });

  it("sólido oco deslocado em Z também começa em 0,20 mm e mantém o furo livre", () => {
    const stl = parseStl(
      buildBinaryStl(
        plateWithHoleTriangles({
          size: 20,
          hole: 8,
          thickness: 10,
          zOffset: -1,
        }),
      ),
    );
    const plan = sliceModel(stl, baseOptions());

    expect(plan.layers[0].z).toBeCloseTo(0.2, 6);
    expect(plan.layers[49].z).toBeCloseTo(10, 6);
    expect(plan.stats.contourCount).toBe(100);
    for (const layer of plan.layers) {
      for (const move of layer.moves) {
        if (move.kind !== "extrude") continue;
        const insideHole =
          Math.abs(move.x) < 4 - 1e-6 && Math.abs(move.y) < 4 - 1e-6;
        expect(insideHole).toBe(false);
      }
    }
  });
});

describe("sliceModel — peça com furo interno", () => {
  const stl = parseStl(
    buildBinaryStl(
      plateWithHoleTriangles({ size: 20, hole: 8, thickness: 10 }),
    ),
  );
  const plan = sliceModel(stl, baseOptions());

  it("gera exatamente 2 contornos por camada (externo CCW e furo CW)", () => {
    expect(plan.stats.layerCount).toBe(50);
    expect(plan.stats.contourCount).toBe(100);

    const loops = extractLoops(plan.layers[25]);
    // 2 contornos x 2 perímetros.
    expect(loops).toHaveLength(4);

    const areas = loops.map(loopArea);
    const positive = areas.filter((a) => a > 0);
    const negative = areas.filter((a) => a < 0);

    expect(positive).toHaveLength(2);
    expect(negative).toHaveLength(2);
    // O furo é menor que o contorno externo.
    for (const hole of negative) expect(Math.abs(hole)).toBeLessThan(8 * 8 * 2);
  });

  it("não extrusa dentro do vão interno", () => {
    for (const layer of plan.layers) {
      for (const move of layer.moves) {
        if (move.kind !== "extrude") continue;
        const insideHole =
          Math.abs(move.x) < 4 - 1e-6 && Math.abs(move.y) < 4 - 1e-6;
        expect(insideHole).toBe(false);
      }
    }
  });

  it("preenche o anel de material (mais extrusão que um contorno vazado)", () => {
    const hollow = extrudeLength(plan.layers[25]);
    const solidEquiv = extrudeLength(cubePlan().layers[25]);
    // Placa 20x20 com furo 8x8 = 336 mm² contra 400 mm² do cubo.
    expect(hollow).toBeGreaterThan(solidEquiv * 0.5);
    // Perímetros a mais no furo compensam a área menor.
    expect(hollow).toBeLessThan(solidEquiv * 1.2);
  });
});

describe("sliceModel — geração de suporte", () => {
  const stl = parseStl(buildBinaryStl(tShapeTriangles()));
  const withSupports = sliceModel(
    stl,
    baseOptions({ layerHeight: 0.25, supports: true }),
  );
  const withoutSupports = sliceModel(
    stl,
    baseOptions({ layerHeight: 0.25, supports: false }),
  );

  const supportPoints = withSupports.layers.flatMap((layer) =>
    layer.moves
      .filter((m) => m.kind === "extrude" && m.feed === 2000)
      .map((m) => ({ x: m.x, y: m.y, z: layer.z })),
  );

  it("gera colunas sob a saliência e nada quando desativado", () => {
    expect(withoutSupports.stats.supportSegments).toBe(0);
    expect(withSupports.stats.supportSegments).toBeGreaterThan(20);
    expect(supportPoints.length).toBeGreaterThan(20);
    // Os suportes ficam entre a base (z=2) e a placa superior (z=8).
    const zs = new Set(supportPoints.map((p) => p.z));
    expect(Math.min(...zs)).toBeGreaterThan(2);
    expect(Math.max(...zs)).toBeLessThanOrEqual(8);
  });

  it("não invade o corpo da peça (coluna 6x6 central)", () => {
    for (const point of supportPoints) {
      expect(Math.abs(point.x) < 2.9 && Math.abs(point.y) < 2.9).toBe(false);
    }
  });

  it("mantém os suportes sob a projeção da peça", () => {
    for (const point of supportPoints) {
      expect(Math.abs(point.x)).toBeLessThanOrEqual(12);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(12);
    }
  });
});

describe("sliceModel — múltiplas cópias na mesa", () => {
  const single = cubePlan();
  const quadruple = cubePlan({ copies: 4 });

  it("organiza 4 cópias de 20x20 mm em grade 2x2 com 6 mm de folga", () => {
    expect(quadruple.stats.layerCount).toBe(50);
    expect(quadruple.model).toMatchObject({
      width: 46,
      depth: 46,
      height: 10,
      fitsBed: true,
      overflowX: 0,
      overflowY: 0,
      overflowZ: 0,
    });
  });

  it("gera 4 contornos por camada e 4x a extrusão de uma peça", () => {
    expect(quadruple.stats.contourCount).toBe(single.stats.contourCount * 4);
    expect(quadruple.stats.contourCount / quadruple.stats.layerCount).toBe(4);
    // A varredura do preenchimento percorre o arranjo inteiro, então a fase
    // das linhas difere por cópia: a extrusão é proporcional, não idêntica.
    const extrusionRatio =
      quadruple.stats.extrusionMm / single.stats.extrusionMm;
    const filamentRatio =
      quadruple.stats.filamentMeters / single.stats.filamentMeters;
    expect(extrusionRatio).toBeGreaterThan(3.95);
    expect(extrusionRatio).toBeLessThan(4.05);
    expect(filamentRatio).toBeGreaterThan(3.95);
    expect(filamentRatio).toBeLessThan(4.05);
    // 2 perímetros por cópia.
    expect(extractLoops(quadruple.layers[25])).toHaveLength(8);
  });

  it("centraliza o arranjo na origem da mesa", () => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const layer of quadruple.layers) {
      for (const move of layer.moves) {
        minX = Math.min(minX, move.x);
        maxX = Math.max(maxX, move.x);
        minY = Math.min(minY, move.y);
        maxY = Math.max(maxY, move.y);
      }
    }
    expect(Math.abs(minX + maxX)).toBeLessThan(1e-3);
    expect(Math.abs(minY + maxY)).toBeLessThan(1e-3);
    expect(maxX).toBeLessThanOrEqual(23.5);
    expect(maxY).toBeLessThanOrEqual(23.5);
  });

  it("sinaliza excesso em X com 12 cópias de uma peça larga", () => {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [120, 60, 10] })),
    );
    const plan = sliceModel(
      stl,
      baseOptions({ layerHeight: 5, copies: 12 }),
    );

    expect(plan.model.fitsBed).toBe(false);
    expect(plan.model.overflowX).toBeGreaterThan(0);
    expect(plan.model.width).toBeGreaterThan(BED.bedWidth);
    expect(plan.stats.contourCount / plan.stats.layerCount).toBe(12);
  });
});

describe("sliceModel — detecção de excesso de volume", () => {
  it("sinaliza peça maior que a mesa em X", () => {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [250, 200, 50] })),
    );
    const plan = sliceModel(stl, baseOptions({ layerHeight: 5 }));

    expect(plan.model.fitsBed).toBe(false);
    expect(plan.model.overflowX).toBe(20);
    expect(plan.model.overflowY).toBe(0);
    expect(plan.model.overflowZ).toBe(0);
  });

  it("sinaliza excesso em Y e Z", () => {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [100, 300, 260] })),
    );
    const plan = sliceModel(stl, baseOptions({ layerHeight: 20 }));

    expect(plan.model.fitsBed).toBe(false);
    expect(plan.model.overflowX).toBe(0);
    expect(plan.model.overflowY).toBe(30);
    expect(plan.model.overflowZ).toBe(20);
  });

  it("aceita peça que cabe no volume 230x270x240", () => {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [220, 260, 230] })),
    );
    const plan = sliceModel(stl, baseOptions({ layerHeight: 20 }));

    expect(plan.model.fitsBed).toBe(true);
    expect(plan.model.overflowX).toBe(0);
    expect(plan.model.overflowY).toBe(0);
    expect(plan.model.overflowZ).toBe(0);
  });
});
