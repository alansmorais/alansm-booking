# AlanSM Booking — REC-5.0: Segurança, Isolamento Multi-Tenant e Prevenção de Conflitos

**Data:** 22 de outubro de 2026  
**Documento Oficial:** `reports/REC-5.0-SECURITY-AND-TENANT-ISOLATION.md`  
**Escopo:** Avaliação de Segurança, Autorização RBAC, Isolamento de Dados e Concorrência no Backend Google Apps Script + Google Sheets

---

## 1. Modelo de Identidade, Autenticação e Autorização

### 1.1 Princípio de Confiança Zero (Zero Trust Client Inputs)
O backend em Google Apps Script **não confia em nenhum parâmetro de identidade enviado pelo navegador**:
- O envio de `role`, `isAdmin: true` ou `userId` no payload JSON do cliente é sumariamente ignorado para fins autorizativos.
- Todas as operações restritas exigem um **Token de Sessão Assinado Criptograficamente (HMAC-SHA256)** gerado pelo servidor no momento do login.
- O token codifica `userId`, `tenantId`, `role` e `expiresAt`. A chave secreta (`AUTH_SECRET_KEY`) reside nas `ScriptProperties` do Google Apps Script e **nunca é exposta ao código frontend**.

### 1.2 Controle de Acesso Baseado em Funções (RBAC)
O módulo [`Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs) define uma matriz estrita de autorização:

| Papel (Role) | Escopo de Acesso | Ações Permitidas |
|---|---|---|
| `public` | Apenas o tenant requisitado | Consultar catálogo de serviços, equipe ativa, horários livres e criar agendamento próprio. |
| `staff` | Apenas o próprio tenant | Consultar agenda diária do salão, visualizar serviços e atualizar status de seus próprios atendimentos. |
| `admin` | Apenas o próprio tenant | Gerenciar equipe, catálogo de serviços, configurações do salão e cancelar agendamentos. |
| `owner` | Apenas o próprio tenant | Controle administrativo total do estabelecimento, dados de trial e faturamento. |
| `master_admin` | Global (Plataforma AlanSM) | Visualização de todos os tenants cadastrados, auditoria global e prorrogação de trials. |

### 1.3 Contexto de Execução do Apps Script Web App
No Google Apps Script, existem dois modos de execução:
1. **Execute as "User accessing the web app"**: Exige que todo usuário (inclusive clientes públicos) faça login com uma conta Google e possua permissão direta de edição na planilha do Google Sheets. **Inviável para SaaS**, pois exporia a planilha inteira aos usuários finais.
2. **Execute as "Me" (Proprietário do Script)**: A Web App executa sob a identidade de serviço do proprietário, mas aplica internamente o isolamento multi-tenant e o RBAC do código antes de acessar qualquer célula do Google Sheets. **Este é o único modelo seguro e viável para o AlanSM Booking**.

---

## 2. Isolamento Rigoroso Multi-Tenant

Todas as operações de consulta, criação, edição e exclusão aplicam filtros de isolamento server-side no módulo [`Tenants.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Tenants.gs) e [`SheetsRepository.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/SheetsRepository.gs):

### 2.1 Prevenção de Acesso Cruzado (Cross-Tenant Leakage)
- **Consulta de Agendamentos:** `listAppointments(tenantId, filters, authUser)` valida se `authUser.tenantId === tenantId`. Tentativas de um usuário do Tenant A consultar dados do Tenant B retornam imediatamente **HTTP 403 Forbidden**.
- **Validação de Vínculo de Recursos:** Ao criar uma reserva, `Tenants.validateBelonging(tenantId, professionalId, serviceId)` valida no Google Sheets se o profissional e o serviço pertencem estritamente ao mesmo `tenantId`. Tentativas de associar recursos de organizações distintas resultam em erro **INVALID_ASSOCIATION (HTTP 400)**.
- **Proteção de Dados Pessoais (PII):** A rota pública `getTenantPublic` expõe apenas nome comercial, slug, endereço, telefone de atendimento e categoria. Nenhuma informação sobre outros clientes, faturamento interno ou dados de equipe inativa é retornada.

---

## 3. Neutralização de Spreadsheet Formula Injection (CSV Injection)

### 3.1 Mecânica do Vetor de Ataque
No Google Sheets ou ao exportar dados para Microsoft Excel, se um cliente preencher o campo `customerName` com valores iniciados por `=`, `+`, `-`, `@`, `\t` ou `\r` (ex: `=cmd|'/c calc'!A0` ou `=IMPORTXML(...)`), o software pode interpretar o texto como uma fórmula executável, possibilitando exfiltração de dados ou execução remota no computador do administrador do salão.

### 3.2 Sanitização Aplicada no Módulo `Validation.gs`
No método `Validation.sanitizeForSheet(value)`:
```javascript
var formulaTriggers = ["=", "+", "-", "@", "\t", "\r"];
var firstChar = str.charAt(0);
if (formulaTriggers.indexOf(firstChar) !== -1) {
  return "'" + str; // Prefixa com apóstrofo
}
```
- O apóstrofo inicial instrui o Google Sheets a armazenar a célula como **texto puro**, desativando qualquer interpretação de fórmula.
- Ao ler os dados de volta para a aplicação web, o método `Validation.desanitizeFromSheet(value)` remove o apóstrofo de escape de forma transparente.

---

## 4. Prevenção de Overbooking e Idempotência com `LockService`

### 4.1 Limitação Fundamental do Google Sheets
O Google Sheets **não possui controle de concorrência ACID nativo** (não existem travas de linha transacionais `SELECT FOR UPDATE` ou índices com restrição `UNIQUE`).  
Para resolver essa limitação de forma robusta, o AlanSM Booking utiliza o **`LockService.getScriptLock()`** do Google Apps Script.

### 4.2 Protocolo de Bloqueio Concorrente em `Appointments.createAppointment`
```mermaid
sequenceDiagram
    autonumber
    actor Cliente as Cliente Web (agendar.html)
    participant Backend as Appointments.gs (Apps Script)
    participant Lock as LockService (ScriptLock)
    participant Repo as SheetsRepository.gs
    participant Sheets as Google Sheets (Appointments)

    Cliente->>Backend: createAppointment(dados, idempotencyKey)
    Backend->>Backend: Validações sintáticas, limites e tenant ativo
    Backend->>Lock: tryLock(10000ms)
    alt Timeout no Bloqueio
        Lock-->>Backend: false (Servidor Ocupado)
        Backend-->>Cliente: HTTP 503 CONCURRENCY_LOCK_TIMEOUT
    else Bloqueio Adquirido
        Lock-->>Backend: true (Trava Ativa)
        critical Região Crítica Protegida
            Backend->>Repo: Verifica se idempotencyKey já existe
            alt Replay Detectado
                Backend-->>Cliente: HTTP 200 (Retorna Agendamento em Cache)
            else Nova Requisição
                Backend->>Repo: Consulta agendamentos do profissional na data (Double-Check)
                Backend->>Backend: isOverlapping(slotStartM, slotEndM, occStartM, occEndM)
                alt Conflito de Horário Detectado
                    Backend-->>Cliente: HTTP 409 SLOT_ALREADY_BOOKED
                else Horário Totalmente Livre
                    Backend->>Sheets: appendRow(novoAgendamento)
                    Backend->>Sheets: appendRow(idempotencyKey)
                    Backend->>Sheets: appendRow(auditLog)
                    Backend-->>Cliente: HTTP 201 Agendamento Confirmado
                end
            end
        end
        Backend->>Lock: releaseLock() (Bloco finally obrigatório)
    end
```

### 4.3 Detalhes Cruciais de Segurança
1. **Verificação de Intervalos Completos:** A detecção de conflitos usa `isOverlapping = max(startA, startB) < min(endA, endB)`. Isso garante que sobreposições parciais (ex: um corte de 45min que começa 15min antes de outro agendamento) são bloqueadas, não apenas horários de início idênticos.
2. **Double-Check Obrigatório sob Lock:** Mesmo que o frontend tenha verificado slots livres minutos antes, a consulta definitiva é reexecutada **dentro do script lock** imediatamente antes do `appendRow()`.
3. **Idempotência Atômica:** Clientes que clicam duas vezes rapidamente no botão de confirmação enviam a mesma `idempotencyKey`. A segunda requisição aguarda o lock e recebe o resultado cacheado sem duplicar linhas.
4. **Liberação Segura no `finally`:** Em caso de exceção durante a gravação, o bloco `finally` garante que `lock.releaseLock()` seja executado, evitando travamento de requisições subsequentes.

---

## 5. Auditoria e Proteção de Dados (LGPD)

- **Trilha de Auditoria Imutável:** O módulo [`Audit.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Audit.gs) registra cada tentativa de login, agendamento e cancelamento.
- **Redação Automática de Segredos:** Qualquer payload registrado passa por filtro sanitizador que remove chaves como `password`, `passwordHash`, `token` e `secret`.
- **Retenção de Dados:** Recomendado arquivamento de registros da aba `Appointments` e `AuditLog` com mais de 90 dias em planilha separada para manter a planilha ativa abaixo de 100.000 células, preservando tempos de resposta abaixo de 1 segundo.
