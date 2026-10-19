# Design: cartões de optativa em matrizes SIGAA

## Intenção

Matrizes importadas do SIGAA trazem o catálogo inteiro de optativas do curso. Na CICOMP-BI-4 (UFG) são 94 optativas, 80 delas penduradas no "9º Período" pela própria página do SIGAA. O planejador hoje trata cada uma como disciplina a cursar: o diagrama fica com uma linha gigante e a simulação calcula 133 pendências e 27 semestres.

O aluno não cursa o catálogo, cursa uma quantidade fixa de optativas (5 na CC/UFG 2024) escolhidas por ele. O planejador deve refletir isso: **as optativas ficam fora do diagrama e da simulação e aparecem só como opção para preencher cartões de optativa** ("Optativa I… V"), como a antiga matriz `cc-2024` fazia com cartões genéricos.

## Fatos que limitam o desenho

- O SIGAA público da UFG não informa quantas optativas o curso exige. "Optativas Mínima" vem como 0. A diferença entre carga total mínima e obrigatórias (3140 − 2592 = 548 h) mistura optativas (320 h) com outras atividades (228 h). O "Relatório da Estrutura Curricular" é a mesma página, e o PPP anexado é a resolução de 2017, desatualizada para a matriz 2024.
- Consequência: **o número de optativas vem do usuário**, informado na importação e editável depois. Nada é estimado.

## Objetivos

1. Em matrizes SIGAA, o diagrama mostra obrigatórias + N cartões de optativa; as optativas do catálogo não aparecem como cartões próprios.
2. Ao clicar num cartão de optativa, o usuário escolhe no catálogo qual optativa cursou ou vai cursar, e marca o andamento (pendente, cursando, concluída).
3. Simulação, contagens e "pendentes disponíveis" consideram os N cartões, não o catálogo.
4. Importação pede N; N pode ser alterado depois na barra lateral.
5. Funciona para qualquer curso importado, sem configuração específica da UFG.

## Não objetivos

- Ler o PPC/PPP (PDF) automaticamente.
- Modelar atividades complementares, estágio ou carga horária de optativas em horas: o cartão vale uma optativa, independentemente da carga.
- Mudar o comportamento das matrizes legadas (`cc-2017`, `cc-2024`), que já têm cartões "Optativa I…" como itens comuns.

## Antiobjetivos (seria falha mesmo funcionando)

- Inventar um número de optativas e apresentá-lo como se fosse do SIGAA.
- Perder o progresso de obrigatórias ou de cartões já preenchidos ao reimportar a matriz ou mudar N.
- Deixar as 94 optativas voltarem ao diagrama ou à simulação por algum caminho.

## Decisões do usuário

- Optativas do catálogo ficam fora do diagrama e da simulação; aparecem só como opção para preencher os campos de optativa.
- Os campos de optativa são cartões dentro do diagrama, no lugar das optativas, como "Optativa I… V".
- O número de cartões é informado pelo usuário na importação e pode ser editado depois; nenhuma estimativa automática.

## Decisões do Claude (revisáveis)

- **Posição dos cartões:** a partir do último período com obrigatórias, para trás, no máximo 2 por período. Com N = 5 e último período 9: 9º → 2, 8º → 2, 7º → 1 (idêntico ao `cc-2024`). Nomes "Optativa I", "Optativa II"… em algarismos romanos, numerados do período mais cedo para o mais tarde.
- **Onde N fica guardado:** na matriz (`FlowCatalog`), valendo para todos os usuários dessa matriz. Editar N exige login, como a importação. Reimportar a matriz preserva N salvo, a menos que a importação informe outro valor.
- **Identidade dos cartões:** cada cartão tem um id sintético estável e negativo (`-1` para Optativa I, `-2` para Optativa II…), que não colide com ids de `FlowItem` (sempre positivos). O andamento (cursando/concluída) usa esses ids nas listas `cursando` e `concluidas` já existentes, então o motor de status e a simulação funcionam sem mudança de modelo.
- **Escolha da optativa:** novo campo no progresso, `optativas: Record<string, number>` (id do cartão → id do `FlowItem` optativo escolhido), salvo em `localStorage` e numa nova coluna JSON em `user_flow_progress`.
- **Cartão preenchido:** mostra o nome da optativa escolhida e herda os pré-requisitos dela. Cartão vazio não tem pré-requisitos e conta como pendência na simulação.
- **Pré-requisito que é outra optativa:** se a optativa escolhida exige uma optativa que está em outro cartão, a aresta aponta para esse cartão (id sintético), para que status e simulação respeitem a ordem. Se a optativa exigida não está em nenhum cartão, a aresta é descartada e o painel de escolha avisa "Requer <nome>, que não está em nenhum cartão". Pré-requisitos obrigatórios seguem como arestas normais.
- **Andamento exige escolha:** "Cursando" e "Concluída" só ficam disponíveis com uma optativa escolhida. Ao carregar o progresso, ids de cartões sem escolha são retirados de `cursando`/`concluidas`.
- **Progresso antigo em optativas do catálogo:** ids de optativas do catálogo já marcados (matriz importada antes desta mudança) ficam no estado, sem efeito, e não são convertidos em cartões. A CICOMP-BI-4 foi importada hoje e o usuário dispensou migração de progresso.
- **Reimportação:** o campo N vem preenchido com o valor salvo. Uma optativa escolhida que deixar de existir na matriz reimportada faz o cartão aparecer vazio, mantendo a escolha guardada.
- **Interação:** clicar num cartão de optativa abre um painel com: busca/seleção no catálogo (optativas já escolhidas em outros cartões não aparecem), andamento (Pendente / Cursando / Concluída) e "Limpar escolha". Cartões de obrigatórias continuam com o ciclo atual por clique.
- **Trocar a optativa** de um cartão mantém o andamento do cartão. Limpar a escolha volta o cartão para pendente.
- **Reduzir N** esconde os cartões excedentes; as escolhas e o andamento deles ficam guardados e reaparecem se N voltar a crescer.
- **Prévia da importação:** campo obrigatório "Quantas optativas o curso exige?" (inteiro de 0 a 20), com ajuda "Consulte o PPC do curso; o SIGAA não informa esse número", e um link para a página pública do PPP do curso no SIGAA (`/sigaa/public/curso/ppp.jsf?lc=pt_BR&id=<courseId>`), avisando que pode estar desatualizado.
- **Detecção de matriz com cartões:** uma matriz usa cartões quando o catálogo tem N definido (não nulo). Matrizes legadas têm N nulo e seguem como hoje.

## Restrições

- Texto de interface em pt-BR; código em inglês.
- Mudança de schema via nova migração Prisma (`FlowCatalog.optional_slots`, `UserFlowProgress.optativas`). Aplicar no banco remoto exige confirmação do usuário.
- A CICOMP-BI-4 já importada precisa receber N = 5 depois da migração (pela barra lateral ou por reimportação).
- Testes unitários para a montagem dos cartões (posição, nomes, ids, herança e remapeamento de pré-requisitos entre cartões, aresta descartada) e para a simulação com cartões, no mesmo padrão `node:test` do projeto.

## Deixado para o construtor

- Formato visual do painel de escolha (modal ou popover) e do campo de N na barra lateral, seguindo o estilo existente.
- Estrutura interna da transformação "itens da API + N + escolhas → lista de disciplinas do diagrama".
- Forma da rota para editar N.
