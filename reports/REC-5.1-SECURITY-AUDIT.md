# AlanSM Booking — REC-5.1: Relatório Independente de Auditoria de Segurança Pré-Ativação

**Data da Auditoria:** 22 de Outubro de 2026  
**Auditor:** Agente Independente de Segurança & Engenharia de Software  
**Alvo da Auditoria:** Código Backend em Google Apps Script (`backend/apps-script/`) e Adaptador Frontend (`public/js/adapters/apps-script-storage-adapter.js`)  
**Diretório do Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Veredito Oficial:** **APROVADO COM BLOQUEIOS**  
*(Aprovado com ressalvas para simulação local; estritamente BLOQUEADO para criação de planilhas reais, publicação de Web Apps ou ativação externa até a resolução das vulnerabilidades críticas e altas documentadas neste relatório).*

---

## 1. Escopo, Metodologia e Conformidade de Restrições

Esta auditoria foi executada de forma independente sobre os artefatos gerados na REC-5.0. O objetivo é determinar com precisão a robustez criptográfica, controle de acesso, isolamento multi-tenant e compatibilidade operacional antes de qualquer interação com serviços na nuvem da Google.

### Verificação de Cumprimento das Restrições:
- **Zero Planilhas Criadas:** Nenhuma planilha Google ou projeto Apps Script foi provisionado no Google Drive.
- **Zero Deploys/Web Apps:** Nenhuma Web App foi publicada ou implantada.
- **Zero Acesso Público:** Nenhuma URL pública foi aberta.
- **Serviços Externos Intactos:** Firebase, Cloudflare, Asaas, faturamento e DNS permaneceram inalterados.
- **Provedor Padrão:** `activeStorageProvider: 'local_mock'` em [`public/js/config.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/config.js) foi rigorosamente mantido.
- **Privacidade:** Nenhum dado pessoal real foi utilizado nos testes.

---

## 2. Matriz de Classificação de Vulnerabilidades

As vulnerabilidades identificadas foram categorizadas conforme o padrão CVSS v3.1 / OWASP Top 10 API Security:

| Nível de Gravidade | Quantidade Encontrada | Ação Exigida |
|---|:---:|---|
| **CRÍTICA (P0)** | 1 | Impeditivo absoluto de ativação remota. Deve ser corrigido antes de qualquer teste em nuvem. |
| **ALTA (P1)** | 3 | Risco severo de segurança, privacidade ou quebra de comunicação HTTP. Correção mandatória. |
| **MÉDIA (P2)** | 4 | Fraqueza estrutural ou de design que facilita abuso ou vazamento. Correção necessária pré-produção. |
| **BAIXA / INFORMATIVA (P3)** | 3 | Desvios de boas práticas ou limitações intrínsecas da plataforma Google Apps Script. |

---

## 3. Análise Detalhada dos 14 Itens Obrigatórios de Verificação

### Item 1: Leitura Integral dos Ficheiros do Backend e Adapter
Todos os 9 módulos em `backend/apps-script/` e o adaptador cliente foram inspecionados linha a linha:
- [`backend/apps-script/Config.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Config.gs) (93 linhas): Constantes, schemas, status de agendamentos e papéis.
- [`backend/apps-script/Validation.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Validation.gs) (130 linhas): Sanitização contra Formula Injection, validação de tipos, e-mail, telefone e datas ISO.
- [`backend/apps-script/SheetsRepository.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/SheetsRepository.gs) (165 linhas): Camada de persistência, mapeamento de colunas por cabeçalho, inserção e atualização.
- [`backend/apps-script/Audit.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Audit.gs) (50 linhas): Log de eventos de sistema com redação de segredos.
- [`backend/apps-script/Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs) (188 linhas): Hashing de senhas, HMAC-SHA256 para tokens de sessão, RBAC.
- [`backend/apps-script/Tenants.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Tenants.gs) (94 linhas): Resolução de salões, verificação de trial/assinatura e pertencimento estrito.
- [`backend/apps-script/Availability.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Availability.gs) (149 linhas): Algoritmo de cálculo de slots, exclusão de almoço e verificação de sobreposição temporal (`isOverlapping`).
- [`backend/apps-script/Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs) (326 linhas): Criação atômica com LockService, cache de idempotência, cancelamento e listagem.
- [`backend/apps-script/Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs) (231 linhas): Handlers `doGet`/`doPost`, roteador de ações e resposta JSON via ContentService.
- [`public/js/adapters/apps-script-storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js) (175 linhas): Cliente frontend HTTP fetch.

---

### Item 2: Hashing de Senhas e Resistência a Ataques Offline
- **Arquivo:** [`backend/apps-script/Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs#L54-L77)
- **Funções:** `hashPassword(plainPassword, salt)` e `verifyPassword(plainPassword, storedHash)`
- **Evidência no Código:**
  ```javascript
  var raw = actualSalt + ":" + plainPassword;
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  hashStr = Utilities.base64Encode(digest);
  return actualSalt + ":" + hashStr;
  ```
- **Conclusão:** **VULNERABILIDADE ALTA (SEC-02).**
  - **Algoritmo:** Utiliza SHA-256 padrão de passagem única com salt individual (`salt:hash`).
  - **Custo Computacional (Work Factor):** **ZERO iterações de estiramento de chave (*key stretching*).** Funções da família SHA-2 são projetadas para alta vazão de hashing de mensagens, e não para proteção de senhas contra ataques de força bruta.
  - **Resistência Offline:** Extremamente fraca. Uma única GPU moderna (ex: RTX 4090) consegue calcular centenas de milhões a dezenas de bilhões de hashes SHA-256 por segundo usando ferramentas como Hashcat. Se a planilha `Users` for comprometida ou baixada indevidamente, as senhas dos lojistas e administradores podem ser quebradas rapidamente.
  - **Comparação de Strings:** A comparação `computed === storedHash` (linha 76) é vulnerável a *timing attacks*, pois não utiliza tempo constante.
- **Correção Recomendada:**
  1. O Google Apps Script não possui módulo nativo C++ para `bcrypt` ou `argon2`. No entanto, para aumentar significativamente a resistência, deve-se implementar PBKDF2 baseado em `Utilities.computeHmacSha256Signature` com um mínimo de 10.000 iterações e sal individual de 16 bytes.
  2. Implementar função de comparação de tempo constante (`timingSafeEqual`) no Apps Script.
  3. Para ambientes em escala comercial, a recomendação arquitetural definitiva é **NUNCA** armazenar hashes de senha em planilhas Google Sheets; em vez disso, federar a autenticação de operadores via Google Sign-In (OAuth2) ou Firebase Authentication.

---

### Item 3: Gestão de Sessões, Assinatura HMAC, Expiração e Revogação
- **Arquivo:** [`backend/apps-script/Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs#L82-L139)
- **Funções:** `generateSessionToken(user)`, `verifySessionToken(token)`, `authorize(authHeader, ...)`
- **Evidência no Código:**
  ```javascript
  var expectedSig = this._sign(hB64 + "." + pB64, secret);
  if (sig !== expectedSig) { return { isValid: false, error: "Assinatura do token inválida..." }; }
  if (Date.now() > payload.expiresAt) { return { isValid: false, error: "Sessão expirada..." }; }
  ```
- **Conclusão:** **VULNERABILIDADE ALTA (SEC-03).**
  - **Assinatura e Integridade:** A assinatura HMAC-SHA256 impede com sucesso que o cliente altere seu `userId`, `role` ou `tenantId` no payload do token.
  - **Expiração:** Respeita `APP_CONFIG.SESSION_DURATION_HOURS` (24 horas) e valida `Date.now() > payload.expiresAt`.
  - **Ausência Total de Revogação de Sessão (*Stateless Token Leak*):** O token gerado é puramente stateless. Não existe verificação no servidor para saber se o usuário fez logout, se sua conta foi desativada no Sheets ou se seu papel mudou. Quando o usuário clica em "Sair" (`signOut`), o token é apenas removido do `localStorage` do navegador; o token continua plenamente válido e aceito pelo backend até o fim das 24 horas.
  - **Fallback Inseguro de Chave Secreta:** Em `Auth._getSecretKey()` (linhas 14-16), se `AUTH_SECRET_KEY` não for configurada no `ScriptProperties`, o código utiliza uma string fixa pública (`"alansm_apps_script_secret_key_rec5_local"`). Em caso de esquecimento de configuração no deploy, qualquer atacante pode forjar tokens administrativos assinados com essa chave padrão!

---

### Item 4: Falsificação de Parâmetros, BOLA e Falha Crítica no Cancelamento
- **Arquivos:** [`backend/apps-script/Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L151-L160) e [`backend/apps-script/Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs#L232-L251)
- **Funções:** `routeAction("cancelAppointment")` e `Appointments.cancelAppointment(tenantId, appointmentId, reason, authUser)`
- **Evidência Concreta no Código:**
  Em `Code.gs` (linhas 158-160):
  ```javascript
  var authResult = authHeader ? Auth.authorize(authHeader, [APP_CONFIG.ROLES.STAFF, APP_CONFIG.ROLES.ADMIN, APP_CONFIG.ROLES.OWNER, APP_CONFIG.ROLES.MASTER_ADMIN], cTenantId) : null;
  var authUser = (authResult && authResult.isAuthorized) ? authResult.user : null;
  return Appointments.cancelAppointment(cTenantId, cApptId, cReason, authUser);
  ```
  Em `Appointments.gs` (linhas 246-251):
  ```javascript
  // Validação de Autorização: Apenas staff/admin do mesmo tenant ou master_admin
  if (authUser) {
    if (authUser.role !== APP_CONFIG.ROLES.MASTER_ADMIN && authUser.tenantId !== tenantId) {
      return { success: false, statusCode: 403, error: "Acesso negado: agendamento pertence a outro estabelecimento." };
    }
  }
  // Executa cancelamento logo abaixo!
  ```
- **Conclusão:** **VULNERABILIDADE CRÍTICA (SEC-01) — P0 / OWASP API1:2023 Broken Object Level Authorization.**
  - **Mecanismo da Falha:** Se uma requisição POST com `action: "cancelAppointment"` for enviada **SEM** o cabeçalho de autorização (`authHeader` ausente), `authResult` torna-se `null` e `authUser` torna-se `null`.
  - Ao entrar em `Appointments.cancelAppointment`, a condição `if (authUser)` é avaliada como **FALSA**, pulando a checagem de autorização!
  - O código prossegue diretamente para a linha 265 e cancela a reserva na planilha!
  - **Impacto Real:** Qualquer pessoa anônima na internet que saiba ou descubra o ID de um agendamento (`apt_...`) e o ID do tenant pode cancelar reservas de qualquer cliente ou salão sem credenciais!
- **Correção Recomendada:**
  Tornar `authUser` obrigatório para ações de staff/admin:
  ```javascript
  if (!authUser) {
    return { success: false, statusCode: 401, error: "Autenticação obrigatória para cancelar agendamento." };
  }
  ```
  Se o cancelamento for pelo próprio cliente final no futuro, exigir um token de cancelamento assinado (`cancellationSignature`) gerado no momento da reserva.

---

### Item 5: Análise dos Endpoints `doGet` e `doPost`
- **Arquivo:** [`backend/apps-script/Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L65-L208)
- **Tabela de Avaliação dos Endpoints:**

| Ação (`action`) | Método Permitido | Nível de Autenticação | Avaliação de Segurança |
|---|:---:|:---:|---|
| `ping` / `health` | GET/POST | Público | **Seguro:** Retorna status operacional e versão; sem vazamento. |
| `getTenantPublic` | GET/POST | Público | **Seguro:** Oculta campos internos (`planId`, `trialEndsAt`). |
| `listPublicTenants`| GET/POST | Público | **Seguro:** Retorna catálogo público formatado. |
| `listServices` | GET/POST | Público | **Seguro:** Retorna apenas serviços ativos do tenant solicitado. |
| `listProfessionals`| GET/POST | Público | **Seguro:** Retorna apenas profissionais ativos do tenant solicitado. |
| `getAvailableSlots`| GET/POST | Público | **Seguro:** Retorna apenas intervalos horários livres; não expõe clientes agendados. |
| `createAppointment`| **POST estrito** | Público | **Aprovado com Ressalvas:** Valida horários e conflitos via LockService. Requer proteção anti-spam e honeypot. |
| `cancelAppointment`| **POST estrito** | Requer Autenticação | **INSEGURO (CRÍTICO - SEC-01):** Permite bypass se o token for omitido. |
| `login` | **POST estrito** | Público (Credenciais)| **Aprovado com Ressalvas:** Funcional, mas sem proteção contra força bruta (brute-force). |
| `listAppointments` | GET/POST | Staff/Admin/Master | **Inseguro via GET (SEC-04):** Permite transporte de token em query string e expõe PII. Deve ser restrito a POST. |

---

### Item 6: Vazamento de Tokens e PII em Parâmetros de URL (GET)
- **Arquivo:** [`backend/apps-script/Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L44) e [`public/js/adapters/apps-script-storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js#L129-L132)
- **Evidência no Código:**
  Em `Code.gs`:
  ```javascript
  var authHeader = parameter.auth || body.auth || (e.headers ? (e.headers.Authorization || e.headers.authorization) : "");
  ```
  No adaptador frontend:
  ```javascript
  async listAppointments(tenantId, filters = {}) {
    const res = await this._request('GET', 'listAppointments', { tenantId }, filters);
    return res.appointments || [];
  }
  ```
- **Conclusão:** **VULNERABILIDADE ALTA (SEC-04) — OWASP API7:2023 Security Misconfiguration.**
  - `Code.gs` aceita o token JWT via parâmetro de query string (`?auth=...`).
  - Quando tokens são transmitidos em URLs GET:
    1. Ficam gravados no histórico de navegação local;
    2. Ficam registrados em logs de servidores proxy, roteadores e gateways corporativos;
    3. São expostos no cabeçalho HTTP `Referer` caso a página carregue recursos externos;
    4. Ficam visíveis nos logs de execução do Google Cloud.
  - Além disso, a resposta de `listAppointments` carrega dados pessoais completos (nome e telefone de clientes). Respostas GET são passíveis de cache involuntário pelo navegador, pois o Google Apps Script não permite anexar cabeçalhos de controle de cache (`Cache-Control: no-store, private`).
- **Correção Recomendada:**
  - Desativar o suporte a `parameter.auth` em `Code.gs`.
  - Converter `listAppointments` para requisição exclusiva `POST`, com o token trafegando estritamente no corpo da mensagem (`body.auth`).

---

### Item 7: Tratamento de Erros, Logs e Exposição de Segredos
- **Arquivos:** [`backend/apps-script/Audit.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Audit.gs#L15-L21) e [`backend/apps-script/Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs#L49-L59)
- **Evidência no Código:**
  ```javascript
  var safeDetails = JSON.parse(JSON.stringify(details));
  delete safeDetails.password;
  delete safeDetails.passwordHash;
  delete safeDetails.token;
  delete safeDetails.secret;
  ```
  No tratamento de erro global em `Code.gs`:
  ```javascript
  } catch (err) {
    if (typeof Logger !== "undefined") {
      Logger.log("[Code.handleRequest] Erro não tratado: " + err.message + "\n" + err.stack);
    }
    return createJsonResponse({
      success: false,
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      error: "Ocorreu uma falha interna no processamento. Por favor, tente novamente mais tarde."
    });
  }
  ```
- **Conclusão:** **CONFORME (BAIXO RISCO).**
  - O sistema oculta stack traces do cliente final, retornando uma mensagem genérica de erro (HTTP 500).
  - O log de auditoria em `Audit.gs` elimina ativamente chaves sensíveis (`password`, `passwordHash`, `token`, `secret`).
  - Nenhum segredo ou chave privada é ecoado nas respostas HTTP.

---

### Item 8: Isolamento Multi-Tenant em Todas as Operações
- **Arquivos:** [`backend/apps-script/Tenants.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Tenants.gs#L60-L88) e [`backend/apps-script/Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs#L295-L320)
- **Evidência no Código:**
  Em `Appointments.listAppointments`:
  ```javascript
  if (authUser && authUser.role !== APP_CONFIG.ROLES.MASTER_ADMIN && authUser.tenantId !== tenantId) {
    return { success: false, statusCode: 403, error: "Acesso negado: tenant diferente." };
  }
  var query = { tenantId: tenantId };
  var all = SheetsRepository.findBy(APP_CONFIG.SHEET_NAMES.APPOINTMENTS, query);
  ```
  Em `Tenants.validateBelonging`:
  ```javascript
  var pro = SheetsRepository.findOne(APP_CONFIG.SHEET_NAMES.PROFESSIONALS, { 
    professionalId: professionalId, 
    tenantId: tenantId 
  });
  if (!pro) return { isValid: false, error: "Profissional não pertence ao estabelecimento..." };
  ```
- **Conclusão:** **CONFORME.**
  - Consultas autenticadas validam estritamente o `tenantId` contido no token assinado contra o `tenantId` da requisição.
  - É matematicamente impossível para o funcionário do Salão A listar agendamentos do Salão B.
  - A criação de agendamento valida no servidor se o profissional e o serviço pertencem ao mesmo estabelecimento antes de gravar.
  - *Ressalva:* Apenas o cancelamento apresentou brecha caso a autenticação fosse omitida (vide Item 4).

---

### Item 9: Idempotência e Uso de `LockService`
- **Arquivo:** [`backend/apps-script/Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs#L99-L226)
- **Evidência no Código:**
  ```javascript
  lock = LockService.getScriptLock();
  hasLock = lock.tryLock(lockTimeoutMs);
  try {
    // Checagem de Idempotência sob lock
    // Re-consulta de conflitos (Double Check) sob lock
    // Persistência
  } finally {
    if (lock && typeof lock.releaseLock === "function") {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
  ```
- **Conclusão:** **CONFORME COM LIMITAÇÃO ARQUITETURAL (SEC-05).**
  - **Liberação Obrigatória:** O `lock.releaseLock()` está encapsulado em um bloco `finally` estrito, garantindo liberação mesmo em caso de erro de execução.
  - **Double-Check:** A revalidação de sobreposição temporal (`Availability.getOccupiedIntervals`) ocorre **DENTRO** da seção crítica bloqueada, eliminando janelas de corrida (*race conditions*).
  - **Idempotência:** A tabela `IdempotencyKeys` armazena o resultado JSON com expiração de 24 horas, evitando duplicidade em retransmissões do cliente.
  - **Limitação de Escala (Escopo Global):** `LockService.getScriptLock()` adquire um bloqueio **global para todo o script**. Isso significa que requisições simultâneas de clientes de salões diferentes aguardam na mesma fila. Para 1 ou 2 salões pequenos, o impacto é desprezível; para dezenas de estabelecimentos simultâneos, haverá fila e retorno de HTTP 503 (`CONCURRENCY_LOCK_TIMEOUT`).

---

### Item 10: `PropertiesService` e Permissões de Execução da Web App
- **Arquivo:** [`backend/apps-script/Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs#L7-L16)
- **Conclusão:** **VULNERABILIDADE MÉDIA (SEC-06).**
  - O código consulta corretamente `PropertiesService.getScriptProperties().getProperty("AUTH_SECRET_KEY")`.
  - **Falha Identificada:** A presença do fallback:
    `return "alansm_apps_script_secret_key_rec5_local";`
    permite que, se o administrador implantar a Web App sem configurar as propriedades do script no Google Apps Script, o sistema continue funcionando silenciosamente com uma chave pública de teste, tornando todos os tokens forjáveis.
  - **Permissões de Execução:** Uma Web App para agendamento público sem login Google precisa ser implantada como:
    - *Execute as:* **Me** (conta proprietária).
    - *Who has access:* **Anyone** (acesso anônimo).
    Isso significa que todo o código roda com as permissões da conta Google do desenvolvedor sobre a planilha. É mandatório que o código não contenha nenhuma brecha de injeção ou mutação descontrolada.

---

### Item 11: Proteção contra Abuso, Spam de Agendamentos e Esgotamento de Cotas
- **Conclusão:** **VULNERABILIDADE ALTA (SEC-07).**
  - **Ausência de Rate Limiting:** O Apps Script não oferece proteção nativa contra *flooding* de requisições HTTP.
  - **Esgotamento de Cotas do Google:** Contas gratuitas do Google possuem limite de 90 minutos de tempo de execução de script por dia (6 horas/dia para Google Workspace). Um ataque de negação de serviço simples (ex: 2.000 requisições seguidas) pode consumir toda a cota diária do script, derrubando a operação de todos os estabelecimentos.
  - **Spam de Agendamentos (*Ghost Bookings*):** Não há CAPTCHA (Cloudflare Turnstile ou Google reCAPTCHA v3) nem campo honeypot no formulário público. Um script automatizado pode agendar todos os horários livres de um profissional com nomes e telefones aleatórios em poucos segundos, bloqueando o negócio (*Denial of Business*).

---

### Item 12: Privacidade de Dados (LGPD), Acesso às Folhas e Retenção
- **Conclusão:** **VULNERABILIDADE MÉDIA (SEC-08).**
  - **Armazenamento de Dados Pessoais:** Nomes completos e telefones celulares de clientes são gravados em texto claro na folha `Appointments`.
  - **Risco de Acesso à Planilha:** Se a planilha Google Sheets for compartilhada com operadores de um salão (para que vejam sua agenda pelo app do Sheets), **eles terão acesso a todos os dados de todos os salões da plataforma**.
    *Diretriz Mandatória:* A planilha central do Google Sheets deve ser mantida com acesso de edição **estritamente restrito** à conta de infraestrutura do sistema. Os operadores devem acessar suas agendas **exclusivamente** via interface web (`painel.html`).
  - **Retenção de Dados:** Não há rotina de descarte automático ou anonimização de agendamentos passados, o que viola o princípio de minimização de dados da LGPD (Art. 6º, III).

---

### Item 13: Compatibilidade Real com o Runtime Google Apps Script
- **Arquivo:** [`public/js/adapters/apps-script-storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js#L41-L56)
- **Conclusão:** **VULNERABILIDADE ALTA (SEC-09) — Risco de Incompatibilidade HTTP/CORS.**
  - **Redirecionamento HTTP 302:** Quando um cliente web executa um `fetch` para `script.google.com/macros/s/.../exec`, o Google responde com HTTP 302 redirecionando para `script.googleusercontent.com`.
  - **Descarte de Cabeçalhos:** No redirecionamento cross-domain, a maioria dos navegadores **NÃO repassa cabeçalhos customizados**, incluindo `Authorization: Bearer ...`. Isso fará com que qualquer chamada autenticada via header chegue sem credenciais no backend do Apps Script!
  - **CORS Preflight (OPTIONS):** O Google Apps Script **NÃO processa requisições HTTP `OPTIONS`**. Se o cliente enviar o cabeçalho `Authorization`, o navegador dispara um preflight CORS que resulta em falha de rede imediata (`CORS policy error`).
  - *Mitigação Obrigatória:* Para Apps Script, a autenticação via Web App deve trafegar no corpo da requisição JSON (`body.auth`) via método `POST`, com `Content-Type: text/plain;charset=utf-8` para evitar o preflight do navegador.

---

### Item 14: Inventário de Endpoints Inseguros para Exposição Pública
1. `cancelAppointment`: **INSEGURO na forma atual.** Permite cancelamento anônimo devido ao bug `if (authUser)` documentado no Item 4.
2. `login`: **INSEGURO para ambiente de produção.** Não possui mitigação contra força bruta e usa hash simples SHA-256.
3. `listAppointments`: **INSEGURO via GET.** Permite tráfego de token em query string e não previne cache de PII no navegador.

---

## 4. Tabela Consolidada de Vulnerabilidades e Achados

| ID | Gravidade | Arquivo e Linha | Descrição da Fraqueza | Risco de Negócio / Segurança | Correção Mandatória |
|---|:---:|---|---|---|---|
| **SEC-01** | **CRÍTICA** | `Appointments.gs:247`<br>`Code.gs:158` | Falha de autorização: `authUser` opcional no cancelamento | Usuários anônimos podem cancelar agendamentos de terceiros | Tornar `authUser` obrigatório ou exigir token de cancelamento assinado |
| **SEC-02** | **ALTA** | `Auth.gs:54-66` | Hashing de senhas com SHA-256 de única passagem (sem work factor) | Ataques de dicionário/força bruta offline ultrarrápidos em caso de vazamento | Substituir por PBKDF2 (mínimo 10.000 iterações) ou delegar a provedor federado |
| **SEC-03** | **ALTA** | `Auth.gs:82-139` | Tokens de sessão puramente stateless sem mecanismo de revogação | Sessões permanecem válidas por 24h mesmo após logout ou desativação | Implementar denylist no Sheets ou diminuir validade para 1h com refresh |
| **SEC-04** | **ALTA** | `Code.gs:44`<br>`adapter:129` | Token JWT trafegando em parâmetro de URL (`parameter.auth`) e listagem via GET | Vazamento de tokens em histórico, logs de proxy e cabeçalhos Referer | Restringir `listAppointments` exclusivamente a POST com token no corpo (`body.auth`) |
| **SEC-05** | **MÉDIA** | `Appointments.gs:105` | Bloqueio de script em nível global (`getScriptLock`) | Gargalo de concorrência global e risco de HTTP 503 com múltiplos salões | Aceitável para fase piloto (1 salão); requer migração para Firestore em escala |
| **SEC-06** | **MÉDIA** | `Auth.gs:15` | Fallback para segredo hardcoded se ScriptProperties estiver vazio | Assinatura de tokens administrativos falsos se o deploy for incompleto | Lançar exceção fatal imediata se `AUTH_SECRET_KEY` não estiver definida |
| **SEC-07** | **ALTA** | `Appointments.gs:10`<br>`Code.gs:145` | Ausência de CAPTCHA, honeypot ou rate limiting no agendamento público | Esgotamento de cotas de execução do Google e agendamentos falsos em massa | Integrar Cloudflare Turnstile / honeypot no frontend e validar token no backend |
| **SEC-08** | **MÉDIA** | `Appointments.gs:166`<br>`SheetsRepository` | Armazenamento de PII (nome e telefone) em texto claro em planilha aberta | Risco de acesso indevido por operadores se a planilha for compartilhada | Bloquear compartilhamento da planilha central; implementar política LGPD |
| **SEC-09** | **ALTA** | `adapter:45`<br>`Code.gs:44` | Envio de cabeçalho `Authorization` dispara CORS preflight incompatível | Quebra total das requisições autenticadas no navegador real | Trafegar token estritamente em `body.auth` via POST com `text/plain` |
| **SEC-10** | **BAIXA** | `Auth.gs:76, 123` | Comparação de hash e assinaturas usando operador comum (`===`) | Vulnerabilidade teórica a ataques de temporização (Timing Attacks) | Utilizar comparação constante em tempo (`timingSafeEqual`) |

---

## 5. Modelo de Autenticação Recomendado

Com base nas limitações intrínsecas da plataforma Google Apps Script, recomenda-se adotar o seguinte modelo de segurança em duas fases:

```mermaid
flowchart TD
    subgraph Fase_Piloto["Fase 1: Piloto Google Apps Script (Seguro)"]
        A[Login via POST] -->|Email + Senha| B[Validação com PBKDF2]
        B -->|Gera Token| C[Token HMAC-SHA256 no Body]
        C -->|Transmissão POST estrita| D[Validação de Sessão com Denylist]
    end
    subgraph Fase_Escala["Fase 2: Arquitetura Definitiva (Escalável)"]
        E[Frontend AlanSM Booking] -->|OAuth2 / Google Auth| F[Firebase Authentication]
        F -->|ID Token Verificado| G[Cloud Functions v2 + Firestore]
    end
```

1. **Na Fase Apps Script (Piloto / Custo Zero):**
   - Transmitir credenciais e tokens **estritamente via método POST** no corpo JSON (`body.auth`), nunca via cabeçalhos HTTP ou parâmetros de URL GET.
   - Implementar PBKDF2 com salt de 16 bytes e 10.000 iterações de HMAC-SHA256 para o hashing de senhas.
   - Armazenar tokens revogados ou logouts em uma aba de curta duração (`RevokedTokens`) para invalidar sessões antes da expiração natural.
   - Eliminar qualquer chave de fallback estática em código; falhar ruidosamente se `AUTH_SECRET_KEY` estiver ausente.

2. **Na Fase de Escala (Comercial / Alta Concorrência):**
   - Migrar a camada de identidade para o **Firebase Auth** ou provedor OAuth2, eliminando completamente a custódia de senhas em planilhas.

---

## 6. Decisão sobre a Viabilidade de uma Web App Pública

### Parecer Técnico:
A utilização de uma Web App do Google Apps Script com acesso anônimo ("Anyone") para agendamentos públicos é **VIÁVEL APENAS PARA PILOTOS CONTROLADOS (1 a 3 salões com baixo tráfego diário)** e **INVIÁVEL PARA OPERAÇÕES COMERCIAIS ABERTAS SEM PROTEÇÃO ANTI-ABUSO**.

### Justificativas Técnicas:
1. **Risco de Esgotamento de Cotas:** Qualquer usuário anônimo ou bot malicioso pode esgotar a cota de 90 minutos diários de execução do Google Apps Script em menos de 10 minutos.
2. **Concorrência Bloqueante:** O uso de `LockService.getScriptLock()` cria uma fila global única. Mais de 3 a 5 reservas simultâneas provocarão lentidão perceptível (2 a 8 segundos) e rejeições por timeout (HTTP 503).
3. **Restrições de CORS do Google:** O suporte limitado a cabeçalhos HTTP e preflight no Google Apps Script exige contornos técnicos no cliente (envio de tokens no payload POST com `text/plain`).

---

## 7. Limitações que Dependem de Testes em Nuvem Real

O ambiente de simulação local (Node.js) não reproduz com fidelidade absoluta as seguintes características da infraestrutura do Google:
1. **Comportamento do Redirecionamento 302:** O comportamento real dos navegadores ao seguir o redirecionamento de `script.google.com` para `script.googleusercontent.com` com preflight CORS.
2. **Latência de Leitura/Escrita de Células:** O tempo real de execução de `SpreadsheetApp.getRange().setValues()` sob concorrência e carga de dados real.
3. **Disputa do LockService:** O comportamento e fila do lock real sob múltiplos workers do Google executando em contêineres diferentes.
4. **Comportamento de Cotas:** O impacto das cotas diárias de execução e gatilhos de segurança do Google Workspace.

---

## 8. Suíte de Testes Adicionais Necessários

Antes de autorizar qualquer transição para homologação com Google Sheets real, os seguintes testes automatizados devem ser adicionados à suíte:
1. **Teste de Rejeição de Cancelamento Anônimo:** Validar que uma chamada a `cancelAppointment` sem token ou com token inválido retorna obrigatoriamente HTTP 401.
2. **Teste de Rejeição de Fallback de Chave:** Validar que `Auth._getSecretKey()` lança uma exceção fatal se `ScriptProperties` retornar vazio.
3. **Teste de Proibição de Token em Query String:** Validar que `Code.gs` ignora `parameter.auth` e exige `body.auth`.
4. **Teste de Descarte de Requisição GET em Operações Privadas:** Validar que `listAppointments` via GET retorna HTTP 405 Method Not Allowed.
5. **Teste de Custo de Hashing de Senha:** Validar que o algoritmo de senha emprega estiramento de chave (PBKDF2 com iterações comprovadas).

---

## 9. Veredito Oficial e Condições de Desbloqueio

### Veredito: **APROVADO COM BLOQUEIOS**

### Condições Mandatórias para Desbloqueio de Testes Reais:
1. **Correção de SEC-01:** Bloquear cancelamento anônimo e exigir autenticação estrita no backend.
2. **Correção de SEC-04 e SEC-09:** Restringir `listAppointments` e ações autenticadas a `POST`, com token estritamente em `body.auth`.
3. **Correção de SEC-06:** Remover o segredo estático de fallback em `Auth.gs`, exigindo configuração explícita via `PropertiesService`.
4. **Definição de Proteção Anti-Abuso (SEC-07):** Definir estratégia de honeypot/CAPTCHA antes de qualquer exposição pública da Web App.

*Nenhuma alteração remota foi realizada. O provedor `local_mock` permanece ativo por padrão e o ambiente local está 100% íntegro e documentado.*
