# AlanSM Booking — REC-4.1: Relatório de Auditoria Independente Pós-REC-4

**Data da Auditoria:** 22 de outubro de 2026  
**Auditor Independente:** AlanSM Solutions Quality & Security Engineering  
**Diretório Auditado:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Modo da Auditoria:** Somente Leitura e Verificação Estrita (Zero alterações no código ou regras da aplicação)  
**Veredito Geral:** **PRONTO PARA PREPARAR DEPLOY** (Código local e isolamento 100% aprovados; pendente apenas ativação externa do Plano Blaze)

---

## 1. Verificação do Repositório e Controle de Alterações

### 1.1 Comandos Executados e Saídas Obtidas
```powershell
git status --short
# Saída: fatal: not a git repository (or any of the parent directories): .git

git diff --check
# Saída: warning: Not a git repository. Use --no-index to compare two paths outside a working tree
```

### 1.2 Análise do Repositório e Integridade dos Arquivos
- **Constatação Estrutural:** O diretório de trabalho `saas` não foi inicializado como repositório Git autônomo. O versionamento e controle de integridade têm sido garantidos por cópias de segurança locais padronizadas (`backups/pre_rec4_6/`, `backups/old_backups/`, `.bak_*`).
- **Verificação de Integridade via Hash e Diff contra Backups:**
  - Todos os 17 ativos frontend públicos localizados em `public/` (`index.html`, `agendar.html`, `painel.html`, `admin.html`, `css/saas-theme.css`, e 12 arquivos JavaScript) foram comparados byte a byte contra o backup `backups/pre_rec4_6/`. Nenhuma discrepância ou modificação espúria foi introduzida.
  - `public/js/config.js` (linha 112): `activeStorageProvider: 'local_mock'` e `activePaymentGateway: 'sandbox'` permanecem ativos por padrão.
  - `firestore.rules`: 434 linhas contendo default-deny no topo, regras restritivas para `/appointments` e `/professionals`, e imutabilidade de campos de cobrança.
  - Nenhum arquivo foi revertido e nenhum commit foi criado nesta auditoria.
- **Classificação:** **PASS**

---

## 2. Auditoria do Fluxo de Agendamento Público (`public/agendar.html`)

### 2.1 Ordem de Scripts e Inicialização do Firebase
- **Hierarquia de Carregamento Inspecionada (linhas 280–299):**
  1. `https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js`
  2. `https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js`
  3. `https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js`
  4. `https://www.gstatic.com/firebasejs/10.12.0/firebase-functions-compat.js`
  5. `js/config.js` (`window.SAAS_CONFIG`)
  6. `js/firebase-config.js` (`window.FIREBASE_CONFIG`)
  7. `js/core/types.js`, `security.js`, `scheduler.js`, `mock-data.js`
  8. `js/adapters/storage-adapter.js` (`window.SaasStorage`)
  9. `js/adapters/firebase-storage-adapter.js` (`window.FirebaseStorageAdapter`)
  10. `js/adapters/payment-gateway.js`
  11. `js/services/tenant-service.js`, `subscription-service.js`, `booking-service.js`
  12. Script inline da página (`agendar.html`)
- **Evidência Técnica:** A ordem canônica garante que os SDKs do Firebase são registrados no `window` antes dos adaptadores que os instanciam, eliminando condições de corrida durante o parsing HTML.
- **Classificação:** **PASS**

### 2.2 Eliminação de Fallback Silencioso
- **Inspecionado em `public/js/adapters/storage-adapter.js` (linhas 358–379):**
  Quando `provider === 'firebase'`, a factory verifica explicitamente a disponibilidade de `window.FirebaseStorageAdapter`. Caso a classe não esteja presente ou o SDK não tenha sido carregado, o sistema interrompe a execução com um erro ruidoso:
  ```javascript
  throw new Error(
    '[SaasStorage] O provedor selecionado em js/config.js é "firebase", mas o FirebaseStorageAdapter ' +
    'ou o SDK do Firebase não foram carregados na página. ' +
    'Certifique-se de incluir os scripts do Firebase e js/adapters/firebase-storage-adapter.js nesta página.'
  );
  ```
  Não existe mais nenhum retorno silencioso para `LocalMockStorageAdapter`.
- **Classificação:** **PASS**

