# Cartões de optativa — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Em matrizes SIGAA, substituir o catálogo de optativas no diagrama e na simulação por N cartões "Optativa I… N" que o usuário preenche escolhendo uma optativa do catálogo.

**Architecture:** O servidor continua entregando todos os itens da matriz mais `optionalSlots` (N, nulo em matrizes legadas). Uma função pura no cliente transforma "itens + N + escolhas" na lista de `Disciplina` que diagrama, status e simulação já consomem: obrigatórias + cartões com ids negativos estáveis. As escolhas ficam num novo campo `optativas` do progresso.

**Tech Stack:** Next.js 15, React 19, TypeScript strict, Prisma 6 (PostgreSQL/Supabase), `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-10-19-optativas-slots-design.md`

## Global Constraints

- Texto de interface em pt-BR; código, nomes e comentários em inglês.
- Sem `console.log`; sem `var`; TypeScript strict; tipos de retorno explícitos em funções exportadas.
- Conventional Commits em inglês, imperativo; **sem** linha `Co-Authored-By`. Testes, `npm run typecheck` e `npm run lint` passando antes de cada commit.
- Todo novo arquivo de teste deve ser acrescentado ao script `"test"` do `package.json` (ele lista os arquivos explicitamente).
- Ids de cartão são negativos (`-1`, `-2`, …); ids de `FlowItem` são sempre positivos.
- N é inteiro de 0 a 20. Matriz com `optionalSlots` nulo (legadas `cc-2017`, `cc-2024`) mantém o comportamento atual sem nenhuma mudança.
- Aplicar migração no banco remoto (Supabase do `.env`) exige confirmação explícita do usuário no momento de aplicar.

## Review Focus

