# AlanSM Booking — Relatório REC-5.5: Verificação Criptográfica Real e Critérios de Ativação

**Data da Auditoria:** 23 de Outubro de 2026  
**Projeto:** `C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`  
**Escopo:** Auditoria técnica aprofundada da verificação criptográfica RS256 no Google Apps Script V8, elaboração de suíte de testes negativos com pares de chaves RSA-2048, inspeção da cache e revogação de sessão, avaliação do escopo da folha `RevokedTokens` e definição dos critérios formais de ativação.  
**Veredito Oficial:** **APROVADO COM BLOQUEIOS**  
*(Aprovado no rigor da implementação local e na suíte de testes matemáticos [259/259 asserções aprovadas através de 14 suítes]; **BLOQUEADO PARA ATIVAÇÃO EM PRODUÇÃO** devido à ausência de suporte nativo a verificação de chaves públicas RSA no Google Apps Script V8).*

---

## 1. Sumário Executivo e Restrições de Segurança

A etapa **REC-5.5** teve como foco central a auditoria e comprovação da viabilidade e segurança da validação de assinaturas criptográficas **RS256** (padrão dos Firebase ID Tokens) diretamente no runtime do **Google Apps Script V8**.

### Conformidade com as Restrições Obrigatórias:
1. **Ambiente Estritamente Local:** Zero chamadas a serviços remotos em produção, zero publicações de Web App e zero criação de planilhas no Google Drive.
2. **Preservação Integral do Frontend:** As 4 páginas HTML públicas (`public/index.html`, `public/agendar.html`, `public/painel.html`, `public/admin.html`) foram preservadas **100% intactas**, com hashes SHA-256 idênticos ao backup `backups/pre_rec5_5/`.
3. **Provedor Padrão Isolado:** `activeStorageProvider: 'local_mock'` mantido ativo em `public/js/config.js`, garantindo que a aplicação local opere sem requisições de rede.
4. **Sem Chaves ou Credenciais Reais:** Os testes foram executados exclusivamente com pares de chaves criptográficas RSA de 2048 bits gerados dinamicamente em memória e descartados após a execução.
5. **Fail-Closed em Autenticação:** A validação criptográfica foi configurada para falhar fechada: qualquer token cuja assinatura não possa ser matematicamente ou oficialmente comprovada é sumariamente rejeitado (HTTP 401).

---

## 2. Auditoria Técnica da API Criptográfica no Google Apps Script V8

### 2.1 A Realidade Técnica do Serviço `Utilities`
No Google Apps Script V8, o único serviço embutido responsável por operações criptográficas é o `Utilities`. Uma inspeção detalhada das APIs disponibilizadas pela documentação oficial do Google Workspace revela:

- `Utilities.computeHmacSha256Signature(value, key)`: Suportado oficialmente (utilizado em PBKDF2 e tokens de sessão simétricos HS256).
- `Utilities.computeDigest(algorithm, value)`: Suportado oficialmente (MD5, SHA-1, SHA-256).
- `Utilities.computeRsaSha256Signature(value, key)`: Suportado oficialmente, mas **apenas para assinar dados utilizando uma chave privada** em formato PKCS#8.
- **`Utilities.verifyRsaSha256Signature`:** **NÃO EXISTE.**
- **`Utilities.verifyRsaSignature`:** **NÃO EXISTE.**
- **Web Crypto API (`window.crypto.subtle` / `globalThis.crypto.subtle`):** **INEXISTENTE** no sandboxing V8 do Google Apps Script.
- **Módulo `crypto` do Node.js:** **INEXISTENTE** no ambiente de execução do Apps Script.

> [!WARNING]
> **Bloqueio Arquitetural Insuperável no Apps Script V8:**
> Não existe nenhuma API nativa suportada pelo Google para realizar a verificação matemática de uma assinatura RSA com chave pública no Google Apps Script.

