import { describe, expect, it } from "vitest";
import { parseStl, sliceModel } from "@/lib/slicer/stl-slicer";
import {
  computeExtruderRpm,
  postProcessToBfb,
  sanitizeBfbFileName,
} from "@/lib/bfb/cubex-postprocessor";
import {
  CUBEX_BED,
  EXTRUSION,
  TEMPERATURES,
  WALLS,
  CUBEX_MATERIALS,
  settingsFromProfile,
  type MaterialId,
} from "@/lib/bfb/cubex-profiles";
import { boxTriangles, buildBinaryStl } from "./helpers/stl-fixtures";

function buildDocument() {
  const stl = parseStl(
    buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
  );
  const plan = sliceModel(stl, {
    layerHeight: 0.2,
    infillDensity: 0.2,
    wallCount: WALLS.count,
    extrusionWidth: EXTRUSION.extrusionWidth,
    infillAngleDeg: 45,
    solidTopBottomMm: WALLS.topBottomMm,
    supports: false,
    bedWidth: CUBEX_BED.width,
    bedDepth: CUBEX_BED.depth,
    bedHeight: CUBEX_BED.height,
  });
  const doc = postProcessToBfb(plan, {
    layerHeight: 0.2,
    extrusionWidth: EXTRUSION.extrusionWidth,
    bedHeight: CUBEX_BED.height,
  });
  return { plan, doc, lines: doc.content.split("\r\n") };
}

function buildDocumentAtBaseZ(baseZ: number) {
  const stl = parseStl(
    buildBinaryStl(
      boxTriangles({ min: [0, 0, baseZ], max: [20, 20, baseZ + 10] }),
    ),
  );
  const plan = sliceModel(stl, {
    layerHeight: 0.2,
    infillDensity: 0.2,
    wallCount: WALLS.count,
    extrusionWidth: EXTRUSION.extrusionWidth,
    infillAngleDeg: 45,
    solidTopBottomMm: WALLS.topBottomMm,
    supports: false,
    bedWidth: CUBEX_BED.width,
    bedDepth: CUBEX_BED.depth,
    bedHeight: CUBEX_BED.height,
  });
  const doc = postProcessToBfb(plan, {
    layerHeight: 0.2,
    extrusionWidth: EXTRUSION.extrusionWidth,
    bedHeight: CUBEX_BED.height,
  });
  return { plan, doc, lines: doc.content.split("\r\n") };
}

