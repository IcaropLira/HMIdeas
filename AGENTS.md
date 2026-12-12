# AGENTS.md — HM Ideas (Hiraku Manager Ideas)

Instruções para agentes (Claude Code, Codex, Cursor…). Leia inteiro antes de mexer no código.
Idioma do projeto: **português (pt-BR)** em UI, commits e docs; código e identificadores em inglês.

## O que é

HM Ideas é um app próprio de quadro branco + caderno de anotações com caneta:
- **Base de funções do Excalidraw** (formas, setas, texto, estilo rascunho, bibliotecas, export…).
- **Funções do GoodNotes Pro** (cadernos com páginas, anotação de PDF, caneta com pressão, marca-texto,
  laço de seleção, reconhecimento de formas/escrita, busca em manuscrito, templates, áudio…).
- Desktop (**Linux primeiro**) e tablet (**Android primeiro**). iPad: testar via **PWA** no Safari;
  build nativo iOS só quando houver acesso a um Mac (ou CI com runner macOS).

## Decisões já tomadas (não reabrir sem o dono pedir)

| Tema | Decisão |
|---|---|
| Shell | Tauri 2 (desktop + mobile) |
| UI | React 18 + zustand 5 + TypeScript estrito |
| Canvas | **PixiJS v8 (WebGL)**, escrito do zero — NÃO usar o pacote `@excalidraw/excalidraw` nem fork |
| Dev OS | Linux (WebKitGTK no Tauri), sem Mac |
| Ordem de trabalho | Intercalar: 1 feature "Excalidraw" + 1 feature "GoodNotes" por marco |

## Regras de arquitetura

0. **Sem nomes de marcas na interface** (0.23): nada de GoodNotes, Clip Studio, Photoshop, Krita, Excalidraw, Obsidian… em textos que o
   usuário vê. Use nomes próprios: área "Notas" (id `goodnotes`), área/tema/motor "Painting" (ids `clipstudio`/`csp`), motores "Carimbo"
   (`krita`) e "Firme" (`photoshop`). Os ids antigos ficam (compatibilidade); comentários de código podem citar a referência.
   Prefira ícones e prévias a frases: dicas longas da barra de opções vão em `<Hint>` (um "i" que abre o texto).

1. **Modelo ≠ render ≠ UI.** `src/core` é puro (sem Pixi, sem React). `src/render` só desenha o modelo.
   `src/components` só orquestra. Nunca altere o documento a partir do renderer.
2. **Documento imutável.** Elementos nunca são mutados; toda edição cria um novo `HirakuDoc`
   (compartilhando estrutura) via ações do store. Isso dá undo/redo barato e sync por `id`.
3. **Só o documento entra no histórico.** Câmera, ferramenta ativa e UI ficam fora (`useView`, `useTool`).
4. **Coordenadas do mundo vs. tela.** O modelo guarda coordenadas do MUNDO. Converta com `core/camera.ts`.
5. **Entrada unificada.** Ferramentas nunca leem `PointerEvent` direto; usam `input/InputController.ts`.
   Toda função precisa funcionar por **toque e caneta** (sem depender de hover ou teclado).
   Alvos de toque ≥ 44px.
6. **Latência da tinta.** O traço/forma em andamento vive numa camada "live" separada: a cada evento refaz-se
   só a malha DELE (core/strokeMesh.ts, custo linear nos pontos do traço atual; strokes enormes usam `decimateForPreview` só na prévia). Nunca redesenhe a página inteira por
   evento de ponteiro. Se strokes muito longos ficarem lentos, quebrar em trechos.
7. **Formato de arquivo versionado** (`.hiraku`, JSON, campo `version`). Mudou o modelo? Suba a versão
   e escreva migração em `core/serialize.ts`.
8. **Nunca use `alert`/`confirm`/`prompt`** (instáveis no webview do Tauri): use `useUI().showToast` ou UI própria.
9. Sem `localStorage` como fonte de verdade do documento; persistência vai por `core/serialize.ts`
   (e depois por comandos Tauri no desktop/Android).

## Roadmap (marque ao concluir)

### M0 — Fundação
- [x] Scaffold Tauri 2 + Vite + React + zustand + PixiJS
- [x] Canvas infinito: pan (espaço / botão do meio / dedo / ferramenta mão) e zoom (scroll+Ctrl / pinça)
- [x] InputController: caneta, mouse, toque, rejeição de palma simples, coalesced events
- [x] Modelo + undo/redo + salvar/abrir `.hiraku`
- [x] Caneta com pressão (traço ao vivo + commit)
- [ ] **Validar no Linux (WebKitGTK), no Android e no iPad (PWA)** — medir latência e fluidez
- [ ] Ícones do Tauri: `npm run icons`

### M0.5 — Polimento da caneta
- [x] Borracha de traço inteiro (pré-visualização "fantasma", um único passo de undo por gesto)
- [x] Ponta-borracha da caneta (S Pen/Wacom) apaga automaticamente
- [x] Papéis: liso, pautado, quadriculado, pontilhado + 3 cores de folha (desenhados em espaço de tela, com nível de detalhe por zoom)
- [x] Traço com curvas suaves (pontos médios) + sensibilidade à pressão + estabilização ajustáveis
- [ ] Validar o "feeling" com caneta real (Android e iPad/PWA) e calibrar os valores padrão
- [ ] Borracha de pixel (exige cortar traços em pedaços)

### Depois do M0 (sempre em pares: Excalidraw + GoodNotes)
- [x] M1a: Retângulo/elipse/losango (contorno sólido/tracejado/pontilhado, preenchimento, cantos, Shift/Alt) + **traço com afilamento nas pontas** (hoje malha própria, ver “Brushes”)
- [ ] M1a: validar no Linux/Android/iPad; elipses grandes usam polígono (re-tesselar por zoom se aparecerem facetas)
- [x] M1b: Seleção/transformação (clique, Shift, caixa, mover, redimensionar com Shift/Alt, girar com snap de 15°) + **laço** (modos "só dentro" / "tocando"), Delete, Ctrl+A/C/X/V/D, setas, recolorir seleção, barra de ações para toque
- [ ] M1b: validar no tablet (dedo seleciona com a ferramenta Selecionar; 2 dedos = pan/zoom)
- Limitações conhecidas do M1b: redimensionar NÃO uniformemente uma seleção múltipla que contém formas já giradas é aproximado
  (sem cisalhamento); copiar/colar é interno (não usa a área de transferência do sistema); sem agrupar nem ordem de camadas ainda.
- [x] M1c (parte GoodNotes): **páginas e cadernos** — barra lateral com miniaturas SVG, nova (herda o papel)/duplicar/renomear/mover/excluir (tudo desfazível), câmera por página, PageUp/PageDown, botões anterior/próxima
- [x] M1c (parte Excalidraw): **linhas e setas** — pontas (seta, triângulo, ponto, barra), traço contínuo/tracejado/pontilhado, retas ou curvas (Catmull-Rom), Shift trava 15°, edição de pontos com Selecionar (arrastar, inserir pelo ponto-médio, Alt+clique remove)
- [x] M1c (parte Excalidraw): **setas conectadas a formas** — ponta solta sobre uma forma liga (foco guardado em coords normalizadas), a ponta grudada no contorno com folga de 4; mover/redimensionar/girar a forma recalcula as setas ao vivo e no mesmo passo de histórico; apagar a forma solta a seta; mover só a seta desliga; copiar/duplicar remapeia as ligações (`core/binding.ts`)
- [x] M1c (parte Excalidraw): **texto** — <textarea> sobre o canvas (IME/teclado nativos), Pixi `Text` para o confirmado (re-rasteriza ao dar zoom), 4 famílias do sistema, 4 tamanhos, alinhamento; criar com a ferramenta Texto ou duplo toque no vazio; editar com clique (Texto), duplo toque ou Enter (Selecionar); mover/girar/redimensionar (escala a fonte); borracha e miniaturas; setas ligam a texto
- Pendências de texto: texto dentro de formas (rótulo com quebra automática), fontes embutidas (Excalifont/Virgil etc.), espessura/negrito, listas
- **M1c concluído.** Próximo: M1d (export PNG/SVG, import/export `.excalidraw`, estilo rascunho) + marca-texto
- Pendências de páginas: arrastar-e-soltar para reordenar, título do caderno, fundo de PDF por página (M2)
- [x] Brushes (parte A): **registro de brushes** (`core/brushes.ts`) + 6 de contorno (caneta, esferográfica, nanquim, marcador, marca-texto, pincel), painel de pincéis com pré-visualização, opacidade, **seletor de cor** (HSV + hex, 4 paletas, recentes, cor lembrada por brush) e **conta-gotas** (pega a cor do desenho sob o toque)
- [ ] M1d: Estilo rascunho (rough.js), export PNG/SVG, import/export `.excalidraw` + **marca-texto e borracha por traço**
- [ ] M2: Molduras, bibliotecas, mermaid, laser pointer + **anotação de PDF**
- [x] 0.6: camadas, barras lego (grupos), papel com qualquer cor e 11 padrões, galeria de modelos, grafos + algoritmos, sólidos/planos/
  gráficos/calculadora, temas de mapa mental, tela inicial, temas da interface e modo foco
- [ ] 0.6: validar no tablet o arraste de grupos de barras e o modo "Controlar player" do vídeo (WebView2/WebKitGTK)
- [x] 0.7: blocos nativos (post-it, cartão, tarefas, tabela, linha do tempo, kanban, slide, documento, destaque, código), modelos feitos
  de blocos, ferramentas Vértice/Aresta (Tab cria vizinho ligado, arestas com peso/direção) e correção da tela em branco
- [ ] 0.7: validar no tablet o toque na caixinha de tarefa e o arraste de aresta com o dedo
- [x] 0.8 (Blocks Update): registro de blocos (40+ tipos, 140 variações, adesivos), biblioteca, transformar bloco, edição no próprio bloco,
  bloco Página (editor do Hiraku Comic Manager), cadernos com páginas de tamanho fixo, setas puxadas das bordas, laser em dois modos
- [ ] 0.8: validar no tablet a edição no bloco (teclado virtual), o editor de Página (contenteditable no WebKitGTK/Android) e a caneta laser
- [x] 0.9 (Docking Update): atalhos personalizáveis para tudo, grupos hierárquicos (entrar/sair sem desagrupar), seleção inteligente,
  barra contextual, alinhar/distribuir/grade/guias, painel de objetos, 12 fontes e edição de texto, painéis acopláveis, menus,
  barra de opções/status e áreas de trabalho
- [ ] 0.9: validar no tablet o arraste de abas/painéis com o dedo, o toque longo nas ferramentas agrupadas e a barra contextual
- [x] 0.9.1: barras de bloquinhos sem alças, Inserir separado de Blocos, painéis mais limpos, vértices numerados e redondos,
  Shift+arrastar cria aresta
- [ ] 0.9.1: validar no tablet arrastar bloquinhos com a caneta/dedo (limiar de 12 px) sem disparar a ferramenta
- [x] 0.10 (Ferramentas): ferramentas temporárias (segurar tecla, Ctrl = Selecionar, Alt = conta-gotas), presets, favoritas,
  recentes, histórico de ajustes, macros/sequências, busca por intenção na paleta (com blocos e sugestões)
- [x] 0.11 (Cadernos): pastas e capas (cor, degradê, padrão, título) na Home, papéis Cornell/cabeçalho/caligrafia (+ partitura),
  modelos de página do usuário, arrastar páginas para reordenar, girar folha, índice automático, páginas favoritas e marcadores
- [x] 0.12 (Escrita à mão): filtros por tipo no laço/caixa e na borracha, fita (esconde; toque revela), janela de zoom,
  segurar no fim do traço = forma, rabisco apaga, canetas favoritas
- [x] 0.13 (Aparência): editor de temas com cores por região, 17 temas prontos, importar/exportar, cantos, opacidade, contraste,
  animações, textura do papel, cor da mesa, cursor do tamanho do pincel, cores de seleção e guias
- [x] 0.14 (Estudos): revisão de flashcards com repetição espaçada (SM-2), modo prova, Pomodoro, estatísticas, apresentação pelos
  quadros e gravação de áudio sincronizada com os traços
- [x] 0.15 (Organização visual): quadros aninhados, modo tópicos do mapa, links internos e referências, grafo do caderno,
  conversões (mapa ↔ lista/tarefas/kanban, textos → mapa), isolamento, organizar em grade por propriedade, selecionar parecidos
- [x] 0.16 (Exportar/importar): PNG/JPEG/SVG/PDF da página, seleção, quadro ou caderno; PDF como páginas; cópias de segurança
  automáticas com versões; exportar/importar o pacote de configurações
- [x] 0.17 (Motores de pincel): perfis Fluido (GoodNotes), Krita, Photoshop e Clip Studio + Personalizado; estabilizadores
  (adaptativo, ponderado, média, corda), curvas de pressão, entrada suave (fim da "bolinha" no começo do traço), velocidade → espessura,
  pós-correção, ponta de carimbos (espaçamento, dureza, fluxo, arredondamento, ângulo) e pincéis Lápis, Aerógrafo, Caligrafia e Pincel redondo
- [ ] 0.17: calibrar os perfis com caneta real (Wacom/S Pen/Apple Pencil) e medir o custo dos carimbos em traços muito longos no Android
- [x] 0.18 (Novo documento): diálogo no estilo do Photoshop (categorias, predefinições, recentes, salvas), tamanho em px/pol/cm/mm/pt/paica,
  resolução (ppi ou px/cm), orientação, pranchetas, modo de cor RGB/cinza, profundidade, fundo branco/preto/transparente/personalizado
- [ ] 0.18: "Tamanho da tela/imagem" para documentos já criados (âncora pronta em `anchorOffset`), miniatura com xadrez na folha transparente
- [x] 0.19 (Camadas profissionais): os 27 modos de mesclagem do Photoshop, máscara de recorte, opacidade 0–100%, cores de etiqueta,
  solo (Alt+clique no olho), camada via cópia/recorte, mesclar visíveis, achatar, busca/filtro de camadas, menu Camada e atalhos
