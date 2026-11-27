# AlanSM Booking — REC-5.0: Relatório Consolidado de Resultados de Testes

**Data dos Testes:** 22 de outubro de 2026  
**Ambiente de Execução:** Local (Node.js v26.7.0, Google Chrome v155.0.8059.85 Headless via CDP, HTTP Server Local)  
**Documento Oficial:** `reports/REC-5.0-TEST-RESULTS.md`  
**Consolidação Geral:** **100% DE APROVAÇÃO (184 Asserções Aprovadas no Total — 0 Falhas)**

---

## 1. Suíte Independente REC-5.0: Backend Apps Script + Sheets

Comando Executado:
```powershell
node C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\test_rec5_apps_script.js
```
- **Total de Asserções REC-5.0:** 21 / 21 Aprovadas (100%)
- **Falhas:** 0

### 1.1 Grupo 1: Testes Funcionais de Agendamento (6 Asserções)
| # | Teste / Cenário | Resultado | Evidência Técnica |
|:---:|---|:---:|---|
| **1.1** | Criar agendamento válido com todos os campos obrigatórios | **PASS** | Status HTTP 201 Created; ID `apt_...` gerado; status inicial `'confirmed'`. |
| **1.2** | Rejeitar agendamento com dados incompletos ou contato inválido | **PASS** | Status HTTP 400 Bad Request; código `INVALID_ARGUMENT`. |
| **1.3** | Rejeitar agendamento com profissional inexistente ou inativo | **PASS** | Status HTTP 400 Bad Request; código `INVALID_ASSOCIATION`. |
| **1.4** | Rejeitar agendamento fora do expediente de funcionamento (09:00–19:00) | **PASS** | Status HTTP 400 Bad Request; código `OUTSIDE_BUSINESS_HOURS`. |
| **1.5** | Rejeitar agendamento no intervalo de almoço (12:00 às 13:00) | **PASS** | Status HTTP 400 Bad Request; código `LUNCH_BREAK_CONFLICT`. |
| **1.6** | Cancelar agendamento existente e proibir transição após cancelamento | **PASS** | Primeiro cancelamento atualiza status para `'canceled'`; segundo cancelamento rejeitado com HTTP 409. |

### 1.2 Grupo 2: Concorrência, Idempotência e Anti-Overbooking (5 Asserções)
| # | Teste / Cenário | Resultado | Evidência Técnica |
|:---:|---|:---:|---|
| **2.1** | Bloquear concorrência direta no mesmo horário exato | **PASS** | Cliente A confirmado (201); Cliente B concorrente bloqueado com HTTP 409 `SLOT_ALREADY_BOOKED`. |
| **2.2** | Bloquear sobreposição parcial de intervalos de duração | **PASS** | Reserva de 45min às 14:00 bloqueia tentativa concorrente às 14:30 com HTTP 409 `SLOT_ALREADY_BOOKED`. |
| **2.3** | Idempotência: Mesma chave retorna resultado em cache | **PASS** | Segunda requisição com `idempotencyKey` idêntica retorna o agendamento original com `isIdempotentReplay: true` sem criar linha extra. |
| **2.4** | Cálculo de slots disponíveis omite horários ocupados | **PASS** | `Availability.getAvailableSlots` exclui automaticamente almoço (12:00) e horários reservados (14:00, 16:00). |
| **2.5** | Concorrência com LockService: Timeout no bloqueio | **PASS** | Simulação de lock indisponível retorna HTTP 503 `CONCURRENCY_LOCK_TIMEOUT`. |

### 1.3 Grupo 3: Segurança, Isolamento Multi-Tenant e Sanitização (7 Asserções)
| # | Teste / Cenário | Resultado | Evidência Técnica |
|:---:|---|:---:|---|
| **3.1** | Isolamento: Tenant 1 não pode usar profissional do Tenant 2 | **PASS** | Rejeitado com código `INVALID_ASSOCIATION`. |
| **3.2** | Isolamento: Tenant 2 não pode listar agendamentos do Tenant 1 | **PASS** | Rejeitado com HTTP 403 Forbidden. |
| **3.3** | Escalada de Privilégios: Staff não pode executar ação restrita | **PASS** | Usuário com role `staff` tentando acessar endpoints de admin é rejeitado com HTTP 403. |
| **3.4** | Sessão Expirada: Token com `expiresAt` no passado | **PASS** | Rejeitado com HTTP 401 Unauthorized (`Sessão expirada`). |
| **3.5** | Neutralização de Spreadsheet Formula Injection (CSV Injection) | **PASS** | Entradas iniciadas por `=`, `+`, `@` recebem prefixo de apóstrofo (`'`) na gravação e são desescapadas na leitura. |
| **3.6** | Adulteração de token HMAC é detectada e rejeitada | **PASS** | Token com assinatura forjada é rejeitado na validação criptográfica. |
| **3.7** | Redação de credenciais e segredos no log de auditoria | **PASS** | Chaves sensíveis (`password`, `token`, `secret`) são expurgadas antes de gravar em `AuditLog`. |

