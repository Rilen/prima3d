"use client";

import {
  CUBEX_BED,
  CUBEX_MATERIALS,
  PRINT_PROFILES,
  WALLS,
  EXTRUSION,
  TEMP_LIMITS,
  SPEED_LIMITS,
  BRIM_LIMITS,
  clampTempC,
  clampSpeedMmPerMin,
  clampBrimWidthMm,
  settingsFromProfile,
  type SliceSettings,
  type MaterialId,
} from "@/lib/bfb/cubex-profiles";
import { MAX_COPIES, layoutCopies } from "@/lib/slicer/stl-slicer";

const COPY_PRESETS = [1, 2, 4, 6, 9, 12] as const;

interface SliceConfigPanelProps {
  settings: SliceSettings;
  modelSize: { width: number; depth: number } | null;
  canConvert: boolean;
  busy: boolean;
  onSettingsChange: (settings: SliceSettings) => void;
  onSelectMaterial: (materialId: MaterialId) => void;
  onConvert: () => void;
}

export default function SliceConfigPanel({
  settings,
  modelSize,
  canConvert,
  busy,
  onSettingsChange,
  onSelectMaterial,
  onConvert,
}: SliceConfigPanelProps) {
  const active = PRINT_PROFILES.find((p) => p.id === settings.profileId);
  const supportsOptional = active?.supportsOptional ?? false;

  const arrangement =
    modelSize && settings.copies > 1
      ? layoutCopies({
          copies: settings.copies,
          width: modelSize.width,
          depth: modelSize.depth,
          bedWidth: CUBEX_BED.width,
          bedDepth: CUBEX_BED.depth,
        })
      : null;

  const footprint = arrangement
    ? { width: arrangement.totalWidth, depth: arrangement.totalDepth }
    : modelSize;
  const brimActive = settings.brimEnabled && settings.brimWidthMm > 0;
  const brimFootprint = footprint
    ? {
        width: footprint.width + (brimActive ? 2 * settings.brimWidthMm : 0),
        depth: footprint.depth + (brimActive ? 2 * settings.brimWidthMm : 0),
      }
    : null;
  const brimOverflow = brimFootprint
    ? brimFootprint.width > CUBEX_BED.width ||
      brimFootprint.depth > CUBEX_BED.depth
    : false;
  const brimNearLimit =
    brimFootprint && !brimOverflow
      ? brimFootprint.width > CUBEX_BED.width * 0.95 ||
        brimFootprint.depth > CUBEX_BED.depth * 0.95
      : false;

  const changeCopies = (value: number) => {
    const copies = Math.min(MAX_COPIES, Math.max(1, Math.round(value)));
    if (copies === settings.copies) return;
    onSettingsChange({ ...settings, copies });
  };

  const inputClass = (busy: boolean) =>
    [
      "w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900",
      "focus:ring-1 focus:ring-blue-500",
      busy ? "disabled:opacity-50 disabled:cursor-not-allowed" : "",
    ].join(" ");

  function FieldRow({
    label,
    temp,
    speed,
    onTempChange,
    onSpeedChange,
    busy,
    travelOnly,
  }: {
    label: string;
    temp: number | null;
    speed: number;
    onTempChange: (v: number) => void;
    onSpeedChange: (v: number) => void;
    busy: boolean;
    travelOnly?: boolean;
  }) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-semibold text-slate-600">{label}</span>
        <div className="grid grid-cols-2 gap-2">
          {!travelOnly && (
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                Temp (°C)
              </label>
              <input
                type="number"
                min={TEMP_LIMITS.minC}
                max={TEMP_LIMITS.maxC}
                value={temp ?? 0}
                onChange={(e) => {
                  const v = clampTempC(Number(e.target.value));
                  onTempChange(v);
                }}
                className={inputClass(busy)}
                disabled={busy}
              />
            </div>
          )}
          <div>
            <label className="block text-[10px] text-slate-500 mb-0.5">
              Vel (mm/min)
            </label>
            <input
              type="number"
              min={SPEED_LIMITS.minMmPerMin}
              max={SPEED_LIMITS.maxMmPerMin}
              value={speed}
              onChange={(e) => {
                const v = clampSpeedMmPerMin(Number(e.target.value));
                onSpeedChange(v);
              }}
              className={inputClass(busy)}
              disabled={busy}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-slate-900">
          Perfil de impressão
        </h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
          PLA · CubeX
        </span>
      </div>

      <div className="space-y-2" role="radiogroup" aria-label="Perfil de impressão">
        {PRINT_PROFILES.map((profile) => {
          const selected = profile.id === settings.profileId;
          return (
            <button
              key={profile.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy}
              onClick={() => {
                const next = settingsFromProfile(
                  profile.id,
                  settings.materialId,
                );
                onSettingsChange({
                  ...next,
                  copies: settings.copies,
                  supports: profile.supportsOptional ? settings.supports : false,
                });
              }}
              className={[
                "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                selected
                  ? "border-blue-500 bg-blue-50/60 ring-1 ring-blue-500/20"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                busy ? "cursor-not-allowed opacity-60" : "",
              ].join(" ")}
            >
              <span
                className={[
                  "mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                  selected ? "border-blue-600" : "border-slate-300",
                ].join(" ")}
                aria-hidden="true"
              >
                {selected && (
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">
                  {profile.label}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                  {profile.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3">
        <div className="space-y-2" role="radiogroup" aria-label="Material do filamento">
          {CUBEX_MATERIALS.map((material) => {
            const selected = settings.materialId === material.id;
            return (
              <button
                key={material.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={busy}
                onClick={() => onSelectMaterial(material.id)}
                className={[
                  "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                  selected
                    ? "border-blue-500 bg-blue-50/60 ring-1 ring-blue-500/20"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                  busy ? "cursor-not-allowed opacity-60" : "",
                ].join(" ")}
              >
                <span
                  className={[
                    "mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                    selected ? "border-blue-600" : "border-slate-300",
                  ].join(" ")}
                  aria-hidden="true"
                >
                  {selected && (
                    <span className="h-2 w-2 rounded-full bg-blue-600" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900">
                    {material.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                    1.ª camada {material.firstLayerTempC} °C · demais {material.otherLayerTempC} °C
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Temperaturas e velocidades por camada
          </span>
          {settings.firstLayerTempC > TEMP_LIMITS.alertC || settings.secondLayerTempC > TEMP_LIMITS.alertC || settings.otherLayerTempC > TEMP_LIMITS.alertC ? (
            <span className="text-[10px] font-medium text-orange-600">
              Acima de {TEMP_LIMITS.alertC} °C pode disparar Code: 13
            </span>
          ) : null}
        </div>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <FieldRow
              label="1.ª camada"
              temp={settings.firstLayerTempC}
              speed={settings.firstLayerSpeedMmPerMin}
              onTempChange={(v) =>
                onSettingsChange({ ...settings, firstLayerTempC: v })
              }
              onSpeedChange={(v) =>
                onSettingsChange({
                  ...settings,
                  firstLayerSpeedMmPerMin: v,
                })
              }
              busy={busy}
            />
            <FieldRow
              label="2.ª camada"
              temp={settings.secondLayerTempC}
              speed={settings.secondLayerSpeedMmPerMin}
              onTempChange={(v) =>
                onSettingsChange({ ...settings, secondLayerTempC: v })
              }
              onSpeedChange={(v) =>
                onSettingsChange({
                  ...settings,
                  secondLayerSpeedMmPerMin: v,
                })
              }
              busy={busy}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FieldRow
              label="Demais camadas"
              temp={settings.otherLayerTempC}
              speed={settings.otherLayerSpeedMmPerMin}
              onTempChange={(v) =>
                onSettingsChange({ ...settings, otherLayerTempC: v })
              }
              onSpeedChange={(v) =>
                onSettingsChange({
                  ...settings,
                  otherLayerSpeedMmPerMin: v,
                })
              }
              busy={busy}
            />
            <FieldRow
              label="Deslocamento"
              temp={null}
              speed={settings.travelSpeedMmPerMin}
              onTempChange={() => {}}
              onSpeedChange={(v) =>
                onSettingsChange({ ...settings, travelSpeedMmPerMin: v })
              }
              busy={busy}
              travelOnly
            />
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span>
            <span className="block text-xs font-semibold text-slate-700">
              Borda de ancoragem (Brim)
            </span>
            <span className="block text-[11px] text-slate-500">
              Linhas extras ao redor da base na 1.ª camada
            </span>
          </span>
          <input
            type="checkbox"
            className="h-4 w-4 accent-blue-600"
            checked={settings.brimEnabled}
            disabled={busy}
            onChange={(e) =>
              onSettingsChange({ ...settings, brimEnabled: e.target.checked })
            }
          />
        </label>
        <div className="mt-3">
          <label className="block text-[10px] text-slate-500 mb-0.5">
            Largura do brim (mm)
          </label>
          <input
            type="number"
            min={BRIM_LIMITS.minMm}
            max={BRIM_LIMITS.maxMm}
            value={settings.brimWidthMm}
            disabled={busy || !settings.brimEnabled}
            onChange={(e) => {
              const v = clampBrimWidthMm(Number(e.target.value));
              onSettingsChange({ ...settings, brimWidthMm: v });
            }}
            className={inputClass(busy || !settings.brimEnabled)}
          />
        </div>
        {brimActive && (brimOverflow || brimNearLimit) && (
          <p
            className={[
              "mt-2 text-[10px] font-medium",
              brimOverflow ? "text-red-600" : "text-orange-600",
            ].join(" ")}
          >
            {brimOverflow
              ? `Brim ultrapassa a mesa útil (${CUBEX_BED.width} × ${CUBEX_BED.depth} mm) — reduza a largura.`
              : `Brim próximo do limite da mesa (${CUBEX_BED.width} × ${CUBEX_BED.depth} mm).`}
          </p>
        )}
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3">
        <label
          className={[
            "flex items-center justify-between gap-3",
            supportsOptional && !busy ? "cursor-pointer" : "cursor-default",
          ].join(" ")}
        >
          <span>
            <span className="block text-xs font-semibold text-slate-700">
              Gerar suporte
            </span>
            <span className="block text-[11px] text-slate-500">
              {supportsOptional
                ? "Colunas sob saliências com mais de 45°"
                : "Indisponível no perfil de rascunho"}
            </span>
          </span>
          <input
            type="checkbox"
            className="h-4 w-4 accent-blue-600"
            checked={settings.supports}
            disabled={!supportsOptional || busy}
            onChange={(e) =>
              onSettingsChange({ ...settings, supports: e.target.checked })
            }
          />
        </label>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3">
        <div className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-xs font-semibold text-slate-700">
              Quantidade de cópias
            </span>
            <span className="block text-[11px] text-slate-500">
              Grade automática · 1 a {MAX_COPIES} peças
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Diminuir cópias"
              onClick={() => changeCopies(settings.copies - 1)}
              disabled={busy || settings.copies <= 1}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              −
            </button>
            <span className="w-6 text-center text-sm font-semibold tabular-nums text-slate-900">
              {settings.copies}
            </span>
            <button
              type="button"
              aria-label="Aumentar cópias"
              onClick={() => changeCopies(settings.copies + 1)}
              disabled={busy || settings.copies >= MAX_COPIES}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-1">
          {COPY_PRESETS.map((value) => {
            const selected = settings.copies === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => changeCopies(value)}
                className={[
                  "min-w-8 rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums transition",
                  selected
                    ? "border-blue-500 bg-white text-blue-700 ring-1 ring-blue-500/20"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100",
                  busy ? "cursor-not-allowed opacity-60" : "",
                ].join(" ")}
              >
                {value}
              </button>
            );
          })}
        </div>

        {settings.copies > 1 && (
          <p className="mt-2 text-[11px] text-slate-500">
            {arrangement
              ? `Grade ${arrangement.cols} × ${arrangement.rows} · ${settings.copies} peças · ${arrangement.totalWidth.toFixed(0)} × ${arrangement.totalDepth.toFixed(0)} mm na mesa`
              : `${settings.copies} peças em grade automática`}
          </p>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500">Camada</dt>
          <dd className="font-medium text-slate-800">
            {settings.layerHeight.toFixed(2)} mm
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500">Preenchimento</dt>
          <dd className="font-medium text-slate-800">
            {Math.round(settings.infillDensity * 100)}%
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500">Paredes</dt>
          <dd className="font-medium text-slate-800">{WALLS.count}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500">Bico</dt>
          <dd className="font-medium text-slate-800">
            {EXTRUSION.nozzleDiameter.toFixed(1)} mm
          </dd>
        </div>
      </dl>

      <button
        type="button"
        onClick={onConvert}
        disabled={!canConvert || busy}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        {busy ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            Fatiando e convertendo...
          </>
        ) : (
          <>
            Converter para .bfb
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </>
        )}
      </button>

      <p className="mt-3 text-center text-[11px] text-slate-400">
        Fatiamento e conversão executados no seu navegador
      </p>
    </section>
  );
}
