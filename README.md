# Lembrol

[![CI](https://github.com/VictorHcss/remembrall/actions/workflows/ci.yml/badge.svg)](https://github.com/VictorHcss/remembrall/actions/workflows/ci.yml)

> *Para que você nunca esqueça o que realmente importa.*

**No ar:** <https://remembrall-theta.vercel.app> (uso pessoal).

Assistente pessoal inspirado no Lembrol (Remembrall): uma esfera de vidro cuja fumaça
muda de cor conforme o que você tem pendente. Ela fica **clara** quando está tudo em ordem,
**rosada** quando algo se aproxima e **vermelha** quando existe algo atrasado. O estado é
calculado a partir dos dados cadastrados, não é decoração.

## Funcionalidades

| Área | O que faz |
|---|---|
| **Visão geral** | Esfera ao centro, com tarefas, pagamentos, compromissos, lembretes importantes e atrasados ao redor. Inclui a seção “Não se esqueça!” e um calendário mensal. |
| **Lembretes** | Título, descrição, categoria, data/hora, prioridade, recorrência e status. |
| **Pagamentos** | Conta/pessoa, valor, vencimento, forma de pagamento, recorrência e status (pendente, pago ou atrasado). Também mostra resumo, histórico e próximos vencimentos. |
| **Compras parceladas** | Descrição, valor total, parcelas, responsável e forma de pagamento. Calcula valores e vencimentos, mostra quanto falta pagar e organiza por responsável ou forma de pagamento. |
| **Tarefas** | Prazos opcionais, prioridade, categoria, recorrência e conclusão. |
| **Compromissos** | Consultas, reuniões, eventos e viagens, com local, início/término e calendário. |
| **Assistente** | Entende frases como *“Tenho que comprar ração amanhã e pagar a internet dia 15”*, separa os itens e sugere o cadastro de cada um. **Nada é salvo sem confirmação.** Itens ambíguos ou que parecem duplicados exigem revisão. |
| **Notificações** | Sino no app e **notificações push no celular e no computador, mesmo com o app fechado** (Web Push). A antecedência é configurável por tipo, cada aviso chega uma vez e os dispensados não são enviados. |
| **Histórico** | Linha do tempo de tudo o que foi criado, concluído, pago, reaberto ou excluído. |
| **Busca global** | Procura em todos os tipos de item. |
| **App instalável (PWA)** | Pode ser instalado no celular e no computador, abre sem internet e avisa quando há versão nova. Só a interface fica no aparelho; os dados vêm sempre do servidor. |

### Regras de negócio importantes

- **Nenhum pagamento é marcado como pago automaticamente.** Pagar sempre passa por uma confirmação explícita.
- **Recorrência mensal preserva o dia original.** Uma conta do dia 31 vence em 28/29 de fevereiro e volta ao dia 31 em março.
- **Pagamentos recorrentes continuam em dia.** Quando um vencimento passa, a próxima ocorrência é criada como *pendente*. A ocorrência vencida continua *atrasada* até você pagá-la.
- **Parcelas são pagamentos.** Por isso aparecem no calendário, no sino e nas notificações. A soma é sempre igual ao total: os centavos que sobram vão para a primeira parcela em aberto. Editar a compra não altera parcelas já pagas.
- **Tarefas e lembretes recorrentes** geram a próxima ocorrência quando são concluídos.
- **Excluir um item recorrente** oferece duas opções: “só esta” (a série continua) ou “esta e as próximas” (a recorrência é encerrada).
- **Anti-duplicidade.** Itens com o mesmo título (ignorando maiúsculas, acentos e espaços) e a mesma data/hora são recusados com `409`. Pagamentos usam conta, valor e vencimento. O banco também tem restrições únicas por ocorrência de série.
- **Datas e horários.** A API só aceita datetimes com fuso e armazena tudo em UTC. Os cálculos de “hoje”, “atrasado” e recorrência usam o fuso configurado pelo usuário. Vencimentos de pagamento são datas sem horário.
- **Privacidade.** Cada usuário só acessa os próprios dados. A conversa com o assistente fica apenas no navegador (sessionStorage). Sem chave do Gemini, ou com a IA externa desligada nas configurações, as mensagens são interpretadas localmente e não saem do servidor. As fontes são servidas pelo próprio app, sem CDN.

## Arquitetura

### Na nuvem (só planos gratuitos)

```
 Celular / PC (PWA) ──HTTPS──▶ Vercel: React + service worker
        ▲                          │ /api/* (proxy, mesma origem)
        │                          ▼
        │   cron-job.org ──▶ Render: FastAPI ──▶ Neon: PostgreSQL
        │   (a cada 10 min,         │   └──────▶ Gemini (opcional)
        │    X-Cron-Secret)         ▼ Web Push (VAPID)
        └──── notificação ──── serviço de push (Google / Apple / Mozilla / Microsoft)
```

| Peça | Escolha | Por quê |
|---|---|---|
| Interface | Vercel, com proxy de `/api` para o Render | mesma origem para o navegador: sem CORS em produção e com o service worker controlando tudo num só domínio |
| API | Render (Blueprint em [`render.yaml`](render.yaml)) | deploy a partir do git, só publica se o CI passar; segredos gerados pelo próprio Render |
| Banco | Neon (PostgreSQL), na mesma região da API | Postgres gerenciado; a região igual derrubou a latência API↔banco de ~0,75 s para ~0,26 s |
| Avisos | Web Push com VAPID + agendador externo | o plano grátis adormece a API; o cron-job.org a acorda e o envio é idempotente (cada aviso uma vez) |
| App | PWA (vite-plugin-pwa, service worker próprio) | instala no celular sem loja; a API **nunca** é cacheada, só a interface |

O passo a passo completo da publicação está em [`docs/deploy.md`](docs/deploy.md).

### Decisões de segurança

- **Configuração validada na subida:** em produção a API se recusa a iniciar com SQLite, `JWT_SECRET`
  fraco, CORS para `localhost` ou `VAPID_SUBJECT` inválido, e desliga o `/docs`.
- **Sessões revogáveis:** o JWT carrega uma impressão da senha; trocar a senha invalida os tokens
  antigos em todos os aparelhos.
- **Login com limite de tentativas** por e-mail e por IP (`429` com `Retry-After`).
- **Push sem SSRF:** só aceita assinaturas dos serviços de push conhecidos, via HTTPS.
- **Rota do agendador** protegida por segredo comparado em tempo constante.
- **Esquema versionado:** migrações Alembic; o CI confere num PostgreSQL real que elas batem com os modelos.

### Código

```
remembrall/
├── backend/                 FastAPI + SQLAlchemy 2 + JWT
│   ├── app/
│   │   ├── main.py          criação do app, CORS, handlers
│   │   ├── config.py        configurações (.env)
│   │   ├── database.py      engine, sessão, tipo UTCDateTime
│   │   ├── models.py        tabelas
│   │   ├── schemas.py       validação (Pydantic)
│   │   ├── security.py      bcrypt + JWT
│   │   ├── routers/         auth, reminders, tasks, payments, appointments, overview, assistant, push
│   │   └── services/
│   │       ├── items.py         duplicidade, atrasos, recorrência, histórico
│   │       ├── recurrence.py    cálculo de próximas datas
│   │       ├── overview.py      esfera, painel, notificações, calendário, busca
│   │       ├── push.py          envio Web Push e disparo agendado
│   │       ├── ratelimit.py     limite de tentativas de login
│   │       └── assistant/       interpretador local (PT-BR) + Gemini
│   ├── migrations/          migrações do banco (Alembic)
│   ├── tests/               Pytest (API, recorrência, interpretador, configuração, migrações, push)
│   └── scripts/
│       ├── migrate.py       aplica as migrações
│       ├── generate_vapid.py  gera as chaves do push
│       └── seed_demo.py     conta de demonstração
├── frontend/                React 19 + TypeScript + Tailwind CSS 4 (Vite)
│   ├── src/
│   │   ├── components/      Sphere, Layout, formulários, calendário, UI
│   │   ├── pages/           uma página por item do menu
│   │   ├── lib/             cliente da API, estado global, push, formatação
│   │   └── sw.ts            service worker (cache da interface, push, cliques)
│   └── vercel.json          proxy de /api, cache e cabeçalhos de segurança
├── docs/deploy.md           guia de publicação (Neon, Render, Vercel, PWA, push, agendador)
├── render.yaml              Blueprint da API no Render
├── .github/workflows/ci.yml testes, migrações no PostgreSQL, tipos e build
└── docker-compose.yml       PostgreSQL local
```

## Como rodar

Pré-requisitos: Python 3.12+, Node 20+ e, opcionalmente, Docker para o PostgreSQL.

### Jeito rápido: um comando só

Na **raiz do projeto**:

```powershell
npm run dev
```

O comando sobe a API (porta 8000) e a interface (porta 5173) no mesmo terminal, com as saídas marcadas como `[api]` e `[web]`. Depois é só abrir <http://localhost:5173>. Para desligar, aperte `Ctrl+C`.

Outros comandos da raiz:

| Comando | O que faz |
|---|---|
| `npm run setup` | Instala tudo na primeira vez (dependências da raiz, do frontend e o ambiente Python do backend). |
| `npm run db` | Sobe o PostgreSQL no Docker (`docker compose up -d`). |
| `npm run migrate` | Aplica as migrações do banco. O `npm run dev` já faz isso ao iniciar. |
| `npm run test` | Roda os testes do backend. |
| `npm run seed` | Cria a conta de demonstração (com a API rodando). |
| `npm run build` | Gera o build de produção do frontend. |

### Configuração (`.env.local`)

O backend lê, nesta ordem (os últimos têm prioridade):

1. `backend\.env`
2. `.env.local`, na raiz do projeto
3. `backend\.env.local`

Use o `backend\.env.example` como modelo. Todos esses arquivos ficam fora do git.

### Passo a passo manual

### 1. Banco de dados (PostgreSQL)

```powershell
docker compose up -d
```

> Para testar rapidamente sem PostgreSQL, omita `DATABASE_URL` no `.env.local`. O backend usa um SQLite em `backend/lembrol.db`.

### 2. Backend

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example ..\.env.local   # edite JWT_SECRET (e GEMINI_API_KEY, se quiser)
.venv\Scripts\python -m scripts.migrate
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

A documentação interativa da API fica em <http://localhost:8000/docs>. As tabelas são criadas e atualizadas pelo `scripts.migrate` (Alembic).

### Migrações do banco

O esquema do banco é versionado com o Alembic, em `backend/migrations/versions`. Ao alterar um modelo, gere a migração e confira o arquivo criado:

```powershell
cd backend
.venv\Scripts\python -m alembic revision --autogenerate -m "descreva a mudança"
.venv\Scripts\python -m scripts.migrate
```

Um teste e o CI conferem que as migrações produzem exatamente o esquema dos modelos. Bancos criados antes do Alembic são reconhecidos e marcados na versão inicial, sem perder dados.

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Abra <http://localhost:5173>. O Vite encaminha `/api` para o backend.

### Dados de demonstração (opcional)

Com o backend rodando, execute:

```powershell
backend\.venv\Scripts\python backend\scripts\seed_demo.py
```

O e-mail e a senha da conta criada estão no topo do script.

### Testes

```powershell
cd backend
.venv\Scripts\python -m pytest
```

## Assistente e Gemini

Sem configuração extra, o assistente usa um **interpretador local em português**. Ele reconhece:

- valores (`R$ 1.500,00`, `50 reais`);
- datas (`hoje`, `amanhã`, `dia 10`, `15/12`, `sexta`, `10 de janeiro`, `daqui a 3 dias`, `semana que vem`);
- horários (`às 14h30`, `3 da tarde`, `meio-dia`);
- recorrência (`todo dia 5`, `toda segunda`, `mensalmente`);
- prioridade (`urgente`, `sem pressa`);
- forma de pagamento (`no pix`, `boleto`);
- categorias, por palavras-chave.

Quando ele precisa supor algo (por exemplo, “dia 2” quando o dia 2 deste mês já passou), avisa e pede revisão.

Para usar o Gemini:

1. Crie uma chave em <https://aistudio.google.com/apikey>.
2. Cole a chave na linha `GEMINI_API_KEY=` do `.env.local`.
3. Reinicie o Lembrol.

O modelo padrão é o `gemini-3.5-flash` (configurável em `GEMINI_MODEL`). Se o Google aposentar um modelo, a API dele responde 404; o log da API mostra a mensagem do Google e o assistente volta automaticamente para o interpretador local. Se a chamada falhar, o assistente volta automaticamente para o interpretador local. Nos dois casos, a resposta passa pelas mesmas validações e checagens de duplicidade.

## Produção

Com `ENVIRONMENT=production`, a API **recusa iniciar** se encontrar SQLite, um `JWT_SECRET` fraco ou `CORS_ORIGINS` apontando para `localhost`, e desliga a documentação interativa (`/docs`). URLs de banco no formato dos provedores (`postgres://...?sslmode=require`) são convertidas automaticamente.

O arquivo [`render.yaml`](render.yaml) descreve a publicação da API no Render: instala as dependências, aplica as migrações, sobe o servidor e só publica depois que o CI passar.

O passo a passo da publicação (Neon, Render, Vercel, PWA, notificações push e agendador) está em [`docs/deploy.md`](docs/deploy.md).

## Uso pessoal com segurança

- O login é bloqueado temporariamente após 5 senhas erradas para o mesmo e-mail (ou 20 vindas do mesmo IP) em 15 minutos.
- Gere um `JWT_SECRET` forte: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- Depois de criar sua conta, defina `ALLOW_REGISTRATION=false`.
- A senha pode ser trocada em **Configurações → Trocar senha**. A troca encerra as sessões abertas em outros dispositivos.
- As notificações push exigem as chaves VAPID (`python -m scripts.generate_vapid`) e, para chegarem sozinhas, o agendador com o `CRON_SECRET`; veja [`docs/deploy.md`](docs/deploy.md).

## Próximos passos sugeridos

- Outros canais de aviso (e-mail, Telegram), reaproveitando o mesmo disparo do push.
