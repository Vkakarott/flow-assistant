# Assistente de Fluxo Acadêmico

Aplicação para acompanhar o progresso em matrizes curriculares públicas do SIGAA e visualizar pré-requisitos como um grafo de disciplinas.

## Como funciona

- Matrizes são importadas pela interface autenticada `/nova-matriz`, com seleção de curso e versão.
- A prévia mostra disciplinas, períodos, carga horária, natureza e requisitos encontrados nos detalhes públicos dos componentes.
- O planejador usa um modelo interno normalizado e salva matrizes importadas no PostgreSQL.
- Clique em uma disciplina disponível para marcá-la como cursando; clique novamente para concluí-la.
- O progresso autenticado fica em PostgreSQL; sessões sem login usam `localStorage`.

O primeiro conector atende as matrizes públicas da UFG. O formato interno isola os dados do HTML/JSF e permite adicionar outras instâncias SIGAA.

## Desenvolvimento

- `npm run dev`: ambiente de desenvolvimento
- `npm run build`: build de produção
- `npm run start`: servidor da build de produção
- `npm test`: testes do parser SIGAA
- `npm run lint`: análise estática
- `npm run typecheck`: validação de tipos
- `npm run prisma:generate`: gera client do Prisma
- `npm run db:init`: aplica migrações Prisma no banco (`prisma migrate deploy`)

Use Node.js 22 LTS (`.nvmrc` = `22`). Configure `DATABASE_URL`, `DIRECT_URL`, `NEXTAUTH_SECRET` e `NEXTAUTH_URL` em `.env.local`.

## Banco de dados

1. Aplique as migrações com `npm run db:init`.
2. Inicie a aplicação e entre com uma conta.
3. Acesse `/nova-matriz`, selecione curso e matriz, confira a prévia e importe.

## API

- `GET /api/flows`: catálogo de matrizes importadas e matrizes do usuário
- `GET /api/sigaa-import?resource=courses`: cursos públicos da UFG
- `GET /api/sigaa-import?resource=curricula&courseId=<id>`: matrizes disponíveis no curso
- `GET /api/sigaa-import?resource=preview&courseId=<id>&curriculumId=<id>`: prévia com requisitos dos componentes
- `POST /api/sigaa-import`: importa a matriz selecionada depois da revisão
- `GET /api/disciplinas?flow=<flow-code>`: carrega itens da matriz
- `GET /api/progress?flowCode=<flow-code>` e `PUT /api/progress`: lê e atualiza o progresso do usuário

As rotas de importação exigem autenticação. Elas aceitam somente IDs de cursos e matrizes encontrados na instância SIGAA configurada; a URL externa não é controlada pelo cliente.

## Autenticação

- Login: `/login`
- API de auth: `/api/auth/[...nextauth]`
- Se o email não existir, cria usuário automaticamente; se existir, valida a senha.
