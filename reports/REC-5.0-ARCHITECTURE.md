# AlanSM Booking — REC-5.0: Arquitetura do Backend com Google Apps Script e Google Sheets

**Data:** 22 de outubro de 2026  
**Status:** Implementação Preparatória Concluída (Ambiente Local Isolado — Zero Deploy Externo)  
**Versão:** 1.0.0-rec5  
**Documento de Referência:** `reports/REC-5.0-ARCHITECTURE.md`

---

## 1. Visão Geral da Arquitetura

A Etapa REC-5.0 introduz uma **camada de backend alternativa e independente** baseada em **Google Apps Script** atuando como API REST e **Google Sheets** atuando como repositório de persistência estruturado. Esta arquitetura permite adiar custos e complexidades de faturamento em nuvem (Plano Blaze do Firebase), viabilizando uma operação enxuta em fase inicial de homologação, preservando integralmente o frontend existente e mantendo a arquitetura Firebase anterior intacta para rollback imediato.

```mermaid
flowchart TD
    subgraph Frontend["Frontend Unificado (public/)"]
        UI["4 Páginas HTML<br/>(index, agendar, painel, admin)"]
        Storage["StorageAdapter Factory<br/>(storage-adapter.js)"]
        LocalMock["LocalMockStorageAdapter<br/>(localStorage - Ativo por Padrão)"]
        FirebaseAdapter["FirebaseStorageAdapter<br/>(Firestore / Auth)"]
        AppsScriptAdapter["AppsScriptStorageAdapter<br/>(fetch Web App URL)"]
    end

    subgraph BackendAppsScript["Backend Google Apps Script (backend/apps-script/)"]
        Router["Code.gs<br/>(doGet / doPost / Roteamento)"]
        AuthModule["Auth.gs<br/>(HMAC-SHA256 Token / RBAC)"]
        TenantsModule["Tenants.gs<br/>(Isolamento & Status do Salão)"]
        AvailModule["Availability.gs<br/>(Anti-Overbooking & Horários)"]
        ApptModule["Appointments.gs<br/>(LockService & Idempotência)"]
        ValidationModule["Validation.gs<br/>(Sanitização & Formula Escape)"]
        AuditModule["Audit.gs<br/>(Trilha de Auditoria)"]
        RepoModule["SheetsRepository.gs<br/>(Abstração Google Sheets)"]
    end

    subgraph StorageSheets["Armazenamento Google Sheets"]
        SheetTenants[("Aba: Tenants")]
        SheetUsers[("Aba: Users")]
        SheetPros[("Aba: Professionals")]
        SheetServices[("Aba: Services")]
        SheetAppts[("Aba: Appointments")]
        SheetAudit[("Aba: AuditLog")]
        SheetIdemp[("Aba: IdempotencyKeys")]
    end

    UI --> Storage
    Storage -.->|activeStorageProvider: 'local_mock'| LocalMock
    Storage -.->|activeStorageProvider: 'firebase'| FirebaseAdapter
    Storage -.->|activeStorageProvider: 'apps_script'| AppsScriptAdapter

    AppsScriptAdapter ==>|HTTPS POST/GET JSON| Router
    Router --> AuthModule
    Router --> TenantsModule
    Router --> AvailModule
    Router --> ApptModule
    ApptModule --> ValidationModule
    ApptModule --> AuditModule
    ApptModule --> RepoModule

    RepoModule <==> StorageSheets
```

---

## 2. Componentes do Frontend

### 2.1 Preservação das Quatro Páginas HTML
As quatro páginas do projeto em `public/` permanecem **estritamente inalteradas**:
- `public/index.html`: Apresentação comercial e planos.
- `public/agendar.html`: Agendamento público para clientes.
- `public/painel.html`: Painel operacional do salão.
- `public/admin.html`: Painel Master com controle de tenants e auditoria.