describe("postProcessToBfb — referencial Z relativo à base do STL", () => {
  it("emite a primeira camada em Z0.2 para base em Z=0, +1 e −1 mm", () => {
    const docs = [-1, 0, 1].map((baseZ) => buildDocumentAtBaseZ(baseZ));
    for (const { doc, lines } of docs) {
      const moves = lines.filter((line) => line.startsWith("G1 "));
      expect(moves[0]).toBe("G1 X0 Y0 Z0.2 F600");
      expect(doc.stats.maxZ).toBeCloseTo(10, 3);
    }
    expect(docs[1].doc.content).toBe(docs[0].doc.content);
    expect(docs[2].doc.content).toBe(docs[0].doc.content);
  });

  it("mantém todos os movimentos dentro dos limites de Z e estaciona em Z seguro", () => {
    const { doc, lines } = buildDocumentAtBaseZ(-1);
    const moves = lines.filter((line) => line.startsWith("G1 "));
    const zValues = moves.map((line) => {
      const match = / Z(-?\d+(?:\.\d+)?) F/.exec(line);
      expect(match, line).not.toBeNull();
      return Number(match![1]);
    });
    for (const z of zValues) {
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThanOrEqual(CUBEX_BED.height);
    }
    const [lift, park] = moves.slice(-2);
    const safeZ = Number(lift.split(" ")[3].slice(1));
    expect(safeZ).toBe(40);
    expect(park).toBe(`G1 X0 Y0 Z${safeZ} F3000`);
    expect(doc.stats.maxZ).toBeLessThanOrEqual(CUBEX_BED.height);
  });

  it("bloqueia a exportação quando a peça excede a altura útil", () => {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 260] })),
    );
    const plan = sliceModel(stl, {
      layerHeight: 20,
      infillDensity: 0.2,
      wallCount: WALLS.count,
      extrusionWidth: EXTRUSION.extrusionWidth,
      infillAngleDeg: 45,
      solidTopBottomMm: WALLS.topBottomMm,
      supports: false,
      bedWidth: CUBEX_BED.width,
      bedDepth: CUBEX_BED.depth,
      bedHeight: CUBEX_BED.height,
    });
    expect(plan.model.overflowZ).toBe(20);
    expect(() =>
      postProcessToBfb(plan, {
        layerHeight: 20,
        extrusionWidth: EXTRUSION.extrusionWidth,
        bedHeight: CUBEX_BED.height,
      }),
    ).toThrow(/altura útil|excede/i);
  });

  it("aceita peça que cabe exatamente no limite de altura", () => {
    const stl = parseStl(
      buildBinaryStl(
        boxTriangles({ min: [0, 0, 0], max: [20, 20, CUBEX_BED.height] }),
      ),
    );
    const plan = sliceModel(stl, {
      layerHeight: 0.2,
      infillDensity: 0.2,
      wallCount: WALLS.count,
      extrusionWidth: EXTRUSION.extrusionWidth,
      infillAngleDeg: 45,
      solidTopBottomMm: WALLS.topBottomMm,
      supports: false,
      bedWidth: CUBEX_BED.width,
      bedDepth: CUBEX_BED.depth,
      bedHeight: CUBEX_BED.height,
    });
    const doc = postProcessToBfb(plan, {
      layerHeight: 0.2,
      extrusionWidth: EXTRUSION.extrusionWidth,
      bedHeight: CUBEX_BED.height,
    });
    const lines = doc.content.split("\r\n");
    const zValues = lines
      .filter((line) => line.startsWith("G1 "))
      .map((line) => Number(/ Z(-?\d+(?:\.\d+)?) F/.exec(line)![1]));
    expect(plan.stats.layerCount).toBe(1200);
    expect(plan.layers[plan.layers.length - 1].z).toBeCloseTo(
      CUBEX_BED.height,
      6,
    );
    expect(zValues[0]).toBe(0.2);
    expect(Math.max(...zValues)).toBe(CUBEX_BED.height);
    expect(zValues.every((z) => z >= 0 && z <= CUBEX_BED.height)).toBe(true);
    expect(doc.stats.maxZ).toBeCloseTo(CUBEX_BED.height, 3);
    expect(lines[0]).toBe("^Firmware:v1.07");
  });
});

