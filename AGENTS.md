# AGENTS.md — Prima3D

Instruções para agentes de IA e pessoas que mantêm este repositório.

## O que é

Prima3D é uma aplicação web (Next.js, App Router) da Faculdade CNEC que converte
modelos `.stl` em arquivos `.bfb` para a impressora **Cubify CubeX** (firmware
v1.07), sem cartucho com chip e sem depender de `CubeItMod.exe`.

Todo o processamento (parse STL, fatiamento, geração de suporte e pós-processamento
BFB) roda **no navegador**. Não há rota de API, upload de arquivo nem filesystem.

## Comandos

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # suíte Vitest (parser STL, fatiador e pós-processador BFB)
npm run test:watch # Vitest em modo watch durante o desenvolvimento
npm run typecheck  # tsc --noEmit
npm run build      # build de produção (Vercel)
```

Antes de concluir qualquer mudança no núcleo (`src/lib`), rode `npm test`,
`npm run typecheck` e `npm run build`. Para mudanças visuais, confira a página no
navegador. Nenhuma entrega é aceita com teste falhando — corrija a causa no
código em vez de afrouxar asserções.

## Mapa do projeto

```text
src/app/                 páginas e estilos globais
src/components/          UI client-side (dropzone, viewer 3D, painel, status)
src/lib/slicer/          parse STL + fatiador planar + suporte
src/lib/bfb/             perfis da CubeX + pós-processador BFB
tests/                   testes Vitest (helpers de malha + 2 suítes)
docs/                    arquitetura, especificação BFB e manual CNEC
.agent/rules/            regras de arquitetura para agentes
```

## Invariantes (não quebrar)

1. **Client-side:** nada de `fs`, `path`, bindings nativos ou binários Windows.
2. **Formato BFB:** ASCII, sem BOM, linhas `CRLF`, cabeçalho começando em
   `^Firmware:v1.07` e **sem** tags de cartucho (`^MaterialCode*`, `^DRM`).
3. **Dialeto:** temperatura por `M104`, extrusor por `M108 S<rpm>` + `M101`/`M103`,
   movimentos `G1 X.. Y.. Z.. F..`, origem no centro da mesa.
4. **Finalização segura:** `M104 S0`, `M103`, subir Z e ir para `X0 Y0`.
5. **Unidades:** milímetros, feed em mm/min, RPM em valor decimal.
6. **Tipos:** TypeScript estrito; não use `any` para contornar erros.

## Convenções

- Componentes interativos precisam de `"use client"`; `src/lib` deve permanecer
  puro (sem DOM, sem React) para poder ser testado em Node.
- Textos de UI e documentação em português (pt-BR), tom institucional.
- Interface somente Light Mode; paleta azul/slate do Tailwind.
- Prefira editar arquivos existentes a criar novos módulos.

## Limitações conhecidas

- Suporte é gerado por colunas verticais (máscara de 1 mm); não há interface
  solúvel nem suporte em árvore.
- `M108` usa uma constante de calibração do extrusor (`extruderMmPerRevolution`);
  ajuste com cubo de calibração se necessário.
- Sem controle de ventoinha, sem geração automática de `rafts/brims` e sem
  auto-orientação/auto-escala do modelo.
- O arquivo `.bfb` foi validado estruturalmente; a impressão física depende da
  calibração da máquina.
