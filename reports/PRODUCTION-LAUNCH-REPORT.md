# ALANSM BOOKING — RELATÓRIO OFICIAL DE LANÇAMENTO EM PRODUÇÃO

**Data de Conclusão:** 30 de Novembro de 2026  
**Status Geral:** 🟢 **PUBLICADO COM SUCESSO EM PRODUÇÃO (100% OPERACIONAL)**  
**Auditoria de Testes Reais em Produção:** 31/31 Aprovados (100%)  

---

## 1. Resumo Executivo e URLs Oficiais

O lançamento em produção do **AlanSM Booking** foi concluído com sucesso e disponibilidade imediata. O sistema está em operação no endereço oficial solicitado pelo cliente, sem quebrar, sobrescrever ou alterar a raiz do site institucional.

| Componente | Ambiente | URL Oficial | Status |
| :--- | :--- | :--- | :--- |
| **Site Institucional** | Produção | `https://alansmsolutions.com/` | 🟢 Intacto & Operacional (HTTP 200) |
| **AlanSM Booking (Frontend)** | Produção | `https://alansmsolutions.com/bookei/` | 🟢 Ativo & Operacional (HTTP 200) |
| **Worker Backend API** | Produção | `https://alansm-booking-api-production.alanpkmorais.workers.dev` | 🟢 Ativo (HTTP 200, credentialsConfigured: true) |
| **Worker Backend API** | Preview | `https://alansm-booking-api-preview.alanpkmorais.workers.dev` | 🟢 Ativo & Isolado |
| **Frontend Preview** | Preview | `https://preview.alansm-booking-preview.pages.dev` | 🟢 Ativo & Isolado |

---

## 2. Rastreabilidade Git e Commits Integrados

### Repositório Principal (`alansmorais/alansm-booking`)
- **Branch:** `main` (sincronizada com `origin/main` e `preview`)
- **Commit HEAD:** `92b5538`
- **Mensagem:** `feat(prod,worker): add production worker configuration, dynamic worker routing, and enable CI on main`
- **Integridade:** 0 segredos rastreados no git, 100% de conformidade nos testes locais (`npm run preview:check`, 95/95 aprovados).

### Repositório do Site Institucional (`alansmorais/alans.morais` / `alansmsolutions`)
- **Branch:** `main` (sincronizada com `origin/main`)
- **Commit HEAD:** `c890d6a`
- **Mensagem:** `feat(bookei): add AlanSM Booking production frontend under /bookei and route fallback`
- **Workflow de Deploy:** GitHub Actions run `46384919871` — Jobs `build` e `deploy` concluídos com sucesso.

---

## 3. Arquitetura de Roteamento e Isolamento

1. **Subdiretório `/bookei/` sem Alteração de DNS:**
   - O site institucional continuou hospedado no GitHub Pages com DNS Anycast gerenciado na OVH, sem qualquer risco de sobreposição da raiz.
   - Os ficheiros estáticos do AlanSM Booking foram integrados em `public/bookei/`. No build do Vite, foram compilados e servidos nativamente em `https://alansmsolutions.com/bookei/`.
   - Adicionada regra em `public/404.html` para redirecionamento transparente de acessos sem barra final (`/bookei` $\rightarrow$ `/bookei/`).
2. **Conexão Dinâmica do Worker (`worker-config.js`):**
   - Em tempo de execução, o script verifica o hostname:
     - Se `preview` $\rightarrow$ Conecta ao Worker `alansm-booking-api-preview`;
     - Se `alansmsolutions.com` ou produção $\rightarrow$ Conecta ao Worker `alansm-booking-api-production`.
3. **Isolamento de CORS do Worker de Produção:**
   - Origens autorizadas estritamente configuradas no `wrangler.toml`:
     `ALLOWED_ORIGINS = "https://alansmsolutions.com,https://www.alansmsolutions.com,https://alansm-booking.pages.dev"`
   - Requisições de origens não autorizadas recebem cabeçalho `access-control-allow-origin: null`.

---

## 4. Evidências dos Testes Reais Pós-Publicação (Playwright E2E)

A bateria autônoma de validação em produção executou 31 verificações de ponta a ponta contra a aplicação em produção real, cobrindo todo o ciclo de vida.

### Resultado Consolidado
- **Total de Testes:** 31
- **Aprovados:** 31 (100%)
- **Falhas:** 0
- **Dados Residuais:** 0 (100% higienizado)

### Detalhamento por Categoria

#### 1. Integridade do Site Institucional
- `[PASS]` Site institucional em `https://alansmsolutions.com/` permanece 100% operacional, retornando HTTP 200 com conteúdo institucional preservado.

#### 2. Carga e Assets do Frontend em Produção
- `[PASS]` `https://alansmsolutions.com/bookei/` carrega com HTTP 200 e título `"AlanSM Booking · Painel"`.
- `[PASS]` Redirecionamento 301 de `https://alansmsolutions.com/bookei` para `/bookei/` validado.
- `[PASS]` Todos os 16 scripts e folhas de estilo carregam com HTTP 200.
- `[PASS]` `worker-config.js` conecta dinamicamente ao Worker de produção.

