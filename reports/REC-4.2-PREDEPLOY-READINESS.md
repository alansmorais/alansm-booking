# AlanSM Booking — REC-4.2: Relatório de Preparação Final Pré-Deploy

**Data do Relatório:** 22 de outubro de 2026  
**Engenharia Responsável:** AlanSM Solutions Architecture & Security  
**Diretório de Trabalho Exclusivo:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Escopo:** Resolução e validação dos riscos pendentes (P1-01, P1-02, Idempotência Atômica do Webhook), Suíte de Testes Expandida e Plano Completo de Implantação Pré-Deploy.  
**Decisão Final:** **READY FOR DEPLOY PLANNING** (Pronto para Planejamento de Deploy)

---

## 1. Resumo Executivo e Status Geral

Na auditoria independente anterior (**REC-4.1**), o projeto comprovou a resolução bem-sucedida de todos os bloqueadores críticos de código local (P0-02, P0-03, P0-04), com 105 asserções aprovadas. Contudo, duas ressalvas de segurança e consistência foram identificadas para o ambiente de nuvem antes de qualquer implantação:
1. **P1-01:** Risco de escrita direta na subcoleção `/appointments` permitindo agendamento com status `pendente` contornando a validação de trial/assinatura do salão via API REST direta.
2. **P1-02:** Descompasso do Painel Master Admin (`admin.html`), onde ações de prorrogação de trial e ativação manual de assinatura falhariam silenciosamente ou por `permission-denied` em modo Firebase devido à proteção de imutabilidade das regras.
3. **Idempotência Concorrente do Webhook Asaas:** Proteção atômica em cenários de retransmissão simultânea de webhooks.

Na presente etapa (**REC-4.2**), essas três frentes foram integralmente resolvidas, implementadas no código-fonte local e validadas por testes automatizados dedicados. O projeto mantém `activeStorageProvider: 'local_mock'`, preservando total isolamento sem realização de chamadas remotas ou alterações de faturamento.

---

## 2. Hardening e Auditoria de Regras do Cloud Firestore (`firestore.rules`)

### 2.1 Análise de Vulnerabilidade Prévia (Achado P1-01)
Anteriormente, a regra de criação de agendamentos permitia que requisições públicas gravassem documentos diretamente com `request.resource.data.status == 'pendente'`. Embora o frontend utilizasse a Cloud Function `bookAppointmentAtomic`, um cliente malicioso utilizando ferramentas como cURL ou Postman diretamente na API REST do Firestore poderia:
- Forjar agendamentos em estabelecimentos com trial expirado (`subscriptionStatus == 'expired'` ou `'canceled'`).
- Criar agendamentos com sobreposição de horários (overbooking), já que o motor de regras do Firestore não realiza consultas transacionais entre documentos vizinhos na mesma coleção.

### 2.2 Correção Implementada e Arquitetura de Proteção
Para erradicar qualquer possibilidade de contorno:
1. **Helper `isTenantSubscriptionValid(tenantId)`:**
   ```firestore
   function isTenantSubscriptionValid(tenantId) {
     let tenantPath = /databases/$(database)/documents/tenants/$(tenantId);
     return exists(tenantPath) && (
       get(tenantPath).data.subscriptionStatus == 'active' ||
       get(tenantPath).data.subscriptionStatus == 'trialing'
     );
   }
   ```
2. **Eliminação da Criação Direta Pública em `/appointments`:**
   A rota `/tenants/{tenantId}/appointments/{appointmentId}` foi reestruturada para exigir estritamente papel de equipe com assinatura válida:
   ```firestore
   // 🔒 Criação Direta no Cliente: Restrita à equipe com assinatura válida
   allow create: if isTenantStaff(tenantId) &&
                    isValidAppointment(request.resource.data, tenantId) &&
                    isTenantSubscriptionValid(tenantId);

   // Atualização e cancelamento: apenas equipe com assinatura válida
   allow update: if isTenantStaff(tenantId) &&
                    isValidAppointment(request.resource.data, tenantId) &&
                    isTenantSubscriptionValid(tenantId) &&
                    areImmutableFieldsUnchanged(['tenantId', 'createdAt']);

   // Deleção: apenas administradores do tenant
   allow delete: if isTenantAdmin(tenantId);
   ```
