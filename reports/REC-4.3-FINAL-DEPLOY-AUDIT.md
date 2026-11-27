# AlanSM Booking — REC-4.3: Auditoria Final Antes do Primeiro Deploy

**Data da Auditoria:** 22 de outubro de 2026  
**Auditor:** AlanSM Solutions Quality, Architecture & Security Engineering  
**Diretório Auditado:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Modo da Auditoria:** Somente Leitura e Verificação Estrita (Zero alterações no código nesta etapa)  
**Veredito Oficial:** **LOCAL FIXES REQUIRED** (Ajustes Locais de Configuração Obrigatórios Antes do Deploy)

---

## 1. Resumo Executivo da Auditoria

A etapa REC-4.2 preparou o projeto consolidando 120 asserções de teste aprovadas em 9 suítes. Esta auditoria independente (**REC-4.3**) realizou a inspeção final minuciosa de cada componente técnico, contrato de segurança, fluxo de webhooks, configuração de infraestrutura e procedimentos de implantação no projeto Firebase dedicado `gen-lang-client-0623364466`.

A arquitetura geral e as regras de segurança demonstram robustez exemplar. Contudo, a inspeção identificou **dois pontos técnicos de bloqueio de deploy e uma salvaguarda de negócio** que impedem declarar o projeto como pronto para publicação imediata sem correções prévias:
1. **Configuração de Hosting Ausente em `firebase.json`:** O arquivo `firebase.json` não contém o bloco `"hosting"`. O comando `firebase deploy --only hosting` falhará imediatamente.
2. **Vulnerabilidade a Eventos Fora de Ordem no Webhook Asaas:** `handleAsaasWebhook` não verifica se o status atual do tenant é `canceled` antes de aplicar `active`, permitindo que um evento antigo ou fora de ordem reative indevidamente uma assinatura cancelada.
3. **Ausência de Script de Bootstrap do Master Admin:** Não há script documentado no repositório para concessão offline da Custom Claim `{ admin: true }`.

---

## 2. Auditoria do Master Admin e Controle de Autorização

### 2.1 Inspeção de `adminListAllTenants` e `adminUpdateTenantSubscription`
Inspecionadas em `functions/index.js` (linhas 833–911):
- **Verificação de Identidade e Claims no Servidor:**
  ```javascript
  if (!request.auth || !request.auth.token || request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Acesso restrito ao Administrador Master da plataforma.");
  }
  ```
- **Confiabilidade Criptográfica:** A verificação ocorre no backend após a validação do token JWT assinado pelos servidores do Google Identity Platform. O cliente web não consegue forjar ou adulterar o conteúdo do token decodificado em `request.auth.token`.
- **Classificação:** **PASS**.

### 2.2 Impossibilidade de Auto-Atribuição de Privilégios por Usuários Normais
- **Mecanismo de Segurança:** No Firebase Authentication, Custom Claims só podem ser gravadas através do Firebase Admin SDK (`admin.auth().setCustomUserClaims()`), exigindo credenciais de conta de serviço Google Cloud.
- **Varredura no Código da Aplicação:** Varredura em busca de `setCustomUserClaims` em `functions/index.js`, `js/` e arquivos HTML resultou em zero ocorrências expostas a clientes ou funções públicas.
- **Conclusão:** Clientes autenticados, proprietários de salão ou clientes anônimos não possuem qualquer vetor para atribuir a si próprios a claim `admin`.
- **Classificação:** **PASS**.

### 2.3 Exposição de Dados Pessoais (PII) e Financeiros no Painel Master
- **Dados Retornados por `adminListAllTenants`:**
  A função retorna dados dos documentos da coleção `/tenants` e a contagem de profissionais ativos.
  - **Campos do Tenant:** `name`, `slug`, `category`, `phone`, `email`, `city`, `planId`, `subscriptionStatus`, `trialStartedAt`, `trialEndsAt`, `asaasCustomerId`, `asaasSubscriptionId`.
  - **Proteção de PII de Clientes:** A função **não** retorna a subcoleção `/appointments` nem nomes, CPFs ou telefones de clientes finais que agendam horários.
  - **Proteção de Dados Financeiros Sensíveis:** Não são armazenados nem retornados números de cartão de crédito, CVVs ou dados bancários (geridos integralmente no gateway Asaas).
  - **Acesso Restrito:** A função é acessível exclusivamente por quem possui a claim `{ admin: true }`.
