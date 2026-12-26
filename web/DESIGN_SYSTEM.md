# Sistema visual

App de estudos. Mobile first, Tailwind v4, **dark first**: o tema escuro é a identidade original do app e a única implementada. O claro entra depois, como variante. Os valores dos dois temas ficam aqui; o código só tem o escuro (`src/app/globals.css`).

O teste `tests/design-tokens.test.ts` lê o `globals.css` e falha se um par de cores perder contraste ou se uma regra de tamanho for quebrada.

## Fundamentos de conteúdo

- Maiúscula só na primeira palavra (caixa de frase). Sem emoji e sem ponto de exclamação em avisos.
- Todo texto de usuário e de IA entra como texto puro. Nenhum componente aceita HTML (nada de `dangerouslySetInnerHTML`; o conteúdo dos componentes é `string`).

## Cores

| Token | Escuro (em uso) | Claro (a validar) |
| --- | --- | --- |
| `surface-page` | `#0F1028` | `#F7F5FC` |
| `surface` | `#191B3A` | `#FFFFFF` |
| `surface-inset` | `#23264B` | `#EFEBFA` |
| `line` | `#2E3160` | `#DDD7F0` |
| `line-strong` | `#7378B5` | `#7C76A8` |
| `ink` | `#ECEBFA` | `#1A1340` |
| `ink-muted` | `#A9A7C9` | `#5B5784` |
| `primary` | `#7C3AED` | `#7C3AED` |
| `on-primary` | `#FFFFFF` | `#FFFFFF` |
| `primary-text` | `#C4B5FD` | `#6D28D9` |
| `accent` | `#EC4899` | `#DB2777` |
| `on-accent` | `#0F1028` | `#FFFFFF` |
| `accent-text` | `#F9A8D4` | `#BE185D` |
| `focus` | `#C4B5FD` | `#6D28D9` |
| `user-one` | `#3B82F6` | `#3B82F6` |
| `user-one-text` | `#93C5FD` | `#1D4ED8` |
| `user-one-tint` | `#1E3055` | `#DBEAFE` |
| `user-two` | `#EC4899` | `#DB2777` |
| `user-two-text` | `#F9A8D4` | `#BE185D` |
| `user-two-tint` | `#3A1F4A` | `#FCE7F3` |
| `success-text` / `-tint` | `#6EE7B7` / `#12372E` | `#047857` / `#D1FAE5` |
| `warning-text` / `-tint` | `#FCD34D` / `#3A2E0F` | `#92400E` / `#FEF3C7` |
| `danger-text` / `-tint` | `#FCA5A5` / `#4A1D26` | `#B91C1C` / `#FEE2E2` |


| Token | Escuro | Claro |
| --- | --- | --- |
| `subject-sky` | `#7DD3FC` | `#0369A1` |
| `subject-teal` | `#5EEAD4` | `#0F766E` |
| `subject-emerald` | `#86EFAC` | `#15803D` |
| `subject-lime` | `#BEF264` | `#4D7C0F` |
| `subject-amber` | `#FCD34D` | `#B45309` |
| `subject-orange` | `#FDBA74` | `#C2410C` |
| `subject-coral` | `#FCA5A5` | `#DC2626` |
| `subject-slate` | `#CBD5E1` | `#475569` |

### Regras de uso

- **`primary` é ação** (roxo) e **`accent` é afeto** (rosa). A pessoa 1 (azul, `user-one`) e a pessoa 2 (rosa, `user-two`) são **identidade**, separada do afeto: um toque usa `accent`, nunca a cor de quem enviou. O botão "Dar um toque" usa a linha `accent` (variante `nudge`).
- **Texto colorido** usa só `primary-text`, `accent-text`, `user-one-text` e `user-two-text`. Nunca `primary`, `accent`, `user-one` ou `user-two` como cor de texto.
- **Contorno, ícone e controle roxo** usam `primary-text`. O `primary` cheio sobre `surface` dá 2,93:1 (abaixo de 3:1); ele serve de **fundo de botão** com `on-primary` por cima (5,7:1).
- **Cor nunca é o único sinal.** `user-one` e `user-two` têm luminância parecida e o roxo fica entre os dois: sempre junto da inicial (ou da foto), do nome e da posição fixa no Juntos.
- **Cor de matéria** é para margem, traço, marca-texto (38% de opacidade) e ponto. O nome da matéria continua em `ink`.
- **Cores saturadas em área pequena** (anel, ponto, botão). Áreas maiores usam os `*-tint`.
- **Elevação por luminosidade**, sem sombra: quanto mais alto o elemento, mais claro o fundo (`surface-page` → `surface` → `surface-inset`). Bordas discretas com `line`; `line` é decorativa, e campo de formulário usa `line-strong` (3:1).
- Texto principal em `ink` (nunca branco puro no corpo).
- Estilo vem de classes e variáveis CSS. Evite `style` inline gerado em execução: o CSP da #53 não o aceita sem nonce.

### Contraste medido (WCAG 2.x)

Escuro: todos os pares do teste passam (texto 4,5:1; contorno, foco e identidades 3:1).

