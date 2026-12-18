# Árvore da família — sistema de design

Especificação visual da webapp (`index.html`, `app.css`, `app.js`) e do artifact (template
`Correspondências/arvore/site/index.html`). As duas páginas usam o mesmo módulo, `arvore-render.css` + `arvore-render.js`,
e têm de mostrar sempre o mesmo.

## Regra

- **Uma fonte de tokens:** o bloco `:root` no topo de `arvore-render.css`. Nenhum outro ficheiro define `--…`.
- **Nada de cores escritas à mão.** CSS, HTML e JS usam `var(--…)`. Uma cor nova é primeiro um token aqui e no `:root`, só
  depois é usada.
- **SVG:** sem `fill="#…"` / `stroke="#…"`. Usa uma classe com `fill:var(--…)`, ou `currentColor`. Para SVG em `data:`
  (onde o CSS não chega), lê-se o token em JS (`getComputedStyle(document.documentElement).getPropertyValue('--ph-bg')`).
  Exemplo: `PH()` em `app.js`.
- **Única exceção:** `<meta name="theme-color" content="#23614a">` em `index.html`, que não aceita `var()`. É igual a `--accent`
  (claro); se o acento mudar, muda-se aqui também.
- **Verificação**, tem de dar `ENFORCED`:
  `python3 ~/Projects/claude-hub/projects/design_check.py Arvore ~/Projects/arvore-familia/{app.css,arvore-render.css,index.html,app.js,arvore-render.js,arvore-web.js}`

## Tokens

### Cor: superfícies e texto (mudam com o tema claro/escuro)

| token | claro | escuro | uso |
|---|---|---|---|
| `--bg` | #f3f5f4 | #111715 | fundo da página, campos de texto |
| `--panel` | #ffffff | #18201d | cartões, painel lateral, caixas da árvore |
| `--ink` | #1d2622 | #e3ebe7 | texto principal |
| `--muted` | #5d6b65 | #97a69f | texto secundário, legendas, contadores |
| `--line` | #d8dfdb | #2b3632 | bordas e divisórias |
| `--accent` | #23614a | #7cc4a2 | ação principal, ligações, separador ativo, foco |
| `--accent-soft` | #e1ede7 | #1f322a | hover/seleção suave |
| `--tab-on-bg` | acento a 14 % | acento a 20 % | pill atrás do ícone do separador ativo (barra de baixo) |

### Cor: estados (texto + fundo, sempre em par)

| par | uso |
|---|---|
| `--ok` / `--ok-bg` | confirmado, aceite |
| `--okl` / `--okfill` | caixa confirmada por assento (árvore e fichas) |
| `--todo` / `--todo-bg` | por gravar |
| `--ask` / `--ask-bg` | à espera do Tiago, pendente, fonte local |
| `--diff` / `--diff-bg` | diferente do MH, rejeitado |
| `--val` / `--val-bg` | por validar |
| `--path` / `--path-bg` | linha de parentesco |
| `--male` / `--female` | marca de sexo |

### Cor: constantes (iguais nos dois temas)

| token | valor | uso |
|---|---|---|
| `--on-accent` | #fff | texto sobre `--accent`, `--zone`, `--ask` |
| `--paper` | #fff | fundo de imagens de documentos, botão Google |
| `--zone` | #2e9e4f | zonas marcadas nos assentos (contorno, número) |
| `--hover-light` | rgba(255,255,255,.12) | hover sobre caixas escuras da árvore |
| `--tint-1` / `--tint-2` | cinza a 15 % / 10 % | código e cabeçalhos de tabela (artifact, Progresso) |
| `--scrim` / `--scrim-strong` | preto a 45 % / 55 % | fundo atrás de folhas / de modais |
| `--lb-bg`, `--lb-cap-bg`, `--lb-cap-ink`, `--lb-btn-bg`, `--lb-btn-line` | — | visualizador de imagens (sempre escuro) |
| `--ph-bg` / `--ph-ink` | #ecebe7 / #cfcdc6 | imagem neutra sem rede |
| `--g-red`, `--g-blue`, `--g-yellow`, `--g-green`, `--g-ink`, `--g-line` | cores Google | só o botão «Entrar com Google» |