- **Classificação:** **PASS**.

### 2.4 Procedimento de Criação e Gestão Inicial do Administrador Master
- **Constatação da Auditoria:** Não existe no repositório um script utilitário dedicado para conceder a claim inicial de administrador ao proprietário da plataforma.
- **Risco:** Sem um procedimento formalizado, o desenvolvedor pode recorrer a comandos improvisados ou tentar manipular o banco diretamente.
- **Recomendação:** Criar o script `scripts/set_admin_claim.js` que utiliza o Firebase Admin SDK localmente com credenciais ADC/Service Account para conceder `{ admin: true }` a um email ou UID específico.
- **Classificação:** **LOCAL FIX REQUIRED (Documentação e Script Utilitário)**.

---

## 3. Auditoria do Webhook Asaas (`handleAsaasWebhook`)

### 3.1 Inspeção do Fluxo Completo
- **Método HTTP:** Linhas 639–642 rejeitam requisições não-POST com HTTP `405 Method Not Allowed` e cabeçalho `Allow: POST`.
- **Autenticação:** Linhas 645–651 comparam o cabeçalho `asaas-access-token` com `process.env.ASAAS_WEBHOOK_SECRET`. Se o segredo não estiver configurado no ambiente (`!expectedToken`), o endpoint opera no modo *fail-closed*, rejeitando imediatamente com HTTP `401 Unauthorized`.
- **Idempotência Atômica:** Linhas 660–682 realizam `db.runTransaction()` na coleção `/processed_webhooks/{eventId}`. A primeira requisição reserva o ID com status `processing`; requisições concorrentes ou duplicadas subsequentes recebem HTTP `200 OK` com `{ status: "already_processed" }`.
- **Localização de Tenant:** Busca por `externalReference` (tenantId direto) com fallback para consulta indexada por `asaasCustomerId`. Se não encontrar, registra evento ignorado e responde HTTP 200 para evitar loops infinitos de reenvio do Asaas.
- **Atualização Atômica:** Linhas 775–816 agrupam a atualização do tenant e o registro de auditoria do webhook em um único lote (`db.batch().commit()`).

### 3.2 Eventos Suportados vs Documentação Oficial Asaas v3
- **Mapeamento Homologado:**
  - `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED` -> `subscriptionStatus: 'active'`
  - `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`, `PAYMENT_CHARGEBACK_REQUESTED` -> `subscriptionStatus: 'past_due'`
  - `SUBSCRIPTION_INACTIVATED`, `SUBSCRIPTION_DELETED` -> `subscriptionStatus: 'canceled'`
  - `SUBSCRIPTION_UPDATED` -> `active` (se status gateway `ACTIVE`) ou `canceled` (se `INACTIVE`)
- **Eventos Não Mapeados (ex: `PAYMENT_CREATED`):** O bloco `switch` cai no `default`. A variável `newStatus` permanece `null`. O tenant **não** sofre qualquer alteração de estado. O webhook apenas registra o log na coleção `/processed_webhooks`.
- **Classificação:** **PASS**.