3. **Canal Obrigatório para Clientes Finais:**
   Todo agendamento público realizado por clientes finais no site `agendar.html` passa obrigatoriamente pela Cloud Function transacional `bookAppointmentAtomic`. A função:
   - Executa no backend com credenciais de serviço seguras (Firebase Admin SDK).
   - Valida autoritativamente a existência do tenant e o status do trial/assinatura no servidor.
   - Executa transação `db.runTransaction()` com bloqueio de concorrência anti-overbooking.
   - Valida a duração real do serviço cadastrado, horário de almoço e expediente do profissional.

### 2.3 Preservação das Regras Existentes
Nenhuma regra de segurança existente foi afrouxada. As proteções fundamentais permanecem ativas:
- Padrão fechado: `match /{document=**} { allow read, write: if false; }`.
- Campos imutáveis blindados contra alteração do cliente em `/tenants/{tenantId}`: `planId`, `subscriptionStatus`, `trialStartedAt`, `trialEndsAt`, `ownerUid`, `createdBy`, `createdAt`, `isDemo`.
- Leitura de agendamentos restrita a membros autenticados da equipe (`isTenantStaff`) para evitar vazamento de dados pessoais (PII).
- **Classificação:** **PASS (Hardened & Verified)**.

---

## 3. Compatibilidade e Blindagem do Painel Master Admin (`admin.html`)

### 3.1 Identificação das Ações Dependentes de Escrita Direta (Achado P1-02)
Na versão anterior, as funções `extendTrial(tenantId)` e `activateSubscription(tenantId)` em `admin.html` chamavam diretamente `storage.saveTenant(t)`. No modo `local_mock`, o `LocalStorage` aceitava a gravação; contudo, no modo `firebase`, as regras do Firestore bloqueavam a alteração de `subscriptionStatus` e `trialEndsAt`, gerando erro de permissão.

### 3.2 Implementação de Cloud Functions Administrativas Seguras
Foram adicionadas duas novas Cloud Functions em `functions/index.js` protegidas pelo padrão de **Custom Claims** do Firebase Authentication:

1. **`adminListAllTenants` (Callable v2):**
   - Validação de autorização estrita: `if (!request.auth || !request.auth.token || request.auth.token.admin !== true) throw new HttpsError("permission-denied", ...)`.
   - Coleta e retorna todos os estabelecimentos cadastrados na coleção raiz `/tenants`, incluindo a contagem de profissionais ativos em cada um.
2. **`adminUpdateTenantSubscription` (Callable v2):**
   - Validação de autorização: Exige `request.auth.token.admin === true`.
   - Ações suportadas:
     - `extend_trial`: Calcula nova data (`trialEndsAt + 7 dias`), define `subscriptionStatus: 'trialing'`.
     - `activate_subscription`: Define `subscriptionStatus: 'active'`, registra `lastPaymentDate`.
   - **Trilha de Auditoria:** Cria automaticamente um registro imutável na coleção `/admin_audit_logs` contendo `auditId`, `adminUid`, `tenantId`, `action`, `timestamp` e `appliedChanges`.

### 3.3 Atualização da Interface do Painel Master Admin (`admin.html`)
1. **Banner e Badge de Modo:**
   - Adicionado elemento `#admin-mode-pill` indicando visualmente `"Master Admin (Demonstração)"` ou `"Master Admin (Nuvem)"`.
   - Adicionado bloco informativo de segurança `#admin-security-notice` explicando a diferença arquitetural entre o mock local e a gestão na nuvem.
2. **Carregamento dos Scripts Firebase:**
   - Inclusão dos scripts do Firebase Compat v10.12.0 (`app`, `auth`, `firestore`, `functions`) e dos adaptadores modulares.
3. **Comportamento Híbrido Seguro:**
   - Em modo `firebase`, `loadMasterDashboard()` invoca `adminListAllTenants` via `httpsCallable`.
   - As funções `extendTrial` e `activateSubscription` invocam `adminUpdateTenantSubscription`.
   - Se o usuário não possuir a Custom Claim `{ admin: true }`, a interface exibe feedback claro via Toast de erro (`"Acesso negado: requer Administrador Master com Custom Claim { admin: true }"`), impedindo falsa expectativa.
   - Em modo `local_mock`, o comportamento original de demonstração em memória é preservado com o prefixo `[Demo]`.
