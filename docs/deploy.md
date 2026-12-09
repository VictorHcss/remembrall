# Publicação do Lembrol

Guia passo a passo para colocar o Lembrol na nuvem, usando apenas planos gratuitos.

```
Celular / PC ──HTTPS──▶ Vercel (interface) ──/api──▶ Render (API FastAPI) ──▶ Neon (PostgreSQL)
```

| Etapa | Serviço | Situação |
|---|---|---|
| 2. Banco e API | Neon + Render | concluída |
| 3. Interface | Vercel | concluída |
| 4. App instalável (PWA) | Vercel | concluída |
| 5. Notificações push | Render | concluída |
| 6. Agendador | cron-job.org | **este guia** |

> **Segredos:** a URL do banco, o `JWT_SECRET`, a chave do Gemini, a chave VAPID privada e o
> `CRON_SECRET` são colados **só nos painéis** dos serviços. Nunca os coloque no código, em issues ou em capturas de tela.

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

---

## Etapa 4 — App instalável (PWA)

Não exige nenhuma configuração nos painéis: depois do push, a Vercel publica a versão nova sozinha.

### O que foi adicionado

- **Manifesto** (`manifest.webmanifest`, gerado pelo `vite-plugin-pwa` a partir do `vite.config.ts`):
  nome, cores, ícones e atalhos (Assistente e Pagamentos, no toque longo do ícone no Android).
- **Ícones** gerados a partir de `public/favicon.svg` (a esfera), incluindo a versão *maskable* do
  Android e o ícone do iPhone. Para gerar de novo após mudar o desenho: `npm run generate-pwa-assets`
  na pasta `frontend`.
- **Service worker** ([`src/sw.ts`](../frontend/src/sw.ts)): guarda **só a interface** (HTML, JS,
  CSS, ícones e fontes latinas, cerca de 720 KB) para o app abrir rápido, inclusive sem internet.
  **Respostas da API nunca são guardadas**: seus dados vêm sempre do servidor.
- **Aviso de versão nova:** quando um deploy novo é publicado, o app mostra "Há uma versão nova do
  Lembrol" com o botão **Atualizar**. Nada é trocado no meio do uso sem você pedir.
- **Sem internet:** a interface abre, e as ações mostram "Você está sem conexão com a internet." em
  vez do aviso de servidor acordando.

### Instalar no celular

**Android (Chrome):**

1. Abra o endereço da Vercel no Chrome.
2. Toque no menu **⋮ → Instalar app** (ou **Adicionar à tela inicial**). Em alguns casos o Chrome
   mostra o convite sozinho, na parte de baixo da tela.
3. O Lembrol aparece na tela inicial e abre sem a barra do navegador.

**iPhone (Safari):**

1. Abra o endereço da Vercel **no Safari** (em outros navegadores do iPhone a opção pode não existir).
2. Toque em **Compartilhar** (o quadrado com a seta) → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra o Lembrol pelo ícone novo. No iPhone, as notificações da Etapa 5 só funcionam assim.

**Computador (Chrome ou Edge):** ícone de instalar na barra de endereço, ou menu → **Instalar Lembrol**.

O login é separado entre o navegador e o app instalado no iPhone: entre de novo no app depois de
instalar.

### Conferir

| Teste | Resultado esperado |
|---|---|
| Chrome no computador → F12 → **Application → Manifest** | nome "Lembrol", ícones sem erros, "Installability" sem pendências |
| **Application → Service workers** | `sw.js` ativo |
| Instalar e abrir pelo ícone | abre em tela cheia, com a esfera como ícone |
| Modo avião e abrir o app instalado | a interface abre; ações mostram o aviso de sem conexão |
| Fazer um novo deploy e voltar ao app | aparece "Há uma versão nova do Lembrol" |

---

## Etapa 5 — Notificações push

Tempo estimado: 10 minutos.

### Como funciona

```
cron-job.org ──(a cada 10 min, Etapa 6)──▶ API /api/internal/dispatch
                                               │ calcula os avisos (a mesma lógica do sino)
                                               ▼
                       serviço de push do aparelho (Google / Apple / Mozilla / Microsoft)
                                               ▼
                                 celular ou computador, mesmo com o Lembrol fechado
```

- Cada aparelho é **ativado separadamente**, em **Configurações → Avisos neste aparelho**. O
  navegador cria uma *assinatura* com a chave pública do servidor e a envia para a API.
- O disparo envia só o que **ainda não foi enviado** (tabela `notification_deliveries`); cada aviso
  chega uma vez. Quando um item passa de "vence em breve" para "atrasado", é um aviso novo.
