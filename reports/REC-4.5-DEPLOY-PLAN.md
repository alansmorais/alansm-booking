# AlanSM Booking — REC-4.5: Plano de Preparação Operacional do Primeiro Deploy

**Data de Elaboração:** 22 de outubro de 2026  
**Engenharia Responsável:** AlanSM Solutions Architecture, Security & DevOps  
**Diretório do Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Projeto Firebase Alvo:** `gen-lang-client-0623364466`  
**Região Canônica:** `southamerica-east1` (São Paulo, Brasil)  
**Provedor Ativo Local:** `local_mock` (Inalterado, 100% offline e isolado)  
**Veredito da Etapa:** **READY FOR DEPLOY EXECUTION (Requer Autorização para Ativação Cloud)**  

---

## 1. Resumo Executivo

O objetivo desta etapa (REC-4.5) é estabelecer a **preparação operacional completa para a primeira implantação em ambiente Firebase Real**, sem executar qualquer alteração remota, sem ativar cobranças ou disparar chamadas aos serviços em nuvem.

Todos os componentes locais do AlanSM Booking foram inspecionados:
1. **Firebase Hosting:** Auditada a configuração de `firebase.json` e o diretório público. Identificado o risco estrutural de publicar a raiz (`"."`), produzido o inventário exato de arquivos que seriam publicados e formulada a recomendação de arquitetura de um diretório `public/` dedicado para o deploy oficial.
2. **Firebase & Cloud Functions v2:** Confirmada a ausência de `.firebaserc`, a consistência do runtime Node.js 20, a paridade regional estrita em `southamerica-east1` em todos os 9 exports de funções, e a integridade de 100% entre `package.json` e `package-lock.json`. Mapeados os segredos via Secret Manager (`ASAAS_WEBHOOK_SECRET`), permissões IAM e serviços com potencial de custos.
3. **Bootstrap do Master Admin:** Inspecionado o script `scripts/set_admin_claim.js`. Documentado o procedimento seguro de identificação de UID, atribuição de claims via Application Default Credentials (ADC), validação do token JWT e revogação.
4. **Plano de Validação Pós-Deploy:** Estruturado o roteiro de testes em 2 camadas independentes (testes em nuvem após deploy vs testes locais offline com 130 asserções).
5. **Plano de Rollback Não Instantâneo:** Documentados os tempos de propagação e comandos de reversão para regras do Firestore (10–60s), revisões de Cloud Functions (10–30s via Cloud Run traffic shifting vs 2–4min via redeploy), índices compostos e CDN de Hosting (15–45s).

---

## 2. Auditoria Detalhada do Firebase Hosting

### 2.1 Inspeção do Arquivo `firebase.json`

O bloco `"hosting"` implementado na etapa REC-4.4 possui a seguinte configuração:
```json
  "hosting": {
    "public": ".",
    "ignore": [
      "firebase.json",
      "**/.*",
      "**/node_modules/**",
      "functions/**",
      "reports/**",
      "scratch/**",
      "scripts/**",
      "AlanSM-Booking-Etapa1/**",
      "AlanSM-Booking-Etapa1.zip",
      "*.bak*",
      "*.md",
      "*.log",
      "firestore.rules*",
      "firestore.indexes.json"
    ],
    "cleanUrls": true
  }
```

### 2.2 Análise de Riscos da Raiz (`"."`) como Diretório Público

A definição de `"public": "."` instrui a CLI do Firebase a tratar todo o diretório do projeto como a raiz pública da CDN, aplicando apenas as regras de exclusão (`ignore`). 

#### Riscos Identificados:
1. **Dependência de Casamento de Globs (Glob Matching):**
   - Regras como `"*.bak*"` ou `"*.md"` dependem de como a ferramenta minimatch interpreta padrões sem barras. Em implementações estritas de glob, `*.bak*` casa apenas arquivos no diretório raiz, deixando arquivos de backup em subpastas (como `js/adapters/*.bak*` ou `js/services/*.bak*`) potencialmente desprotegidos.
2. **Risco de Exposição Acidental de Novos Arquivos:**
   - Qualquer novo script de teste, arquivo temporário, dump de dados ou arquivo `.env` criado na raiz do projeto por desenvolvedores ou ferramentas de automação será **automaticamente publicado para o mundo** caso não corresponda a uma regra de exclusão preexistente.
