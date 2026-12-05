# Publicação do Lembrol

Guia passo a passo para colocar o Lembrol na nuvem, usando apenas planos gratuitos.

```
Celular / PC ──HTTPS──▶ Vercel (interface) ──/api──▶ Render (API FastAPI) ──▶ Neon (PostgreSQL)
```

| Etapa | Serviço | Situação |
|---|---|---|
| 2. Banco e API | Neon + Render | **este guia** |
| 3. Interface | Vercel | próxima etapa |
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
     para a API no `render.yaml`; banco e API perto um do outro deixam cada requisição mais rápida.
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