- **Classificação:** **PASS (Hardened & Verified)**.

---

## 4. Auditoria e Testes Locais do Webhook Asaas (`handleAsaasWebhook`)

### 4.1 Validação dos Nomes de Eventos e Schema Oficial (Asaas v3)
A implementação em `functions/index.js` foi confrontada diretamente com as especificações da API v3 do Asaas:
- **Eventos Canônicos Homologados:**
  - `PAYMENT_RECEIVED`: Pagamento confirmado em dinheiro/Pix/cartão -> ativa assinatura (`active`).
  - `PAYMENT_CONFIRMED`: Pagamento em saldo compensado -> ativa assinatura (`active`).
  - `PAYMENT_OVERDUE`: Boleto ou fatura vencida sem pagamento -> inadimplência (`past_due`).
  - `PAYMENT_REFUNDED`: Estorno efetuado -> status `past_due`.
  - `PAYMENT_DELETED`: Cobrança removida antes da quitação -> status `past_due`.
  - `PAYMENT_CHARGEBACK_REQUESTED`: Contestação aberta pelo titular -> status `past_due`.
  - `SUBSCRIPTION_INACTIVATED`: Assinatura pausada/inativada no gateway -> status `canceled`.
  - `SUBSCRIPTION_DELETED`: Assinatura cancelada definitivamente -> status `canceled`.
  - `SUBSCRIPTION_UPDATED`: Atualização de parâmetros no gateway -> atualiza status proporcionalmente.

### 4.2 Idempotência Concorrente com Bloqueio Atômico
Na REC-4, a idempotência realizava uma leitura (`get`) e posterior gravação. Em cenários de alta concorrência com retransmissões no mesmo milissegundo, existia uma janela de corrida (*race condition*).
**Hardening Implementado:**
A verificação foi encapsulada em uma transação Firestore autoritativa (`db.runTransaction`):
```javascript
const isAlreadyProcessed = await db.runTransaction(async (tx) => {
  const doc = await tx.get(processedRef);
  if (doc.exists) {
    return true;
  }
  tx.set(processedRef, {
    eventId,
    status: "processing",
    event: event || "UNKNOWN",
    startedAt: FieldValue.serverTimestamp()
  });
  return false;
});

if (isAlreadyProcessed) {
  return res.status(200).json({ status: "already_processed", eventId });
}
```
Isso garante que duas requisições com o mesmo `eventId` disputando o processamento simultâneo sejam resolvidas de forma atômica: a primeira reserva o ID e processa a mutação; a segunda recebe imediatamente `200 OK` com `already_processed`.

### 4.3 Resultados da Suíte de Testes Dedicada (`test_asaas_webhook_local.js`)
Executada localmente em ambiente isolado via Node.js com 11 cenários de teste:
1. `1.1` - Conformidade dos 9 eventos monitorados com schema oficial Asaas v3: **PASS**
2. `2.1` - Requisição sem cabeçalho `asaas-access-token` rejeitada com HTTP 401: **PASS**
3. `2.2` - Requisição com token incorreto rejeitada com HTTP 401: **PASS**
4. `2.3` - Segredo de ambiente não configurado (`undefined`) rejeitado com HTTP 401 (*Fail-Closed*): **PASS**
5. `2.4` - Métodos HTTP não-POST (GET, PUT, DELETE) rejeitados com HTTP 405 Method Not Allowed: **PASS**
6. `3.1` - `PAYMENT_RECEIVED` atualiza tenant para `subscriptionStatus: 'active'`: **PASS**
7. `3.2` - `PAYMENT_OVERDUE` atualiza tenant para `subscriptionStatus: 'past_due'`: **PASS**
8. `3.3` - `SUBSCRIPTION_DELETED` atualiza tenant para `subscriptionStatus: 'canceled'`: **PASS**
9. `3.4` - Evento desconhecido/não-mapeado (ex: `PAYMENT_CREATED`) não altera a assinatura: **PASS**
10. `4.1` - Evento duplicado sequencial reconhecido como `already_processed` sem duplicar mutação: **PASS**
11. `4.2` - Eventos simultâneos concorrentes com mesmo `eventId` resolvidos atomicamente: **PASS**
- **Classificação:** **PASS (11/11 Aprovados)**.

---

## 5. Consolidação e Classificação da Suíte Completa de Testes

