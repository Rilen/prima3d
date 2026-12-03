"use client";

import {
  PROFILES,
  WALLS,
  EXTRUSION,
  type SliceSettings,
} from "@/lib/bfb/cubex-profiles";

interface SliceConfigPanelProps {
  settings: SliceSettings;
  canConvert: boolean;
  busy: boolean;
  onSettingsChange: (settings: SliceSettings) => void;
  onConvert: () => void;
}

export default function SliceConfigPanel({
  settings,
  canConvert,
  busy,
  onSettingsChange,
  onConvert,
}: SliceConfigPanelProps) {
  const active = PROFILES.find((p) => p.id === settings.profileId);
  const supportsOptional = active?.supportsOptional ?? false;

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
        {PROFILES.map((profile) => {
          const selected = profile.id === settings.profileId;
          return (
            <button
              key={profile.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy}
              onClick={() =>
                onSettingsChange({
                  profileId: profile.id,
                  layerHeight: profile.layerHeight,
                  infillDensity: profile.infillDensity,
                  supports: false,
                })
              }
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
