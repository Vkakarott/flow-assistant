# Plano: importar matrizes curriculares do SIGAA

## Objetivo

Substituir o JSON mantido manualmente como fonte das matrizes por uma integração que importe matrizes públicas do SIGAA. O fluxo deve aceitar diferentes cursos e versões de matriz, normalizar os dados para o modelo usado pelo planejador e montar pré-requisitos a partir dos detalhes públicos dos componentes quando disponíveis.

## Arquitetura anterior

- `scripts/seed-flow.mjs` lê um JSON local e grava itens em `FlowItem`.
- `/nova-matriz` permite enviar manualmente um JSON autenticado para `POST /api/flows`.
- `FlowItem` identifica disciplinas por `flowCode` e `id: Int`; pré-requisitos são armazenados como IDs numéricos.
- O progresso do usuário e o estado local também guardam IDs numéricos.
- As rotas públicas observadas do SIGAA separam a lista de matrizes, a página detalhada da matriz e a consulta de componentes.

## Contrato SIGAA/UFG confirmado

- A lista pública de cursos traz o ID externo do curso e permite chegar à página das matrizes.
- A página da matriz contém os períodos, os códigos, nomes, cargas, naturezas e IDs internos dos componentes nos botões JSF de detalhe.
- O detalhe do componente inclui uma tabela de expressões específicas por currículo. Por exemplo, `INF0447` na matriz `CICOMP-BI-4` lista `INF0446` como pré-requisito nessa tabela, embora a seção genérica de pré-requisitos esteja vazia.
- A coleta pública usa páginas HTML em ISO-8859-1 e postbacks JSF. O primeiro conector implementado cobre a UFG; outras instâncias ainda precisam ser registradas e verificadas.

## Estado da migração

- A interface JSON foi substituída por seleção de curso/matriz e prévia pública do SIGAA/UFG.
- `FlowCatalog` guarda instituição, curso, versão, URL de origem, checksum e data de coleta.
- `FlowItem` guarda o código SIGAA e os requisitos externos. IDs numéricos locais são mantidos estáveis pelo código SIGAA ao reimportar a mesma versão.
- Os scripts de seed por JSON e o `POST /api/flows` foram removidos.
- Progresso das matrizes legadas (`cc-2017`, `cc-2024`) não será migrado. Os dados continuam no banco, sem correspondência com as matrizes SIGAA; o progresso recomeça na matriz importada.
- Expressões com vários códigos são preservadas. Expressões só com "E" (todos exigidos, ex.: `( INF0333 E INF0409 )`) viram uma aresta por código; expressões com "OU" ou outros termos são avisadas na prévia e não geram arestas.
- A importação transacional bloqueia snapshots com itens ilegíveis, sem link de detalhe ou com falha ao consultar requisitos. Avisos de relações externas ou ambíguas permanecem revisáveis.
- Optativas do catálogo SIGAA não entram no diagrama nem na simulação. Cada matriz guarda quantas optativas o curso exige (`flow_catalog.optional_slots`), informado na importação porque o SIGAA não publica esse número; o diagrama mostra cartões "Optativa I… N" que o usuário preenche escolhendo uma optativa do catálogo. Ver `docs/superpowers/specs/2026-10-19-optativas-slots-design.md`.
- A entrega atual cobre catálogo e matrizes públicas de graduação da UFG; a arquitetura de conectores para outras instâncias SIGAA, e histórico de revisões permanecem como próximas etapas.

## Decisões de produto e arquitetura

1. **SIGAA passa a ser a fonte primária.** JSON deixa de ser o formato operacional de criação e atualização de matrizes.
2. **Importação por instituição, curso e versão da matriz.** Não presumir IDs específicos da UFG nem reutilizar o nome do curso como identificador global.
3. **Conectores por instância SIGAA.** Cada instância define sua URL-base e particularidades de rotas/formulários; a primeira implementação atende UFG e deixa essa fronteira extensível.
4. **Dados externos mantêm seus códigos.** Usar o código SIGAA do componente como chave estável (`INF0446`), sem depender de IDs sequenciais locais.
5. **Importar, validar e só então publicar.** Uma resposta HTML parcial, uma mudança de layout ou um pré-requisito não resolvido não pode apagar a última matriz válida.
6. **Separar matriz de oferta.** Matriz representa disciplinas e período recomendado; turmas ofertadas por ano/semestre são uma futura fonte/domínio de dados.

## Modelo de dados alvo

- `Institution`: nome, chave interna, URL-base SIGAA e configuração do conector.
- `Course`: instituição, ID externo do curso, nome, unidade, campus, modalidade e nível.
- `Curriculum`: curso, ID externo da matriz, código oficial, vigência, carga horária mínima e prazos; estado da importação e data de atualização.
- `CurriculumItem`: matriz, código externo do componente, nome, período recomendado, carga horária e natureza (obrigatória/optativa).
- `Component`: instituição e código externo, detalhes públicos e fonte/data da coleta.
- `CurriculumPrerequisite`: relação entre componente e pré-requisito, incluindo tipo (pré-requisito ou co-requisito) e expressão/alternativas quando o SIGAA as expuser.
- Identificadores internos podem continuar numéricos para compatibilidade; códigos externos são únicos dentro da instituição e passam a ser a identidade de integração.

Decisão (2026-10-19): o progresso das matrizes legadas não será migrado. Não há mapa de IDs antigos para códigos SIGAA; `concluidas` e `cursando` antigos permanecem associados ao fluxo legado.

## Fluxo de importação