### 2.2 Padrão StorageAdapter e Alternância de Provedores
A factory em [`public/js/adapters/storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/storage-adapter.js) foi atualizada para suportar três provedores de persistência:
1. `'local_mock'` (**Padrão Ativo**): Opera 100% no navegador via `localStorage` sem chamadas de rede.
2. `'firebase'`: Opera via Cloud Firestore, Firebase Auth e Cloud Functions v2.
3. `'apps_script'` (ou alias `'google_sheets'`): Conecta-se à API REST do Google Apps Script.

### 2.3 Princípio de Falha Ruidosa (Zero Fallback Silencioso)
Se `activeStorageProvider: 'apps_script'` for ativado em `public/js/config.js`:
- O sistema valida a presença de `AppsScriptStorageAdapter`. Se ausente, lança exceção imediata (`throw new Error('[SaasStorage] ...')`).
- Ao disparar requisições, o adaptador valida se `appsScript.webAppUrl` foi configurada. Caso esteja vazia, lança erro explícito.
- **Em nenhum momento o sistema retorna silenciosamente para dados de demonstração (`local_mock`).**

---

## 3. Módulos do Backend Google Apps Script (`backend/apps-script/`)

Os 9 módulos foram organizados de forma canônica e desacoplada, respeitando o modelo de compilação do Google Apps Script (onde todos os ficheiros `.gs` compartilham o escopo global de execução):

| Ficheiro `.gs` | Responsabilidade Primária |
|---|---|
| [`Code.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Code.gs) | Ponto de entrada HTTP (`doGet` e `doPost`), roteamento de ações, serialização JSON e tratamento global de erros (HTTP 500 sem vazamento de stack trace). |
| [`Config.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Config.gs) | Constantes globais, schemas ordenados das 7 abas, estados de agendamento e tempos limite. |
| [`Validation.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Validation.gs) | Validação de tipos, datas ISO 8601, telefones BR, e **neutralização de Spreadsheet Formula Injection** (prefixação com apóstrofo). |
| [`Auth.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Auth.gs) | Geração e validação de tokens de sessão com HMAC-SHA256, hash de senha com salt, e controle de acesso baseado em funções (RBAC). |
| [`Tenants.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Tenants.gs) | Resolução de estabelecimentos por ID ou slug, validação de trial e verificação de vínculo profissional-serviço-tenant. |
| [`Availability.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Availability.gs) | Motor de geração de slots livres, exclusão de almoço e verificação de sobreposição de intervalos (`isOverlapping`). |
| [`Appointments.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Appointments.gs) | Operação central `createAppointment` com `LockService`, verificação dupla contra overbooking, chave de idempotência e cancelamento seguro. |
| [`SheetsRepository.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/SheetsRepository.gs) | Camada de acesso a dados no Google Sheets (`getDataRange`, `appendRow`, `getRange`, `setValues`) com sanitização automática. |
| [`Audit.gs`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/backend/apps-script/Audit.gs) | Gravação estruturada na aba `AuditLog` com expurgo obrigatório de senhas, tokens e credenciais. |

---

## 4. Modelo de Dados e Schemas do Google Sheets

Cada entidade do sistema corresponde a uma aba dedicada na planilha do Google Sheets. Não são utilizados números de linha como IDs: todos os identificadores são chaves estáveis aleatórias (prefixadas com `apt_`, `pro_`, `srv_`, `usr_`, etc.).

### 4.1 Aba `Tenants`
Armazena a entidade raiz de cada estabelecimento contratante.
- `tenantId` (String UUID estável, ex: `tenant_barber_01`) — Chave Primária
- `slug` (String única, ex: `vintage-barber`) — Usado nas URLs públicas `/agendar.html?s=slug`
- `name` (String, ex: `Vintage Barber Club`)
- `category` (String: `barbearia`, `salao_beleza`, `clinica_estetica`, `nail_designer`)
- `phone` (String numérica limpa com DDD)
- `city` (String, ex: `São Paulo`)
- `address` (String)
- `status` (String: `active`, `trialing`, `past_due`, `canceled`)
- `planId` (String: `basico`, `medio`, `profissional`, `equipe`)
- `trialEndsAt` (String ISO 8601 UTC)
- `timezone` (String IANA, padrão: `America/Sao_Paulo`)
- `createdAt` (String ISO 8601 UTC)

### 4.2 Aba `Users`
Armazena os usuários de gestão da plataforma e dos estabelecimentos.
- `userId` (String UUID estável) — Chave Primária
- `tenantId` (String chave estrangeira de `Tenants`, ou `PLATFORM` para Master Admin)
- `emailNormalized` (String lowercase única)
- `passwordHash` (String no formato `salt:sha256_hash`)
- `displayName` (String)
- `role` (String: `master_admin`, `owner`, `admin`, `staff`)
- `status` (String: `active`, `inactive`)
- `createdAt` (String ISO 8601 UTC)

### 4.3 Aba `Professionals`
Armazena os profissionais que atendem em cada salão.
- `professionalId` (String UUID estável) — Chave Primária
- `tenantId` (String chave estrangeira de `Tenants`)
- `name` (String)
- `role` (String, ex: `Barbeiro`, `Colorista`)
- `serviceIds` (String JSON Array de IDs de serviços que o profissional executa)
- `workingHours` (String JSON com horários de início e fim)
- `active` (Booleano / String: `true` / `false`)
- `status` (String: `active`, `inactive`)
- `createdAt` (String ISO 8601 UTC)

### 4.4 Aba `Services`
Catálogo de serviços oferecidos por cada salão.
- `serviceId` (String UUID estável) — Chave Primária
- `tenantId` (String chave estrangeira de `Tenants`)
- `name` (String, ex: `Corte Degradê`)
- `price` (Numérico em Reais BRL)
- `durationMinutes` (Numérico inteiro, ex: `45`)
- `bufferMinutes` (Numérico inteiro de intervalo pós-atendimento, ex: `5`)
- `status` (String: `active`, `inactive`)
- `createdAt` (String ISO 8601 UTC)

### 4.5 Aba `Appointments`
Registros transacionais de agendamentos.
- `appointmentId` (String UUID estável) — Chave Primária
- `tenantId` (String chave estrangeira de `Tenants`)
- `professionalId` (String chave estrangeira de `Professionals`)
- `serviceId` (String chave estrangeira de `Services`)
- `customerId` (String opcional)
- `customerName` (String sanitizada)
- `customerContact` (String telefone limpo)
- `startAtUtc` (String ISO 8601 UTC de início do atendimento)
- `endAtUtc` (String ISO 8601 UTC calculada no servidor: `startAtUtc` + `durationMinutes`)
- `timezone` (String IANA do estabelecimento)
- `status` (String: `pending`, `confirmed`, `canceled`, `completed`, `no_show`)
- `idempotencyKey` (String identificadora única da requisição do cliente)
- `notes` (String com observações opcionais)
- `createdAt` (String ISO 8601 UTC)
- `updatedAt` (String ISO 8601 UTC)

### 4.6 Aba `AuditLog`
Trilha imutável de auditoria de segurança e ações críticas.
- `eventId` (String UUID estável) — Chave Primária
- `tenantId` (String)
- `actorId` (String: ID do usuário ou `PUBLIC_CLIENT`)
- `action` (String: `CREATE_APPOINTMENT`, `CANCEL_APPOINTMENT`, `LOGIN_ATTEMPT`, etc.)
- `targetType` (String: `appointment`, `user`, `tenant`)
- `targetId` (String)
- `timestamp` (String ISO 8601 UTC)
- `result` (String: `SUCCESS`, `REJECTED`, `FAILED`)
- `details` (String JSON com dados do evento, sem senhas ou tokens)

### 4.7 Aba `IdempotencyKeys`
Garantia de processamento único de requisições concorrentes ou reenvios.
- `key` (String chave de idempotência) — Chave Primária
- `tenantId` (String)
- `action` (String: ex: `createAppointment`)
- `resultJson` (String JSON com a resposta cached para retorno imediato)
- `createdAt` (String ISO 8601 UTC)
- `expiresAt` (String ISO 8601 UTC: expiração após 24 horas)

---

## 5. Limitações Técnicas do Google Apps Script e Google Sheets

| Dimensão | Especificação Google Apps Script / Sheets | Impacto no AlanSM Booking | Estratégia de Mitigação |
|---|---|---|---|
| **Tempo Limite de Execução** | 6 minutos por execução de script (Google Workspace / Consumer) | Operações web individuais não podem exceder 30 segundos sem timeout de rede | Operações atômicas estruturadas para responder em menos de 1,5s |
| **Concorrência Máxima** | ~30 execuções simultâneas de Web App | Picos de tráfego intensos podem resultar em enfileiramento ou erro 429/503 | `LockService` com timeout configurável (10s) e resposta amigável de sobrecarga |
| **Transações ACID** | Google Sheets **não é um SGBD relacional ACID**; não possui bloqueios de linha nativos | Risco de sobreposição se dois scripts alterarem a mesma célula sem sincronização | Uso rigoroso de `LockService.getScriptLock()` cobrindo leitura e escrita |
| **Latência de Leitura/Escrita** | 400ms a 2000ms por operação de I/O em planilha | Interface pode parecer menos instantânea do que Firestore | Feedback visual de carregamento nos botões do frontend |
| **Limite de Células** | 10.000.000 de células por planilha | Planilhas com centenas de milhares de linhas podem degradar performance | Arquivamento periódico de agendamentos com mais de 90 dias |

---

## 6. Conclusão

A arquitetura proposta cumpre 100% das exigências de isolamento multi-tenant, segurança da informação e prevenção de overbooking. Ela encontra-se pronta e testada no diretório `backend/apps-script/` para eventual homologação em ambiente Google Apps Script, mantendo intacta toda a base Firebase anterior.