- **N maior que a grade comporta** (ex.: N = 20 numa matriz de 9 períodos): os cartões continuam sendo posicionados sem erro; o excedente acima de 2 por período fica no último período. Teste na Task 1.
- **Escolha que deixou de existir** (optativa desativada na reimportação ou id desconhecido): o cartão aparece vazio, a escolha continua guardada. Teste na Task 1.
- **Mesma optativa em dois cartões** (estado antigo/inconsistente): só o cartão de menor posição a usa; o outro aparece vazio. Teste na Task 1.
- **Estado salvo sem `optativas`** (`localStorage` e linhas do banco anteriores à mudança): carrega com `{}` em vez de descartar o progresso. Teste na Task 2.
- **Optativas que se exigem mutuamente em dois cartões:** a simulação termina com `feasible: false`, sem laço infinito. Teste na Task 1.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/core/types.ts` (modificar) | `Disciplina.optionalSlot?` |
| `src/core/optional-slots.ts` (criar) | Posição/nome/id dos cartões e montagem da lista do planejador |
| `src/core/optional-slots.test.ts` (criar) | Testes da montagem e da simulação com cartões |
| `src/core/state.ts`, `src/core/persistence.ts` (modificar) | Campo `optativas`, ações e saneamento |
| `src/core/state.test.ts` (criar) | Testes do reducer e da leitura do `localStorage` |
| `prisma/schema.prisma` + nova migração | `flow_catalog.optional_slots`, `user_flow_progress.optativas` |
| `src/server/flow.ts`, `app/api/disciplinas/route.ts`, `app/api/progress/route.ts` | Ler/gravar N e escolhas |
| `app/api/flows/[flowCode]/optional-slots/route.ts` (criar) | Editar N |
| `src/server/sigaa/import-flow.ts`, `app/api/sigaa-import/route.ts`, `app/nova-matriz/NewMatrixForm.tsx` | N na importação |
| `src/ui/diagram/OptionalSlotDialog.tsx` (criar), `CourseDiagram.tsx`, `DisciplineCard.tsx`, `src/App.tsx`, `src/components/panels/Sidebar.tsx` | Interface |

---

### Task 1: Montagem dos cartões (núcleo puro)

**Files:**
- Modify: `src/core/types.ts`
- Create: `src/core/optional-slots.ts`
- Test: `src/core/optional-slots.test.ts`

**Interfaces:**
- Produces:
  - `Disciplina.optionalSlot?: { chosenId: number | null }` (presente só em cartões).
  - `export interface SlotPosition { id: number; nome: string; periodoIdeal: number }`
  - `export function buildSlotPositions(count: number, lastPeriod: number): SlotPosition[]`
  - `export interface PlannerData { disciplinas: Disciplina[]; catalog: Disciplina[] }`
  - `export function buildPlannerData(items: Disciplina[], optionalSlots: number | null, choices: Record<string, number>): PlannerData`
  - `export function isSlotId(id: number): boolean` (`id < 0`)

Regras que a implementação deve seguir:
- `buildSlotPositions`: aloca ids `-1, -2, …` em ordem de posicionamento, do `lastPeriod` para trás, 2 por período; se `count > 2 * lastPeriod`, o excedente vai para `lastPeriod`. Os nomes são `Optativa ` + romano (`I`, `II`, …) pela ordem de exibição: período crescente e, dentro do período, id decrescente (mais negativo primeiro). Assim, reduzir N esconde os ids mais negativos e preserva as escolhas dos demais.
- `buildPlannerData` com `optionalSlots === null`: retorna `{ disciplinas: items, catalog: [] }` intacto.
- Com N definido: `catalog` = itens `tipo === "optativa"`; `disciplinas` = obrigatórias + cartões. `lastPeriod` = maior `periodoIdeal` entre as obrigatórias (1 se não houver).
- Cartão com escolha válida (id existe em `catalog` e não foi usado por cartão anterior na ordem de exibição): `nome` = nome da optativa, `cargaHoraria`/`creditos` dela, `optionalSlot.chosenId` = id. Pré-requisitos: ids obrigatórios presentes ficam; id de optativa escolhida em outro cartão vira o id desse cartão; qualquer outro é descartado. Cartão vazio: `preRequisitos: []`, `cargaHoraria: 0`, `creditos: 0`, `tipo: "optativa"`, `chosenId: null`.
- Obrigatórias que listam uma optativa como pré-requisito recebem o mesmo remapeamento.

- [ ] **Step 1: Escrever os testes que falham** em `src/core/optional-slots.test.ts` (adicione ao script `"test"`):

```ts
it("places five slots backwards from the last period, two per period", () => {
  const slots = buildSlotPositions(5, 9);
  assert.deepEqual(slots.map((s) => [s.nome, s.periodoIdeal]), [
    ["Optativa I", 7], ["Optativa II", 8], ["Optativa III", 8], ["Optativa IV", 9], ["Optativa V", 9]
  ]);
  assert.deepEqual(slots.map((s) => s.id).sort((a, b) => b - a), [-1, -2, -3, -4, -5]);
});
it("keeps remaining slot ids when the count shrinks", () => {
  const ids = (n: number) => new Set(buildSlotPositions(n, 9).map((s) => s.id));
  assert.ok([...ids(4)].every((id) => ids(5).has(id)));
  assert.ok(!ids(4).has(-5));
});
it("stacks overflow slots in the last period", () => {
  const slots = buildSlotPositions(20, 9);
  assert.equal(slots.length, 20);
  assert.equal(slots.filter((s) => s.periodoIdeal === 9).length, 4);
});
it("returns legacy items untouched when optionalSlots is null");          // items === result.disciplinas, catalog []
it("replaces catalog optativas with empty slots");                        // 2 obrig + 3 optativas, N=2 → 4 disciplinas, catalog 3, slots chosenId null, preRequisitos []
it("fills a slot with the chosen optativa name and its mandatory prerequisites");
it("remaps a prerequisite on an optativa held by another slot");          // Y requires X; X in -1, Y in -2 → slot -2 preRequisitos [-1]
it("drops a prerequisite on an optativa not held by any slot");
it("shows a slot as empty when its choice is unknown");                   // choices { "-1": 999 } → chosenId null
it("uses a duplicated choice only in the first slot");                    // same id in -1 and -2
it("simulates slots instead of the catalog");                             // buildSimulationPlan(planner.disciplinas, …).remainingCount === obrigatórias + N
it("reports infeasible plans for mutually dependent slots");              // X⇄Y in two slots → feasible false
```

Os `it` sem corpo acima indicam nome e asserção; escreva o corpo com uma fábrica `item(id, tipo, periodo, preRequisitos)`.

- [ ] **Step 2:** `npm test` → FAIL (módulo `optional-slots` inexistente).
- [ ] **Step 3:** Implementar `src/core/optional-slots.ts` e o campo em `types.ts` conforme as regras acima.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint` → tudo passa.
- [ ] **Step 5:** Commit: `feat: build optional course slots for curriculum planning`

---

### Task 2: Escolhas no estado acadêmico

**Files:**
- Modify: `src/core/state.ts`, `src/core/persistence.ts`
- Test: `src/core/state.test.ts` (adicionar ao script `"test"`)

**Interfaces:**
- Consumes: `isSlotId` (Task 1).
- Produces:
  - `AcademicState.optativas: Record<string, number>` (chave = id do cartão como string); `initialAcademicState.optativas = {}`.
  - Ações: `{ type: "CHOOSE_OPTATIVA"; slotId: number; itemId: number }`, `{ type: "CLEAR_OPTATIVA"; slotId: number }`.
  - `export function sanitizeAcademicState(state: AcademicState): AcademicState` — normaliza `optativas` ausente para `{}` e remove de `cursando`/`concluidas` ids de cartão sem escolha.