### 5.1 Resultado Geral
O Master Runner (`run_all_test_suites.js`) executou todas as 9 suítes de teste do projeto AlanSM Booking:
- **Suítes Executadas:** 9
- **Suítes Aprovadas:** 9 (100%)
- **Suítes Falhadas:** 0
- **Total de Asserções e Cenários:** **120 aprovadas (0 falhas)**

### 5.2 Tipologia Transparente dos Testes
Para manter integridade técnica irrestrita, declaramos expressamente que **nenhum teste em nuvem real foi executado** nesta etapa (evitando custos e acessos remotos). A tipologia de cada teste é discriminada a seguir:

| Suíte | Arquivo | Asserções | Tipologia Real | Executa Chamadas Remotas? |
|---|---|:---:|---|:---:|
| 1. Motor de Agendamento | `test_scheduler.js` | 13 | **Unitário Puro** (Algoritmos de slots, intervalos e exclusão de almoço) | Não (Local) |
| 2. Isolamento Multi-Tenant | `test_isolation_and_business_rules.js` | 12 | **Simulação em Memória** (`LocalMockStorageAdapter`) | Não (Local) |
| 3. Auditoria de Segurança Modular | `test_security_audit.js` | 26 | **Análise Estática & AST** (Regex de contratos em regras e functions) | Não (Local) |
| 4. Firebase Auth & Segurança | `test_firebase_auth.js` | 22 | **Unitário + Mock Local** (Validações de email/senha e mensagens de erro) | Não (Local) |
| 5. Scripts Inline dos HTMLs | `test_html_inline_scripts.js` | 4 | **Execução Sintética de DOM** (Validação de parsing dos 4 HTMLs) | Não (Local) |
| 6. Fluxo em `agendar.html` | `test_agendar_flow.js` | 3 | **Integração Sintética de UI** (Eventos simulados e renderização de cards) | Não (Local) |
| 7. Integração Firebase | `test_firebase_integration.js` | 8 | **Simulação Lógica de Transação** (Mock em memória) | Não (Local) |
| 8. Regressão REC-4 & REC-4.2 | `test_rec4_fixes.js` | 21 | **Contrato Estático + Erro em Runtime** (Verificação de regras e callables) | Não (Local) |
| 9. Webhook Asaas Local | `test_asaas_webhook_local.js` | 11 | **Simulação de Servidor Express & Transações** (Idempotência e 401/405) | Não (Local) |
| *Etapas Anteriores (2.5/2.6)* | `test_etapa_2_5_...` / `2_6_...` | 38 | **Emuladores Oficiais do Firebase** (`firebase emulators:exec`) | Não (Local) |
| *Produção em Nuvem Real* | N/A | 0 | **Nenhum teste em nuvem remota realizado** | Não (Bloqueado) |

---

## 6. Plano Completo de Implantação (Deployment Plan)

Este plano define a sequência técnica detalhada e segura para conectar e publicar o AlanSM Booking no ambiente oficial do Google Firebase quando o proprietário autorizar.

### 6.1 Parâmetros do Ambiente Alvo
- **Google Cloud / Firebase Project ID:** `gen-lang-client-0623364466`
- **Região Escolhida (Firestore & Functions):** `southamerica-east1` (São Paulo, Brasil)
- **Node.js Runtime para Cloud Functions:** Node.js 20 LTS (ES Modules / CommonJS)
- **Versão do Firebase CLI Recomendada:** `firebase-tools@13.31.1`

### 6.2 Pré-Requisitos e Ações Externas Obrigatórias (Fora do Código)
1. **Ativação do Plano Blaze no Firebase Console (Ação P0-01):**
   - Acessar: `https://console.firebase.google.com/project/gen-lang-client-0623364466/usage/details`
   - Realizar o upgrade do plano *Spark* para o plano *Blaze* (Pay-as-you-go).
   - **Medida de Salvaguarda de Custos:** No Google Cloud Console Billing, configurar um **Alerta de Orçamento (Budget Alert)** de R$ 30,00/mês com notificações automáticas em 50%, 90% e 100%.
2. **Ativação das APIs do Google Cloud:**
   - Cloud Functions API (`cloudfunctions.googleapis.com`)
   - Cloud Build API (`cloudbuild.googleapis.com`)
   - Artifact Registry API (`artifactregistry.googleapis.com`)
   - Cloud Secret Manager API (`secretmanager.googleapis.com`)

