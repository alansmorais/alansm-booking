(() => {
"use strict";
const gate=document.getElementById("authGate"); if(!gate)return;
const tabs=[...gate.querySelectorAll("[data-auth-tab]")],login=gate.querySelector("#authLoginForm"),register=gate.querySelector("#authRegisterForm"),title=gate.querySelector("#authTitle"),businessName=register.querySelector('[name="businessName"]'),slug=register.querySelector('[name="slug"]'),slugPreview=gate.querySelector("#slugPreview"),notice=gate.querySelector("#authNoticeText"),completeButton=gate.querySelector("#completeVerification"),registerSubmit=register.querySelector('[type="submit"]');
let slugEdited=false,auth=window.BookingAuth.createDemoAdapter(),workspace=null,onboarding=null,currentUser=null,firebaseReady=false,signingOut=false;
const logoutButton=document.getElementById("logoutButton");
const firebaseEnvironmentLabel=()=>window.BookingFirebaseRuntime?.mode==="firebase-emulator"?"Firebase Emulator":"Firebase";
const verificationInstructions=()=>window.BookingFirebaseRuntime?.mode==="firebase-emulator"?"Abra o link de verificação nos registos do Firebase Emulator.":"Abra o link de verificação enviado para o seu e-mail.";
function notify(message){const toast=document.getElementById("toast");if(!toast)return;toast.textContent=message;toast.classList.add("show");setTimeout(()=>toast.classList.remove("show"),4200);}
function setNotice(message){if(notice)notice.textContent=message;}
function selectTab(tab){const isRegister=tab==="register",hasVerifiedUser=currentUser?.emailVerified===true;tabs.forEach(button=>{const active=button.dataset.authTab===tab;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});login.hidden=isRegister;register.hidden=!isRegister;title.textContent=isRegister?(hasVerifiedUser?"Prepare o espaço da sua empresa":"Crie o espaço da sua empresa"):"Bem-vindo ao AlanSM Booking";registerSubmit.textContent=hasVerifiedUser?"Criar espaço da empresa":"Criar conta e enviar confirmação";register.querySelectorAll('[name="displayName"],[name="email"],[name="password"]').forEach(field=>{field.disabled=hasVerifiedUser;field.required=!hasVerifiedUser;field.closest("label").hidden=hasVerifiedUser;});}
function values(form){return Object.fromEntries(new FormData(form).entries());}
function businessDetails(){return {businessName:businessName.value.trim(),slug:window.BookingOnboarding.normalizeSlug(slug.value),timezone:"America/Sao_Paulo",currency:"BRL"};}
function updateSlug(){const value=window.BookingOnboarding.normalizeSlug(slug.value);slugPreview.textContent=value?"Link previsto: /"+value:"O endereço será usado no link público da sua empresa.";}
slug.addEventListener("input",()=>{slugEdited=true;updateSlug();});businessName.addEventListener("input",()=>{if(!slugEdited)slug.value=window.BookingOnboarding.normalizeSlug(businessName.value);updateSlug();});
tabs.forEach(button=>button.addEventListener("click",()=>selectTab(button.dataset.authTab)));
async function performSignOut(){
  if(signingOut)return{signedOut:false,inProgress:true};
  signingOut=true;
  if(logoutButton){logoutButton.disabled=true;logoutButton.textContent="A sair...";}
  try{
    await auth.signOut();
    currentUser=null;
    document.getElementById("sidebar")?.classList.remove("open");
    document.body.classList.remove("demo-entered");
    window.BookingApp?.disconnectFirebaseWorkspace?.();
    window.BookingDashboardControls?.reset?.();
    login.reset();
    register.reset();
    slugEdited=false;
    updateSlug();
    if(completeButton)completeButton.hidden=true;
    selectTab("login");
    gate.hidden=false;
    setNotice("Sessão terminada com sucesso. Entre novamente para aceder ao painel.");
    notify("Sessão terminada com sucesso.");
    return{signedOut:true};
  }catch(error){
    const message=error?.message||"Não foi possível terminar a sessão.";
    setNotice(message);
    notify(message);
    console.error("Falha ao terminar sessão:",error);
    throw error;
  }finally{
    signingOut=false;
    if(logoutButton){logoutButton.disabled=false;logoutButton.textContent="Sair";}
  }
}
logoutButton?.addEventListener("click",async(event)=>{event.stopPropagation();try{await performSignOut();}catch{}});
completeButton?.addEventListener("click",async()=>{if(!firebaseReady||!onboarding){setNotice("A autenticação ainda está a iniciar. Atualize a página e tente novamente.");return;}completeButton.disabled=true;setNotice("A verificar a confirmação do e-mail e a preparar o espaço da empresa...");try{const result=await onboarding.completeAfterVerification(businessDetails());if(result.status==="complete"){currentUser=auth.getCurrentUser();completeButton.hidden=true;const session=await workspace.getSession();await window.BookingApp?.connectFirebaseWorkspace(workspace,session);setNotice(`E-mail confirmado, empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);notify("Empresa criada com sucesso.");}else{const message=`Ainda não conseguimos confirmar o e-mail. ${verificationInstructions()} Depois tente novamente.`;setNotice(message);notify("A confirmação ainda não foi reconhecida.");}}catch(error){const detail=error?.message||"erro desconhecido";setNotice(`O e-mail pode já estar confirmado, mas não foi possível criar a empresa ou abrir o painel. Detalhe: ${detail}`);notify(`Não foi possível concluir: ${detail}`);console.error("Falha ao concluir o onboarding após verificação:",error);}finally{completeButton.disabled=false;}});
gate.querySelector("#enterDemo")?.addEventListener("click",()=>{gate.hidden=true;document.body.classList.add("demo-entered");});
login.addEventListener("submit",async event=>{event.preventDefault();try{if(!firebaseReady)throw new Error("A ligação com o Firebase ainda não foi inicializada. Atualize a página e verifique a configuração.");const data=values(login);await auth.signIn({email:data.email.trim(),password:data.password});currentUser=await auth.reloadCurrentUser();if(!currentUser?.emailVerified){await auth.sendEmailVerification();setNotice(`A conta existe, mas o e-mail ainda não foi confirmado. ${verificationInstructions()} Depois volte a entrar.`);notify("Confirmação de e-mail necessária.");return;}const session=await workspace.getSession();if(!session.tenants.length){selectTab("register");setNotice("Login confirmado. Esta conta ainda não tem uma empresa. Preencha o nome e o endereço público para criar o primeiro espaço.");return;}await window.BookingApp?.connectFirebaseWorkspace(workspace,session);setNotice(`Login confirmado. Os dados da empresa foram carregados do ${firebaseEnvironmentLabel()}.`);notify("Autenticação e espaço de trabalho conectados.");}catch(error){setNotice(error.message||"Não foi possível entrar.");}});
register.addEventListener("submit",async event=>{event.preventDefault();try{if(!firebaseReady||!workspace||!onboarding)throw new Error("A ligação com o Firebase ainda não foi inicializada. Atualize a página e verifique a configuração.");const details=businessDetails();if(currentUser?.emailVerified){await workspace.createTenant({name:details.businessName,slug:details.slug,timezone:details.timezone,currency:details.currency});const session=await workspace.getSession();await window.BookingApp?.connectFirebaseWorkspace(workspace,session);setNotice(`Empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);notify("Espaço de empresa criado.");return;}const data=values(register);const result=await onboarding.registerAndCreateWorkspace({...details,email:data.email.trim(),password:data.password,displayName:data.displayName.trim()});if(result.status==="verification-required"){completeButton.hidden=false;setNotice(`Conta criada no ${firebaseEnvironmentLabel()}. ${verificationInstructions()} Depois clique em “Já confirmei o meu e-mail”. A empresa só será criada após a confirmação.`);notify("Conta criada. Confirme o e-mail para continuar.");}else{const session=await workspace.getSession();await window.BookingApp?.connectFirebaseWorkspace(workspace,session);setNotice(`E-mail confirmado, empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);notify("Conta e empresa criadas com sucesso.");}}catch(error){setNotice(error.message||"Não foi possível concluir o cadastro.");}});
async function initialize(){const runtime=window.BookingFirebaseRuntime;if(!runtime?.enabled||!runtime.ready){setNotice("Modo demonstração: cadastro e login reais estão desativados. Para testar a autenticação local, inicie os emuladores e abra esta página com ?firebaseEmulator=1 em localhost.");return;}try{const fb=await runtime.ready;auth=window.BookingFirebaseAuth.createFirebaseAuthAdapter({auth:fb.auth,createUserWithEmailAndPassword:fb.authSdk.createUserWithEmailAndPassword,signInWithEmailAndPassword:fb.authSdk.signInWithEmailAndPassword,signOut:fb.authSdk.signOut,updateProfile:fb.authSdk.updateProfile,sendEmailVerification:fb.authSdk.sendEmailVerification,reload:fb.authSdk.reload});workspace=window.BookingFirebaseWorkspace.createFirebaseWorkspaceAdapter({functions:fb.functions,httpsCallable:fb.functionsSdk.httpsCallable,authAdapter:auth,apiBaseUrl:window.BOOKING_API_BASE_URL||""});onboarding=window.BookingOnboarding.createOnboardingFlow({auth,workspace});firebaseReady=true;
setNotice(`Ligação estabelecida com o ${firebaseEnvironmentLabel()} do projeto ASMAutomatedServices.`);
fb.authSdk.onAuthStateChanged(fb.auth, async user => {
  currentUser = user || null;
  if (!user) return;
  try {
    if (user.emailVerified) {
      const restored = await workspace.getSession();
      if (!restored.tenants.length) {
        selectTab("register");
        setNotice("Sessão recuperada. Esta conta ainda não tem uma empresa; preencha os dados para criar o primeiro espaço.");
      } else {
        await window.BookingApp?.connectFirebaseWorkspace(workspace,restored);setNotice("Sessão Firebase recuperada e painel conectado aos dados da empresa.");
      }
    } else {
      setNotice("Sessão recuperada, mas o e-mail ainda precisa de confirmação.");
    }
  } catch (error) {
    setNotice(error.message || "Não foi possível recuperar os espaços desta conta.");
  }
});}catch(error){setNotice("Não foi possível iniciar o Firebase: "+(error.message||"erro desconhecido"));}}
window.BookingAuthUI=Object.freeze({initialize,signOut:performSignOut,getCurrentUser:()=>currentUser});selectTab(new URLSearchParams(window.location.search).get("register")==="1" ? "register" : "login");initialize();
})();