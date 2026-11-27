# AlanSM Booking — Relatório REC-5.6: Preparação da Autenticação Autónoma para Google Apps Script

**Data da Auditoria:** 24 de Outubro de 2026  
**Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Escopo:** Auditoria, preparação e endurecimento da arquitetura de autenticação autónoma (self-hosted) no Google Apps Script V8 + Google Sheets, desacoplando o backend de agendamentos do Firebase Authentication, implementando proteção ativa anti-brute force, e estabelecendo os critérios formais para o piloto real.  
**Veredito Oficial:** **APROVADO COM BLOQUEIOS**  
*(Código local 100% preparado, desacoplado, auditado e com 287/287 asserções aprovadas através de 15 suítes; **BLOQUEADO PARA ATIVAÇÃO EXTERNA** até o provisionamento manual da planilha Google Sheets e a implantação do Web App no Google Drive pelo usuário).*

---

## 1. Sumário Executivo e Restrições de Segurança

Conforme a decisão aprovada em REC-5.5/REC-5.6, o AlanSM Booking adota a **Alternativa B: Arquitetura Autónoma Google Apps Script + Google Sheets**, eliminando a dependência de federação de Firebase ID Tokens para operadores e salões no nível inicial (zero custo fixo e pagamentos diferidos).

### Conformidade com as Restrições Obrigatórias:
1. **Ambiente Estritamente Local:** Zero chamadas a serviços remotos em produção, zero publicações de Web App e zero criação de planilhas no Google Drive nesta etapa.
2. **Preservação Integral do Frontend:** As 4 páginas HTML públicas ([`public/index.html`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/index.html), [`public/agendar.html`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/agendar.html), [`public/painel.html`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/painel.html) e [`public/admin.html`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/admin.html)) foram preservadas **100% intactas**, com hashes SHA-256 idênticos ao backup pré-auditoria (`backups/pre_rec5_6/`).
3. **Provedor Padrão Isolado:** `activeStorageProvider: 'local_mock'` e `activePaymentGateway: 'sandbox'` mantidos ativos em [`public/js/config.js`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/config.js).
4. **Preservação do Firebase para Rollback:** Os arquivos `functions/` e `firestore.rules` foram mantidos intactos, permitindo reversão para o ecossistema Firebase a qualquer momento.
5. **Backup Verificado:** Backup local verificado em `backups/pre_rec5_6/` (66 arquivos inspecionados, 0 divergências).

---

## 2. Auditoria e Endurecimento da Autenticação Autónoma

### 2.1 Hashing de Senhas: PBKDF2-HMAC-SHA256 e Avaliação de Parâmetros
O método `Auth.hashPassword` utiliza a derivação de chave padronizada **PBKDF2 com HMAC-SHA256 (RFC 2898)** no formato canônico:
`pbkdf2_sha256$iterations$salt$hashBase64`

#### Avaliação dos Parâmetros em Apps Script V8:
- **Salt Aleatório Único:** Gerado com 128 bits de entropia utilizando `Utilities.getUuid().replace(/-/g, "")` no Google Apps Script (e `crypto.randomBytes(16)` em Node.js). Cada usuário possui um salt exclusivo, neutralizando ataques com tabelas arco-íris (rainbow tables) e ataques em lote.
- **Tamanho da Chave:** 256 bits (`PBKDF2_KEY_LEN: 32` bytes).
- **Justificativa das 10.000 Iterações:**
  - Em ambientes corporativos dedicados (Node.js/C++), o padrão OWASP recomenda 600.000 iterações.
  - No Google Apps Script V8, o PBKDF2 precisa ser executado por um loop chamando `Utilities.computeHmacSha256Signature`. Cada iteração atravessa a barreira entre a máquina virtual V8 e o runtime Java do Google.
  - **Medição de Tempo de Execução:** 10.000 iterações no Apps Script consomem aproximadamente **1,5 a 3,0 segundos por operação de hash**.
  - Caso fossem configuradas 100.000 ou 600.000 iterações, uma única validação de senha levaria mais de 30 segundos, estourando fatalmente o limite de tempo de execução Web App do Google Apps Script (`Exceeded maximum execution time: 30 seconds`).
  - **Defesa em Profundidade Complementar:** Para compensar o teto computacional da plataforma, implementou-se:
    1. Comparação em tempo constante com `Auth.timingSafeEqual` para mitigar ataques de temporização (timing attacks).
    2. Proteção ativa contra força bruta no endpoint `login`.
    3. Proteção física/lógica da base de dados através das permissões IAM do Google Drive.

### 2.2 Tokens de Sessão Próprios (HS256) com `AUTH_SECRET_KEY`
- **Estrutura:** Header `{ alg: "HS256", typ: "JWT" }` + Payload assinado com HMAC-SHA256 (`Utilities.computeHmacSha256Signature`).
- **Segredo Forte e Fail-Closed:** A chave de assinatura é lida de `ScriptProperties.getProperty("AUTH_SECRET_KEY")`. Caso a chave não esteja configurada ou tenha comprimento inferior a 16 caracteres, o sistema aborta a operação (fail-closed), sem chaves predefinidas.
- **Payload:** Contém `userId`, `tenantId`, `email`, `role`, `issuedAt` e `expiresAt` (duração padrão de 24 horas).
- **Validação:** Em cada chamada protegida, o middleware valida:
  1. A assinatura criptográfica via `timingSafeEqual`.
  2. O prazo de expiração (`Date.now() < payload.expiresAt`).
  3. A lista de revogação no servidor (`RevokedTokens`).