3. **Coabitação de Código de Backend e Frontend:**
   - A pasta `functions/` e os scripts administrativos residem na mesma árvore de arquivos. Embora `functions/**` e `scripts/**` estejam na lista de exclusão, qualquer erro de digitação ou caminho mal resolvido representaria risco de vazamento de código de backend.
4. **Vazamento de Relatórios e Auditorias Internas:**
   - Os relatórios de engenharia e segurança (`reports/` e `STAGE2-*.md`) contêm informações detalhadas de arquitetura, vulnerabilidades mitigadas e planos de negócios que nunca devem estar associados a uma pasta servida via web.

### 2.3 Inventário Exato de Arquivos Públicos Pretendidos

Para que a aplicação AlanSM Booking funcione na CDN do Firebase, são necessários **exatamente 16 arquivos frontend**:
- **Páginas HTML:**
  - `index.html` (Landing Page / Vitrine institucional)
  - `agendar.html` (Agendamento público com seleção de profissional e serviços)
  - `painel.html` (Painel do estabelecimento / tenant)
  - `admin.html` (Painel Master Admin da plataforma)
- **Folhas de Estilo:**
  - `css/saas-theme.css` (Estilos Tailwind compilados e temas do sistema)
- **Scripts de Configuração e Núcleo Frontend:**
  - `js/firebase-config.js` (Inicialização do Firebase Web SDK Compat)
  - `js/config.js` (Configurações de planos, limites e alternador de provedor)
  - `js/mock-data.js` (Dados de demonstração para modo mock)
  - `js/core/scheduler.js` (Motor de cálculo de intervalos e horários)
  - `js/core/security.js` (Sanitização e proteções XSS)
  - `js/core/types.js` (Definições de modelo de dados)
- **Serviços de Domínio Frontend:**
  - `js/services/booking-service.js` (Regras de agendamento no cliente)
  - `js/services/subscription-service.js` (Regras de assinatura no cliente)
  - `js/services/tenant-service.js` (Regras de tenants no cliente)
- **Adaptadores de Armazenamento e Pagamento:**
  - `js/adapters/storage-adapter.js` (Interface base e LocalMockStorageAdapter)
  - `js/adapters/firebase-storage-adapter.js` (Adaptador Cloud Firestore + Functions)
  - `js/adapters/payment-gateway.js` (Adaptador de pagamento no frontend)

### 2.4 Arquivos que NÃO Podem Ser Públicos (Bloqueados por `ignore`)
- Diretório de Backend: `functions/**` (`index.js`, `package.json`, `package-lock.json`, `node_modules/**`)
- Diretório de Relatórios: `reports/**` (todos os relatórios REC-3, REC-4, etc.)
- Diretório de Scripts: `scripts/**` (`set_admin_claim.js`)
- Relatórios na Raiz: `STAGE2-5-REPORT.md`, `STAGE2-6-REPORT.md`, `STAGE2-7-REPORT.md`, `STAGE2-8-REPORT.md`, `STAGE2-9-REPORT.md`, `PROJECT-STATUS.md`, `README.md`
- Cópias de Backup: `*.bak*` (em todas as pastas e subpastas)
- Arquivos de Configuração do Firebase: `firebase.json`, `firestore.rules*`, `firestore.indexes.json`, `firestore-debug.log`
- Pacotes Legados: `AlanSM-Booking-Etapa1/**`, `AlanSM-Booking-Etapa1.zip`

### 2.5 Recomendação Arquitetural: Diretório Público Dedicado (`public/`)

Para garantir segurança por princípio de design (defesa em profundidade), recomenda-se que, na etapa em que modificações de estrutura forem autorizadas, os arquivos de frontend sejam consolidados em um diretório `public/`:
```
saas/
├── public/                     <-- Único diretório publicado pelo Hosting
│   ├── index.html
│   ├── agendar.html
│   ├── painel.html
│   ├── admin.html
│   ├── css/
│   │   └── saas-theme.css
│   └── js/
│       ├── firebase-config.js
│       ├── config.js
│       ├── mock-data.js
│       ├── core/
│       ├── services/
│       └── adapters/
├── functions/                  <-- Cloud Functions v2 (isolado)
├── scripts/                    <-- Scripts administrativos (isolado)
├── reports/                    <-- Relatórios de auditoria (isolado)
├── firebase.json               <-- "hosting": { "public": "public", ... }
├── firestore.rules
└── firestore.indexes.json
```
*Nota de Conformidade: Em estrito respeito às regras da etapa REC-4.5, nenhuma alteração em arquivos ou diretórios foi realizada neste momento.*