#### 3. Worker de Produção (Health & CORS)
- `[PASS]` `/health` retorna `{"ok":true,"service":"alansm-booking-api","stage":"foundation","credentialsConfigured":true}`.
- `[PASS]` CORS autoriza `Origin: https://alansmsolutions.com`.
- `[PASS]` CORS bloqueia origens desconhecidas (`access-control-allow-origin: null`).

#### 4. Autenticação & Onboarding em Produção (Browser Real)
- `[PASS]` Criação de utilizador no Firebase Auth.
- `[PASS]` Bloqueio na UI para utilizador com e-mail não confirmado.
- `[PASS]` Confirmação programática de e-mail e login bem-sucedido.
- `[PASS]` Onboarding de nova empresa: formulário preenchido e empresa criada via Worker (`role: owner`).
- `[PASS]` Conexão instantânea com o dashboard administrativo.

#### 5. Gestão de Catálogo, Equipe e Horários
- `[PASS]` Criação de serviço: *Massagem Relaxante · 45 min · R$ 150,00*.
- `[PASS]` Criação de profissional: *Juliana Silva*.
- `[PASS]` Configuração de horário semanal: Seg–Sex 09:00–18:00 com intervalo 12:00–13:00.
- `[PASS]` Criação de feriado/exceção de fechamento: *2026-12-11*.
- `[PASS]` Criação de bloqueio de horário: *2026-12-10 14:00–15:00*.

#### 6. Agendamento Público em Tempo Real
- `[PASS]` Carregamento da página pública em `https://alansmsolutions.com/bookei/?s=e2e-prod-slug`.
- `[PASS]` Reflexão de catálogo e profissional no formulário público.
- `[PASS]` Aplicação do feriado: dia 11/12/2026 indisponível para agendamento.
- `[PASS]` Aplicação do bloqueio: horário 14:00 omitido da grade; horário 10:00 disponível.
- `[PASS]` Agendamento público realizado com sucesso por cliente externo (`status: confirmed`).

#### 7. Painel Administrativo & Cancelamento
- `[PASS]` Agendamento público refletido na visão de agendamentos do painel administrativo.
- `[PASS]` Cancelamento do agendamento executado pelo proprietário através do painel.
- `[PASS]` Status atualizado para `Cancelado` em tempo real.

#### 8. Concorrência, Idempotência & Rate Limiting
- `[PASS]` Replay idempotente de agendamento com chave repetida retorna o mesmo `appointmentId` (`replayed: true`).
- `[PASS]` Bloqueio de double-booking concorrente retorna HTTP 409 Conflict.
- `[PASS]` Rate limiting por telefone/IP validado (máximo 5 agendamentos/dia).

#### 9. Responsividade Mobile
- `[PASS]` Testado em viewport mobile (390x844 — iPhone).
- `[PASS]` Zero overflow horizontal (`scrollWidth === clientWidth`).
- `[PASS]` Menu hambúrguer funcional e navegação adaptada.

#### 10. Higienização de Dados em Produção
- `[PASS]` Exclusão de documento do slug (`tenantSlugs/...`).
- `[PASS]` Exclusão de tenant e todas as subcoleções (serviços, profissionais, agendamentos, bloqueios, auditoria).
- `[PASS]` Exclusão da conta de utilizador de teste no Firebase Auth.
- `[PASS]` Zero impacto ou poluição de dados residuais no ambiente produtivo.

---

## 5. Capturas de Tela Comprobatórias

As capturas de tela foram geradas e persistidas no diretório `reports/screenshots/`:

1. **Dashboard Desktop do Administrador em Produção:**  
   [prod-dashboard-desktop.png](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/screenshots/prod-dashboard-desktop.png)
2. **Confirmação de Agendamento Público em Produção:**  
   [prod-public-booking-confirmed.png](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/screenshots/prod-public-booking-confirmed.png)
3. **Agendamento Cancelado no Painel Administrativo:**  
   [prod-agenda-cancelled.png](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/screenshots/prod-agenda-cancelled.png)
4. **Dashboard Responsivo Mobile (390x844):**  
   [prod-dashboard-mobile.png](file:///c:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/screenshots/prod-dashboard-mobile.png)

---

## 6. Procedimento de Rollback

Caso seja necessário reverter a disponibilização da aplicação:

### Rollback do Frontend (`/bookei/`)
1. No repositório `alansmorais/alans.morais` (`C:\Users\alanp\alansmsolutions`):
   ```bash
   git revert c890d6a -m 1
   git push origin main
   ```
   *Efeito:* O GitHub Actions removerá o diretório `dist/bookei/` do deploy em ~60 segundos. O site institucional na raiz `/` continuará intacto.

### Rollback do Worker de Produção
1. Para desativar temporariamente o tráfego do Worker:
   ```bash
   npx wrangler rollback --env production
   ```
   Ou, se necessário desligar o Worker de produção:
   ```bash
   npx wrangler delete alansm-booking-api-production
   ```
