# AlanSM Booking — REC-5.2: Relatório de Remediação de Segurança Local

**Data da Execução:** 23 de Outubro de 2026  
**Ambiente:** Exclusivamente Local (Node.js v26.7.0 / Chrome v155)  
**Diretório do Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Veredito Oficial:** **APROVADO PARA TESTES LOCAIS**  
*(Código local 100% remediado, 189/189 asserções aprovadas com zero falhas; publicação remota mantida estritamente bloqueada conforme mandatório).*

---

## 1. Escopo e Garantias de Segurança

Nenhuma alteração remota, publicação no Google Apps Script, criação de planilhas no Google Drive, ativação de faturamento ou modificação na infraestrutura do Firebase/Asaas/Cloudflare foi executada. O provedor ativo de armazenamento permanece inalterado: `activeStorageProvider: 'local_mock'` em [`public/js/config.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/config.js).

### Integridade das Páginas HTML de Produção:
As quatro páginas HTML principais foram verificadas e mantiveram **100% de integridade** (hashes SHA-256 rigorosamente idênticos ao backup):
- [`public/index.html`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/index.html) — `Match: True`
- [`public/agendar.html`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/agendar.html) — `Match: True`
- [`public/painel.html`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/painel.html) — `Match: True`
- [`public/admin.html`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/admin.html) — `Match: True`

---

## 2. Cópia de Segurança e Verificação Prévia

Antes de qualquer edição nos arquivos de código-fonte, foi executado o backup completo pré-REC-5.2 em:

`C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\backups\pre_rec5_2`

- **Total de Arquivos Preservados:** 72 arquivos
- **Mismatches de SHA-256:** 0 (100% de correspondência bit a bit)
- **Script de Validação:** `scratch/create_pre_rec5_2_backup.js`

---

## 3. Inventário de Arquivos Modificados na Remediação

| Arquivo Modificado | Localização | Natureza da Alteração |
|---|---|---|
| [`Config.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Config.gs) | `backend/apps-script/Config.gs` | Inclusão da folha `RevokedTokens` em `SHEET_NAMES` e `SCHEMAS`; parâmetros `SECURITY` (PBKDF2 10.000 iterações, limite de reservas por contato). |
| [`Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs) | `backend/apps-script/Auth.gs` | Eliminação de segredo hardcoded (SEC-06); implementação de PBKDF2 com HMAC-SHA256 e `timingSafeEqual` (SEC-02); revogação no servidor e checagem de usuário ativo (SEC-03). |
| [`Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs) | `backend/apps-script/Appointments.gs` | Rejeição mandatória de cancelamento anônimo com HTTP 401 e cross-tenant com HTTP 403 (SEC-01); proteção anti-bot honeypot e rate limit de reservas por contato (SEC-07). |
| [`Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs) | `backend/apps-script/Code.gs` | Rejeição de tokens em query string (SEC-04); obrigatoriedade de POST para `listAppointments` e `cancelAppointment`; novo endpoint `logout` (SEC-03). |
| [`apps-script-storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js) | `public/js/adapters/apps-script-storage-adapter.js` | Remoção do cabeçalho `Authorization` para eliminar preflight CORS incompatível no Apps Script (SEC-09); transmissão de token no corpo JSON via POST; suporte a logout no servidor. |

---

## 4. Detalhamento Técnico das Remediações

