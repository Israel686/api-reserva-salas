# API de Reserva de Salas

API REST para gerenciamento e reserva de salas e laboratórios, permitindo que usuários cadastrem contas, se autentiquem e realizem reservas de espaços em dias e horários específicos, sem conflitos de agenda.

Projeto desenvolvido como avaliação prática da disciplina de Desenvolvimento de API Backend.

## Funcionalidades

- **Usuários**: cadastro, login e autenticação via JWT.
- **Salas**: cadastro, consulta, atualização e exclusão, respeitando permissões administrativas.
- **Reservas**: criação, consulta e cancelamento, com validação de conflito de horário para a mesma sala.
- **Validação**: validação dos dados recebidos em todas as requisições.
- **Segurança**: armazenamento de senhas com hash e controle de acesso por papel de usuário.
- **Tratamento de erros**: uso correto de códigos HTTP e padronização das respostas da API.
- **Testes**: cobertura automatizada dos principais recursos.

## Tecnologias

- [Node.js](https://nodejs.org/)
- [Express 5](https://expressjs.com/)
- [TypeScript](https://www.typescriptlang.org/)
- [Prisma](https://www.prisma.io/) (ORM)
- [PostgreSQL](https://www.postgresql.org/) (banco de dados)
- [Zod](https://zod.dev/) (validação de entrada)
- [bcrypt](https://github.com/kelektiv/node.bcrypt.js) (hash de senhas)
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) (tokens JWT)
- [Vitest](https://vitest.dev/) e [Supertest](https://github.com/ladjs/supertest) (testes)
- [tsx](https://github.com/privatenumber/tsx) (execução em desenvolvimento)

## Pré-requisitos

- Node.js 18 ou superior
- PostgreSQL em execução (local ou remoto)

## Como executar o projeto

1. Clone o repositório e instale as dependências:

   ```bash
   npm install
   ```

2. Copie o arquivo de variáveis de ambiente:

   ```bash
   cp .env.example .env
   ```

   Edite o `.env`:

   | Variável         | Descrição                                            |
   | ---------------- | ---------------------------------------------------- |
   | `DATABASE_URL`   | Credenciais do seu PostgreSQL                        |
   | `ADMIN_EMAIL`    | E-mail do administrador inicial                      |
   | `ADMIN_NAME`     | Nome do administrador inicial (opcional)             |
   | `ADMIN_PASSWORD` | Senha do administrador inicial                       |
   | `JWT_SECRET`     | Segredo de assinatura dos tokens JWT (mínimo de 32 caracteres) |
   | `JWT_EXPIRES_IN` | Validade do token, com unidade, como `15m`, `1h` ou `7d` (opcional, padrão `1h`) |
   | `PORT`           | Porta da API (opcional, padrão `3000`)               |

   Para gerar um `JWT_SECRET` aleatório:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   Se `JWT_SECRET` faltar ou tiver menos de 32 caracteres, a aplicação não sobe. O `.env` é ignorado pelo Git. Nunca commite a senha do administrador nem o segredo do JWT.

3. Gere o client do Prisma:

   ```bash
   npx prisma generate
   ```

4. Aplique as migrations no banco:

   ```bash
   npx prisma migrate dev
   ```

5. Crie o usuário administrador inicial:

   ```bash
   npx prisma db seed
   ```

   O seed é idempotente: se o administrador já existir, nada é alterado, inclusive a senha, que não é sobrescrita. Para trocá-la, remova o usuário antes de rodar o seed novamente.

6. Inicie o servidor em modo de desenvolvimento:

   ```bash
   npm run dev
   ```

   A API ficará disponível em `http://localhost:3000`.

7. Para verificar se o servidor está no ar, acesse:

   ```
   GET http://localhost:3000/health
   ```

   Resposta esperada:

   ```json
   { "status": "ok" }
   ```

## Endpoints

### Usuários (`/users`)

| Método | Rota     | Descrição                          | Acesso  | Respostas           |
| ------ | -------- | ---------------------------------- | ------- | ------------------- |
| `POST` | `/users` | Cadastra um usuário (papel `USER`) | Público | `201`, `400`, `409` |

Corpo de `POST /users`:

```json
{ "name": "Maria", "email": "maria@exemplo.com", "password": "minimo8chars" }
```

- `name`: texto não vazio
- `email`: e-mail válido, até 254 caracteres; guardado em minúsculas, e a unicidade ignora maiúsculas (`409` se já existir)
- `password`: de 8 caracteres até 72 bytes (limite do bcrypt)
- O papel é sempre `USER`; o cliente não escolhe. A resposta nunca inclui a senha nem o hash.

### Autenticação (`/auth`)

| Método | Rota          | Descrição                          | Acesso   | Respostas           |
| ------ | ------------- | ---------------------------------- | -------- | ------------------- |
| `POST` | `/auth/login` | Faz login e devolve um token JWT   | Público  | `200`, `400`, `401` |
| `GET`  | `/auth/me`    | Devolve o usuário do token         | Logado   | `200`, `401`        |

Corpo de `POST /auth/login`:

```json
{ "email": "admin@exemplo.com", "password": "sua-senha" }
```

A resposta do login é `{ "token": "<jwt>", "user": { "id", "name", "email", "role" } }`. E-mail inexistente e senha errada devolvem a mesma mensagem `401`, para não revelar quais e-mails existem.

As rotas protegidas exigem o cabeçalho `Authorization: Bearer <token>`. O token (HS256) carrega `sub`, `role` e `iss` e expira conforme `JWT_EXPIRES_IN`. Ele é assinado, não criptografado: não coloque dados sensíveis nele.

- `401`: token ausente, malformado, inválido ou expirado
- `403`: token válido, mas o papel do usuário não tem permissão para a ação

### Salas (`/rooms`)

| Método   | Rota         | Descrição                | Acesso  | Respostas                         |
| -------- | ------------ | ------------------------ | ------- | --------------------------------- |
| `GET`    | `/rooms`     | Lista todas as salas     | Logado  | `200`, `401`                      |
| `GET`    | `/rooms/:id` | Busca uma sala por id    | Logado  | `200`, `400`, `401`, `404`        |
| `POST`   | `/rooms`     | Cria uma sala            | `ADMIN` | `201`, `400`, `401`, `403`, `409` |
| `PATCH`  | `/rooms/:id` | Atualização parcial      | `ADMIN` | `200`, `400`, `401`, `403`, `404`, `409` |
| `DELETE` | `/rooms/:id` | Remove uma sala          | `ADMIN` | `204`, `400`, `401`, `403`, `404`, `409` |

Corpo de `POST /rooms`:

```json
{ "number": 101, "type": "CLASSROOM", "active": true }
```

- `number`: inteiro positivo, obrigatório
- `type`: `LABORATORY` ou `CLASSROOM`, obrigatório
- `active`: booleano, opcional (padrão `true`)

O par `type` + `number` é único. Criar uma sala duplicada retorna `409`.

`PATCH` aceita qualquer subconjunto desses campos, exigindo ao menos um. Uma sala com reservas vinculadas não pode ser excluída (`409`). `id` e `number` aceitam no máximo `2147483647` (limite do `INT` do PostgreSQL); acima disso a resposta é `400`.

### Reservas (`/reservations`)

| Método  | Rota                       | Descrição                                   | Acesso                | Respostas                                |
| ------- | -------------------------- | ------------------------------------------- | --------------------- | ---------------------------------------- |
| `POST`  | `/reservations`            | Cria uma reserva para o usuário do token    | Logado                | `201`, `400`, `401`, `404`, `409`, `422` |
| `GET`   | `/reservations/me`         | Lista as reservas do usuário do token       | Logado                | `200`, `401`                             |
| `GET`   | `/reservations`            | Lista as reservas de todos os usuários      | `ADMIN`               | `200`, `401`, `403`                      |
| `PATCH` | `/reservations/:id/cancel` | Cancela uma reserva                         | Dono da reserva ou `ADMIN` | `200`, `400`, `401`, `403`, `404`, `409` |

Corpo de `POST /reservations`:

```json
{ "roomId": 1, "start": "2026-12-10T08:00:00Z", "end": "2026-12-10T10:00:00Z" }
```

- `start` e `end`: data e hora ISO 8601; a reserva dura de 30 minutos a 4 horas e não pode começar no passado
- `404` se a sala não existe, `422` se a sala está inativa e `409` se já há reserva ativa no horário
- `GET /reservations/me` e `GET /reservations` devolvem as reservas ordenadas pelo início, com os dados da sala (`room`). A listagem do administrador inclui também o usuário (`user`, com `id`, `name` e `email`)

### Demonstração (`/demo`)

Com o servidor rodando, acesse `http://localhost:3000/demo`. A página estática em `public/` permite verificar a API, cadastrar, entrar (o token fica só em memória), consultar o perfil, executar o CRUD de salas e criar e cancelar reservas, exibindo status e resposta de cada requisição. Criar, alterar e excluir salas exige entrar com um administrador, que também vê a aba "Todas as reservas" com as reservas de todos os usuários.

### Exemplos de requisições (Postman)

A coleção `postman/api-reserva-salas.postman_collection.json` traz requisições de exemplo para todas as rotas, com verificações automáticas de status e de conteúdo. Ela cobre o cadastro e o login, o CRUD de salas e as reservas, incluindo os casos de erro (`400`, `401`, `403`, `404`, `409` e `422`), o conflito de horário, o cancelamento e a listagem do administrador.

1. Suba o banco e a API (`npm run dev`) e garanta que o administrador existe (`npx prisma db seed`).
2. No Postman, use **Import** e escolha o arquivo da coleção.
3. Na aba **Variables** da coleção, ajuste `adminEmail` e `adminPassword` para os valores do seu `.env`. `baseUrl` já aponta para `http://localhost:3000`.
4. Rode a coleção inteira no **Collection Runner**, na ordem. As requisições dependem das anteriores: elas guardam tokens e ids em variáveis da coleção.

Também dá para rodar pelo terminal com o [Newman](https://github.com/postmanlabs/newman):

```bash
npx newman run postman/api-reserva-salas.postman_collection.json \
  --env-var adminEmail=<ADMIN_EMAIL> --env-var adminPassword=<ADMIN_PASSWORD>
```

Cada execução cria um usuário e uma sala novos, então a coleção pode ser repetida sem limpar o banco.

### Formato de erro

Todas as respostas de erro seguem o mesmo formato:

```json
{ "message": "Sala não encontrada" }
```

Erros de validação incluem o detalhamento por campo:

```json
{
  "message": "Dados inválidos",
  "errors": [{ "field": "number", "message": "number deve ser maior que zero" }]
}
```

## Scripts disponíveis

| Comando                  | Descrição                                    |
| ------------------------ | -------------------------------------------- |
| `npm run dev`            | Inicia o servidor com hot-reload (tsx watch) |
| `npm test`               | Roda a suíte de testes uma vez               |
| `npm run test:watch`     | Roda os testes em modo observação            |
| `npm run test:coverage`  | Roda os testes com relatório de cobertura    |
| `npm run typecheck`      | Verifica os tipos do projeto sem gerar build |
| `npx prisma generate`    | Regenera o client do Prisma                  |
| `npx prisma migrate dev` | Aplica as migrations pendentes               |
| `npx prisma db seed`     | Cria o usuário administrador inicial         |
| `npx prisma studio`      | Abre a interface visual do banco             |

Rode `npx prisma generate` sempre que o `schema.prisma` mudar. Um client desatualizado não enxerga colunas novas e devolve registros sem elas, sem erro algum.

## Testes

Stack: [Vitest](https://vitest.dev/) como runner e [Supertest](https://github.com/ladjs/supertest) para exercitar a API pela camada HTTP.

Os testes de integração rodam contra um PostgreSQL real, em um banco separado do de desenvolvimento. Antes da suíte, o banco de teste é criado se não existir e as migrations são aplicadas; antes de cada teste, as tabelas são truncadas.

Configure o banco de teste:

```bash
cp .env.test.example .env.test
```

O `.env.test` também precisa de `JWT_SECRET` (mínimo de 32 caracteres), usado só nos testes. A `DATABASE_URL` do `.env.test` precisa ter `test` no nome do banco. A suíte se recusa a rodar caso contrário, justamente para não apagar o banco de desenvolvimento por engano.

```bash
npm test
```

Arquivos de teste de integração:

| Arquivo | Cobre |
| ------- | ----- |
| `health.test.ts` | `/health`, rota inexistente e JSON malformado |
| `room.routes.test.ts` | CRUD de salas e autorização (`401`/`403`) |
| `user.routes.test.ts` | Cadastro: resposta sem hash, senha em bcrypt, papel sempre `USER`, e-mail normalizado e único sem diferenciar maiúsculas, validação de `name`, `email` e `password` (incluindo o limite de 72 bytes) |
| `auth.routes.test.ts` | Login e `/auth/me` |
| `reservation.routes.test.ts` | Criação de reservas (usuário do token, fusos, `401`, `404`, `422`), validação de datas e horários (passado, fim antes do início, duração mínima e máxima), `GET /reservations/me`, `GET /reservations` (somente `ADMIN`) e cancelamento com permissões (`403`, `404`, `409`) |
| `reservation-conflict.test.ts` | Regra de conflito de horário na mesma sala: sobreposição (`409`), reservas adjacentes, outra sala ou outro dia, reservas canceladas, ordem das verificações e requisições simultâneas |

Organização:

```
tests/
├── helpers/     # Factories de User, Room e Reservation e helpers de token
├── integration/ # Requisições HTTP de ponta a ponta contra o banco real
├── setup/       # Criação do banco, migrations e limpeza entre testes
└── unit/        # Funções isoladas, sem banco
```

A aplicação Express mora em `src/app.ts` e o `src/server.ts` apenas sobe o listener. Essa separação permite que o Supertest importe o app sem abrir uma porta.

## Modelo de dados

| Entidade      | Campos                                                       |
| ------------- | ------------------------------------------------------------ |
| `User`        | `id`, `name`, `email` (único), `passwordHash`, `role`         |
| `Room`        | `id`, `number`, `type`, `active` (único por `type`+`number`)   |
| `Reservation` | `id`, `userId`, `roomId`, `start`, `end`, `status`            |

Todas as entidades possuem `createdAt` e `updatedAt`. O `updatedAt` é mantido pelo Prisma Client, então atualizações feitas por SQL direto no banco não o alteram.

Enums: `Role` (`USER`, `ADMIN`), `RoomType` (`LABORATORY`, `CLASSROOM`), `ReservationStatus` (`ACTIVE`, `CANCELLED`).

As entidades usam terminologia em inglês; as mensagens da API são em português.

## Estrutura do projeto

```
.
├── prisma/
│   ├── migrations/       # Histórico de migrations
│   ├── schema.prisma     # Definição do banco de dados
│   └── seed.ts           # Criação do administrador inicial
├── src/
│   ├── controllers/      # Parse da requisição e montagem da resposta
│   ├── errors/           # AppError, erro de domínio com status HTTP
│   ├── lib/              # Client do Prisma, senha (bcrypt) e JWT
│   ├── middlewares/      # authenticate, authorize e tratamento de erros
│   ├── repositories/     # Acesso ao banco via Prisma
│   ├── routes/           # Definição das rotas Express
│   ├── schemas/          # Schemas de validação Zod
│   ├── services/         # Regras de negócio
│   ├── app.ts            # Montagem da aplicação Express
│   └── server.ts         # Ponto de entrada (sobe o listener)
├── postman/              # Coleção do Postman com exemplos de requisições
├── public/               # Página de demonstração servida em /demo (HTML, CSS, JS e assets)
├── tests/
│   ├── helpers/          # Factories de dados
│   ├── integration/      # Testes HTTP contra o banco real
│   ├── setup/            # Preparação e limpeza do banco de teste
│   └── unit/             # Testes de funções isoladas
├── prisma.config.ts      # Configuração do Prisma
├── vitest.config.ts      # Configuração dos testes
├── tsconfig.json         # Configuração do TypeScript
├── .env.example          # Modelo das variáveis de ambiente
├── .env.test.example     # Modelo das variáveis do banco de teste
└── package.json
```

A requisição percorre as camadas nesta ordem: **rota → controller → service → repository**. O controller não conhece o Prisma, e o service não conhece o Express.

## Status atual

**Pronto**
- Modelagem de `User`, `Room` e `Reservation` com `createdAt`/`updatedAt` e migrations aplicadas
- CRUD de salas com validação Zod, unicidade por `type`+`number`, limite de `INT` e bloqueio de exclusão de sala com reservas
- Cadastro de usuários (`POST /users`) com senha em hash bcrypt (custo 12) e e-mail único sem diferenciar maiúsculas
- Login com JWT (`POST /auth/login`) e `GET /auth/me`
- Autorização por papel: `authenticate` e `authorize`. Consultar salas exige login; criar, alterar e remover exige `ADMIN` (`401` sem identificação, `403` sem permissão)
- Tratamento centralizado de erros, traduzindo `AppError`, erros do Zod e do Prisma (`P2002`, `P2003`, `P2025`) para os códigos HTTP corretos
- Seed idempotente do administrador inicial
- Reservas: criação (`POST /reservations`), consulta das próprias reservas (`GET /reservations/me`) e cancelamento (`PATCH /reservations/:id/cancel`)
- Validação de datas e horários: formato ISO 8601, início fora do passado, fim posterior ao início, duração de 30 minutos a 4 horas e sala ativa
- Regra de conflito: duas reservas ativas não podem se sobrepor na mesma sala (`409`), com trava no banco contra requisições simultâneas
- Permissões de cancelamento: só o dono da reserva ou um `ADMIN` cancela (`403` para os demais)
- Listagem de todas as reservas para o administrador (`GET /reservations`)
- Endpoint `/health` e página de demonstração em `/demo`, com login, CRUD de salas, reservas e painel do administrador
- Coleção do Postman com exemplos de requisições e verificações automáticas
- Testes com Vitest e Supertest contra PostgreSQL dedicado, cobrindo salas (incluindo 401/403), cadastro de usuários, login, `/auth/me`, reservas, validação de datas e conflito de horário

**Pendente**
- Testes da biblioteca JWT isolada (token expirado, algoritmo adulterado)

## Equipe

Projeto desenvolvido em grupo para a disciplina de Desenvolvimento de API Backend.
