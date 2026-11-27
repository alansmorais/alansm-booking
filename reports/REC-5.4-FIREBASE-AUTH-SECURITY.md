# AlanSM Booking — Relatório REC-5.4: Auditoria Final de Segurança Firebase Auth + Google Apps Script

**Data da Auditoria:** 23 de Outubro de 2026  
**Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Escopo:** Auditoria de segurança independente e endurecimento local da federação Firebase Authentication + Google Apps Script (Opção A) e Google Sheets como camada de dados.  
**Veredito Oficial:** **APROVADO COM BLOQUEIOS**  
*(Código local 100% auditado, fail-closed, resistente a adulterações e com 237/237 asserções aprovadas; bloqueado para produção até criação da planilha e publicação do Web App pelo usuário).*

---

## 1. Sumário Executivo e Restrições de Segurança

A presente auditoria conclui o ciclo preparatório **REC-5.4**, validando todas as salvaguardas criptográficas, o isolamento multi-tenant e os mecanismos anti-abuso da federação entre **Firebase Authentication** e o backend **Google Apps Script** antes da criação de qualquer planilha ou ativação remota de Web App no Google Drive.

### Conformidade com as Restrições Obrigatórias:
1. **Ambiente Estritamente Local:** Zero chamadas a serviços remotos em produção, zero implantações remotas (`firebase deploy` ou publicação de Web App não executados).
2. **Preservação do Frontend:** As 4 páginas HTML públicas (`public/index.html`, `public/agendar.html`, `public/painel.html`, `public/admin.html`) foram mantidas **100% intactas**, com hashes SHA-256 idênticos ao backup pré-auditoria (`backups/pre_rec5_4/`).
3. **Provedor Padrão Isolado:** `activeStorageProvider: 'local_mock'` mantido ativo em `public/js/config.js`, garantindo que a aplicação local opere sem requisições de rede.
4. **Sem Credenciais Reais:** Nenhum token de usuário real, segredo de produção ou chave privada foi incluído nos testes ou arquivos do repositório.
5. **Fail-Closed em Autenticação:** A validação criptográfica de tokens foi configurada para falhar fechada: requisições com tokens adulterados, claims divergentes ou indisponibilidade de validação são rejeitadas imediatamente (HTTP 401).

---

## 2. Auditoria Criptográfica dos Firebase ID Tokens (`Auth.verifyFirebaseIdToken`)

### 2.1. Realidade Técnica do Google Apps Script
No runtime V8 do Google Apps Script, o serviço embutido `Utilities` disponibiliza métodos para gerar assinaturas RSA com chaves privadas (`Utilities.computeRsaSha256Signature`), mas **não dispõe de método nativo para validar assinaturas com chaves públicas RSA (`Utilities.verifyRsaSha256Signature` não existe)**. A inclusão de bibliotecas puras em JavaScript (como `jsrsasign`) implicaria em mais de 400 KB de código e overhead severo de tempo de execução (JNI/CPU) no Apps Script.

Conforme a documentação oficial do Google Identity para ambientes serverless restritos, a validação criptográfica de tokens RS256 no Apps Script deve ser efetuada via consulta autenticada ao endpoint oficial:
`https://oauth2.googleapis.com/tokeninfo?id_token=<token>`

### 2.2. Remediação da Vulnerabilidade de Fail-Open (SEC-10)
Na auditoria inicial do REC-5.3, identificou-se que caso `UrlFetchApp` lançasse exceção ou estivesse indisponível, o código realizava a decodificação do payload sem validar a assinatura criptográfica, incorrendo em comportamento inseguro (*fail-open*).

**Correção Implementada e Verificada:**
- A validação remota de assinatura foi tornada **mandatória e estritamente Fail-Closed**:
  ```javascript
  // Se após todas as tentativas a assinatura não foi verificada: FALHA FECHADA
  if (!isSignatureVerified) {
    return {
      isValid: false,
      error: "Validação criptográfica do token Firebase indisponível ou reprovada (fail-closed)."
    };
  }
  ```
- Caso o endpoint Google retorne HTTP diferente de 200, ocorra timeout ou falha de resolução DNS, o token é categoricamente rejeitado.

### 2.3. Validação Rigorosa de Claims (RFC 7519 e Google Identity)
O método `Auth.verifyFirebaseIdToken` realiza verificação formal de todos os claims obrigatórios antes e durante a validação da assinatura:

| Claim | Regra de Verificação | Ação em Caso de Divergência |
|---|---|---|
| `header.alg` | Deve ser estritamente `"RS256"`. | Rejeição imediata (mitiga bypass de chave simétrica HS256 e `alg: none`). |
| `header.kid` | Deve ser string não vazia correspondente à chave pública Google. | Rejeição com erro de formato de chave pública. |
| `payload.iss` | Deve ser exatamente `"https://securetoken.google.com/" + expectedProjectId`. | Rejeição por emissor divergente. |
| `payload.aud` | Deve corresponder exatamente ao `FIREBASE_PROJECT_ID` configurado (`gen-lang-client-0623364466`). | Rejeição por audiência / projeto divergente. |
| `payload.sub` | Deve ser string não vazia com comprimento $\le 128$ caracteres (UID do Firebase). | Rejeição por subject malformado ou ausente. |
| `payload.exp` | Timestamp numérico em segundos; deve ser estritamente superior ao horário atual (`nowSeconds < exp`). | Rejeição por sessão expirada (HTTP 401). |
| `payload.iat` | Timestamp numérico em segundos; deve estar no passado ou até 300s no futuro (tolerância de clock skew). | Rejeição por emissão no futuro (HTTP 401). |
| `auth_time` | Se presente, deve estar no passado com tolerância de até 300s. | Rejeição por timestamp inválido. |

### 2.4. Otimização de Cotas com `CacheService`
Para evitar que cada requisição autenticada consuma a cota diária de chamadas `UrlFetchApp` do Google Apps Script (20.000 requisições/dia nas contas padrão), implementou-se cache seguro via `CacheService.getScriptCache()`:
- O token validado criptograficamente tem seu hash SHA-256 indexado no cache sob a chave `fb_tok_<tokenHash>`.
- O tempo de vida (TTL) do cache é limitado dinamicamente ao tempo restante do token ou a no máximo 600 segundos (10 minutos).
- A cada requisição subsequente com o mesmo token, o cache é consultado; se válido e não expirado, dispensa nova chamada de rede.
- Os testes automatizados (Teste 1.9) comprovaram que a segunda requisição utiliza o cache em memória sem incrementar o contador de requisições de rede.

---

## 3. Revogação de Sessão no Servidor (`RevokedTokens`)

Embora os Firebase ID Tokens sejam stateless no padrão JWT (com validade de 1 hora gerenciada pelo SDK cliente), o AlanSM Booking impõe uma camada adicional de revogação no servidor:
1. **Logout Ativo:** Ao acionar `Auth.revokeToken(token)` (ou no endpoint `doPost` com `action: logout`), o hash SHA-256 do token é inserido na folha `RevokedTokens`.
2. **Invalidação Imediata:** O middleware `Auth.verifySessionToken` e `Auth.isTokenRevoked` consulta a folha `RevokedTokens` antes de autorizar qualquer operação. Se o hash constar na lista, a requisição é rejeitada com HTTP 401 ("Sessão revogada no servidor. Faça login novamente.").
3. **Resiliência a Formatos:** A verificação trata tokens com ou sem o prefixo `Bearer ` e não gera falsos negativos.

---

## 4. Autorização Multi-Tenant e Estado Real de Contas em Tempo Real

No módulo `Auth.authorize`, nenhuma confiança é depositada exclusivamente nos dados codificados no token. O sistema consulta a folha `Users` do Google Sheets em tempo real:

1. **Conta Inativa ou Revogada:** Se o token do Firebase pertencer a um usuário cuja linha correspondente na folha `Users` possua `status !== 'active'`, a autorização é negada imediatamente com HTTP 401 ("Conta de usuário inativa, revogada ou inexistente no estabelecimento.").
2. **Isolamento de Estabelecimento (Cross-Tenant Guard):** Se um operador autenticado do *Tenant Alpha* tentar visualizar agendamentos ou cancelar itens pertencentes ao *Tenant Beta*, a requisição é bloqueada com HTTP 403 ("Acesso negado: o token pertence a outro estabelecimento.").
3. **Validação de Role (RBAC):** Os privilégios de acesso aos endpoints administrativos (`listAppointments`, `cancelAppointment`) exigem papéis compatíveis (`owner`, `admin`, `staff` ou `master_admin`), impedindo que clientes públicos acessem listas de agendamentos.
4. **Status de Assinatura do Estabelecimento:** Caso o salão esteja com status suspenso ou seu período de testes tenha expirado (`Tenants.isSubscriptionValid(tenant) === false`), os operadores são bloqueados no painel com HTTP 403 ("Acesso bloqueado: a assinatura ou período de testes do estabelecimento está suspenso ou vencido.").

---

## 5. Integridade do Agendamento Público e Anti-Tampering

O fluxo de agendamento público em `Appointments.createAppointment` foi auditado contra ataques de adulteração e abusos de concorrência:

1. **Prevenção de Adulteração de Preço e Duração:** O cliente não pode estipular preço, duração ou horário de término (`endAtUtc`). O servidor consulta a folha `Services` e calcula deterministicamente `endAtUtc = startAtUtc + durationMinutes * 60000`. O campo `price` fornecido pelo cliente é sumariamente ignorado.
2. **Controle de Concorrência com `LockService`:** O agendamento é serializado via `LockService.getScriptLock()` com timeout de 10 segundos e liberação garantida em bloco `finally`. Dois pedidos simultâneos para o mesmo horário exato resultam na rejeição do segundo com HTTP 409 (`SLOT_ALREADY_BOOKED`).
3. **Sanitização Contra Formula Injection:** Todos os campos de texto inseridos na planilha (`customerName`, `notes`, `customerContact`) passam por `Validation.sanitizeForSheet()`, prefixando apóstrofo (`'`) caso comecem com `=`, `+`, `-`, `@`, tabulações ou quebras de linha.
4. **Proteção Anti-Bot:** Campos invisíveis (`hp_website`, `website_url`) funcionam como honeypot. Se preenchidos, a requisição é rejeitada com HTTP 400 (`BOT_DETECTED`).
5. **Rate-Limiting por Contato:** Cada número de telefone é limitado a no máximo 5 agendamentos futuros pendentes ou confirmados (`MAX_ACTIVE_BOOKINGS_PER_CONTACT`), prevenindo exaustão de agenda por scripts automatizados.
6. **Idempotência Transacional:** Replays da mesma requisição com a mesma chave idempotente sob lock retornam o resultado em cache sem duplicar linhas no Google Sheets.

---

## 6. Comunicação Frontend/Backend (`AppsScriptStorageAdapter`)

O adaptador `public/js/adapters/apps-script-storage-adapter.js` foi inspecionado e auditado:

1. **Simple Request sem Preflight CORS:** As requisições `POST` utilizam `Content-Type: text/plain;charset=utf-8` e trafegam o token de autorização no corpo do payload JSON (`body.auth`). Isso evita disparar preflights `OPTIONS` (não suportados nativamente pelo Apps Script) e contorna o problema de descarte de headers em redirecionamentos HTTP 302.
2. **Proteção Contra Vazamento em URLs:** O token nunca é transmitido na query string da URL (`parameter.auth`). Ação `listAppointments` por `GET` é rejeitada com HTTP 405 pelo roteador.
3. **Tratamento Estruturado de Erros:** O adaptador extrai `statusCode` e `code` das respostas de erro do backend e anexa essas propriedades aos objetos `Error` no JavaScript, permitindo tratamento determinístico na UI.
4. **Ausência de Fallback Silencioso:** Se a comunicação com o Apps Script falhar, o sistema exibe mensagem explícita e jamais rebaixa silenciosamente para `local_mock`.

---

## 7. Matriz de Execução de Testes Automatizados (Consolidação de 13 Suítes)

Todas as 13 suítes de testes automatizados foram executadas no ambiente local e registraram **100% de aprovação (237 asserções aprovadas, 0 falhas)**:

| Suíte | Arquivo / Escopo | Comando de Execução | Código de Saída | Asserções | Status |
|:---:|---|---|:---:|:---:|:---:|
| **01** | Motor de Agendamento (Anti-Overbooking) | `node scratch/test_scheduler.js` | 0 | 13 | **PASS** |
| **02** | Isolamento Multi-Tenant e Negócios | `node scratch/test_isolation_and_business_rules.js` | 0 | 12 | **PASS** |
| **03** | Auditoria de Segurança Modular | `node scratch/test_security_audit.js` | 0 | 9 | **PASS** |
| **04** | Firebase Auth & Regras de Segurança | `node scratch/test_firebase_auth.js` | 0 | 22 | **PASS** |
| **05** | Execução de Scripts Inline dos HTMLs | `node scratch/test_html_inline_scripts.js` | 0 | 4 | **PASS** |
| **06** | Fluxo de Seleção e Slots em `agendar.html` | `node scratch/test_agendar_flow.js` | 0 | 3 | **PASS** |
| **07** | Integração e Segurança Firebase | `node scratch/test_firebase_integration.js` | 0 | 8 | **PASS** |
| **08** | Regressão REC-4 (Correções Locais e Webhook) | `node scratch/test_rec4_fixes.js` | 0 | 44 | **PASS** |
| **09** | Testes Locais do Webhook Asaas | `node scratch/test_asaas_webhook_local.js` | 0 | 16 | **PASS** |
| **10** | Isolamento Seguro do Firebase Hosting | `node scratch/test_rec4_6_hosting_isolation.js` | 0 | 32 | **PASS** |
| **11** | Backend Apps Script & Remediações REC-5.2 | `node scratch/test_rec5_apps_script.js` | 0 | 26 | **PASS** |
| **12** | Compatibilidade de Runtime GAS V8 (REC-5.3) | `node scratch/test_rec5_3_runtime_compatibility.js` | 0 | 21 | **PASS** |
| **13** | **Auditoria Final de Segurança (REC-5.4)** | `node scratch/test_rec5_4_security_audit.js` | 0 | 27 | **PASS** |
| **TOTAL** | **Consolidação Global de Asserções** | — | — | **237** | **100% PASS** |