### 2.3 Exibição Visual de Erros ao Usuário
- **Inspecionado em `public/agendar.html` (linhas 115–123 e 373–387):**
  A inicialização em `loadTenantContext()` é encapsulada em `try...catch`. Quando uma falha de inicialização ou persistência ocorre:
  - O container de agendamento é ocultado: `document.getElementById('booking-container').classList.add('hidden')`.
  - O banner de erro é desocultado: `document.getElementById('provider-error-alert').classList.remove('hidden')`.
  - A mensagem exata da falha é injetada em `#provider-error-message`.
  - Um toast de erro (`showToast(..., 'error')`) é emitido na interface.
- **Classificação:** **PASS**

### 2.4 Preservação do Modo de Demonstração (`local_mock`)
- **Inspecionado em `public/js/config.js` e `agendar.html`:**
  Com `activeStorageProvider: 'local_mock'`, o sistema opera com `LocalMockStorageAdapter` de forma estritamente local (localStorage), sem requisições de rede externas. O seletor demo (`#demo-tenant-switcher`), a exibição de profissionais, serviços e cálculo de horários funcionam perfeitamente.
- **Classificação:** **PASS**

### 2.5 Invocação Efetiva de Cloud Functions em Modo Firebase
- **Inspecionado em `public/js/services/booking-service.js` e `functions/index.js`:**
  - O agendamento em modo Firebase invoca `httpsCallable('bookAppointmentAtomic')`.
  - No backend, a Cloud Function `bookAppointmentAtomic` executa transação atômica (`db.runTransaction`), validando validade do trial/assinatura, limites de horário e ausência de sobreposição.
  - Regras em `firestore.rules` (linhas 379–381) proíbem criação direta de agendamentos por clientes públicos não autenticados (`allow create: if isTenantStaff(tenantId)...`), impedindo dados fictícios ou sem validação.
- **Classificação:** **PASS**

### 2.6 Consistência Regional (`southamerica-east1`)
- **Mapeamento Auditado:**
  - `functions/index.js` (linha 14): `setGlobalOptions({ region: "southamerica-east1" });`
  - `functions/index.js` (linha 637): `onRequest({ region: "southamerica-east1", cors: false }, ...)`
  - `public/js/firebase-config.js` (linha 24): `region: "southamerica-east1"`
  - `public/js/adapters/firebase-storage-adapter.js` (linhas 65 e 71): `window.firebase.app().functions('southamerica-east1')`
- **Classificação:** **PASS**

---

## 3. Auditoria do Webhook Asaas (`handleAsaasWebhook`)

### 3.1 Validação do Segredo do Webhook
- **Implementação em `functions/index.js` (linhas 645–651):**
  ```javascript
  const webhookToken = req.headers["asaas-access-token"];
  const expectedToken = process.env.ASAAS_WEBHOOK_SECRET;

  if (!expectedToken || !webhookToken || webhookToken !== expectedToken) {
    console.warn("⚠️ [Asaas Webhook] Tentativa de acesso não autorizada ou token inválido.");
    return res.status(401).json({ error: "Acesso não autorizado: token de webhook inválido ou ausente." });
  }
  ```
- **Classificação:** **PASS**

### 3.2 Comportamento Quando o Segredo Não Está Configurado
- **Análise Lógica:** Caso a variável de ambiente `ASAAS_WEBHOOK_SECRET` seja nula, indefinida ou vazia, `!expectedToken` avalia para `true`, provocando a rejeição imediata com HTTP `401 Unauthorized`. O endpoint opera em modo *fail-closed* absoluto.
- **Classificação:** **PASS**

### 3.3 Idempotência sob Eventos Duplicados e Concorrência
- **Implementação Atômica em `functions/index.js` (linhas 658–682):**
  Utiliza transação Firestore (`db.runTransaction`) na coleção `/processed_webhooks/{eventId}`. Se o documento existir, retorna HTTP `200` com `{ status: "already_processed", eventId }`. Se não existir, grava status `'processing'` com timestamp atômico antes de prosseguir.
- **Classificação:** **PASS**

### 3.4 Autorização e Mutação do Tenant
- **Implementação (linhas 684–728 e 807–855):**
  Identifica o tenant com base em `externalReference` ou busca pelo `asaasCustomerId`. A mutação do `subscriptionStatus` é executada no backend pelo Firebase Admin SDK dentro de um lote transacional (`db.batch().commit()`). Clientes web não possuem acesso de escrita nestes campos.