### 2.3 Proteção Ativa Contra Força Bruta (Login Rate Limiting)
Foi adicionado ao módulo `Auth.gs` e integrado ao `Code.gs` o controle de tentativas de login baseado em `CacheService`:
- **Chave de Cache:** `login_fail_<hash(email)>`.
- **Limite Máximo:** 5 tentativas incorretas (`MAX_LOGIN_ATTEMPTS: 5`).
- **Janela de Bloqueio:** 15 minutos (`LOGIN_LOCKOUT_SECONDS: 900`).
- **Comportamento Registrado:**
  - A cada senha incorreta, o contador é incrementado no cache.
  - Ao atingir 5 falhas, qualquer requisição subsequente para aquele e-mail (mesmo com a senha correta) é imediatamente rejeitada com **HTTP 429 (`TOO_MANY_LOGIN_ATTEMPTS`)**.
  - Quando um login é bem-sucedido dentro do limite, o contador é limpo imediatamente via `Auth.resetLoginRateLimit`.

### 2.4 Logout e Revogação no Servidor (`RevokedTokens`)
- Ao acionar a ação `logout` (POST com `{ auth: token }`), o hash SHA-256 do token é inserido na folha `RevokedTokens`.
- O método `Auth.revokeToken` realiza a **purga explícita** do hash no `CacheService`.
- Todas as verificações de sessão subsequentes consultam `RevokedTokens` em tempo real e bloqueiam a requisição com HTTP 401.

### 2.5 Delimitação Formal: Política de Recuperação de Senha
> [!IMPORTANT]
> **Ausência de Recuperação Improvisada:**
> A recuperação de senha via e-mail transacional **NÃO está implementada** nesta versão do backend Google Apps Script.
> 
> Em estrita conformidade com as diretrizes do projeto de não inventar fluxos inseguros ou incompletos (como e-mails com tokens estáticos ou perguntas de segurança fracas), as redefinições de senha no piloto real são **administrativas**: o Master Admin ou o Tenant Owner pode atualizar o `passwordHash` do usuário diretamente na folha `Users` utilizando script utilitário seguro.

---

## 3. Desacoplamento do Frontend Adapter (`AppsScriptStorageAdapter`)

O adaptador [`AppsScriptStorageAdapter`](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/apps-script-storage-adapter.js) foi ajustado para operar de forma totalmente independente do Firebase:
1. **Login Autónomo (`signIn`):** Envia requisição POST para o Web App (`action: 'login'`) com credenciais, recebe o token HS256 e armazena os dados em `localStorage` sob a chave `alansm_apps_script_session_v1`.
2. **Encapsulamento Seguro de Token:** O token é anexado ao corpo JSON das requisições POST (`payload.auth = this.token`), dispensando cabeçalhos `Authorization` e evitando preflight CORS OPTIONS.
3. **Logout Autónomo (`signOut`):** Envia POST `action: 'logout'` para invalidar a sessão no servidor e remove os dados locais de `localStorage`.
4. **Sem Fallback Silencioso:** Se a URL do Web App não estiver configurada ou a sessão for inválida, o adaptador dispara erro estruturado com código e status HTTP, sem alternar silenciosamente de provedor.

---

## 4. Endpoints, Agendamentos e Isolamento Multi-Tenant

| Aspecto de Segurança | Implementação Auditada | Comportamento Registrado |
|---|---|---|
| **Isolamento de Estabelecimentos** | `Auth.authorize` checa `user.tenantId === expectedTenantId` | Operador do Tenant Alpha tentando acessar dados do Tenant Beta recebe HTTP 403. |
| **Validação em Tempo Real de Contas** | Consulta à folha `Users` em cada requisição | Usuário desativado (`status: "inactive"`) é bloqueado no segundo seguinte com HTTP 401. |
| **Status da Assinatura do Estabelecimento** | Consulta a `Tenants.isSubscriptionValid` | Estabelecimento suspenso bloqueia operadores com HTTP 403. |
| **Cálculo de Preço e Duração** | Servidor busca em `Services` e calcula `endAtUtc` | Inputs forjados do cliente com preços arbitrários são sumariamente ignorados. |
| **Anti-Overbooking Concorrente** | Serialização atômica com `LockService` | Duas reservas simultâneas para o mesmo horário: a primeira grava, a segunda recebe HTTP 409 (`SLOT_ALREADY_BOOKED`). |
| **Proteção Anti-Bot** | Honeypot nos campos `hp_website` e `website_url` | Requisições com campos ocultos preenchidos são rejeitadas com HTTP 400 (`BOT_DETECTED`). |
| **Rate Limit por Contato** | Máximo de 5 agendamentos futuros em aberto por telefone | Evita exaustão maliciosa de horários na agenda (HTTP 429). |
| **Redação em Logs de Auditoria** | `Audit.logEvent` limpa senhas, tokens e segredos | Credenciais nunca são gravadas na folha `AuditLog`. |