### Tipo

| token | família | uso |
|---|---|---|
| `--f-display` | Literata (serifa) | títulos `h1`, `h2`, números grandes |
| `--f-body` | IBM Plex Sans | todo o resto (corpo 14px / 1.5) |
| `--f-mono` | IBM Plex Mono | ids, referências de arquivo (`.mono`) |

Escala, do maior para o menor. Código novo usa só estes passos:

| passo | tamanho | uso |
|---|---|---|
| título de ficha | 1.7rem (`h2`) | nome da pessoa, título da árvore |
| título de página | 1.5rem (`h1`) | cabeçalho |
| destaque | 1.05–1.25rem | número de contador (`.stat b`), nome em modal |
| corpo | 14px (≈ .875rem) | texto corrido |
| secundário | .85rem | `.sub`, linhas de lista, fichas |
| pequeno | .78–.82rem | pares chave-valor (`.kv`), filtros |
| legenda | .72–.75rem | `.pill`, legenda, `h3` (maiúsculas, espaçamento .06em, `--muted`) |
| mínimo | .64–.68rem | rótulos em maiúsculas (`.whoami label`), estado MH |

Pesos: 400 corpo, 500 nomes e pills, 600 rótulos e botões, 650 títulos serifados, 700 números em emblemas.

### Espaço

Grelha de 2px, com estes passos: **4 · 6 · 8 · 10 · 12 · 16** (e 24 para separar blocos grandes). Margem da página:
`max(16px, env(safe-area-inset-*))`. Distância entre secções: 8–12px; dentro de um cartão: 6–10px.

### Raios

| token | valor | uso |
|---|---|---|
| `--r-s` | 6px | campos, caixas da árvore, cartões pequenos, imagens |
| `--r-m` | 8px | cartões, painel lateral, botões quadrados |
| `--r-l` | 12px | folhas e modais |
| `--r-pill` | 999px | pills, botões arredondados, separadores |

Valores fora destes (3–4px em marcas pequenas, 9–10px em emblemas numerados, 16px no cartão de instalação) são
exceções de componentes já existentes. Código novo não cria outras.

### Sombras (por elevação)

| token | uso |
|---|---|
| `--sh-knob` | botão redondo pequeno (interruptor) |
| `--sh-badge` | emblemas sobre caixas (âncora, condecorações, ⊕ ramo) |
| `--sh-thumb` | miniaturas de documentos |
| `--sh-tip` | dica flutuante (gráfico do Progresso) |
| `--sh-tab` | puxador do painel lateral |
| `--sh-float` | linha de irmãos flutuante na árvore |
| `--sh-pop` | listas de sugestões |
| `--sh-card` | cartão de instalação da app |
| `--sh-sheet` | folha de instruções (iPhone) |
| `--sh-modal` | modal da pessoa na árvore |

## Componentes