---

## 3. Verificação Firebase e Cloud Functions

### 3.1 Arquivo de Configuração de Projeto (`.firebaserc`)
- **Status Atual:** O arquivo `.firebaserc` **não existe** no repositório.
- **Impacto Operacional:** A execução direta de `firebase deploy` falhará com erro: `Error: No project active. Run with --project <projectId> or define an alias by running firebase use --add`.
- **Ação Pré-Deploy Necessária:** Antes do deploy, deve ser criado o arquivo `.firebaserc`:
```json
{
  "projects": {
    "default": "gen-lang-client-0623364466"
  }
}
```
*OU* a flag `--project gen-lang-client-0623364466` deve ser explicitamente fornecida em todos os comandos da CLI.

### 3.2 Região e Runtime das Cloud Functions
- **Runtime:** Node.js 20 (`"engines": { "node": "20" }`).
- **Arquitetura:** Cloud Functions v2 baseadas no Google Cloud Run.
- **Região Canônica:** `southamerica-east1` (São Paulo, Brasil).
- **Alinhamento no Backend:** Configurado via `setGlobalOptions({ region: "southamerica-east1" })` em `functions/index.js` e sobrescrita explícita em `handleAsaasWebhook`.
- **Alinhamento no Frontend:** `js/adapters/firebase-storage-adapter.js` referencia `firebase.app().functions('southamerica-east1')`.
- **9 Funções Exportadas e Auditadas:**
  1. `bookAppointmentAtomic` (Callable): Agendamento atômico, prevenção de overbooking com transações Firestore, validação de horários de funcionamento, limites de plano e assinatura ativa.
  2. `getAvailableSlotsSecure` (Callable): Cálculo de slots livres no servidor excluindo agendamentos e horários de almoço.
  3. `checkPlanLimits` (Callable): Verificação autoritativa de cotas do plano (profissionais, serviços, agendamentos).
  4. `addProfessionalAtomic` (Callable): Adição transacional de profissionais com bloqueio ao atingir o limite do plano.
  5. `registerTenantAccount` (Callable): Registro inicial de tenant e criação de vínculo de owner em `/tenants/{id}/members/{uid}`.
  6. `getUserEstablishments` (Callable): Consulta de estabelecimentos aos quais o UID pertence.
  7. `handleAsaasWebhook` (HTTPS Request): Endpoint autoritativo de cobranças e assinaturas Asaas, com autenticação por token, idempotência transacional via coleção `processed_webhooks` e salvaguardas temporais contra eventos fora de ordem.
  8. `adminListAllTenants` (Callable): Listagem consolidada de tenants exclusiva para Master Admin (requer Custom Claim `{ admin: true }`).
  9. `adminUpdateTenantSubscription` (Callable): Atualização de planos e status de assinatura por Master Admin (requer `{ admin: true }` e registra logs em `/admin_audit_logs`).

### 3.3 Consistência de Dependências e Lockfile
- `functions/package.json`:
  - `"firebase-admin": "^12.0.0"`
  - `"firebase-functions": "^5.0.0"`
- `functions/package-lock.json`:
  - Versão do Lockfile: `3` (formato moderno do npm)
  - `firebase-admin`: Travado exatamente na versão `12.7.0`
  - `firebase-functions`: Travado exatamente na versão `5.1.1`
- **Diagnóstico:** 100% íntegro e alinhado. Não há divergência de dependências, dispensando `npm install`.

### 3.4 Gestão de Segredos (Secret Manager)
- **Segredo Obrigatório:** `ASAAS_WEBHOOK_SECRET`
- **Finalidade:** Utilizado por `handleAsaasWebhook` para autenticar as requisições provenientes do Asaas através do cabeçalho `asaas-access-token`.
- **Solução de Segurança:** Google Cloud Secret Manager (gerenciado via Firebase CLI).
- **Procedimento de Configuração:**
  ```bash
  firebase functions:secrets:set ASAAS_WEBHOOK_SECRET --project gen-lang-client-0623364466
  ```
  O valor inserido deve ser idêntico ao token configurado no painel do Asaas (em *Configurações de Conta > Webhooks > Assinaturas/Cobranças*).
