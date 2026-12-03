"use client";

import { useCallback, useRef, useState } from "react";
import { isStlFileName } from "@/lib/slicer/stl-slicer";

const MAX_BYTES = 50 * 1024 * 1024;

interface StlDropzoneProps {
  fileName: string | null;
  onFile: (file: File) => void;
  disabled?: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StlDropzone({
  fileName,
  onFile,
  disabled = false,
}: StlDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<number | null>(null);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      setError(null);
      const file = files?.[0];
      if (!file) return;
      if (!isStlFileName(file.name)) {
        setError("Formato inválido. Envie um arquivo .stl (binário ou ASCII).");
        return;
      }
      if (file.size === 0) {
        setError("O arquivo está vazio.");
        return;
      }
      if (file.size > MAX_BYTES) {
        setError("Arquivo maior que 50 MB. Reduza a malha antes de enviar.");
        return;
      }
      setSize(file.size);
      onFile(file);
    },
    [onFile],
  );

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Selecionar arquivo STL"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handleFiles(e.dataTransfer.files);
        }}
        className={[
          "group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
          dragging
            ? "border-blue-500 bg-blue-50"
            : "border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50",
          disabled ? "cursor-not-allowed opacity-60" : "",
        ].join(" ")}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 16V4" />
            <path d="m7 9 5-5 5 5" />
            <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </svg>
        </div>

        {fileName ? (
          <>
            <p className="text-sm font-semibold text-slate-900">{fileName}</p>
            <p className="text-xs text-slate-500">
              {size ? `${formatSize(size)} · ` : ""}clique ou arraste para
              substituir
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-slate-900">
              Arraste seu modelo .stl aqui
            </p>
            <p className="text-xs text-slate-500">
              ou clique para selecionar · até 50 MB
            </p>
          </>
        )}

        <input
          ref={inputRef}
          type="file"
          accept=".stl,model/stl,application/sla"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
