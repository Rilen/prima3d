"use client";

import type { SlicePlan } from "@/lib/slicer/stl-slicer";
import type { BfbDocument } from "@/lib/bfb/cubex-postprocessor";

export type ConversionState = "idle" | "working" | "done" | "error";

interface ConversionStatusProps {
  state: ConversionState;
  plan: SlicePlan | null;
  bfb: BfbDocument | null;
  error: string | null;
  onDownload: () => void;
}

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds / 60);
  if (total < 1) return "< 1 min";
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${total % 60} min`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ConversionStatus({
  state,
  plan,
  bfb,
  error,
  onDownload,
}: ConversionStatusProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold tracking-tight text-slate-900">
        Resultado
      </h2>

      {state === "idle" && (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center">
          <p className="text-xs font-medium text-slate-600">
            Nenhuma conversão ainda
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            Envie o STL, escolha o perfil e clique em
            <br />
            “Converter para .bfb”.
          </p>
        </div>
      )}

      {state === "working" && (
        <div className="flex items-center gap-3 rounded-xl bg-blue-50 px-4 py-4">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
          <div>
            <p className="text-xs font-semibold text-blue-900">
              Fatiando a malha...
            </p>
            <p className="text-[11px] text-blue-700/70">
              Isso pode levar alguns segundos em peças densas.
            </p>
          </div>
        </div>
      )}

      {state === "error" && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3"
        >
          <p className="text-xs font-semibold text-red-800">
            Não foi possível converter
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-red-700">
            {error ?? "Erro inesperado durante o fatiamento."}
          </p>
        </div>
      )}

      {state === "done" && plan && bfb && (
        <div>
          {!plan.model.fitsBed && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800"
            >
              <strong className="font-semibold">Atenção:</strong> a peça excede o
              volume da CubeX
              {plan.model.overflowX > 0 &&
                ` · X +${plan.model.overflowX.toFixed(0)} mm`}
              {plan.model.overflowY > 0 &&
                ` · Y +${plan.model.overflowY.toFixed(0)} mm`}
              {plan.model.overflowZ > 0 &&
                ` · Z +${plan.model.overflowZ.toFixed(0)} mm`}
              . Reduza ou reposicione antes de imprimir.
            </div>
          )}

          <dl className="grid grid-cols-2 gap-2">
            <Stat label="Camadas" value={`${plan.stats.layerCount}`} />
            <Stat
              label="Tempo estimado"
              value={formatTime(bfb.stats.estimatedSeconds)}
            />
            <Stat
              label="Filamento"
              value={`${bfb.stats.filamentMeters.toFixed(2)} m`}
            />
            <Stat label="Arquivo" value={formatBytes(bfb.stats.bytes)} />
            <Stat
              label="Dimensões"
              value={`${plan.model.width.toFixed(0)} × ${plan.model.depth.toFixed(0)} × ${plan.model.height.toFixed(0)} mm`}
            />
            <Stat label="Linhas BFB" value={`${bfb.stats.lines}`} />
          </dl>

          <button
            type="button"
            onClick={onDownload}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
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
              <path d="M12 4v12" />
              <path d="m7 11 5 5 5-5" />
              <path d="M4 20h16" />
            </svg>
            Baixar arquivo .bfb
          </button>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            Salve em um pendrive FAT32 na raiz. Na CubeX, selecione o arquivo
            pelo painel e imprima sem cartucho com chip (firmware v1.07).
          </p>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 text-xs font-semibold text-slate-800">{value}</dd>
    </div>
  );
}