- Avisos **dispensados no sino** não são enviados. Ao ativar o primeiro aparelho, os avisos que já
  estão no sino não são reenviados; só os novos chegam por push.
- No máximo 5 avisos por pessoa a cada rodada; o restante vai na rodada seguinte.
- Assinaturas que o aparelho cancelou (permissão revogada, app desinstalado) são removidas sozinhas.
- O conteúdo dos avisos vai **criptografado** até o aparelho; o serviço de push não consegue lê-lo.
- **Sair** da conta desativa os avisos daquele aparelho. Uma sessão que só expirou não desativa.
- A API só aceita assinaturas dos serviços de push conhecidos, para não ser usada para acessar
  outros endereços.

### 5.1 Gerar as chaves VAPID

As chaves identificam o seu servidor para os serviços de push. Na raiz do projeto:

```powershell
cd backend
.venv\Scripts\python -m scripts.generate_vapid
```

O comando imprime duas linhas, `VAPID_PUBLIC_KEY=...` e `VAPID_PRIVATE_KEY=...`. Gere um par **só
para produção** (diferente do usado no seu computador) e não cole a chave privada em lugar nenhum
além do painel do Render. Se um dia trocar as chaves, cada aparelho precisa ativar os avisos de novo.

### 5.2 Configurar o Render

Em **Render → lembrol-api → Environment**:

| Variável | Valor |
|---|---|
| `VAPID_PUBLIC_KEY` | a linha pública gerada acima (só o valor, depois do `=`) |
| `VAPID_PRIVATE_KEY` | a linha privada gerada acima |
| `VAPID_SUBJECT` | `https://remembrall-theta.vercel.app` (já vem do `render.yaml`; se trocar o domínio da Vercel, atualize aqui) |
| `CRON_SECRET` | o `render.yaml` pede para o Render gerar. Se a variável não aparecer, crie-a com um valor aleatório: `python -c "import secrets; print(secrets.token_urlsafe(32))"` |

Salve com **Save, rebuild, and deploy**. Se as variáveis do `render.yaml` não aparecerem sozinhas,
abra a página do Blueprint no Render e clique em **Sync**.

Nos logs, a migração `0002` cria as tabelas `push_subscriptions` e `notification_deliveries`.

### 5.3 Ativar no celular

1. Abra o **Lembrol instalado** (no iPhone, obrigatoriamente pelo ícone da Tela de Início).
2. Se aparecer "Há uma versão nova do Lembrol", toque em **Atualizar**.
3. **Configurações → Avisos neste aparelho → Ativar avisos** e permita as notificações.
4. Toque em **Enviar teste**. A notificação "Tudo certo!" deve chegar em alguns segundos.
5. Feche o app e confira se tocar na notificação abre o Lembrol.

Repita no computador, se quiser receber lá também.

### Conferir

| Teste | Resultado esperado |
|---|---|
| Configurações → Avisos neste aparelho | botão **Ativar avisos** (ou uma explicação, se o aparelho não suportar) |
| **Enviar teste** com o app fechado logo depois | notificação "Lembrol — Tudo certo!" |
| Tocar na notificação | abre o Lembrol |
| `POST /api/internal/dispatch` sem o cabeçalho `X-Cron-Secret` | `401 Não autorizado` |

Até a Etapa 6, os avisos de verdade só são disparados quando alguém chama o
`/api/internal/dispatch`. O agendador da próxima etapa faz isso a cada 10 minutos.

### Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "O servidor ainda não está configurado para enviar avisos." | faltam `VAPID_PUBLIC_KEY` ou `VAPID_PRIVATE_KEY` no Render |
| "As notificações estão bloqueadas para o Lembrol." | a permissão foi negada: libere nas configurações do celular (Notificações → Lembrol) ou do site no navegador |
| No iPhone, a seção pede para instalar o app | o Lembrol foi aberto pelo Safari, não pelo ícone da Tela de Início |
| API não sobe com `VAPID_SUBJECT deve ser...` | o valor precisa ser `https://dominio` (sem caminho) ou `mailto:email` |
| Aviso só aparece ao abrir o app ou desbloquear o celular | economia de bateria segurando o navegador: no Android, em Configurações → Apps → Chrome (ou o navegador usado) → Bateria, escolha **Sem restrições** |
| Teste enviado, mas nada chega | modo "Não perturbe" ou economia de bateria ativa; no Android, confira as notificações do app Lembrol |

---

## Etapa 6 — Agendador (cron-job.org)

Tempo estimado: 5 minutos.

### Por que um agendador externo