Regras: `CHOOSE_OPTATIVA` grava a escolha e mantém o andamento do cartão. `CLEAR_OPTATIVA` apaga a escolha e retira o cartão de `cursando` e `concluidas`. `HYDRATE` passa por `sanitizeAcademicState`. `loadAcademicState` aceita estado sem `optativas` e rejeita `optativas` que não seja objeto de números.

- [ ] **Step 1: Testes que falham:**

```ts
it("keeps slot progress when the chosen optativa changes");    // concluidas [-1], CHOOSE -1→7 then -1→8 → concluidas [-1], optativas {"-1": 8}
it("clears slot progress with the choice");                     // CLEAR -1 → optativas {}, concluidas sem -1
it("drops progress of slots without a choice on hydrate");      // HYDRATE com concluidas [3, -2], optativas {} → [3]
it("hydrates states saved before optativas existed");           // HYDRATE sem campo optativas → optativas {}
```
Para `loadAcademicState`, teste com um `localStorage` falso em `globalThis` (objeto com `getItem`) e `globalThis.window = globalThis`: JSON sem `optativas` → retorna estado com `optativas: {}`.

- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint` → passa.
- [ ] **Step 5:** Commit: `feat: store optional slot choices in academic state`

---

### Task 3: Persistência no banco e APIs

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/202610190001_optional_slots/migration.sql`
- Modify: `src/server/flow.ts`, `app/api/disciplinas/route.ts`, `app/api/progress/route.ts`
- Create: `app/api/flows/[flowCode]/optional-slots/route.ts`

**Interfaces:**
- Consumes: `AcademicState.optativas` (Task 2).
- Produces:
  - Prisma: `FlowCatalog.optionalSlots Int? @map("optional_slots")`; `UserFlowProgress.optativas Json @default("{}")`.
  - `export async function getFlowOptionalSlots(flowCode: string): Promise<number | null>` em `flow.ts`.
  - `GET /api/disciplinas?flow=X` → `{ flowCode, total, disciplinas, optionalSlots: number | null }`.
  - `GET/PUT /api/progress` leem/gravam `optativas`.
  - `PATCH /api/flows/[flowCode]/optional-slots` body `{ optionalSlots: number }` → 200 `{ optionalSlots }`; 401 sem sessão; 400 fora de 0–20 ou não inteiro (mensagem "Informe um número de optativas entre 0 e 20."); 404 se a matriz não está em `flow_catalog`.

SQL da migração:
```sql
ALTER TABLE "flow_catalog" ADD COLUMN "optional_slots" INTEGER;
ALTER TABLE "user_flow_progress" ADD COLUMN "optativas" JSONB NOT NULL DEFAULT '{}';
```

- [ ] **Step 1:** Editar schema e criar a migração; `npx prisma generate`.
- [ ] **Step 2:** Implementar `getFlowOptionalSlots`, os campos nas rotas e a rota PATCH (autorização igual a `app/api/sigaa-import/route.ts`). Em `/api/progress`, validar `optativas` recebido como objeto de números; ausente → `{}`.
- [ ] **Step 3:** `npm test && npm run typecheck && npm run lint` → passa.
- [ ] **Step 4:** **Pedir confirmação ao usuário** e então `npx prisma migrate deploy`. Esperado: `202610190001_optional_slots` aplicada. Depois, `curl -s "http://localhost:3123/api/disciplinas?flow=sigaa-ufg-69673254-118188393"` (dev server rodando) → JSON com `"optionalSlots":null`.
- [ ] **Step 5:** Commit: `feat: persist optional slot count and choices`

---

### Task 4: N na importação

**Files:**
- Modify: `src/server/sigaa/import-flow.ts`, `app/api/sigaa-import/route.ts`, `app/nova-matriz/NewMatrixForm.tsx`

**Interfaces:**
- Consumes: `FlowCatalog.optionalSlots` (Task 3).
- Produces:
  - `publishSigaaCurriculum(course: SigaaCourse, snapshot: SigaaCurriculumSnapshot, optionalSlots: number)` grava `optionalSlots` no `flowCatalog.upsert` (create e update).
  - `GET ?resource=preview` acrescenta `savedOptionalSlots: number | null` (do catálogo, pelo `makeFlowCode`) e `pppUrl: string` = `https://sigaa.sistemas.ufg.br/sigaa/public/curso/ppp.jsf?lc=pt_BR&id=<courseId>`.
  - `POST` exige `optionalSlots` inteiro 0–20; senão 400 "Informe quantas optativas o curso exige (0 a 20)."