- **Nota Técnica sobre Cloud Functions v2:** Na declaração da função `onRequest`, para vinculação nativa automática ao Secret Manager, recomenda-se adicionar `secrets: ["ASAAS_WEBHOOK_SECRET"]` nas opções da função ou configurar a variável no Google Cloud Console mapeando o segredo para `process.env.ASAAS_WEBHOOK_SECRET`.
- **Permissão de Conta de Serviço:** A conta de serviço do Cloud Functions (`<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`) recebe automaticamente a role `roles/secretmanager.secretAccessor` quando o segredo é atribuído via Firebase CLI.

### 3.5 APIs do Google Cloud Necessárias
A publicação de Cloud Functions v2 e Firestore requer a habilitação das seguintes APIs no projeto `gen-lang-client-0623364466`:
1. `cloudfunctions.googleapis.com` (Cloud Functions API)
2. `cloudbuild.googleapis.com` (Cloud Build API — necessária para compilar os contêineres do Functions v2)
3. `artifactregistry.googleapis.com` (Artifact Registry API — repositório de contêineres do Cloud Functions)
4. `run.googleapis.com` (Cloud Run API — motor de execução do Cloud Functions v2)
5. `secretmanager.googleapis.com` (Secret Manager API — armazenamento seguro de tokens)
6. `firestore.googleapis.com` (Cloud Firestore API)
7. `identitytoolkit.googleapis.com` (Firebase Authentication / Identity Platform)

### 3.6 Mapeamento de Custos Potenciais e Limites Gratuitos (Free Tier)
O projeto requer o **Plano Blaze (Pay-as-you-go)** para permitir o deploy de Cloud Functions v2 e conexões externas de rede. No entanto, o volume operacional inicial se enquadra confortavelmente dentro das cotas gratuitas mensais do Google Cloud:

| Serviço | Cota Gratuita Mensal (Free Tier) | Estimativa Inicial AlanSM Booking | Custo Estimado |
|---|---|---|:---:|
| **Cloud Functions v2** | 2.000.000 invocações/mês; 360.000 GiB-s | < 50.000 invocações/mês | **R$ 0,00** |
| **Cloud Build** | 120 minutos de build/dia | ~10 a 20 min no deploy inicial | **R$ 0,00** |
| **Artifact Registry** | 0,5 GB de armazenamento | ~200 MB por imagem | **< R$ 0,50/mês** |
| **Cloud Firestore** | 50.000 leituras, 20.000 escritas/dia | < 5.000 operações/dia | **R$ 0,00** |
| **Firebase Hosting** | 10 GB de armazenamento; 360 MB/dia | < 50 MB de assets; < 50 MB/dia | **R$ 0,00** |
| **Secret Manager** | 6 versões de segredo ativas | 1 segredo ativo | **R$ 0,00** |
| **Egress (Tráfego de Saída)** | 10 GB/mês para internet | < 1 GB/mês | **R$ 0,00** |

> [!IMPORTANT]
> **Alerta de Orçamento Recomendado:** Criar no Google Cloud Console (*Billing > Budgets & Alerts*) um orçamento com valor de **R$ 30,00/mês**, disparando e-mails ao atingir 50%, 80% e 100% do consumo.

---

## 4. Procedimento de Bootstrap do Master Admin

O arquivo `scripts/set_admin_claim.js` permite inicializar a conta de administração máxima da plataforma sem expor credenciais.

### 4.1 Arquitetura de Segurança do Script
- **Autenticação Segura via ADC:** Não utiliza arquivos de chave privada (`service_account.json`). Utiliza as credenciais de operador autenticado via `gcloud auth application-default login`.
- **Identificador Inequívoco:** Exige obrigatoriamente a flag `--uid <UID>`, impedindo atribuições por homônimos de e-mail.
- **Validação Cruzada Opcional:** Suporta `--email <EMAIL>` para conferir se o e-mail cadastrado no UID confere antes de prosseguir.
- **Preservação de Claims:** As claims existentes no usuário são lidas antes e mescladas, garantindo que outras permissões não sejam apagadas acidentalmente.
- **Confirmação Explícita Interativa:** Exibe um resumo dos dados do usuário e exige que o operador digite a palavra `"CONFIRMAR"` antes de gravar.
- **Suporte a Revogação:** Permite a remoção limpa do privilégio com `--revoke`.