### 1.4 Grupo 4: Adaptador Frontend e Ausência de Fallback Silencioso (3 Asserções)
| # | Teste / Cenário | Resultado | Evidência Técnica |
|:---:|---|:---:|---|
| **4.1** | `AppsScriptStorageAdapter` lança erro se URL não configurada | **PASS** | `_checkConfigured()` lança `Error` explícito; proíbe falhas silenciosas. |
| **4.2** | `SaasStorage` instancia adaptador correto quando selecionado | **PASS** | `SaasStorage.getInstance()` retorna instância de `AppsScriptStorageAdapter` quando `provider: 'apps_script'`. |
| **4.3** | Roteador `Code.gs` responde corretamente ao health check | **PASS** | Ação `ping` / `health` retorna HTTP 200 com status `OPERATIONAL`. |

---

## 2. Testes de Regressão: 10 Suítes REC-4.7 Mantidas

Comando Executado:
```powershell
node C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\execute_10_suites_detailed.js
```

| Suíte | Arquivo | Asserções | Exit Code | Duração | Status |
|:---:|---|:---:|:---:|:---:|:---:|
| 01 | `test_scheduler.js` | 13 | 0 | 92ms | **PASS** |
| 02 | `test_isolation_and_business_rules.js` | 12 | 0 | 919ms | **PASS** |
| 03 | `test_security_audit.js` | 26 | 0 | 120ms | **PASS** |
| 04 | `test_firebase_auth.js` | 22 | 0 | 109ms | **PASS** |
| 05 | `test_html_inline_scripts.js` | 4 | 0 | 263ms | **PASS** |
| 06 | `test_agendar_flow.js` | 3 | 0 | 141ms | **PASS** |
| 07 | `test_firebase_integration.js` | 8 | 0 | 101ms | **PASS** |
| 08 | `test_rec4_fixes.js` | 26 | 0 | 126ms | **PASS** |
| 09 | `test_asaas_webhook_local.js` | 16 | 0 | 108ms | **PASS** |
| 10 | `test_rec4_6_hosting_isolation.js` | 33 | 0 | 102ms | **PASS** |
| **Total Regressão:** | | **163** | **0** | **~2,1s** | **100% PASS** |

---

## 3. Testes em Navegador Real (Google Chrome v155 Headless + CDP)

Comando Executado:
```powershell
node C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\test_browser_local_http.js
```

- **Servidor HTTP Local:** `http://127.0.0.1:4567` servindo `public/`.
- **Navegador Real:** Google Chrome Headless oficial (v155.0.8059.85).
- **Resultados de Carregamento:**
  - `index.html`: 24 recursos com HTTP 200, 0 exceções JS, 0 erros de console. (1 requisição automática de `/favicon.ico` retornou 404 por ausência de arquivo físico; harmless).
  - `agendar.html`: 28 recursos com HTTP 200, 0 erros 404, 0 exceções JS, 0 erros de console. Salão demo `"Vintage Barber Club"` carregado com sucesso.
  - `painel.html`: 29 recursos com HTTP 200, 0 erros 404, 0 exceções JS, 0 erros de console.
  - `admin.html`: 25 recursos com HTTP 200, 0 erros 404, 0 exceções JS, 0 erros de console. Banner de segurança verificado e presente.
- **Resultado:** **100% de integridade no frontend real.**

---

## 4. Transparência da Natureza dos Testes

Em conformidade estrita com as regras da auditoria:

1. **O que foi testado com rigor e provado localmente:**
   - Lógica do motor de agendamento e anti-overbooking.
   - Algoritmo de hash de senhas e assinatura HMAC de tokens.
   - Neutralização de injeção de fórmulas no repositório de planilhas.
   - Mecânica de lock concorrente e dupla verificação.
   - Chave de idempotência e cache de resposta.
   - Roteamento e tratamento de erros do Web App Apps Script.
   - Renderização no navegador Chrome das 4 páginas estáticas.
2. **O que permanece simulado:**
   - A concorrência em nuvem real com 30 instâncias simultâneas do Apps Script permanece simulada em memória através do mock de planilha e mutex de lock.
   - A latência de rede real entre o navegador do usuário e o endpoint `https://script.google.com/macros/s/.../exec` (~800ms) só poderá ser aferida quando o script for publicado numa fase futura autorizada.
