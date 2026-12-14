# Especificação — formato BFB da Cubify CubeX (firmware v1.07)

Este documento descreve o dialeto gerado pelo Prima3D e as decisões de
compatibilidade. Ele substitui a dependência do `CubeItMod.exe` (Windows).

## 1. Estrutura do arquivo

- Extensão: `.bfb`
- Codificação: **ASCII** (subconjunto UTF-8), **sem BOM**
- Terminação de linha: **CRLF** (`\r\n`) em todas as linhas, inclusive a última
- Nome: curto e sem acentos (FAT32 do pendrive); o app saneia automaticamente

O leitor USB/FAT32 da CubeX é sensível a BOM e a finais de linha LF isolados.

## 2. Cabeçalho

```text
^Firmware:v1.07
^Checksum: NO
G21
G90
```

Regras:

- A **primeira linha** deve ser `^Firmware:v1.07`.
- Apenas `^Firmware` é estritamente necessária para a máquina carregar o
  programa; `^Checksum: NO` mantém o padrão de arquivos BFB originais.
- **Não** incluir tags de cartucho/DRM (`^MaterialCodeE1`, `^MaterialLengthE1`,
  `^MaterialCodeE2`, `^DRM`, `^Time`). A presença dessas tags faz o firmware
  exigir cartucho com chip em alguns cenários; removê-las é o que permite
  imprimir com filamento de terceiros.
- `G21` (milímetros) e `G90` (coordenadas absolutas) seguem o cabeçalho.

## 3. Comandos usados

| Comando              | Função no Prima3D                                            |
| -------------------- | ------------------------------------------------------------ |
| `M104 S<t>`          | Define a temperatura do bico (205 °C na 1ª camada, 195 °C depois) |
| `M109 S<t>`          | Define a temperatura e **aguarda** o aquecimento inicial     |
| `M108 S<rpm>`        | Velocidade do motor do extrusor em RPM (aceita decimal)      |
| `M101`               | Liga a extrusão (substitui o `E...` linear do G-code comum)  |
| `M103`               | Desliga a extrusão; usado em deslocamentos e no fim          |
| `G1 X Y Z F`         | Movimento linear absoluto em mm/min                          |
| `M104 S0`            | Desliga o aquecedor no fim do programa                       |

Não há `E` no arquivo: o volume é controlado por `M108` + `M101/M103`.

## 4. Cálculo do `M108`

O RPM é derivado da taxa volumétrica de extrusão:

```text
volume/min  = largura_extrusao × altura_camada × F(mm/min)
filamento   = volume/min ÷ (π × (1,75/2)²) × compensacao_fluxo
RPM         = filamento ÷ mm_por_unidade_de_RPM
```

Com os padrões do projeto:

- largura de extrusão: 0,48 mm (bico 0,5 mm)
- filamento nominal: 1,75 mm
- compensação de fluxo: `(1,75/1,70)² ≈ 1,0597`
- `extruderMmPerRevolution`: 2,5 (constante de calibração do trem do extrusor)

Exemplo (0,20 mm, 2400 mm/min): ≈ 40,7 RPM. Valores típicos ficam entre 20 e 50,
compatíveis com arquivos BFB de referência.

> A constante 2,5 é uma aproximação derivada de arquivos gerados pelo CubeItMod.
> Se a peça sair subextrudada, aumente-a; se sair com excesso de material,
> diminua. Faça um cubo de calibração antes de produções longas.

## 5. Sistema de coordenadas

- Origem lógica no **centro da mesa**: `X = 0, Y = 0`.
- Limites: `X ∈ [-115, 115]`, `Y ∈ [-135, 135]`, `Z ∈ [0, 240]` mm.
- Z cresce a cada camada; a primeira camada é impressa em `Z = altura_camada`.
  O Z da impressão é relativo à base do modelo, independentemente do Z gravado
  no STL (o plano de corte permanece nas coordenadas da malha).
- A exportação `.bfb` é recusada quando alguma camada ultrapassa a altura útil
  (`Z > 240 mm`); o modelo precisa ser reduzido ou reorientado antes de converter.
- O fatiador centraliza o modelo automaticamente em X/Y.

## 6. Sequência de impressão

```text
1. Cabeçalho + G21/G90
2. M104 S205 / M109 S205 (espera)
3. Para cada camada:
   M103
   G1 Z<z> F600
   [M104 S195 na 2ª camada]
   Para cada traço: G1 ... F... ; M108 S<rpm> ; M101 ; G1 ... (traço) ; M103
4. M104 S0 ; M103 ; G1 Z<seguro> F300 ; G1 X0 Y0 F4800 ; M103
```

Observações:

- `M108` é enviado antes de cada `M101` e recalculado se o RPM variar ≥ 0,5.
- `M103` antes de todo deslocamento evita "stringing" no bico.
- A subida final de Z afasta a mesa/peça do bico para remoção.

## 7. Validação automática do arquivo

O app garante (e os testes verificam):

- primeira linha `^Firmware:v1.07`;
- ausência de BOM;
- nenhum `\n` sem `\r` e nenhum `\r` solto;
- apenas caracteres ASCII imprimíveis;
- `M101` nunca excede `M103` (extrusão sempre desligada ao final);
- Z monotonicamente crescente;
- X/Y dentro dos limites da mesa;
- `M104 S0` e deslocamento para `X0 Y0` no fim.

## 8. Limitações

- Sem controle de ventoinha (`M106`), sem `M227`/`M542` (correntes e clamps) —
  a máquina usa os valores de fábrica.
- Sem compensação de nivelamento automático.
- Um único extrusor (T0).
- A velocidade real do motor do extrusor pode exigir ajuste fino caso a máquina
  esteja com extrusor recondicionado.

## 9. Referências

- RepRap Wiki — G-code: `M101`, `M103`, `M108`, `M109`
  (`https://reprap.org/wiki/G-code`)
- Relatos de arquivos BFB originais da CubeX v1.07 (cabeçalho `^Firmware:V1.07`
  e remoção das linhas de material para uso sem cartucho)
- Documentação técnica do projeto em `docs/01-arquitetura.md`