### 4.2 Passo a Passo Operacional para Concessão

1. **Passo 1 — Obter o UID do Administrador:**
   - O administrador realiza o cadastro normal na aplicação AlanSM Booking via e-mail e senha (ou Google Sign-in).
   - O operador acessa o Firebase Console (*Authentication > Users*) ou consulta via CLI e copia o `UID` único do usuário (exemplo: `Wv8A1kL0p9Qz3Xy7Jm4Nb2V1`).

2. **Passo 2 — Autenticar o Ambiente Local via ADC:**
   ```bash
   gcloud auth application-default login
   ```

3. **Passo 3 — Executar a Atribuição com Validação Cruzada:**
   ```bash
   node scripts/set_admin_claim.js --uid "Wv8A1kL0p9Qz3Xy7Jm4Nb2V1" --email "alan@alansmsolutions.com.br"
   ```
   O terminal exibirá os dados cadastrais do usuário. Digite exatamente:
   `CONFIRMAR`

4. **Passo 4 — Validação e Renovação de Sessão (JWT Refresh):**
   - As Custom Claims ficam incorporadas no token JWT do Firebase Auth emitido pelo servidor.
   - O usuário administrador **deve obrigatoriamente fazer Logout e Login novamente** no navegador.
   - O novo token JWT conterá o payload `{ "admin": true }`.
   - Acesse `https://<site>.web.app/admin.html` e verifique se a listagem de salões é carregada com sucesso.

5. **Passo 5 — Procedimento de Revogação de Acesso (Caso Necessário):**
   ```bash
   node scripts/set_admin_claim.js --uid "Wv8A1kL0p9Qz3Xy7Jm4Nb2V1" --revoke
   ```
   Digite `CONFIRMAR`. Após o próximo login do usuário, o token não terá mais a claim e o acesso ao painel Master Admin será sumariamente negado com erro 403.

---

## 5. Plano de Validação Pós-Deploy

A validação do primeiro deploy é estruturada em duas categorias estritamente separadas: **Testes na Nuvem (Live Cloud)** e **Testes Locais (Offline/Simulação)**.

```mermaid
flowchart TD
    subgraph Local [Validação Local Offline - R$ 0,00]
        L1[Testes Unitários de Agendamento]
        L2[Isolamento Multi-Tenant em Memória]
        L3[Auditoria de Contratos de Código]
        L4[Simulação do Webhook Asaas]
    end

    subgraph Cloud [Validação na Nuvem - Pós-Deploy Real]
        C1[Disponibilidade Hosting & Clean URLs]
        C2[Bloqueio de URLs Sensíveis 404]
        C3[Autenticação & Registro de Tenant]
        C4[Consulta de Slots & Regras de Appointments]
        C5[Agendamento Atômico Concorrente]
        C6[Autorização Master Admin 403 / 200]
        C7[Segurança do Webhook Asaas 401 / 200]
    end

    Local -->|Aprovado 130/130| Deploy[Execução do Deploy]
    Deploy --> Cloud
```

### 5.1 Testes Locais (Ambiente Offline)
Executados diretamente no repositório antes de qualquer operação remota:
- Comando: `node "C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\run_all_test_suites.js"`
- **Resultado Atual:** 9 suítes de teste, **130 asserções aprovadas com 100% de sucesso**.
- **Custo e Risco:** R$ 0,00; zero tráfego de rede; zero contato com serviços do Google Cloud.

### 5.2 Roteiro de Testes na Nuvem (Live Cloud - Pós-Deploy)

