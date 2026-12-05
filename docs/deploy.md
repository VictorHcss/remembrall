# Publicação do Lembrol

Guia passo a passo para colocar o Lembrol na nuvem, usando apenas planos gratuitos.

```
Celular / PC ──HTTPS──▶ Vercel (interface) ──/api──▶ Render (API FastAPI) ──▶ Neon (PostgreSQL)
```

| Etapa | Serviço | Situação |
|---|---|---|
| 2. Banco e API | Neon + Render | concluída |
| 3. Interface | Vercel | **este guia** |
| 4–6. PWA, push e agendador | Vercel, Render, cron-job.org | depois |

> **Segredos:** a URL do banco, o `JWT_SECRET` e a chave do Gemini são colados **só nos painéis** dos
> serviços. Nunca os coloque no código, em issues ou em capturas de tela.

---

## Etapa 2 — Banco (Neon) e API (Render)

Tempo estimado: 20 a 30 minutos.

### 2.1 Criar o banco no Neon

1. Entre em <https://neon.com> e crie uma conta (dá para usar o login do GitHub).
2. Crie um projeto:
   - **Project name:** `lembrol`
   - **Postgres version:** 16 (a mesma usada no CI e no Docker local; a 17 também funciona)
   - **Cloud provider / Region:** **AWS — US East 1 (N. Virginia)**. É a mesma região configurada
     para a API no `render.yaml`. O Render não tem servidores no Brasil; com o banco em São Paulo,
     cada consulta faria uma viagem EUA ↔ Brasil e as telas ficariam visivelmente mais lentas
     (medido: login de 0,26 s com o banco na Virgínia contra 0,75 s com o banco em São Paulo).
3. Na tela do projeto, clique em **Connect** e:
   - deixe o banco `neondb` e o papel (role) padrão;
   - **desligue "Connection pooling"**. A API mantém um pequeno pool de conexões próprio e o
     endereço sem pooler evita incompatibilidades com o driver psycopg;
   - copie a **connection string**. Ela tem este formato (o host *não* deve conter `-pooler`):

     ```
     postgresql://neondb_owner:<senha>@ep-xxxx-xxxx.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
     ```

   Guarde essa URL por alguns minutos: ela é o `DATABASE_URL` do próximo passo. Não precisa
   trocar `postgresql://` por `postgresql+psycopg://`; a API faz isso sozinha.

Não é preciso criar tabelas: a API aplica as migrações ao iniciar.

### 2.2 Publicar a API no Render

1. Entre em <https://render.com> e crie uma conta **com o GitHub** (facilita o acesso ao repositório).
2. No painel, clique em **New → Blueprint**.
3. Conecte o repositório `remembrall`. O Render encontra o arquivo [`render.yaml`](../render.yaml)
   na raiz e mostra o serviço **lembrol-api** (plano Free, região Virginia).
4. Dê um nome ao Blueprint (ex.: `lembrol`) e preencha as variáveis pedidas
   (as marcadas com `sync: false` no `render.yaml`):

   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | a connection string copiada do Neon |
   | `CORS_ORIGINS` | o endereço que a interface terá na Vercel, ex.: `https://lembrol.vercel.app`. Se o nome estiver ocupado na Vercel, você ajusta este valor na Etapa 3. |
   | `GEMINI_API_KEY` | a mesma chave do seu `.env.local` (ou deixe vazio para usar só o interpretador local) |

   As demais já vêm preenchidas: `ENVIRONMENT=production`, `GEMINI_MODEL`, `DEFAULT_TIMEZONE`,
   `ALLOW_REGISTRATION=true`, `PYTHON_VERSION` e o `JWT_SECRET`, que o Render **gera sozinho**
   (um valor aleatório e forte que nem você precisa conhecer).
5. Clique em **Deploy Blueprint** (ou **Apply**).

O primeiro deploy leva alguns minutos. Em **lembrol-api → Logs**, a sequência esperada é:

```
Banco atualizado.
INFO:     Uvicorn running on http://0.0.0.0:10000
```