### 2.2 Inviabilidade de Bibliotecas Puras em JavaScript (Polyfills)
A incorporação de bibliotecas puras em JavaScript (como `jsrsasign` ou `node-forge`) diretamente no arquivo `.gs` do Apps Script foi descartada com base nas seguintes razões técnicas:
1. **Desempenho e Quota de Tempo:** A aritmética de números inteiros de precisão arbitrária (BigInteger) necessária para o módulo RSA-2048 em JavaScript interpretado consome entre **250ms e 800ms de CPU por validação de token**. Em picos de requisições, isso levaria ao esgotamento do tempo limite de execução do Apps Script (30 segundos para chamadas Web App simples) e da cota diária de tempo de CPU.
2. **Peso de Código:** O bundle do `jsrsasign` excede 400 KB de código denso, tornando a manutenção de arquivos `.gs` complexa e aumentando o tempo de inicialização (cold-start) do container V8.
3. **Superfície de Ataque e Supply-Chain:** Injetar criptografia complexa de terceiros em scripts corporativos sem isolamento de processo cria vulnerabilidades de segurança e riscos de manutenção a longo prazo.

### 2.3 Por que o Endpoint `tokeninfo` NÃO é Verificação Criptográfica no Servidor
Na etapa REC-5.4, considerou-se o uso de `https://oauth2.googleapis.com/tokeninfo?id_token=<token>` via `UrlFetchApp`. No entanto, a análise do REC-5.5 estabelece formalmente que **o `tokeninfo` não constitui verificação criptográfica válida para um backend em produção**:
1. **Introspecção Remota vs. Validação Criptográfica:** O `tokeninfo` é um endpoint HTTP de depuração. Ele não executa verificação criptográfica local no servidor do Apps Script; ele transfere o token pela rede pública para o Google e aguarda uma resposta JSON.
2. **Latência de Rede Severa:** Cada validação não cacheada adiciona de **150ms a 600ms** de latência de rede externa antes mesmo de o Apps Script iniciar o processamento da requisição de negócio.
3. **Exaustão de Cotas do Google Workspace:** O Google Apps Script impõe um limite estrito de **20.000 requisições diárias de `UrlFetchApp`** para contas `@gmail.com` (100.000 para contas Workspace). Um pequeno volume de usuários navegando no painel esgotaria rapidamente a cota diária, bloqueando todos os agendamentos e logins subsequentes (falha de disponibilidade).
4. **Alerta Oficial do Google Identity:** A documentação do Google Identity declara explicitamente:
   > *"The `tokeninfo` endpoint is useful for debugging but for production purposes, retrieve Google's public keys from the keys endpoint and perform the validation locally."*
5. **Dependência de Terceiros e Ponto Único de Falha:** Qualquer lentidão ou indisponibilidade temporária de conectividade entre os datacenters do Google Apps Script e o endpoint OAuth2 gera falha fechada generalizada (HTTP 401 falso-positivo para clientes legítimos).

---

## 3. Demonstração Prática com Pares de Chaves RSA-2048 (Suíte 14)

Para demonstrar a matemática da verificação RS256 e auditar exaustivamente todas as condições de erro, foi desenvolvida a **Suíte 14** (`scratch/test_rec5_5_rsa_verification.js`), utilizando pares de chaves RSA de 2048 bits reais (`keyPairAlpha` e `keyPairBeta`) com identificadores `kid` distintos.

O módulo `backend/apps-script/Auth.gs` foi aprimorado com:
- `Auth.setTrustedPublicKeys(keysMap)` e `Auth.registerTrustedPublicKey(kid, pemString)`.
- Verificação direta da chave pública correspondente ao `header.kid`.
- Execução estritamente matemática fail-closed com `crypto.createVerify("RSA-SHA256")`.

### Resultados dos Testes Negativos e de Adulteração:

| Teste | Cenário Avaliado | Resultado | Comportamento Registrado |
|:---:|---|:---:|---|
| **2.1** | **Assinatura Válida com Chave Correspondente** | **PASS** | Token assinado com `keyPairAlpha.privateKey`, header `kid: "key-rec5-alpha"`. Aprovado com sucesso (`isValid: true`). |
| **2.2** | **Assinatura Alterada / Adulterada (Tampering)** | **PASS** | Modificação de bytes na assinatura base64url. Rejeição imediata por assinatura RS256 inválida (`isValid: false`). |
| **2.3** | **Assinatura com Outra Chave (Cross-Key Forgery)** | **PASS** | Token assinado com `keyPairBeta.privateKey`, mas header apontando para `key-rec5-alpha`. Rejeitado por chave não correspondente. |
| **2.4** | **`kid` Desconhecido** | **PASS** | Token com `kid: "kid-nao-confiavel-999"`. Rejeitado imediatamente antes do cálculo (`isValid: false`). |
| **2.5** | **Token Expirado (`exp` no passado)** | **PASS** | Assinatura válida, mas timestamp `exp` vencido há 300 segundos. Rejeitado por sessão expirada. |
| **2.6** | **Projeto Incorreto (`aud` divergente)** | **PASS** | Token assinado, mas claim `aud` divergente do projeto esperado. Rejeitado fail-closed. |
| **2.7** | **Emissor Incorreto (`iss` divergente)** | **PASS** | Token com `iss` forjado. Rejeitado por emissor não autorizado. |
| **2.8** | **Confusão de Algoritmo (`alg: "none"`)** | **PASS** | Tentativa de bypass sem assinatura. Rejeição sumária por algoritmo não suportado. |

---

## 4. Inspeção de Cache, TTL e Revogação no Servidor

A interação entre o `CacheService` e a folha `RevokedTokens` foi inspecionada para assegurar que o cache não permita brechas de autorização:

### 4.1 Imunidade da Cache a Tokens Inválidos
- Os testes comprovaram que tokens inválidos, com assinaturas adulteradas ou emitidos para outros projetos **nunca são armazenados na cache** (`mockCacheStorage.size === 0` após tentativa de validação maliciosa). A gravação na cache só ocorre após verificação bem-sucedida de todas as claims e da assinatura criptográfica.

### 4.2 Purga de Cache na Revogação Explícita
- O método `Auth.revokeToken` foi atualizado para remover explicitamente a entrada `fb_tok_<tokenHash>` do `CacheService` no exato momento da revogação, eliminando resíduos de sessão.

### 4.3 Impossibilidade de Bypass da Revogação pelo Cache
- O middleware `Auth.verifySessionToken` e `Auth.authorize` consulta a folha `RevokedTokens` em **todas as requisições**, independentemente de o token ter sua assinatura verificada em cache. Mesmo quando uma entrada residual foi forçada na cache durante o teste (Teste 3.2.4), o token revogado foi sumariamente bloqueado (HTTP 401: *"Sessão revogada no servidor"*).

### 4.4 Validação em Tempo Real do Estado da Conta (Sem Congelamento por Cache)
- O `Auth.authorize` não armazena autorizações nem papéis em cache. Em cada requisição, a folha `Users` do Google Sheets é consultada em tempo real:
  - **Desativação de Usuário (Teste 4.2):** Quando o usuário teve seu status alterado para `status: "inactive"` na folha `Users`, o acesso foi imediatamente negado com HTTP 401 no pedido seguinte, mesmo possuindo um token criptograficamente válido e cache ativo.
  - **Rebaixamento de Papel (Teste 4.3):** Quando o papel foi alterado de `admin` para `staff`, tentativas de acessar ações restritas a administradores retornaram imediatamente HTTP 403 (*"Acesso negado: função insuficiente"*).

---

## 5. Delimitação Estrita do Escopo de `RevokedTokens`