### 3.3 Análise Crítica: Eventos Antigos ou Fora de Ordem (Race Condition Temporal)
- **ACHADO TÉCNICO IMPORTANTE:**
  Inspecionando as linhas 734–798 de `functions/index.js`, nota-se que se um evento `PAYMENT_RECEIVED` ou `PAYMENT_CONFIRMED` for recebido:
  ```javascript
  case "PAYMENT_RECEIVED":
  case "PAYMENT_CONFIRMED":
    newStatus = "active";
    updateReason = `Pagamento confirmado (${event})`;
    break;
  ```
  O código **não verifica o status atual do tenant antes de aplicar `active`**.
  - **Cenário de Falha:**
    1. O estabelecimento encerra suas atividades ou cancela formalmente o plano (`subscriptionStatus: 'canceled'`).
    2. Por motivo de atraso de fila, reenvio manual no painel Asaas ou retransmissão de evento antigo da operadora, um webhook referente a uma cobrança passada (`PAYMENT_RECEIVED`) chega após o cancelamento.
    3. O código atual executará `batch.update(tenantRef, { subscriptionStatus: 'active' })`, reativando indevidamente a conta cancelada.
  - **Correção Necessária:**
    Inserir uma trava de estado e validação de data:
    ```javascript
    const currentStatus = tenantDoc.data().subscriptionStatus;
    // Não reativa conta cancelada via simples confirmação de pagamento avulsa
    if (currentStatus === "canceled" && newStatus === "active") {
      console.warn(`⚠️ [Asaas Webhook] Ignorando ativação para tenant ${tenantId}: status atual é 'canceled'.`);
      newStatus = null; // Mantém cancelado
    }
    ```
    Além disso, verificar se `payment.paymentDate` não é anterior ao `lastPaymentDate` já registrado.
- **Classificação:** **LOCAL FIX REQUIRED (Prevenção de Reativação Indevida)**.

---

## 4. Auditoria do Firebase e Segurança

### 4.1 Regras de Segurança do Cloud Firestore (`firestore.rules`)
- **Linhas Totais:** 434 linhas.
- **Padrão Fechado:** `match /{document=**} { allow read, write: if false; }` no topo.
- **Agendamentos (`/appointments`):**
  - Leitura restrita à equipe autenticada do salão (`isTenantStaff`), protegendo PII dos clientes.
  - Escrita direta no Firestore restrita a membros da equipe (`isTenantStaff`) com assinatura válida (`isTenantSubscriptionValid`).
  - Clientes públicos estão impedidos de criar ou editar agendamentos diretamente no banco.
- **Profissionais (`/professionals`):**
  - Criação direta proibida (`allow create: if false;`). Força o uso da Cloud Function `addProfessionalAtomic`.
  - Reativação direta bloqueada nas regras (`!(resource.data.active == false && request.resource.data.active == true)`).
- **Campos de Faturamento e Planos:**
  - `subscriptionStatus`, `planId`, `trialStartedAt`, `trialEndsAt`, `ownerUid`, `createdBy`, `isDemo` blindados via `areImmutableFieldsUnchanged`.
- **Classificação:** **PASS**.

### 4.2 Cloud Functions Exportadas e Consistência de Região
- **Região Global:** `setGlobalOptions({ region: "southamerica-east1" });` ativo no topo de `functions/index.js`.
- **Funções Exportadas (9 no total):**
  1. `bookAppointmentAtomic` (Callable v2, `southamerica-east1`)
  2. `getAvailableSlotsSecure` (Callable v2, `southamerica-east1`)
  3. `checkPlanLimits` (Callable v2, `southamerica-east1`)
  4. `addProfessionalAtomic` (Callable v2, `southamerica-east1`)
  5. `registerTenantAccount` (Callable v2, `southamerica-east1`)
  6. `getUserEstablishments` (Callable v2, `southamerica-east1`)
  7. `handleAsaasWebhook` (HTTPS onRequest v2, `southamerica-east1`, cors: false)
  8. `adminListAllTenants` (Callable v2, `southamerica-east1`, Custom Claim `{ admin: true }`)
  9. `adminUpdateTenantSubscription` (Callable v2, `southamerica-east1`, Custom Claim `{ admin: true }`)
- **Frontend Alinhado:** `js/firebase-config.js` e `js/adapters/firebase-storage-adapter.js` chamam explicitamente `southamerica-east1`.
- **Classificação:** **PASS**.

### 4.3 Fluxo de Agendamento Público em `agendar.html`
- O script da página invoca `SaasBookingService.createAppointment()`.
- O serviço detecta `FirebaseStorageAdapter` e invoca `storage.bookAppointmentAtomic(appt)`.
- O adaptador executa `httpsCallable('bookAppointmentAtomic')`.
- O backend executa transação no Firestore validando cotas, horário de expediente, intervalo de almoço e sobreposição de horários (anti-overbooking).
- Em caso de falha do Firebase, `storage-adapter.js` lança erro explícito e desoculta `#provider-error-alert` na tela, sem recorrer a fallback silencioso.
- **Classificação:** **PASS**.

