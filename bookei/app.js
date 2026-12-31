const availability=window.BookingAvailability;
const I18N=window.BookingI18n||{isPl:false,market:"br",locale:"pt-BR",defaultTimezone:"America/Sao_Paulo",defaultCurrency:"BRL",t:(pt)=>pt,translateError:(m,f)=>m||f,fmtDate:(iso)=>{if(!iso)return"—";const d=new Date(iso);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("pt-BR");},fmtMoney:(m,c)=>Number.isSafeInteger(m)?new Intl.NumberFormat("pt-BR",{style:"currency",currency:c||"BRL"}).format(m/100):"—"};
const t=(pt,pl,en)=>I18N.t(pt,pl,en);
const today=new Date();
const isoDate=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const addDays=(date,n)=>{const d=new Date(date+"T12:00:00");d.setDate(d.getDate()+n);return isoDate(d);};
const state={view:"overview",settingsTab:"hours",adminSort:"blocked_first",adminFilter:"all",adminSearch:"",query:"",weekOffset:0,calendarProfessional:"Todos",appointments:[
{date:isoDate(today),time:"09:00",duration:30,name:"Lucas Ferreira",service:"Corte masculino",professional:"Rafael Costa",status:"Confirmado"},
{date:isoDate(today),time:"10:30",duration:60,name:"Mariana Alves",service:"Corte + barba",professional:"Rafael Costa",status:"Confirmado"},
{date:isoDate(today),time:"11:00",duration:40,name:"Pedro Santos",service:"Degradê",professional:"Bruno Lima",status:"Pendente"},
{date:isoDate(today),time:"14:30",duration:20,name:"Camila Rocha",service:"Sobrancelha",professional:"Ana Martins",status:"Confirmado"},
{date:addDays(isoDate(today),1),time:"09:30",duration:30,name:"João Mendes",service:"Corte masculino",professional:"Rafael Costa",status:"Confirmado"},
{date:addDays(isoDate(today),2),time:"10:00",duration:60,name:"Beatriz Lima",service:"Corte + barba",professional:"Bruno Lima",status:"Confirmado"}],
blocks:[{date:addDays(isoDate(today),1),start:"12:00",end:"14:00",professional:"Bruno Lima",label:"Compromisso externo"}],
companySchedule:{0:[],1:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],2:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],3:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],4:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],5:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],6:[{start:"09:00",end:"14:00",breaks:[]}]},
professionalSchedules:{"Rafael Costa":{0:[],1:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],2:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],3:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],4:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],5:[{start:"09:00",end:"18:00",breaks:[{start:"12:00",end:"13:00"}]}],6:[{start:"09:00",end:"14:00",breaks:[]}]},"Bruno Lima":{0:[],1:[{start:"10:00",end:"18:00",breaks:[{start:"13:00",end:"14:00"}]}],2:[{start:"10:00",end:"18:00",breaks:[{start:"13:00",end:"14:00"}]}],3:[{start:"10:00",end:"18:00",breaks:[{start:"13:00",end:"14:00"}]}],4:[{start:"10:00",end:"18:00",breaks:[{start:"13:00",end:"14:00"}]}],5:[{start:"10:00",end:"18:00",breaks:[{start:"13:00",end:"14:00"}]}],6:[]},"Ana Martins":{0:[],1:[{start:"09:00",end:"16:00",breaks:[]}],2:[{start:"09:00",end:"16:00",breaks:[]}],3:[{start:"09:00",end:"16:00",breaks:[]}],4:[{start:"09:00",end:"16:00",breaks:[]}],5:[{start:"09:00",end:"16:00",breaks:[]}],6:[{start:"09:00",end:"14:00",breaks:[]}]}},exceptions:[],professionalExceptions:[],
professionals:[["Rafael Costa","Barbeiro","12 agendamentos","Ativo"],["Bruno Lima","Barbeiro","8 agendamentos","Ativo"],["Ana Martins","Designer","6 agendamentos","Ativo"]],
services:[["Corte masculino",30,"R$ 45,00","Ativo"],["Corte + barba",60,"R$ 75,00","Ativo"],["Degradê",40,"R$ 55,00","Ativo"],["Sobrancelha",20,"R$ 25,00","Ativo"]],
clients:[["Lucas Ferreira","(11) 99999-1234","8 visitas"],["Mariana Alves","(11) 98888-2345","5 visitas"],["Pedro Santos","(11) 97777-3456","3 visitas"],["Camila Rocha","(11) 96666-4567","2 visitas"]]};