- **Classificação:** **PASS**

### 3.5 Mapeamento de Eventos e Estados da Assinatura
- **Tabela de Conformidade Oficial Asaas:**

| Evento Asaas | Novo `subscriptionStatus` | Comportamento no Tenant |
|---|:---:|---|
| `PAYMENT_RECEIVED` | `active` | Atualiza `lastPaymentDate`, `currentPeriodEnd` e limpa `canceledAt` |
| `PAYMENT_CONFIRMED` | `active` | Idem acima |
| `PAYMENT_OVERDUE` | `past_due` | Registra motivo de atraso |
| `PAYMENT_REFUNDED` | `past_due` | Alerta de estorno |
| `PAYMENT_DELETED` | `past_due` | Cobrança removida antes da liquidação |
| `PAYMENT_CHARGEBACK_REQUESTED` | `past_due` | Alerta de contestação |
| `SUBSCRIPTION_INACTIVATED` | `canceled` | Registra `canceledAt: ISO` |
| `SUBSCRIPTION_DELETED` | `canceled` | Idem acima |
| `SUBSCRIPTION_UPDATED` | `active` / `canceled` | Condicionado ao payload `subscription.status` |

- **Classificação:** **PASS**

### 3.6 Tratamento de Pagamentos Desordenados ou Obsoletos (Salvaguardas Temporais)
- **Implementação em `functions/index.js` (linhas 774–805):**
  1. **Prevenção de Reativação Indevida:** Se um evento de pagamento tentar alterar o status para `active` enquanto o tenant está `canceled`, o webhook verifica se o pagamento pertence à mesma assinatura desativada. Sem comprovação de nova assinatura (`isDifferentSubscription`) ou data posterior ao cancelamento (`isPostCancellationPayment`), a reativação é bloqueada.
  2. **Prevenção de Reversão por Cobrança Atrasada Antiga:** Se um evento `PAYMENT_OVERDUE` chegar para um tenant `active`, mas o vencimento (`dueDate`) for anterior ao último pagamento confirmado (`lastPaymentDate`), a reversão para `past_due` é bloqueada.
- **Classificação:** **PASS**

### 3.7 Alinhamento com a Documentação do Asaas API v3
- O cabeçalho `asaas-access-token`, a estrutura de payload e os nomes dos eventos seguem estritamente as especificações oficiais do Asaas.
- **Classificação:** **PASS**

---

## 4. Auditoria de Segurança e Configuração

### 4.1 Credenciais e Segredos Expostos
- **Auditoria Automatizada:** Varredura via script em todos os arquivos de código-fonte (`.html`, `.js`, `.json`) procurando padrões regex de credenciais privadas (`AIza...`, `BEGIN PRIVATE KEY`, `service_account`, `private_key`, `sk_live...`).
- **Resultado:** **Zero credenciais encontradas.** `public/js/firebase-config.js` mantém strings vazias para configuração do cliente web.
- **Classificação:** **PASS**

### 4.2 Restritividade das Regras do Cloud Firestore (`firestore.rules`)
- **Regras Inspecionadas (434 linhas):**
  - Default deny no topo: `match /{document=**} { allow read, write: if false; }`.
  - Imutabilidade de faturamento: `areImmutableFieldsUnchanged(['createdAt', 'createdBy', 'ownerUid', 'planId', 'subscriptionStatus', 'trialStartedAt', 'trialEndsAt', 'isDemo'])`.
  - Regras de `/appointments`: Leitura restrita à equipe autenticada (`isTenantStaff`). Criação direta no cliente permitida apenas para a equipe autenticada com assinatura válida (`isTenantStaff(tenantId) && isTenantSubscriptionValid(tenantId)`). Agendamentos públicos de clientes não autenticados são forçados a passar por `bookAppointmentAtomic`.
- **Classificação:** **PASS**

### 4.3 Divergências Entre Regras, Funções e Escritas
- As regras de segurança e as Cloud Functions estão perfeitamente sincronizadas:
  - Criação de profissionais: bloqueada diretamente nas regras (`allow create: if false`), delegada a `addProfessionalAtomic`.
  - Agendamentos públicos: clientes externos utilizam `bookAppointmentAtomic`.
  - Assinaturas e trials: mutáveis exclusivamente via `handleAsaasWebhook` e `adminUpdateTenantSubscription`.