| ID do Teste | Alvo / Endpoint | Ação / Requisição | Resultado Esperado | Critério de Aceitação |
|---|---|---|---|---|
| **CLD-01** | `https://<site>.web.app/` | Requisição HTTP GET | Retorna `index.html` (HTTP 200) | Landing page carrega estilos e fontes sem erros de console. |
| **CLD-02** | `https://<site>.web.app/agendar` | Requisição HTTP GET (Clean URL) | Retorna `agendar.html` (HTTP 200) | Página de agendamento acessível sem extensão `.html`. |
| **CLD-03** | `https://<site>.web.app/functions/index.js` | Requisição HTTP GET | **HTTP 404 Not Found** | Código-fonte do backend NÃO é exposto na CDN. |
| **CLD-04** | `https://<site>.web.app/reports/REC-4.5-DEPLOY-PLAN.md` | Requisição HTTP GET | **HTTP 404 Not Found** | Relatórios internos de auditoria NÃO são acessíveis publicamente. |
| **CLD-05** | `https://<site>.web.app/scripts/set_admin_claim.js` | Requisição HTTP GET | **HTTP 404 Not Found** | Scripts administrativos NÃO são servidos via web. |
| **CLD-06** | `https://<site>.web.app/firebase.json` | Requisição HTTP GET | **HTTP 404 Not Found** | Arquivos de configuração de infraestrutura protegidos. |
| **CLD-07** | Firebase Auth | Cadastro de novo usuário via formulário do painel | Cria usuário no Auth e sessão no cliente | JWT válido gerado com UID atribuído. |
| **CLD-08** | `registerTenantAccount` (Callable) | Chamada autenticada com `{ name: "Salão Teste", slug: "salao-teste" }` | Cria documento em `/tenants/{id}` e membro em `/tenants/{id}/members/{uid}` com `role: "owner"` | Criação autoritativa atômica sem falhas. |
| **CLD-09** | Cloud Firestore Rules | Tentativa de escrita direta em `/tenants/{id}/appointments` sem ser staff | **Erro: `permission-denied` (Firestore)** | Clientes públicos NÃO conseguem criar agendamento por escrita direta. |
| **CLD-10** | `getAvailableSlotsSecure` (Callable) | Chamada pública passando `tenantId`, `professionalId`, `date` | Retorna lista de horários livres calculados pelo servidor | Slots respeitam pausas de almoço e agendamentos existentes. |
| **CLD-11** | `bookAppointmentAtomic` (Callable) | Chamada com dados válidos de cliente e horário livre | Retorna ID do agendamento; bloqueia o slot no Firestore | Slot consumido atomicamente na transação. |
| **CLD-12** | `bookAppointmentAtomic` (Concorrência) | 2 chamadas simultâneas exatamente no mesmo milissegundo para o mesmo slot | 1 chamada é APROVADA (200); 1 chamada é REJEITADA com erro `already-exists` / conflito | Prevenção real de overbooking validada em nuvem. |
| **CLD-13** | Isolamento Multi-Tenant | Usuário do Tenant A tenta ler membros do Tenant B via Firestore SDK | **Erro: `permission-denied`** | Vazamento de dados entre empresas completamente bloqueado. |
| **CLD-14** | `adminListAllTenants` (Callable) | Usuário comum autenticado sem claim chama a função | **Erro: `permission-denied` (HTTP 403)** | Bloqueio rigoroso de acessos não autorizados a dados da plataforma. |
| **CLD-15** | `adminListAllTenants` (Callable) | Administrador com claim `{ admin: true }` chama a função | Retorna lista consolidada de tenants e planos | Master Admin operacional. |
| **CLD-16** | `handleAsaasWebhook` (HTTPS) | Requisição POST sem cabeçalho `asaas-access-token` | **HTTP 401 Unauthorized** | Webhook rejeita requisições anônimas. |
| **CLD-17** | `handleAsaasWebhook` (HTTPS) | Requisição POST com cabeçalho inválido | **HTTP 401 Unauthorized** | Webhook rejeita tokens incorretos. |
| **CLD-18** | `handleAsaasWebhook` (HTTPS) | Requisição POST com token correto e evento `PAYMENT_CONFIRMED` | **HTTP 200 OK** | Transação atualiza status do tenant e registra evento em `processed_webhooks`. |

---

## 6. Plano de Rollback Não Instantâneo

No ecossistema do Google Cloud e Firebase, operações de rollback **não são instantâneas**. Elas envolvem propagação de borda (CDN), invalidação de cache de regras e transição de contêineres gerenciados.

### 6.1 Matriz de Propagação e Reversão