No plano gratuito, o Render **adormece** a API depois de 15 minutos sem acessos. Uma API dormindo
não percebe que um lembrete venceu. O [cron-job.org](https://cron-job.org) (gratuito) chama a API a
cada 10 minutos; a cada chamada ela confere os avisos de todos os usuários e envia os novos por push.

```
cron-job.org ──POST + X-Cron-Secret──▶ /api/internal/dispatch ──▶ push ──▶ aparelhos
```

- A rota é protegida pelo cabeçalho `X-Cron-Secret`. Sem ele, ou com valor errado, responde `401`
  e não faz nada.
- Se uma chamada falhar ou chegar duas vezes, nada se perde nem se repete: cada aviso é registrado
  em `notification_deliveries` e só é enviado uma vez.
- **Por que 10 e não 15 minutos:** com 15, a API às vezes adormece um instante antes da chamada. O
  Render responde a essa chamada com uma página de "acordando", o disparo não acontece e a API volta
  a dormir antes da seguinte, num ciclo em que os avisos só saem quando você abre o app. Com 10
  minutos ela nunca chega a dormir.
- Efeito colateral: as chamadas mantêm a API **sempre acordada**, então o app abre rápido.
  Um mês tem no máximo 744 horas, dentro das 750 horas grátis do Render (que valem para todos os
  serviços gratuitos da conta somados).
- Precisão: um aviso chega em até ~10 minutos depois de entrar no sino. Para lembretes, que já têm
  antecedência configurável em **Configurações**, isso basta.

### 6.1 Copiar o segredo do Render

Em **Render → lembrol-api → Environment**, clique no ícone de olho de `CRON_SECRET` e copie o
valor. Não o cole em nenhum outro lugar além do cron-job.org.

### 6.2 Criar a tarefa no cron-job.org

1. Crie uma conta em <https://cron-job.org> e clique em **Create cronjob**.
2. Aba **Common**:

   | Campo | Valor |
   |---|---|
   | Title | `Lembrol — avisos` |
   | URL | `https://lembrol-api.onrender.com/api/internal/dispatch` |
   | Execution schedule | **Every 10 minutes** |

3. Aba **Advanced** (os nomes dos campos podem variar um pouco):

   | Campo | Valor |
   |---|---|
   | Request method | `POST` |
   | Headers | **Key** `X-Cron-Secret`, **Value** o segredo copiado |

4. Em **Notifications**, ligue o aviso por e-mail quando a execução falhar (assim você sabe se o
   segredo mudou ou a API caiu).
5. Salve. Use **Test run** para conferir: a resposta deve ser `200` com um JSON parecido com

   ```json
   {"users": 1, "notifications": 0, "sent": 0, "failed": 0, "removed": 0}
   ```

   | Campo | Significado |
   |---|---|
   | `users` | pessoas com pelo menos um aparelho com avisos ativados |
   | `notifications` | avisos novos entregues nesta rodada |
   | `sent` / `failed` | envios por aparelho que deram certo / falharam |
   | `removed` | assinaturas canceladas pelo aparelho e apagadas |

   `notifications: 0` é normal quando não há nada novo para avisar.

### 6.3 Conferir de ponta a ponta

1. No Lembrol, crie um lembrete para daqui a **20 minutos**.
2. Feche o app no celular.
3. Em até ~10 minutos (conforme a antecedência de lembretes em **Configurações**), a notificação deve
   chegar. Tocar nela abre a página de lembretes.

No cron-job.org, a aba **History** mostra cada execução com o código de resposta e o JSON.

### Trocar o segredo

Se o `CRON_SECRET` vazar: gere um novo
(`python -c "import secrets; print(secrets.token_urlsafe(32))"`), substitua no Render (**Save,
rebuild, and deploy**) e depois no cabeçalho do cron-job.org. Até a troca nos dois lados, as
execuções respondem `401`.

### Problemas comuns

| Sintoma no cron-job.org | Causa provável |
|---|---|
| `401` | cabeçalho com nome errado (precisa ser exatamente `X-Cron-Secret`) ou valor diferente do Render |
| `503` "CRON_SECRET não configurado" | a variável não existe no Render |
| `503` "Notificações push não configuradas" | faltam as chaves VAPID no Render (Etapa 5) |
| `405 Method Not Allowed` | o método ficou em `GET`; precisa ser `POST` |
| Timeout, `502` ou "output too large" de vez em quando | a API estava dormindo e o Render respondeu com a página de "acordando"; se acontecer sempre, confira se o intervalo é de 10 minutos |
| Avisos só chegam quando você abre o app | o intervalo está em 15 minutos ou mais: a API dorme entre as chamadas (veja acima) |
| `200`, mas o aviso não chega | confira `sent`/`failed` no JSON; se `users` for `0`, nenhum aparelho está com avisos ativados |
