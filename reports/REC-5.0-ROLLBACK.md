# AlanSM Booking — REC-5.0: Plano e Procedimento de Rollback Imediato

**Data:** 22 de outubro de 2026  
**Documento Oficial:** `reports/REC-5.0-ROLLBACK.md`  
**Escopo:** Procedimento de Restauração para o Estado Anterior à Etapa REC-5.0

---

## 1. Princípio de Não-Interferência e Preservação

A implementação preparatória da Etapa REC-5.0 foi desenhada sob o princípio de **aditividade e isolamento**:
1. **Nenhum arquivo do Firebase foi apagado, renomeado ou danificado:**
   - [`functions/index.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/functions/index.js) (Cloud Functions v2) permanece idêntico ao estado pós-REC-4.7.
   - [`firestore.rules`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/firestore.rules) (434 linhas de regras) permanece intacto.
   - [`firebase.json`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/firebase.json) permanece intacto.
   - [`public/js/adapters/firebase-storage-adapter.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/adapters/firebase-storage-adapter.js) permanece intacto.
2. **Nenhuma alteração remota foi executada:**
   - Nenhum deploy de hosting ou functions foi realizado.
   - Nenhuma planilha real foi criada ou compartilhada.
   - Nenhum projeto de Google Apps Script foi publicado na web.
3. **O Provedor Padrão Ativo Permanece Inalterado:**
   - [`public/js/config.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/public/js/config.js#L118) continua configurado com `activeStorageProvider: 'local_mock'` e `activePaymentGateway: 'sandbox'`.
   - A aplicação funciona exatamente da mesma forma que funcionava antes da REC-5.0.

---

## 2. Inventário do Backup Disponível para Restauração

O backup criptograficamente validado (100% dos hashes SHA-256 conferidos) está localizado em:
`C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\backups\pre_rec5_0`

O backup contém os 48 ficheiros essenciais do projeto exatamente como se encontravam antes do início das edições da REC-5.0.

---

## 3. Roteiro Passo a Passo para Rollback Total

Caso seja desejado reverter o projeto para o estado pré-REC-5.0 (eliminando o código preparatório do Google Apps Script), execute as seguintes etapas:

### Etapa 1: Remover o Diretório do Backend Apps Script
Excluir o diretório `backend/apps-script/` (que não existia antes da REC-5.0):
```powershell
Remove-Item -Recurse -Force "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\backend"
```

### Etapa 2: Remover o Adaptador Frontend do Apps Script
Excluir o arquivo criado em `public/js/adapters/`:
```powershell
Remove-Item -Force "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\public\js\adapters\apps-script-storage-adapter.js"
```

### Etapa 3: Restaurar os Arquivos de Configuração e Factory a partir do Backup
Copiar os originais preservados em `backups/pre_rec5_0/`:
```powershell
Copy-Item -Force "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\backups\pre_rec5_0\public\js\config.js" "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\public\js\config.js"
Copy-Item -Force "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\backups\pre_rec5_0\public\js\adapters\storage-adapter.js" "C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas\public\js\adapters\storage-adapter.js"
```

### Etapa 4: Validação Pós-Rollback
Executar a suíte de 10 testes do projeto para confirmar que o estado pré-REC-5.0 foi 100% restabelecido:
```powershell
node "C:\Users\alanp\.gemini\antigravity\brain\a6e76429-d780-45d6-a353-a23c498a7209\scratch\execute_10_suites_detailed.js"
```
*Resultado esperado: 10/10 suítes aprovadas (163 asserções com 0 falhas).*

---

## 4. Garantia de Operação da Alternativa Firebase

Se no futuro o proprietário decidir ativar o Plano Blaze no Google Cloud Console e publicar a aplicação no Firebase (em vez do Apps Script):
1. Todas as Cloud Functions em [`functions/index.js`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/functions/index.js) continuam prontas e alinhadas com `southamerica-east1`.
2. As regras de segurança em [`firestore.rules`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/firestore.rules) continuam fechadas e validadas.
3. O roteiro de deploy operacional para Firebase continua disponível e documentado em [`reports/REC-4.5-DEPLOY-PLAN.md`](file:///C:/Users/alanp/OneDrive/Desktop/alansmsolutions/saas/reports/REC-4.5-DEPLOY-PLAN.md).
4. Basta alterar `activeStorageProvider: 'firebase'` em `public/js/config.js` e seguir os passos de implantação já homologados.