### 4.1. SEC-01: Cancelamento Seguro com Autenticação e Autorização Mandatórias
- **Problema Anterior:** `cancelAppointment` avaliava `if (authUser)` sem exigir que `authUser` estivesse presente. Chamadas anônimas cancelavam reservas sem credenciais.
- **Remediação:**
  1. Em [`Appointments.gs:270-288`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs#L270-L288): Inserida validação estrita que rejeita chamadas anônimas com HTTP 401 (`code: "UNAUTHENTICATED"`).
  2. Inserida validação que rejeita operadores pertencentes a outros estabelecimentos com HTTP 403 (`code: "FORBIDDEN"`).
  3. Em [`Code.gs:152-163`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L152-L163): A rota `cancelAppointment` invoca `Auth.authorize()` e interrompe imediatamente a execução caso o token seja ausente ou inválido.

### 4.2. SEC-04 & SEC-09: Eliminação de Tokens em Query String e Contorno de CORS Preflight
- **Problema Anterior:** Tokens eram aceitos via `parameter.auth` em URLs GET. Além disso, o adapter enviava `headers['Authorization']`, o que no Google Apps Script aciona preflight CORS `OPTIONS` (não suportado) e tem cabeçalhos descartados no redirecionamento HTTP 302 de `script.google.com` para `script.googleusercontent.com`.
- **Remediação:**
  1. Em [`Code.gs:43-45`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L43-L45): Removido `parameter.auth`. Tokens trafegam exclusivamente via corpo JSON (`body.auth`).
  2. Em `Code.gs`: A rota `listAppointments` agora **exige método POST** (rejeita GET com HTTP 405 Method Not Allowed), impedindo vazamento de tokens e PII em URLs, histórico ou logs.
  3. No [`apps-script-storage-adapter.js:35-58`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js#L35-L58): O cabeçalho `Authorization` foi eliminado. Em chamadas autenticadas via POST, o token é incluído em `body.auth` com `Content-Type: text/plain;charset=utf-8` (tratado pelo navegador como *Simple Request*, eliminando requisições `OPTIONS` que quebravam no Apps Script).

### 4.3. SEC-02: Hashing Criptográfico Robusto com PBKDF2-HMAC-SHA256
- **Problema Anterior:** Senhas eram salvas com SHA-256 de passagem única sem fator de trabalho (*zero key stretching*).
- **Remediação:**
  1. Em [`Auth.gs:95-136`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs#L95-L136): Implementado padrão RFC 2898 (PBKDF2 com HMAC-SHA256, 10.000 iterações, chave de 32 bytes e sal aleatório individual de 16 bytes).
  2. Formato canônico persistido: `pbkdf2_sha256$10000$salt$hashBase64`.
  3. Implementada a função `Auth.timingSafeEqual` para comparação de tempo constante, eliminando vulnerabilidades a ataques de temporização (*timing attacks*).

### 4.4. SEC-03: Revogação de Sessão no Servidor e Checagem de Usuário Ativo
- **Problema Anterior:** Tokens JWT eram puramente stateless; logout apenas apagava dados do navegador e contas inativadas continuavam operando até expirar o token.
- **Remediação:**
  1. Criada a folha `RevokedTokens` para armazenar `tokenHash`, `userId`, `tenantId`, `revokedAt` e `expiresAt`.
  2. Implementado endpoint de `logout` em `Code.gs` e método `signOut()` assíncrono no adapter cliente.
  3. Em `Auth.verifySessionToken()`: Verifica se o hash do token está registrado em `RevokedTokens`.
  4. Em `Auth.authorize()`: Consulta em tempo real a folha `Users`. Se o usuário tiver sido desativado (`status !== 'active'`) ou excluído, o acesso é sumariamente revogado com HTTP 401.

### 4.5. SEC-06: Remoção de Chave Secreta Hardcoded de Fallback
- **Problema Anterior:** `Auth._getSecretKey()` recorria a uma chave estática de desenvolvimento caso `AUTH_SECRET_KEY` não estivesse presente no `ScriptProperties`.
- **Remediação:**
  1. Em [`Auth.gs:22-38`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs#L22-L38): Eliminada qualquer string estática em código.
  2. Se a chave não estiver configurada no `ScriptProperties` da Google (ou variável segura de ambiente), o sistema **falha fechado (fail-closed)** e lança uma exceção fatal, impedindo inicialização insegura.
  3. Criado o método `Auth.setSecretKeyForTesting(key)` estritamente para injeção controlada na suíte de testes locais.

### 4.6. SEC-07: Proteção Anti-Abuso e Limites de Agendamento Público
- **Problema Anterior:** Qualquer bot automatizado podia disparar centenas de reservas e esgotar cotas de execução do Google.
- **Remediação:**
  1. **Proteção Honeypot:** Campos ocultos `hp_website` / `website_url`. Se preenchidos por scripts de preenchimento automático, a requisição é rejeitada com HTTP 400 (`BOT_DETECTED`).
  2. **Limite Ativo por Contato (Rate Limiting):** Verifica na base de dados se o telefone do cliente já possui 5 ou mais reservas futuras ativas. Em caso afirmativo, responde HTTP 429 (`BOOKING_LIMIT_EXCEEDED`).
  3. **Idempotência Determinística:** Caso o cliente não envie chave explícita, o sistema gera uma chave derivada da tupla `auto_{tenantId}_{professionalId}_{startAtUtc}_{phone}`, evitando duplicidades em caso de múltiplos cliques.

---

## 5. Resultados dos Testes Automatizados e Regressão

Foram executadas **11 suítes de testes**, totalizando **189 asserções aprovadas com 0 falhas (100% de aprovação)**:

```text
================================================================
CONSOLIDAÇÃO GERAL DE TESTES DO ALANSM BOOKING (REC-5.2)
================================================================
Suíte 01: Motor de Agendamento (Anti-Overbooking)          - 13/13 PASS
Suíte 02: Isolamento Multi-Tenant e Negócios              - 12/12 PASS
Suíte 03: Auditoria de Segurança Modular                  - 26/26 PASS
Suíte 04: Firebase Auth & Segurança                       - 22/22 PASS
Suíte 05: Scripts Inline dos Ficheiros HTML               -  4/4   PASS
Suíte 06: Fluxo de Seleção e Slots em agendar.html        -  3/3   PASS
Suíte 07: Integração e Transações Firebase                -  8/8   PASS
Suíte 08: Regressão REC-4 (Correções e Webhooks)          - 26/26 PASS
Suíte 09: Testes Locais do Webhook Asaas                  - 16/16 PASS
Suíte 10: Isolamento do Firebase Hosting (public/)        - 33/33 PASS
Suíte 11: Remediação de Segurança Apps Script (REC-5.2)   - 26/26 PASS
----------------------------------------------------------------
TOTAL DE ASSERÇÕES AUTOMATIZADAS EXECUTADAS: 189 / 189 PASS (100%)
TESTES EM NAVEGADOR GOOGLE CHROME V155 (CDP): 4 PÁGINAS / 0 ERROS JS
================================================================
```

### Detalhamento da Suíte REC-5.2 (`test_rec5_apps_script.js`):
- **3.1 [SEC-01]:** Cancelamento anônimo rejeitado com HTTP 401 (`UNAUTHENTICATED`) — **PASS**
- **3.2 [SEC-01]:** Cancelamento por operador de outro tenant rejeitado com HTTP 403 (`FORBIDDEN`) — **PASS**
- **3.3 [SEC-01]:** Rota `cancelAppointment` em `Code.gs` sem token rejeitada com HTTP 401 — **PASS**
- **3.4 [SEC-02]:** Hashing PBKDF2 com 10.000 iterações e validação em tempo constante — **PASS**
- **3.5 [SEC-03]:** Revogação de sessão no servidor invalida token para chamadas futuras — **PASS**
- **3.6 [SEC-03]:** Conta de usuário com status inativo rejeitada em tempo real no `authorize` — **PASS**
- **3.7 [SEC-04 & 09]:** Tokens em query string ignorados e `listAppointments` exige POST — **PASS**
- **3.8 [SEC-06]:** Ausência de chave secreta falha fechada lançando exceção — **PASS**
- **3.9 [SEC-07]:** Proteção anti-bot honeypot rejeita agendamento malicioso (HTTP 400) — **PASS**
- **3.10 [SEC-07]:** Limite de agendamentos ativos por telefone bloqueia flood com HTTP 429 — **PASS**

---

## 6. Transparência Técnica: O Que é Simulado vs. Runtime Real

Para garantir clareza e honestidade de engenharia:
- **O que foi comprovado localmente:** A lógica de negócio, derivação matemática de PBKDF2, bloqueio atômico com double-check sob LockService, rejeição de requisições anônimas, validação em tempo real de status de usuários e proteção anti-bot honeypot funcionam perfeitamente na simulação Node.js e no navegador local.
- **O que NÃO pode ser testado localmente (Limitações do Apps Script Real):**
  1. A latência real de leitura e escrita das abas no Google Drive (normalmente entre 500ms e 2.5s por requisição);
  2. O comportamento da fila de `LockService.getScriptLock()` quando múltiplos contêineres do Google Apps Script disputam a planilha sob alta carga simultânea;
  3. As cotas diárias de tempo de execução da conta Google do proprietário (90 minutos/dia no Gmail gratuito).

---

## 7. Riscos Restantes e Recomendações

1. **Escalabilidade Concorrente:** O uso do `LockService` global do Apps Script é ideal para pilotos com 1 a 3 estabelecimentos. Para centenas de reservas simultâneas em múltiplos salões, a arquitetura definitiva do **Firebase (Firestore + Cloud Functions v2)** deve ser ativada para garantir transações ACID distribuídas sem contenção global.
2. **Segurança de Credenciais em Produção:** Embora o PBKDF2 implementado aumente expressivamente a segurança contra ataques offline, em escala comercial recomenda-se utilizar login federado (Google Sign-In / OAuth2 ou Firebase Auth), eliminando o armazenamento de senhas em planilhas Google.

---

## 8. Veredito Final

### **APROVADO PARA TESTES LOCAIS**

- **Código:** Remediado com sucesso, documentado e testado.
- **Ambiente:** `local_mock` mantido como provedor padrão; 4 HTMLs intactos; backup verificado.
- **Próximos Passos:** Nenhuma ação externa foi tomada. A aplicação permanece segura, estável e pronta para demonstrações locais ou avanço planejado.
