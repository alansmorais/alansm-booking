# AlanSM Booking — REC-4.4: Relatório de Aplicação dos Ajustes Locais (FIX-01, FIX-02 e FIX-03)

**Data de Implementação:** 22 de outubro de 2026  
**Engenharia Responsável:** AlanSM Solutions Architecture & Security  
**Diretório de Trabalho Exclusivo:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Escopo Autorizado:** Resolução local estrita dos três achados da auditoria REC-4.3 (Hosting, Segurança Temporal do Webhook Asaas e Bootstrap Administrativo Seguro).  
**Veredito Oficial:** **READY FOR DEPLOY PLANNING** (Pronto para Planejamento e Execução do Deploy)

---

## 1. Resumo Executivo da Etapa

Com a autorização concedida na REC-4.4 para atuação puramente local, os três ajustes identificados na auditoria REC-4.3 foram implementados cirurgicamente, validados sintaticamente e integrados à suíte unificada de testes de regressão:
1. **FIX-01 (Firebase Hosting):** Bloco `"hosting"` adicionado a `firebase.json` com diretório público na raiz (`.`), ativação de `cleanUrls: true` e exclusão rigorosa de diretórios de backend, relatórios, scripts administrativos, backups e arquivos sensíveis. A estrutura multi-page (MPA) foi 100% preservada sem rewrites destrutivos de SPA.
2. **FIX-02 (Segurança Temporal do Webhook Asaas):** Incorporadas salvaguardas temporais e de modelo de negócio em `functions/index.js` (`handleAsaasWebhook`), impedindo que eventos antigos, atrasados ou fora de ordem reativem indevidamente assinaturas já canceladas ou rebaixem salões em dia por cobranças superadas, sem bloquear novas assinaturas legítimas.
3. **FIX-03 (Bootstrap Administrativo Seguro):** Criado o script utilitário `scripts/set_admin_claim.js`, exigindo UID obrigatório, autenticação por Application Default Credentials (ADC), preservação de claims prévias, confirmação explícita interativa ("CONFIRMAR") e suporte a revogação (`--revoke`), sem qualquer chave privada ou credencial embutida.
4. **Validação Completa:** Todas as 9 suítes de testes foram executadas com sucesso, totalizando **130 asserções aprovadas com zero reprovações**. O provedor padrão permanece estritamente em `local_mock`.

---

## 2. Detalhamento Técnico das Correções Implementadas

### 2.1 FIX-01 — Configuração do Firebase Hosting (`firebase.json`)

#### Problema Pré-Existente
O arquivo `firebase.json` continha apenas as chaves `"firestore"`, `"functions"` e `"emulators"`. A execução de `firebase deploy --only hosting` resultaria em falha fatal da CLI por ausência de alvo de hospedagem.

#### Solução Aplicada
Adicionado o bloco `"hosting"` configurado sob medida para a arquitetura multi-page (MPA) do AlanSM Booking:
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
  },