### 4.4 Identificação de Dependências Não Testadas em Instância Real
Para transparência absoluta, os seguintes componentes foram validados via simulação local e contratos estáticos, mas **não foram submetidos a uma instância de nuvem real**:
1. **Google Cloud Secret Manager:** A injeção de `ASAAS_WEBHOOK_SECRET` em runtime de produção das Cloud Functions v2.
2. **Entrega Real de Webhooks Asaas:** O tráfego HTTPS originado dos servidores do Asaas até a URL final da Cloud Function.
3. **Custom Claims em Sessões Reais:** A persistência e propagação do token JWT com a claim `{ admin: true }` no navegador.
- **Classificação:** **VERIFICADO LOCALMENTE / AGUARDANDO DEPLOY PARA HOMOLOGAÇÃO**.

### 4.5 Estado do Provedor Padrão
- Inspecionado em `js/config.js` (linha 112): `activeStorageProvider: 'local_mock'`.
- O sistema opera 100% isolado em modo de demonstração local, sem gerar chamadas de rede ou custos acidentais.
- **Classificação:** **PASS**.

---

## 5. Auditoria do Plano de Primeiro Deploy e Configuração de Infraestrutura

### 5.1 Inspeção do Arquivo `firebase.json`
- **Conteúdo Atual de `firebase.json`:**
  ```json
  {
    "firestore": {
      "rules": "firestore.rules",
      "indexes": "firestore.indexes.json"
    },
    "functions": [
      {
        "source": "functions",
        "codebase": "default",
        "ignore": [ ... ]
      }
    ],
    "emulators": { ... }
  }
  ```
- **ACHADO TÉCNICO CRÍTICO (Bloqueador de Deploy):**
  **Não existe o bloco `"hosting"` configurado no `firebase.json`!**  
  Se o comando `firebase deploy --only hosting` for executado, a CLI do Firebase abortará com:
  `Error: No hosting configuration found in firebase.json`.
- **Configuração Obrigatória a Adicionar em `firebase.json`:**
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
      "*.bak*",
      "*.md"
    ],
    "rewrites": [
      { "source": "/agendar/:slug", "destination": "/agendar.html" }
    ]
  }
  ```
- **Classificação:** **LOCAL FIX REQUIRED (Configuração de Hosting)**.

### 5.2 Separação de Custos: Passos Locais vs Passos com Faturamento
Para total transparência com o proprietário do projeto:

| Fase | Ação | Risco de Custo | Detalhes Técnicos |
|---|---|:---:|---|
| **Local (Zero Custo)** | Ajustar `firebase.json` com bloco `hosting` | **R$ 0,00** | Edição local em arquivo texto. |
| **Local (Zero Custo)** | Ajustar proteção contra eventos fora de ordem no webhook | **R$ 0,00** | Edição local em `functions/index.js`. |
| **Local (Zero Custo)** | Executar suítes de teste locais | **R$ 0,00** | Execução Node.js na máquina de desenvolvimento. |
| **Local (Zero Custo)** | Publicar regras e índices (`--only firestore`) | **R$ 0,00** | Não exige plano Blaze; dentro da cota gratuita Spark. |
| **Nuvem (Exige Blaze)** | Ativação do Plano Blaze no Console Google Cloud | **R$ 0,00 (se < limites)** | Exige cartão para verificação. Cota gratuita cobre 2M invocações/mês. Alerta de R$ 30,00/mês obrigatório. |
| **Nuvem (Exige Blaze)** | Publicação de Cloud Functions v2 (`--only functions`) | **Mínimo / Coberto** | Utiliza Cloud Build (120 min grátis/dia) e Artifact Registry (0,5 GB grátis). |
| **Nuvem (Exige Blaze)** | Criação de segredo no Secret Manager | **R$ 0,00** | 6 versões de segredo gratuitas ativas no GCP. |
| **Nuvem (Hosting)** | Publicação do Frontend (`--only hosting`) | **R$ 0,00** | Coberto pelo nível gratuito (10 GB de transferência/mês). |

---

## 6. Resultados Reais da Execução da Suíte de Testes

Executado o Master Runner unificado (`scratch/run_all_test_suites.js`):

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
  ✅ Regressão REC-4 (Correções Locais e Webhook): APROVADO (21 testes)
▶ Executando: Testes Locais do Webhook Asaas (Idempotência e Segurança) (test_asaas_webhook_local.js)...
  ✅ Testes Locais do Webhook Asaas (Idempotência e Segurança): APROVADO (11 testes)

================================================================
📊 CONSOLIDAÇÃO GERAL:
Suítes Aprovadas: 9 / 9
Suítes Reprovadas: 0 / 9
Total de Asserções Aprovadas: 120 / 120 (100% de Aprovação)
================================================================
```