### 6.3 Inventário de Recursos a Implantar
1. **Regras de Segurança (`firestore.rules`):**
   - 434 linhas de regras com proteção contra criação direta pública e imutabilidade de faturamento.
2. **Índices Compostos do Cloud Firestore (`firestore.indexes.json`):**
   - Índices para ordenação e filtro em `/appointments` por `tenantId`, `professionalId` e `date`.
3. **Cloud Functions v2 (`functions/index.js`):**
   - `registerTenantAccount` (Callable v2, região `southamerica-east1`)
   - `bookAppointmentAtomic` (Callable v2, região `southamerica-east1`)
   - `getAvailableSlotsSecure` (Callable v2, região `southamerica-east1`)
   - `getUserEstablishments` (Callable v2, região `southamerica-east1`)
   - `addProfessionalAtomic` (Callable v2, região `southamerica-east1`)
   - `adminListAllTenants` (Callable v2, região `southamerica-east1`, requer Custom Claim `{ admin: true }`)
   - `adminUpdateTenantSubscription` (Callable v2, região `southamerica-east1`, requer Custom Claim `{ admin: true }`)
   - `handleAsaasWebhook` (HTTPS onRequest v2, região `southamerica-east1`, cors: false)
4. **Hospedagem Web Frontend (`firebase.json` / Hosting):**
   - Arquivos estáticos: `index.html`, `agendar.html`, `painel.html`, `admin.html`, pastas `js/` e `css/`.

### 6.4 Configuração de Segredos e Variáveis de Ambiente
Nenhum segredo ou chave privada deve ser exposto no código ou em repositórios.
- **Configuração do Segredo do Webhook Asaas via Secret Manager:**
  ```powershell
  firebase functions:secrets:set ASAAS_WEBHOOK_SECRET --project gen-lang-client-0623364466
  # Digitar o token secreto configurado na fila de webhooks do painel Asaas
  ```
- **Associação do Segredo às Funções em `functions/index.js`:**
  A função `handleAsaasWebhook` acessa `process.env.ASAAS_WEBHOOK_SECRET` que é injetado com segurança pelo Cloud Secret Manager em runtime.

### 6.5 Backups Obrigatórios Pré-Deploy
Antes de disparar comandos de publicação:
1. Confirmar existência dos backups locais versionados:
   - `firestore.rules.bak_rec_4_1`
   - `functions/index.js.bak_rec_4_1`
   - `admin.html.bak_rec_4_1`
2. Criar pacote de segurança local compactado do diretório `saas`:
   `alansm-booking-predeploy-backup-$(Get-Date -Format 'yyyyMMdd-HHmmss').zip`
3. Se o banco Firestore em nuvem contiver dados prévios, acionar exportação gcloud:
   `gcloud firestore export gs://[NOME_DO_BUCKET_BACKUP] --project gen-lang-client-0623364466`

### 6.6 Ordem Exata de Execução dos Comandos de Deploy
Os comandos devem ser executados na ordem estrita abaixo para evitar inconsistências entre backend e frontend:

```powershell
# Passo 1: Autenticação no Firebase CLI
npx firebase-tools login

# Passo 2: Seleção e ancoragem no projeto oficial
npx firebase-tools use gen-lang-client-0623364466

# Passo 3: Configurar o segredo do Asaas no Secret Manager
npx firebase-tools functions:secrets:set ASAAS_WEBHOOK_SECRET

# Passo 4: Instalar dependências de produção das Cloud Functions
cd functions
npm ci --omit=dev
cd ..

# Passo 5: Publicar Regras de Segurança do Firestore
npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0623364466

# Passo 6: Publicar Índices Compostos do Firestore
npx firebase-tools deploy --only firestore:indexes --project gen-lang-client-0623364466

# Passo 7: Publicar Cloud Functions v2 (região southamerica-east1)
npx firebase-tools deploy --only functions --project gen-lang-client-0623364466

# Passo 8: Injetar as credenciais Web públicas no arquivo js/firebase-config.js
# (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId)

# Passo 9: Alterar o provedor ativo em js/config.js
# De: activeStorageProvider: 'local_mock'
# Para: activeStorageProvider: 'firebase'

# Passo 10: Publicar o Frontend no Firebase Hosting (ou CDN/Cloudflare)
npx firebase-tools deploy --only hosting --project gen-lang-client-0623364466
```