- [x] 0.19.2 (Desempenho): desenho sob demanda, página "congelada" durante o traço, back buffer só com modo avançado, barra de status sem re-render
- [ ] 0.19.2: medir no Android/iPad a latência da caneta e o custo da foto da página ao encostar a caneta (`freeze`)
- [ ] Próximos da lista Photoshop/CSP: grupos de camadas (pastas), máscaras de camada, travas parciais (posição/transparência), estilos de camada,
  camadas de ajuste/preenchimento, liquify/deformar, seleções avançadas, filtros, réguas/simetria/perspectiva, ferramentas vetoriais, retoque
- [x] 0.20 (Pincéis do Clip Studio + borracha): leitor de .sut (SQLite/tar próprios), 8 pincéis embutidos, ponta de imagem, spray,
  giro aleatório, variação de cor, textura de papel; borracha de pincel (apaga na camada), goma suave, apagar até a interseção
- [ ] 0.20: aquarela/mistura de cor e pincel duplo do CSP; textura nas miniaturas/exportação (hoje saem lisas); ponta de imagem no SVG exportado
- [x] 0.21 (Interfaces Clip Studio e GoodNotes): áreas de trabalho com visual próprio, painéis Subferramenta/Tamanho do pincel/Roda de cores/
  Propriedades da camada, barra de cima, faixa de canetas (3 espessuras + cores), conta-gotas na barra, girar/espelhar a tela, cor secundária (X)
- [ ] 0.21: com a tela girada, editores de texto/bloco e arrastar arquivos ainda usam as coordenadas da tela reta
- [x] 0.22 (Réguas): linear, paralela, radial (linhas de foco), concêntrica, simetria (espelho e caleidoscópio até 12) e perspectiva de
  1/2/3 pontos; criar/ajustar/mover com a ferramenta Réguas (Shift+L), encaixe geral (Alt+1), desfazível e salvo na página
- [ ] 0.22: réguas de curva/figura/olho de peixe, guias e encaixe das formas/linhas nas réguas; calibrar a tolerância da régua linear com caneta real
- [x] 0.23 (Documentos de texto + nomes): documento só de texto com páginas/subpáginas, barra de formatação, estrutura, busca e
  substituição, aparência da folha, exportar PDF/HTML/MD/TXT, 8 modelos com miniatura; nomes de marcas trocados na interface; dicas viram "i"
- [x] 0.26 (Texto 2): exportar .docx (zip próprio), contagem por página, versões do texto (automáticas a cada 10 min e ao sair, guardar/restaurar/apagar)
- [ ] 0.26: comentários no texto; importar .docx
- [x] 0.24 (Camadas 2): pastas de camadas (visível/trava/opacidade da pasta, abrir/fechar, arrastar para dentro), máscara de camada,
  travar transparência, camada de referência; recorte voltou a funcionar com traços (herança do modo de mesclagem)
- [ ] 0.24: miniaturas da página ainda ignoram máscara/transparência travada; modo de mesclagem da pasta (hoje "passar")
- [x] 0.25 (Deformar): perspectiva, distorcer e malha (2×2 a 6×6) sobre a seleção; ferramenta Liquify (empurrar, inflar, contrair,
  girar, alisar) em traços e linhas
- [ ] 0.25: formas/textos/imagens só acompanham pela caixa (não curvam); deformar imagens de verdade (malha com textura)
- [x] 0.27 (Balde e degradê): balde de tinta (todas as camadas / só a ativa / só referência, tolerância, fechar falhas, áreas abertas,
  tinta por baixo das linhas) e degradê linear/radial (até a cor secundária ou transparente)
- [ ] 0.27: preenchimento vetorial (hoje é imagem PNG); degradê em várias cores e editável depois; balde "fechar e preencher" com laço
- [x] 0.28 (Polimento de UI/UX): layout próprio de celular, editor de texto no celular, Home com criação por ícones, painéis mais limpos
- [ ] 0.28: Tab no corpo da página cria mapa mental e prende a navegação por teclado; grade de ícones do painel Camadas densa; revisar modo escuro
- [x] 0.31 (Painting e pastas de pincéis): área Painting no formato dos programas de pintura (ferramentas na borda, Subferramenta com pastas,
  Propriedades da ferramenta, Navegador com zoom/giro, Propriedades da camada), biblioteca de pincéis com pastas, escala da interface,
  Notas com faixa única, telas estreitas (áreas recolhem em ícones, menus rolam) e 7 blocos novos
- [ ] 0.31: arrastar pincel entre pastas no toque (hoje é arrastar do HTML5, só mouse/caneta); pasta dentro de pasta; escala da interface por área
- [x] 0.32 (Pack de pincéis): 36 pincéis de pintura em 5 pastas (Básicos, Tradicional, Mistura, Materiais, Acabamento), pontas novas
  (rastelo, fios, seco) e pincéis que trocam de ferramenta (borrachas, esfumar, misturador)
- [ ] 0.32: pincel duplo não recorta quando o traço é borracha (máscara + modo apagar no Pixi); modos de mesclagem do pincel valem só
  dentro da camada (em área vazia pintam como normal)
- [x] 0.33 (Nova Home e Configurações): menu lateral (Início, Meus Cadernos, Minhas Fichas, Boards, Anexos), saudação com nome e
  ilustração da coruja, ações rápidas, estatísticas e atividade recente; Configurações com aba Geral, busca e cartões; tema escuro arroxeado
- [ ] 0.33: boas-vindas no quadro vazio ("Começar agora"); atividade "revisou fichas"; Boards com prévia do mapa na capa
- [x] 0.34 (Desempenho): foto da página ao encostar a caneta feita na placa de vídeo, gravações e miniaturas fora da hora do traço,
  sem a cópia automática duplicada, eventos do Pixi só para clique, aba Desempenho (modos, resolução, FPS, suavização, efeitos, medidor)
  e correção do borrão preto da borracha (traços-borracha órfãos saem do documento; isolamento sem multiamostra)
- [ ] 0.34: medir no WebKitGTK/Android com caneta real; sugerir "Máximo desempenho" sozinho quando os quadros caírem; lista de Objetos virtualizada
- [ ] M3: **Reconhecimento de formas, escrita→texto, busca em manuscrito**, templates, adesivos, áudio

## Brushes (pincéis)

- **`core/brushes.ts`** só DESCREVE cada brush (puro); **`core/strokeMesh.ts`** (via `core/ink.ts`) calcula a malha do traço
  (puro, testável em Node); `render/strokeDraw.ts` pinta no Pixi. Novo brush = nova entrada no registro, sem tocar no resto.
- O traço guarda `brush` (id), `color`, `width`, `sens`, `taper` e `opacity`. **`width` e `opacity` guardados já são os EFETIVOS**
  (espessura do controle × `size` do brush; opacidade do controle × a do brush), para seleção, hit-test, escala e miniatura
  continuarem funcionando sem conhecer brushes. Brush desconhecido cai na caneta (`getBrush`).
- Arquivo `.hiraku`: `brush` é campo opcional novo, completado em `normalizeDoc` (traço antigo vira `"pen"`). Segue **versão 1**
  porque é aditivo (mesmo critério das migrações leves anteriores).
- Cor: `core/color.ts` (puro). `applyColor` é o único ponto que muda a cor ativa: `commit:false` durante arrastes
  (não enche o histórico), `commit:true` ao soltar (recolore seleção/texto, entra nos recentes).

### Motor de traço (0006)
- O traço NÃO é mais um polígono de contorno (perfect-freehand + earcut): cruzar o próprio traço quebrava a triangulação
  (miolo preenchido no marca-texto, travamentos). Agora é uma **fita de triângulos** (trapézio por trecho + leques redondos nas
  curvas e pontas): custo linear, sem triangulação, ao vivo = gravado. Pontas redondas por padrão; afilamento nunca vira agulha.
- Brush translúcido/`multiply` usa o Mesh como **máscara de stencil** de um retângulo (opacidade de grupo; filtros do Pixi perdem
  a cor com multiply). Opaco + normal pinta o Mesh direto.
- O traço guarda `dyn` (fotografia da dinâmica do brush) e `taper` já resolvido: editar/apagar um brush não muda o que já foi feito.
  `openStart/openEnd` marcam pontas cortadas pela borracha de pixel (retas, sem afilar).
- Entrada: filtro One Euro (`core/oneEuro.ts`) no lugar da média móvel (sem "ponta puxada"); previsão de pontos (`getPredictedEvents`) só para caneta, só na prévia.
- Brushes personalizáveis no painel (duplicar → editar), salvos em localStorage e carregados na partida (`initCustomBrushes`).
- Borracha: modo **traço inteiro** ou **pixel** (`core/erase.ts` corta o traço; gesto = um passo de desfazer via `previewElements/endPreview`).

### Mapa mental e quadros (0007)
- Dois tipos novos de elemento, ambos **caixas** (x, y, w, h): `node` (nó do mapa) e `frame` (quadro). Seleção, binding de setas,
  miniaturas e hit-test reaproveitam o caminho das formas. Arquivo `.hiraku` segue **versão 1** (campos aditivos, saneados em `normalizeDoc`).
- A **árvore** é `parentId` (pai inexistente = raiz). `core/mindmap.ts` é puro: `relayout` posiciona (raiz fixa; layouts both/right/left/down,
  sem sobreposição) e deriva `hidden` (ancestral recolhido). Nós guardam x/y/hidden já calculados para o desenho ser barato; ramos NÃO são
  elementos: o renderer os desenha a partir do pai (`render/mindDraw.ts`). Toda operação grava com `replaceElements` = 1 passo de desfazer.
- Arrastar um nó: leva o ramo; soltar sobre outro nó **reparenta** (sem ciclos), soltar perto reordena entre irmãos (`settleMoved`).
- **Conectores livres** = setas normais ligadas a nós (`isBindable` inclui `node`): seguem os nós ao mover/recolher. Atalho K liga 2 selecionados.
- **Quadros** (`core/frames.ts`): pertencer = `frameId`; aninham; `settleFrames` escolhe o quadro mais interno que contém o centro e nunca
  um descendente. Mover o quadro leva os membros (`withDependents`). Não recortam o conteúdo. Apagar quadro solta o conteúdo; apagar nó apaga o ramo.
- A borracha (traço/pixel) ignora nós e quadros. Atalhos: Tab filho, Enter irmão, Shift+Enter irmão acima, F2 editar, C recolher, setas navegam,
  K ligar, Ctrl+G / Ctrl+Shift+G quadro, M/F ferramentas, Shift+1 / Shift+2 ver tudo / seleção. Painel "Mapa & quadros" na barra.

### Site, downloads e atualização automática (0008)
- Web: Vite `base` vem de `VITE_BASE` (workflow `pages.yml`); PWA em modo **prompt** (nunca recarrega sozinho). `download.html` é a segunda
  página do build; `core/repo.ts` descobre o repositório (`VITE_GH_REPO` ou o endereço `dono.github.io/repo`) e classifica os arquivos da release.
- Desktop: plugins Tauri `updater` + `process` (só desktop; capability `desktop.json`), pacotes assinados (`createUpdaterArtifacts`),
  endpoint `.../releases/latest/download/latest.json` ajustado no CI por `scripts/set-repo.mjs`. A chave PÚBLICA está no `tauri.conf.json`;
  a privada nunca entra no git (`npm run updater:keys`).
- Android/DEB/RPM: `core/updater.ts` compara a versão com a última release e abre o download (`plugin-opener`). APK assinado no CI com a keystore dos secrets.
- `core/autosave.ts` (IndexedDB) restaura a sessão: é o que torna seguro atualizar/recarregar. Não substitui o arquivo `.hiraku`.
  (0.34: não é mais ligado; quem grava é a Home, no banco dos cadernos. Só `useSaveState` continua sendo usado.)

### Barras personalizáveis (0014)
> **0.9.1:** os "blocos" e as alças de 6 pontos foram substituídos por bloquinhos por ferramenta (ver "Barras de bloquinhos (0.9.1)").
> O texto abaixo é histórico.
- A barra de ferramentas é feita de **blocos** (`core/layout.ts`: ferramentas, formas, histórico, pincéis, cores, espessura, mapa, papel/ajustes).
  Cada bloco fica embaixo, na lateral esquerda/direita ou oculto; o padrão deixa embaixo só o essencial. O usuário escolhe em
  Configurações (engrenagem do canto superior direito, que NUNCA some). Layout salvo em localStorage (`hm-ideas-layout-v1`); `normalizeLayout`
  aceita qualquer JSON (versão futura/corrompido) e devolve um layout válido. Bloco novo = entrada em `BLOCKS` + `DEFAULT_LAYOUT` + JSX em `Toolbar.tsx`.
- Painéis (pincéis, cores…) abrem em cima da barra de baixo ou, se o botão está numa lateral (ou veio do botão direito), flutuam junto dele (`panel-float`).
  "Clicar fora fecha" vale para todas as áreas (`core/outside.ts`: `isInsideAny`).
- **Etapa 2 (feita):** cada bloco tem uma alça de 6 pontos (2 colunas × 3) que o arrasta (`components/BlockHandle.tsx`). Ele vira `"float"` com posição
  em pixels (`floats`), segue o ponteiro com ímã nas bordas e no centro (`snapPosition`: 24px, cola em barra vertical nas laterais e horizontal em cima/embaixo,
  respeita a barra de páginas aberta) e **nunca sai da tela** (`clampPosition`, reaplicado ao abrir e ao redimensionar a janela). A orientação só muda ao soltar
  (trocar no meio mudaria o tamanho e tremeria). Duplo clique na alça gira o bloco flutuante. Configurações: "Flutuante", "Girar" e "Travar posições"
  (esconde as alças). O gesto usa listeners na JANELA (o bloco troca de contêiner no meio do arraste e o React recria o botão). Layout subiu para `version: 2`;
  `normalizeLayout` aceita o formato 1. Alça é só para ponteiro; teclado/leitor de tela usam o menu de Configurações.

