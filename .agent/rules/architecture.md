# Regras de arquitetura — Prima3D

## Fronteiras

- `src/lib/slicer/**` e `src/lib/bfb/**`: código puro, determinístico e sem DOM.
  Recebem `ArrayBuffer`/estruturas e devolvem dados ou `Uint8Array`.
- `src/components/**` e `src/app/page.tsx`: client components. Orquestram estado,
  leem arquivos e disparam download. Não implementam geometria.
- Nenhuma rota `src/app/api/**` deve ser criada para conversão: o requisito é
  processamento local no navegador e deploy serverless na Vercel.

## Fluxo canônico

```text
File -> ArrayBuffer
  -> parseStl()                (src/lib/slicer/stl-slicer.ts)
  -> sliceModel()              (contornos, perímetros, infill, suporte)
  -> postProcessToBfb()        (src/lib/bfb/cubex-postprocessor.ts)
  -> Uint8Array -> Blob -> download .bfb
```

Qualquer novo recurso de fatiamento entra no `SlicePlan` (movimentos `travel` /
`extrude` com feed). O pós-processador é a **única** camada que conhece o dialeto
BFB; não emita `M101`/`M108` a partir do fatiador.

## Invariantes do pós-processador

- Primeira linha exatamente `^Firmware:v1.07`.
- Nenhuma tag de cartucho/DRM no cabeçalho.
- Toda linha termina em `\r\n`; arquivo somente ASCII, sem BOM.
- `M108` é emitido antes de cada `M101` e recalculado quando o RPM muda ≥ 0,5.
- `M103` é emitido antes de qualquer deslocamento e no fim do arquivo.
- Temperaturas: 205 °C na primeira camada, 195 °C nas demais (PLA).
- Z sempre crescente; mesa em X/Y centrados e dentro de ±115/±135 mm.

## Testes e verificação

- `npm run typecheck` é obrigatório.
- `npm run build` é obrigatório antes de entregar.
- Ao alterar o fatiador, valide com um STL de cubo (sem furos) e um sólido oco
  (com furo), conferindo: número de contornos, ausência de extrusão dentro de
  furos, Z monotônico e arquivo sem BOM/CRLF.