Claro, **pendente antes de liberar** (não bloqueia o desenvolvimento do escuro):

- `subject-coral` sobre `surface-page` dá 4,47:1.
- `subject-emerald`, `lime`, `amber`, `orange` e `coral` sobre `surface-inset` ficam entre 4,1 e 4,4:1.
- Saídas: usar a cor de matéria só como preenchimento, ou escurecer essas cores no claro.

## Tipografia

Títulos em **Sora** (`font-display`), todo o resto em **DM Sans**. As duas são empacotadas no build (`next/font`), sem pedir nada ao Google em tempo de execução. Sora é larga: no celular o maior título é `title-lg`.

| Token | Tamanho | Fonte | Peso |
| --- | --- | --- | --- |
| `display-xl` | 36px | Sora | 700 |
| `title-lg` | 28px | Sora | 700 |
| `title` | 22px | Sora | 600 |
| `heading` | 18px | Sora | 600 |
| `body-lg` | 17px | DM Sans | 400 |
| `body` | 15px | DM Sans | 400 |
| `body-strong` | 15px | DM Sans | 600 |
| `caption` | 13px | DM Sans | 400 |
| `label` | 14px | DM Sans | 600 |
| `timer-xl` | 56px | DM Sans | 700 |
| `timer` | 32px | DM Sans | 700 |

- Corpo nunca abaixo de 15px; legenda nunca abaixo de 13px.
- Cronômetros (`text-timer-xl`, `text-timer`) sempre com `font-variant-numeric: tabular-nums`.
- Campos (`input`, `select`, `textarea`) com 16px: o iOS dá zoom abaixo disso.
- O Hoje abre com "Olá, nome" em `title-lg`, com o logo acima no celular (no computador ele já está no menu); as outras telas usam `title`.
- Uso: `font-display text-title-lg` para um título; `text-body`, `text-caption` e `text-label` para o resto.

## Cantos e espaço

| Token | Valor | Uso |
| --- | --- | --- |
| `radius-md` | 12px | botões e campos |
| `radius-lg` | 16px | folhas e superfícies grandes (não há cartão com borda: ver "Superfícies e listas") |
| `radius-xl` | 24px | destaque e folha inferior |
| `radius-hero` | 32px | aberturas |
| `radius-pill` | 9999px | avatares, escolhas e interruptores |

Espaço em escala de 4px, `space-1` (4px) a `space-12` (48px). Margem lateral do celular `space-4`; recuo do cronômetro `space-5`.

## Componentes

**Não há cartão genérico** (caixa com borda fina e canto arredondado). O conteúdo se organiza por margem, linha e tipografia. Medidas novas sempre em `rem`.

| Onde | Como é | Código |
| --- | --- | --- |
| **Cronômetro** | Antes de iniciar, a matéria aparece como no Índice, com marca-texto e sem margem. Em andamento: margem na cor da matéria, tempo em `timer-xl` e régua de 60 traços, um por minuto da hora atual | `timer/faces.tsx` |
| **Pomodoro** | Mostrador redondo: um traço por minuto de foco e de pausa (a pausa em `success-text`). Botões redondos com o nome embaixo | `timer/faces.tsx` |
| **Sessões do dia** | Hora na margem, linha na cor da matéria, tempo à direita | `history/day-list.tsx` |
| **Matérias** | A pessoa alterna **Margem** (meta à esquerda da linha colorida) e **Índice** (nome com marca-texto, pontilhado e meta à direita). Matéria é subtópico do semestre: nome em `body-strong`, recuado, em linhas de 2,75 a 3 rem | `subjects/subject-list.tsx` |
| **Juntos** | A pessoa alterna **Círculos** (os dois da marca) e **Livro** (duas páginas com as mesmas linhas de grade) | `juntos/together.tsx` |
| **Botões** | Um cheio por tela (`primary`). `secondary`, `danger` e `nudge` são texto sublinhado, e a cor da linha diz o tipo | `ui/button.tsx` |
| **Campos** | Sem caixa: linha pontilhada, cheia com foco, `danger-text` com erro. Número curto fica ao lado do rótulo (`inline`) | `ui/field.tsx` |
| **Texto comprido** | A única entrada com caixa (`TextAreaField`), em fonte de código: a borda mostra onde o texto rola | `ui/field.tsx` |
| **Plano** | Número do bloco na margem; sub-bloco inteiro (número e texto) um recuo para dentro, embaixo do título do bloco; a linha usa a cor da matéria no que já começou, fica mais grossa no que está em estudo e tracejada no opcional. O estado vai escrito em uma etiqueta. Blocos fechados, em `<details>` | `plans/plan-outline.tsx` |
| **Progresso do plano** | Um traço por item, agrupados por bloco; o concluído é mais alto e na cor da matéria. O número vem escrito | `plans/plan-progress.tsx` |
| **Planos no Juntos** | Matéria, título, régua e "Ver os blocos". Sem nada, sempre "Nada para mostrar.", sem dizer por quê. O plano compartilhado abre só para leitura | `juntos/other-plans.tsx`, `plans/shared-plan.tsx` |
| **O que a outra pessoa vê** | Lista que abre no próprio plano, com o resumo ao lado do título. Esconder vale na hora; mostrar o conteúdo pede confirmação | `plans/plan-visibility.tsx` |
| **Anotação** | Campo que salva sozinho, com "Salvando", "Salvo" ou "Não salvo" ao lado do título. Com fórmula, mostra "Como aparece" | `plans/note-editor.tsx` |
| **Fórmulas** | `$...$` e `$$...$$` viram MathML. Sem HTML do texto e sem estilo inline; fórmula larga rola no próprio texto | `ui/rich-text.tsx` |
| **Escolhas** | Rádio e caixa nativos, desenhados como círculo de 1,5rem | `ui/choice.tsx` |
| **Interruptor** | Redondo, com a palavra do estado ao lado. Na privacidade, **ligado = o outro vê**; o banco continua guardando `hide_*` | `ui/switch.tsx` |
| **Página** | `Page` dá a largura e as margens; `Columns` põe o conteúdo secundário ao lado no computador e embaixo no celular | `ui/page.tsx` |
| **Abas** | Hoje, Matérias, Juntos e Eu: barra embaixo no celular, menu à esquerda no computador. A atual tem ícone cheio. Só o login não tem | `nav/app-nav.tsx` |
| **Faixa da sessão** | Acima das abas, fora do Hoje, com a matéria e o tempo da sessão aberta | `nav/session-strip.tsx` |
| **Aviso rápido** | Acima das abas: "Desfazer" por alguns segundos, ou a falha até a pessoa fechar | `plans/study-plan.tsx` |
| **Linha de ajuste** | Linha inteira tocável, de no mínimo 3,5 rem: nome em `body-strong`, valor à direita e seta em `primary-text`, com fio embaixo. "Sair da conta" usa o ícone de saída | `ui/setting-row.tsx` |
| **Confirmação** | Folha embaixo no celular, centro no computador. O botão cheio é o que não perde nada | `ui/confirm-sheet.tsx` |
| **Espera** | Os dois círculos se encontrando, um texto e o desenho da tela que vem (`shape`). Parados com `prefers-reduced-motion` | `ui/waiting.tsx` |