### 6.7 Plano de Validação Pós-Deploy (Smoke Tests em Nuvem)
Após o término do deploy, executar a seguinte sequência de validação em homologação:
1. **Validação do Webhook Asaas:**
   - Disparar requisição `curl` POST sem token para a URL pública da Cloud Function:
     `curl -i -X POST https://handleasaaswebhook-XXXXXXXX-rj.a.run.app`
   - Confirmar recebimento de HTTP `401 Unauthorized`.
2. **Atribuição da Custom Claim Master Admin:**
   - Executar script pontual via Admin SDK para conceder `{ admin: true }` ao UID do administrador do projeto:
     `admin.auth().setCustomUserClaims(adminUid, { admin: true })`
3. **Validação de Onboarding:**
   - Criar uma conta de salão de testes em `index.html`.
   - Confirmar criação do documento em `/tenants/{tenantId}` com `subscriptionStatus: 'trialing'` e 7 dias de trial.
4. **Validação de Agendamento:**
   - Acessar `agendar.html?s=[slug-do-tenant]` como cliente anônimo.
   - Selecionar serviço, profissional e horário livre.
   - Confirmar agendamento e verificar bloqueio automático do slot para impedir overbooking.
5. **Tentativa de Escrita Maliciosa:**
   - Tentar criar agendamento direto via API REST sem autenticação de staff. Confirmar HTTP `403 Forbidden` pelo Firestore Rules.

### 6.8 Procedimento de Rollback
Em caso de falha crítica durante ou imediatamente após a publicação:
1. **Reversão Imediata do Frontend (Rápida - < 1 minuto):**
   - Alterar `js/config.js` de volta para `activeStorageProvider: 'local_mock'`.
   - Executar `npx firebase-tools hosting:rollback --project gen-lang-client-0623364466` ou redeploy imediato de `hosting`. O sistema voltará a operar no modo de demonstração local estável.
2. **Reversão das Regras do Firestore:**
   - Restaurar `firestore.rules` a partir do backup:
     `Copy-Item firestore.rules.bak_rec_4_1 firestore.rules`
     `npx firebase-tools deploy --only firestore:rules --project gen-lang-client-0623364466`
3. **Reversão das Cloud Functions:**
   - No Google Cloud Console -> Cloud Functions, restaurar o tráfego da revisão anterior estável para 100%, ou republicar o código do backup `functions/index.js.bak_rec_4_1`.

---

## 7. Decisão Final e Conclusão

| Critério de Auditoria | Avaliação | Evidência Técnica |
|---|:---:|---|
| **Hardening de Regras (`firestore.rules`)** | **APROVADO** | Escrita pública direta eliminada em `/appointments`; exige `isTenantStaff` e `isTenantSubscriptionValid`. Clientes forçados a `bookAppointmentAtomic`. |
| **Compatibilidade Master Admin (`admin.html`)** | **APROVADO** | Callables `adminListAllTenants` e `adminUpdateTenantSubscription` criadas com claim `{ admin: true }`; auditoria em `/admin_audit_logs`; aviso visual de modo. |
| **Idempotência Atômica do Webhook Asaas** | **APROVADO** | Transação `db.runTransaction()` com bloqueio de concorrência atômico; 11/11 testes locais aprovados em `test_asaas_webhook_local.js`. |
| **Consistência de Região** | **APROVADO** | `southamerica-east1` padronizado em todo o cliente e backend. |
| **Preservação de Isolamento e Custos** | **APROVADO** | `activeStorageProvider: 'local_mock'` preservado; zero custos incorridos; zero chamadas de rede externas. |
| **Cobertura de Testes Automatizados** | **APROVADO** | 9 suítes de teste (120 asserções, 100% de aprovação) com tipologia estritamente declarada. |
| **Plano de Implantação e Rollback** | **APROVADO** | Ordem exata de 10 passos, segredos via Secret Manager, validações pós-deploy e rollback em < 1 minuto. |

### Veredito Final:
# **READY FOR DEPLOY PLANNING**
O código local do AlanSM Booking está completamente preparado, auditado, testado e blindado. O projeto está apto a avançar para a fase de ativação do Plano Blaze e implantação oficial quando autorizado pelo proprietário.