Se aparecer `Configuração inválida para produção: ...`, a própria mensagem diz o que corrigir
(por exemplo, `CORS_ORIGINS` com `localhost`). Ajuste em **Environment** e faça um novo deploy.

### 2.3 Conferir

O endereço da API aparece no topo da página do serviço, no formato
`https://lembrol-api-xxxx.onrender.com`.

| Teste | Resultado esperado |
|---|---|
| Abrir `https://<sua-api>.onrender.com/api/health` | `{"status":"ok"}` |
| Abrir `https://<sua-api>.onrender.com/docs` | `{"detail":"Not Found"}`: a documentação fica desligada em produção, de propósito |
| Neon → **Tables** | as tabelas `users`, `reminders`, `payments`, etc. e `alembic_version` |
| GitHub → **Actions** | o CI continua verde; a partir de agora cada push na `main` só é publicado no Render depois que o CI passar |

Guarde o endereço da API: ele será usado na Etapa 3.

> **Plano gratuito do Render:** a API "dorme" após 15 minutos sem uso. O primeiro acesso depois
> disso leva cerca de 1 minuto. É esperado; na Etapa 6 o agendador de avisos passa a acordá-la
> periodicamente.

### 2.4 Criar a sua conta

A forma mais simples é esperar a Etapa 3 e se cadastrar pela tela do Lembrol. Depois de criar a conta:

1. Render → **lembrol-api → Environment** → mude `ALLOW_REGISTRATION` para `false`;
2. salve escolhendo a opção que também faz o deploy (ex.: **Save, rebuild, and deploy**), para a API reiniciar com o novo valor.

Assim ninguém mais consegue criar conta na sua instância. Até lá, o cadastro fica aberto, então
não deixe muito tempo entre as Etapas 2 e 3.

### 2.5 (Opcional) Levar os dados locais para o Neon

Só faça isso se quiser os itens que estão no PostgreSQL do Docker também na nuvem. Os comandos
copiam **apenas os dados**; as tabelas já foram criadas pelas migrações.

1. Com o Docker rodando (`npm run db`), exporte os dados, na raiz do projeto:

   ```powershell
   docker exec remembrall-db-1 pg_dump -U lembrol -d lembrol --data-only --exclude-table=alembic_version -f /tmp/lembrol-dados.sql
   ```

   ```powershell
   docker cp remembrall-db-1:/tmp/lembrol-dados.sql "$HOME\Downloads\lembrol-dados.sql"
   ```

2. Importe no Neon, trocando `<URL_DO_NEON>` pela connection string (entre aspas):

   ```powershell
   docker run --rm -v "$HOME\Downloads:/dados" postgres:16-alpine psql "<URL_DO_NEON>" -v ON_ERROR_STOP=1 -f /dados/lembrol-dados.sql
   ```

3. Apague o arquivo exportado, que contém os seus dados pessoais:

   ```powershell
   Remove-Item "$HOME\Downloads\lembrol-dados.sql"
   ```

Faça a importação **antes** de criar a conta pela tela, com o banco do Neon ainda vazio; caso
contrário, o mesmo e-mail estará duplicado e a importação para no primeiro erro.

### Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Deploy falha em `pip install` | versão do Python: confira `PYTHON_VERSION` em Environment |
| `Configuração inválida para produção` nos logs | alguma variável obrigatória faltando ou insegura; a mensagem lista quais |
| `connection ... failed` / `password authentication failed` | `DATABASE_URL` copiada incompleta; copie de novo no Neon (botão **Connect**) |
| `/api/health` demora cerca de 1 minuto | a API estava dormindo (plano gratuito); é normal |
| Deploy não acontece depois de um push | o CI falhou: veja a aba **Actions** do GitHub |

---

## Etapa 3 — Interface (Vercel)

Tempo estimado: 10 a 15 minutos.

### Como funciona

A Vercel publica só a interface (os arquivos gerados pelo `npm run build`). O arquivo
[`frontend/vercel.json`](../frontend/vercel.json) faz o resto:

- **`/api/*` é repassado para a API no Render** (`https://lembrol-api.onrender.com`). O navegador
  fala com um endereço só, como no desenvolvimento com o Vite, e não depende de CORS. A Vercel
  espera até 2 minutos pela resposta, o suficiente para a API acordar.
- **Qualquer outra rota devolve o `index.html`**, para que abrir `/pagamentos` direto ou atualizar a
  página funcione.
- Os arquivos com hash em `/assets` ficam em cache por 1 ano, e todas as respostas levam cabeçalhos
  de segurança básicos.

Se a API mudar de endereço no Render, atualize o `destination` no `vercel.json`.

Quando a API está dormindo, a interface mostra o aviso **"Acordando o servidor…"** e repete as
leituras sozinha por até 90 segundos. Gravações (criar, editar, pagar) nunca são repetidas
automaticamente, para não duplicar itens.

### 3.1 Criar o projeto na Vercel

1. Entre em <https://vercel.com> e crie uma conta **com o GitHub** (plano Hobby, gratuito).
2. No painel, clique em **Add New… → Project**.
3. Em **Import Git Repository**, escolha `VictorHcss/remembrall` (se não aparecer, clique em
   **Adjust GitHub App Permissions** e autorize o repositório).
4. Na tela de configuração:
   - **Project Name:** `lembrol` (define o endereço `lembrol.vercel.app`, se estiver livre);
   - **Root Directory:** clique em **Edit** e escolha **`frontend`** (importante: o projeto React fica nessa pasta);
   - **Framework Preset:** Vite (detectado sozinho; build e pasta de saída já vêm do `vercel.json`);
   - **Environment Variables:** nenhuma. Em especial, **não** defina `VITE_API_URL`: com ela, o
     navegador chamaria o Render direto, sem o repasse do `vercel.json`.
5. Clique em **Deploy**. O build leva cerca de 1 minuto.

O endereço final aparece na tela de sucesso e em **Settings → Domains**.

### 3.2 Ajustar o Render

Em **Render → lembrol-api → Environment**:

| Variável | Valor |
|---|---|
| `CORS_ORIGINS` | o endereço exato da Vercel, ex.: `https://lembrol.vercel.app` (sem `/` no final) |
| `ALLOW_REGISTRATION` | `false`, se a sua conta já foi criada |

Salve com **Save, rebuild, and deploy**. Com o repasse do `vercel.json` o navegador nem usa CORS,
mas manter o valor correto evita surpresas se um dia a interface chamar a API diretamente.

### 3.3 Conferir

| Teste | Resultado esperado |
|---|---|
| Abrir o endereço da Vercel | tela de login do Lembrol |
| Entrar com a sua conta | painel com a esfera; se a API estava dormindo, o aviso "Acordando o servidor…" aparece antes |
| Abrir `https://<seu-endereço>/pagamentos` direto e apertar F5 | a página de pagamentos carrega (sem erro 404) |
| Tela "Criar conta" | "Cadastro de novos usuários desativado", se `ALLOW_REGISTRATION=false` |
| No celular | o mesmo endereço funciona no navegador; a instalação como app vem na Etapa 4 |

### Deploy automático

A partir de agora, cada push na `main`:

- publica a interface nova na Vercel (alguns minutos);
- publica a API nova no Render, **depois** que o CI passar.

Pull requests ganham um endereço de pré-visualização na Vercel, que usa a mesma API de produção.

### Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Build falha com "Could not find package.json" | **Root Directory** não está como `frontend` (Settings → Build and Deployment) |
| Tela de login abre, mas entrar dá "Não foi possível conectar ao servidor." | API fora do ar: abra `https://lembrol-api.onrender.com/api/health` e confira os logs do Render |
| F5 em `/pagamentos` dá 404 | o `vercel.json` não foi lido: confirme que ele está dentro de `frontend/` e que o Root Directory é `frontend` |
| Erros de CORS no console do navegador | `VITE_API_URL` foi definida na Vercel: apague a variável e refaça o deploy |