## Como rodar

```bash
npm install
npm run icons          # gera src-tauri/icons a partir de app-icon.png (1 vez)
npm run tauri dev      # desktop (Linux)
npm run dev            # só o front no navegador (PWA / debug rápido)
npm run typecheck
npm test               # Vitest: lógica pura (core/*, parsers) e fumaça dos painéis
```
Android: `npm run tauri android init` (1 vez) e depois `npm run tauri android dev`.
Requer Android Studio, SDK, NDK e `JAVA_HOME`/`ANDROID_HOME`/`NDK_HOME` configurados.

## Testes e verificação

- Antes de concluir qualquer tarefa: `npm run typecheck`, `npm test` e `npm run build` devem passar.
- Lógica pura (`core/*`, geometria, serialização, parsers) ganha testes com **Vitest** (`*.test.ts` ao lado do código;
  `vitest.config.ts` roda em Node, sem o PWA do Vite).
- Mudanças em input/render: descreva como testou (mouse, caneta, toque) e em qual plataforma.

## Uso do REA (engenharia reversa assistida)

O REA (https://github.com/morluto/rea) é um MCP para investigar binários/apps. Instalação: `npx rea-agents setup`
e reiniciar o agente. Regras para este projeto:

- **Excalidraw é MIT e open source:** NÃO use REA nele. Leia o código-fonte em
  https://github.com/excalidraw/excalidraw para entender o comportamento e reimplemente à nossa
  maneira (PixiJS). Se copiar trechos, preserve o aviso de licença MIT.
- **GoodNotes e outros apps proprietários:** NÃO decompilar/desmontar para copiar implementação.
  Implemente a partir do **comportamento observável**, da documentação/lista pública de funções
  e de padrões conhecidos (perfect-freehand, rough.js, pdf.js, etc.).
- Uso legítimo do REA aqui: analisar software **que o dono possui ou está autorizado a examinar**
  ou que é open source/permissivo, para aprender técnicas (ex.: como um app Electron organiza IPC),
  sempre citando a evidência e registrando a fonte em `docs/`.

## Bibliotecas candidatas (adicionar só quando a feature chegar)

`perfect-freehand` (traço), `roughjs` (estilo rascunho), `pdfjs-dist` (PDF), `mermaid`, `idb` (IndexedDB),
`vitest`. Para OCR/escrita→texto, avaliar modelos locais (ex.: ONNX/WASM) antes de APIs na nuvem.

## Convenções

- Commits pequenos, em pt-BR, no formato `tipo: resumo` (`feat:`, `fix:`, `refactor:`, `docs:`).
- Sem dependências novas sem justificar no PR/commit.
- Acessibilidade mínima: foco visível, `aria-label` em botões de ícone, respeitar `prefers-reduced-motion`.

## Entrega por patches (agentes que gerem mudanças para o dono)

O dono NÃO baixa zip a cada mudança. Ele aplica **patches** com `npm run patch` (`scripts/apply-patch.mjs`).

- Trabalhe em commits pequenos e coerentes, mensagem `tipo: resumo` em pt-BR. Um patch por assunto.
- Entregue com `git format-patch` (arquivos numerados `0001-….patch`), gerados SOBRE o último estado que o dono tem.
  Nunca reescreva histórico já entregue; correções viram patch novo.
- Mudou dependência? Edite `package.json`; o aplicador roda `npm install` sozinho. NÃO edite `package-lock.json` à mão.
- Mudou o modelo de dados? Suba a versão do `.hiraku` e migre em `core/serialize.ts` no mesmo patch.
- Ícones (`src-tauri/icons`) estão versionados; mudanças binárias entram no patch normalmente.
- O workflow `ci.yml` roda `typecheck` + `build` a cada push. Se o dono colar um erro de CI, responda com um patch de correção.
- Versão e publicação: `npm run release -- x.y.z` (tag `v*` dispara `release.yml`).

### Remodelagem visual, colar e re-encaixe das barras (0023)
- **Colar:** `components/clipboard.ts` é o único caminho (Ctrl+V, botão Inserir, arrastar-e-soltar). O Ctrl+V NÃO é interceptado no `keydown`
  (um `preventDefault` ali cancela o evento `paste` e o print nunca chegava); o ouvinte `paste` da janela decide: imagem > link > cópia interna
  (marcador `INTERNAL_MARK` gravado na área de transferência ao copiar) > texto. Imagens acima de 2048 px são reduzidas.
- **Barras:** além de arrastar, dá para juntar de volta: durante o arraste aparecem zonas de encaixe (esquerda/embaixo/direita) e soltar sobre outra
  barra encaixa antes/depois dela (`placeBlockAt`). Barra solta tem o botão "encaixar" (`homeBlock`). Bloco novo `insert` (Inserir). Layout segue `version: 2`.
- **Tema:** `core/theme.ts` (auto/claro/escuro + densidade), tokens CSS em `:root[data-theme]`. Configurações agora têm abas (`Settings.tsx`).
- **Topo:** esquerda = páginas + chip do caderno (abre o gerenciador, estado em `useUI.notebooksOpen`) + navegação; direita = zoom, Salvar, Abrir, ⋯, ⚙.
- Logo novo em `public/logo.svg` (sem metadados C2PA) e `public/icon.svg`; ícones regenerados.

### Incorporados: imagem, vídeo do YouTube e PDF (0.4.1 – 0.5.0)
- Tudo é `AttachmentElement` (`kind`: `image | link | file | video | pdf`), então seleção, mover, redimensionar, desfazer e salvar já funcionam.
  Formato `.hiraku` continua `version: 1` (campos novos são opcionais; `normalizeDoc` → `cleanAttachment` sanitiza: vídeo sem link válido vira `link`, PDF sem `data` vira `file`).
- **Imagem:** `render/imageTexture.ts` decodifica o data URL antes de virar textura (`Texture.from(dataURL)` no Pixi v8 é assíncrono e dava imagem branca).
  O renderer mostra um quadro "carregando" e troca pelo sprite quando a textura chega.
- **YouTube:** `core/embed.ts` (puro, testado) reconhece o link. O Pixi desenha só a miniatura + play; o player é um `<iframe>` em `components/EmbedLayer.tsx`
  (camada DOM sobre o canvas que acompanha a câmera). Um vídeo toca por vez (`core/embedView.ts`); fora da tela o iframe é desmontado. Sempre há "Abrir no navegador" (`core/openExternal.ts`).
- **PDF:** `render/pdfDoc.ts` carrega o pdf.js (build `legacy`, import dinâmico, fora do pacote principal) e rasteriza cada página em textura sob demanda (LRU de 14 páginas).
  Dois modos guardados no elemento (`mode`): **carrossel** (uma página; ‹ › / setas / PageUp-PageDown) e **rolagem** (páginas empilhadas com máscara; roda do mouse sobre o PDF selecionado).
  A página atual e a rolagem ficam em `useEmbedView` (NÃO entram no desfazer: virar página não é edição); só trocar o modo é um passo de desfazer.
  O PDF fica embutido no `.hiraku` como data URL (limite de 15 MB). PPTX não é lido: exporte para PDF.
- **Player (iframe) sem glitch:** o iframe é uma camada própria do compositor do WebView2. Por isso `EmbedLayer` (a) posiciona por `transform` e deixa o iframe com o tamanho
  do mundo + `scale(zoom)`; (b) esconde o iframe (`visibility`, o vídeo segue tocando) enquanto a câmera se move e enquanto o vídeo é arrastado/redimensionado: a miniatura do Pixi fica no lugar com o aviso "Reproduzindo" (sem isso o WebView2 deixa rastros do quadro anterior; testado, mover o iframe sempre visível piora); o player que toca NUNCA é desmontado ao sair da tela (só fica invisível);
  (c) liga `html.embed-live`, que zera `--shadow` (sombras grandes das barras viravam blocos pretos sobre o player); (d) só deixa o iframe receber o mouse com o vídeo
  selecionado (clicar num vídeo solto seleciona e permite arrastar; pan/zoom por cima dele funcionam).
- **(0.6)** O iframe agora tem o tamanho da TELA (sem `scale`; redimensiona só quando o zoom assenta) e só recebe o mouse no modo
  **"Controlar player"** (`useEmbedView.interact`), que sai sozinho ao tirar o mouse do vídeo, clicar fora ou Esc. Antes, com o vídeo
  selecionado, a roda/pinça ficavam presas no YouTube. Pausar/continuar usam a API do player (`enablejsapi=1`, `youtubeCommand`).
  Trocar de página ou apagar o vídeo encerra o player.

### Papel (0.6)
- `core/paper.ts` gera o padrão em espaço de tela (`drawPaperPattern` → linhas/pontos por camada: fina, forte, destaque). O Renderer e as
  miniaturas SVG (`PaperSwatch`) usam o mesmo gerador. 11 padrões (`PAPER_KINDS`), cor de fundo livre (`HsvField`), cor das linhas
  automática pelo brilho do fundo (`autoLineColor`) ou escolhida, espaçamento. `Page.paperScale` e `Page.lineColor` são opcionais.
  Arrastar a cor usa `previewPaper` + um único passo de desfazer.

### Barras "lego" (0.6)
- `Layout.group` (bloco → líder) forma **grupos flutuantes**: o líder guarda a posição em `floats`, os membros vão juntos na ordem de `order`.
  Funções puras em `core/layout.ts`: `leaderOf`, `groupMembers`, `floatLeaders`, `detachBlock` (o próximo herda a liderança), `joinGroup`,
  `mergeGroups`, `moveGroup`, `dockGroup`, `floatSide` (arranca a barra inteira de um lado), `homeGroup`, `snapToRects` (ímã entre barras).
- `components/BlockHandle.tsx`: um único gesto (`startDrag`) para bloco (6 pontos), grupo e barra lateral/de baixo (`BarHandle`, a pílula).
  Ao soltar: zona → encaixa o grupo; sobre bloco de outra barra (encaixada ou flutuante) → junta ali; senão flutua. A orientação só
  troca se o PONTEIRO estiver perto da borda (`snapPosition(..., { pointer })`). Layout segue `version: 2`.

### Camadas (0.6)
- `Page.layers` (de baixo para cima) e `layerId` nos elementos; `normalizeDoc` garante ≥ 1 camada; elemento sem camada (ou com camada
  inexistente) pertence à primeira (`layerIdOf`). Elementos novos recebem a camada ativa (`stamp` no store; `useLayerUI` guarda a ativa
  por página, fora do desfazer).
- Interação SEMPRE passa por `interactiveElements(page)` (camadas visíveis e destravadas; cacheado por página). Desenho usa todas;
  miniaturas e o player usam `visibleElements` (também cacheado — seletores do React exigem a mesma referência).
- Renderer: um contêiner por camada (`syncLayers`) com [quadros, resto]; `zIndex` = índice na página (trazer para frente/enviar para trás).
- `reorder` (frente/trás/um passo) e Ctrl+] / Ctrl+[ (Shift = extremos).

### Modelos prontos (0.6)
- `core/templates.ts`: cada modelo é um `build(measure?)` que devolve elementos nativos dentro de um quadro (`Builder`: box, text, label,
  line, connect com setas ligadas, open = quadro). `placeAt` centraliza. Mapas mentais entram na mesma lista (categoria `mapas`,
  `core/mapTemplates.ts`). Galeria: `components/TemplateGallery.tsx` (`GalleryShell`/`GalleryCard` reaproveitáveis).
- `components/ElementsPreview.tsx`: prévia SVG de qualquer lista de elementos com texto de verdade (galerias, exemplos, temas).

### Grafos e matemática (0.6)
- `core/expr.ts`: análise de expressões própria (sem `eval`): precedência, `^` à direita, `!`, multiplicação implícita, vírgula decimal,
  funções em pt/en. `compile` (função de x) e `calc` (calculadora) devolvem erros em português.
- `core/graph.ts`: `parseGraph` (A - B : 4, A -> B, CSV, lista de adjacência; nomes com hífen funcionam), `layoutGraph` (círculo, força
  determinística, camadas, árvore, grade), `buildGraphElements` (vértices = nós `ellipse` sem pai; arestas = setas ligadas com `label`),
  `graphFromElements` (lê do quadro) e algoritmos (BFS, DFS, Dijkstra, componentes, Kahn, Welsh–Powell, Kruskal, bipartição, graus).
- `core/figures.ts`: figura = `AttachmentElement` com `kind: "figure"` e `figure: FigureSpec` (sólido, gráfico, espaço 3D, reta numérica,
  círculo trigonométrico, transferidor), saneada em `cleanFigure`. Gera PRIMITIVAS em coordenadas locais; `Renderer.paintFigure` (Pixi,
  tracejado manual) e `render/figureSvg.ts` (SVG) desenham as mesmas. Sólidos: malha + faces de frente pela normal; arestas "suaves"
  (laterais de cilindro/cone) só aparecem no contorno; ocultas tracejadas.
- `LinearElement.label` (opcional): rótulo no meio da linha (o renderer passou a usar Container para linhas/setas).
- UI: `components/SciencePanel.tsx` (abas Grafos, Geometria, Funções, Calculadora). Controles deslizantes usam `previewElements` +
  `endPreview` (um passo de desfazer por gesto).

### Mapas mentais (0.6)
- Temas (`MAP_THEMES`, `applyMapTheme`), `numberBranches`, `sortChildren`, `balanceSides`, `toMarkdown` em `core/mindmap.ts`.
  Painel com prévias (temas, layout, ligações, formas) e modelos.

### Grafos passo a passo, GeoGebra e conteúdo rico (0.6)
- `core/graphAlgo.ts`: algoritmos como LISTA DE PASSOS (`Step`: atual, fronteira, concluídos, árvore, descartadas, rótulos,
  estrutura auxiliar, frase). `runAlgorithm` (BFS, DFS, Dijkstra, Prim, Kruskal, Kahn, pontes/articulações de Tarjan, percursos
  de árvore), `generate` (12 geradores com semente), `bstEdges`, `adjacencyMatrix`/`matrixToEdges`.
- `core/algoView.ts` (UI, fora do desfazer) + `components/AlgoPlayer.tsx` (barra flutuante): o passo vira um `AlgoOverlay` que o
  `Renderer.setAlgoOverlay` desenha numa camada própria acima dos elementos. Ver o algoritmo NUNCA muda o documento.
- Figuras novas: `revolution` (volume por discos/cascas), `surface` (z = f(x, y), pintor de trás para frente em `paintMesh`),
  `vectors` (soma, projeção, ângulo, transformação 2×2), `points` (fecho convexo, Delaunay, par mais próximo, círculo mínimo) e
  áreas entre curvas no `plot` (`areas`). `clipPrims` recorta à caixa. Matemática pura em `core/linalg.ts` e `core/compgeo.ts`.
- Nós de mapa: `note` (linhas "- [ ]" = tarefas → progresso automático), `link`, `tags`, `progress`, `due`, `image`/`imageRatio`,
  forma `card`. `nodeLayout` (puro) posiciona tudo e dá o tamanho; `render/mindDraw.ts` desenha num 5º filho (`extras`).
- `core/recognize.ts` (traço → linha/retângulo/elipse/losango/polígono), ferramenta `laser` (camada de tela que se apaga sozinha),
  `Layer.blend` (normal/multiplicar/tela/somar).

### Tela inicial e aparência (0.6)
- `components/NotebookManager.tsx` virou a **Home** (`useUI.notebooksOpen`): capas com a primeira página, criar com papel, favoritos,
  ordenação, cores de capa, importar. Abre ao iniciar (`hm-ideas:start-home`, desligável).
- `core/theme.ts`: temas (`THEMES`, CSS em `:root[data-theme]`), cor de destaque (`ACCENTS` → `--accent`, `--accent-2`, `--accent-strong`,
  `--accent-soft` em estilo inline do `<html>`), densidade, alças discretas (`data-grips`) e modo foco (`html.focus-mode`, Ctrl+.).

### Blocos nativos (0.7)
- (0.8: `core/blocks.ts` virou a pasta `core/blocks/` — ver "Blocks Update" abaixo.)
- Bloco = `AttachmentElement` com `kind: "block"` e `block: BlockSpec` (`core/blocks/`, puro; saneado em `cleanBlock`). Cada tipo tem DADOS
  próprios (post-it: texto+cor; tarefas: itens com `done`; tabela: `rows`; linha do tempo: marcos; kanban: colunas…). `.hiraku` segue `version: 1`.
- `blockPrims(spec, w, h, measure)` gera retângulos/linhas/círculos/textos em coordenadas locais + `hits` (áreas clicáveis: caixinha da tarefa).
  `render/blockDraw.ts` desenha as MESMAS primitivas no Pixi (`paintBlock`) e em SVG (`blockSvg`, prévias/miniaturas); a medida de texto é o
  canvas 2D (`canvasMeasure`), então a quebra de linha bate. Post-it encolhe a fonte até caber; cartão/tarefas/destaque crescem (`fitBlock`).
- Comportamento: toque na caixinha → `blockTap` (um passo de desfazer); duplo toque, Enter ou "Editar" → `components/BlockEditor.tsx`
  (`useBlockEdit`), que edita AO VIVO com `previewElements` e grava um único passo ao fechar. Setas ligam blocos (`isBindable` inclui blocos).
- Modelos (`core/templates.ts`) são CONJUNTOS de blocos (`Builder.block`, `Builder.fit` ajusta o quadro ao conteúdo); diagramas seguem com
  formas + setas ligadas. A aba "Blocos avulsos" da galeria e o painel Inserir criam um bloco por vez.

### Ferramentas de grafo (0.7)
- `core/graphEdit.ts`: ferramenta **Vértice** (N; toque no vazio cria A, B, C…; arrastar de um vértice liga/cria vizinho) e **Aresta** (G; arraste
  de vértice a vértice, soltar no vazio cria vértice). Opções em `useGraphTool` (direcionada, ponderada). `NodeElement.vertex` marca vértices
  (não viram filhos de mapa ao serem soltos sobre outro nó). Tab no vértice selecionado → `connectedVertex` (direção mais livre, `freeSpotNear`).
- Peso/rótulo: `components/EdgeLabelEditor.tsx` (`useEdgeLabel`) — abre ao criar aresta ponderada, com duplo toque numa seta ou Enter com ela
  selecionada. Apagar vértice apaga as arestas dele (`incidentEdges` em `deleteSelection`). Os algoritmos leem tudo por `graphFromElements`.

### Blocks Update (0.8)
- **Registro** (`core/blocks/`): `types.ts` (união `BlockSpec` com os dados de cada tipo), `kit.ts` (primitivas, `wrap`, cores, saneamento,
  `getAt/setAt` por caminho "items.2.text"), `def.ts` (`BlockDef`: `make`, `size`, `clean`, `draw`, `minH`, `tap`, `fields`, `split`, `form`,
  `text`, `toContent`/`fromContent`, `resize`), `defs/*.ts` (um arquivo por família) e `index.ts` (API: `blockPrims`, `cleanBlock`, `fitBlock`,
  `convertBlock`, `blockFields`, `splitField`, `removeFieldItem`…). **Novo tipo = um objeto `defineBlock({...})` em `defs/` + entrada em `ALL`.**
  O `.hiraku` segue `version: 1` (tipos novos são aditivos; tipo desconhecido vira arquivo em `cleanAttachment`).
- **Comportamentos** são `hits` (áreas com `action`) + `tap`: marcar tarefa, virar flashcard, escolher alternativa, estrelas, hábito, −/+ da meta,
  dia do calendário, status do projeto, ícone do destaque, "Abrir página". O renderer só desenha; `selectTool` aplica o toque (1 passo de desfazer).
- **Edição no bloco**: `fields()` devolve retângulos com fonte/cor/fundo; duplo toque num campo abre `components/BlockInlineEditor.tsx`
  (input/textarea do sistema sobre o canvas, acompanhando câmera e giro). Enter em item de lista chama `split` (novo item), Backspace em item
  vazio remove (`removeFieldItem`, só listas de tamanho livre), Tab percorre os campos. Ao vivo via `previewElements`, 1 passo ao sair.
- **Editor flutuante** (`BlockEditor.tsx`) é gerado do `form` de cada tipo; "Transformar em…" usa `toContent`/`fromContent` (conteúdo neutro:
  título, texto, itens com feito/sub) — `blockActions.ts`: `transformBlock`, `blockToMap` (bloco → mapa mental), `nodeToBlock`.
- **Biblioteca** (`core/blocks/library.ts` + `components/BlockGallery.tsx`, tecla B): presets (tipo + campos + tamanho) por categoria, busca
  sem acento, arrastar para o quadro (`LIB_MIME` em `clipboard.ts`) e abas de ferramentas (mapas, conexões, mídia, desenho).
- Desenho: `render/blockDraw.ts` (medida de texto + SVG, SEM Pixi — usado em Node/testes) e `render/blockPaint.ts` (Pixi). Primitivas aceitam
  `dash`, `fill` em polilinhas (pizza, fita), `italic`, `angle` e `tilt` do bloco inteiro (adesivos).
- **Página** (`kind: "page"`): `md` + `pages` (subpáginas `{id,parentId,title,icon,md}`). `core/pageMd.ts` lê/escreve o MESMO Markdown das
  Páginas do Hiraku Comic Manager (títulos, listas, tarefas, toggles `<details>`, callouts `> [!tip]`, código, `$$`, tabelas, `<!--sheet-->`,
  `[toc]`, `---`, imagens, `▤ [[np:id]]`) e calcula a planilha sem `eval` (`sheetEval`). `core/pageTree.ts`: árvore, mover sem ciclo, apagar com
  filhas, exportar tudo em toggles. UI: `components/PageEditor.tsx` (modal; desliga os atalhos do quadro) + `components/page/PageBlocks.ts`
  (editor contenteditable em TS puro, sem globais: `/`, `@`, barra de formatação, menu do bloco, arrastar, colar Markdown/imagem).
  Soltar um `.md` no quadro cria uma Página. Interop com o Manager = copiar/colar/exportar/importar Markdown.
- **Cadernos com páginas**: `Page.size` (`core/pageSize.ts`: A4, carta, A5, 16:9, quadrado). Renderer desenha mesa + folha (`sheetLayer`),
  mascara padrão e elementos na folha; `pageView.ts` enquadra (`fitSheet`), prende (`clampToSheet`) e vira a página rolando (`wheelFlip`).
  Formato na Home (ao criar) e no painel Papel (todas as páginas); `addPage` herda formato e papel.
- **Conexão rápida** (`core/quickConnect.ts` + `selectTool` gesto `connect`): pontos nas bordas do item selecionado (e/s/w; blocos também n) ou
  sob o mouse (4 lados). Soltar sobre item liga; no vazio (ou toque) cria irmão do mesmo tipo ligado e abre o texto dele.
- **Laser**: ferramentas `laser` (Z, ponteiro em tela com rastro 0–2 s; segue o mouse pelo `hover`) e `laserpen` (Shift+Z, traços no mundo que
  somem juntos após `laserHold`). Opções em `useTool` (`laserColor`, `laserTrail`, `laserHold`, persistidas). Nunca entram no documento.

### Docking Update (0.9)
- **Atalhos**: `components/commands.ts` é o registro ÚNICO de ações (id, nome, categoria, teclas padrão, `scope`, `when`, `run`).
  Teclado (`handleKey`, o único `keydown` global do app), menus, paleta (Ctrl+K), barra contextual, dicas (`withKey`) e o editor
  de atalhos leem dele. `core/keymap.ts` (puro) normaliza teclas pela POSIÇÃO física (`code`: Shift+1 é "Shift+1"), guarda só as
  sobreposições do usuário (`hm-ideas:keymap-v1`) e acusa conflito apenas no MESMO contexto (`scope`: vertex > line > node > group >
  selection > global; o mais específico responde primeiro). **Ação nova = um item no registro**, nunca um `if` no teclado.
  Ctrl+V continua com o evento `paste` (comando `fixed`). Teclas de sistema operacional/navegador evitadas nos padrões.
- **Grupos** (`core/groups.ts`, puro): `Page.groups` = estrutura (id, nome, `parentId`, `locked`, `hidden`); elemento aponta para o
  grupo mais interno por `groupId`. A ordem de empilhamento continua sendo `page.elements` (agrupar junta os membros). `prune` tira
  grupos vazios/ciclos (roda no `normalizeDoc`). O **contexto** (grupo aberto por duplo clique; Esc/clicar fora sai um nível) é UI:
  `useGroupCtx` em `core/groupActions.ts`. No contexto, um clique pega a unidade logo abaixo dele (`unitOf`/`idsForHit`); Ctrl+A,
  caixa e laço só pegam o que está dentro. A seleção continua sendo lista de ids de elementos: mover/girar/duplicar não mudaram.
  Duplicar/colar recriam grupos copiados inteiros (`cloneGroups` via `addCopies`). Campos novos opcionais em TODO elemento
  (`ElementMeta`): `groupId`, `locked`, `invisible` (≠ `NodeElement.hidden`, que é do mapa) e `name`. `.hiraku` segue `version: 1`.
  Travados/ocultos saem de `interactiveElements`; ocultos não são desenhados (`hiddenIds` → `Renderer.syncPage`).
- **Seleção**: caixa da esquerda p/ direita = só o que está dentro; da direita p/ esquerda = o que toca (verde, tracejada) —
  `useTool.boxMode`. Alt ao começar a arrastar = arrasta uma cópia. Guias inteligentes e grade: `core/align.ts#snapMove`
  (bordas, centros, espaço igual; Ctrl segurado desliga), desenhadas pelo renderer (`SelectionUI.guides`, `context`).
- **Alinhar** (`core/align.ts` puro + `core/alignActions.ts`): grupos contam como um objeto; com um só, alinha à folha/área visível.
- **Janelas** (`core/docking.ts`, puro): 4 áreas (pilhas de abas com peso, largura/altura, recolher em ícones) + janelas
  flutuantes + `last` (fechar e reabrir no mesmo lugar). `dropPanels` é a única operação de mover (aba, dividir, borda, flutuar).
  UI em `components/DockHost.tsx` (`WindowChrome`): indicadores de encaixe por `targetAt`, divisórias, `clampFloats` ao abrir/
  redimensionar. As medidas viram variáveis CSS no `<body>` (`--insetT/B/L/R`, `--chromeT`, `--statusH`…): todo elemento fixo
  antigo se afasta delas — **elemento fixo novo deve usar essas variáveis**. Painel novo = id em `PANELS` + caso em `PanelView`
  + ícone em `PANEL_ICON` (os painéis antigos com `.panel` perdem a moldura dentro do encaixe pelo CSS).
- **Áreas de trabalho** (`core/workspace.ts`): dock + barras "lego" (`useLayout`) + `Chrome` (menu, opções, status, pílulas).
  7 prontas (Geral, Desenho, Mapas mentais, Escrita, Estudos, Organização, Minimalista = visual clássico); alterações são salvas na
  área ativa; "Restaurar" volta ao padrão; criar/duplicar/renomear/excluir/importar/exportar. Tela estreita começa na Minimalista.
  Trocar de área nunca toca no documento.
- **Barras**: `MenuBar` (itens = ids de comando), `OptionsBar`/`ToolOptions` (mesma lógica no painel Propriedades, modo
  "bar"/"panel"), `StatusBar`, `ContextBar` (um objeto / vários / grupo; some durante arraste via `useUI.busy`), `ToolGroup`
  (ferramentas agrupadas: segurar, botão direito ou seta ↓ abre o flyout; lembra a última por grupo).
- **Texto**: 12 fontes embutidas (`src/fonts.ts`, @fontsource, subconjunto latin) + as do sistema; `TextElement` ganhou `bold`,
  `italic`, `underline`, `strike`, `lineHeight`, `letterSpacing`, `bg` (opcionais). `measureBlock(text, family, size, fx)`.
  `loadFonts()` + `Renderer.repaintText()` redesenham quando as fontes chegam. `TextBar`/`TextPanelBody` (components/TextControls)
  valem para o texto em edição, a seleção e o padrão dos próximos.

### Barras de bloquinhos (0.9.1)
- `core/layout.ts` (`version: 3`): cada ferramenta/botão é um **item** (`ITEMS`); itens ficam em **barras** (`Bar`: `items`, `dock` =
  esquerda/direita/embaixo ou `null` = solta em `x/y`, `vertical`). Barras do mesmo lado ficam lado a lado na ordem da lista.
  `moveItems` (um item: para dentro de uma barra num índice, para uma borda = barra nova encaixada, ou solto = barra nova
  flutuante) e `moveBar` (barra inteira; soltar sobre outra funde). Barra que fica vazia some. Numa barra solta de um item só,
  soltar em cima/embaixo forma coluna e dos lados forma linha (`vertical` do alvo). `normalizeLayout` migra o formato 2 (blocos)
  e aceita lixo. Item novo = entrada em `ITEMS` + JSX no `items` do `Toolbar.tsx` (+ onde entra nos padrões/áreas de trabalho).
- Gesto sem alças (`components/BarDrag.tsx`): pressionar um item e passar de 6 px (mouse) / 12 px (caneta/dedo) arrasta; o clique
  seguinte é engolido. Pressionar o espaço da barra arrasta a barra. `dropTargetAt` acha barra próxima (38 px) → borda (56 px) →
  solto. Cópia fantasma segue o ponteiro; `.ins-mark` mostra onde entra; `.dropzones` acendem a borda. Travar = nada se arrasta.
- Opções contextuais saíram das barras: o item **Opções da ferramenta** abre `PropsPanel` (mesmo conteúdo do painel Propriedades).
  **Blocos** (biblioteca) e **Imagem e arquivos** (colar, arquivo, vídeo/link) são itens separados.
- Grafos: vértices nomeados 1, 2, 3… (`nextVertexName`, geradores e matriz); `nodeLayout` mantém vértice redondo/cápsula;
  `LabelEditor` redondo e centralizado; Selecionar + Shift+arrastar de um vértice = aresta dirigida, Ctrl+Shift = não dirigida
  (gesto `gedge` em `selectTool`; Shift+clique sem arrastar continua somando à seleção).

### Ferramentas (0.10)
- `core/toolKit.ts` (localStorage `hm-ideas:toolkit-v1`): presets (`snapshot` guarda só as chaves da FAMÍLIA da ferramenta — `KEYS`),
  favoritas e recentes como **ids de comando** (`tool.pen`, `brush.marker`, `preset.<id>`, `macro.<id>`), registro de comandos
  (`noteCommand`, chamado por `runCommand` e `handleKey`), histórico de AJUSTES (`initToolKit` observa o `useTool`; rajadas de mudança
  viram um passo após 900 ms) e macros (gravar = registrar comandos; `runMacro` repete pulando o que não se aplica).
  Presets e macros viram comandos dinâmicos (o cache de `allCommands` usa a assinatura de pincéis + presets + macros).
- Ferramenta temporária (`commands.ts`): segurar a tecla de uma ferramenta ≥ 350 ms e soltar volta à anterior (`hold`); Ctrl
  segurado sozinho 220 ms com ferramenta de desenho = Selecionar; Alt = conta-gotas (`handleModifierDown`/`handleKeyUp`; `blur` solta).
- Busca: `core/search.ts` (sem acento, sem palavras vazias, plural→singular, metade das palavras basta) + `keywords` nos comandos
  (`KEYWORDS`). A paleta mostra recentes + sugestões pelo contexto quando vazia e blocos da biblioteca nos resultados.
- UI: `components/QuickPanel.tsx` (painel "Acesso rápido" e item da barra).

### Cadernos (0.11)
- `core/notebook.ts` (puro): `reorderPages`, `rotatePage` (só folhas de tamanho fixo: troca w/h), índice (`pageHeadings`: textos com
  fonte ≥ 22 ou negrito ≥ 18, quadros, raízes de mapa; `buildIndex`/`filterIndex`), modelos de página (`pageToTemplate`/`pageFromTemplate`
  recriam ids de elementos, camadas e grupos), pastas/capas da Home (`Folder`, `Cover`, `coverCss`, `cleanCover`/`cleanFolders`).
- `Page.bookmark` (#hex) e `Page.starred` são opcionais (saneados em `normalizeDoc`; `.hiraku` segue `version: 1`). Store: `reorderPage`,
  `rotatePage`, `setPageMeta`, `insertPage` (todos desfazíveis).
- Papéis novos: `cornell`, `header`, `calligraphy` (`HEADER_Y`, `CUE_X`; o resumo do Cornell usa `PaperOpts.sheetH`, passado pelo Renderer).
  A prévia (`paperSvgPaths`) desses mostra o canto de cima da folha.
- Modelos de página do usuário: `core/pageTemplateStore.ts` (localStorage `hm-ideas:page-templates-v1`, até 60; falta de espaço vira aviso).
  Aparecem no menu ⋯ da barra de páginas e na linha "Novo caderno" da Home.
- Barra lateral (`components/Pages.tsx`): abas Páginas/Índice; arrastar a miniatura reordena (mouse: 6 px; caneta/dedo: segurar 300 ms,
  senão a lista rola); menu ⋯ (renomear, subir/descer, girar, favoritar, marcador, modelos); `goToElement` centraliza um título do índice.
- Home: pastas em localStorage (`hm-ideas:folders-v1`); o caderno guarda `folder` e `cover` no registro do IndexedDB (não no documento).
  Arrastar um cartão (HTML5 drag, mouse) para a pasta move; no toque use ⋯ → Mover para.

### Escrita à mão (0.12)
- `core/handwriting.ts` (puro): categorias (`categoryOf`: tinta, marca-texto, formas, texto, mapas, mídia), `passes`/`filterIds`,
  rabisco (`isScribble`: vai-e-vem ao longo do eixo PRINCIPAL do traço — ≥ 5 inversões com histerese de 18%, caminho ≥ 3,2× a extensão;
  zigue-zague que avança não conta) e `scribbleTargets` (≥ 2 amostras tocando; nós/quadros/travados ficam), janela de zoom
  (`advanceTarget`, `newLine`, `padToWorld`).
- `useTool`: `selectFilter` (laço e caixa em `selectTool`), `eraserFilter` (traço inteiro e pixel em `CanvasView.eraseTo`), `holdShape`,
  `scribbleErase`, `tapeColor`/`tapePattern` (persistidos).
- Segurar parado 600 ms no fim do traço (`armHold` em `CanvasView`) mostra a forma reconhecida como prévia; soltar grava a forma.
- **Fita**: bloco `tape` (`core/blocks/defs/study.ts`; `revealed`, `label`, `pattern`) — toque com Selecionar alterna. Ferramenta `tape` (U)
  arrasta uma caixa (clique = 220×40). `cleanAttachment` deixa a fita ser fina (mín. 12×8). `setAllTapes` (comandos revelar/esconder todas).
- **Janela de zoom** (`components/ZoomWriter.tsx`, Ctrl+Alt+W): faixa embaixo, caixa-alvo realçada no quadro (`.zw-target`), traço gravado
  com o pincel atual; passou de 80% da faixa, a caixa anda (`auto`); ↵ muda de linha para a margem marcada.
- **Canetas favoritas**: `FavPen` em `core/toolKit.ts` (`pens`, `addFavPen`, `applyFavPen`, `activeFavPen`); UI `components/FavPens.tsx`
  (item de barra `pens` + opções da caneta).

### Aparência (0.13)
- `core/theme.ts`: tema = DADOS (`ThemeDef`: `t` = paper/ink/soft/chrome/surface/surface2/danger + `regions` opcionais menu/tools/panels/
  pages/status/home). `PRESETS` (17) + temas do usuário (`custom`, id `custom:…`) no mesmo registro (`hm-ideas-theme-v1`).
  `themeVars` (puro) gera as variáveis CSS; `applyAppearance` as põe INLINE no `<html>` (vence os blocos `:root[data-theme]` antigos, que
  ficaram como reserva) e liga `html.r-<região>` (o CSS de região só vale com a classe; o texto da região sai de `inkOn`).
- Ajustes: `radius` → `--rs` (todo `border-radius` simples de 4–24 px do CSS virou `calc(Npx * var(--rs, 1))`), `opacity` (alfa do
  `--chrome`), `contrast` (`html.hc`), `anim` (`html.no-anim`), `texture`/`textureStrength` (`html[data-texture]` → véu `::after` no
  `.canvas-host`, nunca no documento), `desk`, `brushCursor`, `selColor`/`guideColor` (Renderer `setLook`/`drawBrushCursor`).
- UI: aba Aparência das Configurações (`ThemeEditor`, `saveText` para exportar).

### Estudos (0.14)
- `core/study.ts` (puro): `sm2` (notas 0–3 → q 1/3/4/5; errei = 10 min e zera; difícil encurta, fácil alonga), `collectCards`/`dueCards`/
  `applySrs` (caderno inteiro), `resetForExam`/`examScore`, estatísticas por dia (`addStat`, `lastDays`, `streak`, `cleanStats`),
  `slideOrder` (quadros de 1º nível em linhas de leitura; títulos "1.", "2." mandam), áudio (`Recording`, `notYetWritten`, `markOf`,
  `cleanRecordings`, `withRecording`/`withoutRecording`).
- Documento: flashcard ganhou `srs?` (saneado no `clean` do bloco); `Page.recordings?` (data URL `data:audio/…` + marcas `{id, at}`).
  `.hiraku` segue `version: 1`. Store: `editDoc(fn)` = mudança em várias páginas num passo (revisão grava tudo ao fechar).
- UI `components/Study.tsx`: `useStudy` (estatísticas e Pomodoro em `hm-ideas:study-v1`), `ReviewModal` (Espaço mostra, 1–4 dá a nota,
  Esc fecha), `ExamBar`, `PomodoroClock` (pílula; soma minutos de foco), `Presenter` (modo foco + câmera voa até cada quadro; setas/
  Espaço/PageDown, Home/End, Esc), gravação (`MediaRecorder`, ~24 kbps; enquanto grava, todo elemento novo da página ganha a marca de
  tempo) e `AudioDock` (reprodução: o que ainda não foi escrito fica apagado via evento `hm-ghosts` → `Renderer.setGhosts`; "Ir ao
  selecionado" pula para quando o item foi escrito). Painel `study` no dock; comandos `study.*`.

### Organização visual (0.15)
- `core/organize.ts` (puro): `applyOutline` (reescreve um mapa a partir da lista REAPROVEITANDO os nós na ordem de leitura — estilos,
  notas e setas ligadas ficam; sobras são apagadas e as setas soltam a ponta), links (`allLinks`, `backlinks`, `elementLabel`),
  `notebookGraph` (força determinística), `sortUnits`/`gridSlots` (organizar), `selectByProperty` (`PROP_KEYS`).
- Documento: `ElementMeta.linkTo?` ({page, el?}; `cleanLinkTo` em `model.ts` para não criar ciclo de import), `Page.parentPage?`,
  bloco `board` (`defs/layouts.ts`: título, `pageId`, nota; toque em "Abrir" → `openBoard`, que cria a página se faltar).
  `.hiraku` segue `version: 1`.
- `core/organizeActions.ts`: quadros aninhados (`insertBoard`, `selectionToBoard`, `goUp`, `breadcrumb`), links (`copyLink`/`pasteLink`/
  `linkToPage`/`removeLink`/`followLink`/`goTo`, área de transferência própria `useLinkClip`), isolamento (`toggleIsolate`: `setIsolation`
  em `core/layers.ts` filtra `interactiveElements` e o resto fica apagado via `hm-ghosts`; trocar de página sai), conversões e `selectSame`.
  `arrangeSelection` (em `alignActions.ts`, usa as unidades da seleção).
- UI `components/Organize.tsx`: `OrgBar` (trilha, isolamento, ↗ seguir link), `OutlineModal` (Tab/Shift+Tab mudam o nível, Ctrl+Enter
  aplica), `GraphView` e painel `organize`. `CanvasView` guarda os "fantasmas de fora" (`extGhosts`) e os devolve depois da borracha.

### Exportar/importar (0.16)
- `render/exportSvg.ts` (sem Pixi): `elementSvg`/`exportSvg` (texto de verdade com escape, traço com pressão em trechos, imagens
  embutidas, blocos/figuras pelos mesmos `blockSvg`/`figureSvg`, papel via `drawPaperPattern` em coordenadas do mundo) e `contentBounds`.
  PNG/JPEG = esse SVG desenhado num `<canvas>` (`rasterize`, limitado a 8192 px / 40 MP). Fontes embutidas não valem dentro do SVG-imagem:
  o texto cai nas fontes do sistema.
- `core/pdfWrite.ts` (puro, sem dependência): PDF 1.4 com UMA imagem JPEG (DCTDecode) por página, do tamanho da folha (`pxToPt`).
- `render/pdfImport.ts` (import dinâmico): cada página do PDF vira uma página do caderno do mesmo tamanho, imagem JPEG numa camada
  travada "PDF" + camada "Anotações"; caderno vazio é substituído, senão entra depois da página atual (um passo de desfazer).
- `core/backups.ts`: IndexedDB `hm-ideas-backups` (fotos do caderno ativo, hash FNV-1a para não repetir, `pruneList` deixa 15 por caderno).
  `initBackups` (App): a cada 5 min se mudou e ao esconder o app. Restaurar usa `editDoc` (Ctrl+Z volta).
- `core/settingsBundle.ts`: junta as chaves de preferência do localStorage (`hm-ideas*`/`hmideas*`, sem o caderno ativo/autosave) e valida
  na volta; importar grava e recarrega.
- UI `components/ExportDialog.tsx` (`useExport`, Ctrl+Shift+E; alcance página/seleção/quadro/caderno, formato, resolução, fundo papel/
  branco/transparente, prévia), `importPdfAsPages`/`pickPdfAsPages`, `BackupsPane` (aba Cadernos e dados). Comandos `file.export*`,
  `file.importPdf`, `file.backup` (também no menu Arquivo).

### Motores de pincel (0.17)
- `core/engine.ts` (puro): `ENGINES` (fluid/krita/photoshop/csp; "custom" usa `useTool.engineCfg`), `EngineCfg` (ponta `render`,
  `stabilizer` + `stabBoost` + `catchUp`, `curve`, `rampIn`, `speedSize`, `postSmooth`, `pressureOpacity`), `pressureCurve`,
  `rampFactors` (entrada por DISTÂNCIA: parado no começo não engrossa — era a "bolinha"), `makeStabilizer` (none/adaptive = One Euro/
  weighted = Krita ponderado/window = média gaussiana das últimas N/string = corda puxada do Photoshop; `finish` = linha de chegada),
  `DabTip`/`cleanTip`/`dabsAlong` (carimbos a cada `spacing × diâmetro`, semente fixa por traço para a variação de tamanho).
- `brushDyn(brush, cfg?)` grava no traço a curva, a entrada, a velocidade, a pós-correção e a ponta (`StrokeDyn.render/tip/pressureOpacity/
  curve/rampIn/speedSize`, todos opcionais: traços antigos e `brushDyn(b)` sem motor continuam iguais). Pincel com `render` fixo ignora o
  motor (marca-texto = fita; Lápis/Aerógrafo/Caligrafia/Pincel redondo = carimbos). `activeEngineCfg()` no store.
- `core/strokeMesh.ts`: `inkSamples` é a base comum (suavização, pressão, entrada, velocidade, afilamento, alfa) da fita (`buildStrokeMesh`)
  e dos carimbos (`buildStrokeDabs`, `usesDabs`).
- `render/strokeDraw.ts`: carimbos = `ParticleContainer` (uma partícula por carimbo; textura radial por degrau de dureza, `tipTexture`;
  partículas reaproveitadas entre quadros). Opacidade do traço multiplica cada carimbo (sobreposição acumula, como o fluxo do Krita).
  Miniaturas e exportação SVG/PDF continuam pelo contorno (fita) — aerógrafo sai sólido nelas.
- (0.19.1) O círculo do pincel (`drawBrushCursor`, opção "Cursor com o tamanho do pincel" em Aparência) some no `drawStart`: antes ficava parado
  onde a caneta encostou e parecia uma bolinha no começo do traço.
- `CanvasView`: o estabilizador do motor trabalha em px de TELA e pode soltar 0..n pontos por amostra; `catchUp` termina no cursor.
- UI: `components/EnginePicker.tsx` (cartões + "Ajustes do motor"; compacto = `<select>` na barra de opções), ponta de carimbos no editor
  de pincel personalizado (`BrushPanel`), comandos `engine.*`. `InputController` não quebra se `setPointerCapture` falhar.

### Novo documento (0.18)
- `core/docSetup.ts` (puro): `DocSpec` (nome, largura/altura + `unit`, `resolution` + `resUnit`, `colorMode`, `bitDepth`, `bg`, `pages`
  = pranchetas, `paper`, `infinite`), conversões (`toPx`/`fromPx`/`ppi`/`changeUnit`), `DOC_PRESETS` por categoria (`DOC_CATS`), `specErrors`
  (lado ≤ `MAX_PX` = 30 000 px; o diálogo também exige ≥ 16 px), `memLabel` (como o "Tamanho da imagem" do Photoshop, em MiB), `specToDoc`.
- **1 unidade do mundo = 1 px do arquivo.** A folha (`Page.size`) guarda pixels; a resolução vai em `HirakuDoc.meta` (`DocMeta`: `title`,
  `dpi`, `unit`, `colorMode`, `bitDepth`; saneado por `cleanDocMeta`). `Page.transparent?` = fundo transparente. `.hiraku` segue `version: 1`.
  `cleanPageSize` aceita 16–30 000 px.
- Renderer: `setTransparent` troca o preenchimento da folha por um xadrez em espaço de TELA (`TilingSprite`, quadrados fixos de 8 px,
  recortado à parte visível da folha em `drawPaper`).
- Escala de cinza: `html.doc-gray` (filtro CSS no canvas) + exportações pelo filtro SVG `grayscaleSvg` (o fundo pintado fora do SVG usa
  `grayHex`). 16/32 bits só ficam registrados (a tela e as exportações são 8 bits por canal).
- Exportar: folha transparente sai sem fundo em PNG/SVG no modo "Papel" (e o diálogo já abre em "Transparente"); o PDF usa `meta.dpi`
  para o tamanho físico (`pxToPt(px, dpi)`; sem meta, 96).
- UI `components/NewDocumentDialog.tsx` (`useNewDoc`/`openNewDocument`; Ctrl+N, menu Arquivo, botão "Novo documento…" na Home).
  Recentes (`hm-ideas:doc-recent-v1`, 8) e predefinições salvas (`hm-ideas:doc-presets-v1`, 40). Criar chama `createNotebookFromDoc`
  (ponte registrada pela Home → caderno novo no IndexedDB com o nome do documento; sem a Home, só carrega). `fitActivePage` enquadra a folha.

### Camadas profissionais (0.19)
- `Layer.blend` aceita os 27 modos do Photoshop (`BLEND_GROUPS`/`LAYER_BLENDS` em `model.ts`, na ordem e nos grupos do Photoshop; o id antigo
  `add` = Subexposição linear). `Layer.clip?` (máscara de recorte) e `Layer.color?` (etiqueta). Opacidade 0–1. `.hiraku` segue `version: 1`.
- `core/layerPro.ts` (puro): `clipBase`/`clipUnits` (base + recortadas logo acima), `soloLayer`, `mergeVisible` (ordena pelas camadas ORIGINAIS
  e leva a opacidade da camada para os elementos), `flatten` (descarta o oculto), `layerViaCopy`/`layerViaCut`, `cycleBlend`, `cssBlend`
  (equivalente CSS para o SVG), `filterLayers`.
- Render: `render/blendModes.ts` importa `pixi.js/advanced-blend-modes` e registra os que o Pixi não tem (Dissolver, Cor mais escura/clara, Matiz)
  e o `hm-clip` (source-atop). **`pixiBlend` nunca pode devolver `undefined`** (o Pixi quebra em `popBlendMode`). O app inicia com
  `useBackBuffer: true` (modos avançados leem o que está embaixo). Recorte: base + recortadas num contêiner com `AlphaFilter` (desenhado à parte,
  então o "back" do `hm-clip` é só a base); o modo/visibilidade da base valem para o conjunto; recortadas usam "normal" sobre a base.
- Exportar SVG/PNG/PDF: `exportSvg(..., { layers })` agrupa por camada (ocultas saem, `opacity`, `mix-blend-mode`, recorte por `<mask style="mask-type:alpha">`).
- UI: `LayersPanel` (ferramentas extras, busca/filtro, modos em `<optgroup>`, cores, ↳ nas recortadas), `components/layerActions.ts`, comandos
  `layer.*` (categoria e menu "Camada": Ctrl+Shift+N, Ctrl+J, Ctrl+Shift+J, Ctrl+E, Ctrl+Alt+Shift+E, Ctrl+Alt+C, Shift+= / Shift+-, Alt+] / Alt+[).

### Desempenho do desenho (0.19.2)
- **Sob demanda**: o `Renderer` tira o `app.render` do ticker e só renderiza em `frame()` quando `dirty` (ou a cada 250 ms, garantia para
  texturas que terminam de carregar sozinhas). O construtor embrulha TODO método da classe para marcar `dirty`; código que mexe no Pixi
  fora de um método (callbacks de `.then`, `setTimeout`, ticker) precisa pôr `this.dirty = true` à mão. Parado = zero quadros.
- **Página congelada durante o traço**: `beginLive` → `freeze()` desenha o quadro normal sem o traço ao vivo/overlays, copia o canvas para um
  canvas 2D (`drawImage`, cópia exata dos pixels; renderizar numa RenderTexture dava antisserrilhado diferente e a página "piscava") e mostra
  isso num `Sprite` no fundo do palco, escondendo folha/papel/camadas. Cada quadro do traço = 1 sprite + o traço. `endLive`, `setCamera`,
  `syncPage` e mudança de tamanho descongelam.
- `useBackBuffer` começa desligado; `syncLayers` liga só se alguma camada visível usa modo que não é normal/somar/multiplicação/divisão
  (`needsBackBuffer`).
- `StatusBar`: as coordenadas do cursor são escritas direto no DOM (`CursorCoords`) e não atualizam com botão apertado.
- Medição (Chrome com SwiftShader, 500 traços na página): antes ~1 quadro a cada 33 ms e o teste não terminava em 2 min; agora ~16,7 ms.

### Pincéis do Clip Studio e borracha nova (0.20)
- `core/sqlite.ts` (puro): leitor SQLite mínimo (cabeçalho, b-tree de tabela, overflow, registros; `rows(tabela)` com o INTEGER PRIMARY KEY
  vindo do rowid) e `readTar`. `core/sutBrush.ts`: `.sut` → `OutlineBrush` de carimbos (tamanho/espaçamento/dureza/fluxo/espessura/ângulo,
  efeitos de pressão pelos blobs "Effector" — flag 0x10 = pressão, 0x80 = aleatório, mínimo em %), spray, giro aleatório, variação de cor,
  textura. As imagens vêm do material embutido (tar com `thumbnail/thumbnail.png`; o `.layer` original é cifrado). Caminhos dos materiais
  ficam em UTF-16LE nos blobs (`materialPaths`). Escala: `size` = px do CSP ÷ 24 (telas do CSP são ~5000 px).
- `DabTip` ganhou `image`, `rotRandom`, `scatter`/`count` (spray), `hueJ`/`satJ`/`valJ`; `StrokeDyn` ganhou `texture` e `erase`. Tudo opcional.
- **Recursos** (`core/assets.ts`): `HirakuDoc.assets` (id → data URL de imagem) + registro em memória. O `commit` do store embute os recursos
  que páginas alteradas usam (`withAssets`, custo linear só nas páginas mudadas); `loadDoc` registra os do arquivo. Ids `csp:`/`sut:`.
- Render: `render/tipMask.ts` (canvas, sem Pixi) converte a imagem em branco + alfa (ponta: escuro pinta; textura: claro apaga);
  `render/assetTextures.ts` cacheia as texturas e avisa (`onTextureReady` → `Renderer.repaintPendingInk`). `InkNode`: partícula com a ponta de
  imagem (lado maior = diâmetro), cor por carimbo, textura = `TilingSprite` em coordenadas do mundo com `blendMode: "erase"` dentro do traço
  isolado (filtro). TilingSprite NÃO serve de máscara de alfa no Pixi 8 (vira stencil retangular) — por isso o "erase".
- 8 pincéis embutidos (`src/assets/csp/brushes.json` + PNGs, gerados dos .sut do dono; `components/cspBrushes.ts`, `registerNativeBrush`).
  Importar `.sut` pelo painel de pincéis (`importSutFiles`); imagens dos pincéis do usuário em `hm-ideas:brush-assets-v1`.
- **Borracha**: modos `stroke`, `pixel`, `brush` (traço com `dyn.erase`: blend "erase" com a ponta do pincel escolhido), `soft` (goma suave:
  ponta macia) e `intersect` (`eraseToIntersection`: apaga entre os cruzamentos mais próximos com outros traços). Traço-borracha só afeta o
  que está EMBAIXO dele na mesma camada: a camada que tem algum fica isolada com filtro (`Renderer.isolate`); ao vivo o traço entra na camada
  (sem congelar a página). Não é selecionável (`interactiveElements`/`isEraseStroke`); SVG usa máscaras encadeadas (`withErase`); miniatura
  pinta com a cor da folha. Tamanho da borracha até 300 px; Shift+E percorre os modos.
- **Uma biblioteca de pincéis para caneta e borracha** (como no Photoshop): `pickBrush(id)` (store) escolhe o pincel da FERRAMENTA ATIVA
  (borracha → `eraserBrush` + modo `brush`; senão a caneta) e `activeBrushId()` diz qual é. Subferramenta, painel de pincéis e a barra
  da borracha usam essas duas; cada ferramenta lembra o seu pincel.
- **Traço ao vivo = traço final**: o `ParticleContainer` desenha todas as partículas com UMA textura (`pc.texture`, que o Pixi só define na
  primeira partícula). `InkNode.setDabs` troca `pc.texture` quando a ponta muda; sem isso o `liveInk` (reaproveitado) ficava preso à ponta
  do primeiro pincel da sessão e o formato/textura real só aparecia ao soltar.
- **Desfocar e esfumar** (ferramenta `blur`, tecla J; `blurMode`/`blurBrush`/`blurSize`/`blurStrength`): traço com `dyn.effect`
  ("blur" | "smudge"). Os carimbos do pincel escolhido (mesma biblioteca, `pickBrush`) são só a MÁSCARA; `render/effectFilter.ts` lê o que
  já está desenhado embaixo (back texture, `needBackBuffer`) e SUBSTITUI a área por mix(original, efeito, cobertura × força) com o modo
  WebGL "hm-replace" (ONE, ZERO). Esfumar lê a direção do traço da cor de cada carimbo. Como a borracha, não é objeto (`isEraseStroke`
  inclui efeitos). SVG e miniaturas ignoram o efeito (só existe no raster); PNG/exportação raster mostram.

### Interfaces Clip Studio e GoodNotes (0.21)
- `Workspace.look?` ({theme, accent}) aplicado por `applyLook` ao trocar de área (guarda o tema anterior em `hm-ideas:theme-before-look` e
  devolve ao sair); `html[data-ws]` = id da área pronta (o CSS das áreas "clipstudio"/"goodnotes" depende dele). Temas novos `clipstudio`/`goodnotes`.
- `layout.ts`: lado `"top"` (barra deitada; `.bars-top`, zona de soltar em cima). Itens novos: `penbar` (`components/PenBar.tsx`: tipos de caneta,
  3 espessuras `useTool.penWidths`, cores `penColors`; tocar na ativa ajusta; botão direito numa cor remove), `picker` (conta-gotas), `view`.
- Painéis novos (`components/CspPanels.tsx`): `subtools` (variações da ferramenta ativa), `brushsize` (tamanhos prontos; caneta mostra a espessura
  EFETIVA = largura × `size` do pincel), `colorwheel` (anel de matiz + quadrado S/V em canvas; `useTool.color2` + comando `color.swap`, X),
  `layerprops`.
- **Girar/espelhar a vista** (`useView.rot/flip`, `ViewControls`, comandos `view.rot*`/`view.flip`): CSS no `.canvas-host` (girado ele vira um
  quadrado da diagonal da janela, e a câmera é deslocada para a vista não pular); `InputController.toLocal` desfaz o giro/espelho nos pontos e na
  roda. O documento não muda. Limitação: overlays DOM fora do host (editores de texto/bloco) não giram junto.

### Réguas (0.22)
- `core/rulers.ts` (puro): `Ruler` (`kind`, `a`, `b`, `c?`, `points`, `count`, `mirror`, `visible`, `snap`), `cleanRulers` (máx. 40),
  `makeRuler`, `rulerHandleAt`, `symmetryTransforms` e `beginGuide`. `Page.rulers?` é aditivo (`normalizeDoc`; `.hiraku` segue `version: 1`).
- **Guia do traço**: `beginGuide(rulers, início, tol, decide)` decide UMA vez como o traço é preso e devolve `apply` (projeta cada ponto) e
  `copies` (simetria). Régua linear só pega o traço que começa a ≤ `tol` dela (24 px de tela); senão vale a primeira régua "de campo"
  (paralela, radial, concêntrica, perspectiva). Perspectiva espera o traço andar `decide` (10 px) e escolhe a direção mais alinhada entre os
  pontos de fuga, a vertical (1 e 2 pontos) e a horizontal (1 ponto). Régua escondida ou sem encaixe não guia; `useTool.rulersSnap` desliga tudo.
- `CanvasView`: o guia entra depois do estabilizador (`guided` em `smoothStep`, previsão e linha de chegada), então a prévia = o gravado.
  Traço preso pula reconhecimento de forma, segurar-para-forma e rabisco. Simetria grava o traço e as cópias num passo (`addElements`);
  ao vivo as cópias são `InkNode`s extras (`Renderer.setLiveCopies`, mesmos pontos transformados, uma vez por quadro). Borracha usa o guia sem cópias.
- Desenho: `render/rulerDraw.ts` (mundo, espessura constante na tela; refeito em `setCamera`/redimensionar, entra na foto do `freeze`).
  Roxo = encaixando; cinza = encaixe desligado; escondidas só aparecem (bem fracas) com a ferramenta Réguas para poderem ser reexibidas.
- Ferramenta `ruler` (Shift+L): arrastar no vazio cria (Shift trava 15°; toque cria uma de tamanho padrão), arrastar uma bolinha ajusta, arrastar
  a linha (ou o círculo da concêntrica) move. Arraste usa `previewRulers` + `endPreview` (um passo de desfazer). Régua escolhida em
  `useRulerUI` (fora do desfazer). Opções em `ToolOptions` (`RulerOptions`); comandos `ruler.*` (categoria "Réguas", menu Exibir).

### Documentos de texto e nomes (0.23)
- `core/textDoc.ts` (puro): `TextDoc` = o mesmo `SpecOf<"page">` do bloco Página + `look` (`font` serif/sans/mono, `size` 14–24, `width`,
  `sheet`, `leading`), `cleanTextDoc`/`cleanLook`, `TEXT_TEMPLATES` (8) + `makeTextDoc`, `textStats`, `outlineOf`, `searchText` (sem acento),
  `replaceAll` (exato, todas as páginas), `textToHtml` (subpáginas viram `<section>`, HTML escapado), `textToMarkdown` (toggles do Manager),
  `textToPlain`. No documento: `HirakuDoc.text?` + `DocMeta.kind = "text"` (aditivos; `.hiraku` segue `version: 1`). O quadro continua por baixo.
- `components/textDocActions.ts`: `useTextView` (aberto? página aberta — fora do desfazer), `updateText` (ao vivo; vira UM passo de desfazer
  após 900 ms sem digitar), `flushText` (fecha o passo: antes de desfazer, trocar de página, exportar, sair), `commitText` (passo próprio),
  `newTextDocument` (caderno novo pela ponte `createNotebookFromDoc`), `addTextToCurrent`, `printHtml` (iframe escondido → imprimir/PDF).
- `components/TextDocView.tsx`: tela cheia (z 40; some com a Home aberta) com barra de cima (Home, trilha, desfazer, painéis, foco, aparência,
  exportar, ver quadro), barra de formatação só de ícones, lateral Páginas/Estrutura/Busca e rodapé com palavras/caracteres/tempo de leitura.
  Ctrl+Z/Y vão pelo histórico do documento (o desfazer nativo do contenteditable se perde a cada redesenho); Ctrl+F abre a busca.
  Com o texto na tela, `handleKey` só deixa passar `file.*`, `text.*` e a paleta. No quadro de um documento de texto aparece a pílula "Texto".
- `PageBlocks` ganhou a API da barra: `onCaret`, `current`, `turnCurrent`, `insertBlock`, `fmt`, `paint`, `indentCurrent`, `scrollToBlock`.
- `components/TextDocGallery.tsx` (Alt+Shift+N, Home "Documento de texto…", menu Arquivo): modelos com miniatura (`TextPageThumb`, também
  usada como capa do caderno de texto na Home).
- Nomes: ver regra 0. `normalizeList` (workspace) troca os nomes antigos das áreas prontas só se o usuário não os renomeou; grupo de pincéis
  importados antigo aparece como "Importados (.sut)".

### Camadas 2 (0.24)
- Modelo: `Layer.folder?` (id em `Page.layerFolders?`: `{id, name, visible, locked, opacity, open}`), `Layer.mask?`, `Layer.alphaLock?`,
  `Layer.reference?`, `ElementMeta.alphaLock?`. Tudo aditivo; `cleanFolderPair` (model.ts) tira pastas sem camadas e camadas com pasta inexistente.
- `core/layerFolders.ts` (puro): `effectiveLayers(page)` (cache por página; pasta oculta/travada/opacidade somadas às camadas) — **desenho,
  interação (`interactiveElements`/`visibleElements`) e exportação usam as camadas efetivas**. `groupFolders` mantém as camadas de uma pasta
  juntas; `addFolder`, `setFolder`, `dropLayerOn`, `moveFolder`, `patchFolder`, `removeFolder` (com ou sem as camadas), `layerRows` (lista do painel).
- **Máscara**: camada presa à base como as recortadas (`attached` em `layerPro`: `clip || mask`); no Pixi a raiz dela usa blend `erase` dentro do
  contêiner isolado da unidade (o que se desenha nela esconde a base e as recortadas abaixo); no SVG vira `<mask>` de luminância (conteúdo
  pintado de preto pelo filtro `hm-black`).
- **Travar transparência**: o `stamp` do store marca `alphaLock` nos elementos novos da camada travada; o nó do elemento usa `CLIP_BLEND`
  (source-atop) e a camada fica isolada (como a borracha de pincel). Ao vivo o traço entra na camada (`beginLive(style, layer, alphaLock)`).
  SVG: sequências travadas ficam dentro de uma `<mask style="mask-type:alpha">` com o que veio antes na camada.
- **Importante (render)**: as partes do `InkNode` usam `blendMode: "inherit"` (não "normal"): com "normal" explícito o modo do contêiner
  (recorte, máscara, trava) não chegava ao traço. `hm-clip` precisa de back buffer: `syncLayers` liga com recorte e `syncPage` com trava.
- UI: `LayersPanel` (linhas de pasta com olho/abrir/renomear/trava/desfazer; arrastar camada sobre pasta ou outra camada; seletor "Pasta" e
  opacidade da pasta nas propriedades; botões Nova pasta, Máscara, Travar transparência, Referência), `layerActions` e comandos
  `layer.folder`, `layer.mask`, `layer.alphaLock` (Alt+Shift+L), `layer.reference` (menu Camada).

### Deformar e liquify (0.25)
- `core/warp.ts` (puro): mapas `perspectiveMap` (homografia retângulo→quadrilátero), `bilinearMap` (distorcer), `meshGrid`/`meshMap`
  (bilinear por célula), `densify` (pontos extras nos trechos longos, interpola a pressão), `warpElement` (traços e linhas: pontos mapeados,
  curvas ganham pontos, setas soltam as ligações; caixas: bbox dos 4 cantos mapeados; texto: só a âncora), `warpBox`, liquify
  (`liquifyPoints`/`liquifyElement`: empurrar/inflar/contrair/girar/alisar com queda suave; densifica perto do pincel; fora do alcance
  devolve o MESMO objeto, para o chamador saber que nada mudou).
- `components/warpActions.ts`: `useWarp` (fora do desfazer: tipo, grade, caixa, alças, ids, documento de antes). A prévia SEMPRE recalcula a
  partir do documento de antes (`previewWarp`, sem acumular erro); `applyWarp` = `endPreview` (um passo), `cancelWarp` = `cancelPreview`.
  Ao entrar a seleção some (a moldura atrapalhava as alças) e volta ao sair. Trocar de página aplica; abrir outro caderno só sai do modo.
- Render: `Renderer.setWarpOverlay` (contorno/grade + alças quadradas em coordenadas do mundo; redesenha em `setCamera`).
- `CanvasView`: com o modo ativo, o primeiro `drawStart` só procura uma alça (as ferramentas ficam paradas); Shift trava H/V.
  Ferramenta `liquify` (Shift+W): cada amostra aplica o pincel aos elementos tocáveis (`interactiveElements`) com `previewElements`; o gesto
  inteiro vira um passo (`endPreview`). Cursor = círculo da borracha.
- UI: `WarpBar` (tipos em ícones, grade, recomeçar, cancelar/Esc, aplicar/Enter), opções do Liquify (modos em ícones, tamanho 20–400 px,
  força), comandos `obj.warp` (Ctrl+Alt+D), `obj.warpMesh`, `tool.liquify`; menu Objeto e menu ⋯ da barra contextual.

### Texto 2 (0.26)
- `core/zip.ts` (puro): `crc32` + `zipStore` (método 0, datas fixas). `core/docx.ts` (puro): `textToDocx(text, look)` → WordprocessingML com
  estilos próprios (Title, Heading1–4, Quote, Callout, Code, TableGrid; fonte/tamanho/entrelinha da aparência), listas com marcador/número/caixa
  como texto, tabelas com `tblGrid` (sem ela o LibreOffice esmaga as colunas), imagens `data:` embutidas (tamanho lido do PNG/JPEG/GIF) e
  subpáginas com quebra de página. `runsOf` converte o Markdown de linha em trechos (itálico só abre antes / fecha depois de não-espaço).
  Testado abrindo no LibreOffice (`soffice --convert-to pdf`).
- Versões: `TextDoc.versions?` (`TextVersion`: foto de título/ícone/md/páginas + palavras + rótulo; máx. `MAX_VERSIONS` = 20, saneadas em
  `cleanTextDoc`). `addVersion` (não repete conteúdo igual), `restoreVersion` (guarda a atual antes, "Antes de restaurar"), `removeVersion`,
  `wantsAutoVersion` (mudou e a última tem ≥ 10 min). O editor verifica a cada minuto e ao desmontar (Home/quadro); cada versão é um passo
  de desfazer (`commitText`). Painel "Versões" na lateral; rodapé mostra as palavras da página aberta.

### Balde e degradê (0.27)
- `core/floodFill.ts` (puro): `wallsFrom` (parede = pixel com cor/alfa pré-multiplicados diferente do tocado além da tolerância), `dilate`
  (distância de quarteirão em duas varreduras, custo linear para qualquer raio), `fillRegion` (varredura por linhas com pilha; `leaked` = tocou a
  borda), `bucketFill` (paredes → fechar falhas → preencher → crescer `gap + spread` por baixo das linhas; toque em cima da linha procura o vazio
  mais perto).
- `components/fillTool.ts`: `bucketAt` fotografa a área VISÍVEL (presa à folha nas páginas fixas) com `exportSvg` → canvas (até ~4 MP, na
  resolução da tela), roda o balde e grava a tinta como imagem PNG (`attachment` `kind: "image"`, nome "Preenchimento") na camada ativa, por
  padrão ANTES dos elementos dela (`placeInLayer`; marca `alphaLock` se a camada estiver travada). Área que vaza para a borda é recusada (aviso)
  a não ser com "Áreas abertas". `gradientFromTo` desenha o degradê num canvas de até 1024 px (esticado) do tamanho da folha/área visível.
- `useTool`: `fillSource` (all/layer/reference), `fillTolerance`, `fillGap` (px de tela × dpr), `fillOpen`, `fillUnder`, `gradientKind`,
  `gradientToClear` (persistidos). Ferramentas `fill` (Shift+G) e `gradient` (Shift+D; Shift trava 15°; a linha do arraste usa
  `Renderer.setWarpOverlay`). Opções com ícones/amostras em `ToolOptions`.

### Polimento de UI/UX (0.28)
- Auditoria em 1440/768/375 px. `core/layout.ts`: `PHONE_LAYOUT` (2 barras embaixo: ferramentas + desfazer/inserir/opções/camadas; cores à
  direita). O espaço "Minimalista" usa esse layout quando `innerWidth < 640`. O layout padrão não traz mais mapa mental/moldura na barra da
  esquerda (ficaram numa barra própria); o espaço "Geral" põe `mindmap`/`frame` embaixo.
- Barras horizontais das docas rolam na horizontal (sem barra de rolagem visível) em vez de vazar a pílula.
- `TextDocView`: no celular (< 760 px) o painel lateral começa fechado, é sólido, tem véu (`.td-scrim`) que fecha ao tocar e fecha sozinho ao
  pular para uma página; a barra de cima rola e as migalhas somem.
- Home: "Documento de texto" e "Tamanho livre" viraram botões com ícone (`.nb-create-btn`) ao lado dos formatos; fileiras com degradê de
  continuação (máscara) nas bordas; card mostra ponto "aberto agora" + "Texto" ou "N pág." + tempo.
- Painel Objetos: "Mostrar tudo"/"Destravar tudo" viraram ícones, ajuda foi para um `Hint` (exportado de `ToolOptions`), estado vazio com ícone
  (`.obj-empty`); texto de enchimento do painel Propriedades removido.

### Painting, pastas de pincéis, escala da interface e blocos novos (0.31)
- Área Painting (`presets` em `core/workspace.ts`, id `clipstudio`; `PRESET_REV = 2` troca a área salva de revisão antiga pela nova, mantendo o
  nome que o usuário deu). `Chrome` ganhou `toolsEdge` (coluna de ferramentas encostada na janela, antes das docas: `--toolsW` medido em
  `Toolbar` e somado a `--dockL/--insetL` em `WindowChrome`; `body[data-tools="edge"]`) e `pages` (open/collapsed/closed, salvo por área;
  `applyPages` nunca abre a barra de páginas abaixo de 900 px). Barras mais baixas na Painting (`--menuBarH/--optBarH/--statusBarH`).
- Painéis novos/remodelados (`CspPanels.tsx`): Subferramenta = abas de pastas (`FolderTabs`) + lista com prévia larga (`BrushRows`) + rodapé;
  Propriedades da ferramenta (`ToolPropsPanel`, painel `toolprops`: tamanho log 0,5–500, opacidade, densidade, espessura, ângulo, dureza,
  espaçamento, textura, estabilização, botões de pressão); Tamanho do pincel em grade; Propriedades da camada só com efeitos e cor (mistura e
  opacidade ficam no Camadas). Itens novos da coluna de ferramentas: `colorchips` (principal/secundária + trocar) e `toolsliders` (barras
  verticais de tamanho e opacidade) em `ToolChips.tsx`. Navegador com zoom (%, −, +, 100%, caber) e giro (±15°, zerar, espelhar).
- Biblioteca de pincéis (`core/brushLibrary.ts`, puro + store `useBrushLib` em `hm-ideas:brush-library-v1`): cada pincel em uma pasta só;
  `reconcile` encaixa pincéis novos (semente → pasta do `group` → "Pincéis") e tira os apagados. UI em `BrushLibraryUI.tsx` (menu de
  contexto: renomear, ícone, exportar/importar na pasta, mover, apagar; arrastar pincéis e pastas). Ações em `components/brushEdit.ts`
  (`editActiveBrush` faz a cópia do pincel nativo logo depois dele, `duplicateIntoFolder`, `deleteBrush`, `deleteFolder`, `exportFolder`).
- Escala da interface (Configurações → Aparência, 75–175%): `components/uiScale.ts`. No computador (Tauri) usa o zoom do webview
  (`core:webview:allow-set-webview-zoom`); no navegador/Android aplica `zoom` no `<html>` e corrige clientX/Y, getBoundingClientRect,
  innerWidth/Height, devicePixelRatio e elementFromPoint para a escala do CSS. `Nvw/Nvh` do CSS viraram `calc(N * var(--vw1, 1vw))`.
- Notas (`goodnotes`): faixa azul única (`body::before`) com caderno, ferramentas e ações; canetas num cartão logo abaixo; abaixo de 1280 px o
  nome do caderno e os rótulos somem, abaixo de 1000 px as ferramentas descem para a 2ª linha da faixa, no celular as setas de página saem e
  o cartão de canetas quebra linha.
- Telas estreitas: `fitToWidth` (`core/docking.ts`) recolhe as áreas laterais em ícones só na exibição quando sobra menos de 420 px de quadro
  (a esquerda primeiro; "Expandir" mantém aberta). A fileira de menus (`.mb-menus`) rola e os menus abrem em posição fixa.
- Blocos novos (`core/blocks/defs/extra.ts`): `counter` (+/−, meta com ícones ou barra), `countdown` (dias até a data; aceita AAAA-MM-DD e
  DD/MM/AAAA), `mood` (toque cicla 5 rostos), `budget` (valores em real, saldo automático), `poll` (votar/zerar), `palette` (hex + nome) e
  `storyboard` (quadros numerados com legenda, 1–6 × 1–6, formatos 16:9 a 9:16). Categoria nova "Arte" na biblioteca.

### Pack de pincéis (0.32)
- `core/brushPack.ts` (puro): `SPECS` → `PACK_BRUSHES` (ids `pack-*`, `group` = nome da pasta, `tags` com os nomes em inglês para a busca,
  `render: "dab"` menos o Traço fino, `thinning: 0` e tamanho/opacidade por `dynamics` com sensor pressão; mouse e dedo contam como pressão
  total). `initBrushPack()` registra como nativos em `main.tsx`, logo depois dos pincéis do Clip Studio. `isPackBrush` tira os 36 da barra
  de ferramentas (eles ficam na biblioteca, no seletor de pincel e na paleta de comandos).
- Pastas: `PACK_SEED` entra no `SEED` de `core/brushLibrary.ts`. `reconcile` cria a pasta-semente que falta (biblioteca salva antes da 0.32)
  no fim da lista, com nome e ícone; se o usuário já tem uma pasta com o mesmo nome, usa ela; pasta do pack apagada não volta. Ícones novos
  `round`, `palette`, `blend`, `leaf`, `sparkle` (SVG em `BrushLibraryUI.tsx`). As abas de pastas agora têm a largura do nome e quebram linha.
- `Brush.use` ("eraser" | "blur" | "smudge", validado por `brushUse`): `pickBrush` troca para a borracha (modo Pincel) ou para
  Desfocar/Esfumar no modo certo. Se a ferramenta veio de um pincel desses, escolher um pincel comum volta para a caneta; com a borracha
  escolhida na barra, qualquer pincel continua virando a ponta dela. Os seletores da barra de opções da borracha e do desfocar gravam direto.
- Pontas novas em `TipShape` (`render/tipShapes.ts`): `rake` (6 dentes separados), `hair` (12 fios finos) e `dry` (cerdas de larguras
  variadas com falhas). Use com `follow: true, angle: 90` para as cerdas ficarem atravessadas no traço.
- A lista da Subferramenta rola até o pincel ativo (`BrushRows`). Painting: Subferramenta mais alta (pesos 1.7 / 1.0 / 0.6 / 0.95).

### Nova Home e Configurações (0.33)
- `core/activity.ts` (puro): `ActivityLog` (`days` = edições por dia "AAAA-MM-DD", `events` = últimos 30 acontecimentos), `addEvent` (edição
  repetida do mesmo caderno só atualiza a hora), `bumpDay`, `activeDays`, `lastDays`, `streak`, `cleanActivity`, `eventText`, `shortAgo`.
  `core/homeStats.ts` (puro): `isBoard` (não é texto e nenhuma página tem tamanho fixo), `cardsOf`/`dueOf` (flashcards = "fichas"),
  `attachmentsOf` (imagem/PDF/arquivo/vídeo/link; ignora as imagens "Preenchimento" do balde).
- `components/homeStore.ts` (`useHome`): nome da pessoa (`hm-ideas:user-name`), registro de atividade (`hm-ideas:activity-v1`) e seção aberta
  (`hm-ideas:home-view`). A Home registra criar/importar/excluir e cada gravação do caderno aberto (edição). Nada disso entra no documento.
- `components/NotebookManager.tsx` (`.home.hm2`): menu lateral (vira barra de abas embaixo abaixo de 760 px e coluna de ícones abaixo de
  980 px), topo com busca/Importar/tema/Continuar, seções Início (saudação + `HeroArt`, ações rápidas, estante dos recentes, estatísticas
  com barras dos últimos 18 dias, atividade), Meus Cadernos (pastas e ordenação), Minhas Fichas (por caderno, "Revisar N" abre o caderno e a
  revisão), Boards e Anexos (filtro por tipo; tocar abre o caderno no elemento via `goToElement`). "Novo caderno" virou uma folha
  (`.hm-sheet`) com formato, papéis, modelos do usuário, documento de texto, tamanho livre e modelo pronto. "Nova ficha"/"Adicionar anexo" usam
  o caderno aberto (ou o board mais recente; sem nenhum, criam um) e importam `BlockGallery`/`clipboard`/`Study`/`Pages` sob demanda.
- `components/HomeArt.tsx`: ilustração própria em SVG (coruja no galho com lua; cores por variáveis `--hero-*` derivadas do destaque) e
  `OwlMark` (coruja de traço do menu, estados vazios e Configurações).
- Configurações (`.settings.dialog.s2`): cabeçalho com busca (`INDEX` rótulo → aba), abas com subtítulo, aba **Geral** (tema Escuro/Claro/
  Sistema em cartões, cor principal, nome, tamanho da interface, animações, grade, guias, sensibilidade da caneta, abrir na Home; "Restaurar
  padrão" volta tema/cor/escala/animações). Aba inicial = Geral.
- Tema "Escuro" ficou arroxeado (#100c18 / #17121f / #1c1727) e a cor de destaque padrão passou a ser Violeta (quem já salvou outra cor mantém).

### Desempenho (0.34)
- Medição (`tools/perf.py` fora do repositório: 300 traços na página, 12 traços medidos com perfil de CPU no Chrome/SwiftShader): a foto da
  página (`freeze`) gastava ~80 ms por traço em `drawImage` (placa → memória) + envio de volta; o teste de toque do Pixi percorria todos os
  objetos a cada movimento; a miniatura fiel lia pixels 350 ms depois de cada traço; o caderno inteiro era gravado DUAS vezes (cópia automática
  serializada + IndexedDB da Home) logo após cada traço.
- `Renderer.copyScreenOnGpu`: depois do `app.render()`, `copyTexImage2D` do quadro da tela para a textura de uma `RenderTexture` (formato RGB/RGBA
  igual ao do canvas; textura vem de cabeça para baixo → `showFrozen(..., flip)`), `renderer.resetState()` depois. Erro do WebGL ou exceção
  → `perf.gpuFreeze = false` e volta para a cópia antiga. Comparado pixel a pixel (DPR 2): idêntico. `html[data-freeze]` diz qual valeu.
- Eventos do Pixi: `events.features.move/globalMove/wheel = false`; nós que não são anexo nascem com `eventMode = "none"` e
  `interactiveChildren = false` (só cartões de link/arquivo recebem clique). Quadro parado: 1 render de garantia por segundo (era 4).
- `core/idle.ts`: `initIdleWatch` (ponteiros apertados) + `whenIdle(fn)` (espera soltar e `requestIdleCallback`). Usado na gravação do caderno
  (Home: 700 ms + ocioso; grava na hora ao esconder/fechar o app; com a Home fechada a lista não re-renderiza), nas cópias de segurança e
  nas miniaturas fiéis (`sceneThumb`). `initAutosave` saiu do `App`; a Home atualiza `useSaveState`.
- `core/perf.ts`: `PerfSettings` (`hm-ideas:perf-v1`), modos `balanced`/`max`/`quality`/`battery` + `custom` (`withPatch` volta a um modo pronto
  quando bate), objeto vivo `perf` (lido pelo renderer e pela entrada sem React), `onPerfChange` (o renderer refaz a resolução na hora com
  `renderer.resize`), `bootAntialias` (suavização só muda ao reabrir), `applyPerfClasses` (`html.perf-lite`: sem desfoques, sombras grandes,
  transições e animações). `fpsCap` vale no `frame()`; `prediction` no `InputController`; `liveThumbs` atrasa as fotos das miniaturas.
- UI `components/PerfPane.tsx`: aba **Desempenho** das Configurações (modos em cartões, resolução, FPS, suavização com "Reabrir agora",
  cópia rápida, previsão, efeitos, miniaturas, medidor; quadro "Agora" com FPS medido, placa de vídeo, tamanho do quadro e qual cópia está
  valendo via `Renderer.diagnostics`) e `FpsMeter` (pílula no canto, escreve direto no DOM).
- **Borrão preto da borracha**: traço-borracha desenhado fora de uma camada isolada fura o canvas (opaco = preto no WebKitGTK).
  `core/eraseOrphans.ts` (puro): `orphanErasers`/`pruneOrphanErasers` — traço-borracha sem nenhum elemento comum ABAIXO dele, na mesma
  camada, cruzando a caixa dele, sai do documento (`commit` e `endPreview` do store, só nas páginas que mudaram). Isolamento das camadas com um
  `AlphaFilter` por camada com `antialias: "off"` (a textura multiamostra do filtro falhava em alguns drivers); borracha ao vivo sem camada para
  isolar não é desenhada. O `.block-editor` perdeu um `backdrop-filter` inútil (fundo opaco) que forçava reler o canvas.