```
┌──────────────────────────┬─────────────────────────┬──────────────────────┬───────────────────────────────┐
│ Componente               │ Mecanismo de Rollback   │ Tempo de Propagação  │ Procedimento Operacional      │
├──────────────────────────┼─────────────────────────┼──────────────────────┼───────────────────────────────┤
│ Firestore Security Rules │ Re-deploy de versão ant.│ 10 a 60 segundos     │ firebase deploy --only        │
│                          │                         │                      │ firestore:rules               │
├──────────────────────────┼─────────────────────────┼──────────────────────┼───────────────────────────────┤
│ Cloud Functions v2       │ Traffic Shifting        │ 10 a 30 segundos     │ gcloud run services           │
│ (Revisão Imediata)       │ no Cloud Run            │                      │ update-traffic                │
├──────────────────────────┼─────────────────────────┼──────────────────────┼───────────────────────────────┤
│ Cloud Functions v2       │ Re-deploy de código ant.│ 2 a 4 minutos        │ firebase deploy --only        │
│ (Compilação Completa)    │                         │                      │ functions                     │
├──────────────────────────┼─────────────────────────┼──────────────────────┼───────────────────────────────┤
│ Firebase Hosting (CDN)   │ Rollback atômico CLI /  │ 15 a 45 segundos     │ firebase hosting:rollback     │
│                          │ Painel do Console       │                      │                               │
├──────────────────────────┼─────────────────────────┼──────────────────────┼───────────────────────────────┤
│ Firestore Índices        │ Deleção manual          │ Vários minutos       │ Console GCP / Firestore       │
│ Compostos                │ no Console              │ (não bloqueante)     │ Indexes                       │
└──────────────────────────┴─────────────────────────┴──────────────────────┴───────────────────────────────┘
```

### 6.2 Procedimentos Detalhados de Reversão por Componente

#### 1. Cloud Firestore Rules (`firestore.rules`):
- **Tempo de Propagação:** 10 a 60 segundos para atualização em todos os servidores de borda do Google.
- **Risco Durante a Transição:** Durante a janela de propagação, conexões ativas podem bater em nós com regras antigas ou novas. O código do cliente deve tratar erros transitórios de permissão com retentativas controladas.
- **Comando de Rollback:**
  ```bash
  firebase deploy --only firestore:rules --project gen-lang-client-0623364466
  ```

#### 2. Cloud Firestore Composite Indexes (`firestore.indexes.json`):
- **Comportamento:** A criação de índices compostos em coleções com milhares de documentos leva de minutos a horas. A deleção de um índice leva vários minutos.
- **Regra Crítica de Segurança:** **NUNCA delete um índice antes de reverter o código do cliente que realiza a query**. Se uma consulta composta for executada sem o respectivo índice ativo, o Firestore falha imediatamente com o erro fatal `FAILED_PRECONDITION: The query requires an index`.

#### 3. Cloud Functions v2:
- **Abordagem Rápida (Recomendada — 10 a 30 segundos):**
  Como as Cloud Functions v2 executam sobre o Google Cloud Run, o Google mantém o histórico de revisões de contêiner. Para reverter uma função com falha sem recompilar:
  ```bash
  gcloud run services update-traffic <NOME_DA_FUNCAO> --to-revisions <REVISAO_ANTERIOR>=100 --region southamerica-east1 --project gen-lang-client-0623364466
  ```
- **Abordagem Convencional (2 a 4 minutos):**
  Restauração do arquivo `functions/index.js` da cópia estável e execução de:
  ```bash
  firebase deploy --only functions --project gen-lang-client-0623364466
  ```

#### 4. Firebase Hosting:
- **Tempo de Propagação:** 15 a 45 segundos na CDN global.
- **Comando de Rollback Atômico:**
  ```bash
  firebase hosting:rollback --project gen-lang-client-0623364466
  ```
  O Firebase altera instantaneamente o ponteiro da versão na CDN para a versão publicada imediatamente anterior.

---

## 7. Pré-Requisitos, Custos, Riscos e Comandos Autorizados

### 7.1 Checklist de Pré-Requisitos Obrigatórios

