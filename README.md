# Prima3D

Conversor **STL → .bfb** para a impressora **Cubify CubeX** (firmware v1.07) da
Faculdade CNEC. Roda 100% no navegador, sem cartucho com chip e sem
`CubeItMod.exe`.

- Fatiador planar próprio em TypeScript (perfis de camada, perímetros,
  preenchimento, topo/base sólidos e suporte opcional).
- Pós-processador do dialeto BFB: `^Firmware:v1.07`, `M104`, `M108`, `M101/M103`,
  `G1`, finalização segura, **CRLF sem BOM**.
- Pré-visualização 3D com three.js na escala real da mesa (230 × 270 mm).
- Deploy serverless na Vercel; nenhum arquivo é enviado a servidores.

## Rodar localmente

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
```

## Perfis

| Perfil                  | Camada | Preenchimento | Suporte  |
| ----------------------- | ------ | ------------- | -------- |
| PLA Rápido / Rascunho   | 0,25   | 15%           | não      |
| PLA Padrão (CNEC)       | 0,20   | 20%           | opcional |
| PLA Alta Definição      | 0,15   | 25%           | opcional |

Máquina: bico 0,5 mm, PLA 1,75 mm (extrusor calibrado em 1,70 mm, com
compensação de fluxo), mesa sem aquecimento ativo + adesivo líquido.

## Estrutura

```text
src/app/          layout, página e estilos
src/components/   dropzone, viewer 3D, painel de perfis, status
src/lib/slicer/   parse STL + fatiador planar + suporte
src/lib/bfb/      perfis CubeX + pós-processador BFB
docs/             arquitetura, especificação BFB e manual CNEC
```

## Documentação

- [Arquitetura](docs/01-arquitetura.md)
- [Especificação BFB da CubeX](docs/02-especificacao-bfb-cubex.md)
- [Manual de operação CNEC](docs/03-guia-operacao-cnec.md)

## Licença e uso

Projeto educacional da Faculdade CNEC. O arquivo gerado é validado
estruturalmente; a qualidade da impressão depende da calibração da máquina.