- **Classificação:** **PASS**

### 4.4 Painel Master Admin (`public/admin.html`)
- **Aviso de Arquitetura e Segurança:** Elemento `#admin-security-notice` ativo na interface, esclarecendo que em modo `firebase` as ações exigem autenticação master com Custom Claim `{ admin: true }`.
- **Funções Administrativas:** `extendTrial()` e `activateSubscription()` invocam a Cloud Function `adminUpdateTenantSubscription` via `httpsCallable`. A função no backend valida `request.auth.token.admin === true` e audita as ações em `/admin_audit_logs`.
- **Classificação:** **PASS**

---

## 5. Auditoria de Execução e Cobertura de Testes

### 5.1 Execução da Suíte de Testes
- **Comando Executado:**
  ```powershell
  node C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\run_all_test_suites.js
  ```
- **Consolidação Geral:**
  - **Suítes de Teste Executadas:** 10
  - **Suítes Aprovadas:** 10 (100%)
  - **Suítes com Falha:** 0 (0%)
  - **Total de Asserções Aprovadas:** 163 / 163 (100%)

### 5.2 Tipologia dos Testes e Ambiente de Execução
Para transparência e integridade de auditoria, todos os 163 testes foram classificados por natureza e dependência de ambiente:

| Suíte | Arquivo de Teste | Asserções | Natureza do Teste | Depende de Emulador / Nuvem? |
|---|---|:---:|---|:---:|
| 1. Motor de Agendamento | `test_scheduler.js` | 13 | **Unitário Puro** (Matemática de intervalos, anti-overbooking, almoço) | Não |
| 2. Isolamento Multi-Tenant | `test_isolation_and_business_rules.js` | 12 | **Simulação em Memória** (`LocalMockStorageAdapter`, isolamento por ID) | Não |
| 3. Auditoria de Segurança Modular | `test_security_audit.js` | 26 | **Análise Estática de Contratos / AST** (Regex de regras e backend) | Não |
| 4. Firebase Auth & Segurança | `test_firebase_auth.js` | 22 | **Unitário + Mock Local** (Traduções de erros Auth, validações de senha) | Não |
| 5. Scripts Inline dos HTMLs | `test_html_inline_scripts.js` | 4 | **Simulação Sintética DOM** (Carga livre de erros dos 4 HTMLs) | Não |
| 6. Fluxo em `agendar.html` | `test_agendar_flow.js` | 3 | **Integração Sintética de UI** (Eventos e seletores de slots) | Não |
| 7. Integração Firebase | `test_firebase_integration.js` | 8 | **Simulação Transacional em Memória** (Concorrência e cotas) | Não |
| 8. Regressão REC-4 | `test_rec4_fixes.js` | 26 | **Estático + Runtime** (Alinhamento de região, fallbacks, admin script) | Não |
| 9. Webhook Asaas Local | `test_asaas_webhook_local.js` | 16 | **Simulação HTTP em Memória** (Idempotência atômica, salvaguardas) | Não |
| 10. Isolamento de Hosting | `test_rec4_6_hosting_isolation.js` | 33 | **Inspeção Estática de Diretórios** (17 ativos públicos, sem vazamentos) | Não |
| *Histórico de Emuladores Oficiais* | `test_etapa_2_5_...` / `test_etapa_2_6_...` | 38 | **Integração Real em Emulador Oficial** (Firebase CLI) | Sim (`firebase emulators:exec`) |
| *Testes em Nuvem de Produção* | N/A | 0 | **Nenhum teste em produção realizado** (Proibido antes do Blaze) | Sim (Exige Plano Blaze) |

- **Classificação:** **PASS**

---

## 6. Matriz Consolidada de Conformidade REC-4.1