### Testes de Fumaça no Google Chrome Headless (CDP via Servidor HTTP Local):
- Servidor local executado em `http://127.0.0.1:4567` servindo o diretório `public/`.
- `public/index.html`: 24 recursos carregados (HTTP 200), **0 exceções JS**, **0 erros de console**.
- `public/agendar.html`: 28 recursos carregados (HTTP 200), **0 exceções JS**, **0 erros de console**. Demonstração carregada com sucesso.
- `public/painel.html`: 29 recursos carregados (HTTP 200), **0 exceções JS**, **0 erros de console**.
- `public/admin.html`: 25 recursos carregados (HTTP 200), **0 exceções JS**, **0 erros de console**. Aviso de modo de demonstração exibido.

---

## 8. Verificação de Integridade dos Arquivos Públicos

Os hashes SHA-256 das 4 páginas HTML públicas foram comparados contra o backup pré-auditoria (`backups/pre_rec5_4/`):

| Arquivo | Hash SHA-256 Atual | Hash SHA-256 Backup | Integridade |
|---|---|---|:---:|
| `public/index.html` | `22c1a1c5be126660051d629436d58172afd59658cb5bea2d746e9485b4576165` | `22c1a1c5be126660051d629436d58172afd59658cb5bea2d746e9485b4576165` | **100% IDÊNTICO** |
| `public/agendar.html` | `48e4132285802e14e559aa71c8721fa173b215e7c8624b39c565c536ee392fad` | `48e4132285802e14e559aa71c8721fa173b215e7c8624b39c565c536ee392fad` | **100% IDÊNTICO** |
| `public/painel.html` | `a480d4cc03f420d2c83713c84d05720a6b4d3c7ca2393985b408864cbeede748` | `a480d4cc03f420d2c83713c84d05720a6b4d3c7ca2393985b408864cbeede748` | **100% IDÊNTICO** |
| `public/admin.html` | `7fb7745d34fc8fb8d37ef2c4877d47c92e4bd7019628efd6bc94200afd5e976e` | `7fb7745d34fc8fb8d37ef2c4877d47c92e4bd7019628efd6bc94200afd5e976e` | **100% IDÊNTICO** |

---

## 9. Bloqueios Identificados para Implantação Externa

| Bloqueio | Descrição Técnica | Ação Necessária |
|:---:|---|---|
| **GAS-01** | Planilha Google Sheets ainda não criada no Google Drive do usuário. | Criar a planilha com as 8 abas canônicas utilizando a estrutura de `Config.gs`. |
| **GAS-02** | Web App do Google Apps Script ainda não publicado no Google Drive. | Criar o projeto Apps Script, colar os 9 arquivos `.gs` de `backend/apps-script/` e implantar como Web App com acesso "Qualquer pessoa". |
| **GAS-03** | Configuração `appsScript.webAppUrl` intencionalmente vazia em `public/js/config.js`. | Atualizar `webAppUrl` somente após o usuário concluir a implantação no Apps Script. |
| **SEC-11** | Parâmetro `AUTH_SECRET_KEY` e `SPREADSHEET_ID` requerem configuração no Script Properties. | Adicionar chaves no Google Apps Script (`Configurações do Projeto -> Propriedades do Script`). |
| **P0-05** | Arquivo `.firebaserc` ausente na raiz do repositório (para trilha Firebase). | Criar `.firebaserc` referenciando `gen-lang-client-0623364466` se o usuário optar pela trilha Firebase. |

---

## 10. Conclusão e Veredito

O código do AlanSM Booking para a arquitetura de **Backend Google Apps Script + Google Sheets com Federação Firebase Auth (Opção A)** está **tecnicamente e criptograficamente aprovado**. A segurança da federação de identidade opera em regime **Fail-Closed**, o isolamento multi-tenant está garantido na camada de persistência e no middleware de autorização, e os agendamentos contam com controle de concorrência, idempotência e mitigação de bots e formula injection.

**Veredito:** **APROVADO COM BLOQUEIOS**  
O projeto está pronto para a etapa de criação da planilha e configuração guiada no Google Drive quando o usuário assim desejar.