- [ ] **PR-01 (Ação Externa do Usuário):** Acessar o Google Cloud Console (*Billing*) e associar uma conta de faturamento válida ao projeto `gen-lang-client-0623364466`, ativando o Plano Blaze.
- [ ] **PR-02 (Alerta de Orçamento):** Configurar no console de Billing um alerta de orçamento de **R$ 30,00/mês**.
- [ ] **PR-03 (Arquivo de Projeto):** Criar `.firebaserc` com o alias `"default": "gen-lang-client-0623364466"`.
- [ ] **PR-04 (Autenticação CLI):** Realizar login nas ferramentas com `firebase login` e `gcloud auth application-default login`.
- [ ] **PR-05 (Segredo do Webhook):** Armazenar a chave de autenticação do Asaas via `firebase functions:secrets:set ASAAS_WEBHOOK_SECRET`.
- [ ] **PR-06 (Isolamento de Diretório Público):** Consolidar os 16 arquivos do frontend no diretório dedicado `public/` e atualizar `firebase.json` antes da execução.

### 7.2 Mapeamento de Custos Potenciais
- **Custo Operacional Inicial Projetado:** R$ 0,00 a R$ 1,00/mês (dentro da cota do Free Tier).
- **Principal Vetor de Cobrança em Casos Anômalos:** Chamadas concorrentes massivas ou loops de retentativa acidental em webhooks. Mitigado pela idempotência atômica (`processed_webhooks`) e limites de timeout (60s) configurados.

### 7.3 Riscos Técnicos e Mitigações

| Risco Técnico | Probabilidade | Impacto | Mitigação Implementada |
|---|:---:|:---:|---|
| **Vazamento de relatórios ou código por URL** | Média (se raiz ".") | Alta | Recomendação de isolamento estrito na pasta `public/` + regras `ignore`. |
| **Tentativa de criação de agendamento fraudulento** | Alta | Média | Escrita direta bloqueada em `firestore.rules`; exigência do callable atômico. |
| **Overbooking em agendamentos concorrentes** | Média | Alta | Transação atômica em `bookAppointmentAtomic` com verificação de lock de horário. |
| **Reativação indevida de salão cancelado** | Baixa | Média | Salvaguardas temporais (`isDifferentSubscription`, `canceledAt`) em `handleAsaasWebhook`. |
| **Fraude em parâmetros de plano ou trial** | Baixa | Alta | Campos de assinatura protegidos contra alteração direta em `firestore.rules`. |
| **Invocação indevida de painel Master Admin** | Baixa | Alta | Verificação autoritativa da Custom Claim `{ admin: true }` no servidor. |

### 7.4 Comandos que Exigem Autorização Prévia Explícita do Usuário

Os comandos abaixo realizam modificações em ambientes de nuvem, alteram faturamento ou executam gravações em bancos de dados reais. **Eles NUNCA devem ser executados sem a expressa autorização do usuário:**

1. **Ativação e Criação de Segredos na Nuvem:**
   ```bash
   firebase functions:secrets:set ASAAS_WEBHOOK_SECRET --project gen-lang-client-0623364466
   ```
2. **Deploy das Regras de Segurança e Índices do Firestore:**
   ```bash
   firebase deploy --only firestore --project gen-lang-client-0623364466
   ```
3. **Deploy das Cloud Functions v2:**
   ```bash
   firebase deploy --only functions --project gen-lang-client-0623364466
   ```
4. **Deploy do Frontend no Firebase Hosting:**
   ```bash
   firebase deploy --only hosting --project gen-lang-client-0623364466
   ```
5. **Deploy Completo da Plataforma:**
   ```bash
   firebase deploy --project gen-lang-client-0623364466
   ```
6. **Execução do Bootstrap de Master Admin contra o Firebase Auth Real:**
   ```bash
   node scripts/set_admin_claim.js --uid "<UID_REAL>" --email "<EMAIL_REAL>"
   ```
7. **Alternância do Provedor Padrão para Firebase no Frontend:**
   Alterar `activeStorageProvider: 'firebase'` em `js/config.js` (linha 112).

---

## 8. Conclusão e Veredito

O projeto AlanSM Booking possui todas as salvaguardas de arquitetura, segurança, isolamento multi-tenant, motor anti-overbooking e regras de auditoria completamente validadas e testadas localmente (130 asserções aprovadas).

O planejamento operacional pré-deploy está 100% formalizado e pronto para execução no momento em que o usuário aprovar os pré-requisitos externos (Plano Blaze e criação de segredos).

**Veredito Oficial:**  
# **READY FOR DEPLOY EXECUTION**
*(Aguardando autorização explícita do usuário para execução dos comandos de nuvem)*