| Item de Verificação | Requisito da Auditoria | Status | Evidência Técnica |
|---|---|:---:|---|
| **1.1 Repositório** | Inspecionar status e diffs | **PASS** | `saas` não é git; comparado com backups; sem alterações indevidas. |
| **1.2 Provedor Padrão** | `local_mock` mantido como padrão | **PASS** | `public/js/config.js` linha 112: `activeStorageProvider: 'local_mock'`. |
| **2.1 Ordem de Scripts** | Ordem correta de scripts e SDKs | **PASS** | Firebase Compat v10.12.0 carregado antes dos adaptadores e serviços. |
| **2.2 Fallback Silencioso** | Eliminar fallback silencioso | **PASS** | `storage-adapter.js` lança exceção descritiva quando adapter ausente. |
| **2.3 Banner de Erro** | Exibir erro visualmente ao usuário | **PASS** | `#provider-error-alert` exibe a mensagem e oculta `#booking-container`. |
| **2.4 Modo Demonstração** | `local_mock` 100% funcional | **PASS** | Operação demo local validada sem chamadas de rede. |
| **2.5 Cloud Functions** | Usar funções reais no agendamento | **PASS** | `bookAppointmentAtomic` com transação atômica; escrita direta bloqueada nas regras. |
| **2.6 Região Consistente**| `southamerica-east1` em todos os pontos | **PASS** | Alinhado em `functions/index.js`, `firebase-config.js` e adapters. |
| **3.1 Segredo Webhook** | Validar `asaas-access-token` | **PASS** | Comparado estritamente com `process.env.ASAAS_WEBHOOK_SECRET`. |
| **3.2 Segredo Não Configurado** | Falha fechada (fail-closed) | **PASS** | Retorna HTTP 401 caso `expectedToken` não exista no ambiente. |
| **3.3 Idempotência** | Bloqueio atômico de duplicatas | **PASS** | Transação Firestore em `/processed_webhooks/{eventId}`. |
| **3.4 Mutação Tenant** | Atualização segura de assinatura | **PASS** | Realizada via Admin SDK no backend (`batch.commit()`). |
| **3.5 Mapeamento Estados**| Mapeamento de eventos Asaas | **PASS** | Status `active`, `past_due`, `canceled` rigorosamente mapeados. |
| **3.6 Salvaguardas Temporais** | Prevenção de eventos desordenados | **PASS** | Bloqueia reativação de assinaturas canceladas e sobreposições de overdue. |
| **3.7 Alinhamento Asaas** | Conforme documentação v3 Asaas | **PASS** | Headers, payloads e eventos 100% conformes. |
| **4.1 Segredos no Código** | Nenhuma credencial privada exposta | **PASS** | Varredura regex com zero credenciais no código ou frontend. |
| **4.2 Regras Firestore** | Regras restritivas e imutáveis | **PASS** | 434 linhas de regras com default-deny e proteção de campos sensíveis. |
| **4.3 Divergências** | Sincronia entre regras e funções | **PASS** | Escrita direta de agendamentos e equipe sincronizada com as callables. |
| **4.4 Master Admin** | Ações administrativas autênticas | **PASS** | `#admin-security-notice` ativo; callables exigem Custom Claim `{ admin: true }`. |
| **5.1 Suíte de Testes** | Execução e consolidação | **PASS** | 10 suítes aprovadas, 163 asserções (100% PASS). |
| **5.2 Transparência** | Diferenciação dos tipos de teste | **PASS** | Tabela detalhada separando unitários, estáticos, simulados e emuladores. |

---

## 7. Decisão e Veredito Final

### Veredito: **PRONTO PARA PREPARAR DEPLOY**

O projeto **AlanSM Booking** cumpre integralmente todos os critérios de qualidade, segurança e arquitetura auditados. A base de código local está consolidada, segura, isolada no diretório `public/` e pronta para publicação.

### Pré-requisito Externo Obrigatório Antes do Deploy Remoto:
1. **Ação do Usuário / Proprietário (P0-01):**  
   Acessar o [Console do Google Cloud / Firebase](https://console.firebase.google.com/) para o projeto `gen-lang-client-0623364466` e associar uma conta de faturamento (Plano Blaze), configurando um alerta de orçamento rígido (ex.: R$ 30,00/mês).  
   *Nenhum comando de deploy remoto (`firebase deploy`) deve ser executado antes da conclusão desta etapa.*

2. **Roteiro Operacional de Implantação Aprovado:**  
   O procedimento de deploy estruturado em 7 etapas, o protocolo de bootstrap do Master Admin via `scripts/set_admin_claim.js`, os testes de validação pós-deploy e o plano de rollback imediato já estão documentados em [`reports/REC-4.5-DEPLOY-PLAN.md`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/REC-4.5-DEPLOY-PLAN.md).