| componente | classe | quando usar |
|---|---|---|
| **Cartão** | `.sec` dentro de `#main`, `.side`, `.stat` | `--panel`, borda `--line`, `--r-m`. Um bloco de conteúdo com título `h3`. |
| **Botão principal** | `.a2btn` («Instalar»), separador ativo (`.aba[aria-current]`) | fundo `--accent`, texto `--on-accent`, `--r-pill` ou `--r-m`. Um por ecrã. |
| **Botão secundário** | `.tmbtn`, `.linkbtn`, `.lmais` | fundo `--panel` (ou nenhum), texto e borda `--accent`. Ações ao lado do conteúdo («⚓ centrar na âncora», «Árvore», «Mostrar mais»). `.linkbtn` é uma ação dentro de uma frase. |
| **Pill** | `.pill` + estado (`.s-local`, `.cst-*`…) | `--r-pill`, .72rem, par de cor do estado. Só para estado ou tipo, nunca para ações. |
| **Barra de separadores** | `.abas` / `.aba` (webapp), `.tabs` (artifact) | ≤ 820px: barra fixa em baixo, ícone + rótulo, zona segura, fundo `--panel` translúcido com desfoque. Em ecrã largo: pills em cima. Ativo: em cima, pill `--accent` + `--on-accent`; em baixo, pill `--tab-on-bg` atrás do ícone, ícone e rótulo `--accent` a negrito (700); inativos `--muted`. Transição .15s. `aria-current="page"` só no ativo. |
| **Ficha** | `#main` com `h2`, `.kv`, secções `details` | uma pessoa: cabeçalho (foto, nome, ⚓, «Árvore»), linhas `.kv`, secções recolhíveis com `h3`. É o conteúdo do separador Pessoas, com o mesmo cabeçalho dos outros separadores e sem barra de voltar: volta-se pela barra de baixo ou pelo voltar do sistema. |
| **Caixa da árvore** | `.tb` (`.cur` = centro, `.compact`) | `--panel`, `--r-s`; confirmada → borda `--okl` + `--okfill`; emblemas com `--sh-badge`. |
| **Legenda das cores** | `.oklg` atrás de `.tinfo` (ⓘ) | não fica sempre visível: o botão ⓘ na linha do «Compacto | Expandido» (aria-label «Legenda das cores») abre um popover (`--panel`, `--r-m`, `--sh-pop`) que fecha com ×, Esc ou toque fora. Cada estilo da árvore tem uma entrada. |
| **Controlo segmentado** | `.tseg` (ex.: «Compacto \| Expandido») | escolha entre 2–3 modos de ver a mesma coisa. Botões com `aria-pressed` num `role="group"` com `aria-label`; a opção ativa usa o estilo do separador ativo (`--tab-on-bg` + `--accent`, 700). Tamanho de controlo segmentado iOS: letra 15px, altura ~32px, largura pelo conteúdo; `white-space:nowrap` em cada segmento (nunca quebra dentro de um segmento; a linha inteira pode passar para baixo). |
| **Fechar caixa** | `.tbx` (×) | só nas caixas abertas do Compacto: círculo pequeno no canto superior direito (24px; 32px em ecrã tátil), `aria-label` e `title` «Fechar caixa». × e não ⌃/−: é o símbolo universal de fechar e não se confunde com «▲ ascendentes». `.tn1` e `.tbx` ficam `display:none` fora do Compacto. |
| **Popover** | `.oklg`, `.egosug` | informação curta ancorada a um botão; sem véu; foco entra no primeiro botão e volta ao botão que o abriu. |
| **Modal / folha** | `.pmodal`, `#a2folha` | atrás `--scrim(-strong)`, caixa `--panel`, `--r-l`, `--sh-modal`/`--sh-sheet`. Fecha com ×, Esc e toque fora. |
| **Visualizador de imagem** | `#lb` | sempre escuro (`--lb-*`), zonas em `--zone`. |
| **Lista de pessoas** | `.list` / `.row` | linha: nome (500), datas e parentesco em `--muted` .78rem; lotes de 10 com `.lmais`. |

## Temas

`prefers-color-scheme: dark` (ou `data-theme="dark"` no `<html>`) troca só os tokens das tabelas «superfícies» e
«estados». As constantes ficam iguais. Não se escrevem regras `@media (prefers-color-scheme)` fora do `:root`.

## Texto conforme o ecrã

`.so-rato` (rato: «passe o rato…») e `.so-toque` (ecrã tátil: «toque…»), trocados por `@media (hover:none)`. Nunca «passe o rato» sozinho.

## Capturas web na ficha

Título = nome curto do site (`SITES` em arvore-render.js: «Página do IST (Fénix)», «Perfil Scholar (IST, ULisboa)»…) e não o `<title>` cru. Por baixo da imagem, `.prova` em letra normal: «Prova: <facto> — <valor>» (os factos da pessoa que citam o URL ou têm realce próprio); sem facto, «Fonte sem facto associado» em itálico atenuado. A seguir, numa linha atenuada: site · data da captura · trecho realçado. Nunca monoespaçado nem o URL cru como texto principal.