```

#### Salvaguardas e Decisões de Arquitetura:
- **Diretório Público (`"."`):** Os arquivos HTML da aplicação (`index.html`, `agendar.html`, `painel.html`, `admin.html`) e as pastas públicas `css/` e `js/` residem na raiz do projeto e passam a ser servidos diretamente.
- **Preservação de Páginas HTML (Sem SPA Catch-All):** Não foi incluído rewrite genérico `{"source": "**", "destination": "/index.html"}`, garantindo que `/agendar.html`, `/painel.html` e `/admin.html` sejam servidos de forma autônoma e independente.
- **Suporte a Clean URLs:** Com `"cleanUrls": true`, a CDN do Firebase atende tanto requisições para `/agendar` quanto para `/agendar.html?s=slug` com perfeição.
- **Exclusão Estrita de Dados Sensíveis:** Pastas de código do backend (`functions/**`), relatórios internos (`reports/**`), scripts de teste e scratch (`scratch/**`), scripts administrativos (`scripts/**`), backups (`*.bak*`), regras de segurança do Firestore (`firestore.rules*`), índices (`firestore.indexes.json`) e documentações internas (`*.md`) estão formalmente na lista de `ignore` e **não serão servidos publicamente**.
- **Validação Sintática:** `node -e "JSON.parse(fs.readFileSync('firebase.json'))"` executado com saída `JSON VALID`.

---

### 2.2 FIX-02 — Segurança Temporal e de Modelo de Negócio no Webhook Asaas (`functions/index.js`)

#### Problema Pré-Existente
Anteriormente, o recebimento de `PAYMENT_RECEIVED` ou `PAYMENT_CONFIRMED` aplicava `newStatus = "active"` sem inspecionar o status prévio do tenant no Firestore. Um evento antigo de pagamento retransmitido pelo Asaas após o cancelamento do salão ressuscitaria incorretamente uma conta desativada. Além disso, eventos de cobrança vencida (`PAYMENT_OVERDUE`) atrasados poderiam rebaixar uma conta que já havia pago um ciclo posterior.

#### Solução Aplicada
Em `functions/index.js`, foi introduzida a Seção 5 de salvaguardas temporais antes da preparação do lote de mutação (`batch`):
```javascript
// 5. Salvaguardas Temporais e de Negócio (Prevenção de Eventos Fora de Ordem e Obsoletos)
const currentTenantData = tenantDoc.data();
const currentStatus = currentTenantData.subscriptionStatus;
const currentSubId = currentTenantData.asaasSubscriptionId;
const currentLastPaymentDate = currentTenantData.lastPaymentDate ? new Date(currentTenantData.lastPaymentDate) : null;
const currentCanceledAt = currentTenantData.canceledAt ? new Date(currentTenantData.canceledAt) : null;
const incomingPaymentDate = payment.paymentDate ? new Date(payment.paymentDate) : (payment.confirmedDate ? new Date(payment.confirmedDate) : null);
const incomingSubId = payment.subscription || subscription.id;

if (newStatus === "active" && currentStatus === "canceled") {
  // Caso 1: Tenant está cancelado. Um evento de ativação/pagamento chega.
  // Permite ativação apenas se for uma nova assinatura, evento de criação explícito ou pagamento posterior ao cancelamento.
  const isDifferentSubscription = Boolean(incomingSubId && currentSubId && incomingSubId !== currentSubId);
  const isExplicitNewSub = event === "SUBSCRIPTION_CREATED";
  const isPostCancellationPayment = Boolean(incomingPaymentDate && currentCanceledAt && incomingPaymentDate > currentCanceledAt);

  if (!isDifferentSubscription && !isExplicitNewSub && !isPostCancellationPayment) {
    console.warn(`⚠️ [Asaas Webhook] Evento de pagamento obsoleto/atrasado para assinatura cancelada (tenant: ${tenantId}, sub: ${incomingSubId || currentSubId}). Reativação bloqueada.`);
    newStatus = null;
    updateReason = `Ignorado: pagamento associado à assinatura já cancelada (${incomingSubId || currentSubId || "sem_id"})`;
  }
} else if (newStatus === "past_due" && currentStatus === "active") {
  // Caso 2: Cobrança em atraso antiga que chega após um pagamento posterior já confirmado
  if (payment.dueDate && currentLastPaymentDate) {
    const overdueDueDate = new Date(payment.dueDate);
    if (overdueDueDate < currentLastPaymentDate) {
      console.warn(`⚠️ [Asaas Webhook] Cobrança em atraso com vencimento (${payment.dueDate}) anterior ao último pagamento confirmado (${currentTenantData.lastPaymentDate}). Reversão para past_due bloqueada.`);
      newStatus = null;
      updateReason = `Ignorado: vencimento (${payment.dueDate}) anterior ao último pagamento confirmado`;
    }
  }
}
```

#### Tratamento de Cancelamentos e Reativações:
- Quando `newStatus === "canceled"`, grava `tenantUpdate.canceledAt = new Date().toISOString()`, estabelecendo a âncora temporal precisa para auditoria futura.
- Quando uma reativação legítima ocorre (nova assinatura ou pagamento comprovadamente posterior à data de cancelamento), `tenantUpdate.canceledAt` é limpo (`null`), o novo ID de assinatura é salvo em `asaasSubscriptionId` e `subscriptionStatus` retorna para `"active"`.
- A data de último pagamento (`lastPaymentDate`) só é atualizada se o evento recebido for mais recente que o registro atual, evitando regressão de datas.
- Mantida a idempotência atômica via `db.runTransaction()` e gravação em lote (`batch.commit()`).
- **Validação Sintática:** `node -c functions/index.js` executado com código 0 (sem erros).

---

### 2.3 FIX-03 — Bootstrap Administrativo Seguro (`scripts/set_admin_claim.js`)

#### Problema Pré-Existente
Não havia script no repositório para o desenvolvedor ou proprietário atribuir com segurança a Custom Claim `{ admin: true }` ao seu primeiro usuário administrativo.

#### Solução Aplicada
Criado o script CLI `scripts/set_admin_claim.js`:
- **Sem Chaves Hardcoded:** Conecta-se via Firebase Admin SDK utilizando **Application Default Credentials (ADC)** ou `GOOGLE_APPLICATION_CREDENTIALS`. Não contém credenciais, chaves privadas ou tokens no código.
- **Identificação Inequívoca:** O parâmetro `--uid <UID>` é **estritamente obrigatório**. Permissões não podem ser concedidas apenas por e-mail. Se `--email` for informado, o script realiza validação cruzada impedindo homônimos ou e-mails divergentes.
- **Preservação de Permissões Prévias:** As claims existentes do usuário são lidas antes e mescladas:
  `targetClaims = { ...currentClaims, admin: true };`
- **Confirmação Explícita Obrigatória:** O script exibe os dados cadastrais do usuário (UID, e-mail verificado, data de criação, claims atuais) e exige que o operador digite exatamente `"CONFIRMAR"` antes de gravar.
- **Suporte a Revogação:** O comando `--revoke` remove a propriedade `admin` mantendo as demais claims intactas.
- **Validação Sintática e de Interface:** Executado `node -c scripts/set_admin_claim.js` e `node scripts/set_admin_claim.js --help` com código 0. Conforme a restrição da tarefa, **nenhum usuário real foi alterado**.

---

## 3. Resultados da Execução da Suíte Completa de Testes

Todas as suítes de teste automatizadas foram executadas sequencialmente via `run_all_test_suites.js`. Com os 5 novos testes de regressão do FIX-01/FIX-02/FIX-03 em `test_rec4_fixes.js` e os 5 testes temporais em `test_asaas_webhook_local.js`, a suíte saltou de 120 para **130 asserções**:

```
================================================================
🚀 EXECUTANDO TODAS AS SUÍTES DE TESTE — ALANSM BOOKING (REC-4)
================================================================

▶ Executando: Motor de Agendamento (Anti-Overbooking) (test_scheduler.js)...
  ✅ Motor de Agendamento (Anti-Overbooking): APROVADO (13 testes)
▶ Executando: Isolamento Multi-Tenant e Negócios (test_isolation_and_business_rules.js)...
  ✅ Isolamento Multi-Tenant e Negócios: APROVADO (12 testes)
▶ Executando: Auditoria de Segurança Modular (test_security_audit.js)...
  ✅ Auditoria de Segurança Modular: APROVADO (26 testes)
▶ Executando: Firebase Auth & Segurança (test_firebase_auth.js)...
  ✅ Firebase Auth & Segurança: APROVADO (22 testes)
▶ Executando: Execução de Scripts Inline dos HTMLs (test_html_inline_scripts.js)...
  ✅ Execução de Scripts Inline dos HTMLs: APROVADO (4 testes)
▶ Executando: Fluxo de Seleção e Slots em agendar.html (test_agendar_flow.js)...
  ✅ Fluxo de Seleção e Slots em agendar.html: APROVADO (3 testes)
▶ Executando: Integração e Segurança Firebase (test_firebase_integration.js)...
  ✅ Integração e Segurança Firebase: APROVADO (8 testes)
▶ Executando: Regressão REC-4 (Correções Locais e Webhook) (test_rec4_fixes.js)...
  ✅ Regressão REC-4 (Correções Locais e Webhook): APROVADO (26 testes)
▶ Executando: Testes Locais do Webhook Asaas (Idempotência e Segurança) (test_asaas_webhook_local.js)...
  ✅ Testes Locais do Webhook Asaas (Idempotência e Segurança): APROVADO (16 testes)

================================================================
📊 CONSOLIDAÇÃO GERAL:
Suítes Aprovadas: 9 / 9 (100%)
Suítes Reprovadas: 0 / 9 (0%)
Total de Asserções Aprovadas: 130 / 130 (100% de Aprovação)
================================================================
```

---

## 4. Auditoria de Arquivos e Integridade do Repositório

### 4.1 Ficheiros Modificados na Etapa REC-4.4
1. `firebase.json` (Adicionado bloco `"hosting"` com diretório `"."`, `cleanUrls: true` e exclusões de segurança).
2. `functions/index.js` (Adicionadas salvaguardas temporais em `handleAsaasWebhook`).
3. `scripts/set_admin_claim.js` (Novo arquivo utilitário de bootstrap administrativo).
4. `scratch/test_rec4_fixes.js` (Expandido para 26 testes com asserções para FIX-01, FIX-02 e FIX-03).
5. `scratch/test_asaas_webhook_local.js` (Expandido para 16 testes com asserções temporais de webhook).
6. `reports/REC-4.4-LOCAL-FIXES.md` (Este relatório).
7. `PROJECT-STATUS.md` (Atualizado com status das correções).

Nenhum arquivo fora do escopo estrito autorizado foi modificado.

### 4.2 Provedor Padrão e Isolamento
- `js/config.js` linha 112: `activeStorageProvider: 'local_mock'`. Mantido 100% local, seguro e isolado.

### 4.3 Verificação de Repositório Git
- O comando `git diff --check` reportou que o diretório de trabalho `saas` não é um repositório Git inicializado (`fatal: not a git repository`). Conforme registrado nas etapas anteriores, o versionamento do projeto é gerido localmente via cópias de segurança (`.bak`).

---

## 5. Matriz Consolidada de Prontidão Pré-Deploy

| Item Auditado | Requisito Pré-Deploy | Status Atual | Evidência Técnica |
|---|---|:---:|---|
| **Hosting Configurado** | `firebase.json` possui `"hosting"` válido | **PASS** | Bloco adicionado com `public: "."`, `cleanUrls: true` e lista de `ignore` protegendo relatórios, backups e backend. |
| **Resiliência a Fora de Ordem** | Webhook impede ressuscitar assinaturas canceladas | **PASS** | `isDifferentSubscription`, `isPostCancellationPayment` e trava de `canceledAt` implementados e testados (16/16 testes). |
| **Bootstrap do Master Admin** | Script seguro sem chaves hardcoded e com confirmação | **PASS** | `scripts/set_admin_claim.js` implementado via ADC, exige `--uid` e confirmação `"CONFIRMAR"`. |
| **Master Admin Callables** | `adminListAllTenants` e `adminUpdateTenantSubscription` | **PASS** | Validação de claim `{ admin: true }` no servidor e trilha de auditoria em `/admin_audit_logs`. |
| **Regras Firestore** | Agendamentos públicos bloqueados na criação direta | **PASS** | 434 linhas em `firestore.rules`. Exige `isTenantStaff` e `isTenantSubscriptionValid`. Clientes forçados a `bookAppointmentAtomic`. |
| **Região Canônica** | `southamerica-east1` em todos os componentes | **PASS** | Alinhado no backend (`functions/index.js`) e no frontend (`firebase-config.js` e adapter). |
| **Segurança de Segredos** | Nenhum segredo ou chave privada no frontend | **PASS** | Varreduras regex limpas; segredo Asaas obtido de `process.env.ASAAS_WEBHOOK_SECRET` via Secret Manager. |
| **Cobertura de Testes** | 9 suítes automatizadas | **PASS** | 130/130 asserções aprovadas com 0 falhas. |
| **Provedor Padrão** | `local_mock` mantido intacto | **PASS** | Zero custos e zero chamadas remotas efetuadas. |

---

## 6. Riscos Pendentes e Dependências Externas

Com a conclusão integral dos 3 ajustes locais (`FIX-01`, `FIX-02`, `FIX-03`), **todos os bloqueadores de código e configuração local foram 100% resolvidos**.

Resta uma única dependência externa ao repositório:
- **P0-01 (Ação Externa do Usuário):** Acessar o Google Cloud Console do projeto `gen-lang-client-0623364466` e associar uma conta de faturamento para ativar o **Plano Blaze**, definindo um **Alerta de Orçamento** de R$ 30,00/mês. Nenhuma Cloud Function v2 pode ser publicada antes desta etapa.

---

### Veredito Final:
# **READY FOR DEPLOY PLANNING**

O código do AlanSM Booking está completamente blindado, corrigido, auditado e com todas as configurações de infraestrutura prontas para publicação no Firebase oficial assim que o proprietário autorizar.