---

## 7. Matriz de Decisão e Veredito da Auditoria

| Item Auditado | Requisito de Produção | Status | Observação Técnica |
|---|---|:---:|---|
| **Master Admin Callables** | `request.auth.token.admin === true` verificado no servidor | **PASS** | Validado em `adminListAllTenants` e `adminUpdateTenantSubscription`. |
| **Imunidade de Claims** | Impossível auto-atribuição de admin por clientes | **PASS** | Zero funções ou regras permitem mutação de claims por clientes. |
| **Privacidade de Dados** | Painel Master não expõe PII desnecessária | **PASS** | Agendamentos e dados de cartão não são retornados. |
| **Bootstrap do Admin** | Script de concessão de claim documentado e seguro | **LOCAL FIX** | Necessário criar `scripts/set_admin_claim.js`. |
| **Webhook Asaas** | Token secreto fail-closed e método POST estrito | **PASS** | Retorna 401 e 405 respectivamente. |
| **Idempotência Webhook** | Reserva transacional atômica contra duplicatas | **PASS** | `db.runTransaction` com `processed_webhooks/{eventId}`. |
| **Resiliência a Fora de Ordem**| Evento antigo não reativa assinatura cancelada | **LOCAL FIX** | Necessário inserir trava de estado em `handleAsaasWebhook`. |
| **Regras Firestore** | Agendamento público não pode criar direto | **PASS** | Criação pública em `/appointments` bloqueada; exige `bookAppointmentAtomic`. |
| **Consistência de Região** | `southamerica-east1` em todos os pontos | **PASS** | Padronizado no client e backend. |
| **Hosting Configurado** | Bloco `"hosting"` presente em `firebase.json` | **LOCAL FIX** | `firebase.json` não possui bloco `hosting`. |
| **Provedor Padrão** | `local_mock` mantido intacto | **PASS** | `js/config.js` preservado com `local_mock`. |

---

### Veredito Obrigatório:
# **LOCAL FIXES REQUIRED**

**Justificativa Técnica:**  
O núcleo de segurança da aplicação está 100% aprovado e as 9 suítes de teste com 120 asserções passam sem erros. No entanto, o projeto não deve ser publicado na nuvem antes de aplicar 3 ajustes locais rápidos e indolores:
1. Adicionar o bloco `"hosting"` em `firebase.json` (evita falha fatal na CLI de deploy).
2. Adicionar trava de estado em `handleAsaasWebhook` para impedir que eventos antigos ou fora de ordem reativem tenants cancelados.
3. Adicionar o script offline `scripts/set_admin_claim.js` para permitir ao proprietário conceder a Custom Claim `{ admin: true }` ao seu usuário de forma segura.

---

## 8. Próximos Passos Recomendados (Aguardando Autorização do Usuário)

Nenhuma alteração de código ou publicação remota foi executada nesta auditoria. Assim que autorizado pelo usuário:
1. **Passo 1 (Local):** Aplicar os 3 ajustes locais (`firebase.json`, trava fora de ordem no webhook e `scripts/set_admin_claim.js`).
2. **Passo 2 (Local):** Rodar novamente as suítes de teste para certificar que as adições mantêm 100% de aprovação.
3. **Passo 3 (Externo):** O proprietário ativa o Plano Blaze no Google Cloud Console com alerta de orçamento de R$ 30,00/mês.
4. **Passo 4 (Deploy):** Executar a sequência controlada de publicação descrita na Seção 6 de `REC-4.2-PREDEPLOY-READINESS.md`.