Interface da prévia: campo numérico obrigatório **"Quantas optativas o curso exige?"**, pré-preenchido com `savedOptionalSlots` quando houver, vazio caso contrário; ajuda: **"O SIGAA não informa esse número. Consulte o PPC do curso."** e link **"Projeto Pedagógico no SIGAA (pode estar desatualizado)"** para `pppUrl`. O botão de importar fica desabilitado enquanto o campo estiver vazio ou inválido.

- [ ] **Step 1:** Implementar servidor e rota.
- [ ] **Step 2:** Implementar o campo no formulário.
- [ ] **Step 3:** `npm test && npm run typecheck && npm run lint` → passa.
- [ ] **Step 4:** Commit: `feat: ask for required optional courses on SIGAA import`

---

### Task 5: Interface do diagrama e da barra lateral

**Files:**
- Create: `src/ui/diagram/OptionalSlotDialog.tsx`
- Modify: `src/ui/diagram/CourseDiagram.tsx`, `src/ui/diagram/DisciplineCard.tsx`, `src/App.tsx`, `src/components/panels/Sidebar.tsx`

**Interfaces:**
- Consumes: `buildPlannerData`, `isSlotId` (Task 1); ações `CHOOSE_OPTATIVA`/`CLEAR_OPTATIVA` (Task 2); `optionalSlots` de `/api/disciplinas` e `PATCH /api/flows/[flowCode]/optional-slots` (Task 3).
- Produces:
  - `CourseDiagram` recebe `onOpenSlot: (slotId: number) => void`; clique em cartão com `optionalSlot` chama `onOpenSlot` em vez de ciclar status.
  - `OptionalSlotDialog` props: `{ slot: Disciplina; catalog: Disciplina[]; takenIds: Set<number>; state: AcademicState; dispatch: React.Dispatch<AcademicAction>; onClose: () => void }`.

Comportamento:
- `App` guarda `optionalSlots` vindo da API e passa `buildPlannerData(disciplinas, optionalSlots, state.optativas).disciplinas` para diagrama, resumo, "pendentes disponíveis" e simulação.
- `DisciplineCard`: cartão vazio mostra "Optativa I" com borda tracejada; preenchido mostra o nome da optativa e, abaixo, o rótulo do cartão ("Optativa I") em fonte menor. Cartão de optativa é sempre clicável, mesmo bloqueado.
- Diálogo (título = rótulo do cartão): campo de busca filtrando o catálogo por nome ou código, lista sem as `takenIds` de outros cartões, botões **Pendente / Cursando / Concluída** (os dois últimos desabilitados sem escolha; "Cursando" desabilitado se o status calculado for "bloqueada"), botão **Limpar escolha**, e aviso **"Requer {nome}, que não está em nenhum cartão."** para cada pré-requisito optativo da escolha que não está em cartão. Fecha com Esc e clique fora.
- `Sidebar`: quando `optionalSlots !== null` e o usuário está autenticado, painel **"Optativas exigidas"** com campo numérico e botão **"Salvar"** que chama o PATCH; em sucesso, atualiza `optionalSlots` no `App`; erro aparece no painel em pt-BR.

- [ ] **Step 1:** Implementar componentes e ligações.
- [ ] **Step 2:** `npm test && npm run typecheck && npm run lint` → passa.
- [ ] **Step 3:** Verificação no navegador com `npm run dev` (porta 3123), matriz `cc-2024`: diagrama idêntico ao atual (legado intacto).
- [ ] **Step 4:** Commit: `feat: show optional course slots in the diagram`

---

### Task 6: Ativar na CICOMP-BI-4 e verificar de ponta a ponta

- [ ] **Step 1:** **Com confirmação do usuário**, gravar N = 5 na matriz importada: `UPDATE flow_catalog SET optional_slots = 5 WHERE flow_code = 'sigaa-ufg-69673254-118188393'` (via script `tsx` com Prisma, não pela interface, pois a rota exige login).
- [ ] **Step 2:** No navegador, matriz CICOMP-BI-4: 39 obrigatórias + 5 cartões (7º: 1, 8º: 2, 9º: 2); nenhuma das 94 optativas como cartão próprio; "Pendentes após o semestre atual" = 44 sem progresso.
- [ ] **Step 3:** Abrir "Optativa I", escolher "Redes Neurais Profundas", marcar Cursando → cartão mostra o nome, borda de cursando; recarregar a página → escolha e status persistem (localStorage).
- [ ] **Step 4:** Atualizar `docs/sigaa-matrix-import-plan.md` ("Estado da migração"): optativas viram cartões; N informado na importação.
- [ ] **Step 5:** Commit: `docs: record optional slots in SIGAA import plan`