// Persistência temporária apenas para esta demonstração neste navegador.
const DEMO_STORAGE_KEY="alansm-booking-demo-v1";
const DEMO_PERSISTED_KEYS=["appointments","blocks","companySchedule","professionalSchedules","exceptions","professionalExceptions","professionals","services","clients"];
let demoStorageAvailable=true;
function restoreDemoState(){
 try{
  const raw=localStorage.getItem(DEMO_STORAGE_KEY);
  if(!raw)return;
  const saved=JSON.parse(raw);
  if(!saved||saved.version!==1||!saved.data||typeof saved.data!=="object")return;
  DEMO_PERSISTED_KEYS.forEach(key=>{
   const value=saved.data[key];
   if(value===undefined)return;
   const expected=Array.isArray(state[key])?"array":typeof state[key];
   if((expected==="array"&&Array.isArray(value))||(expected==="object"&&value&&typeof value==="object"&&!Array.isArray(value)))state[key]=value;
  });
 }catch(error){demoStorageAvailable=false;console.warn("Não foi possível recuperar a demonstração local.",error);}
}
function persistDemoState(){
 try{
  const data={};
  DEMO_PERSISTED_KEYS.forEach(key=>{data[key]=state[key];});
  localStorage.setItem(DEMO_STORAGE_KEY,JSON.stringify({version:1,savedAt:new Date().toISOString(),data}));
  demoStorageAvailable=true;
 }catch(error){demoStorageAvailable=false;console.warn("Não foi possível guardar a demonstração local.",error);toast("O navegador não conseguiu guardar os dados desta demonstração.");}
}
restoreDemoState();
const dataAdapter=window.BookingData.createDemoAdapter(state);
const workspaceAdapter=window.BookingWorkspace.createDemoWorkspaceAdapter({authAdapter:window.BookingAuth.createDemoAdapter(),dataAdapter});
let activeWorkspaceName="Barbearia Modelo";
let firebaseWorkspaceAdapter=null;
let firebaseWorkspaceSession=null;
let firebaseCatalog=null;
let firebaseAppointmentsById=new Map();
let firebaseLoadVersion=0;
let firebaseMode=false;
const workspaceSelect=document.getElementById("workspaceSelect");
const workspaceName=document.getElementById("workspaceName");
const workspaceRole=document.getElementById("workspaceRole");
const workspaceAvatar=document.querySelector(".workspace-avatar");
const workspaceDetails=document.querySelector(".workspace-details");
function setWorkspaceInitial(name){
 if(!workspaceAvatar)return;
 const first=String(name||"").trim().charAt(0).toUpperCase();
 workspaceAvatar.textContent=first||"B";
}
function formatWorkspaceRole(role,live=true){
 if(!live)return (role==="owner"?"Proprietário":"Acesso")+" · Demonstração";
 return (role==="owner"?t("Proprietário","Właściciel","Owner"):role==="admin"?t("Administrador","Administrator","Admin"):t("Equipa","Zespół","Practitioner"))+" · Bookei";
}
async function renameCurrentWorkspace(newName){
 if(!firebaseMode||!firebaseWorkspaceAdapter)throw new Error(t("Entre na sua conta para alterar o nome.","Zaloguj się, aby zmienić nazwę firmy.","Sign in to rename your workspace."));
 const tenantId=firebaseWorkspaceAdapter.getSelectedTenantId();
 const result=await firebaseWorkspaceAdapter.updateTenantName({tenantId,name:newName});
 firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
 const updatedTenant=(firebaseWorkspaceSession?.tenants||[]).find(item=>item.tenantId===tenantId);
 if(updatedTenant)syncLiveWorkspaceHeader(updatedTenant);
 render();
 toast(result.unchanged
  ?t("Este já é o nome atual da empresa.","To jest już aktualna nazwa firmy.","This is already your current workspace name.")
  :t("Nome da empresa atualizado com sucesso.","Nazwa firmy została zaktualizowana.","Workspace name updated."));
 return result;
}
function syncLiveWorkspaceHeader(tenant){
 if(!tenant)return;
 activeWorkspaceName=tenant.name;
 workspaceName.textContent=tenant.name;
 setWorkspaceInitial(tenant.name);
 workspaceRole.textContent=formatWorkspaceRole(tenant.role,true);
 const opt=Array.from(workspaceSelect?.options||[]).find(o=>o.value===tenant.tenantId);
 if(opt)opt.textContent=tenant.name;
 const canManage=["owner","admin"].includes(tenant.role);
 if(workspaceDetails){
  workspaceDetails.classList.toggle("is-editable",canManage);
  workspaceDetails.title=canManage?t("Clique para alterar o nome da empresa","Kliknij, aby zmienić nazwę firmy","Click to rename workspace"):"";
 }
 syncAccountUI({
  name:firebaseWorkspaceSession?.user?.displayName||"",
  email:firebaseWorkspaceSession?.user?.email||"",
  workspaceName:tenant.name,
  workspaceRole:workspaceRole.textContent,
  tenantId:tenant.tenantId,
  canManageWorkspace:canManage,
  canChangeName:tenant.canChangeName!==false,
  nameChangeNextAllowedAt:tenant.nameChangeNextAllowedAt||null,
  nameChangeDaysRemaining:tenant.nameChangeDaysRemaining||0,
  isPlatformAdmin:Boolean(firebaseWorkspaceSession?.isPlatformAdmin),
  onRenameWorkspace:canManage?renameCurrentWorkspace:null,
  authenticated:true
 });
}
workspaceDetails?.addEventListener("click",()=>{
 if(!firebaseMode||!workspaceDetails.classList.contains("is-editable"))return;
 window.BookingDashboardControls?.openAccount?.(workspaceDetails,{focusRename:true});
});
const initialWorkspaceSession=workspaceAdapter.getSession();
(initialWorkspaceSession.tenants||[]).forEach(tenant=>{
 const option=document.createElement("option");
 option.value=tenant.id||tenant.tenantId;
 option.textContent=tenant.name;
 option.selected=option.value===(initialWorkspaceSession.selectedTenantId||option.value);
 workspaceSelect.appendChild(option);
});
const initialTenant=(initialWorkspaceSession.tenants||[]).find(tenant=>(tenant.id||tenant.tenantId)===workspaceSelect.value);
if(initialTenant){activeWorkspaceName=initialTenant.name;workspaceName.textContent=initialTenant.name;setWorkspaceInitial(initialTenant.name);workspaceRole.textContent=formatWorkspaceRole(initialTenant.role,false);}
workspaceSelect.addEventListener("change",async()=>{
 try{
  if(firebaseMode&&firebaseWorkspaceAdapter){
   updateAppointmentsBadge(0);
   const tenant=await firebaseWorkspaceAdapter.selectTenant(workspaceSelect.value);
   syncLiveWorkspaceHeader(tenant);
   firebaseCatalog=null;
   if(tenant.accessAllowed===false)state.view="billing";
   render();return;
  }
  const tenant=await workspaceAdapter.selectTenant(workspaceSelect.value);
  activeWorkspaceName=tenant.name;workspaceName.textContent=tenant.name;setWorkspaceInitial(tenant.name);
  workspaceRole.textContent=formatWorkspaceRole(tenant.role,false);
  render();toast("Espaço de trabalho alterado.");
 }catch(error){toast(error.message);workspaceSelect.value=workspaceAdapter.getSession().selectedTenantId||"";}
});
function getViewTitles(){
 return {team:t("Equipe e acessos","Zespół i dostępy","Team & access"),overview:t("Visão geral","Przegląd","Overview"),calendar:t("Agenda semanal","Grafik tygodniowy","Weekly calendar"),appointments:t("Agendamentos","Rezerwacje","Appointments"),professionals:t("Profissionais","Specjaliści","Practitioners"),services:t("Serviços","Usługi","Services"),clients:t("Clientes","Klienci","Clients"),"public-page":t("Página de reservas","Strona rezerwacji","Booking page"),settings:t("Configurações","Ustawienia","Settings"),billing:t("Plano e Pix","Plan i BLIK","Plan & Billing"),"platform-admin":t("Assinaturas (Admin)","Subskrypcje (Admin)","Subscriptions (Admin)")};
}
const titles={team:t("Equipe e acessos","Zespół i dostępy","Team & access"),overview:t("Visão geral","Przegląd","Overview"),calendar:t("Agenda semanal","Grafik tygodniowy","Weekly calendar"),appointments:t("Agendamentos","Rezerwacje","Appointments"),professionals:t("Profissionais","Specjaliści","Practitioners"),services:t("Serviços","Usługi","Services"),clients:t("Clientes","Klienci","Clients"),"public-page":t("Página de reservas","Strona rezerwacji","Booking page"),settings:t("Configurações","Ustawienia","Settings"),billing:t("Plano e Pix","Plan i BLIK","Plan & Billing"),"platform-admin":t("Assinaturas (Admin)","Subskrypcje (Admin)","Subscriptions (Admin)")};
const content=document.getElementById("content");
const escapeHTML=value=>String(value??"").replace(/[&<>\"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
function formatDateBr(iso){
 if(!iso)return "—";
 const d=new Date(iso);
 return Number.isNaN(d.getTime())?"—":d.toLocaleDateString(I18N.locale||"pt-BR");
}
function billingDemo(){
 if(I18N.isPl){
  return heading("Plan i BLIK","7 dni za darmo oraz oferta startowa 20,00 zł/mies. dla 10 pierwszych firm przez BLIK na telefon.")+
   '<section class="panel settings-card"><div class="panel-heading"><div><h2>Oferta startowa · 20,00 zł/mies.</h2><p>Załóż konto firmowe, aby uruchomić 7-dniowy okres próbny i uzyskać indywidualny tytuł przelewu BLIK.</p></div><span class="status">7 dni za darmo</span></div>'+
   '<div class="setting-row"><div><strong>Numer do przelewu BLIK na telefon</strong><small>786 847 620 · Alan da Silva Morais</small></div><span class="founder-pill">10 pierwszych firm · 20 PLN/mies.</span></div></section>'+
   '<div class="demo-banner">Jesteś w lokalnym trybie demo. Załóż konto, aby uruchomić 7 dni za darmo.</div>';
 }
 return heading("Plano e Pix","Teste grátis por 7 dias e oferta de lançamento de R$ 20,00/mês para os 10 primeiros clientes.")+
  '<section class="panel settings-card"><div class="panel-heading"><div><h2>Oferta de Lançamento · R$ 20,00/mês</h2><p>Crie a sua conta real para começar o teste gratuito de 7 dias e gerar o QR Code Pix exclusivo da sua empresa.</p></div><span class="status">7 dias grátis</span></div>'+
  '<div class="setting-row"><div><strong>Chave Pix oficial (CPF)</strong><small>34776327880 · Alan da Silva Morais</small></div><span class="founder-pill">Primeiros 10 clientes · R$ 20/mês</span></div></section>'+
  '<div class="demo-banner">Você está no modo de demonstração local. Crie sua conta para ativar os 7 dias gratuitos.</div>';
}
function renderStripeSectionHtml(data,mode){
 const stripe=data?.stripe||{};
 if(!stripe.enabled)return "";
 const lang=mode===true?"pl":(mode==="en"||mode==="intl")?"en":"pt";
 const isPl=lang==="pl";
 const isEn=lang==="en";
 const catalog=stripe.plans||{};
 const allCurrencies=["USD","EUR","GBP","AUD","CAD","AED","NOK","PLN","BRL"];
 const availableCurrencies=allCurrencies.filter(c=>Array.isArray(catalog[c])&&catalog[c].length);
 if(!availableCurrencies.length)return "";
 const defaultCur=isPl?"PLN":isEn?"USD":"BRL";
 const preferred=(window.__bookeiStripeCurrency&&availableCurrencies.includes(window.__bookeiStripeCurrency))
  ?window.__bookeiStripeCurrency
  :(availableCurrencies.includes(stripe.currency)?stripe.currency:defaultCur);
 const curPlans=catalog[preferred]||catalog.USD||[];
 const selectedTier=["solo","studio","clinic"].includes(window.__bookeiStripeTier)?window.__bookeiStripeTier:"solo";
 const currencyBtns=availableCurrencies.map(c=>{
  const labels={USD:"🇺🇸 USD",EUR:"🇪🇺 EUR",GBP:"🇬🇧 GBP",AUD:"🇦🇺 AUD",CAD:"🇨🇦 CAD",AED:"🇦🇪 AED",NOK:"🇳🇴 NOK",PLN:"🇵🇱 PLN",BRL:"🇧🇷 BRL"};
  return '<button type="button" class="stripe-cur-btn'+(c===preferred?' is-active':'')+'" data-action="stripe-currency" data-currency="'+c+'">'+(labels[c]||c)+'</button>';
 }).join("");
 const tierRadios=curPlans.map(p=>{
  const checked=p.tier===selectedTier?" checked":"";
  return '<label class="asaas-plan-option'+(checked?' is-selected':'')+'">'+
   '<input type="radio" name="tier" value="'+escapeHTML(p.tier)+'"'+checked+'>'+
   '<div><strong>'+escapeHTML(p.name)+'</strong><small>'+escapeHTML(p.staffLabel)+' · '+escapeHTML(p.description||"")+'</small></div>'+
   '<span class="asaas-plan-price">'+escapeHTML(p.priceFormatted)+'<small>'+(isPl?"/mies.":isEn?"/mo":"/mês")+'</small></span>'+
  '</label>';
 }).join("");
 const portalBtn=stripe.customerId
  ?'<button type="button" class="secondary-btn" data-action="open-stripe-portal">'+(isPl?"Zarządzaj subskrypcją i fakturami (Stripe)":isEn?"Manage subscription & invoices (Stripe)":"Gerenciar assinatura e faturas (Stripe)")+'</button>'
  :"";
 const title=isPl?"Płatność kartą / Apple Pay / Google Pay (Stripe)":isEn?"Card, Apple Pay & Google Pay (Stripe)":"Cartão de Crédito · Apple Pay · Internacional (Stripe)";
 const subtitle=isPl
  ?"Automatyczna subskrypcja miesięczna w PLN, NOK, EUR, USD, GBP, AUD, CAD, AED lub BRL — natychmiastowe odblokowanie konta."
  :isEn
   ?"Automatic monthly subscription in USD, EUR, GBP, AUD, CAD, AED, NOK, PLN or BRL — 0% booking commission."
   :"Assinatura mensal automática com cartão em BRL, NOK (Noruega), EUR, USD, GBP, AUD, CAD, AED ou PLN — liberação instantânea.";
 const chooseCur=isPl?"Wybierz walutę:":isEn?"Choose currency:":"Escolha a moeda:";
 const submitLbl=isPl?"Przejdź do płatności Stripe →":isEn?"Continue to Stripe Checkout →":"Assinar com Cartão via Stripe →";
 const footnote=isPl
  ?"Bezpieczna płatność przez Stripe Checkout. Konto aktywuje się automatycznie zaraz po potwierdzeniu płatności."
  :isEn
   ?"Secure payment via Stripe Checkout. Your workspace activates automatically once payment is confirmed."
   :"Pagamento criptografado via Stripe Checkout. Assim que o pagamento é confirmado, o Bookei libera +30 dias automaticamente.";
 return '<section class="panel settings-card stripe-card" style="margin-top:18px;">'+
  '<div class="panel-heading"><div><h2>'+title+'</h2><p>'+subtitle+'</p></div><span class="stripe-badge">Stripe'+(stripe.mode==="test"?" · Test":"")+'</span></div>'+
  '<div class="stripe-currency-row"><small>'+chooseCur+'</small><div class="stripe-currency-pills">'+currencyBtns+'</div></div>'+
  '<form id="stripeCheckoutForm" class="form-grid" style="margin-top:12px;">'+
   '<input type="hidden" name="currency" value="'+escapeHTML(preferred)+'">'+
   '<div class="asaas-plan-picker">'+tierRadios+'</div>'+
   '<div class="billing-form-actions">'+
    '<button type="submit" class="primary-btn stripe-submit-btn">'+submitLbl+'</button>'+
    portalBtn+
   '</div>'+
  '</form>'+
  '<p class="billing-footnote">'+footnote+'</p>'+
 '</section>';
}
function renderBillingViewHtml(data){
 const access=data?.access||{};
 const offer=data?.offer||{};
 const tenant=data?.tenant||{};
 const isLocked=access.allowed===false;
 const isPending=access.paymentStatus==="pending_review";
 const isBlik=data?.paymentMethod==="blik"||data?.market==="pl"||(!data?.pix&&I18N.isPl);
 const slotsRemaining=Number.isFinite(offer.founderSlotsRemaining)?offer.founderSlotsRemaining:0;
 const slotsMax=offer.founderSlotsMax||10;
 const endIso=access.status==="active"?access.subscriptionEndsAt:access.trialEndsAt;

 if(data?.market==="intl"){
  const statusBadge=isLocked?'<span class="status cancelled">Locked</span>':access.status==="trialing"?'<span class="status pending">7-day free trial</span>':'<span class="status">Active plan</span>';
  const lockBanner=isLocked?
   '<div class="billing-locked-banner"><div><strong>Access paused · Subscription required</strong><p>'+escapeHTML(access.message||"Your 7-day free trial has ended. Subscribe below to keep using Bookei.")+'</p></div></div>':"";
  const endLabel=access.status==="active"?"Renews / valid until":"Trial ends";
  const daysText=Number.isFinite(access.daysRemaining)&&access.allowed?" ("+access.daysRemaining+" day"+(access.daysRemaining===1?"":"s")+")":"";
  const stripeCard=renderStripeSectionHtml(data,"en")||'<section class="panel settings-card"><p>Stripe billing is not configured on this server yet.</p></section>';
  return heading(isLocked?"Activate your Bookei plan":"Plan & Billing",isLocked?"Choose a plan below to restore full access to your dashboard and public booking page.":"Manage your Bookei subscription, currency, and invoices with 0% booking commission.")+
   lockBanner+
   '<section class="panel settings-card">'+
    '<div class="panel-heading"><div><h2>'+escapeHTML(tenant.name||"Workspace")+'</h2><p>0% commission on customer bookings · Solo (1), Studio (up to 5), or Clinic (up to 15 professionals).</p></div>'+statusBadge+'</div>'+
    '<div class="billing-meta-grid">'+
     '<div><small>Status</small><strong>'+(isLocked?"Locked":access.status==="trialing"?"Free trial":"Active")+'</strong></div>'+
     '<div><small>'+endLabel+'</small><strong>'+escapeHTML(formatDateBr(endIso)+daysText)+'</strong></div>'+
     '<div><small>Billing currency</small><strong>'+escapeHTML(data?.stripe?.currency||"USD")+'</strong></div>'+
    '</div>'+
   '</section>'+stripeCard;
 }

 if(isBlik){
  const blik=data?.blik||{phone:"786847620",phoneFormatted:"786 847 620",recipientName:"Alan da Silva Morais",amountFormatted:"20,00 zł",title:"",txid:""};
  const statusBadge=isLocked?'<span class="status cancelled">Konto zablokowane</span>':access.status==="trialing"?'<span class="status pending">Okres próbny (7 dni)</span>':'<span class="status">Plan aktywny</span>';
  const lockBanner=isLocked?
   '<div class="billing-locked-banner"><div><strong>Dostęp zablokowany · Oczekiwanie na przelew BLIK</strong><p>'+escapeHTML(access.message||"7-dniowy okres próbny dobiegł końca. Wyślij przelew BLIK na numer 786 847 620 (20,00 zł) i zgłoś płatność poniżej, aby odblokować panel oraz publiczną stronę rezerwacji.")+'</p></div></div>':"";
  const pendingBanner=isPending?
   '<div class="billing-pending-banner"><strong>✓ Zgłoszenie przelewu BLIK wysłane</strong><span>Otrzymaliśmy Twoje zgłoszenie dnia '+escapeHTML(formatDateBr(access.paymentReportedAt))+' (Tytuł: <code>'+escapeHTML(blik.title||blik.txid||"")+'</code>). Zaraz po potwierdzeniu wpłaty na numer <b>'+escapeHTML(blik.phoneFormatted||"786 847 620")+'</b> odblokujemy konto na kolejne +30 dni.</span></div>':"";
  const mailSubject=encodeURIComponent("Potwierdzenie BLIK Bookei - "+(tenant.name||tenant.slug||""));
  const mailBody=encodeURIComponent("Cześć Alan,\n\nWysłałem przelew BLIK na kwotę 20,00 zł dla firmy "+(tenant.name||"")+" ("+(tenant.slug||"")+").\nTytuł przelewu: "+(blik.title||blik.txid||"")+"\n\nPozdrawiam.");
  return heading(isLocked?"Odblokuj konto przez BLIK":"Plan i płatność BLIK na telefon",isLocked?"Twój okres próbny lub abonament wygasł. Opłać dostęp przez BLIK, aby dalej przyjmować rezerwacje online.":"Śledź swój 7-dniowy okres próbny i zarezerwuj miejsce w ofercie startowej.")+
   lockBanner+pendingBanner+
   '<div class="billing-grid">'+
    '<section class="panel settings-card pix-card">'+
     '<div class="panel-heading"><div><h2>'+(offer.eligible?'Oferta startowa · 20,00 zł/mies.':'Plan miesięczny Bookei')+'</h2><p>30 dni pełnego dostępu do panelu firmy oraz publicznej strony rezerwacji (0% prowizji).</p></div>'+statusBadge+'</div>'+
     '<div class="billing-meta-grid">'+
      '<div><small>Aktualny status</small><strong>'+(isLocked?"Zablokowane":access.status==="trialing"?"Okres próbny":access.status==="active"?"Aktywne":"Aktywne")+'</strong></div>'+
      '<div><small>'+(access.status==="active"?"Ważne do":"Okres próbny do")+'</small><strong>'+escapeHTML(formatDateBr(endIso))+(Number.isFinite(access.daysRemaining)&&access.allowed?" ("+access.daysRemaining+" "+(access.daysRemaining===1?"dzień":"dni")+")":"")+'</strong></div>'+
      '<div><small>Miejsca w ofercie 20 PLN</small><strong>'+escapeHTML(slotsRemaining+" z "+slotsMax+" wolnych")+'</strong></div>'+
     '</div>'+
     '<div class="blik-card-box">'+
      '<div class="blik-header-badge"><span class="blik-chip">BLIK</span> Przelew na telefon BLIK · '+escapeHTML(blik.amountFormatted||"20,00 zł")+' / 30 dni</div>'+
      '<div class="pix-key-row"><div><small>Numer telefonu BLIK</small><strong>'+escapeHTML(blik.phoneFormatted||"786 847 620")+'</strong></div><button type="button" class="primary-btn" data-action="copy-blik-phone" data-value="'+escapeHTML(blik.phone||"786847620")+'">Kopiuj numer</button></div>'+
      '<div class="pix-key-row"><div><small>Tytuł przelewu (identyfikator firmy)</small><strong><code>'+escapeHTML(blik.title||blik.txid||"")+'</code></strong></div><button type="button" class="secondary-btn" data-action="copy-blik-title" data-value="'+escapeHTML(blik.title||blik.txid||"")+'">Kopiuj tytuł</button></div>'+
      '<div class="pix-recipient-meta"><span><b>Odbiorca:</b> '+escapeHTML(blik.recipientName||"Alan da Silva Morais")+'</span><span><b>Kwota:</b> '+escapeHTML(blik.amountFormatted||"20,00 zł")+' (bez automatycznego odnawiania)</span></div>'+
      '<ol class="blik-steps"><li>Otwórz aplikację swojego banku i wybierz <b>Przelew na telefon BLIK</b>.</li><li>Wpisz numer <b>'+escapeHTML(blik.phoneFormatted||"786 847 620")+'</b>, kwotę <b>'+escapeHTML(blik.amountFormatted||"20,00 zł")+'</b> oraz tytuł <b>'+escapeHTML(blik.title||blik.txid||"")+'</b>.</li><li>Po wysłaniu przelewu wypełnij formularz obok — odblokujemy Twoje konto ręcznie na +30 dni.</li></ol>'+
     '</div>'+
    '</section>'+
    '<section class="panel settings-card">'+
     '<div class="panel-heading"><div><h2>Wysłałem przelew BLIK</h2><p>Powiadom nas zaraz po wysłaniu przelewu na numer '+escapeHTML(blik.phoneFormatted||"786 847 620")+', abyśmy mogli szybko aktywować konto.</p></div></div>'+
     '<form id="pixReportForm" class="form-grid">'+
      '<div class="form-field"><label>Imię i nazwisko nadawcy przelewu BLIK</label><input name="payerName" required minlength="2" maxlength="100" placeholder="Imię i nazwisko widoczne w banku" value="'+escapeHTML(firebaseWorkspaceSession?.user?.displayName||"")+'"></div>'+
      '<div class="form-field"><label>Uwagi lub godzina przelewu (opcjonalnie)</label><textarea name="note" rows="3" maxlength="300" placeholder="Np. Przelew BLIK wysłany dziś o 14:30 z mBank"></textarea></div>'+
      '<div class="billing-form-actions"><button type="submit" class="primary-btn">Powiadom o wysłanym przelewie BLIK</button><a class="secondary-btn" style="text-decoration:none;" href="mailto:alanpkmorais@gmail.com?subject='+mailSubject+'&body='+mailBody+'">Wyślij potwierdzenie e-mailem</a></div>'+
     '</form>'+
     '<p class="billing-footnote">Aktywacja następuje po zaksięgowaniu przelewu BLIK na numer <b>'+escapeHTML(blik.phoneFormatted||"786 847 620")+'</b>. Żadne dane Twojej firmy, klientów ani rezerwacji nie są usuwane podczas blokady.</p>'+
    '</section>'+
   '</div>'+renderStripeSectionHtml(data,true);
 }

 const pix=data?.pix||{};
 const asaas=data?.asaas||{};
 const asaasActive=Boolean(asaas.enabled);
 const liveCharge=(window.__bookeiAsaasCharge&&window.__bookeiAsaasCharge.tenantId===tenant.tenantId)?window.__bookeiAsaasCharge:null;
 const activeAsaasPayment=liveCharge||asaas.pendingPayment||null;
 const plans=Array.isArray(asaas.plans)&&asaas.plans.length?asaas.plans:[
  {id:offer.eligible?"founder-20":"solo-br",name:offer.eligible?"Solo (Oferta Fundadora)":"Solo",staffLabel:"1 profissional",priceFormatted:offer.eligible?"R$ 20,00":"R$ 29,00",description:"Assinatura mensal Pix · 0% comissão"},
  {id:"studio-br",name:"Studio",staffLabel:"3 a 5 profissionais",priceFormatted:"R$ 150,00",description:"Assinatura mensal Pix · até 5 profissionais"}
 ];
 const selectedPlanId=activeAsaasPayment?.planId||asaas.planId||plans[0].id;
 const statusBadge=isLocked?'<span class="status cancelled">Conta bloqueada</span>':access.status==="trialing"?'<span class="status pending">Teste grátis (7 dias)</span>':'<span class="status">Plano ativo</span>';
 const lockBanner=isLocked?
  '<div class="billing-locked-banner"><div><strong>Acesso bloqueado · Pagamento Pix pendente</strong><p>'+escapeHTML(access.message||"O período gratuito de 7 dias terminou. Conclua o Pix abaixo para liberar automaticamente o acesso da sua empresa e da sua página pública.")+'</p></div></div>':"";
 const pendingBanner=isPending&&!asaasActive?
  '<div class="billing-pending-banner"><strong>✓ Aviso de pagamento enviado</strong><span>Recebemos seu aviso em '+escapeHTML(formatDateBr(access.paymentReportedAt))+' (TXID: <code>'+escapeHTML(pix.txid||"")+'</code>). Assim que confirmarmos o Pix na chave <b>'+escapeHTML(pix.key||"34776327880")+'</b>, sua conta será liberada por +30 dias.</span></div>':"";
 if(asaasActive){
  const asaasQrHtml=activeAsaasPayment?.encodedImage
   ?'<div class="pix-qr-box" aria-label="QR Code Pix Asaas"><img class="asaas-qr-img" src="data:image/png;base64,'+escapeHTML(activeAsaasPayment.encodedImage)+'" alt="QR Code Pix Asaas"></div>'
   :(window.BookingPixQr&&activeAsaasPayment?.pixPayload?'<div class="pix-qr-box" aria-label="QR Code Pix Asaas">'+window.BookingPixQr.renderPixQrSvg(activeAsaasPayment.pixPayload,204)+'</div>':"");
  const planRadios=plans.map(pl=>{
   const checked=pl.id===selectedPlanId?" checked":"";
   return '<label class="asaas-plan-option'+(checked?' is-selected':'')+'">'+
    '<input type="radio" name="planId" value="'+escapeHTML(pl.id)+'"'+checked+'>'+
    '<div><strong>'+escapeHTML(pl.name)+'</strong><small>'+escapeHTML(pl.staffLabel)+' · '+escapeHTML(pl.description||"")+'</small></div>'+
    '<span class="asaas-plan-price">'+escapeHTML(pl.priceFormatted)+'<small>/mês</small></span>'+
   '</label>';
  }).join("");
  const rightCard=activeAsaasPayment&&activeAsaasPayment.pixPayload
   ?'<section class="panel settings-card pix-card">'+
     '<div class="panel-heading"><div><h2>QR Code Pix pronto · '+escapeHTML(activeAsaasPayment.amountFormatted||"R$ 20,00")+'</h2><p>Pague no app do seu banco — a liberação acontece automaticamente em segundos.</p></div><span class="asaas-auto-badge">Liberação automática</span></div>'+
     '<div class="pix-payment-box">'+
      '<div class="pix-qr-col">'+asaasQrHtml+'<small>Escaneie com a câmera do app bancário</small></div>'+
      '<div class="pix-details-col">'+
       '<div class="founder-pill">Assinatura Mensal Recorrente · Asaas Pix</div>'+
       '<div class="pix-recipient-meta"><span><b>Cobrança:</b> <code>'+escapeHTML(activeAsaasPayment.paymentId||"—")+'</code></span>'+(activeAsaasPayment.dueDate?'<span><b>Vencimento:</b> '+escapeHTML(activeAsaasPayment.dueDate)+'</span>':"")+'</div>'+
       '<div class="pix-code-wrap"><label>Pix Copia e Cola (Asaas)</label><textarea class="pix-code-box" readonly rows="3">'+escapeHTML(activeAsaasPayment.pixPayload)+'</textarea>'+
        '<div class="billing-form-actions">'+
         '<button type="button" class="primary-btn" data-action="copy-pix-brcode" data-value="'+escapeHTML(activeAsaasPayment.pixPayload)+'">Copiar Pix Copia e Cola</button>'+
         '<button type="button" class="secondary-btn" data-action="check-asaas-payment">Já paguei · verificar agora</button>'+
         (activeAsaasPayment.invoiceUrl?'<a class="secondary-btn" style="text-decoration:none;" target="_blank" rel="noopener noreferrer" href="'+escapeHTML(activeAsaasPayment.invoiceUrl)+'">Abrir fatura Asaas ↗</a>':"")+
        '</div>'+
       '</div>'+
      '</div>'+
     '</div>'+
     '<p class="billing-footnote">Assim que o banco confirmar o Pix, o Asaas avisa o Bookei automaticamente e libera +30 dias na hora. Todo mês uma nova fatura Pix é enviada no seu e-mail.</p>'+
    '</section>'
   :'<section class="panel settings-card">'+
     '<div class="panel-heading"><div><h2>Como funciona o Pix automático</h2><p>Sem cartão de crédito, sem fidelidade e com ativação imediata.</p></div><span class="asaas-auto-badge">Asaas Pix</span></div>'+
     '<ol class="blik-steps">'+
      '<li>Escolha o plano <b>Solo</b> (R$ 20,00/mês na oferta fundadora) ou <b>Studio</b> (3 a 5 profissionais · R$ 150,00/mês).</li>'+
      '<li>Informe seu <b>CPF ou CNPJ</b> ao lado e clique em <b>Gerar QR Code Pix Automático</b>.</li>'+
      '<li>Pague pelo app do seu banco — o sistema identifica o Pix em segundos e ativa/renova sua conta por +30 dias automaticamente.</li>'+
      '<li>Nos próximos meses, o Asaas gera automaticamente a nova fatura Pix e avisa no seu e-mail.</li>'+
     '</ol>'+
    '</section>';
  return heading(isLocked?"Libere sua conta via Pix Automático":"Plano e Assinatura Pix (Asaas)",isLocked?"Seu período de teste ou assinatura expirou. Pague o Pix automático abaixo para voltar a receber agendamentos na hora.":"Assinatura mensal recorrente via Pix com liberação instantânea e 0% de comissão.")+
   lockBanner+
   '<div class="billing-grid">'+
    '<section class="panel settings-card">'+
     '<div class="panel-heading"><div><h2>Escolha seu plano Bookei</h2><p>Cobrança mensal recorrente via Pix processada com segurança pelo Asaas.</p></div>'+statusBadge+'</div>'+
     '<div class="billing-meta-grid">'+
      '<div><small>Estado atual</small><strong>'+(isLocked?"Bloqueado":access.status==="trialing"?"Teste gratuito":"Ativo")+'</strong></div>'+
      '<div><small>'+(access.status==="active"?"Válido até":"Teste válido até")+'</small><strong>'+escapeHTML(formatDateBr(endIso))+(Number.isFinite(access.daysRemaining)&&access.allowed?" ("+access.daysRemaining+" dia"+(access.daysRemaining===1?"":"s")+")":"")+'</strong></div>'+
      '<div><small>Vagas oferta R$ 20</small><strong>'+escapeHTML(slotsRemaining+" de "+slotsMax+" livres")+'</strong></div>'+
     '</div>'+
     '<form id="asaasPixForm" class="form-grid">'+
      '<div class="asaas-plan-picker">'+planRadios+'</div>'+
      '<div class="form-field"><label>Nome completo ou Razão Social</label><input name="payerName" required minlength="2" maxlength="100" placeholder="Nome para emissão da cobrança" value="'+escapeHTML(tenant.name||firebaseWorkspaceSession?.user?.displayName||"")+'"></div>'+
      '<div class="form-field"><label>CPF ou CNPJ (obrigatório para emissão Pix Asaas)</label><input name="cpfCnpj" '+(asaas.hasCpfCnpj?'':'required ')+'maxlength="18" inputmode="numeric" placeholder="'+(asaas.cpfCnpjMasked?'Salvo: '+escapeHTML(asaas.cpfCnpjMasked)+' (digite só se quiser alterar)':'Somente números (11 ou 14 dígitos)')+'"></div>'+
      '<div class="form-field"><label>WhatsApp / Celular (opcional — avisos de renovação)</label><input name="mobilePhone" maxlength="20" inputmode="tel" placeholder="(12) 99999-9999"></div>'+
      '<div class="billing-form-actions"><button type="submit" class="primary-btn">'+(activeAsaasPayment?"Atualizar / Gerar novo QR Code Pix":"Gerar QR Code Pix Automático")+'</button></div>'+
     '</form>'+
     '<p class="billing-footnote">Pagamento processado com criptografia via <b>Asaas</b>'+(asaas.environment==="sandbox"?' (Ambiente Sandbox)':'')+'. Nenhum dado da sua agenda é perdido durante bloqueios.</p>'+
    '</section>'+
    rightCard+
   '</div>'+renderStripeSectionHtml(data,false);
 }
 const qrSvg=window.BookingPixQr&&pix.brCode?window.BookingPixQr.renderPixQrSvg(pix.brCode,204):"";
 const mailSubject=encodeURIComponent("Comprovante Pix Bookei - "+(tenant.name||tenant.slug||""));
 const mailBody=encodeURIComponent("Olá Alan,\n\nRealizei o Pix de R$ 20,00 para liberar a empresa "+(tenant.name||"")+" ("+(tenant.slug||"")+").\nTXID: "+(pix.txid||"")+"\n\nSegue o comprovante em anexo.");
 return heading(isLocked?"Libere sua conta via Pix":"Plano e assinatura via Pix",isLocked?"Seu período de teste ou assinatura expirou. Regularize via Pix para voltar a receber agendamentos.":"Acompanhe seu período de teste de 7 dias e garanta a oferta de lançamento.")+
  lockBanner+pendingBanner+
  '<div class="billing-grid">'+
   '<section class="panel settings-card pix-card">'+
    '<div class="panel-heading"><div><h2>'+(offer.eligible?'Oferta de Lançamento · R$ 20,00/mês':'Plano Mensal Bookei')+'</h2><p>30 dias de acesso completo ao painel e à página pública de reservas.</p></div>'+statusBadge+'</div>'+
    '<div class="billing-meta-grid">'+
     '<div><small>Estado atual</small><strong>'+(isLocked?"Bloqueado":access.status==="trialing"?"Teste gratuito":access.status==="active"?"Ativo":"Ativo")+'</strong></div>'+
     '<div><small>'+(access.status==="active"?"Válido até":"Teste válido até")+'</small><strong>'+escapeHTML(formatDateBr(endIso))+(Number.isFinite(access.daysRemaining)&&access.allowed?" ("+access.daysRemaining+" dia"+(access.daysRemaining===1?"":"s")+")":"")+'</strong></div>'+
     '<div><small>Vagas oferta R$ 20</small><strong>'+escapeHTML(slotsRemaining+" de "+slotsMax+" livres")+'</strong></div>'+
    '</div>'+
    '<div class="pix-payment-box">'+
     '<div class="pix-qr-col">'+(qrSvg?'<div class="pix-qr-box" aria-label="QR Code Pix">'+qrSvg+'</div>':'')+'<small>Escaneie no app do seu banco</small></div>'+
     '<div class="pix-details-col">'+
      '<div class="founder-pill">Valor promocional: '+escapeHTML(pix.amountFormatted||"R$ 20,00")+' / 30 dias</div>'+
      '<div class="pix-key-row"><div><small>Chave Pix ('+escapeHTML(pix.keyType||"CPF")+')</small><strong>'+escapeHTML(pix.key||"34776327880")+'</strong></div><button type="button" class="secondary-btn" data-action="copy-pix-key" data-value="'+escapeHTML(pix.key||"34776327880")+'">Copiar chave</button></div>'+
      '<div class="pix-recipient-meta"><span><b>Favorecido:</b> '+escapeHTML(pix.recipientName||"Alan da Silva Morais")+'</span><span><b>Identificador (TXID):</b> <code>'+escapeHTML(pix.txid||"")+'</code></span></div>'+
      '<div class="pix-code-wrap"><label>Pix Copia e Cola</label><textarea class="pix-code-box" readonly rows="3">'+escapeHTML(pix.brCode||"")+'</textarea><button type="button" class="primary-btn" data-action="copy-pix-brcode" data-value="'+escapeHTML(pix.brCode||"")+'">Copiar código Pix Copia e Cola</button></div>'+
     '</div>'+
    '</div>'+
   '</section>'+
   '<section class="panel settings-card">'+
    '<div class="panel-heading"><div><h2>Já fiz o Pix</h2><p>Avise abaixo logo após transferir para a chave '+escapeHTML(pix.key||"34776327880")+' para agilizar a liberação manual.</p></div></div>'+
    '<form id="pixReportForm" class="form-grid">'+
     '<div class="form-field"><label>Nome do titular que fez o Pix</label><input name="payerName" required minlength="2" maxlength="100" placeholder="Nome completo como aparece no banco" value="'+escapeHTML(firebaseWorkspaceSession?.user?.displayName||"")+'"></div>'+
     '<div class="form-field"><label>Observação ou horário do Pix (opcional)</label><textarea name="note" rows="3" maxlength="300" placeholder="Ex.: Pix enviado hoje às 14h30 pelo Nubank"></textarea></div>'+
     '<div class="billing-form-actions"><button type="submit" class="primary-btn">Avisar que já fiz o Pix</button><a class="secondary-btn" style="text-decoration:none;" href="mailto:alanpkmorais@gmail.com?subject='+mailSubject+'&body='+mailBody+'">Enviar comprovante por e-mail</a></div>'+
    '</form>'+
    '<p class="billing-footnote">A liberação ocorre após a confirmação do recebimento na chave Pix CPF <b>'+escapeHTML(pix.key||"34776327880")+'</b>. Nenhum dado da sua empresa ou agenda é perdido durante o bloqueio.</p>'+
   '</section>'+
  '</div>'+renderStripeSectionHtml(data,false);
}
function renderPlatformAdminHtml(data){
 window.__bookeiAdminData=data;
 const s=data?.summary||{};
 const rawList=Array.isArray(data?.tenants)?data.tenants:[];
 const adminFilter=state.adminFilter||"all";
 const adminSort=state.adminSort||"blocked_first";
 const adminSearch=String(state.adminSearch||"").trim().toLowerCase();

 const statusRank=(item,mode)=>{
  const isBlocked=!item.accessAllowed;
  const isReview=item.paymentStatus==="pending_review";
  const isTrial=item.accessAllowed&&item.subscriptionStatus==="trialing";
  const isActive=item.accessAllowed&&item.subscriptionStatus!=="trialing";
  if(mode==="blocked_first")return isBlocked?0:isReview?1:isTrial?2:3;
  if(mode==="review_first")return isReview?0:isBlocked?1:isTrial?2:3;
  if(mode==="trial_first")return isTrial?0:isBlocked?1:isReview?2:3;
  if(mode==="active_first")return isActive?0:isTrial?1:isReview?2:3;
  return 0;
 };

 const filtered=rawList.filter(item=>{
  if(adminFilter==="blocked"&&item.accessAllowed)return false;
  if(adminFilter==="review"&&item.paymentStatus!=="pending_review")return false;
  if(adminFilter==="trialing"&&(!item.accessAllowed||item.subscriptionStatus!=="trialing"))return false;
  if(adminFilter==="active"&&(!item.accessAllowed||item.subscriptionStatus==="trialing"))return false;
  if(adminSearch){
   const hay=(String(item.name||"")+" "+String(item.slug||"")+" "+String(item.planId||"")).toLowerCase();
   if(!hay.includes(adminSearch))return false;
  }
  return true;
 }).slice().sort((a,b)=>{
  if(adminSort!=="name_asc"){
   const diff=statusRank(a,adminSort)-statusRank(b,adminSort);
   if(diff!==0)return diff;
  }
  return String(a.name||"").localeCompare(String(b.name||""),"pt-BR",{sensitivity:"base"});
 });

 const blockedCount=rawList.filter(x=>!x.accessAllowed).length;
 const reviewCount=rawList.filter(x=>x.paymentStatus==="pending_review").length;
 const trialCount=rawList.filter(x=>x.accessAllowed&&x.subscriptionStatus==="trialing").length;
 const activeCount=rawList.filter(x=>x.accessAllowed&&x.subscriptionStatus!=="trialing").length;

 const rows=filtered.map(item=>{
  const isPlTenant=item.market==="pl"||item.paymentMethod==="blik";
  const marketPill=isPlTenant?'<span class="market-pill is-pl">🇵🇱 BLIK</span>':'<span class="market-pill">🇧🇷 Pix</span>';
  const statusChip=!item.accessAllowed?'<span class="status cancelled">'+t("Bloqueado","Zablokowane","Blocked")+'</span>':item.subscriptionStatus==="trialing"?'<span class="status pending">'+t("Teste","Próbny","Trial")+' ('+(item.daysRemaining??0)+'d)</span>':'<span class="status">'+t("Ativo","Aktywne","Active")+' ('+(item.daysRemaining??"—")+'d)</span>';
  const validUntil=item.subscriptionStatus==="active"?formatDateBr(item.subscriptionEndsAt):formatDateBr(item.trialEndsAt);
  const payLabel=isPlTenant?"BLIK":"Pix";
  const pixInfo=item.paymentStatus==="pending_review"
   ?'<div class="pix-review-badge"><strong>'+payLabel+' '+t("avisado!","zgłoszony!","reported!")+'</strong><small>'+escapeHTML(item.paymentPayerName||item.paymentReportedByEmail||"Cliente")+' · '+escapeHTML(formatDateBr(item.paymentReportedAt))+'</small>'+(item.paymentNote?'<small>'+escapeHTML(item.paymentNote)+'</small>':"")+'</div>'
   :(item.paymentStatus==="approved"?'<small style="color:#159b72;">'+t("Aprovado em ","Zatwierdzone ","Approved ")+escapeHTML(formatDateBr(item.lastPaymentApprovedAt))+'</small>':'<small style="color:#8a94a5;">'+t("Sem aviso","Brak zgłoszeń","No report")+'</small>');
  const founderId=isPlTenant?"founder-20-pl":"founder-20";
  const slotsLeft=isPlTenant?(s.founderSlotsRemainingPl??10):(s.founderSlotsRemaining??10);
  const canUseFounder=(slotsLeft>0)||(item.planId===founderId&&item.subscriptionStatus==="active");
  const isJessica=item.tenantId==="jessica-franco"||item.planId==="jessica-franco-monthly-br";
  const isAngelica=item.tenantId==="espaco-angelica"||item.planId==="studio-br";
  const activatePlan=isJessica?"jessica-franco-monthly-br":isAngelica?"studio-br":(canUseFounder?founderId:"standard");
  const activateLabel=isJessica
   ?t("Liberar mês (R$ 50)","Aktywuj (R$ 50)","Unlock month (R$ 50)")
   :isAngelica
    ?t("Liberar mês (R$ 150)","Aktywuj (R$ 150)","Unlock month (R$ 150)")
    :(canUseFounder
     ?(isPlTenant?t("Liberar +30d (20 PLN)","Aktywuj +30d (20 PLN)","Unlock +30d (20 PLN)"):t("Liberar +30d (R$ 20)","Aktywuj +30d (R$ 20)","Unlock +30d (R$ 20)"))
     :t("Liberar +30d (Padrão)","Aktywuj +30d (Standard)","Unlock +30d (Standard)"));
  return [
   '<strong>'+escapeHTML(item.name)+'</strong> '+marketPill+'<br><small style="color:#7d8798;">?s='+escapeHTML(item.slug)+' · '+escapeHTML(item.planId)+'</small>',
   statusChip,
   escapeHTML(validUntil),
   pixInfo,
   '<div class="admin-actions-cell">'+
    '<button type="button" class="primary-btn" style="padding:5px 9px;font-size:10px;" data-action="admin-sub" data-tenant-id="'+escapeHTML(item.tenantId)+'" data-sub-action="activate" data-days="30" data-plan="'+activatePlan+'">'+activateLabel+'</button>'+
    '<button type="button" class="secondary-btn" style="padding:5px 8px;font-size:10px;" data-action="admin-sub" data-tenant-id="'+escapeHTML(item.tenantId)+'" data-sub-action="extend_trial" data-days="7">'+t("+7d teste","+7d próbny","+7d trial")+'</button>'+
    '<button type="button" class="secondary-btn" style="padding:5px 8px;font-size:10px;color:#bd4545;border-color:#f1caca;" data-action="admin-sub" data-tenant-id="'+escapeHTML(item.tenantId)+'" data-sub-action="expire">'+t("Bloquear","Zablokuj","Block")+'</button>'+
   '</div>'
  ];
 });

 const filterBtn=(id,label,count,isDanger=false)=>
  '<button type="button" class="admin-filter-pill'+(adminFilter===id?' is-active':'')+(isDanger&&count>0?' is-danger':'')+'" data-action="admin-filter" data-filter="'+id+'">'+label+' <span>'+count+'</span></button>';

 const adminToolbar=
  '<div class="admin-toolbar">'+
   '<div class="admin-filter-pills">'+
    filterBtn("all",t("Todos","Wszystkie","All"),rawList.length)+
    filterBtn("blocked",t("Bloqueados","Zablokowane","Blocked"),blockedCount,true)+
    filterBtn("review",t("Em revisão","Do sprawdzenia","Pending review"),reviewCount)+
    filterBtn("trialing",t("Teste","Próbne","Trial"),trialCount)+
    filterBtn("active",t("Ativos","Aktywne","Active"),activeCount)+
   '</div>'+
   '<div class="admin-sort-controls">'+
    '<input type="search" id="adminSearchInput" class="search-input" placeholder="'+t("Buscar empresa ou slug...","Szukaj firmy...","Search clinic or slug...")+'" value="'+escapeHTML(state.adminSearch||"")+'">'+
    '<label class="filter-label">'+t("Ordenar","Sortuj","Sort")+' <select id="adminSortSelect">'+
     '<option value="blocked_first"'+(adminSort==="blocked_first"?' selected':'')+'>'+t("Bloqueados primeiro","Zablokowane najpierw","Blocked first")+'</option>'+
     '<option value="review_first"'+(adminSort==="review_first"?' selected':'')+'>'+t("Em revisão primeiro","Zgłoszone najpierw","Pending review first")+'</option>'+
     '<option value="trial_first"'+(adminSort==="trial_first"?' selected':'')+'>'+t("Teste primeiro","Próbne najpierw","Trial first")+'</option>'+
     '<option value="active_first"'+(adminSort==="active_first"?' selected':'')+'>'+t("Ativos primeiro","Aktywne najpierw","Active first")+'</option>'+
     '<option value="name_asc"'+(adminSort==="name_asc"?' selected':'')+'>'+t("Nome (A–Z)","Nazwa (A–Z)","Name (A–Z)")+'</option>'+
    '</select></label>'+
   '</div>'+
  '</div>';

 return heading(t("Assinaturas e liberações (Pix & BLIK)","Subskrypcje i aktywacje (Pix & BLIK)","Subscriptions & access (Admin)"),t("Painel exclusivo do administrador · 🇧🇷 Pix 34776327880 · 🇵🇱 BLIK 786 847 620.","Panel administratora platformy · 🇧🇷 Pix 34776327880 · 🇵🇱 BLIK 786 847 620.","Platform admin panel · Pix, BLIK & Stripe access control."))+
  '<div class="stats-grid">'+
   '<div class="stat-card"><div class="stat-top">'+t("🇧🇷 Oferta R$ 20 (Pix)","🇧🇷 Oferta R$ 20 (Pix)","🇧🇷 R$ 20 Offer (Pix)")+'</div><div class="stat-value">'+escapeHTML((s.founderSlotsUsed||0)+" / "+(s.founderSlotsMax||10))+'</div><div class="stat-foot">'+escapeHTML((s.founderSlotsRemaining??10)+t(" vagas livres"," wolnych miejsc"," slots left"))+'</div></div>'+
   '<div class="stat-card"><div class="stat-top">'+t("🇵🇱 Oferta 20 PLN (BLIK)","🇵🇱 Oferta 20 PLN (BLIK)","🇵🇱 20 PLN Offer (BLIK)")+'</div><div class="stat-value">'+escapeHTML((s.founderSlotsUsedPl||0)+" / "+(s.founderSlotsMaxPl||10))+'</div><div class="stat-foot">'+escapeHTML((s.founderSlotsRemainingPl??10)+t(" vagas livres"," wolnych miejsc"," slots left"))+'</div></div>'+
   '<div class="stat-card"><div class="stat-top">'+t("Pagamentos em revisão","Zgłoszone płatności","Pending review")+'</div><div class="stat-value">'+escapeHTML(s.pendingPixReview||0)+'</div><div class="stat-foot">'+t("Prioridade de liberação","Oczekuje na aktywację","Awaiting approval")+'</div></div>'+
   '<div class="stat-card"><div class="stat-top">'+t("Total de empresas","Wszystkie firmy","Total workspaces")+'</div><div class="stat-value">'+escapeHTML(s.totalTenants||0)+'</div><div class="stat-foot">'+escapeHTML((s.trialingCount||0)+t(" teste · "," próbnych · "," trial · ")+(s.activePaidCount||0)+t(" pagas · "," płatnych · "," paid · ")+(s.expiredCount||0)+t(" bloq."," zablok."," blocked"))+'</div></div>'+
  '</div>'+
  adminToolbar+
  table([t("EMPRESA","FIRMA","WORKSPACE"),t("ESTADO","STATUS","STATUS"),t("VALIDADE","WAŻNOŚĆ","VALID UNTIL"),t("PAGAMENTO","PŁATNOŚĆ","PAYMENT"),t("AÇÕES","AKCJE","ACTIONS")],rows);
}
function heading(title,sub,action=""){return `<div class="page-heading"><div><div class="eyebrow">${escapeHTML(activeWorkspaceName)}</div><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;}
function table(headers,rows){return `<div class="panel table-wrap"><table class="data-table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.length?rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join(""):`<tr><td colspan="${headers.length}" class="empty-state">Nenhum registo encontrado.</td></tr>`}</tbody></table></div>`;}
function overview(){return heading("Olá, Administrador 👋","Aqui está o resumo da sua operação.",'<button class="primary-btn" data-action="new-appointment">＋ Novo agendamento</button>')+`
<div class="stats-grid"><div class="stat-card"><div class="stat-top">Agendamentos na demonstração</div><div class="stat-value">${state.appointments.length}</div><div class="stat-foot">Registos fictícios desta sessão</div></div><div class="stat-card"><div class="stat-top">Profissionais</div><div class="stat-value">${state.professionals.length}</div><div class="stat-foot">Equipa de demonstração</div></div><div class="stat-card"><div class="stat-top">Serviços</div><div class="stat-value">${state.services.length}</div><div class="stat-foot">Com duração configurada</div></div><div class="stat-card"><div class="stat-top">Horário de funcionamento</div><div class="stat-value">09–18h</div><div class="stat-foot">Segunda a sexta · sábado até 14h</div></div></div>
<div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h2>Próximos agendamentos</h2><p>Registos locais da demonstração</p></div><button class="text-link" data-view="calendar">Ver agenda →</button></div><div class="appointment-list">${state.appointments.slice().sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,5).map(a=>`<div class="appointment"><span class="time">${escapeHTML(a.time)}</span><span class="client-avatar">${escapeHTML(a.name.split(" ").map(x=>x[0]).slice(0,2).join(""))}</span><span class="client-info"><strong>${escapeHTML(a.name)}</strong><small>${escapeHTML(a.service)} · ${escapeHTML(a.professional)}</small></span><span class="status">${escapeHTML(a.status)}</span></div>`).join("")}</div></section><section class="panel"><div class="panel-heading"><div><h2>Regras da agenda</h2><p>Configuração de demonstração</p></div></div><div class="schedule-rules"><p><strong>Seg–Sex</strong><span>09:00–18:00</span></p><p><strong>Intervalo</strong><span>12:00–13:00</span></p><p><strong>Sábado</strong><span>09:00–14:00</span></p><p><strong>Domingo</strong><span>Fechado</span></p></div></section></div><section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>Férias, folgas e ausências</h2><p>Bloqueie a agenda de um profissional por uma data ou intervalo.</p></div></div><form id="professionalExceptionForm" class="exception-form"><label>Profissional <select name="professional">${state.professionals.map(p=>`<option>${escapeHTML(p[0])}</option>`).join("")}</select></label><label>De <input type="date" name="date" required></label><label>Até <input type="date" name="endDate"></label><label>Motivo <input name="label" maxlength="60" placeholder="Ex.: Férias / folga" required></label><button class="secondary-btn" type="submit">Adicionar ausência</button></form>${state.professionalExceptions.map((x,i)=>`<div class="setting-row"><div><strong>${escapeHTML(x.professional)} · ${escapeHTML(x.date.split("-").reverse().join("/"))}${x.endDate&&x.endDate!==x.date?" até "+escapeHTML(x.endDate.split("-").reverse().join("/")):""}</strong><small>${escapeHTML(x.label)}</small></div><button class="secondary-btn" data-action="remove-prof-exception" data-index="${i}">Remover</button></div>`).join("")||'<p class="empty-state">Nenhuma ausência individual cadastrada.</p>'}</section><div class="demo-banner">ⓘ Demonstração local: dados fictícios guardados apenas neste navegador. Não são reservas reais nem ficam sincronizados entre dispositivos.</div>`;}
function calendar(){const scheduleData=workspaceAdapter.getSchedule(),agenda=workspaceAdapter.getAgenda();const anchor=addDays(isoDate(today),state.weekOffset*7),dates=availability.weekDates(anchor),labels=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"],fmt=d=>new Date(d+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"});const people=state.professionals.map(p=>p[0]),filter=state.calendarProfessional;const columns=dates.map((date,i)=>{const day=new Date(date+"T12:00:00").getDay(),hours=scheduleData.companySchedule[day]?.[0],items=agenda.filter(a=>a.date===date&&(filter==="Todos"||a.professional===filter)),blocked=scheduleData.blocks.filter(b=>b.date===date&&(filter==="Todos"||!b.professional||b.professional===filter));return `<div class="week-day ${!hours?"closed":""}"><div class="week-day-head"><strong>${labels[i]}</strong><span>${fmt(date)}</span></div>${!hours?'<div class="day-closed">Fechado</div>':`<div class="day-hours">${hours.start} – ${hours.end}</div>${items.length?items.sort((a,b)=>a.time.localeCompare(b.time)).map(a=>`<div class="calendar-event ${a.status==="Pendente"?"event-pending":""}"><strong>${escapeHTML(a.time)} · ${escapeHTML(a.name)}</strong><small>${escapeHTML(a.service)}<br>${escapeHTML(a.professional)} · ${a.duration} min</small></div>`).join(""):'<div class="day-empty">Sem reservas</div>'}${blocked.map(b=>`<div class="calendar-block"><strong>${escapeHTML(b.start)}–${escapeHTML(b.end)}</strong><small>${escapeHTML(b.label)}</small></div>`).join("")}`}</div>`;}).join("");return heading("Agenda semanal","Visualize horários, reservas e bloqueios da equipa.",'<button class="primary-btn" data-action="new-appointment">＋ Novo agendamento</button>')+`<div class="calendar-toolbar"><div class="toolbar"><button class="secondary-btn" data-action="week-prev">← Anterior</button><button class="secondary-btn" data-action="week-current">Esta semana</button><button class="secondary-btn" data-action="week-next">Próxima →</button></div><label class="filter-label">Profissional <select id="calendarProfessional"><option>Todos</option>${people.map(p=>`<option ${p===filter?"selected":""}>${escapeHTML(p)}</option>`).join("")}</select></label></div><div class="week-grid">${columns}</div><div class="schedule-legend"><span><i></i> Confirmado</span><span><i class="pending-dot"></i> Pendente</span><span><i class="blocked-dot"></i> Bloqueio</span></div><div class="demo-banner">Os horários são calculados com base no funcionamento, intervalos, duração, bloqueios e reservas. Alterações ficam guardadas apenas neste navegador.</div>`;}
function appointments(){const rows=workspaceAdapter.getAgenda().filter(a=>(a.name+" "+a.service+" "+a.professional).toLowerCase().includes(state.query.toLowerCase())).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).map(a=>[`<strong>${escapeHTML(a.date.split("-").reverse().join("/"))} ${escapeHTML(a.time)}</strong>`,escapeHTML(a.name),escapeHTML(a.service),escapeHTML(a.professional),`<span class="status ${a.status==="Pendente"?"pending":""}">${escapeHTML(a.status)}</span>`]);return heading("Agendamentos","Acompanhe e organize os horários da sua equipa.",'<button class="primary-btn" data-action="new-appointment">＋ Novo agendamento</button>')+`<div class="toolbar"><input class="search-input" id="search" placeholder="Pesquisar cliente ou serviço..." value="${escapeHTML(state.query)}"><button class="secondary-btn" data-view="calendar">Abrir agenda semanal</button></div>${table(["DATA / HORÁRIO","CLIENTE","SERVIÇO","PROFISSIONAL","ESTADO"],rows)}`;}
function professionals(){const catalog=workspaceAdapter.getCatalog();return heading("Profissionais","Gerencie os membros da equipa e a disponibilidade.")+table(["PROFISSIONAL","FUNÇÃO","AGENDA","ESTADO"],catalog.professionals.map(p=>[`<strong>${escapeHTML(p[0])}</strong>`,escapeHTML(p[1]),escapeHTML(p[2]),`<span class="status">${escapeHTML(p[3])}</span>`]));}
function services(){const catalog=workspaceAdapter.getCatalog();return heading("Serviços","Duração usada para calcular os horários disponíveis.")+table(["SERVIÇO","DURAÇÃO","PREÇO","ESTADO"],catalog.services.map(s=>[`<strong>${escapeHTML(s[0])}</strong>`,s[1]+" min",`<span class="service-price">${escapeHTML(s[2])}</span>`,`<span class="status">${escapeHTML(s[3])}</span>`]));}
function clients(){return heading("Clientes","Consulte a base de clientes de demonstração.")+`<div class="toolbar"><input class="search-input" id="search" placeholder="Pesquisar clientes..." value="${escapeHTML(state.query)}"></div>`+table(["CLIENTE","TELEFONE","HISTÓRICO"],state.clients.filter(c=>c.join(" ").toLowerCase().includes(state.query.toLowerCase())).map(c=>[`<strong>${escapeHTML(c[0])}</strong>`,escapeHTML(c[1]),escapeHTML(c[2])]));}
function publicPage(){return heading("Página de reservas","O endereço público ainda não foi publicado.")+`<section class="panel settings-card"><div class="panel-heading"><div><h2>Link público da barbearia</h2><p>Disponível após a implementação e validação do backend.</p></div><span class="status pending">Não publicado</span></div><div class="setting-row"><div><strong>Endereço da página</strong><small>Link ainda não disponível</small></div><button class="secondary-btn" disabled>Indisponível</button></div></section><div class="demo-banner">Esta demonstração não recebe nem envia reservas reais.</div>`;}
function professionalScheduleEditor(){
 const names=state.professionals.map(p=>p[0]),days=[["Segunda-feira",1],["Terça-feira",2],["Quarta-feira",3],["Quinta-feira",4],["Sexta-feira",5],["Sábado",6],["Domingo",0]],person=names[0];
 const fields=days.map(([label,d])=>{const ps=state.professionalSchedules[person]?.[d]||[],p=ps[0],q=ps[1];return '<div class="multi-period-row"><strong>'+label+'</strong><label><input type="checkbox" name="open-'+d+'" '+(p?'checked':'')+'> Trabalha</label><div class="period-fields"><span>Período 1</span><input type="time" name="start-'+d+'" value="'+(p?.start||'09:00')+'"><span>até</span><input type="time" name="end-'+d+'" value="'+(p?.end||'18:00')+'"><span>pausa</span><input type="time" name="break-start-'+d+'" value="'+(p?.breaks?.[0]?.start||'')+'"><span>até</span><input type="time" name="break-end-'+d+'" value="'+(p?.breaks?.[0]?.end||'')+'"></div><div class="period-fields"><span>Período 2</span><input type="time" name="start2-'+d+'" value="'+(q?.start||'')+'"><span>até</span><input type="time" name="end2-'+d+'" value="'+(q?.end||'')+'"></div></div>';}).join('');
 return '<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>Horários individuais</h2><p>Configure até dois períodos de trabalho por dia para cada profissional.</p></div></div><form id="professionalScheduleForm"><label class="schedule-person-label">Profissional <select name="professional">'+names.map(n=>'<option>'+escapeHTML(n)+'</option>').join('')+'</select></label>'+fields+'<div class="schedule-form-footer"><small>Os períodos devem estar dentro do horário da empresa e não podem sobrepor-se.</small><button class="primary-btn" type="submit">Guardar horário do profissional</button></div></form><div class="professional-schedule-summary">'+names.map(n=>'<div class="professional-schedule-row"><strong>'+escapeHTML(n)+'</strong><span>'+days.map(([label,d])=>label+': '+((state.professionalSchedules[n]?.[d]||[]).map(p=>p.start+'–'+p.end).join(' / ')||'Fechado')).join(' · ')+'</span></div>').join('')+'</div></section>';
}
function settings(){const days=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];return heading("Horários e funcionamento","Configure os horários da empresa e a disponibilidade individual da equipa.")+`<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>Funcionamento da empresa</h2><p>O horário da empresa é o limite máximo para qualquer reserva.</p></div><span class="status">Editável</span></div><form id="companyScheduleForm">${days.map((d,i)=>{const ps=state.companySchedule[i]||[],p=ps[0],q=ps[1];return `<div class="multi-period-row"><strong>${d}</strong><label><input type="checkbox" name="open-${i}" ${p?"checked":""}> Aberto</label><div class="period-fields"><span>Período 1</span><input type="time" name="start-${i}" value="${p?.start||"09:00"}"><span>até</span><input type="time" name="end-${i}" value="${p?.end||"18:00"}"><span>pausa</span><input type="time" name="break-start-${i}" value="${p?.breaks?.[0]?.start||""}"><span>até</span><input type="time" name="break-end-${i}" value="${p?.breaks?.[0]?.end||""}"></div><div class="period-fields"><span>Período 2</span><input type="time" name="start2-${i}" value="${q?.start||""}"><span>até</span><input type="time" name="end2-${i}" value="${q?.end||""}"></div></div>`}).join("")}<div class="schedule-form-footer"><small>Desmarque o dia para fechar a empresa. O intervalo é opcional.</small><button class="primary-btn" type="submit">Guardar horário da empresa</button></div></form></section>'+professionalScheduleEditor()+'<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>Feriados e exceções</h2><p>Datas em que a empresa estará fechada.</p></div></div><form id="exceptionForm" class="exception-form"><label>Data <input type="date" name="date" required></label><label>Motivo <input name="label" maxlength="60" placeholder="Ex.: Feriado / férias coletivas" required></label><button class="secondary-btn" type="submit">Adicionar dia fechado</button></form>${state.exceptions.map((x,i)=>`<div class="setting-row"><div><strong>${escapeHTML(x.date.split("-").reverse().join("/"))}</strong><small>${escapeHTML(x.label)}</small></div><button class="secondary-btn" data-action="remove-exception" data-index="${i}">Remover</button></div>`).join("")||'<p class="empty-state">Nenhuma exceção cadastrada.</p>'}</section><div class="demo-banner">Configurações guardadas localmente neste navegador. Ainda não são enviadas ao Google Sheets nem sincronizadas com outros dispositivos.</div>`}
function initialsFrom(name,email){
 const source=String(name||"").trim()||String(email||"").split("@")[0]||"AS";
 const parts=source.split(/[\s._-]+/).filter(Boolean);
 if(parts.length>=2)return (parts[0][0]+parts[1][0]).toUpperCase();
 return source.slice(0,2).toUpperCase();
}
function syncAccountUI({name,email,workspaceName:wsName,workspaceRole:wsRole,tenantId="",canManageWorkspace=false,canChangeName=true,nameChangeNextAllowedAt=null,nameChangeDaysRemaining=0,isPlatformAdmin=false,onRenameWorkspace=null,authenticated=false}={}){
 const displayName=String(name||"").trim()||(authenticated?(email||"Utilizador"):"Administrador");
 const displayEmail=String(email||"").trim()||(authenticated?"Conta autenticada":"Conta de demonstração");
 const initials=initialsFrom(name,email);
 const profile=document.querySelector(".profile");
 if(profile){
  const avatar=profile.querySelector(".profile-avatar");
  const strong=profile.querySelector("strong");
  const small=profile.querySelector("small");
  if(avatar)avatar.textContent=initials;
  if(strong)strong.textContent=displayName;
  if(small)small.textContent=displayEmail;
 }
 const topAvatar=document.getElementById("topAccountButton")||document.querySelector(".top-avatar");
 if(topAvatar)topAvatar.textContent=initials;
 window.BookingDashboardControls?.setAccountContext?.({
  name:displayName,
  email:displayEmail,
  initials,
  workspaceName:wsName||activeWorkspaceName,
  workspaceRole:wsRole||workspaceRole?.textContent||"",
  tenantId,
  canManageWorkspace,
  canChangeName,
  nameChangeNextAllowedAt,
  nameChangeDaysRemaining,
  isPlatformAdmin,
  onRenameWorkspace,
  authenticated
 });
}
function updateAppointmentsBadge(count){
 const badge=document.querySelector('.nav-item[data-view="appointments"] i');
 if(!badge)return;
 const n=Number(count);
 if(!Number.isFinite(n)||n<=0){
  badge.style.display="none";
  badge.textContent="0";
 }else{
  badge.style.display="inline-block";
  badge.textContent=String(n);
 }
}
function renderFirebaseView(){
 const version=++firebaseLoadVersion,tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
 const activeTenant=(firebaseWorkspaceSession?.tenants||[]).find(t=>t.tenantId===tenantId)||null;
 if(state.view==="platform-admin"){
  document.getElementById("breadcrumbTitle").textContent=getViewTitles()["platform-admin"];
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view==="platform-admin"));
  content.innerHTML=heading("A carregar assinaturas...","A consultar todas as empresas da plataforma.")+'<div class="panel settings-card">A carregar painel administrativo...</div>';
  (async()=>{
   try{
    const adminData=await firebaseWorkspaceAdapter.adminListTenants();
    if(version!==firebaseLoadVersion)return;
    content.innerHTML=renderPlatformAdminHtml(adminData);
   }catch(error){
    if(version!==firebaseLoadVersion)return;
    content.innerHTML=heading("Acesso restrito","Não foi possível carregar o painel de assinaturas.")+'<div class="panel settings-card">'+escapeHTML(error.message||"Acesso negado.")+'</div>';
   }
  })();
  return;
 }
 if(activeTenant&&activeTenant.accessAllowed===false&&state.view!=="billing"){
  state.view="billing";
 }
 document.getElementById("breadcrumbTitle").textContent=getViewTitles()[state.view]||t("Visão geral","Przegląd","Overview");
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===state.view));
 if(!tenantId){content.innerHTML=heading("Selecione uma empresa","Escolha um espaço de trabalho para carregar os dados.")+'<div class="panel settings-card">Esta conta tem mais de uma empresa. Selecione uma no menu lateral.</div>';return;}
 if(state.view==="billing"){
  content.innerHTML=heading(t("A carregar plano e Pix...","Ładowanie planu i danych BLIK..."),t("A gerar dados de pagamento e estado da assinatura.","Pobieranie statusu subskrypcji i danych płatności."))+'<div class="panel settings-card">'+t("A consultar informações de assinatura...","Trwa ładowanie danych subskrypcji...")+'</div>';
  (async()=>{
   try{
    const billingData=await firebaseWorkspaceAdapter.getBillingStatus({tenantId});
    if(version!==firebaseLoadVersion)return;
    content.innerHTML=renderBillingViewHtml(billingData);
   }catch(error){
    if(version!==firebaseLoadVersion)return;
    const isPerm=error?.code==="permission-denied"||error?.status===403;
    content.innerHTML=heading(t("Plano e Pix","Plan i BLIK"),isPerm?t("Acesso restrito ao proprietário ou administrador.","Dostęp tylko dla właściciela lub administratora."):t("Não foi possível carregar os dados da assinatura.","Nie udało się załadować danych subskrypcji."))+
     '<div class="panel settings-card">'+(isPerm?t("Peça ao proprietário ou administrador da empresa para concluir a renovação via Pix (chave 34776327880).","Poproś właściciela lub administratora firmy o opłacenie dostępu przelewem BLIK na numer 786 847 620."):escapeHTML(error.message||t("Erro ao consultar assinatura.","Błąd pobierania danych subskrypcji.")))+'</div>';
   }
  })();
  return;
 }
 content.innerHTML=heading(t("Carregando...","Ładowanie...","Loading..."),t("Aguarde um instante.","Proszę czekać.","Please wait a moment."))+'<div class="panel settings-card">'+t("Carregando as informações, aguarde...","Ładowanie informacji, proszę czekać...","Loading your information, please wait...")+'</div>';
 (async()=>{
  try{
   const [catalog,agendaResult,scheduleSettings,notifSettings,waitlistResult,intakeResult]=await Promise.all([
    firebaseCatalog?Promise.resolve(firebaseCatalog):firebaseWorkspaceAdapter.getCatalog({tenantId}),
    firebaseWorkspaceAdapter.getAgenda({tenantId,startAtMs:Date.now()-7*86400000,endAtMs:Date.now()+24*86400000}),
    (state.view==="settings"||state.view==="calendar")?firebaseWorkspaceAdapter.getScheduleSettings({tenantId}).catch(()=>null):Promise.resolve(null),
    state.view==="settings"?firebaseWorkspaceAdapter.getNotificationSettings({tenantId}).catch(()=>null):Promise.resolve(null),
    state.view==="settings"?firebaseWorkspaceAdapter.getTenantWaitlist({tenantId}).catch(()=>({entries:[]})):Promise.resolve({entries:[]}),
    state.view==="settings"?firebaseWorkspaceAdapter.getIntakeSettings({tenantId}).catch(()=>null):Promise.resolve(null)
   ]);
   if(version!==firebaseLoadVersion)return;
   firebaseCatalog=catalog;
   const pros=Array.isArray(catalog.professionals)?catalog.professionals:[];
   const services=Array.isArray(catalog.services)?catalog.services:[];
   const proName=id=>pros.find(p=>p.id===id)?.name||t("Profissional","Specjalista");
   const serviceName=id=>services.find(s=>s.id===id)?.name||t("Serviço","Usługa");
   const items=Array.isArray(agendaResult.appointments)?agendaResult.appointments:[];
   firebaseAppointmentsById=new Map(items.map(a=>[a.id,{...a,serviceName:serviceName(a.serviceId),proName:proName(a.professionalId)}]));
   updateAppointmentsBadge(items.length);
   const pendingNotifications=items.filter(a=>a.status==="pending").map(a=>({
    id:"appt-pending-"+a.id,
    title:t("Agendamento pendente","Oczekująca rezerwacja"),
    message:(a.clientName||t("Cliente","Klient"))+" · "+serviceName(a.serviceId)+" ("+new Date(a.startAtMs).toLocaleString(I18N.locale,{dateStyle:"short",timeStyle:"short"})+")",
    view:"appointments",
    viewLabel:t("Agendamentos","Rezerwacje"),
    read:false
   }));
   window.BookingDashboardControls?.setNotifications?.(pendingNotifications);
   let clients=[];
   if(state.view==="clients"||state.view==="calendar"||state.view==="appointments"){
    const clientResult=await firebaseWorkspaceAdapter.getClients({tenantId}).catch(()=>({clients:[]}));
    clients=Array.isArray(clientResult.clients)?clientResult.clients:[];
   }
   const money=(minor,currency)=>Number.isSafeInteger(minor)?new Intl.NumberFormat(I18N.locale,{style:"currency",currency:currency||activeTenant?.currency||I18N.defaultCurrency}).format(minor/100):"—";
   const dateTime=a=>new Date(a.startAtMs).toLocaleString(I18N.locale,{dateStyle:"short",timeStyle:"short"});
   const statusLabel={booked:t("Reservado","Zarezerwowana","Booked"),confirmed:t("Confirmado","Potwierdzona","Confirmed"),pending:t("Pendente","Oczekująca","Pending"),cancelled:t("Cancelado","Anulowana","Cancelled"),completed:t("Concluído","Zakończona","Completed"),no_show:t("Não compareceu","Nieobecność","No-show")};
   const rowItems=items.slice().sort((a,b)=>a.startAtMs-b.startAtMs).map(a=>{
     const isTerminal=["cancelled","completed","no_show"].includes(a.status);
     const cName = a.clientName || (a.clientId?t("Cliente","Klient","Client")+" · "+a.clientId.slice(0,7):t("Cliente não identificado","Klient anonimowy","Guest client"));
     const hasIntake=(Array.isArray(a.intakeAnswers)&&a.intakeAnswers.length>0)||Boolean(a.consentAcceptedAt);
     const notesBtn='<button class="secondary-btn" style="padding:4px 8px;font-size:10px;" data-action="open-appointment-notes" data-id="'+escapeHTML(a.id)+'">'+(hasIntake?t("Ficha ✓","Ankieta ✓","Intake ✓"):t("Notas","Notatki","Notes"))+'</button>';
     const depositTag=a.depositRequired
       ?'<div style="margin-top:4px;font-size:10px;color:#916a1b;font-weight:700;">'+t("Sinal","Zadatek","Deposit")+' '+escapeHTML(a.depositPercent)+'% · '+escapeHTML(money(a.depositAmountMinor,a.currency))+'</div>'
       :'';
     const confirmBtn=a.status==="pending"
       ?'<button class="primary-btn" style="padding:4px 8px;font-size:10px;" data-action="update-appointment-status" data-id="'+escapeHTML(a.id)+'" data-status="confirmed">✓ '+t("Confirmar","Potwierdź","Confirm")+'</button> '
       :'';
     return [
       "<strong>"+escapeHTML(dateTime(a))+"</strong>",
       escapeHTML(cName),
       escapeHTML(serviceName(a.serviceId)),escapeHTML(proName(a.professionalId)),
       '<span class="status '+(a.status==="cancelled"?"cancelled":a.status==="pending"?"pending":"")+'">'+escapeHTML(statusLabel[a.status]||a.status)+'</span>'+depositTag,
       isTerminal ? notesBtn+' <small style="color:#8a94a5;">'+t("Finalizado","Zakończona","Closed")+'</small>' :
         (confirmBtn+notesBtn+' '+
          '<button class="secondary-btn" style="padding:4px 8px;font-size:10px;" data-action="update-appointment-status" data-id="'+escapeHTML(a.id)+'" data-status="completed">'+t("Concluir","Zakończ","Complete")+'</button> '+
          '<button class="secondary-btn" style="padding:4px 8px;font-size:10px;" data-action="update-appointment-status" data-id="'+escapeHTML(a.id)+'" data-status="no_show">'+t("Não compareceu","Nieobecność","No-show")+'</button> '+
          '<button class="secondary-btn" style="padding:4px 8px;font-size:10px;" data-action="cancel-firebase-appointment" data-id="'+escapeHTML(a.id)+'">'+t("Cancelar","Anuluj","Cancel")+'</button>')
     ];
   });
   const tableHtml=(headers,rows)=>'<div class="panel table-wrap"><table class="data-table"><thead><tr>'+headers.map(h=>"<th>"+h+"</th>").join("")+'</tr></thead><tbody>'+(rows.length?rows.map(r=>"<tr>"+r.map(c=>"<td>"+c+"</td>").join("")+"</tr>").join(""):'<tr><td colspan="'+headers.length+'" class="empty-state">'+t("Nenhum registo encontrado.","Brak wyników.","No records found.")+'</td></tr>')+'</tbody></table></div>';
   const isEmulator=window.BookingFirebaseRuntime?.mode==="firebase-emulator";
   const demoNotice=isEmulator
    ?'<div class="demo-banner">'+t("Ambiente local de testes ativo.","Lokalny tryb testowy aktywny.","Local test environment active.")+'</div>'
    :'<div class="demo-banner">'+t("Conectado · Seus dados estão salvos com segurança na nuvem.","Połączono · Dane firmy są bezpiecznie zapisywane w chmurze.","Connected · Your data is saved securely in the cloud.")+'</div>';
   let body="";
   if(state.view==="overview"){
    let trialBanner="";
    const isPlTenant=activeTenant?.market==="pl"||I18N.isPl;
    const isIntlTenant=activeTenant?.market==="intl"||I18N.isEn;
    if(activeTenant&&activeTenant.subscriptionStatus==="trialing"){
     const daysLeft=Number.isFinite(activeTenant.daysRemaining)?activeTenant.daysRemaining:7;
     trialBanner=isIntlTenant
      ?'<div class="trial-banner"><div><strong>Free trial active · '+daysLeft+' day'+(daysLeft===1?'':'s')+' remaining</strong><small>Choose Studio or Clinic in Plan &amp; Billing before your trial ends to keep online bookings active with 0% commission.</small></div><button type="button" class="primary-btn" data-view="billing">View plans &amp; billing →</button></div>'
      :isPlTenant
      ?'<div class="trial-banner"><div><strong>Okres próbny aktywny · pozostało '+daysLeft+' '+(daysLeft===1?'dzień':'dni')+'</strong><small>Zarezerwuj ofertę startową (10 pierwszych firm) za 20,00 zł/mies. przez BLIK na telefon (786 847 620).</small></div><button type="button" class="primary-btn" data-view="billing">Zobacz ofertę 20 PLN i BLIK →</button></div>'
      :'<div class="trial-banner"><div><strong>Teste gratuito ativo · '+daysLeft+' dia'+(daysLeft===1?'':'s')+' restante'+(daysLeft===1?'':'s')+'</strong><small>Garanta a oferta de lançamento (10 primeiros clientes) por R$ 20,00/mês via Pix antes do término.</small></div><button type="button" class="primary-btn" data-view="billing">Ver oferta R$ 20/mês e Pix →</button></div>';
    }else if(activeTenant&&activeTenant.subscriptionStatus==="active"&&Number.isFinite(activeTenant.daysRemaining)&&activeTenant.daysRemaining<=5){
     trialBanner=isIntlTenant
      ?'<div class="trial-banner"><div><strong>Renewal coming up · '+activeTenant.daysRemaining+' day'+(activeTenant.daysRemaining===1?'':'s')+' remaining</strong><small>Manage your Stripe subscription in Plan &amp; Billing to avoid interruption.</small></div><button type="button" class="secondary-btn" data-view="billing">Manage billing →</button></div>'
      :isPlTenant
      ?'<div class="trial-banner"><div><strong>Zbliża się odnowienie · pozostało '+activeTenant.daysRemaining+' '+(activeTenant.daysRemaining===1?'dzień':'dni')+'</strong><small>Przedłuż dostęp przelewem BLIK, aby panel i strona rezerwacji pozostały aktywne.</small></div><button type="button" class="secondary-btn" data-view="billing">Odnów przez BLIK →</button></div>'
      :'<div class="trial-banner"><div><strong>Renovação próxima · '+activeTenant.daysRemaining+' dia'+(activeTenant.daysRemaining===1?'':'s')+' restante'+(activeTenant.daysRemaining===1?'':'s')+'</strong><small>Renove via Pix para manter o painel e sua página pública sempre ativos.</small></div><button type="button" class="secondary-btn" data-view="billing">Renovar via Pix →</button></div>';
    }
    body=heading(t("Visão geral","Przegląd","Overview"),t("Resumo dos dados reais desta empresa.","Podsumowanie bieżącej działalności Twojej firmy.","Live summary of your clinic schedule and team."),'<button class="primary-btn" data-action="new-firebase-appointment">'+t("＋ Novo agendamento","＋ Nowa rezerwacja","＋ New appointment")+'</button>')+
     trialBanner+
     '<div class="stats-grid"><div class="stat-card"><div class="stat-top">'+t("Agendamentos no período","Rezerwacje w okresie","Bookings (31 days)")+'</div><div class="stat-value">'+items.length+'</div><div class="stat-foot">'+t("Consulta limitada a 31 dias","Zakres 31 dni","31-day rolling window")+'</div></div><div class="stat-card"><div class="stat-top">'+t("Profissionais ativos","Aktywni specjaliści","Active practitioners")+'</div><div class="stat-value">'+pros.length+'</div><div class="stat-foot">'+t("Catálogo da empresa","Zespół firmy","Clinic team")+'</div></div><div class="stat-card"><div class="stat-top">'+t("Serviços ativos","Aktywne usługi","Active services")+'</div><div class="stat-value">'+services.length+'</div><div class="stat-foot">'+t("Catálogo da empresa","Oferta firmy","Service menu")+'</div></div></div>'+
     '<div class="panel settings-card"><h2>'+t("Agendamentos recentes","Najbliższe rezerwacje","Upcoming appointments")+'</h2>'+tableHtml([t("DATA / HORÁRIO","DATA / GODZINA","DATE / TIME"),t("CLIENTE","KLIENT","CLIENT"),t("SERVIÇO","USŁUGA","SERVICE"),t("PROFISSIONAL","SPECJALISTA","PRACTITIONER"),t("ESTADO","STATUS","STATUS"),t("AÇÕES","AKCJE","ACTIONS")],rowItems.slice(0,8))+'</div>';
   }else if(state.view==="calendar"){
    const anchor=addDays(isoDate(today),state.weekOffset*7);
    const dates=availability.weekDates(anchor);
    const labels=I18N.isPl?["Pon","Wt","Śr","Czw","Pt","Sob","Nd"]:I18N.isEn?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
    const fmt=d=>new Date(d+"T12:00:00").toLocaleDateString(I18N.locale,{day:"2-digit",month:"2-digit"});
    const people=pros.map(p=>p.name);
    const filter=state.calendarProfessional;
    const companySched=scheduleSettings?.companySchedule||{};
    const blocks=scheduleSettings?.blocks||[];
    const exceptions=scheduleSettings?.exceptions||[];

    const columns=dates.map((date,i)=>{
      const day=new Date(date+"T12:00:00").getDay();
      const hours=companySched[day]?.[0];
      const isClosedException=exceptions.some(x=>x.date===date);
      const isClosed=!hours||isClosedException;
      const dayAppts=items.filter(a=>{
        const dStr=isoDate(new Date(a.startAtMs));
        const pMatch=filter==="Todos"||proName(a.professionalId)===filter;
        return dStr===date&&pMatch;
      });
      const dayBlocks=blocks.filter(b=>{
        const pMatch=filter==="Todos"||!b.professionalId||pros.find(p=>p.id===b.professionalId)?.name===filter;
        return b.date===date&&pMatch;
      });

      return '<div class="week-day '+(isClosed?"closed":"")+'">'+
        '<div class="week-day-head"><strong>'+labels[i]+'</strong><span>'+fmt(date)+'</span></div>'+
        (isClosed?'<div class="day-closed">'+(isClosedException?t("Fechado (exceção)","Zamknięte (wyjątek)"):t("Fechado","Zamknięte"))+'</div>':
          '<div class="day-hours">'+hours.start+' – '+hours.end+'</div>'+
          (dayAppts.length?dayAppts.sort((a,b)=>a.startAtMs-b.startAtMs).map(a=>{
            const timeStr=new Date(a.startAtMs).toLocaleTimeString(I18N.locale,{hour:"2-digit",minute:"2-digit"});
            const sName=serviceName(a.serviceId);
            const pName=proName(a.professionalId);
            const cName=a.clientName||t("Cliente","Klient");
            return '<div class="calendar-event '+(a.status==="pending"?"event-pending":"")+'">'+
              '<strong>'+escapeHTML(timeStr)+' · '+escapeHTML(cName)+'</strong>'+
              '<small>'+escapeHTML(sName)+'<br>'+escapeHTML(pName)+' · '+escapeHTML(statusLabel[a.status]||a.status)+'</small>'+
              '<div style="margin-top:4px;display:flex;gap:4px;">'+
                (!["cancelled","completed","no_show"].includes(a.status)?
                  '<button class="secondary-btn" style="padding:2px 5px;font-size:8px;" data-action="update-appointment-status" data-id="'+escapeHTML(a.id)+'" data-status="completed">✓</button>'+
                  '<button class="secondary-btn" style="padding:2px 5px;font-size:8px;" data-action="cancel-firebase-appointment" data-id="'+escapeHTML(a.id)+'">✕</button>':
                  '') +
              '</div></div>';
          }).join(""): '<div class="day-empty">'+t("Sem reservas","Brak rezerwacji")+'</div>')+
          dayBlocks.map(b=>'<div class="calendar-block"><strong>'+escapeHTML(b.start)+'–'+escapeHTML(b.end)+'</strong><small>'+escapeHTML(b.reason||t("Bloqueio","Blokada"))+'</small></div>').join('')
        )+
      '</div>';
    }).join("");

    body=heading(t("Agenda semanal","Grafik tygodniowy","Weekly calendar"),t("Visualize horários, reservas e bloqueios da equipa.","Przeglądaj godziny pracy, rezerwacje i blokady zespołu.","View clinic hours, bookings, and time blocks."),'<button class="primary-btn" data-action="new-firebase-appointment">'+t("＋ Novo agendamento","＋ Nowa rezerwacja","＋ New appointment")+'</button>')+
      '<div class="calendar-toolbar"><div class="toolbar">'+
      '<button class="secondary-btn" data-action="week-prev">'+t("← Anterior","← Poprzedni","← Previous")+'</button>'+
      '<button class="secondary-btn" data-action="week-current">'+t("Esta semana","Ten tydzień","This week")+'</button>'+
      '<button class="secondary-btn" data-action="week-next">'+t("Próxima →","Następny →","Next →")+'</button>'+
      '</div><label class="filter-label">'+t("Profissional","Specjalista","Practitioner")+' <select id="calendarProfessional"><option value="Todos">'+t("Todos","Wszyscy","All")+'</option>'+
      people.map(p=>'<option '+(p===filter?"selected":"")+'>'+escapeHTML(p)+'</option>').join("")+
      '</select></label></div><div class="week-grid">'+columns+'</div>'+
      '<div class="schedule-legend"><span><i></i> '+t("Confirmado","Potwierdzona","Confirmed")+'</span><span><i class="pending-dot"></i> '+t("Pendente","Oczekująca","Pending")+'</span><span><i class="blocked-dot"></i> '+t("Bloqueio","Blokada","Blocked")+'</span></div>';
   }else if(state.view==="appointments"){
    body=heading(t("Agendamentos","Rezerwacje","Appointments"),t("Registos devolvidos pelo backend da empresa.","Lista wszystkich rezerwacji Twojej firmy.","Manage appointments, intake forms, and session notes."),'<button class="primary-btn" data-action="new-firebase-appointment">'+t("＋ Novo agendamento","＋ Nowa rezerwacja","＋ New appointment")+'</button>')+
     '<div class="toolbar"><input class="search-input" id="search" placeholder="'+t("Pesquisar serviço ou profissional...","Szukaj klienta, usługi lub specjalisty...","Search client, service, or practitioner...")+'" value="'+escapeHTML(state.query)+'"></div>'+
     tableHtml([t("DATA / HORÁRIO","DATA / GODZINA","DATE / TIME"),t("CLIENTE","KLIENT","CLIENT"),t("SERVIÇO","USŁUGA","SERVICE"),t("PROFISSIONAL","SPECJALISTA","PRACTITIONER"),t("ESTADO","STATUS","STATUS"),t("AÇÕES","AKCJE","ACTIONS")],rowItems.filter(r=>r.join(" ").toLowerCase().includes(state.query.toLowerCase())));
   }else if(state.view==="professionals"){
    body=heading(t("Profissionais","Specjaliści","Practitioners"),t("Cadastre, edite ou desative membros da equipa.","Dodawaj, edytuj lub dezaktywuj członków zespołu.","Add, edit, or deactivate practitioners in your clinic."))+
     '<div class="panel settings-card"><form id="firebaseProfessionalForm" class="form-grid"><input type="hidden" name="itemId"><label>'+t("Nome","Imię i nazwisko","Name")+'<input name="name" required minlength="2" maxlength="100"></label><label>'+t("Bio / especialidade (opcional)","Bio / specjalizacja (opcjonalnie)","Bio / specialty (optional)")+'<input name="bio" maxlength="120" placeholder="'+t("Ex.: Especialista em cortes clássicos e barba","Np. Specjalista od strzyżeń i brody","e.g. Sports physiotherapist · 8 yrs exp.")+'"></label><label>'+t("Cor","Kolor","Calendar color")+'<input name="color" type="color" value="#6366f1"></label><button class="primary-btn" type="submit">'+t("Guardar profissional","Zapisz specjalistę","Save practitioner")+'</button><button class="secondary-btn" type="button" data-action="clear-catalog-form">'+t("Limpar","Wyczyść","Clear")+'</button></form></div>'+
     tableHtml([t("PROFISSIONAL","SPECJALISTA","PRACTITIONER"),t("BIO / ESPECIALIDADE","BIO / SPECJALIZACJA","BIO / SPECIALTY"),t("ESTADO","STATUS","STATUS"),t("AÇÕES","AKCJE","ACTIONS")],pros.map(p=>["<strong>"+escapeHTML(p.name)+"</strong>",escapeHTML(p.bio||"—"),'<span class="status">'+escapeHTML(p.status==="active"?t("Ativo","Aktywny","Active"):(p.status||t("Ativo","Aktywny","Active")))+'</span>','<button class="secondary-btn" data-action="edit-catalog" data-kind="professional" data-id="'+escapeHTML(p.id)+'" data-name="'+escapeHTML(p.name)+'" data-bio="'+escapeHTML(p.bio||"")+'" data-color="'+escapeHTML(p.color||"#6366f1")+'">'+t("Editar","Edytuj","Edit")+'</button> <button class="secondary-btn" data-action="deactivate-catalog" data-kind="professional" data-id="'+escapeHTML(p.id)+'">'+t("Desativar","Dezaktywuj","Deactivate")+'</button>']));
   }else if(state.view==="services"){
    const defCur=activeTenant?.currency||I18N.defaultCurrency||"PLN";
    body=heading(t("Serviços","Usługi","Services"),t("Cadastre preços e duração, edite ou desative serviços.","Dodawaj ceny i czas trwania usług, edytuj lub dezaktywuj.","Manage treatment types, durations, and fees."))+
     '<div class="panel settings-card"><form id="firebaseServiceForm" class="form-grid"><input type="hidden" name="itemId"><label>'+t("Nome","Nazwa usługi","Service name")+'<input name="name" required minlength="2" maxlength="100"></label><label>'+t("Duração (minutos)","Czas trwania (minuty)","Duration (minutes)")+'<input name="durationMinutes" type="number" min="5" max="480" step="5" value="30" required></label><label>'+t("Preço (unidades mínimas)","Cena (w groszach)","Price (minor units / cents)")+'<input name="priceMinor" type="number" min="0" step="1" value="5000" required></label><label>'+t("Moeda","Waluta","Currency")+'<input name="currency" value="'+escapeHTML(defCur)+'" minlength="3" maxlength="3" required></label><button class="primary-btn" type="submit">'+t("Guardar serviço","Zapisz usługę","Save service")+'</button><button class="secondary-btn" type="button" data-action="clear-catalog-form">'+t("Limpar","Wyczyść","Clear")+'</button></form><small>'+t("Exemplo: 5000 = 50,00 "+defCur+".","Przykład: 5000 = 50,00 "+defCur+".","Example: 5000 = 50.00 "+defCur+".")+'</small></div>'+
     tableHtml([t("SERVIÇO","USŁUGA","SERVICE"),t("DURAÇÃO","CZAS","DURATION"),t("PREÇO","CENA","PRICE"),t("ESTADO","STATUS","STATUS"),t("AÇÕES","AKCJE","ACTIONS")],services.map(s=>["<strong>"+escapeHTML(s.name)+"</strong>",(s.durationMinutes??"—")+" min",escapeHTML(money(s.priceMinor,s.currency)),'<span class="status">'+escapeHTML(s.status==="active"?t("Ativo","Aktywna","Active"):(s.status||t("Ativo","Aktywna","Active")))+'</span>','<button class="secondary-btn" data-action="edit-catalog" data-kind="service" data-id="'+escapeHTML(s.id)+'" data-name="'+escapeHTML(s.name)+'" data-duration="'+escapeHTML(s.durationMinutes)+'" data-price="'+escapeHTML(s.priceMinor)+'" data-currency="'+escapeHTML(s.currency||defCur)+'">'+t("Editar","Edytuj","Edit")+'</button> <button class="secondary-btn" data-action="deactivate-catalog" data-kind="service" data-id="'+escapeHTML(s.id)+'">'+t("Desativar","Dezaktywuj","Deactivate")+'</button>']));
   }else if(state.view==="clients"){
    body=heading(t("Clientes","Klienci","Clients"),t("Dados de contacto privados da empresa, disponíveis apenas a membros autenticados.","Prywatna baza klientów Twojej firmy, widoczna wyłącznie dla zalogowanego zespołu.","Private client directory visible only to authenticated clinic staff."))+
     '<div class="panel settings-card"><form id="firebaseClientForm" class="form-grid"><input type="hidden" name="clientId"><label>'+t("Nome","Imię i nazwisko","Name")+'<input name="name" required minlength="2" maxlength="100"></label><label>'+t("Telefone","Telefon","Phone")+'<input name="phone" type="tel" maxlength="30"></label><label>E-mail<input name="email" type="email" maxlength="254"></label><label>'+t("Notas","Notatki","Notes")+'<textarea name="notes" maxlength="300"></textarea></label><button class="primary-btn" type="submit">'+t("Guardar cliente","Zapisz klienta","Save client")+'</button><button class="secondary-btn" type="button" data-action="clear-client-form">'+t("Limpar","Wyczyść","Clear")+'</button></form></div>'+
     '<div class="toolbar"><input class="search-input" id="search" placeholder="'+t("Pesquisar nome ou contacto...","Szukaj po nazwisku, telefonie lub e-mailu...","Search name or contact...")+'" value="'+escapeHTML(state.query)+'"></div>'+
     tableHtml([t("CLIENTE","KLIENT","CLIENT"),t("TELEFONE","TELEFON","PHONE"),"E-MAIL",t("NOTAS","NOTATKI","NOTES"),t("AÇÕES","AKCJE","ACTIONS")],clients.filter(x=>(x.name+" "+x.phone+" "+x.email).toLowerCase().includes(state.query.toLowerCase())).map(x=>["<strong>"+escapeHTML(x.name)+"</strong>",escapeHTML(x.phone||"—"),escapeHTML(x.email||"—"),escapeHTML(x.notes||"—"),'<button class="secondary-btn" data-action="edit-client" data-id="'+escapeHTML(x.id)+'" data-name="'+escapeHTML(x.name)+'" data-phone="'+escapeHTML(x.phone||"")+'" data-email="'+escapeHTML(x.email||"")+'" data-notes="'+escapeHTML(x.notes||"")+'">'+t("Editar","Edytuj","Edit")+'</button> <button class="secondary-btn" data-action="deactivate-client" data-id="'+escapeHTML(x.id)+'">'+t("Desativar","Dezaktywuj","Deactivate")+'</button>']));
   }else if(state.view==="team"){
    if(window.BookingTeam?.configureLive){
      window.BookingTeam.configureLive({ workspaceAdapter: firebaseWorkspaceAdapter, tenantId });
      body=window.BookingTeam.render();
      setTimeout(()=>window.BookingTeam.mount(),0);
    } else {
      body=heading(t("Equipe e acessos","Zespół i dostępy"),t("Gestão de equipa.","Zarządzanie zespołem."))+'<div class="panel settings-card">'+t("Módulo de equipa não carregado.","Moduł zespołu nie został załadowany.")+'</div>';
    }
   }else if(state.view==="settings"){
    const days=I18N.isPl?["Niedziela","Poniedziałek","Wtorek","Środa","Czwartek","Piątek","Sobota"]:I18N.isEn?["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]:["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
    const compSched=scheduleSettings?.companySchedule||{};
    const exceptions=scheduleSettings?.exceptions||[];
    const proExceptions=scheduleSettings?.professionalExceptions||[];
    const blocks=scheduleSettings?.blocks||[];
    const activeSettingsTab=["hours","exceptions","reminders","intake"].includes(state.settingsTab)?state.settingsTab:"hours";
    const openDaysCount=days.filter((_,i)=>Boolean((compSched[i]||[])[0])).length;

    const companyFormHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Funcionamento semanal da empresa","Godziny otwarcia firmy","Clinic weekly opening hours")+'</h2><p>'+t("Defina os horários padrão de atendimento e pausas. Dias desativados ficam fechados automaticamente.","Ustaw standardowe godziny pracy i przerwy. Wyłączone dni będą automatycznie zamknięte.","Set standard bookable hours and optional lunch breaks. Toggled-off days are marked closed.")+'</p></div><button type="button" class="secondary-btn" data-action="copy-mon-weekdays">'+t("Copiar Seg → Ter–Sex","Kopiuj Pon → Wt–Pt","Copy Mon → Tue–Fri")+'</button></div><form id="firebaseCompanyScheduleForm"><div class="schedule-days-list">'+
      days.map((d,i)=>{
        const ps=compSched[i]||[];
        const p=ps[0],q=ps[1];
        const isOpen=Boolean(p);
        return '<div class="multi-period-row'+(isOpen?'':' is-closed')+'" data-day-row="'+i+'">'+
          '<div class="day-head-col"><strong>'+d+'</strong><label class="ui-switch"><input type="checkbox" name="open-'+i+'" data-toggle-day="'+i+'" '+(isOpen?'checked':'')+'><span class="day-status-pill">'+(isOpen?t("Aberto","Otwarte","Open"):t("Fechado","Zamknięte","Closed"))+'</span></label></div>'+
          '<div class="day-shifts-col">'+
            '<div class="period-fields"><span class="shift-tag">'+t("Turno 1","Zmiana 1","Shift 1")+'</span><span class="time-group"><input type="time" name="start-'+i+'" value="'+(p?.start||'09:00')+'"><span class="time-sep">–</span><input type="time" name="end-'+i+'" value="'+(p?.end||'18:00')+'"></span>'+
            '<span class="break-divider"><span class="break-label">'+t("Pausa","Przerwa","Break")+'</span><span class="time-group"><input type="time" name="break-start-'+i+'" value="'+(p?.breaks?.[0]?.start||'')+'"><span class="time-sep">–</span><input type="time" name="break-end-'+i+'" value="'+(p?.breaks?.[0]?.end||'')+'"></span></span></div>'+
            '<div class="period-fields is-secondary"><span class="shift-tag is-muted">'+t("Turno 2","Zmiana 2","Shift 2")+'</span><span class="time-group"><input type="time" name="start2-'+i+'" value="'+(q?.start||'')+'"><span class="time-sep">–</span><input type="time" name="end2-'+i+'" value="'+(q?.end||'')+'"></span><small style="font-size:11px;color:#94a3b8;">'+t("Opcional","Opcjonalnie","Optional")+'</small></div>'+
          '</div></div>';
      }).join('')+
      '</div><div class="schedule-form-footer"><small>'+t("Desative um dia para marcá-lo como fechado. Pausas e Turno 2 são opcionais.","Wyłącz dzień, aby ustawić jako zamknięty. Przerwy i Zmiana 2 są opcjonalne.","Toggle a day off to mark it closed. Breaks and Shift 2 are optional.")+'</small><button class="primary-btn" type="submit">'+t("Salvar horário da empresa","Zapisz godziny firmy","Save clinic hours")+'</button></div></form></section>';

    const proFormHtml=pros.length?('<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Horários individuais dos profissionais","Indywidualne grafiki specjalistów","Practitioner weekly schedules")+'</h2><p>'+t("Defina horários específicos por profissional dentro do expediente da empresa.","Ustaw godziny pracy dla wybranego specjalisty w ramach godzin firmy.","Customize working hours for each practitioner within clinic hours.")+'</p></div></div><form id="firebaseProfessionalScheduleForm">'+
      '<label class="schedule-person-label">'+t("Profissional","Specjalista","Practitioner")+' <select name="professionalId">'+pros.map(p=>'<option value="'+escapeHTML(p.id)+'">'+escapeHTML(p.name)+'</option>').join('')+'</select></label>'+
      '<div class="schedule-days-list">'+
      days.map((d,i)=>{
        return '<div class="multi-period-row" data-day-row="pro-'+i+'">'+
          '<div class="day-head-col"><strong>'+d+'</strong><label class="ui-switch"><input type="checkbox" name="pro-open-'+i+'" data-toggle-day="pro-'+i+'" checked><span class="day-status-pill">'+t("Trabalha","Pracuje","Working")+'</span></label></div>'+
          '<div class="day-shifts-col"><div class="period-fields"><span class="shift-tag">'+t("Turno 1","Zmiana 1","Shift 1")+'</span><span class="time-group"><input type="time" name="pro-start-'+i+'" value="09:00"><span class="time-sep">–</span><input type="time" name="pro-end-'+i+'" value="18:00"></span>'+
          '<span class="break-divider"><span class="break-label">'+t("Pausa","Przerwa","Break")+'</span><span class="time-group"><input type="time" name="pro-break-start-'+i+'" value="12:00"><span class="time-sep">–</span><input type="time" name="pro-break-end-'+i+'" value="13:00"></span></span></div></div></div>';
      }).join('')+
      '</div><div class="schedule-form-footer"><small>'+t("Salve para aplicar a disponibilidade do profissional selecionado.","Zapisz, aby zastosować dostępność wybranego specjalisty.","Save to apply working hours for the selected practitioner.")+'</small><button class="primary-btn" type="submit">'+t("Salvar horário do profissional","Zapisz grafik specjalisty","Save practitioner hours")+'</button></div></form></section>'):'';

    const closureHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Feriados e fechamentos da empresa","Święta i dni wolne firmy","Clinic holidays & closures")+'</h2><p>'+t("Datas em que toda a empresa estará fechada para agendamentos.","Daty, w których cała firma będzie zamknięta.","Full-day dates when the entire clinic is closed for bookings.")+'</p></div></div><form id="firebaseCompanyExceptionForm" class="exception-form">'+
      '<label>'+t("Data de início","Data od","Start date")+'<input type="date" name="startDate" required></label>'+
      '<label>'+t("Data de término","Data do","End date")+'<input type="date" name="endDate"></label>'+
      '<label>'+t("Motivo","Powód","Reason")+'<input type="text" name="reason" maxlength="100" placeholder="'+t("Ex.: Feriado nacional / reforma","Np. Święto / remont","e.g. Bank holiday / maintenance")+'" required></label>'+
      '<button class="primary-btn" type="submit">'+t("Adicionar fechamento","Dodaj dzień zamknięty","Add closure")+'</button></form>'+
      (exceptions.map(x=>'<div class="setting-row"><div><strong>'+escapeHTML(x.date.split("-").reverse().join("/"))+'</strong><small>'+escapeHTML(x.reason)+'</small></div></div>').join('')||'<p class="empty-state">'+t("Nenhum feriado cadastrado.","Brak dodanych dni wolnych.","No clinic closures scheduled.")+'</p>')+
      '</section>';

    const proAbsenceHtml=pros.length?('<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Férias e ausências de profissionais","Urlopy i nieobecności specjalistów","Practitioner vacations & absences")+'</h2><p>'+t("Bloqueie a agenda de um profissional por uma data ou período.","Zablokuj kalendarz wybranego specjalisty na konkretny dzień lub okres.","Block a specific practitioner\'s calendar for a day or date range.")+'</p></div></div><form id="firebaseProExceptionForm" class="exception-form">'+
      '<label>'+t("Profissional","Specjalista","Practitioner")+'<select name="professionalId">'+pros.map(p=>'<option value="'+escapeHTML(p.id)+'">'+escapeHTML(p.name)+'</option>').join('')+'</select></label>'+
      '<label>'+t("De","Od","From")+'<input type="date" name="startDate" required></label>'+
      '<label>'+t("Até","Do","To")+'<input type="date" name="endDate"></label>'+
      '<label>'+t("Motivo","Powód","Reason")+'<input type="text" name="reason" maxlength="100" placeholder="'+t("Ex.: Férias","Np. Urlop","e.g. Annual leave")+'" required></label>'+
      '<button class="primary-btn" type="submit">'+t("Adicionar ausência","Dodaj nieobecność","Add absence")+'</button></form>'+
      (proExceptions.map(x=>'<div class="setting-row"><div><strong>'+escapeHTML(proName(x.professionalId))+' · '+escapeHTML(x.date.split("-").reverse().join("/"))+'</strong><small>'+escapeHTML(x.reason)+'</small></div></div>').join('')||'<p class="empty-state">'+t("Nenhuma ausência cadastrada.","Brak dodanych nieobecności.","No practitioner absences scheduled.")+'</p>')+
      '</section>'):'';

    const blocksHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Bloqueios pontuais de horário","Jednorazowe blokady godzin","One-off time blocks")+'</h2><p>'+t("Impeça reservas em intervalos específicos de um dia.","Zablokuj wybrane przedziały godzinowe przed rezerwacjami.","Block specific time slots for meetings, training, or personal errands.")+'</p></div></div><form id="firebaseBlockForm" class="exception-form">'+
      '<label>'+t("Data","Data","Date")+'<input type="date" name="date" required></label>'+
      '<label>'+t("Início","Od","Start")+'<input type="time" name="start" required></label>'+
      '<label>'+t("Término","Do","End")+'<input type="time" name="end" required></label>'+
      '<label>'+t("Profissional","Specjalista","Practitioner")+'<select name="professionalId"><option value="">'+t("Toda a empresa","Cała firma","Entire clinic")+'</option>'+pros.map(p=>'<option value="'+escapeHTML(p.id)+'">'+escapeHTML(p.name)+'</option>').join('')+'</select></label>'+
      '<label>'+t("Motivo","Powód","Reason")+'<input type="text" name="reason" maxlength="120" placeholder="'+t("Ex.: Reunião / almoço externo","Np. Spotkanie / szkolenie","e.g. Team meeting / training")+'" required></label>'+
      '<button class="primary-btn" type="submit">'+t("Adicionar bloqueio","Dodaj blokadę","Add time block")+'</button></form>'+
      (blocks.map(b=>'<div class="setting-row"><div><strong>'+escapeHTML(b.date.split("-").reverse().join("/"))+' · '+escapeHTML(b.start)+'–'+escapeHTML(b.end)+' ('+(b.professionalId?escapeHTML(proName(b.professionalId)):t("Todos","Wszyscy","All"))+')</strong><small>'+escapeHTML(b.reason||t("Bloqueio","Blokada","Time block"))+'</small></div><button class="secondary-btn" data-action="remove-block" data-id="'+escapeHTML(b.id)+'" data-date="'+escapeHTML(b.date)+'">'+t("Remover","Usuń","Remove")+'</button></div>').join('')||'<p class="empty-state">'+t("Nenhum bloqueio pontual cadastrado.","Brak aktywnych blokad.","No one-off time blocks added.")+'</p>')+
      '</section>';

    const ns=notifSettings?.settings||{remindersEnabled:true,reminderHoursBefore:24,cancellationCutoffHours:0,whatsappReminders:false,language:activeTenant?.lang||(I18N.isPl?"pl":I18N.isEn?"en":"pt")};
    const emailChip=notifSettings
     ?'<span class="status-chip'+(notifSettings.emailConfigured?'':' is-warn')+'">'+(notifSettings.emailConfigured?'✓ '+t("E-mail automático ativo","Automatyczny e-mail aktywny","Automated email active"):t("E-mail aguardando servidor","E-mail oczekuje na konfigurację","Email waiting for server setup"))+'</span>'
     :"";
    const linkChip=notifSettings
     ?'<span class="status-chip'+(notifSettings.linksConfigured?'':' is-warn')+'">'+(notifSettings.linksConfigured?'✓ '+t("Links de cancelamento ativos","Linki do odwoływania aktywne","Self-service cancel links active"):t("Links aguardando segredo","Linki oczekują na klucz","Cancel links waiting for secret"))+'</span>'
     :"";
    const notifLangOptions=[["en","English"],["pt","Português"],["pl","Polski"],["es","Español"],["no","Norsk"]].map(([code,label])=>'<option value="'+code+'" '+(ns.language===code?'selected':'')+'>'+label+'</option>').join("");
    const notificationsHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Lembretes e política de cancelamento","Przypomnienia i polityka odwołań","Reminders & cancellation policy")+'</h2><p>'+t("Configure lembretes automáticos e o prazo mínimo para o cliente cancelar pelo link.","Ustaw automatyczne przypomnienia i minimalny czas na odwołanie wizyty przez klienta.","Configure automated reminders and the minimum notice window for customer self-cancellation.")+'</p></div></div><form id="firebaseNotificationSettingsForm" class="form-grid">'+
      '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Ativar lembretes automáticos","Włącz automatyczne przypomnienia","Enable automated reminders")+'</strong><small>'+t("Envia lembrete antes do atendimento para reduzir faltas.","Wysyła przypomnienie przed wizytą, zmniejszając liczbę nieobecności.","Sends an automatic email reminder ahead of each appointment to reduce no-shows.")+'</small></span><span class="ui-switch"><input type="checkbox" name="remindersEnabled" '+(ns.remindersEnabled?'checked':'')+'></span></label>'+
      '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Enviar lembretes por WhatsApp","Wysyłaj przypomnienia przez WhatsApp","Send WhatsApp reminders")+'</strong><small>'+t("Dispara lembrete adicional via WhatsApp quando o canal estiver conectado.","Wysyła dodatkowe przypomnienie przez WhatsApp, gdy kanał jest aktywny.","Sends an extra WhatsApp reminder when WhatsApp delivery is connected.")+'</small></span><span class="ui-switch"><input type="checkbox" name="whatsappReminders" '+(ns.whatsappReminders?'checked':'')+'></span></label>'+
      '<div class="settings-fields-grid">'+
        '<label>'+t("Antecedência do lembrete (horas)","Czas przypomnienia (godz.)","Reminder lead time (hours)")+'<input type="number" name="reminderHoursBefore" min="1" max="48" value="'+escapeHTML(String(ns.reminderHoursBefore||24))+'" required></label>'+
        '<label>'+t("Prazo mínimo cancelamento (horas)","Minimalny czas odwołania (godz.)","Cancellation cutoff (hours)")+'<input type="number" name="cancellationCutoffHours" min="0" max="168" value="'+escapeHTML(String(ns.cancellationCutoffHours||0))+'" required></label>'+
        '<label>'+t("Idioma das mensagens","Język wiadomości","Message language")+'<select name="language">'+notifLangOptions+'</select></label>'+
      '</div>'+
      '<div class="schedule-form-footer"><div class="status-chips">'+emailChip+linkChip+'</div><button class="primary-btn" type="submit">'+t("Salvar lembretes","Zapisz ustawienia","Save reminder settings")+'</button></div></form></section>';

    const waitlistEntries=Array.isArray(waitlistResult?.entries)?waitlistResult.entries:[];
    const waitlistHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Lista de espera ativa","Aktywna lista oczekujących","Active waitlist")+'</h2><p>'+t("Clientes avisados automaticamente quando um horário é cancelado.","Klienci powiadamiani automatycznie po zwolnieniu terminu.","Customers automatically notified when a matching slot is cancelled.")+'</p></div><span class="status">'+waitlistEntries.length+'</span></div>'+
      (waitlistEntries.length
       ?tableHtml([t("DATA","DATA","DATE"),t("CLIENTE","KLIENT","CLIENT"),"E-MAIL",t("TELEFONE","TELEFON","PHONE"),t("SERVIÇO","USŁUGA","SERVICE")],waitlistEntries.map(w=>[
        escapeHTML(w.date?w.date.split("-").reverse().join("/"):"—"),
        escapeHTML(w.clientName||"—"),
        escapeHTML(w.clientEmail||"—"),
        escapeHTML(w.clientPhone||"—"),
        escapeHTML(serviceName(w.serviceId))
       ]))
       :'<p class="empty-state">'+t("Nenhum cliente na lista de espera.","Brak klientów na liście oczekujących.","No customers currently on the waitlist.")+'</p>')+
      '</section>';

    const intakeCfg=intakeResult?.intake||{
     enabled:false,
     consentRequired:true,
     consentText:"I confirm the information above is accurate and consent to my appointment and the clinic's cancellation policy.",
     questions:[
      {id:"q1",label:"Main reason for visit / area of discomfort",required:true},
      {id:"q2",label:"Relevant injuries, surgeries, or health conditions",required:false},
      {id:"q3",label:"Goals or notes for your practitioner",required:false}
     ]
    };
    const intakeRows=[0,1,2,3,4].map(i=>{
     const q=intakeCfg.questions?.[i]||{id:"q"+(i+1),label:"",required:false};
     return '<div class="intake-q-row">'+
      '<span class="intake-q-num">'+(i+1)+'</span>'+
      '<input type="hidden" name="intakeId-'+i+'" value="'+escapeHTML(q.id||("q"+(i+1)))+'">'+
      '<input type="text" name="intakeLabel-'+i+'" maxlength="160" placeholder="'+t("Pergunta "+(i+1)+" (deixe vazio para ocultar)","Pytanie "+(i+1)+" (puste = ukryte)","Question "+(i+1)+" (leave blank to hide)")+'" value="'+escapeHTML(q.label||"")+'">'+
      '<label class="intake-req-pill"><input type="checkbox" name="intakeReq-'+i+'" '+(q.required?'checked':'')+'> '+t("Obrigatória","Wymagane","Required")+'</label>'+
     '</div>';
    }).join("");
    const intakeHtml='<section class="panel settings-card schedule-editor"><div class="panel-heading"><div><h2>'+t("Ficha pré-consulta e consentimento","Ankieta przed wizytą i zgoda","Pre-visit intake & consent form")+'</h2><p>'+t("Colete informações e consentimento do cliente antes do agendamento online.","Zbierz informacje i zgodę klienta podczas rezerwacji online.","Collect short health/visit notes and timestamped consent on your public booking page.")+'</p></div></div><form id="firebaseIntakeSettingsForm" class="form-grid">'+
      '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Ativar ficha pré-consulta na página pública","Włącz ankietę przed wizytą na stronie rezerwacji","Require pre-visit intake form on public booking page")+'</strong><small>'+t("Clientes respondem às perguntas abaixo antes de confirmar a reserva.","Klienci odpowiadają na poniższe pytania przed potwierdzeniem wizyty.","Clients answer the questions below before confirming their booking.")+'</small></span><span class="ui-switch"><input type="checkbox" name="intakeEnabled" '+(intakeCfg.enabled?'checked':'')+'></span></label>'+
      '<div class="intake-questions-wrap"><div class="intake-questions-head"><strong>'+t("Perguntas (até 5)","Pytania (maks. 5)","Questions (up to 5)")+'</strong><small>'+t("Deixe em branco para ocultar","Zostaw puste, aby ukryć","Leave blank to hide")+'</small></div>'+intakeRows+'</div>'+
      '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Exigir aceite de consentimento","Wymagaj akceptacji zgody","Require consent checkbox")+'</strong><small>'+t("Registra data e hora do aceite do cliente junto ao agendamento.","Zapisuje datę i godzinę zgody klienta przy rezerwacji.","Saves a timestamped client consent record with every appointment.")+'</small></span><span class="ui-switch"><input type="checkbox" name="consentRequired" '+(intakeCfg.consentRequired!==false?'checked':'')+'></span></label>'+
      '<label>'+t("Texto de consentimento","Treść zgody","Consent statement")+'<textarea name="consentText" rows="4" maxlength="600">'+escapeHTML(intakeCfg.consentText||"")+'</textarea></label>'+
      '<div class="schedule-form-footer"><small>'+t("Para triagem pré-consulta e anotações de sessão — não é um prontuário eletrônico (EHR) certificado.","Do ankiety przed wizytą i notatek z sesji — nie jest certyfikowanym systemem EHR.","Used for pre-visit appointment intake and session notes — not a certified medical EHR.")+'</small><button class="primary-btn" type="submit">'+t("Salvar ficha pré-consulta","Zapisz ankietę","Save intake form")+'</button></div></form></section>';

    const exceptionsTotal=exceptions.length+proExceptions.length+blocks.length;
    const settingsTabsBar='<div class="settings-tabs" role="tablist">'+
      '<button type="button" class="settings-tab'+(activeSettingsTab==="hours"?' is-active':'')+'" data-action="settings-tab" data-tab="hours">'+t("Horários","Godziny","Opening hours")+' <span class="tab-count">'+openDaysCount+'/7</span></button>'+
      '<button type="button" class="settings-tab'+(activeSettingsTab==="exceptions"?' is-active':'')+'" data-action="settings-tab" data-tab="exceptions">'+t("Folgas e bloqueios","Urlopy i blokady","Time off & blocks")+(exceptionsTotal?' <span class="tab-count">'+exceptionsTotal+'</span>':'')+'</button>'+
      '<button type="button" class="settings-tab'+(activeSettingsTab==="reminders"?' is-active':'')+'" data-action="settings-tab" data-tab="reminders">'+t("Lembretes","Przypomnienia","Reminders")+'</button>'+
      '<button type="button" class="settings-tab'+(activeSettingsTab==="intake"?' is-active':'')+'" data-action="settings-tab" data-tab="intake">'+t("Ficha e lista de espera","Ankieta i oczekujący","Intake & waitlist")+(waitlistEntries.length?' <span class="tab-count">'+waitlistEntries.length+'</span>':'')+'</button>'+
    '</div>';

    body=heading(t("Configuração de Horários e Disponibilidade","Ustawienia godzin i dostępności","Settings & Availability"),t("Gerencie horários da empresa, equipa, folgas, lembretes e ficha pré-consulta.","Zarządzaj godzinami otwarcia, zespołem, przypomnieniami i ankietą przed wizytą.","Manage clinic hours, team schedules, reminders, intake forms, and waitlist."))+
      settingsTabsBar+
      '<div class="settings-tab-pane" data-settings-pane="hours"'+(activeSettingsTab==="hours"?'':' hidden')+'>'+companyFormHtml+proFormHtml+'</div>'+
      '<div class="settings-tab-pane" data-settings-pane="exceptions"'+(activeSettingsTab==="exceptions"?'':' hidden')+'>'+closureHtml+proAbsenceHtml+blocksHtml+'</div>'+
      '<div class="settings-tab-pane" data-settings-pane="reminders"'+(activeSettingsTab==="reminders"?'':' hidden')+'>'+notificationsHtml+'</div>'+
      '<div class="settings-tab-pane" data-settings-pane="intake"'+(activeSettingsTab==="intake"?'':' hidden')+'>'+intakeHtml+waitlistHtml+'</div>';
   }else{
    const currentTenant=(firebaseWorkspaceSession?.tenants||[]).find(t=>t.tenantId===tenantId);
    const slug=currentTenant?.slug||"";
    const publicUrl=window.location.origin+window.location.pathname+"?s="+encodeURIComponent(slug);
    const branding=currentTenant?.branding||{};
    window.__bookeiBgImageDraft=typeof branding.bgImageDataUrl==="string"?branding.bgImageDataUrl:"";
    window.__bookeiGalleryDraft=Array.isArray(branding.galleryImages)?branding.galleryImages.filter(x=>typeof x==="string"&&x).slice(0,6):[];
    const bgModeVal=["default","color","image"].includes(branding.bgMode)?branding.bgMode:"default";
    const bgColorVal=/^#[0-9a-fA-F]{6}$/.test(branding.bgColor||"")?branding.bgColor:"#0d2230";
    const canRenameWs=currentTenant?.canChangeName!==false;
    const isAdminUser=Boolean(firebaseWorkspaceSession?.isPlatformAdmin);
    const renameDaysLeft=Math.max(1,Number(currentTenant?.nameChangeDaysRemaining||0));
    const renameNextDate=currentTenant?.nameChangeNextAllowedAt?new Date(currentTenant.nameChangeNextAllowedAt).toLocaleDateString(I18N.locale):"";
    const renameHint=!canRenameWs
      ?t(`Alteração permitida a cada 15 dias. Próxima alteração liberada em ${renameNextDate} (faltam ${renameDaysLeft} ${renameDaysLeft===1?"dia":"dias"}).`,`Zmiana możliwa raz na 15 dni. Następna zmiana: ${renameNextDate} (za ${renameDaysLeft} ${renameDaysLeft===1?"dzień":"dni"}).`,`Workspace name can be changed once every 15 days. Next change available on ${renameNextDate} (${renameDaysLeft} ${renameDaysLeft===1?"day":"days"} left).`)
      :isAdminUser
        ?t("Nome exibido no painel lateral, cabeçalho e conta. Clientes podem alterar uma vez a cada 15 dias (como admin, você pode alterar quando quiser).","Nazwa wyświetlana w panelu bocznym i nagłówku. Klienci mogą ją zmieniać raz na 15 dni (jako admin możesz zmienić w dowolnym momencie).","Shown in your sidebar, header, and account. Customers can change it once every 15 days (platform admins can change anytime).")
        :t("Nome exibido no painel lateral, cabeçalho e conta. Pode ser alterado uma vez a cada 15 dias.","Nazwa wyświetlana w panelu bocznym i nagłówku. Możesz ją zmienić raz na 15 dni.","Shown in your sidebar, header, and account. Can be changed once every 15 days.");
    const workspaceNameCard=(currentTenant&&["owner","admin"].includes(currentTenant.role))
      ?'<section class="panel settings-card workspace-name-card"><div class="panel-heading"><div><h2>'+t("Nome do espaço de trabalho","Nazwa firmy w panelu","Workspace name")+'</h2><p>'+t("Nome principal da sua conta exibido na barra lateral e no menu da conta.","Główna nazwa firmy widoczna w menu bocznym oraz ustawieniach konta.","Main business name displayed in your sidebar and account menu.")+'</p></div><span class="status'+(canRenameWs?'':' is-warn')+'">'+(canRenameWs?t("Disponível","Dostępne","Available"):t(`Aguarde ${renameDaysLeft}d`,`Za ${renameDaysLeft}d`,`Wait ${renameDaysLeft}d`))+'</span></div>'+
       '<form id="workspaceNameForm" class="workspace-name-form"><div class="form-field"><label for="workspaceNameInput">'+t("Nome da empresa","Nazwa firmy","Business / workspace name")+'</label><input id="workspaceNameInput" name="name" minlength="2" maxlength="80" value="'+escapeHTML(currentTenant.name||"")+'" '+(canRenameWs?'':'disabled')+' required><small class="workspace-name-hint'+(canRenameWs?'':' is-locked')+'">'+escapeHTML(renameHint)+'</small></div><button class="primary-btn" type="submit" '+(canRenameWs?'':'disabled')+'>'+t("Salvar nome","Zapisz nazwę","Save name")+'</button></form></section>'
      :'';
    body=heading(t("Página pública de agendamento","Publiczna strona rezerwacji","Public booking page"),t("Personalize a vitrine da sua empresa e compartilhe seu link de reservas.","Dostosuj wygląd strony swojej firmy i udostępnij link klientom.","Customize your clinic page and share your booking link."))+
      workspaceNameCard+
      '<section class="panel settings-card public-link-card"><div class="panel-heading"><div><h2>'+t("Endereço público","Adres publiczny","Public link")+'</h2><p>'+t("Escolha o endereço que seus clientes vão compartilhar.","Wybierz krótki adres, który udostępnisz swoim klientom.","Choose the short link you share with clients.")+'</p></div><span class="status">'+t("Ativo","Aktywny","Active")+'</span></div>'+
      '<form id="publicSlugForm" class="public-slug-form"><div class="form-field"><label for="publicSlugInput">'+t("Seu endereço personalizado","Twój własny adres","Custom booking slug")+'</label><div class="slug-input-wrap"><span>'+escapeHTML(window.location.host+window.location.pathname+'?s=')+'</span><input id="publicSlugInput" name="slug" value="'+escapeHTML(slug)+'" minlength="3" maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*" required></div><small>'+t("Use letras minúsculas, números e hífens. Mínimo de 3 caracteres.","Używaj małych liter, cyfr i myślników. Minimum 3 znaki.","Use lowercase letters, numbers, and hyphens (min 3 characters).")+'</small></div><button class="primary-btn" type="submit">'+t("Salvar endereço","Zapisz adres","Save link")+'</button></form>'+
      '<div class="setting-row"><div><strong>'+t("Link para seus clientes","Link dla Twoich klientów","Shareable booking link")+'</strong><small id="publicBookingUrl">'+escapeHTML(publicUrl)+'</small></div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="secondary-btn" data-action="copy-public-link" data-url="'+escapeHTML(publicUrl)+'">'+t("Copiar link","Kopiuj link","Copy link")+'</button><a class="primary-btn" style="text-decoration:none;" href="'+escapeHTML(publicUrl)+'" target="_blank" rel="noopener">'+t("Pré-visualizar página ↗","Podgląd strony ↗","Preview page ↗")+'</a></div></div></section>'+
      '<section class="panel settings-card public-branding-card"><div class="panel-heading"><div><h2>'+t("Identidade, WhatsApp e Sinal (%)","Wygląd, WhatsApp i Zadatek (%)","Branding, WhatsApp & Deposit (%)")+'</h2><p>'+t("Logo, bio curta, descrição, cores personalizadas, confirmação no WhatsApp e sinal percentual.","Logo, krótkie bio, opis, kolory marki, potwierdzenie WhatsApp oraz zadatek procentowy.","Logo, short bio, description, brand colors, WhatsApp confirmation, and booking deposit.")+'</p></div></div>'+
      '<form id="publicBrandingForm" class="public-branding-form" data-current-logo="'+escapeHTML(branding.logoDataUrl||'')+'"><div class="form-grid">'+
      '<div class="form-field"><label>'+t("Nome público da empresa","Publiczna nazwa firmy","Public business name")+'</label><input name="name" maxlength="80" value="'+escapeHTML(branding.name||currentTenant?.name||"")+'" required></div>'+
      '<div class="form-field"><label>'+t("Bio curta (frase abaixo do nome)","Krótkie bio (pod nazwą)","Short bio (1-line tagline)")+'</label><input name="bio" maxlength="120" value="'+escapeHTML(branding.bio||"")+'" placeholder="'+t("Ex.: Estética facial e sobrancelhas · Sem fila","Np. Salon urody i stylizacja · Bez kolejek","e.g. Sports physio & recovery · Instant booking")+'"></div>'+
      '<div class="form-field"><label>'+t("Localização","Lokalizacja","Location / address")+'</label><input name="location" maxlength="160" value="'+escapeHTML(branding.location||"")+'" placeholder="'+t("Cidade, bairro ou endereço","Miasto, dzielnica lub adres","City, area, or street address")+'"></div>'+
      '<div class="form-field"><label>'+t("WhatsApp / telefone (usado para confirmação)","WhatsApp / telefon (do potwierdzeń)","WhatsApp / phone (for confirmations)")+'</label><input name="phone" maxlength="40" value="'+escapeHTML(branding.phone||"")+'" placeholder="'+t("+55 12 98208-4602","+48 600 000 000","+47 400 00 000")+'"></div>'+
      '<div class="form-field"><label>Instagram</label><input name="instagram" maxlength="160" value="'+escapeHTML(branding.instagram||"")+'" placeholder="@suaempresa ou https://instagram.com/..."></div>'+
      '<div class="form-field"><label>Facebook</label><input name="facebook" maxlength="160" value="'+escapeHTML(branding.facebook||"")+'" placeholder="suaempresa ou https://facebook.com/..."></div>'+
      '<div class="form-field" style="grid-column:1/-1;"><label>'+t("Descrição completa (Sobre a empresa)","Pełny opis (O firmie)","Full description (About us)")+'</label><textarea name="description" maxlength="400" rows="3" placeholder="'+t("Conte aos clientes sobre sua empresa, diferenciais e atendimento","Opowiedz klientom o swojej firmie i usługach","Tell clients about your business and what to expect")+'">'+escapeHTML(branding.description||"")+'</textarea></div></div>'+
      '<div class="branding-logo-field"><div><strong>'+t("Logotipo","Logo","Logo")+'</strong><small>PNG, JPG / WebP · '+t("otimizado automaticamente","automatycznie optymalizowane","auto-optimized")+'</small></div><input type="file" name="logo" accept="image/png,image/jpeg,image/webp"><div class="logo-preview">'+(branding.logoDataUrl?'<img src="'+escapeHTML(branding.logoDataUrl)+'" alt="Logo">':'<span>'+t("Prévia do logotipo","Podgląd logo","Logo preview")+'</span>')+'</div></div>'+
      '<div class="branding-controls"><label>'+t("Cor principal","Kolor główny","Primary color")+' <input type="color" name="primaryColor" value="'+escapeHTML(branding.primaryColor||"#6366f1")+'"></label><label>'+t("Cor de destaque","Kolor akcentu","Accent color")+' <input type="color" name="accentColor" value="'+escapeHTML(branding.accentColor||"#14b8a6")+'"></label><label>'+t("Fluxo padrão no celular","Domyślna kolejność rezerwacji","Default mobile flow")+' <select name="defaultBookingFlow"><option value="pro" '+((branding.defaultBookingFlow||"pro")==="pro"?"selected":"")+'>'+t("1 · Por profissional primeiro","1 · Najpierw specjalista","1 · Professional first")+'</option><option value="date" '+(branding.defaultBookingFlow==="date"?"selected":"")+'>'+t("2 · Por data e hora primeiro","2 · Najpierw data i godzina","2 · Date & time first")+'</option></select></label><button type="button" class="secondary-btn" data-action="reset-brand-colors" style="align-self:end;">'+t("↺ Cores originais Bookei","↺ Domyślne kolory Bookei","↺ Reset original colors")+'</button></div>'+
      '<div class="branding-media-section">'+
       '<div class="branding-subcard"><div class="branding-subcard-head"><div><strong>'+t("Fundo da página pública","Tło strony rezerwacji","Booking page background")+'</strong><small>'+t("Escolha o padrão Bookei, uma cor sólida ou uma imagem de fundo.","Wybierz styl Bookei, własny kolor lub zdjęcie w tle.","Choose the Bookei gradient, a custom color, or a background image.")+'</small></div></div>'+
        '<div class="branding-bg-controls"><label>'+t("Estilo do fundo","Styl tła","Background style")+' <select name="bgMode" id="brandingBgModeSelect"><option value="default"'+(bgModeVal==="default"?" selected":"")+'>'+t("Padrão Bookei (gradiente escuro)","Domyślny Bookei (ciemny gradient)","Default Bookei (dark gradient)")+'</option><option value="color"'+(bgModeVal==="color"?" selected":"")+'>'+t("Cor personalizada","Własny kolor tła","Custom color")+'</option><option value="image"'+(bgModeVal==="image"?" selected":"")+'>'+t("Imagem de fundo","Zdjęcie w tle","Background image")+'</option></select></label>'+
        '<label id="brandingBgColorWrap"'+(bgModeVal==="color"?'':' hidden')+'>'+t("Cor do fundo","Kolor tła","Background color")+' <input type="color" name="bgColor" value="'+escapeHTML(bgColorVal)+'"></label></div>'+
        '<div id="brandingBgImageWrap" class="branding-bg-image-wrap"'+(bgModeVal==="image"?'':' hidden')+'>'+
         '<input type="file" id="brandingBgImageInput" accept="image/png,image/jpeg,image/webp">'+
         '<div class="branding-bg-preview" id="brandingBgPreview">'+(window.__bookeiBgImageDraft?'<img src="'+escapeHTML(window.__bookeiBgImageDraft)+'" alt="Fundo"><button type="button" class="secondary-btn" data-action="remove-bg-image">'+t("Remover","Usuń","Remove")+'</button>':'<span>'+t("Nenhuma imagem selecionada (redimensionada automaticamente)","Brak zdjęcia w tle (optymalizowane automatycznie)","No image selected (auto-resized)")+'</span>')+'</div>'+
        '</div>'+
       '</div>'+
       '<div class="branding-subcard"><div class="branding-subcard-head"><div><strong>'+t("Galeria de fotos","Galeria zdjęć","Photo gallery")+'</strong><small>'+t("Mostre seu espaço e trabalhos na página pública (até 6 fotos).","Pokaż swój lokal i realizacje na stronie rezerwacji (maks. 6 zdjęć).","Showcase your space & work on your booking page (up to 6 photos).")+'</small></div><span class="status" id="brandingGalleryCount">'+window.__bookeiGalleryDraft.length+'/6</span></div>'+
        '<input type="file" id="brandingGalleryInput" accept="image/png,image/jpeg,image/webp" multiple>'+
        '<div class="branding-gallery-grid" id="brandingGalleryGrid">'+window.__bookeiGalleryDraft.map((src,idx)=>'<div class="branding-gallery-thumb"><img src="'+escapeHTML(src)+'" alt="Foto '+(idx+1)+'"><button type="button" data-action="remove-gallery-img" data-idx="'+idx+'" aria-label="Remover foto">×</button></div>').join("")+'</div>'+
       '</div>'+
      '</div>'+
      '<div class="branding-booking-options">'+
       '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Confirmar reserva enviando mensagem no WhatsApp","Potwierdzenie rezerwacji wiadomością WhatsApp","Confirm booking via WhatsApp message")+'</strong><small>'+t("Exibe o botão com mensagem pronta para o cliente confirmar direto no seu WhatsApp cadastrado acima.","Pokazuje przycisk z gotową wiadomością potwierdzającą wizytę na Twój WhatsApp.","Shows a pre-filled WhatsApp confirmation button using your phone number above.")+'</small></span><span class="ui-switch"><input type="checkbox" name="whatsappConfirmEnabled" '+(branding.whatsappConfirmEnabled!==false?'checked':'')+'></span></label>'+
       '<label class="toggle-card"><span class="toggle-card-copy"><strong>'+t("Exigir sinal (%) para confirmação de reserva","Wymagaj zadatku (%) do potwierdzenia rezerwacji","Require deposit (%) to confirm booking")+'</strong><small>'+t("Calcula automaticamente o valor do sinal sobre o serviço e registra o agendamento como pendente até você confirmar.","Automatycznie wylicza kwotę zadatku od ceny usługi i oznacza wizytę jako oczekującą na potwierdzenie.","Automatically calculates the deposit amount from the service price and marks the booking pending until confirmed.")+'</small></span><span class="ui-switch"><input type="checkbox" name="depositEnabled" id="brandingDepositToggle" '+(branding.depositEnabled?'checked':'')+'></span></label>'+
       '<div class="deposit-config-box" id="brandingDepositConfig"'+(branding.depositEnabled?'':' hidden')+'>'+
        '<div class="deposit-preset-row"><span style="font-size:11px;font-weight:700;color:#334155;">'+t("Percentual do sinal:","Procent zadatku:","Deposit percentage:")+'</span>'+
         [20,30,50,100].map(pct=>'<button type="button" class="secondary-btn deposit-pct-pill'+((Number(branding.depositPercent||30)===pct)?' is-active':'')+'" data-action="set-deposit-pct" data-pct="'+pct+'">'+pct+'%</button>').join("")+
         '<input type="number" name="depositPercent" id="brandingDepositPercent" min="5" max="100" step="1" value="'+escapeHTML(branding.depositPercent||30)+'" style="width:76px;padding:6px 8px;border:1px solid #d5dce8;border-radius:8px;font-size:12px;"><span>%</span>'+
        '</div>'+
        '<div class="form-grid" style="margin-top:10px;"><div class="form-field"><label>'+t("Chave Pix / BLIK / Link para o sinal (opcional)","Klucz BLIK / konto / link do zadatku (opcjonalnie)","Payment key / Pix / link (optional)")+'</label><input name="depositPixKey" maxlength="120" value="'+escapeHTML(branding.depositPixKey||"")+'" placeholder="'+t("Ex.: sua chave Pix (CPF, e-mail, celular ou aleatória)","Np. numer telefonu BLIK lub link płatności","e.g. Pix key, BLIK number, or payment link")+'"></div>'+
        '<div class="form-field"><label>'+t("Instruções para o cliente (opcional)","Instrukcja dla klienta (opcjonalnie)","Instructions for client (optional)")+'</label><input name="depositNote" maxlength="240" value="'+escapeHTML(branding.depositNote||"")+'" placeholder="'+t("Ex.: Envie o comprovante no WhatsApp em até 2h para confirmar.","Np. Wyślij potwierdzenie na WhatsApp, aby zatwierdzić termin.","e.g. Send the receipt on WhatsApp to confirm your slot.")+'"></div></div>'+
       '</div>'+
      '</div>'+
      '<input type="hidden" name="layout" value="'+escapeHTML(branding.layout||"classic")+'">'+
      '<div class="schedule-form-footer"><small>'+t("As alterações são salvas na conta da empresa e aparecem imediatamente na página pública mobile-first.","Zmiany są zapisywane od razu na Twojej publicznej stronie rezerwacji.","Changes save immediately to your live mobile-first booking page.")+'</small><button class="primary-btn" type="submit">'+t("Salvar personalização","Zapisz zmiany","Save branding")+'</button></div></form></section>';
   }
   content.innerHTML=body+demoNotice;
  }catch(error){
   if(version!==firebaseLoadVersion)return;
   if(error?.status===402||["trial-expired","subscription-expired","suspended"].includes(error?.code)){
    if(activeTenant)activeTenant.accessAllowed=false;
    state.view="billing";
    renderFirebaseView();
    return;
   }
   content.innerHTML=heading("Não foi possível carregar os dados","O backend recusou ou não conseguiu concluir a consulta.")+
    '<div class="panel settings-card">'+escapeHTML(error.message||"Erro de comunicação.")+'</div>';
  }
 })();
}
function render(){
 if(firebaseMode){renderFirebaseView();return;}
 const views={overview,calendar,appointments,professionals,services,clients,team:()=>window.BookingTeam.render(),"public-page":publicPage,settings,billing:billingDemo};
 const viewKey=views[state.view]?state.view:"overview";
 state.view=viewKey;
 document.getElementById("breadcrumbTitle").textContent=getViewTitles()[viewKey]||t("Visão geral","Przegląd","Overview");
 content.innerHTML=views[viewKey]();
 updateAppointmentsBadge(document.body.classList.contains("demo-entered")?state.appointments.length:0);
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===viewKey));
 if(viewKey==="team"&&typeof window.BookingTeam.mount==="function")window.BookingTeam.mount();
}
window.BookingApp=Object.freeze({
 enterDemoMode(){
  if(firebaseMode)return;
  render();
 },
 async connectFirebaseWorkspace(adapter,session){
  firebaseWorkspaceAdapter=adapter;firebaseWorkspaceSession=session;firebaseMode=true;
  updateAppointmentsBadge(0);
  const gate=document.getElementById("authGate");if(gate)gate.hidden=true;
  const adminNav=document.getElementById("platformAdminNav");if(adminNav)adminNav.hidden=!session?.isPlatformAdmin;
  workspaceSelect.innerHTML="";
  const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent=t("Selecione uma empresa","Wybierz firmę");placeholder.disabled=true;placeholder.selected=true;workspaceSelect.appendChild(placeholder);
  (session.tenants||[]).forEach(tenant=>{
   const option=document.createElement("option");option.value=tenant.tenantId;option.textContent=tenant.name;
   workspaceSelect.appendChild(option);
  });
  const selected=adapter.getSelectedTenantId()||(session.tenants.length===1?session.tenants[0].tenantId:"");
  if(selected){await adapter.selectTenant(selected);workspaceSelect.value=selected;}
  const tenant=(session.tenants||[]).find(t=>t.tenantId===selected);
  if(tenant&&(tenant.market==="intl"||tenant.lang==="en")&&window.BookingI18n?.setRuntimeLang){
   window.BookingI18n.setRuntimeLang("en");
  }
  if(tenant){syncLiveWorkspaceHeader(tenant);}
  else{
   syncAccountUI({
    name:session.user?.displayName||"",
    email:session.user?.email||"",
    workspaceName:activeWorkspaceName,
    workspaceRole:workspaceRole.textContent,
    isPlatformAdmin:Boolean(session?.isPlatformAdmin),
    authenticated:true
   });
  }
  if(selected&&window.BookingTeam?.configureLive){
   window.BookingTeam.configureLive({workspaceAdapter:adapter,tenantId:selected});
  }
  document.querySelector(".demo-pill").textContent=window.BookingFirebaseRuntime?.mode==="firebase-emulator"?"FIREBASE EMULATOR":t("CONECTADO","POŁĄCZONO","CONNECTED");
  // Public booking URLs are a standalone customer experience. Auth restoration may
  // still connect the Firebase workspace, but must never render the admin dashboard
  // into the same #content element and overwrite the public landing page.
  if(publicSlugParam)return;
  const requestedView=(new URLSearchParams(window.location.search).get("view")||"").trim().toLowerCase();
  const allowedDeepViews=new Set(["overview","calendar","appointments","professionals","services","clients","team","public-page","settings","billing"]);
  if((requestedView==="platform-admin"||requestedView==="admin")&&session?.isPlatformAdmin){
   state.view="platform-admin";
  }else if(tenant&&tenant.accessAllowed===false){
   state.view="billing";
  }else if(allowedDeepViews.has(requestedView)){
   state.view=requestedView;
  }else{
   state.view="overview";
  }
  state.query="";render();
 },
 disconnectFirebaseWorkspace(){
  firebaseMode=false;firebaseWorkspaceAdapter=null;firebaseWorkspaceSession=null;firebaseCatalog=null;
  const adminNav=document.getElementById("platformAdminNav");if(adminNav)adminNav.hidden=true;
  workspaceSelect.innerHTML="";
  activeWorkspaceName=t("Barbearia Modelo","Salon Przykładowy");
  workspaceName.textContent=activeWorkspaceName;
  setWorkspaceInitial(activeWorkspaceName);
  workspaceRole.textContent=t("Plano demonstração","Plan demo");
  if(workspaceDetails){workspaceDetails.classList.remove("is-editable");workspaceDetails.title="";}
  document.querySelector(".demo-pill").textContent=t("MODO DEMONSTRAÇÃO","TRYB DEMO");
  syncAccountUI({authenticated:false});
  window.BookingDashboardControls?.setNotifications?.([]);
  updateAppointmentsBadge(0);
  render();
 }
});
function toast(message){const el=document.getElementById("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600);}
function toTzMs(dateStr, timeStr, tz = "America/Sao_Paulo") {
 const approx = new Date(`${dateStr}T${timeStr}:00.000Z`).getTime();
 try {
  const parts = new Intl.DateTimeFormat("en-US", {
   timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
   hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(approx));
  const get = k => parts.find(p => p.type === k)?.value || "";
  const inTz = new Date(`${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}.000Z`).getTime();
  return approx + (approx - inTz);
 } catch {
  return approx;
 }
}

async function openFirebaseAppointmentModal(){
 const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
 if(!tenantId)return;
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 let catalog=firebaseCatalog;
 if(!catalog)catalog=await firebaseWorkspaceAdapter.getCatalog({tenantId}).catch(()=>({professionals:[],services:[]}));
 const clientRes=await firebaseWorkspaceAdapter.getClients({tenantId}).catch(()=>({clients:[]}));
 const clients=clientRes.clients||[],pros=catalog.professionals||[],services=catalog.services||[];

 wrap.innerHTML=`<form class="modal" id="firebaseAppointmentModalForm"><h2>${t("Novo agendamento","Nowa rezerwacja")}</h2><p>${t("Gravação no backend da empresa via Cloud Functions.","Zapis bezpośrednio w kalendarzu Twojej firmy.")}</p><div class="form-grid"><div class="form-field"><label>${t("Cliente","Klient")}</label><select name="clientId" id="firebaseModalClientSelect"><option value="new">${t("+ Cadastrar novo cliente","+ Dodaj nowego klienta")}</option>${clients.map(c=>`<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)} ${c.phone?'('+escapeHTML(c.phone)+')':''}</option>`).join("")}</select></div><div id="newClientFields" class="form-grid" style="gap:8px;"><div class="form-field"><label>${t("Nome do cliente","Imię i nazwisko klienta")}</label><input name="newClientName" placeholder="${t("Nome completo","Imię i nazwisko")}" required maxlength="100"></div><div class="form-field"><label>${t("Telefone / WhatsApp","Telefon")}</label><input name="newClientPhone" placeholder="${t("(11) 99999-9999","+48 600 123 456")}" maxlength="30"></div></div><div class="form-field"><label>${t("Serviço","Usługa")}</label><select name="serviceId" required>${services.map(s=>`<option value="${escapeHTML(s.id)}" data-duration="${s.durationMinutes||30}">${escapeHTML(s.name)} · ${s.durationMinutes||30} min</option>`).join("")}</select></div><div class="form-field"><label>${t("Profissional","Specjalista")}</label><select name="professionalId" required>${pros.map(p=>`<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`).join("")}</select></div><div class="form-field"><label>${t("Data","Data")}</label><input name="date" type="date" required value="${isoDate(today)}"></div><div class="form-field"><label>${t("Horário","Godzina")}</label><select name="time" id="firebaseModalTimeSelect" required></select></div><div class="form-field"><label>${t("Observações (opcional)","Uwagi (opcjonalnie)")}</label><input name="notes" maxlength="300" placeholder="${t("Ex.: Preferência de horário","Np. Dodatkowe uwagi")}"></div></div><p id="firebaseAvailabilityMsg" class="availability-message" aria-live="polite"></p><div class="modal-actions"><button type="button" class="secondary-btn" data-action="close-modal">${t("Cancelar","Anuluj")}</button><button class="primary-btn" type="submit">${t("Confirmar agendamento","Potwierdź rezerwację")}</button></div></form>`;
 document.body.append(wrap);

 const form=wrap.querySelector("form"),clientSelect=form.elements.clientId,newClientFields=wrap.querySelector("#newClientFields"),serviceSelect=form.elements.serviceId,proSelect=form.elements.professionalId,dateInput=form.elements.date,timeSelect=form.elements.time,availMsg=wrap.querySelector("#firebaseAvailabilityMsg");

 clientSelect.addEventListener("change",()=>{
  const isNew=clientSelect.value==="new";
  newClientFields.hidden=!isNew;form.elements.newClientName.required=isNew;
 });

 async function updateSlots(){
  availMsg.textContent=t("A consultar disponibilidade...","Sprawdzanie wolnych godzin...");timeSelect.innerHTML='<option>'+t("A carregar...","Ładowanie...")+'</option>';
  try{
   const curTenant=(firebaseWorkspaceSession?.tenants||[]).find(t=>t.tenantId===tenantId);
   const slug=curTenant?.slug||"";
   if(!slug||!serviceSelect.value||!dateInput.value)return;
   const avail=await firebaseWorkspaceAdapter.getPublicAvailability({slug,serviceId:serviceSelect.value,professionalId:proSelect.value,date:dateInput.value});
   const slots=(avail?.slots||[]).filter(s=>s.available);
   if(slots.length){
    timeSelect.innerHTML=slots.map(s=>`<option value="${escapeHTML(s.time)}">${escapeHTML(s.time)}</option>`).join("");
    availMsg.textContent=t(`${slots.length} horários disponíveis encontrados.`,`Znaleziono ${slots.length} wolnych godzin.`);form.querySelector('[type="submit"]').disabled=false;
   }else{
    timeSelect.innerHTML='<option value="" disabled selected>'+t("Sem horários","Brak terminów")+'</option>';
    availMsg.textContent=t("Nenhum horário livre nesta data para este serviço e profissional.","Brak wolnych terminów w tym dniu dla tej usługi i specjalisty.");form.querySelector('[type="submit"]').disabled=true;
   }
  }catch(err){availMsg.textContent=err.message||t("Erro ao consultar disponibilidade.","Błąd sprawdzania dostępności.");}
 }

 [serviceSelect,proSelect,dateInput].forEach(el=>el.addEventListener("change",updateSlots));
 if(services.length&&pros.length)updateSlots();

 wrap.addEventListener("click",e=>{if(e.target===wrap||e.target.closest('[data-action="close-modal"]'))wrap.remove();});

 form.addEventListener("submit",async e=>{
  e.preventDefault();
  const submitBtn=form.querySelector('[type="submit"]');submitBtn.disabled=true;
  try{
   let finalClientId=clientSelect.value;
   if(finalClientId==="new"){
    const saved=await firebaseWorkspaceAdapter.saveClient({tenantId,name:form.elements.newClientName.value.trim(),phone:form.elements.newClientPhone.value.trim()});
    finalClientId=saved.clientId;
   }
   const timeVal=timeSelect.value;if(!timeVal)throw new Error("Selecione um horário.");
   const curTenant=(firebaseWorkspaceSession?.tenants||[]).find(t=>t.tenantId===tenantId);
   const startAtMs=toTzMs(dateInput.value,timeVal,curTenant?.timezone||"America/Sao_Paulo");
   await firebaseWorkspaceAdapter.createAppointment({
    tenantId,professionalId:proSelect.value,serviceId:serviceSelect.value,clientId:finalClientId,startAtMs,notes:form.elements.notes.value.trim()
   });
   wrap.remove();render();toast("Agendamento criado com sucesso.");
  }catch(err){availMsg.textContent=err.message||"Não foi possível criar o agendamento.";submitBtn.disabled=false;}
 });
}

document.addEventListener("submit",async e=>{
 const form=e.target;
 if(!firebaseMode||!["firebaseServiceForm","firebaseProfessionalForm"].includes(form.id))return;
 e.preventDefault();
 const values=new FormData(form),isService=form.id==="firebaseServiceForm";
 try{
  const payload={kind:isService?"service":"professional",itemId:String(values.get("itemId")||""),name:String(values.get("name")||"").trim()};
  if(isService){payload.durationMinutes=Number(values.get("durationMinutes"));payload.priceMinor=Number(values.get("priceMinor"));payload.currency=String(values.get("currency")||"").trim().toUpperCase();}
  else{payload.color=String(values.get("color")||"#6366f1");payload.bio=String(values.get("bio")||"").trim();}
  await firebaseWorkspaceAdapter.saveCatalogItem(payload);
  firebaseCatalog=null;render();toast(isService?"Serviço guardado.":"Profissional guardado.");
 }catch(error){toast(error.message||"Não foi possível guardar o cadastro.");}
});
document.addEventListener("submit",async e=>{
 const form=e.target;
 if(!firebaseMode||!["workspaceNameForm","publicSlugForm","publicBrandingForm"].includes(form.id))return;
 e.preventDefault();
 const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
 const values=new FormData(form);
 try{
  if(form.id==="workspaceNameForm"){
   const btn=form.querySelector('[type="submit"]');
   if(btn)btn.disabled=true;
   try{
    await renameCurrentWorkspace(String(values.get("name")||"").trim());
   }finally{
    if(btn&&document.contains(btn))btn.disabled=false;
   }
   return;
  }
  if(form.id==="publicSlugForm"){
   const slug=String(values.get("slug")||"").trim().toLowerCase();
   const result=await firebaseWorkspaceAdapter.updateTenantSlug({tenantId,slug});
   firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
   render();
   toast(result.unchanged?"Este já é o endereço atual.":"Endereço público atualizado com sucesso.");
   return;
  }
  let logoDataUrl=form.dataset.currentLogo||"";
  const file=form.elements.logo.files?.[0];
  if(file){
   if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Escolha um logotipo PNG, JPG ou WebP.");
   logoDataUrl=await compressImageToDataUrl(file,{maxDim:480,maxBytes:220000,keepPngIfSmall:true});
  }
  const depositEnabled=Boolean(form.elements.depositEnabled?.checked);
  const depositPercent=depositEnabled?Math.min(100,Math.max(5,Math.round(Number(values.get("depositPercent")||30)))):0;
  const bgMode=["default","color","image"].includes(String(values.get("bgMode")||"default"))?String(values.get("bgMode")||"default"):"default";
  const bgColor=String(values.get("bgColor")||"#0d2230");
  const bgImageDataUrl=typeof window.__bookeiBgImageDraft==="string"?window.__bookeiBgImageDraft:"";
  const galleryImages=Array.isArray(window.__bookeiGalleryDraft)?window.__bookeiGalleryDraft.slice(0,6):[];
  const branding={
   name:String(values.get("name")||"").trim(),
   bio:String(values.get("bio")||"").trim(),
   location:String(values.get("location")||"").trim(),
   phone:String(values.get("phone")||"").trim(),
   instagram:String(values.get("instagram")||"").trim(),
   facebook:String(values.get("facebook")||"").trim(),
   description:String(values.get("description")||"").trim(),
   logoDataUrl,
   primaryColor:String(values.get("primaryColor")||"#6366f1"),
   accentColor:String(values.get("accentColor")||"#14b8a6"),
   bgMode,
   bgColor,
   bgImageDataUrl,
   galleryImages,
   layout:String(values.get("layout")||"classic"),
   defaultBookingFlow:String(values.get("defaultBookingFlow")||"pro")==="date"?"date":"pro",
   whatsappConfirmEnabled:Boolean(form.elements.whatsappConfirmEnabled?.checked),
   depositEnabled,
   depositPercent,
   depositPixKey:String(values.get("depositPixKey")||"").trim(),
   depositNote:String(values.get("depositNote")||"").trim()
  };
  await firebaseWorkspaceAdapter.updateTenantBranding({tenantId,branding});
  firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
  render();toast("Página pública personalizada e salva.");
 }catch(error){toast(error.message||"Não foi possível salvar as alterações.");}
});
document.addEventListener("click",async e=>{
 const button=e.target.closest('[data-action]');
 if(!button||!firebaseMode)return;
 if(button.dataset.action==="clear-catalog-form"){const form=button.closest(".panel")?.querySelector("form");form?.reset();if(form?.elements.itemId)form.elements.itemId.value="";return;}
 if(button.dataset.action==="reset-brand-colors"){
  const form=document.getElementById("publicBrandingForm");
  if(form){
   if(form.elements.primaryColor)form.elements.primaryColor.value="#6366f1";
   if(form.elements.accentColor)form.elements.accentColor.value="#14b8a6";
   if(form.elements.bgMode)form.elements.bgMode.value="default";
   if(form.elements.bgColor)form.elements.bgColor.value="#0d2230";
   const colorWrap=document.getElementById("brandingBgColorWrap");if(colorWrap)colorWrap.hidden=true;
   const imgWrap=document.getElementById("brandingBgImageWrap");if(imgWrap)imgWrap.hidden=true;
   toast(t("Cores originais Bookei restauradas. Clique em Salvar para aplicar.","Przywrócono domyślne kolory Bookei. Kliknij Zapisz.","Original Bookei colors restored. Click Save to apply."));
  }
  return;
 }
 if(button.dataset.action==="remove-bg-image"){
  window.__bookeiBgImageDraft="";
  const prev=document.getElementById("brandingBgPreview");
  if(prev)prev.innerHTML='<span>'+t("Nenhuma imagem selecionada (redimensionada automaticamente)","Brak zdjęcia w tle (optymalizowane automatycznie)","No image selected (auto-resized)")+'</span>';
  const inp=document.getElementById("brandingBgImageInput");if(inp)inp.value="";
  return;
 }
 if(button.dataset.action==="remove-gallery-img"){
  const idx=Number(button.dataset.idx);
  if(Array.isArray(window.__bookeiGalleryDraft)&&idx>=0&&idx<window.__bookeiGalleryDraft.length){
   window.__bookeiGalleryDraft.splice(idx,1);
   renderBrandingGalleryDraft();
  }
  return;
 }
 if(button.dataset.action==="set-deposit-pct"){
  const pct=Number(button.dataset.pct||30);
  const input=document.getElementById("brandingDepositPercent");
  if(input)input.value=String(pct);
  document.querySelectorAll(".deposit-pct-pill").forEach(el=>el.classList.toggle("is-active",Number(el.dataset.pct)===pct));
  return;
 }
 if(button.dataset.action==="edit-catalog"){
  const form=document.getElementById(button.dataset.kind==="service"?"firebaseServiceForm":"firebaseProfessionalForm");
  if(!form)return;
  form.elements.itemId.value=button.dataset.id||"";
  form.elements.name.value=button.dataset.name||"";
  if(button.dataset.kind==="service"){form.elements.durationMinutes.value=button.dataset.duration||30;form.elements.priceMinor.value=button.dataset.price||0;form.elements.currency.value=button.dataset.currency||"PLN";}
  else{
   form.elements.color.value=button.dataset.color||"#6366f1";
   if(form.elements.bio)form.elements.bio.value=button.dataset.bio||"";
  }
  form.scrollIntoView({behavior:"smooth",block:"center"});form.elements.name.focus();return;
 }
 if(button.dataset.action==="deactivate-catalog"){
  if(!window.confirm("Desativar este cadastro? Ele deixará de estar disponível para novos agendamentos."))return;
  try{await firebaseWorkspaceAdapter.saveCatalogItem({kind:button.dataset.kind,itemId:button.dataset.id,status:"inactive"});firebaseCatalog=null;render();toast("Cadastro desativado.");}
  catch(error){toast(error.message||"Não foi possível desativar.");}
 }
 if(button.dataset.action==="open-appointment-notes"){
  const appt=firebaseAppointmentsById.get(button.dataset.id);
  if(!appt)return;
  const wrap=document.createElement("div");wrap.className="modal-backdrop";
  const answers=Array.isArray(appt.intakeAnswers)?appt.intakeAnswers:[];
  const answersHtml=answers.length
   ?answers.map(x=>'<div style="padding:8px 10px;background:#f8f9fc;border:1px solid var(--line);border-radius:8px;margin-bottom:8px;"><small style="display:block;color:#647087;font-weight:600;">'+escapeHTML(x.label)+'</small><div style="font-size:12px;margin-top:2px;">'+escapeHTML(x.answer)+'</div></div>').join("")
   :'<p style="font-size:12px;color:#7d8798;margin:4px 0 12px;">'+t("Nenhuma resposta pré-consulta registada.","Brak odpowiedzi z ankiety.","No pre-visit intake answers recorded.")+'</p>';
  const consentBadge=appt.consentAcceptedAt
   ?'<p style="font-size:11px;color:#159b72;margin:4px 0 12px;">✓ '+t("Consentimento aceito em ","Zgoda zaakceptowana: ","Consent accepted: ")+escapeHTML(new Date(appt.consentAcceptedAt).toLocaleString(I18N.locale,{dateStyle:"short",timeStyle:"short"}))+'</p>'
   :'';
  wrap.innerHTML='<form class="modal" id="firebaseAppointmentNotesForm" style="max-width:520px;"><h2>'+escapeHTML(appt.clientName||t("Agendamento","Wizyta","Appointment"))+'</h2><p>'+escapeHTML((appt.serviceName||"")+" · "+(appt.proName||"")+" · "+new Date(appt.startAtMs).toLocaleString(I18N.locale,{dateStyle:"short",timeStyle:"short"}))+'</p>'+
   '<div style="margin-bottom:14px;"><strong style="font-size:12px;display:block;margin-bottom:6px;">'+t("Ficha pré-consulta","Ankieta przed wizytą","Pre-visit intake")+'</strong>'+answersHtml+consentBadge+'</div>'+
   '<div class="form-field"><label>'+t("Notas privadas da sessão","Prywatne notatki z sesji","Private session notes")+'</label><textarea name="notes" rows="5" maxlength="1000" placeholder="'+t("Anote observações para a próxima sessão...","Zapisz uwagi przed kolejną wizytą...","Add private session notes or follow-up plan...")+'">'+escapeHTML(appt.notes||"")+'</textarea></div>'+
   '<small style="display:block;color:#8a94a5;font-size:10px;margin:6px 0 14px;">'+t("Visível apenas para a equipe autenticada. Não é um prontuário eletrônico (EHR) certificado.","Widoczne wyłącznie dla zespołu. Nie jest certyfikowanym systemem EHR.","Visible only to clinic staff. Not a certified medical EHR.")+'</small>'+
   '<div class="modal-actions"><button type="button" class="secondary-btn" data-action="close-modal">'+t("Fechar","Zamknij","Close")+'</button><button type="submit" class="primary-btn">'+t("Salvar notas","Zapisz notatki","Save notes")+'</button></div></form>';
  document.body.append(wrap);
  wrap.addEventListener("click",ev=>{if(ev.target===wrap||ev.target.closest('[data-action="close-modal"]'))wrap.remove();});
  wrap.querySelector("form").addEventListener("submit",async ev=>{
   ev.preventDefault();
   const btn=ev.target.querySelector('[type="submit"]');btn.disabled=true;
   try{
    const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
    await firebaseWorkspaceAdapter.saveAppointmentNotes({tenantId,appointmentId:appt.id,notes:ev.target.elements.notes.value});
    wrap.remove();render();toast(t("Notas da sessão salvas.","Notatki zapisane.","Session notes saved."));
   }catch(err){toast(err.message||t("Erro ao salvar notas.","Błąd zapisu notatek.","Could not save notes."));btn.disabled=false;}
  });
  return;
 }
 if(button.dataset.action==="new-firebase-appointment"){openFirebaseAppointmentModal();return;}
 if(button.dataset.action==="cancel-firebase-appointment"){
  const reason=window.prompt("Motivo do cancelamento (opcional):","Cancelado pelo operador");
  if(reason===null)return;
  try{
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   await firebaseWorkspaceAdapter.cancelAppointment({tenantId,appointmentId:button.dataset.id,reason:reason.trim()});
   render();toast("Agendamento cancelado com sucesso.");
  }catch(err){toast(err.message||"Não foi possível cancelar o agendamento.");}
  return;
 }
 if(button.dataset.action==="update-appointment-status"){
  try{
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   await firebaseWorkspaceAdapter.updateAppointmentStatus({tenantId,appointmentId:button.dataset.id,status:button.dataset.status});
   render();toast("Estado atualizado com sucesso.");
  }catch(err){toast(err.message||"Não foi possível atualizar o estado.");}
  return;
 }
 if(button.dataset.action==="remove-block"){
  if(!window.confirm("Remover este bloqueio de horário?"))return;
  try{
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   await firebaseWorkspaceAdapter.saveScheduleBlock({tenantId,blockId:button.dataset.id,date:button.dataset.date,remove:true});
   render();toast("Bloqueio removido.");
  }catch(err){toast(err.message||"Não foi possível remover o bloqueio.");}
  return;
 }
 if(button.dataset.action==="copy-public-link"){
  if(button.dataset.url){
   navigator.clipboard.writeText(button.dataset.url);
   toast("Link copiado para a área de transferência!");
  }
  return;
 }
 if(button.dataset.action==="copy-pix-key"||button.dataset.action==="copy-pix-brcode"||button.dataset.action==="copy-blik-phone"||button.dataset.action==="copy-blik-title"){
  const val=button.dataset.value||"";
  if(val){
   navigator.clipboard?.writeText(val).catch(()=>{});
   if(button.dataset.action==="copy-blik-phone")toast("Skopiowano numer BLIK: 786 847 620!");
   else if(button.dataset.action==="copy-blik-title")toast("Skopiowano tytuł przelewu BLIK!");
   else toast(button.dataset.action==="copy-pix-key"?"Chave Pix 34776327880 copiada!":"Código Pix Copia e Cola copiado!");
  }
  return;
 }
 if(button.dataset.action==="stripe-currency"){
  const cur=String(button.dataset.currency||"").toUpperCase();
  if(cur){window.__bookeiStripeCurrency=cur;render();}
  return;
 }
 if(button.dataset.action==="open-stripe-portal"){
  button.disabled=true;
  try{
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   const res=await firebaseWorkspaceAdapter.createStripePortalSession({tenantId});
   if(res?.portalUrl){window.location.href=res.portalUrl;return;}
   toast(t("Não foi possível abrir o portal Stripe.","Nie udało się otworzyć portalu Stripe."));
  }catch(err){
   toast(err.message||t("Não foi possível abrir o portal Stripe.","Nie udało się otworzyć portalu Stripe."));
  }
  button.disabled=false;
  return;
 }
 if(button.dataset.action==="check-asaas-payment"){
  button.disabled=true;
  try{
   firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   const billingCheck=await firebaseWorkspaceAdapter.getBillingStatus({tenantId});
   if(billingCheck?.access?.status==="active"&&billingCheck?.access?.allowed){
    window.__bookeiAsaasCharge=null;
    toast("✓ Pagamento Pix confirmado! Sua conta Bookei foi liberada por +30 dias.");
   }else{
    toast("Ainda aguardando confirmação do banco. Assim que compensar, a liberação é automática.");
   }
   render();
  }catch(err){
   toast(err.message||"Não foi possível verificar o status agora.");
   button.disabled=false;
  }
  return;
 }
 if(button.dataset.action==="settings-tab"){
  const tab=button.dataset.tab||"hours";
  state.settingsTab=tab;
  document.querySelectorAll(".settings-tab").forEach(el=>el.classList.toggle("is-active",el.dataset.tab===tab));
  document.querySelectorAll(".settings-tab-pane").forEach(el=>{el.hidden=el.dataset.settingsPane!==tab;});
  return;
 }
 if(button.dataset.action==="copy-mon-weekdays"){
  const form=document.getElementById("firebaseCompanyScheduleForm");
  if(!form)return;
  const monOpen=Boolean(form.elements["open-1"]?.checked);
  const fields=["start","end","break-start","break-end","start2","end2"];
  [2,3,4,5].forEach(d=>{
   const cb=form.elements["open-"+d];
   if(cb){
    cb.checked=monOpen;
    const row=cb.closest(".multi-period-row");
    if(row){
     row.classList.toggle("is-closed",!monOpen);
     const pill=row.querySelector(".day-status-pill");
     if(pill)pill.textContent=monOpen?t("Aberto","Otwarte","Open"):t("Fechado","Zamknięte","Closed");
    }
   }
   fields.forEach(k=>{
    if(form.elements[k+"-1"]&&form.elements[k+"-"+d]){
     form.elements[k+"-"+d].value=form.elements[k+"-1"].value;
    }
   });
  });
  toast(t("Horário de segunda copiado para terça a sexta. Clique em Salvar para confirmar.","Godziny poniedziałku skopiowane na wtorek–piątek. Kliknij Zapisz.","Copied Monday hours to Tue–Fri. Click Save clinic hours to apply."));
  return;
 }
 if(button.dataset.action==="admin-filter"){
  state.adminFilter=button.dataset.filter||"all";
  if(window.__bookeiAdminData)content.innerHTML=renderPlatformAdminHtml(window.__bookeiAdminData);
  return;
 }
 if(button.dataset.action==="admin-sub"){
  const targetTenantId=button.dataset.tenantId||"";
  const subAction=button.dataset.subAction||"";
  const days=Number(button.dataset.days||30);
  const planId=button.dataset.plan||"founder-20";
  if(!targetTenantId||!subAction)return;
  if(subAction==="expire"&&!window.confirm("Bloquear o acesso desta empresa imediatamente?"))return;
  button.disabled=true;
  try{
   await firebaseWorkspaceAdapter.adminUpdateSubscription({tenantId:targetTenantId,action:subAction,days,planId});
   firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
   toast(subAction==="activate"?"Conta liberada por +"+days+" dias!":subAction==="extend_trial"?"Teste estendido por +"+days+" dias!":"Acesso bloqueado.");
   render();
  }catch(err){
   toast(err.message||"Não foi possível atualizar a assinatura.");
   button.disabled=false;
  }
  return;
 }
});
document.addEventListener("change",e=>{
 if(e.target?.id==="adminSortSelect"){
  state.adminSort=e.target.value||"blocked_first";
  if(window.__bookeiAdminData)content.innerHTML=renderPlatformAdminHtml(window.__bookeiAdminData);
  return;
 }
 const input=e.target?.closest?.("input[data-toggle-day]");
 if(!input)return;
 const row=input.closest(".multi-period-row");
 if(!row)return;
 const isOpen=Boolean(input.checked);
 row.classList.toggle("is-closed",!isOpen);
 const pill=row.querySelector(".day-status-pill");
 if(pill){
  const isPro=String(input.dataset.toggleDay||"").startsWith("pro-");
  pill.textContent=isOpen
   ?(isPro?t("Trabalha","Pracuje","Working"):t("Aberto","Otwarte","Open"))
   :(isPro?t("Folga","Wolne","Off"):t("Fechado","Zamknięte","Closed"));
 }
});
document.addEventListener("input",e=>{
 if(e.target?.id==="adminSearchInput"){
  state.adminSearch=e.target.value||"";
  const pos=e.target.selectionStart||state.adminSearch.length;
  if(window.__bookeiAdminData){
   content.innerHTML=renderPlatformAdminHtml(window.__bookeiAdminData);
   const next=document.getElementById("adminSearchInput");
   if(next){next.focus();try{next.setSelectionRange(pos,pos);}catch{}}
  }
 }
});
document.addEventListener("submit",async e=>{
 const form=e.target;
 if(!firebaseMode)return;
 if(form.id==="stripeCheckoutForm"){
  e.preventDefault();
  const btn=form.querySelector('button[type="submit"]');
  if(btn){btn.disabled=true;btn.textContent=t("Redirecionando para o Stripe...","Przekierowywanie do Stripe...");}
  try{
   const values=new FormData(form);
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   const currency=String(values.get("currency")||window.__bookeiStripeCurrency||"BRL").toUpperCase();
   const tier=String(values.get("tier")||"solo").toLowerCase();
   window.__bookeiStripeCurrency=currency;
   window.__bookeiStripeTier=tier;
   const res=await firebaseWorkspaceAdapter.createStripeCheckoutSession({tenantId,currency,tier});
   if(res?.checkoutUrl){
    window.location.href=res.checkoutUrl;
    return;
   }
   throw new Error(t("Stripe não retornou o link de pagamento.","Stripe nie zwrócił linku do płatności."));
  }catch(err){
   toast(err.message||t("Não foi possível iniciar o checkout Stripe.","Nie udało się uruchomić płatności Stripe."));
   if(btn){btn.disabled=false;btn.textContent=t("Assinar com Cartão via Stripe →","Przejdź do płatności Stripe →");}
  }
  return;
 }
 if(form.id==="asaasPixForm"){
  e.preventDefault();
  const btn=form.querySelector('button[type="submit"]');
  if(btn){btn.disabled=true;btn.textContent="Gerando Pix no Asaas...";}
  try{
   const values=new FormData(form);
   const tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
   const res=await firebaseWorkspaceAdapter.createAsaasPixSubscription({
    tenantId,
    planId:String(values.get("planId")||"").trim(),
    payerName:String(values.get("payerName")||"").trim(),
    cpfCnpj:String(values.get("cpfCnpj")||"").trim(),
    mobilePhone:String(values.get("mobilePhone")||"").trim()
   });
   window.__bookeiAsaasCharge={...res,tenantId};
   toast("QR Code Pix gerado! Assim que pagar, sua conta libera automaticamente.");
   render();
  }catch(err){
   toast(err.message||"Não foi possível gerar o Pix no Asaas.");
   if(btn){btn.disabled=false;btn.textContent="Gerar QR Code Pix Automático";}
  }
  return;
 }
 if(form.id!=="pixReportForm")return;
 e.preventDefault();
 const btn=form.querySelector('button[type="submit"]');
 if(btn)btn.disabled=true;
 try{
  const values=new FormData(form);
  const res=await firebaseWorkspaceAdapter.reportPixPayment({
   payerName:String(values.get("payerName")||"").trim(),
   note:String(values.get("note")||"").trim()
  });
  firebaseWorkspaceSession=await firebaseWorkspaceAdapter.getSession();
  toast(res.message||"Aviso de Pix enviado com sucesso!");
  render();
 }catch(err){
  toast(err.message||"Não foi possível enviar o aviso de Pix.");
  if(btn)btn.disabled=false;
 }
});
document.addEventListener("submit",async e=>{
 const form=e.target;if(!firebaseMode||form.id!=="firebaseClientForm")return;
 e.preventDefault();
 const values=new FormData(form);
 try{
  await firebaseWorkspaceAdapter.saveClient({
   clientId:String(values.get("clientId")||""),name:String(values.get("name")||"").trim(),
   phone:String(values.get("phone")||"").trim(),email:String(values.get("email")||"").trim(),
   notes:String(values.get("notes")||"").trim()
  });
  render();toast("Cliente guardado com segurança.");
 }catch(error){toast(error.message||"Não foi possível guardar o cliente.");}
});
document.addEventListener("click",async e=>{
 const button=e.target.closest('[data-action]');if(!button||!firebaseMode)return;
 if(button.dataset.action==="clear-client-form"){
  const form=document.getElementById("firebaseClientForm");form?.reset();if(form?.elements.clientId)form.elements.clientId.value="";return;
 }
 if(button.dataset.action==="edit-client"){
  const form=document.getElementById("firebaseClientForm");if(!form)return;
  form.elements.clientId.value=button.dataset.id||"";form.elements.name.value=button.dataset.name||"";
  form.elements.phone.value=button.dataset.phone||"";form.elements.email.value=button.dataset.email||"";
  form.elements.notes.value=button.dataset.notes||"";form.scrollIntoView({behavior:"smooth",block:"center"});form.elements.name.focus();return;
 }
 if(button.dataset.action==="deactivate-client"){
  if(!window.confirm("Desativar este cliente? O histórico de agendamentos será preservado."))return;
  try{await firebaseWorkspaceAdapter.saveClient({clientId:button.dataset.id,status:"inactive"});render();toast("Cliente desativado.");}
  catch(error){toast(error.message||"Não foi possível desativar o cliente.");}
 }
});
document.addEventListener("submit",async e=>{
 if(!firebaseMode)return;
 const f=e.target,tenantId=firebaseWorkspaceAdapter?.getSelectedTenantId();
 if(!tenantId)return;
 if(f.id==="firebaseCompanyScheduleForm"){
  e.preventDefault();
  try{
   const days={};
   for(let d=0;d<7;d++){
    if(!f.elements["open-"+d]?.checked){days[d]=[];continue;}
    const s=f.elements["start-"+d].value,en=f.elements["end-"+d].value;
    const bs=f.elements["break-start-"+d].value,be=f.elements["break-end-"+d].value;
    const s2=f.elements["start2-"+d].value,e2=f.elements["end2-"+d].value;
    const periods=[{start:s,end:en,breaks:bs?[{start:bs,end:be}]:[]}];
    if(s2&&e2)periods.push({start:s2,end:e2,breaks:[]});
    days[d]=periods;
   }
   await firebaseWorkspaceAdapter.saveScheduleSettings({tenantId,scope:"company",days});
   render();toast("Horário da empresa guardado com sucesso.");
  }catch(err){toast(err.message||"Erro ao guardar horário.");}
 }else if(f.id==="firebaseProfessionalScheduleForm"){
  e.preventDefault();
  try{
   const proId=f.elements.professionalId.value,days={};
   for(let d=0;d<7;d++){
    if(!f.elements["pro-open-"+d]?.checked){days[d]=[];continue;}
    const s=f.elements["pro-start-"+d].value,en=f.elements["pro-end-"+d].value;
    const bs=f.elements["pro-break-start-"+d].value,be=f.elements["pro-break-end-"+d].value;
    days[d]=[{start:s,end:en,breaks:bs?[{start:bs,end:be}]:[]}];
   }
   await firebaseWorkspaceAdapter.saveScheduleSettings({tenantId,scope:"professional",professionalId:proId,days});
   render();toast("Horário do profissional guardado.");
  }catch(err){toast(err.message||"Erro ao guardar horário do profissional.");}
 }else if(f.id==="firebaseCompanyExceptionForm"){
  e.preventDefault();
  try{
   await firebaseWorkspaceAdapter.saveScheduleException({
    tenantId,kind:"companyClosure",startDate:f.elements.startDate.value,endDate:f.elements.endDate.value||f.elements.startDate.value,reason:f.elements.reason.value.trim()
   });
   render();toast("Fechamento registado com sucesso.");
  }catch(err){toast(err.message||"Erro ao registar fechamento.");}
 }else if(f.id==="firebaseProExceptionForm"){
  e.preventDefault();
  try{
   await firebaseWorkspaceAdapter.saveScheduleException({
    tenantId,kind:"professionalAbsence",professionalId:f.elements.professionalId.value,startDate:f.elements.startDate.value,endDate:f.elements.endDate.value||f.elements.startDate.value,reason:f.elements.reason.value.trim()
   });
   render();toast("Ausência do profissional registada.");
  }catch(err){toast(err.message||"Erro ao registar ausência.");}
 }else if(f.id==="firebaseBlockForm"){
  e.preventDefault();
  try{
   await firebaseWorkspaceAdapter.saveScheduleBlock({
    tenantId,date:f.elements.date.value,start:f.elements.start.value,end:f.elements.end.value,professionalId:f.elements.professionalId.value||"",reason:f.elements.reason.value.trim()
   });
   render();toast("Bloqueio de horário guardado.");
  }catch(err){toast(err.message||"Erro ao registar bloqueio.");}
 }else if(f.id==="firebaseNotificationSettingsForm"){
  e.preventDefault();
  try{
   await firebaseWorkspaceAdapter.saveNotificationSettings({
    tenantId,
    remindersEnabled:Boolean(f.elements.remindersEnabled?.checked),
    whatsappReminders:Boolean(f.elements.whatsappReminders?.checked),
    reminderHoursBefore:Number(f.elements.reminderHoursBefore?.value),
    cancellationCutoffHours:Number(f.elements.cancellationCutoffHours?.value),
    language:String(f.elements.language?.value||"en")
   });
   render();toast(t("Configurações de lembretes salvas.","Ustawienia przypomnień zapisane.","Reminder settings saved."));
  }catch(err){toast(err.message||t("Erro ao salvar lembretes.","Błąd zapisu ustawień.","Could not save reminder settings."));}
 }else if(f.id==="firebaseIntakeSettingsForm"){
  e.preventDefault();
  try{
   const questions=[];
   for(let i=0;i<5;i++){
    const label=String(f.elements["intakeLabel-"+i]?.value||"").trim();
    if(!label)continue;
    questions.push({
     id:String(f.elements["intakeId-"+i]?.value||("q"+(i+1))).trim(),
     label,
     required:Boolean(f.elements["intakeReq-"+i]?.checked)
    });
   }
   await firebaseWorkspaceAdapter.saveIntakeSettings({
    tenantId,
    enabled:Boolean(f.elements.intakeEnabled?.checked),
    consentRequired:Boolean(f.elements.consentRequired?.checked),
    consentText:String(f.elements.consentText?.value||"").trim(),
    questions
   });
   render();toast(t("Ficha pré-consulta salva.","Ankieta przed wizytą zapisana.","Intake form settings saved."));
  }catch(err){toast(err.message||t("Erro ao salvar ficha pré-consulta.","Błąd zapisu ankiety.","Could not save intake form."));}
 }
});
document.addEventListener("submit",e=>{if(e.target.id==="professionalScheduleForm"){e.preventDefault();const f=e.target,person=f.elements.professional.value,next={};for(const d of [1,2,3,4,5,6,0]){if(!f.elements["open-"+d].checked){next[d]=[];continue;}const start=f.elements["start-"+d].value,end=f.elements["end-"+d].value,bs=f.elements["break-start-"+d].value,be=f.elements["break-end-"+d].value,company=state.companySchedule[d]||[];if(!start||!end||start>=end||!company.some(p=>start>=p.start&&end<=p.end)){toast("O horário individual deve estar dentro do horário da empresa.");return;}if((bs&&!be)||(!bs&&be)||(bs&&!(start<bs&&bs<be&&be<end))){toast("Intervalo inválido.");return;}const start2=f.elements["start2-"+d].value,end2=f.elements["end2-"+d].value,periods=[{start,end,breaks:bs?[{start:bs,end:be}]:[]}];if((start2&&!end2)||(!start2&&end2)||(start2&&start2>=end2)){toast("Verifique o segundo período.");return;}if(start2){if(start2<end){toast("O segundo período deve começar após o primeiro.");return;}if(!company.some(p=>start2>=p.start&&end2<=p.end)){toast("O segundo período deve estar dentro do horário da empresa.");return;}periods.push({start:start2,end:end2,breaks:[]});}next[d]=periods;}state.professionalSchedules[person]=next;persistDemoState();render();toast("Horário individual atualizado.");}});
function loadProfessionalSchedule(person){const f=document.getElementById("professionalScheduleForm");if(!f)return;for(const d of [1,2,3,4,5,6,0]){const ps=state.professionalSchedules[person]?.[d]||[],p=ps[0],q=ps[1],row=f.querySelector('[name="open-'+d+'"]').closest(".multi-period-row");row.querySelector('[name="open-'+d+'"]').checked=!!ps.length;for(const [k,v] of [["start",p?.start||"09:00"],["end",p?.end||"18:00"],["break-start",p?.breaks?.[0]?.start||""],["break-end",p?.breaks?.[0]?.end||""],["start2",q?.start||""],["end2",q?.end||""]]){const el=row.querySelector('[name="'+k+'-'+d+'"]');if(el){el.value=v;el.disabled=!ps.length;}}}}
document.addEventListener("change",e=>{if(e.target.matches('#professionalScheduleForm [name="professional"]'))loadProfessionalSchedule(e.target.value);if(e.target.matches('#professionalScheduleForm input[type="checkbox"]'))e.target.closest(".schedule-edit-row").querySelectorAll('input[type="time"]').forEach(x=>x.disabled=!e.target.checked);});
document.addEventListener("submit",e=>{if(e.target.id==="companyScheduleForm"){e.preventDefault();const f=e.target,next={};for(let d=0;d<7;d++){if(!f.elements["open-"+d].checked){next[d]=[];continue;}const s=f.elements["start-"+d].value,en=f.elements["end-"+d].value,bs=f.elements["break-start-"+d].value,be=f.elements["break-end-"+d].value;if(!s||!en||s>=en){toast("Verifique abertura e encerramento.");return;}if((bs&&!be)||(!bs&&be)||(bs&&!(s<bs&&bs<be&&be<en))){toast("O intervalo deve estar dentro do funcionamento.");return;}const s2=f.elements["start2-"+d].value,e2=f.elements["end2-"+d].value,periods=[{start:s,end:en,breaks:bs?[{start:bs,end:be}]:[]}];if((s2&&!e2)||(!s2&&e2)|| (s2&&s2>=e2)){toast("Verifique o segundo período.");return;}if(s2){if(s2<en){toast("O segundo período deve começar após o primeiro.");return;}periods.push({start:s2,end:e2,breaks:[]});}next[d]=periods;}state.companySchedule=next;persistDemoState();render();toast("Horário da empresa atualizado nesta demonstração.");}else if(e.target.id==="exceptionForm"){e.preventDefault();state.exceptions.push({date:e.target.elements.date.value,label:e.target.elements.label.value.trim()});persistDemoState();render();toast("Exceção adicionada.");}});
document.addEventListener("change",e=>{if(e.target.matches('input[type="checkbox"][name^="open-"]'))e.target.closest(".schedule-edit-row").querySelectorAll('input[type="time"]').forEach(x=>x.disabled=!e.target.checked);});
document.addEventListener("click",e=>{const remove=e.target.closest('[data-action="remove-exception"]');if(remove){state.exceptions.splice(Number(remove.dataset.index),1);persistDemoState();render();return;}const nav=e.target.closest("[data-view]");if(nav){state.view=nav.dataset.view;state.query="";render();document.getElementById("sidebar").classList.remove("open");return;}const action=e.target.closest("[data-action]")?.dataset.action;if(!action)return;if(action==="new-appointment"){if(firebaseMode)openFirebaseAppointmentModal();else modal();}else if(action==="week-prev"){state.weekOffset--;render();}else if(action==="week-next"){state.weekOffset++;render();}else if(action==="week-current"){state.weekOffset=0;render();}else if(action==="today"){state.weekOffset=0;state.view="calendar";render();}else if(action==="preview")toast("A página pública será disponibilizada após a implementação do backend.");});
function compressImageToDataUrl(file,{maxDim=1000,maxBytes=150000,keepPngIfSmall=false}={}){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error("Não foi possível ler a imagem."));
  reader.onload=()=>{
   const raw=String(reader.result||"");
   if(keepPngIfSmall&&file.type==="image/png"&&raw.length<=maxBytes){resolve(raw);return;}
   const img=new Image();
   img.onerror=()=>reject(new Error("Formato de imagem inválido."));
   img.onload=()=>{
    let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
    if(w>maxDim||h>maxDim){
     const scale=maxDim/Math.max(w,h);
     w=Math.max(1,Math.round(w*scale));
     h=Math.max(1,Math.round(h*scale));
    }
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d");
    ctx.drawImage(img,0,0,w,h);
    let out="";
    for(const q of [0.82,0.72,0.62,0.50,0.40]){
     out=canvas.toDataURL("image/jpeg",q);
     if(out.length<=maxBytes)break;
    }
    if(out.length>maxBytes){
     const shrink=Math.sqrt(maxBytes/out.length)*0.9;
     canvas.width=Math.max(120,Math.round(w*shrink));
     canvas.height=Math.max(120,Math.round(h*shrink));
     ctx.drawImage(img,0,0,canvas.width,canvas.height);
     out=canvas.toDataURL("image/jpeg",0.68);
    }
    resolve(out);
   };
   img.src=raw;
  };
  reader.readAsDataURL(file);
 });
}
function renderBrandingGalleryDraft(){
 const grid=document.getElementById("brandingGalleryGrid");
 const badge=document.getElementById("brandingGalleryCount");
 const list=Array.isArray(window.__bookeiGalleryDraft)?window.__bookeiGalleryDraft:[];
 if(badge)badge.textContent=list.length+"/6";
 if(grid){
  grid.innerHTML=list.map((src,idx)=>'<div class="branding-gallery-thumb"><img src="'+escapeHTML(src)+'" alt="Foto '+(idx+1)+'"><button type="button" data-action="remove-gallery-img" data-idx="'+idx+'" aria-label="Remover foto">×</button></div>').join("");
 }
}
function normalizeSocialUrl(value,network){
 const raw=String(value||"").trim();
 if(!raw)return "";
 if(/^https?:\/\//i.test(raw)){
  try{
   const u=new URL(raw);
   const host=u.hostname.toLowerCase();
   if(network==="instagram"&&(host.includes("instagram.com")||host.includes("instagr.am")))return u.toString();
   if(network==="facebook"&&(host.includes("facebook.com")||host.includes("fb.com")||host.includes("fb.me")))return u.toString();
  }catch{return "";}
  return "";
 }
 const handle=raw.replace(/^@+/,"").replace(/^\/+|\/+$/g,"").replace(/\s+/g,"");
 if(!handle)return "";
 return network==="instagram"?("https://instagram.com/"+encodeURIComponent(handle)):("https://facebook.com/"+encodeURIComponent(handle));
}
function isLightHexColor(hex){
 if(!/^#[0-9a-fA-F]{6}$/.test(hex||""))return false;
 const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
 return (0.299*r+0.587*g+0.114*b)/255>0.62;
}
document.addEventListener("change",async e=>{
 if(e.target.id==="brandingBgModeSelect"){
  const mode=e.target.value;
  const cw=document.getElementById("brandingBgColorWrap");if(cw)cw.hidden=mode!=="color";
  const iw=document.getElementById("brandingBgImageWrap");if(iw)iw.hidden=mode!=="image";
 }
 if(e.target.id==="brandingBgImageInput"){
  const file=e.target.files?.[0];
  if(!file)return;
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)){toast(t("Escolha uma imagem PNG, JPG ou WebP.","Wybierz obraz PNG, JPG lub WebP.","Choose a PNG, JPG, or WebP image."));return;}
  try{
   const dataUrl=await compressImageToDataUrl(file,{maxDim:1200,maxBytes:210000});
   window.__bookeiBgImageDraft=dataUrl;
   const prev=document.getElementById("brandingBgPreview");
   if(prev)prev.innerHTML='<img src="'+escapeHTML(dataUrl)+'" alt="Fundo"><button type="button" class="secondary-btn" data-action="remove-bg-image">'+t("Remover","Usuń","Remove")+'</button>';
   toast(t("Imagem de fundo otimizada! Clique em Salvar para aplicar.","Zdjęcie tła gotowe! Kliknij Zapisz.","Background image ready! Click Save to apply."));
  }catch(err){toast(err.message||"Erro ao processar imagem.");}
 }
 if(e.target.id==="brandingGalleryInput"){
  const files=Array.from(e.target.files||[]);
  if(!files.length)return;
  if(!Array.isArray(window.__bookeiGalleryDraft))window.__bookeiGalleryDraft=[];
  const slotsLeft=Math.max(0,6-window.__bookeiGalleryDraft.length);
  if(slotsLeft===0){toast(t("Limite de 6 fotos atingido. Remova uma foto para adicionar outra.","Limit 6 zdjęć osiągnięty. Usuń jedno, aby dodać nowe.","Maximum 6 photos reached. Remove one to add another."));e.target.value="";return;}
  const batch=files.slice(0,slotsLeft);
  try{
   for(const f of batch){
    if(!["image/png","image/jpeg","image/webp"].includes(f.type))continue;
    const dataUrl=await compressImageToDataUrl(f,{maxDim:900,maxBytes:105000});
    window.__bookeiGalleryDraft.push(dataUrl);
   }
   renderBrandingGalleryDraft();
   toast(t("Fotos adicionadas à galeria! Clique em Salvar personalização.","Zdjęcia dodane do galerii! Kliknij Zapisz zmiany.","Photos added to gallery! Click Save branding."));
  }catch(err){toast(err.message||"Erro ao processar foto.");}
  e.target.value="";
 }
 if(e.target.id==="brandingDepositToggle"){const box=document.getElementById("brandingDepositConfig");if(box)box.hidden=!e.target.checked;}
 if(e.target.id==="calendarProfessional"){state.calendarProfessional=e.target.value;render();}
});
document.addEventListener("input",e=>{if(e.target.id==="search"){state.query=e.target.value;const pos=e.target.selectionStart;render();const input=document.getElementById("search");input?.focus();input?.setSelectionRange(pos,pos);}});
document.addEventListener("submit",e=>{if(e.target.id!=="professionalExceptionForm")return;e.preventDefault();const f=e.target,date=f.elements.date.value,endDate=f.elements.endDate.value||date,professional=f.elements.professional.value,label=f.elements.label.value.trim();if(endDate<date){toast("A data final deve ser igual ou posterior à inicial.");return;}if(state.professionalExceptions.some(x=>x.professional===professional&&date<=(x.endDate||x.date)&&endDate>=x.date)){toast("Já existe uma ausência sobreposta para este profissional.");return;}state.professionalExceptions.push({professional,date,endDate,label});persistDemoState();render();toast("Ausência adicionada à agenda.");});
document.addEventListener("click",e=>{const b=e.target.closest('[data-action="remove-prof-exception"]');if(!b)return;state.professionalExceptions.splice(Number(b.dataset.index),1);persistDemoState();render();});
document.getElementById("menuToggle").addEventListener("click",()=>document.getElementById("sidebar").classList.toggle("open"));