describe("postProcessToBfb — cabeçalho e codificação", () => {
  const { doc, lines } = buildDocument();

  it("começa exatamente com ^Firmware:v1.07", () => {
    expect(lines[0]).toBe("^Firmware:v1.07");
    expect(doc.content.startsWith("^Firmware:v1.07\r\n")).toBe(true);
  });

  it("não contém tags de cartucho ou DRM", () => {
    expect(doc.content).not.toMatch(/\^MaterialCode/i);
    expect(doc.content).not.toMatch(/\^DRM/i);
    expect(doc.content).not.toMatch(/\^Cartridge/i);
  });

  it("é ASCII puro, sem BOM", () => {
    expect(Array.from(doc.bytes.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
    for (const byte of doc.bytes) {
      const isCrlf = byte === 0x0d || byte === 0x0a;
      expect(isCrlf || (byte >= 0x20 && byte <= 0x7e)).toBe(true);
    }
    expect(doc.content).toMatch(/^[\x20-\x7E\r\n]+$/);
  });

  it("usa CRLF em 100% das linhas", () => {
    expect(doc.content).toContain("\r\n");
    expect(doc.content.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(doc.content.endsWith("\r\n")).toBe(true);
    expect(lines[lines.length - 1]).toBe("");
  });
});

describe("postProcessToBfb — temperatura e extrusão", () => {
  const { doc, lines } = buildDocument();
  const temps = lines.filter((l) => l.startsWith("M104 S"));

  it("aquece a 205 °C na primeira camada e 195 °C nas demais", () => {
    expect(temps[0]).toBe(`M104 S${TEMPERATURES.firstLayerC}`);
    expect(lines).toContain(`M109 S${TEMPERATURES.firstLayerC}`);
    expect(temps[1]).toBe(`M104 S${TEMPERATURES.otherLayersC}`);
  });

  it("desliga o aquecimento no encerramento", () => {
    expect(temps[temps.length - 1]).toBe("M104 S0");
    const thermometerOff = lines.lastIndexOf("M104 S0");
    const endMove = lines.length - 3;
    expect(thermometerOff).toBeLessThan(endMove);
  });

  it("aquece antes da primeira extrusão", () => {
    const firstExtrude = lines.findIndex((l) => l === "M101");
    const heat = lines.findIndex((l) => l.startsWith("M104 S205"));
    expect(heat).toBeGreaterThan(-1);
    expect(heat).toBeLessThan(firstExtrude);
  });

  it("emite M108 S<rpm> imediatamente antes de cada M101", () => {
    const starts = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.startsWith("M101"));

    expect(starts.length).toBeGreaterThan(0);
    for (const { index } of starts) {
      expect(lines[index - 1]).toMatch(/^M108 S\d+(\.\d+)?$/);
      const rpm = Number(lines[index - 1].slice(6));
      expect(rpm).toBeGreaterThan(0);
      expect(rpm).toBeLessThanOrEqual(255);
    }
  });

  it("mantém M101/M103 balanceados (nunca liga duas vezes seguidas)", () => {
    let extruding = false;
    let starts = 0;
    for (const line of lines) {
      if (line === "M101") {
        expect(extruding).toBe(false);
        extruding = true;
        starts++;
      } else if (line === "M103") {
        extruding = false;
      }
    }
    expect(starts).toBeGreaterThan(0);
    expect(extruding).toBe(false);
  });

  it("emite X, Y, Z e F em todos os movimentos e mantém Z monotônico", () => {
    const moves = lines.filter((line) => line.startsWith("G1 "));
    expect(moves.length).toBeGreaterThan(1);
    expect(moves[0]).toBe("G1 X0 Y0 Z0.2 F600");

    const zValues = moves.map((line) => {
      const match = /^G1 X-?\d+(?:\.\d+)? Y-?\d+(?:\.\d+)? Z(\d+(?:\.\d+)?) F[1-9]\d*$/.exec(line);
      expect(match, line).not.toBeNull();
      return Number(match?.[1]);
    });
    for (let i = 1; i < zValues.length; i++) {
      expect(zValues[i]).toBeGreaterThanOrEqual(zValues[i - 1]);
    }
  });

  it("finaliza com Z seguro e retorno para X0 Y0", () => {
    const moves = lines.filter((line) => line.startsWith("G1 "));
    const [lastPrintMove, lift, park] = moves.slice(-3);
    const [, lastX, lastY] = lastPrintMove.split(" ");
    const safeZ = Number(lift.split(" ")[3].slice(1));
    const topZ = 10;

    expect(lift).toBe(`G1 ${lastX} ${lastY} Z${safeZ} F300`);
    expect(park).toBe(`G1 X0 Y0 Z${safeZ} F3000`);
    expect(safeZ).toBeGreaterThanOrEqual(topZ + 30 - 1e-6);
    expect(safeZ).toBeLessThanOrEqual(CUBEX_BED.height);
    expect(doc.stats.maxZ).toBeCloseTo(10, 3);
  });
});

function buildWithMaterial(materialId: MaterialId) {
  const material = CUBEX_MATERIALS.find((m) => m.id === materialId)!;
  const stl = parseStl(
    buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
  );
  const plan = sliceModel(stl, {
    layerHeight: 0.2,
    infillDensity: 0.2,
    wallCount: WALLS.count,
    extrusionWidth: EXTRUSION.extrusionWidth,
    infillAngleDeg: 45,
    solidTopBottomMm: WALLS.topBottomMm,
    supports: false,
    travelSpeedMmPerMin: 3000,
    bedWidth: CUBEX_BED.width,
    bedDepth: CUBEX_BED.depth,
    bedHeight: CUBEX_BED.height,
  });
  const doc = postProcessToBfb(plan, {
    layerHeight: 0.2,
    extrusionWidth: EXTRUSION.extrusionWidth,
    firstLayerTempC: material.firstLayerTempC,
    otherLayerTempC: material.otherLayerTempC,
    bedHeight: CUBEX_BED.height,
  });
  return { plan, doc, material, lines: doc.content.split("\r\n") };
}

describe("postProcessToBfb — temperaturas por material (PLA / PETG)", () => {
  const materials: MaterialId[] = ["pla", "petg"];

  for (const materialId of materials) {
    const material = CUBEX_MATERIALS.find((m) => m.id === materialId)!;
    const { doc, lines } = buildWithMaterial(materialId);
    const temps = lines.filter((l) => l.startsWith("M104 S"));

    it(`${material.label}: aquece a ${material.firstLayerTempC} °C na 1.ª camada e ${material.otherLayerTempC} °C nas demais`, () => {
      expect(temps[0]).toBe(`M104 S${material.firstLayerTempC}`);
      expect(lines).toContain(`M109 S${material.firstLayerTempC}`);
      expect(temps[1]).toBe(`M104 S${material.otherLayerTempC}`);
    });

    it(`${material.label}: não contém tags de cartucho ou DRM`, () => {
      expect(doc.content).not.toMatch(/\^MaterialCode/i);
      expect(doc.content).not.toMatch(/\^DRM/i);
      expect(doc.content).not.toMatch(/\^Cartridge/i);
    });

    it(`${material.label}: começa com ^Firmware:v1.07 e usa CRLF sem BOM`, () => {
      expect(lines[0]).toBe("^Firmware:v1.07");
      expect(doc.content.startsWith("^Firmware:v1.07\r\n")).toBe(true);
      expect(Array.from(doc.bytes.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
      expect(doc.content).toMatch(/^[\x20-\x7E\r\n]+$/);
      expect(doc.content.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
      expect(doc.content.endsWith("\r\n")).toBe(true);
    });

    it(`${material.label}: emite M108 S<rpm> antes de cada M101 e M103 antes de deslocamentos`, () => {
      const starts = lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => line.startsWith("M101"));
      expect(starts.length).toBeGreaterThan(0);
      for (const { index } of starts) {
        expect(lines[index - 1]).toMatch(/^M108 S\d+(\.\d+)?$/);
      }
      const m103BeforeMoves = lines.filter(
        (l, i) => l === "M103" && lines[i + 1]?.startsWith("G1"),
      );
      expect(m103BeforeMoves.length).toBeGreaterThan(0);
    });

    it(`${material.label}: emite deslocamentos sem extrusão (travel) a F3000`, () => {
      const travelMoves = lines.filter((l) => /^G1 /.test(l) && l.includes(" F3000"));
      expect(travelMoves.length).toBeGreaterThan(0);
    });

    it(`${material.label}: finaliza com M104 S0, M103, Z seguro e retorno X0 Y0`, () => {
      expect(temps[temps.length - 1]).toBe("M104 S0");
      const lastM103 = lines.lastIndexOf("M103");
      expect(lastM103).toBe(lines.length - 2);
      const moves = lines.filter((line) => line.startsWith("G1 "));
      const park = moves[moves.length - 1];
      expect(park).toMatch(/^G1 X0 Y0 Z\d+(\.\d+)? F3000$/);
    });
  }

  it("PLA: 205 °C / 195 °C", () => {
    const { lines } = buildWithMaterial("pla");
    const temps = lines.filter((l) => l.startsWith("M104 S"));
    expect(temps[0]).toBe("M104 S205");
    expect(temps[1]).toBe("M104 S195");
    expect(temps[temps.length - 1]).toBe("M104 S0");
  });

  it("PETG: 247 °C / 242 °C", () => {
    const { lines } = buildWithMaterial("petg");
    const temps = lines.filter((l) => l.startsWith("M104 S"));
    expect(temps[0]).toBe("M104 S247");
    expect(temps[1]).toBe("M104 S242");
    expect(temps[temps.length - 1]).toBe("M104 S0");
  });
});

function buildWithCustom(overrides: {
  firstLayerTempC?: number;
  secondLayerTempC?: number;
  otherLayerTempC?: number;
  firstLayerSpeedMmPerMin?: number;
  secondLayerSpeedMmPerMin?: number;
  otherLayerSpeedMmPerMin?: number;
  travelSpeedMmPerMin?: number;
  copies?: number;
}) {
  const stl = parseStl(
    buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
  );
  const plan = sliceModel(stl, {
    layerHeight: 0.2,
    infillDensity: 0.2,
    wallCount: WALLS.count,
    extrusionWidth: EXTRUSION.extrusionWidth,
    infillAngleDeg: 45,
    solidTopBottomMm: WALLS.topBottomMm,
    supports: false,
    travelSpeedMmPerMin: overrides.travelSpeedMmPerMin ?? 3000,
    firstLayerSpeedMmPerMin: overrides.firstLayerSpeedMmPerMin,
    secondLayerSpeedMmPerMin: overrides.secondLayerSpeedMmPerMin,
    otherLayerSpeedMmPerMin: overrides.otherLayerSpeedMmPerMin,
    copies: overrides.copies ?? 1,
    bedWidth: CUBEX_BED.width,
    bedDepth: CUBEX_BED.depth,
    bedHeight: CUBEX_BED.height,
  });
  const doc = postProcessToBfb(plan, {
    layerHeight: 0.2,
    extrusionWidth: EXTRUSION.extrusionWidth,
    firstLayerTempC: overrides.firstLayerTempC,
    secondLayerTempC: overrides.secondLayerTempC,
    otherLayerTempC: overrides.otherLayerTempC,
    bedHeight: CUBEX_BED.height,
  });
  return { plan, doc, lines: doc.content.split("\r\n") };
}

describe("postProcessToBfb — temperaturas e velocidades por faixa de camada", () => {
  it("aplica M104/M109 na 1.ª camada, M104 na 2.ª e M104 nas demais", () => {
    const { lines } = buildWithCustom({
      firstLayerTempC: 210,
      secondLayerTempC: 200,
      otherLayerTempC: 190,
    });
    const temps = lines.filter((l) => l.startsWith("M104 S"));
    expect(temps[0]).toBe("M104 S210");
    expect(temps[1]).toBe("M104 S200");
    expect(temps[2]).toBe("M104 S190");
    expect(lines).toContain("M109 S210");
  });

  it("usa F3000 nos deslocamentos (travel) por padrão", () => {
    const { lines } = buildWithCustom({});
    const travelMoves = lines.filter((l) => /^G1 /.test(l) && l.includes(" F3000"));
    expect(travelMoves.length).toBeGreaterThan(0);
  });

  it("respeita travelSpeedMmPerMin customizado nos deslocamentos", () => {
    const { lines } = buildWithCustom({ travelSpeedMmPerMin: 3600 });
    const travelMoves = lines.filter((l) => /^G1 /.test(l) && l.includes(" F3600"));
    expect(travelMoves.length).toBeGreaterThan(0);
  });

  it("mantém invariantes .bfb com temperaturas e velocidades customizadas", () => {
    const { doc, lines } = buildWithCustom({
      firstLayerTempC: 240,
      secondLayerTempC: 235,
      otherLayerTempC: 230,
      firstLayerSpeedMmPerMin: 1000,
      secondLayerSpeedMmPerMin: 1600,
      otherLayerSpeedMmPerMin: 2200,
      travelSpeedMmPerMin: 3000,
      copies: 4,
    });
    expect(lines[0]).toBe("^Firmware:v1.07");
    expect(doc.content.startsWith("^Firmware:v1.07\r\n")).toBe(true);
    expect(doc.content).not.toMatch(/\^MaterialCode/i);
    expect(doc.content).not.toMatch(/\^DRM/i);
    expect(doc.content).not.toMatch(/\^Cartridge/i);
    expect(Array.from(doc.bytes.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
    expect(doc.content).toMatch(/^[\x20-\x7E\r\n]+$/);
    expect(doc.content.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(doc.content.endsWith("\r\n")).toBe(true);
    const temps = lines.filter((l) => l.startsWith("M104 S"));
    expect(temps[temps.length - 1]).toBe("M104 S0");
    const lastM103 = lines.lastIndexOf("M103");
    expect(lastM103).toBe(lines.length - 2);
    const moves = lines.filter((line) => line.startsWith("G1 "));
    const park = moves[moves.length - 1];
    expect(park).toMatch(/^G1 X0 Y0 Z\d+(\.\d+)? F3000$/);
  });

  it("suporta grade de 1 a 12 cópias sem quebrar o pós-processador", () => {
    for (const copies of [1, 5, 12]) {
      const { doc, lines } = buildWithCustom({ copies });
      expect(doc.stats.layerCount).toBeGreaterThan(0);
      expect(lines[0]).toBe("^Firmware:v1.07");
      expect(doc.content.endsWith("\r\n")).toBe(true);
    }
  });
});

describe("progressão de velocidade por camada (1.ª lenta, 2.ª metade, demais normal)", () => {
  it("settingsFromProfile padroniza 600 / metade da normal / normal / travel 3000", () => {
    const standard = settingsFromProfile("standard", "pla");
    expect(standard.firstLayerSpeedMmPerMin).toBe(600);
    expect(standard.otherLayerSpeedMmPerMin).toBe(1800);
    expect(standard.secondLayerSpeedMmPerMin).toBe(900);
    expect(standard.travelSpeedMmPerMin).toBe(3000);

    const fast = settingsFromProfile("fast", "pla");
    expect(fast.firstLayerSpeedMmPerMin).toBe(600);
    expect(fast.otherLayerSpeedMmPerMin).toBe(2400);
    expect(fast.secondLayerSpeedMmPerMin).toBe(1200);

    const fine = settingsFromProfile("fine", "petg");
    expect(fine.firstLayerSpeedMmPerMin).toBe(600);
    expect(fine.otherLayerSpeedMmPerMin).toBe(1200);
    expect(fine.secondLayerSpeedMmPerMin).toBe(600);
  });

  it("settingsFromProfile define brim desativado por padrão com 8 mm", () => {
    const s = settingsFromProfile("standard", "petg");
    expect(s.brimEnabled).toBe(false);
    expect(s.brimWidthMm).toBe(8);
  });

  it("fatiador aplica velocidade da 1.ª, 2.ª e demais camadas + travel", () => {
    const { plan } = buildWithCustom({
      firstLayerSpeedMmPerMin: 800,
      secondLayerSpeedMmPerMin: 900,
      otherLayerSpeedMmPerMin: 1800,
      travelSpeedMmPerMin: 3000,
    });
    const extrudeFeeds = (li: number) =>
      new Set(
        plan.layers[li].moves
          .filter((m) => m.kind === "extrude")
          .map((m) => m.feed),
      );
    expect(extrudeFeeds(0)).toEqual(new Set([800]));
    expect(extrudeFeeds(1)).toEqual(new Set([900]));
    expect(extrudeFeeds(2)).toEqual(new Set([1800]));

    const travelFeeds = new Set(
      plan.layers[0].moves
        .filter((m) => m.kind === "travel")
        .map((m) => m.feed),
    );
    expect(travelFeeds).toEqual(new Set([3000]));
  });

  it(".bfb emite F da faixa de cada camada e F3000 nos deslocamentos", () => {
    const { lines } = buildWithCustom({
      firstLayerSpeedMmPerMin: 800,
      secondLayerSpeedMmPerMin: 900,
      otherLayerSpeedMmPerMin: 1800,
      travelSpeedMmPerMin: 3000,
    });
    const g1 = lines.filter((l) => l.startsWith("G1 "));
    expect(g1.some((l) => l.endsWith("F800"))).toBe(true);
    expect(g1.some((l) => l.endsWith("F900"))).toBe(true);
    expect(g1.some((l) => l.endsWith("F1800"))).toBe(true);
    expect(g1.some((l) => l.endsWith("F3000"))).toBe(true);
  });

  it("M108 acompanha proporcionalmente a velocidade da faixa", () => {
    const slow = buildWithCustom({
      firstLayerSpeedMmPerMin: 600,
      secondLayerSpeedMmPerMin: 600,
      otherLayerSpeedMmPerMin: 600,
    });
    const fast = buildWithCustom({
      firstLayerSpeedMmPerMin: 2400,
      secondLayerSpeedMmPerMin: 2400,
      otherLayerSpeedMmPerMin: 2400,
    });
    const firstRpm = (lines: string[]) => {
      const idx = lines.findIndex((l) => l === "M101");
      return Number(lines[idx - 1].slice(6));
    };
    expect(firstRpm(fast.lines)).toBeGreaterThan(firstRpm(slow.lines));
  });
});

describe("brim (borda de ancoragem)", () => {
  function sliceWithBrim(brimEnabled: boolean, brimWidthMm = 6) {
    const stl = parseStl(
      buildBinaryStl(boxTriangles({ min: [0, 0, 0], max: [20, 20, 10] })),
    );
    return sliceModel(stl, {
      layerHeight: 0.2,
      infillDensity: 0.2,
      wallCount: WALLS.count,
      extrusionWidth: EXTRUSION.extrusionWidth,
      infillAngleDeg: 45,
      solidTopBottomMm: WALLS.topBottomMm,
      supports: false,
      travelSpeedMmPerMin: 3000,
      firstLayerSpeedMmPerMin: 600,
      secondLayerSpeedMmPerMin: 900,
      otherLayerSpeedMmPerMin: 1800,
      brimEnabled,
      brimWidthMm,
      bedWidth: CUBEX_BED.width,
      bedDepth: CUBEX_BED.depth,
      bedHeight: CUBEX_BED.height,
    });
  }

  it("desativado não adiciona movimentos na 1.ª camada; ativado adiciona", () => {
    const without = sliceWithBrim(false);
    const withBrim = sliceWithBrim(true, 6);
    expect(withBrim.layers[0].moves.length).toBeGreaterThan(
      without.layers[0].moves.length,
    );
  });

  it("brim mais largo gera mais movimentos que brim estreito", () => {
    const narrow = sliceWithBrim(true, 2);
    const wide = sliceWithBrim(true, 10);
    expect(wide.layers[0].moves.length).toBeGreaterThan(
      narrow.layers[0].moves.length,
    );
  });

  it("mantém todos os movimentos dentro dos limites da mesa", () => {
    const plan = sliceWithBrim(true, 20);
    const halfW = CUBEX_BED.width / 2;
    const halfD = CUBEX_BED.depth / 2;
    for (const layer of plan.layers) {
      for (const m of layer.moves) {
        expect(m.x).toBeGreaterThanOrEqual(-halfW - 1e-6);
        expect(m.x).toBeLessThanOrEqual(halfW + 1e-6);
        expect(m.y).toBeGreaterThanOrEqual(-halfD - 1e-6);
        expect(m.y).toBeLessThanOrEqual(halfD + 1e-6);
      }
    }
  });

  it("gera .bfb válido com brim preservando as invariantes", () => {
    const plan = sliceWithBrim(true, 6);
    const doc = postProcessToBfb(plan, {
      layerHeight: 0.2,
      extrusionWidth: EXTRUSION.extrusionWidth,
      firstLayerTempC: 247,
      secondLayerTempC: 242,
      otherLayerTempC: 242,
      firstLayerSpeedMmPerMin: 600,
      secondLayerSpeedMmPerMin: 900,
      otherLayerSpeedMmPerMin: 1800,
      travelSpeedMmPerMin: 3000,
      bedHeight: CUBEX_BED.height,
    });
    const lines = doc.content.split("\r\n");
    expect(lines[0]).toBe("^Firmware:v1.07");
    expect(lines[1]).toBe("^Checksum: NO");
    expect(doc.content).not.toMatch(/\^MaterialCode/i);
    expect(doc.content).not.toMatch(/\^DRM/i);
    expect(doc.content).not.toMatch(/\^Cartridge/i);
    expect(Array.from(doc.bytes.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
    expect(doc.content.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(doc.content.endsWith("\r\n")).toBe(true);
    lines.forEach((l, i) => {
      if (l === "M101") expect(lines[i - 1]).toMatch(/^M108 S\d+(\.\d+)?$/);
    });
    expect(lines[lines.length - 2]).toBe("M103");
  });
});

describe("computeExtruderRpm", () => {
  it("cresce com o avanço e fica na faixa esperada do PLA", () => {
    const slow = computeExtruderRpm(1200, 0.2, 0.48);
    const fast = computeExtruderRpm(2400, 0.2, 0.48);

    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow);
    expect(fast / slow).toBeCloseTo(2, 1);
    expect(fast).toBeGreaterThan(20);
    expect(fast).toBeLessThan(60);
  });

  it("nunca devolve zero nem passa de 255", () => {
    expect(computeExtruderRpm(0, 0.2, 0.48)).toBeGreaterThanOrEqual(0.5);
    expect(computeExtruderRpm(100000, 0.2, 0.48)).toBe(255);
  });
});

describe("sanitizeBfbFileName", () => {
  it("remove acentos, espaços e troca a extensão", () => {
    expect(sanitizeBfbFileName("cubo calibração.stl")).toBe("cubo_calibracao.bfb");
    expect(sanitizeBfbFileName("PEÇA-FINAL.STL")).toBe("PECA-FINAL.bfb");
    expect(sanitizeBfbFileName("peça com furo (v2).stl")).toBe("peca_com_furo_v2.bfb");
  });

  it("limita o nome para caber no FAT32", () => {
    const name = sanitizeBfbFileName(`${"a".repeat(80)}.stl`);
    expect(name).toBe(`${"a".repeat(40)}.bfb`);
    expect(name.length).toBeLessThanOrEqual(44);
  });

  it("usa um nome padrão quando não sobra nada", () => {
    expect(sanitizeBfbFileName("")).toBe("prima3d.bfb");
    expect(sanitizeBfbFileName("ção.stl")).toBe("cao.bfb");
  });

  it("nunca devolve caracteres inválidos", () => {
    for (const input of ["a b\0c.stl", "ñandú.stl", "  .stl", "x/y\\z.stl"]) {
      const name = sanitizeBfbFileName(input);
      expect(name).toMatch(/^[A-Za-z0-9._-]+\.bfb$/);
    }
  });
});