1. Usuário escolhe uma instituição SIGAA e localiza um curso pelo catálogo público; oferecer entrada por URL pública como alternativa quando a descoberta não estiver disponível.
2. Conector busca e interpreta cursos e matrizes, preservando IDs e códigos externos.
3. Ao selecionar uma matriz, coletar seus itens, períodos recomendados, carga horária e natureza.
4. Resolver os componentes pelo código nas páginas públicas de detalhes e coletar pré-requisitos, co-requisitos, equivalências e ementa quando disponíveis.
5. Converter a resposta de cada instância para um formato interno canônico, independente do HTML/JSF de origem.
6. Validar códigos únicos, períodos, cargas, relações existentes, ciclos e campos obrigatórios. Classificar itens com dados ausentes ou relações ambíguas.
7. Mostrar uma prévia em pt-BR com totais por período, itens optativos e avisos de pré-requisitos ausentes.
8. Publicar como uma nova revisão da matriz em uma transação. Trocar a revisão ativa apenas após a validação completa e manter histórico da revisão anterior.

## Fases de implementação

### Fase 1 — Confirmar contrato público do SIGAA

- Capturar amostras reais de HTML das páginas de catálogo, matrizes e detalhes de componentes da UFG.
- Investigar o fluxo JSF necessário para consultas com filtros e formulários POST.
- Confirmar se pré-requisitos, co-requisitos, equivalências e múltiplos grupos aparecem publicamente e como são representados.
- Registrar limites conhecidos: páginas indisponíveis, campos ausentes e variações entre instituições.

**Saída:** fixtures HTML sanitizadas e contrato do primeiro conector, incluindo cobertura de campos.

### Fase 2 — Separar domínio interno da origem

- Introduzir códigos externos e entidades de curso/matriz/componente.
- Atualizar leitura do diagrama para converter o domínio canônico em `Disciplina`.
- Manter dados legados intactos, sem migrar progresso para as matrizes SIGAA.
- Tratar expressões de pré-requisitos sem achatá-las incorretamente em uma lista simples; definir compatibilidade do motor do grafo para alternativas e co-requisitos.

**Saída:** o planejador funciona a partir do novo domínio, ainda que alimentado por fixture durante o desenvolvimento.

### Fase 3 — Conector e importador UFG

- Implementar cliente de leitura com timeout, limite de resposta, identificação do serviço e cache.
- Restringir hosts às instâncias configuradas para evitar requisições a destinos arbitrários.
- Implementar descoberta de cursos/matrizes e extração por código de componente.
- Normalizar conteúdo, remover HTML e validar todas as relações antes de persistir.
- Armazenar URL de origem, instante da coleta, revisão e checksum para auditoria e reimportação.

**Saída:** importação reproduzível de uma matriz UFG completa sem JSON de entrada.

### Fase 4 — UX de importação

- Substituir o formulário `/nova-matriz` baseado em JSON por seleção de instituição, curso e matriz.
- Apresentar prévia, progresso, avisos e resumo dos dados extraídos.
- Permitir cancelar sem alterar a matriz ativa e reimportar para uma nova revisão.
- Manter o texto de interface em pt-BR e não expor detalhes internos do parser.

**Saída:** fluxo de importação utilizável por alguém sem conhecimento de IDs internos ou estrutura JSON.

### Fase 5 — Generalizar para outras matrizes/instâncias

- Criar interface comum de conector e testes de contrato compartilhados.
- Adicionar instâncias SIGAA por configuração validada; só criar adaptadores específicos se diferenças reais de HTML/formulário exigirem.
- Documentar como registrar uma instância e avaliar se uma matriz é importável.
- Incluir monitoramento de falhas de parsing e sinalizar quando a origem mudar.

**Saída:** adicionar uma nova instituição ou matriz sem alterar o domínio, o diagrama ou o motor de progresso.

## Critérios de aceite

- É possível encontrar e importar qualquer matriz pública suportada pela instância configurada, sem editar JSON ou código de IDs de curso/matriz.
- Cada disciplina mantém código oficial, período, carga horária e natureza.
- Pré-requisitos são associados por código; alternativas e co-requisitos mantêm sua semântica ou aparecem como não suportados na prévia, sem inventar relações.
- Uma coleta incompleta ou incompatível não substitui a matriz ativa.
- Reimportar uma matriz cria uma revisão auditável e não duplica itens.
- Progresso em matrizes SIGAA é preservado entre reimportações da mesma versão (IDs estáveis por código SIGAA).
- O planejador e o diagrama continuam consumindo um domínio interno estável, sem depender de HTML do SIGAA.

## Riscos e respostas

- **HTML/JSF muda:** fixtures de regressão, parser versionado por instância, validação estrita e publicação por revisão.
- **Pré-requisito não consta no detalhe:** não inferir pela ordem dos períodos; manter a aresta ausente e reportar cobertura incompleta.
- **Regras com grupos/alternativas:** modelar expressão de requisito antes de adaptá-la ao motor; evitar tratar uma alternativa como se todas fossem obrigatórias.
- **IDs antigos não são estáveis:** progresso legado não é migrado; matrizes SIGAA usam o código oficial como identidade.
- **Instâncias variam:** configuração e adaptadores isolados; primeira entrega limitada a UFG sem acoplar o modelo à UFG.
- **Disponibilidade/limites do SIGAA:** cachear consultas, usar timeout e backoff, e nunca depender de scraping ao abrir o diagrama.

## Fora do primeiro corte

- Consulta e sincronização de turmas por ano/semestre.
- Notas, matrículas, dados de alunos ou qualquer conteúdo autenticado/pessoal.
- Importação de sistemas acadêmicos que não sejam SIGAA.
- Scraping frequente em tempo real para renderizar a página do planejador.