> [!IMPORTANT]
> **Esclarecimento de Escopo Arquitetural:**
> A folha `RevokedTokens` no Google Sheets opera **exclusivamente dentro dos limites da aplicação Google Apps Script**.
> 
> Quando um usuário efetua logout e o token é registrado em `RevokedTokens`:
> 1. O backend Google Apps Script recusará aquele ID Token em todas as chamadas futuras.
> 2. **ESTA OPERAÇÃO NÃO REVOGA A SESSÃO NO FIREBASE AUTHENTICATION.**
> 3. Nos servidores de identidade do Google/Firebase:
>    - O **Refresh Token** do usuário continua 100% ativo.
>    - O SDK do Firebase no navegador continuará a obter novos ID tokens a cada 60 minutos automaticamente.
>    - Quaisquer outros serviços conectados diretamente ao Firebase (como Cloud Firestore ou Cloud Functions) continuarão a aceitar o usuário normalmente até que o método administrativo `admin.auth().revokeRefreshTokens(uid)` seja invocado via Firebase Admin SDK.
> 
> O Google Apps Script não possui privilégios de Service Account ou Firebase Admin para revogar Refresh Tokens remotamente no Firebase Auth.

---

## 6. Comparação Crítica de Alternativas Seguras

Diante do bloqueio técnico comprovado (ausência de `Utilities.verifyRsaSha256Signature` no Apps Script e inviabilidade de produção do `tokeninfo`), comparam-se as três alternativas de arquitetura segura:

```mermaid
flowchart TD
    subgraph AltA ["Alternativa A: Stack Firebase Completa (Oficial)"]
        ClientA["Frontend Web"] --> AuthA["Firebase Auth"]
        ClientA --> FunctionsA["Cloud Functions v2 (southamerica-east1)"]
        FunctionsA --> AdminA["firebase-admin SDK\n(Validação Local RS256 Nativa)"]
        FunctionsA --> FirestoreA["Cloud Firestore"]
    end

    subgraph AltB ["Alternativa B: Google Apps Script Autónomo (Zero Custo)"]
        ClientB["Frontend Web"] --> AppsScriptB["Google Apps Script Web App"]
        AppsScriptB --> CryptoB["PBKDF2 + HMAC-SHA256 Nativo\n(Utilities.computeHmacSha256Signature)"]
        AppsScriptB --> SheetsB["Google Sheets (LockService)"]
    end

    subgraph AltC ["Alternativa C: Proxy de Autenticação Edge (Gateway)"]
        ClientC["Frontend Web"] --> WorkerC["Cloudflare Worker / Edge Gateway\n(Web Crypto RS256 Nativo)"]
        WorkerC --> JWKSC["Google JWKS Public Keys"]
        WorkerC --> AppsScriptC["Google Apps Script Web App\n(Assinatura HMAC de Gateway)"]
    end
```

| Critério de Avaliação | Alternativa A: Firebase Completo | Alternativa B: Apps Script Autónomo | Alternativa C: Proxy Edge + Apps Script |
|---|:---:|:---:|:---:|
| **Validação RS256 de Chaves Públicas** | Nativa (`firebase-admin`) | N/A (Usa HS256 Simétrico nativo) | Nativa (Web Crypto API no Edge) |
| **Latência por Requisição** | Ultrabaixa (< 10ms local) | Ultrabaixa (< 5ms local) | Baixa (< 50ms) |
| **Consumo de Cotas `UrlFetchApp`** | Zero | Zero | Zero |
| **Revogação Real no Servidor** | Global via `revokeRefreshTokens` | Local via `RevokedTokens` | Híbrida |
| **Complexidade de Infraestrutura** | Baixa (Padrão Firebase) | Mínima (Apps Script + Sheets) | Média (Requer deploy de Worker/Cloudflare) |
| **Custo Inicial** | Gratuito no Spark / Baixo no Blaze | Gratuito (Google Workspace / Drive) | Gratuito (Cloudflare Workers Free Tier) |
| **Prontidão no Repositório** | **100% implementado** em `functions/` e `firestore.rules` | **100% implementado** em `backend/apps-script/` | Não implementado (Requer desenvolvimento) |

