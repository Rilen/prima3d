"use client";

import { useCallback, useState } from "react";
import StlDropzone from "@/components/StlDropzone";
import ModelViewer3D from "@/components/ModelViewer3D";
import SliceConfigPanel from "@/components/SliceConfigPanel";
import ConversionStatus, {
  type ConversionState,
} from "@/components/ConversionStatus";
import {
  parseStl,
  sliceModel,
  type ParsedStl,
  type SlicePlan,
} from "@/lib/slicer/stl-slicer";
import {
  postProcessToBfb,
  sanitizeBfbFileName,
  type BfbDocument,
} from "@/lib/bfb/cubex-postprocessor";
import {
  CUBEX_BED,
  CUBEX_MATERIALS,
  EXTRUSION,
  WALLS,
  settingsFromProfile,
  type SliceSettings,
  type MaterialId,
} from "@/lib/bfb/cubex-profiles";

export default function Home() {
  const [stl, setStl] = useState<ParsedStl | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [settings, setSettings] = useState<SliceSettings>(() =>
    settingsFromProfile("standard"),
  );
  const [state, setState] = useState<ConversionState>("idle");
  const [plan, setPlan] = useState<SlicePlan | null>(null);
  const [bfb, setBfb] = useState<BfbDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setPlan(null);
    setBfb(null);
    setState("idle");
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseStl(buffer);
      setStl(parsed);
      setFileName(file.name);
    } catch (e) {
      setStl(null);
      setFileName(file.name);
      setState("error");
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível ler o arquivo STL.",
      );
    }
  }, []);

  const handleSettings = useCallback((next: SliceSettings) => {
    setSettings(next);
    setBfb(null);
    setPlan(null);
    setState("idle");
    setError(null);
  }, []);

  const handleSelectMaterial = useCallback(
    (materialId: MaterialId) => {
      const material = CUBEX_MATERIALS.find((m) => m.id === materialId);
      if (!material) return;
      setSettings((prev) => {
        const defaults = settingsFromProfile(prev.profileId, materialId);
        return {
          ...prev,
          materialId: material.id,
          firstLayerTempC: material.firstLayerTempC,
          secondLayerTempC: material.secondLayerTempC,
          otherLayerTempC: material.otherLayerTempC,
          firstLayerSpeedMmPerMin: defaults.firstLayerSpeedMmPerMin,
          secondLayerSpeedMmPerMin: defaults.secondLayerSpeedMmPerMin,
          otherLayerSpeedMmPerMin: defaults.otherLayerSpeedMmPerMin,
        };
      });
      setBfb(null);
      setPlan(null);
      setState("idle");
      setError(null);
    },
    [],
  );

  const handleConvert = useCallback(async () => {
    if (!stl) return;
    setBusy(true);
    setError(null);
    setBfb(null);
    setPlan(null);
    setState("working");

    // Deixa o navegador pintar o estado antes do processamento síncrono.
    await new Promise((resolve) => setTimeout(resolve, 40));

    try {
      const sliced = sliceModel(stl, {
        layerHeight: settings.layerHeight,
        infillDensity: settings.infillDensity,
        wallCount: WALLS.count,
        extrusionWidth: EXTRUSION.extrusionWidth,
        infillAngleDeg: 45,
        solidTopBottomMm: WALLS.topBottomMm,
        supports: settings.supports,
        copies: settings.copies,
        travelSpeedMmPerMin: settings.travelSpeedMmPerMin,
        firstLayerSpeedMmPerMin: settings.firstLayerSpeedMmPerMin,
        secondLayerSpeedMmPerMin: settings.secondLayerSpeedMmPerMin,
        otherLayerSpeedMmPerMin: settings.otherLayerSpeedMmPerMin,
        brimEnabled: settings.brimEnabled,
        brimWidthMm: settings.brimWidthMm,
        bedWidth: CUBEX_BED.width,
        bedDepth: CUBEX_BED.depth,
        bedHeight: CUBEX_BED.height,
      });

      const doc = postProcessToBfb(sliced, {
        layerHeight: settings.layerHeight,
        extrusionWidth: EXTRUSION.extrusionWidth,
        firstLayerTempC: settings.firstLayerTempC,
        secondLayerTempC: settings.secondLayerTempC,
        otherLayerTempC: settings.otherLayerTempC,
        firstLayerSpeedMmPerMin: settings.firstLayerSpeedMmPerMin,
        secondLayerSpeedMmPerMin: settings.secondLayerSpeedMmPerMin,
        otherLayerSpeedMmPerMin: settings.otherLayerSpeedMmPerMin,
        travelSpeedMmPerMin: settings.travelSpeedMmPerMin,
        bedHeight: CUBEX_BED.height,
      });

      setPlan(sliced);
      setBfb(doc);
      setState("done");
    } catch (e) {
      setState("error");
      setError(
        e instanceof Error ? e.message : "Erro inesperado ao converter o STL.",
      );
    } finally {
      setBusy(false);
    }
  }, [stl, settings]);

  const handleDownload = useCallback(() => {
    if (!bfb) return;
    const blob = new Blob([new Uint8Array(bfb.bytes)], {
      type: "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeBfbFileName(fileName ?? "prima3d.stl");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, [bfb, fileName]);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m12 2 8.5 4.9v9.8L12 21.6 3.5 16.7V6.9L12 2Z" />
                <path d="m3.5 6.9 8.5 5 8.5-5" />
                <path d="M12 11.9v9.7" />
              </svg>
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight text-slate-900">
                Prima3D
              </p>
              <p className="text-[11px] text-slate-500">
                Conversor STL → BFB · Cubify CubeX
              </p>
            </div>
          </div>
          <span className="hidden rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-500 sm:inline">
            Faculdade CNEC · Firmware v1.07
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <section className="mb-8 max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-100">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
            Sem cartucho com chip · sem CubeItMod
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Do STL ao <span className="text-blue-600">.bfb</span> pronto para a
            CubeX
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Envie o modelo 3D, confira a peça na mesa virtual e baixe o arquivo
            no dialeto BFB da Cubify CubeX. Todo o fatiamento acontece no
            navegador — nenhum arquivo é enviado a servidores.
          </p>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <StepHeader
                step="01"
                title="Modelo 3D"
                hint="Arquivo .stl binário ou ASCII"
              />
              <StlDropzone
                fileName={fileName}
                onFile={handleFile}
                disabled={busy}
              />
              {stl && (
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <Chip>{stl.format === "binary" ? "STL binário" : "STL ASCII"}</Chip>
                  <Chip>{stl.triangleCount.toLocaleString("pt-BR")} triângulos</Chip>
                  <Chip>
                    {(stl.bounds.max.x - stl.bounds.min.x).toFixed(1)} ×{" "}
                    {(stl.bounds.max.y - stl.bounds.min.y).toFixed(1)} ×{" "}
                    {(stl.bounds.max.z - stl.bounds.min.z).toFixed(1)} mm
                  </Chip>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <StepHeader
                step="02"
                title="Pré-visualização"
                hint="Orbitar, aproximar e conferir a escala"
              />
              <ModelViewer3D stl={stl} copies={settings.copies} />
            </section>
          </div>

          <aside className="space-y-6">
            <div>
              <StepHeader
                step="03"
                title="Configurar e converter"
                hint="Perfis calibrados para PLA na CubeX"
              />
              <SliceConfigPanel
                settings={settings}
                modelSize={
                  stl
                    ? {
                        width: stl.bounds.max.x - stl.bounds.min.x,
                        depth: stl.bounds.max.y - stl.bounds.min.y,
                      }
                    : null
                }
                canConvert={Boolean(stl)}
                busy={busy}
                onSettingsChange={handleSettings}
                onSelectMaterial={handleSelectMaterial}
                onConvert={handleConvert}
              />
            </div>

            <ConversionStatus
              state={state}
              plan={plan}
              bfb={bfb}
              error={error}
              onDownload={handleDownload}
            />

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Antes de imprimir
              </h3>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-600">
                <li>· Nivele a mesa e aplique adesivo líquido.</li>
                <li>· Pendrive em FAT32, arquivo .bfb na raiz.</li>
                <li>
                  · Bico {EXTRUSION.nozzleDiameter} mm · PLA {EXTRUSION.filamentNominal} mm
                  (extrusor calibrado em {EXTRUSION.filamentCalibrated} mm).
                </li>
                <li>
                  · Temperaturas: {settings.firstLayerTempC} °C na 1ª camada,{" "}
                  {settings.otherLayerTempC} °C nas demais.
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 text-[11px] text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Prima3D · Faculdade CNEC · Uso educacional</p>
          <p>
            Cubify CubeX · volume {CUBEX_BED.width} × {CUBEX_BED.depth} ×{" "}
            {CUBEX_BED.height} mm
          </p>
        </div>
      </footer>
    </div>
  );
}

function StepHeader({
  step,
  title,
  hint,
}: {
  step: string;
  title: string;
  hint: string;
}) {
  return (
    <div className="mb-4 flex items-baseline gap-3">
      <span className="text-[11px] font-semibold tabular-nums text-blue-600">
        {step}
      </span>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-slate-900">
          {title}
        </h2>
        <p className="text-[11px] text-slate-500">{hint}</p>
      </div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-600">
      {children}
    </span>
  );
}