function normalizeWhatsAppPhone(phone,market){
 const raw=String(phone||"").trim();
 const digits=raw.replace(/\D+/g,"");
 if(digits.length<7)return "";
 if(raw.startsWith("+"))return digits;
 if(market==="br"&&(digits.length===10||digits.length===11))return "55"+digits;
 if(market==="pl"&&digits.length===9)return "48"+digits;
 return digits;
}

async function initPublicCustomerBooking(slug){
 document.body.classList.add("public-booking-mode");
 const gate=document.getElementById("authGate");if(gate)gate.hidden=true;
 const sidebar=document.getElementById("sidebar");if(sidebar)sidebar.style.display="none";
 const main=document.querySelector(".main-area");if(main)main.style.marginLeft="0";
 const topbar=document.querySelector(".topbar");if(topbar)topbar.style.display="none";
 const footer=document.querySelector(".footer");if(footer)footer.style.display="none";

 content.innerHTML=`<div class="mb-stage"><div class="mb-shell"><div class="mb-sheet" style="text-align:center;padding:36px 24px;"><h2 style="margin:0 0 8px;font:800 18px Manrope;">${t("Carregando agenda...","Ładowanie kalendarza...","Loading booking page...")}</h2><p style="margin:0;font-size:13px;color:#64748b;"><b>${escapeHTML(slug)}</b></p></div></div></div>`;

 try{
  let adapter=firebaseWorkspaceAdapter;
  if(!adapter&&window.BookingFirebaseWorkspace){
   const runtime=window.BookingFirebaseRuntime;
   if(runtime?.ready){
    const fb=await runtime.ready;
    adapter=window.BookingFirebaseWorkspace.createFirebaseWorkspaceAdapter({
     functions:fb.functions,httpsCallable:fb.functionsSdk.httpsCallable,authAdapter:window.BookingAuth.createDemoAdapter(),apiBaseUrl:window.BOOKING_API_BASE_URL||""
    });
   }
  }
  if(!adapter)throw new Error("Comunicação com o backend indisponível.");
  const pageData=await adapter.getPublicBookingPage({slug});
  const tenant=pageData.tenant,services=pageData.services||[],pros=pageData.professionals||[];
  const branding=tenant.branding||{};
  const primary=/^#[0-9a-fA-F]{6}$/.test(branding.primaryColor||"")?branding.primaryColor:"#6366f1";
  const accent=/^#[0-9a-fA-F]{6}$/.test(branding.accentColor||"")?branding.accentColor:"#14b8a6";
  const bgMode=["default","color","image"].includes(branding.bgMode)?branding.bgMode:"default";
  const bgColor=/^#[0-9a-fA-F]{6}$/.test(branding.bgColor||"")?branding.bgColor:"#0d2230";
  const bgImage=typeof branding.bgImageDataUrl==="string"&&/^data:image\/(png|jpeg|webp);base64,/.test(branding.bgImageDataUrl)?branding.bgImageDataUrl:"";
  const galleryImages=Array.isArray(branding.galleryImages)?branding.galleryImages.filter(x=>typeof x==="string"&&/^data:image\/(png|jpeg|webp);base64,/.test(x)).slice(0,6):[];
  const instagramUrl=normalizeSocialUrl(branding.instagram,"instagram");
  const facebookUrl=normalizeSocialUrl(branding.facebook,"facebook");
  const publicName=branding.name||tenant.name;
  const publicBio=String(branding.bio||"").trim();
  const publicDesc=String(branding.description||"").trim();
  const publicLoc=String(branding.location||"").trim();
  const publicPhone=String(branding.phone||"").trim();
  const waPhoneDigits=normalizeWhatsAppPhone(publicPhone,tenant.market);
  const whatsappConfirmEnabled=branding.whatsappConfirmEnabled!==false&&Boolean(waPhoneDigits);
  const depositEnabled=branding.depositEnabled===true&&Number.isInteger(branding.depositPercent)&&branding.depositPercent>=5&&branding.depositPercent<=100;
  const depositPercent=depositEnabled?branding.depositPercent:0;
  const depositPixKey=String(branding.depositPixKey||"").trim();
  const depositNote=String(branding.depositNote||"").trim();
  const closedWeekdays=new Set(Array.isArray(tenant.closedWeekdays)?tenant.closedWeekdays:[0]);

  const pubLang=(I18N.isPl||tenant.market==="pl"||tenant.lang==="pl")?"pl":((tenant.market==="intl"||tenant.lang==="en"||I18N.isEn)?"en":"pt");
  const isPlPublic=pubLang==="pl";
  const isEnPublic=pubLang==="en";
  const pubLocale=isPlPublic?"pl-PL":isEnPublic?"en-GB":"pt-BR";
  const pubCurrency=tenant.currency||(isPlPublic?"PLN":isEnPublic?"USD":"BRL");
  const pubT=(ptStr,plStr,enStr)=>isPlPublic?plStr:isEnPublic?(enStr!==undefined?enStr:ptStr):ptStr;
  const fmtMoney=(minor,cur)=>new Intl.NumberFormat(pubLocale,{style:"currency",currency:cur||pubCurrency}).format((Number(minor)||0)/100);
  const logo=typeof branding.logoDataUrl==="string"&&/^data:image\/(png|jpeg|webp);base64,/.test(branding.logoDataUrl)?branding.logoDataUrl:"";
  const nameInitials=publicName.split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join("").toUpperCase()||"B";

  document.title=publicName+pubT(" — Agendamento Online | Bookei"," — Rezerwacja online | Bookei"," — Online Booking | Bookei");
  const metaDesc=document.querySelector('meta[name="description"]');
  if(metaDesc){
   metaDesc.setAttribute("content",publicBio||publicDesc||pubT("Agende seu horário online em "+publicName+" com confirmação rápida pelo Bookei.","Umów wizytę online w "+publicName+" z szybkim potwierdzeniem przez Bookei.","Book your appointment online at "+publicName+" with Bookei."));
  }

  const intakeData=pageData.intake&&pageData.intake.enabled?pageData.intake:null;
  const intakeQuestions=intakeData&&Array.isArray(intakeData.questions)?intakeData.questions:[];

  // Find first open date starting today (or tomorrow)
  const todayIso=isoDate(new Date());
  let initialDate=todayIso;
  for(let offset=0;offset<14;offset++){
   const cand=addDays(todayIso,offset);
   const wd=new Date(cand+"T12:00:00").getDay();
   if(!closedWeekdays.has(wd)){initialDate=cand;break;}
  }
  const initDateObj=new Date(initialDate+"T12:00:00");

  const mb={
   mode:branding.defaultBookingFlow==="date"?"date":"pro",
   step:1, // 1..4, 5=confirmed
   aboutOpen:false,
   lightboxIdx:-1,
   proId:pros[0]?.id||"",
   serviceId:services[0]?.id||"",
   date:initialDate,
   calYear:initDateObj.getFullYear(),
   calMonth:initDateObj.getMonth(),
   time:"",
   slots:[],
   slotsLoading:false,
   slotsError:"",
   serviceFitError:"",
   serviceFitSlots:[],
   waitlistOpen:false,
   waitlistMsg:"",
   clientName:"",
   clientPhone:"",
   clientEmail:"",
   notes:"",
   intakeValues:{},
   intakeConsent:false,
   submitError:"",
   submitting:false,
   confirmed:null
  };

  let availVersion=0;

  function stepKind(){
   if(mb.step===5)return "done";
   return mb.mode==="pro"
    ?["","pro","service","datetime","details"][mb.step]
    :["","datetime","pro","service","details"][mb.step];
  }

  function selectedProObj(){return pros.find(p=>p.id===mb.proId)||pros[0]||null;}
  function selectedSvcObj(){return services.find(s=>s.id===mb.serviceId)||services[0]||null;}
  function selectedSlotObj(){return mb.slots.find(s=>s.time===mb.time)||null;}

  function availableProsForSlot(){
   if(mb.mode!=="date")return pros;
   const sl=selectedSlotObj();
   if(sl&&Array.isArray(sl.availableProfessionalIds)&&sl.availableProfessionalIds.length){
    const allowed=new Set(sl.availableProfessionalIds);
    const filtered=pros.filter(p=>allowed.has(p.id));
    if(filtered.length)return filtered;
   }
   return pros;
  }

  async function loadAvailability(){
   const ver=++availVersion;
   mb.slotsLoading=true;
   mb.slotsError="";
   mb.slots=[];
   mb.time="";
   renderMobileBooking();
   try{
    const req={slug,date:mb.date};
    if(mb.mode==="pro"){
     if(mb.serviceId)req.serviceId=mb.serviceId;
     if(mb.proId)req.professionalId=mb.proId;
    }
    const avail=await adapter.getPublicAvailability(req);
    if(ver!==availVersion)return;
    mb.slots=Array.isArray(avail?.slots)?avail.slots:[];
    mb.slotsLoading=false;
    if(mb.slots.length){
     mb.time=mb.slots[0].time;
     mb.waitlistOpen=false;
     if(mb.mode==="date"){
      const freePros=availableProsForSlot();
      if(freePros.length&&!freePros.some(p=>p.id===mb.proId))mb.proId=freePros[0].id;
     }
    }
   }catch(err){
    if(ver!==availVersion)return;
    mb.slotsLoading=false;
    mb.slotsError=err.message||pubT("Erro ao consultar horários.","Błąd sprawdzania terminów.","Could not load available times.");
   }
   renderMobileBooking();
  }

  function buildWhatsAppUrl(conf){
   if(!waPhoneDigits)return "";
   const formattedDate=new Date(`${conf.date}T12:00:00`).toLocaleDateString(pubLocale,{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"});
   const lines=[
    pubT(`Olá, ${publicName}! Acabei de fazer uma reserva pelo Bookei:`,`Cześć ${publicName}! Właśnie dokonałem(am) rezerwacji przez Bookei:`,`Hi ${publicName}! I just booked an appointment via Bookei:`),
    "",
    `• ${pubT("Cliente","Klient","Client")}: ${conf.clientName}`,
    `• ${pubT("Serviço","Usługa","Service")}: ${conf.serviceName} (${conf.durationMinutes} min${conf.priceMinor>0?" · "+fmtMoney(conf.priceMinor,conf.currency):""})`,
    `• ${pubT("Profissional","Specjalista","Specialist")}: ${conf.proName}`,
    `• ${pubT("Data e horário","Data i godzina","Date & time")}: ${formattedDate} ${pubT("às","o","at")} ${conf.time}`,
    `• ${pubT("Código","Kod","Booking ID")}: ${conf.appointmentId}`
   ];
   if(conf.depositRequired&&conf.depositAmountMinor>0){
    lines.push("");
    lines.push(pubT(
     `💰 Sinal de confirmação (${conf.depositPercent}%): ${fmtMoney(conf.depositAmountMinor,conf.currency)}. Estou enviando o comprovante para confirmar meu horário!`,
     `💰 Zadatek (${conf.depositPercent}%): ${fmtMoney(conf.depositAmountMinor,conf.currency)}. Wysyłam potwierdzenie, aby zatwierdzić termin!`,
     `💰 Booking deposit (${conf.depositPercent}%): ${fmtMoney(conf.depositAmountMinor,conf.currency)}. Sending confirmation to lock in my slot!`
    ));
   }else{
    lines.push("");
    lines.push(pubT("Pode confirmar minha reserva, por favor?","Proszę o potwierdzenie wizyty!","Please confirm my appointment!"));
   }
   return `https://wa.me/${waPhoneDigits}?text=${encodeURIComponent(lines.join("\n"))}`;
  }

  function renderCalendarGrid(){
   const firstDay=new Date(mb.calYear,mb.calMonth,1);
   const daysInMonth=new Date(mb.calYear,mb.calMonth+1,0).getDate();
   const startOffset=(firstDay.getDay()+6)%7; // Monday=0
   const monthTitle=firstDay.toLocaleDateString(pubLocale,{month:"long",year:"numeric"});
   const weekdays=isPlPublic?["Pn","Wt","Śr","Cz","Pt","So","Nd"]:isEnPublic?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
   const nowObj=new Date();
   const canPrevMonth=mb.calYear>nowObj.getFullYear()||(mb.calYear===nowObj.getFullYear()&&mb.calMonth>nowObj.getMonth());
   let cells="";
   for(let i=0;i<startOffset;i++)cells+='<span class="mb-cal-pad"></span>';
   for(let d=1;d<=daysInMonth;d++){
    const dStr=mb.calYear+"-"+String(mb.calMonth+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
    const wd=new Date(mb.calYear,mb.calMonth,d).getDay();
    const isPast=dStr<todayIso;
    const isClosed=closedWeekdays.has(wd);
    const isSelected=dStr===mb.date;
    const disabled=isPast||isClosed;
    cells+=`<button type="button" class="mb-cal-day${isSelected?" is-selected":""}${disabled?" is-disabled":""}" data-mb-date="${dStr}" ${disabled?"disabled":""}>${d}</button>`;
   }
   return `<div class="mb-cal-head">
     <button type="button" class="mb-cal-nav" data-mb-month="-1" ${canPrevMonth?"":"disabled"} aria-label="${pubT("Mês anterior","Poprzedni miesiąc","Previous month")}">‹</button>
     <strong>${escapeHTML(monthTitle.charAt(0).toUpperCase()+monthTitle.slice(1))}</strong>
     <button type="button" class="mb-cal-nav" data-mb-month="1" aria-label="${pubT("Próximo mês","Następny miesiąc","Next month")}">›</button>
    </div>
    <div class="mb-cal-weekdays">${weekdays.map(w=>`<span>${w}</span>`).join("")}</div>
    <div class="mb-cal-grid">${cells}</div>`;
  }

  function renderMobileBooking(){
   const kind=stepKind();
   const hasAbout=Boolean(publicDesc||publicLoc||publicPhone);
   const optBadge=mb.mode==="pro"?pubT("OPÇÃO 1","OPCJA 1","OPTION 1"):pubT("OPÇÃO 2","OPCJA 2","OPTION 2");
   const stepLabel=pubT(`PASSO ${mb.step} DE 4`,`KROK ${mb.step} Z 4`,`STEP ${mb.step} OF 4`);
   const formattedShortDate=mb.date?mb.date.split("-").reverse().slice(0,2).join("/"):"";

   let stepTitle="",stepSub="";
   if(kind==="pro"){
    stepTitle=pubT("Escolha o profissional","Wybierz specjalistę","Choose a professional");
    stepSub=mb.mode==="date"
     ?pubT(`Disponíveis em ${formattedShortDate} às ${mb.time}`,`Dostępni ${formattedShortDate} o ${mb.time}`,`Available on ${formattedShortDate} at ${mb.time}`)
     :pubT("Selecione com quem deseja agendar","Zacznij od osoby, którą wybierasz","Start with the person you want");
   }else if(kind==="service"){
    stepTitle=pubT("Escolha o serviço","Wybierz usługę","Choose the service");
    stepSub=pubT("Duração e valor transparentes","Przejrzysty czas trwania i cena","Clear duration and pricing");
   }else if(kind==="datetime"){
    stepTitle=pubT("Escolha a data e horário","Wybierz datę i godzinę","Choose an available date & time");
    stepSub=pubT("Horários disponíveis em tempo real","Wolne terminy na żywo","Real-time calendar availability");
   }else if(kind==="details"){
    stepTitle=pubT("Seus dados para confirmar","Twoje dane kontaktowe","Add your name and mobile");
    stepSub=pubT("Sem cadastro — confirme em segundos","Bez zakładania konta — w kilka sekund","No account needed — then tap Reserve");
   }

   const backBar=(mb.step>1&&mb.step<=4)
    ?`<div class="mb-sheet-top"><button type="button" class="mb-back-btn" data-mb-back>← ${pubT("Voltar","Wstecz","Back")}</button><span class="mb-handle"></span><span style="width:52px;"></span></div>`
    :`<div class="mb-sheet-top" style="justify-content:center;"><span class="mb-handle"></span></div>`;

   let sheetHtml="";
   if(!services.length||!pros.length){
    sheetHtml=`${backBar}<div class="mb-empty"><strong>${pubT("Agenda em configuração","Kalendarz w konfiguracji","Booking page setup in progress")}</strong><p>${pubT("Esta empresa ainda está cadastrando seus serviços e profissionais.","Ta firma konfiguruje jeszcze swoje usługi i specjalistów.","This business is still adding its services and professionals.")}</p>${waPhoneDigits?`<a class="mb-wa-btn" href="https://wa.me/${waPhoneDigits}" target="_blank" rel="noopener">💬 ${pubT("Falar no WhatsApp","Napisz na WhatsApp","Chat on WhatsApp")}</a>`:""}</div>`;
   }else if(kind==="pro"){
    const list=availableProsForSlot();
    if(list.length&&!list.some(p=>p.id===mb.proId))mb.proId=list[0].id;
    sheetHtml=`${backBar}<div class="mb-cards">${list.map(p=>{
     const sel=p.id===mb.proId;
     const ini=p.name.split(/\s+/).filter(Boolean).map(x=>x[0]).slice(0,2).join("").toUpperCase()||"P";
     return `<button type="button" class="mb-choice-card${sel?" is-selected-accent":""}" data-mb-pro="${escapeHTML(p.id)}">
      <span class="mb-pro-avatar" style="background:${escapeHTML(p.color||primary)};">${escapeHTML(ini)}</span>
      <span class="mb-choice-copy"><strong>${escapeHTML(p.name)}</strong>${p.bio?`<small>${escapeHTML(p.bio)}</small>`:`<small>${pubT("Profissional disponível","Dostępny specjalista","Available specialist")}</small>`}</span>
      <span class="mb-check${sel?" is-checked-accent":""}">✓</span>
     </button>`;
    }).join("")}</div>
    <div class="mb-sheet-cta"><button type="button" class="mb-primary-btn" data-mb-next>${pubT("Continuar →","Dalej →","Continue →")}</button></div>`;
   }else if(kind==="service"){
    sheetHtml=`${backBar}<div class="mb-cards">${services.map(s=>{
     const sel=s.id===mb.serviceId;
     const depAmt=depositEnabled&&s.priceMinor>0?Math.round(s.priceMinor*depositPercent/100):0;
     return `<button type="button" class="mb-choice-card${sel?" is-selected-primary":""}" data-mb-service="${escapeHTML(s.id)}">
      <span class="mb-svc-icon${sel?" is-selected":""}">✦</span>
      <span class="mb-choice-copy">
       <strong>${escapeHTML(s.name)}</strong>
       <small>${s.durationMinutes} min · <b>${escapeHTML(fmtMoney(s.priceMinor,s.currency))}</b>${depAmt>0?` <span class="mb-dep-chip">${pubT("Sinal","Zadatek","Deposit")} ${depositPercent}%: ${escapeHTML(fmtMoney(depAmt,s.currency))}</span>`:""}</small>
      </span>
      <span class="mb-check${sel?" is-checked-primary":""}">✓</span>
     </button>`;
    }).join("")}</div>
    ${mb.serviceFitError?`<div class="mb-warn-box"><strong>${escapeHTML(mb.serviceFitError)}</strong>${mb.serviceFitSlots.length?`<div class="mb-slots-grid" style="margin-top:8px;">${mb.serviceFitSlots.map(sl=>`<button type="button" class="mb-slot-pill" data-mb-fix-time="${escapeHTML(sl.time)}">${escapeHTML(sl.time)}</button>`).join("")}</div>`:""}</div>`:""}
    <div class="mb-sheet-cta"><button type="button" class="mb-primary-btn" data-mb-next>${pubT("Continuar →","Dalej →","Continue →")}</button></div>`;
   }else if(kind==="datetime"){
    let slotsHtml="";
    if(mb.slotsLoading){
     slotsHtml=`<p class="mb-slots-msg">${pubT("Buscando horários livres...","Szukanie wolnych terminów...","Checking available times...")}</p>`;
    }else if(mb.slotsError){
     slotsHtml=`<p class="mb-slots-msg is-err">${escapeHTML(mb.slotsError)}</p>`;
    }else if(mb.slots.length){
     slotsHtml=`<div class="mb-slots-head"><span>${pubT("Horários livres","Wolne godziny","Available times")}</span><small>${mb.slots.length} ${pubT("opções","terminów","slots")}</small></div>
      <div class="mb-slots-grid">${mb.slots.map(sl=>{
       const sel=sl.time===mb.time;
       const cnt=Array.isArray(sl.availableProfessionalIds)?sl.availableProfessionalIds.length:1;
       return `<button type="button" class="mb-slot-pill${sel?" is-selected":""}" data-mb-time="${escapeHTML(sl.time)}"><span>${escapeHTML(sl.time)}</span>${mb.mode==="date"?`<small>${cnt} ${cnt===1?pubT("prof.","spec.","pro"):pubT("profs.","spec.","pros")}</small>`:""}</button>`;
      }).join("")}</div>`;
    }else{
     slotsHtml=`<div class="mb-empty-slots">
       <p>${pubT("Sem horários disponíveis nesta data. Escolha outro dia ou entre na lista de espera.","Brak wolnych godzin w tym dniu. Wybierz inny dzień lub dołącz do listy oczekujących.","No available slots on this date. Pick another day or join the waitlist.")}</p>
       <button type="button" class="mb-ghost-btn" data-mb-toggle-waitlist>${pubT("Entrar na lista de espera","Dołącz do listy oczekujących","Join waitlist")}</button>
       ${mb.waitlistOpen?`<form id="mbWaitlistForm" class="mb-waitlist-form">
        <input name="waitlistName" required maxlength="100" placeholder="${pubT("Seu nome","Twoje imię","Your name")}">
        <input name="waitlistEmail" type="email" required maxlength="254" placeholder="${pubT("Seu e-mail","Twój e-mail","Your email")}">
        <input name="waitlistPhone" type="tel" maxlength="30" placeholder="${pubT("WhatsApp (opcional)","Telefon (opcjonalnie)","Mobile (optional)")}">
        <button type="submit" class="mb-primary-btn" style="padding:10px;">${pubT("Me avisar se abrir vaga","Powiadom o wolnym terminie","Notify me")}</button>
        ${mb.waitlistMsg?`<small class="mb-waitlist-msg">${escapeHTML(mb.waitlistMsg)}</small>`:""}
       </form>`:""}
      </div>`;
    }
    sheetHtml=`${backBar}${renderCalendarGrid()}<div class="mb-slots-wrap">${slotsHtml}</div>
    <div class="mb-sheet-cta"><button type="button" class="mb-primary-btn" data-mb-next ${mb.time&&!mb.slotsLoading?"":"disabled"}>${pubT("Continuar →","Dalej →","Continue →")}</button></div>`;
   }else if(kind==="details"){
    const pro=selectedProObj(),svc=selectedSvcObj();
    const depRequiredNow=depositEnabled&&svc&&svc.priceMinor>0;
    const depMinor=depRequiredNow?Math.round(svc.priceMinor*depositPercent/100):0;
    const remMinor=depRequiredNow?(svc.priceMinor-depMinor):0;
    const intakeHtml=intakeData?`<div class="mb-intake-box"><strong>${pubT("Ficha pré-consulta","Ankieta przed wizytą","Pre-visit intake")}</strong>${intakeQuestions.map(q=>`<label class="mb-field"><span>${escapeHTML(q.label)}${q.required?" *":""}</span><textarea name="intake_${escapeHTML(q.id)}" rows="2" maxlength="500" ${q.required?"required":""}>${escapeHTML(mb.intakeValues[q.id]||"")}</textarea></label>`).join("")}${intakeData.consentRequired?`<label class="mb-consent"><input type="checkbox" name="intakeConsent" ${mb.intakeConsent?"checked":""} required><span>${escapeHTML(intakeData.consentText||"")}</span></label>`:""}</div>`:"";
    sheetHtml=`${backBar}<form id="mbConfirmForm" class="mb-details-form">
     <div class="mb-summary-pill">
      <div class="mb-summary-top"><strong>${escapeHTML(svc?.name||"")}</strong><span>${escapeHTML(fmtMoney(svc?.priceMinor||0,svc?.currency))}</span></div>
      <small>👤 ${escapeHTML(pro?.name||"")} · 📅 ${escapeHTML(formattedShortDate)} · 🕒 ${escapeHTML(mb.time)}</small>
     </div>
     ${depRequiredNow?`<div class="mb-deposit-card">
      <div class="mb-deposit-head"><strong>${pubT(`Sinal de confirmação (${depositPercent}%)`,`Zadatek potwierdzający (${depositPercent}%)`,`Booking deposit (${depositPercent}%)`)}</strong><span>${escapeHTML(fmtMoney(depMinor,svc.currency))}</span></div>
      <div class="mb-deposit-rows">
       <div><span>${pubT("Total do serviço","Cena usługi","Service total")}</span><span>${escapeHTML(fmtMoney(svc.priceMinor,svc.currency))}</span></div>
       <div><span>${pubT("Restante no atendimento","Pozostało na wizycie","Remaining at visit")}</span><span>${escapeHTML(fmtMoney(remMinor,svc.currency))}</span></div>
      </div>
      ${depositPixKey?`<div class="mb-pix-row"><code>${escapeHTML(depositPixKey)}</code><button type="button" data-mb-copy="${escapeHTML(depositPixKey)}">${pubT("Copiar","Kopiuj","Copy")}</button></div>`:""}
      ${depositNote?`<small class="mb-deposit-note">${escapeHTML(depositNote)}</small>`:`<small class="mb-deposit-note">${pubT("Sua reserva ficará garantida assim que você enviar o comprovante no WhatsApp.","Twoja wizyta zostanie potwierdzona po wysłaniu potwierdzenia zadatku.","Your slot will be confirmed once you share your deposit receipt.")}</small>`}
     </div>`:""}
     <label class="mb-field"><span>${pubT("Seu nome","Imię i nazwisko","Your name")} *</span><input name="clientName" required maxlength="100" value="${escapeHTML(mb.clientName)}" placeholder="${pubT("Ex.: Ana Silva","np. Anna Kowalska","e.g. Ana Silva")}"></label>
     <label class="mb-field"><span>${pubT("WhatsApp / celular","Telefon / WhatsApp","Mobile number")} *</span><input name="clientPhone" type="tel" required maxlength="30" value="${escapeHTML(mb.clientPhone)}" placeholder="${pubT("+55 12 99999-9999","+48 600 000 000","+47 400 00 000")}"></label>
     <label class="mb-field"><span>${pubT("E-mail (opcional)","E-mail (opcjonalnie)","Email (optional)")}</span><input name="clientEmail" type="email" maxlength="254" value="${escapeHTML(mb.clientEmail)}" placeholder="${pubT("voce@email.com","twoj@email.pl","you@example.com")}"></label>
     <label class="mb-field"><span>${pubT("Observação (opcional)","Uwagi (opcjonalnie)","Notes (optional)")}</span><input name="notes" maxlength="300" value="${escapeHTML(mb.notes)}" placeholder="${pubT("Alguma preferência?","Dodatkowe uwagi?","Any preferences?")}"></label>
     ${intakeHtml}
     ${mb.submitError?`<p class="mb-slots-msg is-err">${escapeHTML(mb.submitError)}</p>`:""}
     <div class="mb-sheet-cta"><button type="submit" class="mb-reserve-btn" ${mb.submitting?"disabled":""}>${mb.submitting?pubT("Confirmando...","Potwierdzanie...","Booking..."):(depRequiredNow?pubT(`Pré-reservar (Sinal ${depositPercent}%)`,`Zarezerwuj (Zadatek ${depositPercent}%)`,`Reserve (${depositPercent}% Deposit)`):pubT("Reservar agora","Zarezerwuj termin","Reserve"))}</button></div>
    </form>`;
   }else{
    const c=mb.confirmed;
    const waUrl=whatsappConfirmEnabled?buildWhatsAppUrl(c):"";
    const formattedDate=new Date(`${c.date}T12:00:00`).toLocaleDateString(pubLocale,{weekday:"long",day:"2-digit",month:"long"});
    const safeManageHref=(typeof c.manageUrl==="string"&&/^https?:\/\//.test(c.manageUrl))?c.manageUrl:"";
    sheetHtml=`<div class="mb-done">
     <div class="mb-done-icon${c.depositRequired?" is-pending":""}">${c.depositRequired?"⏳":"✓"}</div>
     <h3>${c.depositRequired?pubT("Pré-reserva registrada!","Wstępna rezerwacja zapisana!","Pre-booking saved!"):pubT("Agendamento confirmado!","Rezerwacja potwierdzona!","Booking confirmed!")}</h3>
     <p>${c.depositRequired
      ?pubT(`Para confirmar definitivamente, realize o sinal de ${c.depositPercent}% (${fmtMoney(c.depositAmountMinor,c.currency)}) e envie no WhatsApp.`,`Aby potwierdzić wizytę, wpłać zadatek ${c.depositPercent}% (${fmtMoney(c.depositAmountMinor,c.currency)}) i wyślij potwierdzenie.`,`To lock in your slot, send the ${c.depositPercent}% deposit (${fmtMoney(c.depositAmountMinor,c.currency)}) and confirm via WhatsApp.`)
      :pubT("Seu horário está reservado. Confirme no WhatsApp para agilizar seu atendimento!","Twój termin jest zapisany. Możesz od razu potwierdzić wizytę przez WhatsApp!","Your slot is booked. Tap below to confirm directly on WhatsApp!")}</p>
     ${c.depositRequired&&depositPixKey?`<div class="mb-pix-row" style="width:100%;margin-bottom:14px;"><code>${escapeHTML(depositPixKey)}</code><button type="button" data-mb-copy="${escapeHTML(depositPixKey)}">${pubT("Copiar chave","Kopiuj","Copy")}</button></div>`:""}
     <div class="mb-done-summary">
      <div><span>${pubT("Empresa","Firma","Business")}</span><strong>${escapeHTML(publicName)}</strong></div>
      <div><span>${pubT("Serviço","Usługa","Service")}</span><strong>${escapeHTML(c.serviceName)} (${c.durationMinutes} min)</strong></div>
      <div><span>${pubT("Profissional","Specjalista","Specialist")}</span><strong>${escapeHTML(c.proName)}</strong></div>
      <div><span>${pubT("Data e hora","Data i godzina","Date & time")}</span><strong>${escapeHTML(formattedDate)} · ${escapeHTML(c.time)}</strong></div>
      <div><span>${pubT("Cliente","Klient","Client")}</span><strong>${escapeHTML(c.clientName)}</strong></div>
      ${c.depositRequired?`<div><span>${pubT(`Sinal (${c.depositPercent}%)`,`Zadatek (${c.depositPercent}%)`,`Deposit (${c.depositPercent}%)`)}</span><strong style="color:#b45309;">${escapeHTML(fmtMoney(c.depositAmountMinor,c.currency))}</strong></div>`:""}
      <div><span>${pubT("Código","Kod","ID")}</span><code>${escapeHTML(c.appointmentId)}</code></div>
     </div>
     <div class="mb-done-actions">
      ${waUrl?`<a class="mb-wa-btn" href="${escapeHTML(waUrl)}" target="_blank" rel="noopener">💬 ${c.depositRequired?pubT("Enviar comprovante no WhatsApp","Wyślij potwierdzenie na WhatsApp","Send receipt on WhatsApp"):pubT("Confirmar reserva no WhatsApp","Potwierdź wizytę na WhatsApp","Confirm via WhatsApp")}</a>`:""}
      ${safeManageHref?`<a class="mb-ghost-btn" style="text-decoration:none;text-align:center;" href="${escapeHTML(safeManageHref)}">${pubT("Gerenciar ou cancelar","Zarządzaj lub odwołaj","Manage or cancel")}</a>`:""}
      <button type="button" class="mb-primary-btn" data-mb-restart>${pubT("Fazer outro agendamento","Nowa rezerwacja","Book another appointment")}</button>
     </div>
    </div>`;
   }

   const dotsHtml=mb.step<=4
    ?`<div class="mb-dots">${[1,2,3,4].map(n=>`<span class="mb-dot${n===mb.step?" is-active":n<mb.step?" is-done":""}"></span>`).join("")}</div>`
    :"";

   const isLightBg=bgMode==="color"&&isLightHexColor(bgColor);
   const stageClasses="mb-stage"+(bgMode==="color"?" is-custom-color":"")+(bgMode==="image"&&bgImage?" is-custom-image":"")+(isLightBg?" is-light-bg":"");
   const stageStyle=`--mb-primary:${primary};--mb-accent:${accent};--mb-bg:${bgColor};`+(bgMode==="image"&&bgImage?`background-image:linear-gradient(180deg,rgba(8,14,28,.66),rgba(8,14,28,.82)),url(${bgImage});`:"");
   const igIcon='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>';
   const fbIcon='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>';
   const socialPillsHtml=(instagramUrl||facebookUrl)
    ?`<div class="mb-socials">${instagramUrl?`<a class="mb-social-pill" href="${escapeHTML(instagramUrl)}" target="_blank" rel="noopener noreferrer">${igIcon}<span>Instagram</span></a>`:""}${facebookUrl?`<a class="mb-social-pill" href="${escapeHTML(facebookUrl)}" target="_blank" rel="noopener noreferrer">${fbIcon}<span>Facebook</span></a>`:""}</div>`
    :"";
   const galleryStripHtml=galleryImages.length
    ?`<section class="mb-gallery-card"><div class="mb-gallery-head"><strong>${pubT("Galeria de fotos","Galeria zdjęć","Photo gallery")}</strong><small>${galleryImages.length} ${galleryImages.length===1?pubT("foto","zdjęcie","photo"):pubT("fotos","zdjęć","photos")}</small></div><div class="mb-gallery-strip">${galleryImages.map((src,i)=>`<button type="button" class="mb-gallery-item" data-mb-lightbox="${i}" aria-label="${pubT("Abrir foto","Otwórz zdjęcie","Open photo")} ${i+1}"><img src="${escapeHTML(src)}" alt="${escapeHTML(publicName)} ${i+1}"></button>`).join("")}</div></section>`
    :"";
   const lightboxHtml=(mb.lightboxIdx>=0&&mb.lightboxIdx<galleryImages.length)
    ?`<div class="mb-lightbox" data-mb-lightbox-close role="dialog" aria-modal="true">
       <button type="button" class="mb-lb-close" data-mb-lightbox-close aria-label="${pubT("Fechar","Zamknij","Close")}">×</button>
       ${galleryImages.length>1?`<button type="button" class="mb-lb-nav is-prev" data-mb-lightbox-step="-1" aria-label="${pubT("Anterior","Poprzednie","Previous")}">‹</button>`:""}
       <img src="${escapeHTML(galleryImages[mb.lightboxIdx])}" alt="${escapeHTML(publicName)} ${mb.lightboxIdx+1}">
       ${galleryImages.length>1?`<button type="button" class="mb-lb-nav is-next" data-mb-lightbox-step="1" aria-label="${pubT("Próxima","Następne","Next")}">›</button>`:""}
       <span class="mb-lb-counter">${mb.lightboxIdx+1} / ${galleryImages.length}</span>
      </div>`
    :"";

   content.innerHTML=`<main class="${stageClasses}" style="${stageStyle}">
    <div class="mb-shell">
     <header class="mb-profile">
      ${logo?`<div class="mb-logo-wrap"><img src="${escapeHTML(logo)}" alt="Logo ${escapeHTML(publicName)}"></div>`:`<div class="mb-logo-fallback">${escapeHTML(nameInitials)}</div>`}
      <h1>${escapeHTML(publicName)}</h1>
      ${publicBio?`<p class="mb-bio">${escapeHTML(publicBio)}</p>`:""}
      <div class="mb-profile-pills">
       ${hasAbout?`<button type="button" class="mb-about-toggle" data-mb-toggle-about>ⓘ ${mb.aboutOpen?pubT("Ocultar","Ukryj","Hide"):pubT("Sobre a empresa","O firmie","About us")} <span>${mb.aboutOpen?"▲":"▼"}</span></button>`:""}
       ${galleryImages.length?`<button type="button" class="mb-about-toggle" data-mb-lightbox="0">📷 ${pubT("Fotos","Zdjęcia","Photos")} (${galleryImages.length})</button>`:""}
      </div>
      ${socialPillsHtml}
      ${hasAbout&&mb.aboutOpen?`<div class="mb-about-panel">${publicDesc?`<p>${escapeHTML(publicDesc)}</p>`:""}<div class="mb-about-meta">${publicLoc?`<span>📍 ${escapeHTML(publicLoc)}</span>`:""}${publicPhone?`<span>💬 ${escapeHTML(publicPhone)}</span>`:""}</div></div>`:""}
     </header>
     ${mb.step<=4?`<div class="mb-flow-switch">
      <button type="button" class="mb-flow-btn${mb.mode==="pro"?" is-active-pro":""}" data-mb-mode="pro"><span>1</span> ${pubT("Por profissional","Według specjalisty","Professional first")}</button>
      <button type="button" class="mb-flow-btn${mb.mode==="date"?" is-active-date":""}" data-mb-mode="date"><span>2</span> ${pubT("Por data e hora","Według terminu","Date & time first")}</button>
     </div>
     <div class="mb-step-head">
      <span class="mb-step-kicker${mb.mode==="date"?" is-date":""}">${optBadge} · ${stepLabel}</span>
      <h2>${escapeHTML(stepTitle)}</h2>
      <p>${escapeHTML(stepSub)}</p>
     </div>`:""}
     <section class="mb-sheet">${sheetHtml}</section>
     ${galleryStripHtml}
     <footer class="mb-foot">${dotsHtml}<a class="mb-brand-foot" href="https://bookei.app.br/" target="_blank" rel="noopener"><i></i> bookei.app.br by Alan SM Solutions</a></footer>
    </div>
    ${lightboxHtml}
   </main>`;

   // Bind interactive listeners
   content.querySelector("[data-mb-toggle-about]")?.addEventListener("click",()=>{mb.aboutOpen=!mb.aboutOpen;renderMobileBooking();});
   content.querySelectorAll("[data-mb-lightbox]").forEach(btn=>btn.addEventListener("click",()=>{mb.lightboxIdx=Number(btn.dataset.mbLightbox||0);renderMobileBooking();}));
   content.querySelectorAll("[data-mb-lightbox-close]").forEach(el=>el.addEventListener("click",ev=>{if(ev.target===el||el.classList.contains("mb-lb-close")){mb.lightboxIdx=-1;renderMobileBooking();}}));
   content.querySelectorAll("[data-mb-lightbox-step]").forEach(btn=>btn.addEventListener("click",ev=>{
    ev.stopPropagation();
    const delta=Number(btn.dataset.mbLightboxStep||0);
    mb.lightboxIdx=(mb.lightboxIdx+delta+galleryImages.length)%galleryImages.length;
    renderMobileBooking();
   }));
   content.querySelectorAll("[data-mb-mode]").forEach(btn=>btn.addEventListener("click",()=>{
    const nextMode=btn.dataset.mbMode;
    if(nextMode===mb.mode&&mb.step===1)return;
    mb.mode=nextMode;mb.step=1;mb.serviceFitError="";mb.serviceFitSlots=[];
    renderMobileBooking();
    if(mb.mode==="date")loadAvailability();
   }));
   content.querySelector("[data-mb-back]")?.addEventListener("click",()=>{
    mb.step=Math.max(1,mb.step-1);mb.submitError="";mb.serviceFitError="";mb.serviceFitSlots=[];
    renderMobileBooking();
    if(stepKind()==="datetime"&&!mb.slots.length)loadAvailability();
   });
   content.querySelectorAll("[data-mb-pro]").forEach(btn=>btn.addEventListener("click",()=>{mb.proId=btn.dataset.mbPro;renderMobileBooking();}));
   content.querySelectorAll("[data-mb-service]").forEach(btn=>btn.addEventListener("click",()=>{mb.serviceId=btn.dataset.mbService;mb.serviceFitError="";mb.serviceFitSlots=[];renderMobileBooking();}));
   content.querySelectorAll("[data-mb-month]").forEach(btn=>btn.addEventListener("click",()=>{
    const delta=Number(btn.dataset.mbMonth||0);
    const d=new Date(mb.calYear,mb.calMonth+delta,1);
    mb.calYear=d.getFullYear();mb.calMonth=d.getMonth();
    renderMobileBooking();
   }));
   content.querySelectorAll("[data-mb-date]").forEach(btn=>btn.addEventListener("click",()=>{
    mb.date=btn.dataset.mbDate;mb.waitlistOpen=false;mb.waitlistMsg="";
    loadAvailability();
   }));
   content.querySelectorAll("[data-mb-time]").forEach(btn=>btn.addEventListener("click",()=>{
    mb.time=btn.dataset.mbTime;
    if(mb.mode==="date"){
     const freePros=availableProsForSlot();
     if(freePros.length&&!freePros.some(p=>p.id===mb.proId))mb.proId=freePros[0].id;
    }
    renderMobileBooking();
   }));
   content.querySelectorAll("[data-mb-fix-time]").forEach(btn=>btn.addEventListener("click",()=>{
    mb.time=btn.dataset.mbFixTime;mb.serviceFitError="";mb.serviceFitSlots=[];mb.step=4;
    renderMobileBooking();
   }));
   content.querySelector("[data-mb-toggle-waitlist]")?.addEventListener("click",()=>{mb.waitlistOpen=!mb.waitlistOpen;renderMobileBooking();});
   content.querySelectorAll("[data-mb-copy]").forEach(btn=>btn.addEventListener("click",()=>{
    navigator.clipboard.writeText(btn.dataset.mbCopy||"");
    toast(pubT("Copiado!","Skopiowano!","Copied!"));
   }));
   content.querySelector("[data-mb-restart]")?.addEventListener("click",()=>{
    mb.step=1;mb.confirmed=null;mb.submitError="";mb.serviceFitError="";
    renderMobileBooking();
    if(mb.mode==="date")loadAvailability();
   });
   content.querySelector("[data-mb-next]")?.addEventListener("click",async()=>{
    const cur=stepKind();
    if(cur==="service"&&mb.mode==="date"){
     // Verify selected service fits at chosen date + time + professional
     const nextBtn=content.querySelector("[data-mb-next]");
     if(nextBtn){nextBtn.disabled=true;nextBtn.textContent=pubT("Verificando horário...","Sprawdzanie terminu...","Checking slot...");}
     try{
      const check=await adapter.getPublicAvailability({slug,serviceId:mb.serviceId,professionalId:mb.proId,date:mb.date});
      const validSlots=Array.isArray(check?.slots)?check.slots:[];
      if(!validSlots.some(sl=>sl.time===mb.time)){
       mb.serviceFitError=validSlots.length
        ?pubT(`Este serviço precisa de mais tempo. Escolha outro horário livre em ${formattedShortDate}:`,`Ta usługa wymaga więcej czasu. Wybierz inną wolną godzinę ${formattedShortDate}:`, `This service needs more time. Pick another available slot on ${formattedShortDate}:`)
        :pubT("Este serviço não cabe nos horários livres desta data. Volte e escolha outra data.","Ta usługa nie mieści się w wolnych godzinach tego dnia. Wybierz inną datę.","This service doesn't fit on this date. Go back and pick another date.");
       mb.serviceFitSlots=validSlots.slice(0,6);
       renderMobileBooking();
       return;
      }
     }catch{}
    }
    mb.step=Math.min(4,mb.step+1);
    renderMobileBooking();
    if(stepKind()==="datetime")loadAvailability();
   });

   content.querySelector("#mbWaitlistForm")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const wf=e.target;
    const btn=wf.querySelector('[type="submit"]');
    if(btn)btn.disabled=true;
    try{
     await adapter.joinWaitlist({
      slug,serviceId:mb.serviceId||services[0]?.id||"",professionalId:mb.proId||"",date:mb.date,
      clientName:wf.elements.waitlistName.value.trim(),
      clientEmail:wf.elements.waitlistEmail.value.trim(),
      clientPhone:wf.elements.waitlistPhone.value.trim(),
      lang:pubLang
     });
     mb.waitlistMsg=pubT("✓ Você está na lista de espera! Avisaremos por e-mail se abrir vaga.","✓ Jesteś na liście oczekujących! Damy znać e-mailem.","✓ You are on the waitlist! We will email you if a slot opens.");
    }catch(err){
     mb.waitlistMsg=err.message||pubT("Não foi possível entrar na lista de espera.","Nie udało się zapisać na listę oczekujących.","Could not join the waitlist.");
    }
    renderMobileBooking();
   });

   content.querySelector("#mbConfirmForm")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const cf=e.target;
    mb.clientName=cf.elements.clientName.value.trim();
    mb.clientPhone=cf.elements.clientPhone.value.trim();
    mb.clientEmail=cf.elements.clientEmail.value.trim();
    mb.notes=cf.elements.notes.value.trim();
    if(intakeData){
     intakeQuestions.forEach(q=>{mb.intakeValues[q.id]=String(cf.elements["intake_"+q.id]?.value||"").trim();});
     mb.intakeConsent=Boolean(cf.elements.intakeConsent?.checked);
    }
    mb.submitError="";mb.submitting=true;
    renderMobileBooking();
    try{
     const svc=selectedSvcObj(),pro=selectedProObj();
     const startAtMs=toTzMs(mb.date,mb.time,tenant.timezone||(isPlPublic?"Europe/Warsaw":isEnPublic?"UTC":"America/Sao_Paulo"));
     const intakeAnswers=intakeData?intakeQuestions.map(q=>({questionId:q.id,answer:mb.intakeValues[q.id]||""})).filter(a=>a.answer):undefined;
     const consentAccepted=intakeData?(intakeData.consentRequired?mb.intakeConsent:true):undefined;
     const res=await adapter.createPublicAppointment({
      slug,serviceId:svc.id,professionalId:pro?.id||"",startAtMs,
      clientName:mb.clientName,clientPhone:mb.clientPhone,clientEmail:mb.clientEmail,notes:mb.notes,
      intakeAnswers,consentAccepted
     });
     mb.confirmed={
      appointmentId:res.appointmentId,
      status:res.status||"confirmed",
      depositRequired:res.depositRequired===true,
      depositPercent:res.depositPercent||0,
      depositAmountMinor:res.depositAmountMinor||0,
      manageUrl:res.manageUrl||"",
      serviceName:svc.name,
      durationMinutes:svc.durationMinutes||30,
      priceMinor:svc.priceMinor||0,
      currency:svc.currency||pubCurrency,
      proName:pro?.name||pubT("Profissional disponível","Dostępny specjalista","Available specialist"),
      date:mb.date,
      time:mb.time,
      clientName:mb.clientName,
      clientPhone:mb.clientPhone
     };
     mb.submitting=false;
     mb.step=5;
     renderMobileBooking();
    }catch(err){
     mb.submitting=false;
     mb.submitError=err.message||pubT("Não foi possível concluir o agendamento.","Nie udało się dokończyć rezerwacji.","Could not complete the booking.");
     renderMobileBooking();
    }
   });
  }

  renderMobileBooking();
  if(mb.mode==="date")loadAvailability();
 }catch(err){
  content.innerHTML=`<div class="mb-stage"><div class="mb-shell"><div class="mb-sheet" style="text-align:center;padding:36px 24px;"><h2 style="margin:0 0 8px;">${t("Página não disponível","Strona niedostępna","Page unavailable")}</h2><p style="color:#64748b;font-size:13px;margin:0 0 18px;">${escapeHTML(err.message||t("Empresa não encontrada.","Nie znaleziono firmy.","Business not found."))}</p><a class="mb-primary-btn" style="display:inline-block;text-decoration:none;width:auto;padding:10px 20px;" href="./">${t("Voltar ao início","Powrót na stronę główną","Back home")}</a></div></div></div>`;
 }
}

const urlParams=new URLSearchParams(window.location.search);
const stripeReturnState=urlParams.get("stripe");
if(stripeReturnState==="success"||stripeReturnState==="cancelled"){
 state.view="billing";
 setTimeout(()=>{
  if(stripeReturnState==="success"){
   toast(t("✓ Pagamento Stripe concluído! Sua assinatura foi ativada automaticamente.","✓ Płatność Stripe zakończona! Subskrypcja została aktywowana."));
  }else{
   toast(t("Checkout Stripe cancelado. Você pode tentar novamente quando quiser.","Płatność Stripe anulowana. Możesz spróbować ponownie w każdej chwili."));
  }
 },600);
 try{
  urlParams.delete("stripe");
  urlParams.delete("session_id");
  const cleanQs=urlParams.toString();
  window.history.replaceState({},"",window.location.pathname+(cleanQs?"?"+cleanQs:""));
 }catch{}
}
const publicSlugParam=urlParams.get("s")||urlParams.get("slug");
if(publicSlugParam){
 initPublicCustomerBooking(publicSlugParam);
}else{
 render();
}