Nos FACTOS («Fontes deste facto») só aparece o RECORTE da captura (imagem própria do facto, `c.fx[item].img`). Tocar no recorte leva à captura completa na secção Fontes (abre, rola e destaca); «página completa» abre-a no visualizador. Sem recorte, o facto mostra só a linha `.capsem` (site · data — «ver captura»), nunca a página inteira.

## Cabeçalho da ficha

Em ecrã ≤ 600px: foto, depois o nome a toda a largura (`clamp(1.3rem, 6.2vw, 1.7rem)`), depois «Árvore». Em ecrã largo, o nome fica ao lado da foto, porque cabe numa linha. O nome nunca parte palavras (`hyphens:manual`, `overflow-wrap:normal`).

## Instalar antes de entrar (padrão 6, 18/12)

No ecrã de entrada (não autenticado, fora do modo standalone) `#login-instalar` aparece ACIMA de «Entrar com Google»: Android/computador → botão «Instalar» (beforeinstallprompt); iPhone/iPad → os passos do Safari (ícone ≡ → Partilhar → Adicionar ao ecrã principal) ou do Chrome/Firefox/Edge; dentro de apps (Gmail, Instagram, WhatsApp…) → «Abrir no Safari». Em passos numerados, como no CRM: «1. Primeiro, instalar a Árvore neste telemóvel» (explicação curta + passos ou botão) e, por cima do botão Google, «2. Depois, entrar». No iOS há um link discreto «continuar no browser», que esconde o bloco nesta sessão. Na app instalada só há o login. O cartão fixo de baixo não aparece no ecrã de entrada.

Caixa da árvore COM FOTO (Compacto aberta e Expandido): foto em cima, a seguir o nome a toda a largura da caixa (sem partir palavras), medalhas, profissão, datas e parentesco. O ⚓ e o × ficam no canto superior direito, ao lado da foto, sem roubar largura ao nome. Sem foto, a caixa mantém a reserva à direita para os ícones.

## Nome principal = nome completo de casada/casado (Tiago 18/12)

O nome mostrado (caixa expandida, ficha, Pesquisa, linha de parentesco, avisos de aniversário) é o nome completo de casada/casado quando a pessoa o tem (`nv` com `t` casada/casado; com vários, o último). `p.n0` guarda o de base: a ficha mostra por baixo «nascida/nascido <nome>» (`.nasc`), o nome de solteira não se repete em «Outros nomes», e a Pesquisa e o realce dos assentos encontram os dois. A caixa compacta continua só com o nome próprio. Os avisos de aniversário usam `nome_pub()` em tools/exportar.py (chega ao servidor no próximo envio).

### Nome de casada só com prova do apelido; nomes até 3 linhas (Tiago 18/12)

O nome de casada só passa a principal se estiver REGISTADO na base («Outros nomes» casada, também o da árvore MH do Tiago) e contiver QUALQUER apelido do marido (sem partículas nem apelidos de 1-2 letras) que a mulher não tinha de solteira; nomes mal formados do GEDCOM (nome próprio a acabar em partícula) não se aceitam; nunca se constrói juntando apelidos; sem prova, fica o de base e sem «nascida». Nomes compridos: máximo 3 linhas (caixa da árvore `.nw1`–`.nw4`: primeiro alarga até 360px, depois letra .74rem, depois reticências; ficha: toque mostra inteiro; Pesquisa), nome completo em title e aria-label.

### Recortes de apresentação (Arquiteto/Tiago 18/12)

As imagens dos assentos e documentos mostram-se recortadas à página (sem o preto do scanner, as etiquetas do arquivo e as margens brancas), SÓ na apresentação: os ficheiros não mudam. `tools/recortes_docs.py` gera `recortes.json` e o bloco RECORTES de arvore-render.js (recortes manuais da revisão visual primeiro; sem recorte se tirar mais de 35 % da área: `recortes_pendentes.txt`). `aparaDocs()` embrulha a figura (`.tw`/`.ti`) e as zonas acompanham; o visualizador abre o recorte, remapeia as caixas verdes e tem «Ver imagem inteira».