Regras do Juntos:

- Posição fixa: `user-one` à esquerda e `user-two` à direita, para as duas pessoas. O encontro dos círculos só acende (`primary`) com os dois estudando. No computador, os círculos ficam no centro.
- Indisponível mostra só o nome e "Status indisponível no momento.", sem tempo nem matéria, em contorno tracejado. O texto é o mesmo para qualquer causa: a tela nunca revela por que.
- **Tempo de vocês** (`juntos/together-day.tsx`): um dia por vez, com o total e as sessões encerradas de cada pessoa. Quem ocultou as horas e quem não estudou têm a mesma tela, "Nada para mostrar neste dia.", sem total.
- "Dar um toque" fica só para a outra pessoa, igual em qualquer status, com o retorno logo abaixo.

A escolha de visual (Matérias e Juntos) fica em um cookie do aparelho (`src/lib/views.ts`), sem banco: o servidor já desenha o certo. Qualquer valor desconhecido cai no primeiro desenho.

## Avisos

Um componente só, `src/components/ui/notice.tsx`: ícone à esquerda, o que houve em `body` 600 e o que fazer em `caption`, sobre fundo transparente da cor do tom.

| Tom | Quando | Fundo | Ícone |
| --- | --- | --- | --- |
| `danger` | Não deu certo: falha, sem conexão, acesso recusado | `notice-danger` | Círculo com exclamação |
| `warning` | A pessoa consegue resolver: horário errado, foto inválida, sessão aberta há muito tempo | `notice-warning` | Triângulo com exclamação |
| `success` | Deu certo | `notice-success` | Círculo com visto |

- A mensagem nasce com o tom, por `danger()`, `warning()` ou `success()` de `src/lib/forms/notice.ts`. A tela só mostra.
- Título sem ponto final. Cada linha cabe em uma linha em um celular de 22,5 rem de largura (360 px), inclusive dentro do cronômetro.
- Erro de um campo fica embaixo do campo, em `caption`, sem esta caixa.

## Símbolo

Dois círculos, um por pessoa (`user-one` e `user-two`), com o encontro em `primary`.

## Celular e PWA

- `theme-color` e `background_color` do manifest (#48) em `#0F1028`; `color-scheme: dark`. Testar em iPhone real (barra de status e tela de abertura).
- `viewport-fit=cover` já está ligado: a barra inferior das abas usa `env(safe-area-inset-bottom)`.
- Alvo de toque de pelo menos 44px (`min-h-11`). Foco visível em todo componente (`:focus-visible`). Animações respeitam `prefers-reduced-motion`.

## Tema claro (futuro)

Não há seletor de tema, cookie, script de inicialização nem coluna no banco. Quando o claro estiver validado: Escuro, Claro e Sistema em **Eu > Aparência**, guardado no próprio aparelho. Os tokens já são variáveis CSS (`--surface-page` etc.), então o claro será um segundo bloco de valores, sem reescrever componentes. As pendências de contraste acima precisam estar resolvidas antes de liberar.
