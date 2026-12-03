# Arquitetura — Prima3D

## Visão geral

Prima3D é uma SPA serverless (Next.js App Router) que executa **todo o pipeline
de fatiamento no navegador**. O deploy na Vercel não precisa de funções com
binários nativos, filas ou armazenamento: o servidor entrega apenas os assets
estáticos e o HTML/JS da aplicação.

```text
┌──────────────────────────── navegador ────────────────────────────┐
│  StlDropzone        ModelViewer3D           SliceConfigPanel      │
│      │                   │                        │              │
│      ▼                   ▼                        ▼              │
│  parseStl()         three.js preview         SliceSettings       │
│      │                                            │              │
│      └──────────────► sliceModel() ◄──────────────┘              │
│                          │                                       │
│                          ▼                                       │
│                 postProcessToBfb()                               │
│                          │                                       │
│                          ▼                                       │
│              Blob(.bfb) → download (CRLF, ASCII)                 │
└──────────────────────────────────────────────────────────────────┘
```

## Stack

| Camada      | Tecnologia                                            |
| ----------- | ----------------------------------------------------- |
| Framework   | Next.js 15 (App Router), React 19, TypeScript estrito |
| Estilo      | Tailwind CSS v4, Light Mode                           |
| Preview 3D  | three.js vanilla + `STLLoader`-compatible geometry + `OrbitControls` |
| Fatiamento  | Engine planar própria em TypeScript (sem WASM)        |
| Pós-processo| `src/lib/bfb/cubex-postprocessor.ts`                  |
| Deploy      | Vercel (estático/funções Node mínimas)                |

A engine planar foi escrita em TypeScript puro em vez de WASM para eliminar
binários e manter o bundle pequeno e auditável. O custo é CPU no cliente, o que é
adequado para peças de uso didático.

## Módulos

### `src/lib/slicer/stl-slicer.ts`

1. **Parse STL** (`parseStl`)
   - Detecta binário por `84 + 50 × nTriângulos = tamanho`.
   - Aceita ASCII com regex de `vertex`.
   - Descartar triângulos não finitos; calcula `bounds`.

2. **Fatiamento** (`sliceModel`)
   - Buckets de triângulos por intervalo de camadas (evita varrer a malha toda).
   - Plano de corte no **meio** da camada; bico imprime em `(nível + 1) × altura`.
   - Interseção triângulo/plano com orientação pela normal horizontal.
   - Encadeamento por chaves quantizadas (0,001 mm), tolerante a segmentos
     invertidos, e simplificação de colineares.
   - **Aninhamento par/ímpar** define externos (CCW) e furos (CW), independente
     das normais do STL.
   - **Perímetros** por offset miter com limite de 4×; offsets inválidos
     (colapso ou inversão de orientação) são descartados.
   - **Preenchimento** por varredura (scanline) no referencial rotacionado,
     alternando 45°/135° por camada; espaçamento = largura / densidade.
   - **Topo/base sólidos**: as primeiras e últimas `solidTopBottomMm / altura`
     camadas usam espaçamento igual à largura de extrusão.
   - **Suporte**: máscaras rasterizadas de 1 mm por camada; overhangs
     (célula ocupada acima, vazia abaixo) propagados para baixo, removendo
     células ocupadas pelo modelo; linhas esparsas a cada 3 mm.
   - Saída: `SlicePlan` com `layers[].moves` (`travel`/`extrude`, feed mm/min)
     já em coordenadas de máquina (origem no centro da mesa).

3. **Estatísticas**: camadas, contornos, movimentos, comprimento extrudado,
   filamento em metros e tempo estimado.

### `src/lib/bfb/cubex-profiles.ts`

Constantes da máquina e perfis:

| Perfil                | Camada | Infill | Suporte          |
| --------------------- | ------ | ------ | ---------------- |
| PLA Rápido/Rascunho   | 0,25   | 15%    | não              |
| PLA Padrão (CNEC)     | 0,20   | 20%    | opcional         |
| PLA Alta Definição    | 0,15   | 25%    | opcional         |

Também define mesa (`230 × 270 × 240 mm`), bico 0,5 mm, largura efetiva 0,48 mm,
filamento 1,75 mm com compensação para extrusor calibrado em 1,70 mm, temperaturas
(205 °C / 195 °C) e velocidades.

### `src/lib/bfb/cubex-postprocessor.ts`

Traduz o plano para o dialeto BFB (ver `02-especificacao-bfb-cubex.md`). É a
única camada que emite `M101`, `M103`, `M104`, `M108` e o cabeçalho. Serializa
em ASCII/CRLF, sem BOM.

### Componentes

- `StlDropzone`: drag & drop, validação de extensão/tamanho (50 MB), acessível.
- `ModelViewer3D`: cena three.js, mesa em escala real, grade de 10 mm, luz,
  `OrbitControls`, descarte correto de geometria/materiais.
- `SliceConfigPanel`: seleção de perfil, toggle de suporte, resumo e ação.
- `ConversionStatus`: estados ocioso/processando/concluído/erro, métricas,
  aviso de excesso de volume e download.

## Desempenho

- Complexidade do corte: `O(Σ triângulos por camada) + O(área varrida)`.
- Uma peça de 50 mil triângulos e 300 camadas fatia em poucos segundos em um
  notebook moderno. O processamento é síncrono; a UI mostra o estado "Fatiando"
  antes do bloqueio (yield com `setTimeout`).
- O preview usa a mesma malha do fatiador, sem segunda leitura do arquivo.

## Segurança e privacidade

- Nenhum upload: o arquivo nunca sai do dispositivo.
- Sem execução de binários; nada de `child_process` ou downloads externos.
- Nome do arquivo saneado para FAT32 (`sanitizeBfbFileName`).

## Deploy na Vercel

1. Importar o repositório na Vercel.
2. Framework detectado: Next.js; build `npm run build`.
3. Nenhuma variável de ambiente necessária.

## Evoluções possíveis

- Fatiador em Web Worker para não bloquear a thread principal.
- Interface solúvel para suportes e brim/raft.
- Calibração assistida de `M108` (cubo de fluxo).
- Suporte a dois extrusores e filamento ABS.