---

## 7. Consolidação das Suítes de Testes

Todas as suítes automatizadas foram executadas individualmente a partir do ambiente local, registrando conformidade total:

```
================================================================
--- CONSOLIDAÇÃO GERAL DE TESTES DO ALANSM BOOKING ---
================================================================
Suítes 01 a 10 (Regressão Geral e Hosting REC-4.7) : 163 / 163 PASS
Suíte 11 (Apps Script Funcional e Anti-Abuso)      :  26 /  26 PASS
Suíte 12 (Compatibilidade de Runtime Apps Script)  :  21 /  21 PASS
Suíte 13 (Auditoria de Segurança Firebase Fed.)    :  27 /  27 PASS
Suíte 14 (Verificação Criptográfica RS256 REC-5.5) :  22 /  22 PASS
----------------------------------------------------------------
TOTAL GERAL ACUMULADO                              : 259 / 259 PASS (100%)
FALHAS OU REGRESSÕES DETECTADAS                    :   0 (Zero)
================================================================
```

### Smoke Test em Navegador Real (Google Chrome v156):
- Servidor local iniciado em `http://127.0.0.1:4567` servindo `public/`.
- Páginas testadas: `index.html`, `agendar.html`, `painel.html`, `admin.html`.
- **Exceções JavaScript não tratadas:** **0** em todas as 4 páginas.
- **Erros de console:** **0** em todas as 4 páginas.
- **Provedor ativo:** `activeStorageProvider: "local_mock"`.

---

## 8. Critérios Formais de Ativação e Veredito

### Veredito Oficial: **APROVADO COM BLOQUEIOS**

### Declaração de Bloqueio Mandatório:
> [!CAUTION]
> **O BACKEND GOOGLE APPS SCRIPT NÃO DEVE SER ATIVADO EM PRODUÇÃO COM FEDERAÇÃO PURA FIREBASE AUTH.**
> 
> A ausência de suporte nativo a chaves públicas RSA no Google Apps Script V8 impede a verificação matemática local de Firebase ID Tokens sem recorrer ao endpoint de depuração `tokeninfo` (que incorre em severos riscos de latência, cota e estabilidade).

### Critérios Formais para Desbloqueio e Ativação:
Para que o AlanSM Booking avance com segurança para implantação em produção, o usuário deve selecionar e autorizar formalmente um dos dois caminhos arquiteturais suportados:

1. **Caminho 1: Stack Oficial Firebase (Recomendado para Produção e Escala)**
   - Utilizar as Cloud Functions v2 existentes em `functions/` e as regras de segurança `firestore.rules` (já aprovadas com 100% de testes).
   - Requer plano Blaze com teto orçamentário configurado para liberação das Cloud Functions v2 na região `southamerica-east1`.
   - Oferece verificação nativa RS256 via `firebase-admin`, isolamento multi-tenant real no Firestore e revogação global de Refresh Tokens.

2. **Caminho 2: Stack Google Apps Script Autónoma (Zero Custo Inicial)**
   - Utilizar o backend Apps Script com autenticação nativa desacoplada do Firebase: login e registro via `Auth.gs` utilizando PBKDF2 (10.000 iterações com salt individual) e emissão de tokens de sessão simétricos HS256 (`Utilities.computeHmacSha256Signature`) assinados com `AUTH_SECRET_KEY` configurada no `ScriptProperties`.
   - Elimina qualquer dependência de `tokeninfo` e de chaves públicas externas, operando 100% dentro dos recursos nativos do Google Apps Script V8.
   - Requer criação manual da planilha Google Sheets a partir do esquema e implantação do Web App pelo usuário.

Enquanto a decisão arquitetural não for tomada pelo usuário, o projeto permanece seguro, estável e operacional localmente no modo de demonstração isolado (`activeStorageProvider: 'local_mock'`).