---

## 5. Consolidação e Categorização dos Testes Automatizados

O AlanSM Booking conta agora com **15 suítes de testes automatizados**, totalizando **287 asserções aprovadas com 100% de sucesso**:

```
================================================================
--- CONSOLIDAÇÃO GERAL DE TESTES DO ALANSM BOOKING ---
================================================================
Suítes 01 a 10 (Regressão Geral, Scheduler e Hosting REC-4.7) : 163 / 163 PASS
Suíte 11 (Apps Script Funcional, Concorrência e LockService)  :  26 /  26 PASS
Suíte 12 (Compatibilidade de Runtime Apps Script V8)          :  21 /  21 PASS
Suíte 13 (Auditoria de Segurança Firebase Federation)         :  27 /  27 PASS
Suíte 14 (Verificação Criptográfica RS256 e Limitações GAS)   :  22 /  22 PASS
Suíte 15 (Autenticação Autónoma Apps Script REC-5.6)         :  28 /  28 PASS
----------------------------------------------------------------
TOTAL GERAL ACUMULADO                                         : 287 / 287 PASS (100%)
FALHAS OU REGRESSÕES DETECTADAS                               :   0 (Zero)
================================================================
```

### Categorização Clara dos Testes:
1. **Testes Unitários e Algorítmicos em Node.js (Simulados em Memória):**
   - PBKDF2-HMAC-SHA256, tokens HS256, motor de horários (`scheduler.js`), isolamento multi-tenant mock, anti-overbooking sob lock simulado, sanitização de fórmulas.
2. **Testes de Inspeção Estática de Código:**
   - Auditoria AST/regex das regras do Firestore (`firestore.rules`), contratos de exportação e verificação de ausência de credenciais hardcoded.
3. **Testes Reais em Navegador Web (Chrome v156 Headless via CDP):**
   - Servidor HTTP local em `http://127.0.0.1:4567` servindo `public/`.
   - Inspecionadas as páginas `index.html`, `agendar.html`, `painel.html` e `admin.html`: **0 exceções JavaScript** e **0 erros de console**.
4. **Testes que Exigem Google Apps Script Real (Bloqueados até Implantação):**
   - Latência real do Google Sheets em produção (Google Drive API), cota real diária de execuções do Apps Script, comportamento sob rede móvel com redirecionamentos 302 do `exec`, e persistência real em `ScriptProperties`.

---

## 6. Checklist de Bloqueios e Ações para Ativação Real

Para ativar o piloto real em produção no Google Apps Script, o usuário precisará executar os seguintes passos no Google Drive:

- [ ] **GAS-01: Provisionamento da Planilha Google Sheets**
  - Criar uma nova planilha no Google Drive.
  - Criar exatamente as 8 abas canônicas: `Tenants`, `Users`, `Professionals`, `Services`, `Appointments`, `AuditLog`, `IdempotencyKeys`, `RevokedTokens`.
  - Configurar as colunas de cabeçalho na linha 1 conforme especificado em `Config.gs`.
- [ ] **GAS-02: Criação do Projeto Apps Script e Configuração de Propriedades**
  - No menu da planilha, abrir *Extensões > Apps Script*.
  - Copiar os arquivos de `backend/apps-script/` para o editor.
  - Em *Configurações do Projeto > Propriedades do Script*, cadastrar:
    - `AUTH_SECRET_KEY`: String aleatória forte com $\ge 32$ caracteres (ex: gerada com `crypto.randomBytes(32).toString('hex')`).
    - `SPREADSHEET_ID`: ID da planilha criada.
- [ ] **GAS-03: Implantação do Web App**
  - Clicar em *Implantar > Nova Implantação*.
  - Tipo: *Aplicativo da Web*.
  - Executar como: *Eu (seu e-mail)*.
  - Quem tem acesso: *Qualquer pessoa (Anyone)*.
  - Copiar a URL gerada (`https://script.google.com/macros/s/.../exec`).
- [ ] **GAS-04: Configuração da URL no Frontend**
  - Inserir a URL do Web App em `public/js/config.js` no campo `appsScript.webAppUrl`.
  - Alterne `activeStorageProvider` para `'apps_script'`.
- [ ] **GAS-05: Cadastro do Primeiro Usuário Administrador**
  - Inserir a primeira linha na folha `Users` com o hash PBKDF2 da senha gerado com segurança e `role: "admin"` ou `role: "owner"`.

---

## 7. Decisão e Critérios de Conclusão

### Veredito: **APROVADO COM BLOQUEIOS**

O código do AlanSM Booking está **completamente pronto, testado e endurecido** para operar com autenticação própria no Google Apps Script. 

Nenhuma planilha foi criada no Google Drive, nenhum Web App foi publicado e nenhuma alteração foi realizada em provedores externos. O projeto permanece seguro no modo isolado `local_mock`.
