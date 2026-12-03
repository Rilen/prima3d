# Manual de operação — Prima3D na Faculdade CNEC

Público-alvo: alunos e professores que vão imprimir na **Cubify CubeX** do
laboratório.

## 1. Antes de começar

- Modelo em `.stl` (binário ou ASCII), em **milímetros**.
- Peça dentro do volume útil: **230 × 270 × 240 mm** (X × Y × Z).
- Malha fechada (sem buracos) e com espessura mínima de ~1 mm.
- PLA 1,75 mm disponível no laboratório e mesa limpa.

O Prima3D **não altera a escala nem orienta a peça automaticamente**. Confira as
dimensões exibidas após o upload.

## 2. Converter o arquivo

1. Abra o Prima3D no navegador (Chrome, Edge ou Firefox atualizados).
2. Arraste o `.stl` para a área de upload (ou clique para selecionar).
3. Confira a pré-visualização:
   - arraste para girar;
   - use a roda do mouse para aproximar;
   - a grade representa a mesa real (230 × 270 mm, células de 10 mm).
4. Escolha o perfil:

   | Perfil                    | Quando usar                                    |
   | ------------------------- | ---------------------------------------------- |
   | PLA Rápido / Rascunho     | testes de encaixe e protótipos rápidos         |
   | PLA Padrão (Recomendado)  | peças de aula, maquetes e trabalhos finais     |
   | PLA Alta Definição        | detalhes finos, texto e superfícies visíveis   |

5. Ative **Gerar suporte** apenas se houver saliências acentuadas (mais de 45°)
   ou partes suspensas. No perfil Rascunho o suporte fica indisponível.
6. Clique em **Converter para .bfb** e aguarde o status "Resultado".
7. Verifique os números: camadas, tempo estimado, filamento e tamanho do arquivo.
   Se aparecer aviso de volume excedido, reduza ou reoriente o modelo no seu
   software de CAD antes de converter.
8. Clique em **Baixar arquivo .bfb**.

## 3. Preparar o pendrive

- Pendrive formatado em **FAT32**.
- Copie o `.bfb` para a **raiz** (evite subpastas e nomes com acentos).
- Ejete com segurança antes de remover.

## 4. Imprimir na CubeX

1. Ligue a impressora e aguarde a inicialização (firmware **v1.07**).
2. Insira o pendrive na porta USB.
3. No painel, selecione **Print from USB** e escolha o arquivo `.bfb`.
4. Confirme: o arquivo já contém aquecimento (205 °C na primeira camada,
   195 °C nas demais) e o desligamento do aquecedor no final.
5. **Não é necessário cartucho com chip.** Use o filamento PLA carregado no
   extrusor 1.
6. Acompanhe a primeira camada: o bico deve depositar um cordão contínuo e
   levemente achatado.

## 5. Checklist da primeira camada

- [ ] Mesa nivelada e limpa.
- [ ] Adesivo líquido aplicado em faixa fina e uniforme.
- [ ] Cordão contínuo, sem falhas nem transbordamento.
- [ ] Peça aderida, sem cantos levantando.

Se a primeira camada estiver fina demais (bico raspando) ou grossa demais
(cordão solto), ajuste o nivelamento da mesa e repita.

## 6. Problemas comuns

| Sintoma                              | Causa provável / solução                              |
| ------------------------------------ | ----------------------------------------------------- |
| CubeX não lista o arquivo            | Pendrive não está em FAT32 ou arquivo em subpasta     |
| "Arquivo inválido" no painel         | Arquivo corrompido no pendrive; copie novamente       |
| Peça solta na metade da impressão    | Adesivo insuficiente, mesa desnivelada ou peça alta   |
| Subextrusão (falhas, paredes finas)  | Ajustar a constante de calibração do `M108` (ver doc 02) |
| Excesso de material / rebarbas        | Reduzir a constante de calibração do `M108`            |
| Fios entre partes                    | Ativar suporte não resolve; verifique temperatura e umidade do filamento |
| Suporte difícil de remover           | Prefira reorientar a peça no CAD                      |

A calibração do `M108` é feita em `src/lib/bfb/cubex-profiles.ts`
(`EXTRUSION.extruderMmPerRevolution`). Imprima um cubo de 20 mm e meça as paredes:
parede de 0,96 mm (2 × 0,48) é o esperado.

## 7. Segurança

- O bico e a mesa atingem temperaturas altas; aguarde esfriar para remover a peça.
- Use espátula, nunca as mãos.
- Não deixe a impressora sem supervisão em trabalhos longos.

## 8. Limitações desta versão

- Suportes são colunas verticais simples (sem interface solúvel).
- Sem `brim`/`raft`, controle de ventoinha ou dois materiais.
- O tempo estimado é aproximado e não inclui aquecimento.
- A conversão é local: fechar a aba perde o resultado (basta converter de novo).
