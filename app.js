(() => {
  const $ = (id) => document.getElementById(id);
  const statusEl = $("connection-status");
  const contentList = $("content-list");
  const accountArea = $("account-area");
  const signedInArea = $("signed-in-area");
  let supabaseClient = null, currentUser = null, allContent = [], completedIds = new Set(), selectedId = null;
  const typeNames = {location:"Local",mission:"Missão",collectible:"Colecionável",achievement:"Conquista",activity:"Atividade"};
  const typeColors = {location:"#b8ef65",mission:"#65c8ed",collectible:"#e5b76b",achievement:"#c39aff",activity:"#ff8c78"};
  function setStatus(message,error=false){statusEl.textContent=message;statusEl.classList.toggle("error",error)}
  function message(text,error=false){const el=$("auth-message");el.textContent=text;el.style.color=error?"#ffb6a8":"#b8ef65"}
  function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
  function selectedTypes(){return [...document.querySelectorAll(".type-filter:checked")].map(el=>el.value)}
  function filteredItems(){
    const query=$("content-search").value.trim().toLocaleLowerCase("pt-BR"), types=selectedTypes(), hideDone=$("hide-completed").checked, hideSpoilers=$("hide-spoilers").checked;
    return allContent.filter(item=>{
      const text=[item.title,item.description,item.category,item.region].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
      return types.includes(item.content_type)&&(!query||text.includes(query))&&(!hideDone||!completedIds.has(item.id))&&(!hideSpoilers||(!item.is_secret&&(!item.spoiler_level||item.spoiler_level==="none")));
    });
  }
  function updateCounts(){
    Object.keys(typeNames).forEach(type=>{const el=$("count-"+type);if(el)el.textContent=allContent.filter(item=>item.content_type===type).length});
  }
  function renderMap(items){
    const markerLayer=$("map-markers"), mapEmpty=$("map-empty");
    const points=items.filter(item=>Number.isFinite(Number(item.latitude))&&Number.isFinite(Number(item.longitude))&&item.latitude!==null&&item.longitude!==null);
    markerLayer.innerHTML="";
    $("map-total").textContent=points.length+" pontos";
    $("map-status").textContent=points.length?"Pontos cadastrados no catálogo":"Aguardando coordenadas verificadas";
    mapEmpty.hidden=points.length>0;
    if(!points.length)return;
    const lats=points.map(p=>Number(p.latitude)),lons=points.map(p=>Number(p.longitude));
    const minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons);
    points.forEach(item=>{
      const x=maxLon===minLon?50:10+((Number(item.longitude)-minLon)/(maxLon-minLon))*80;
      const y=maxLat===minLat?50:90-((Number(item.latitude)-minLat)/(maxLat-minLat))*80;
      const marker=document.createElement("button");marker.type="button";marker.className="map-marker"+(selectedId===item.id?" selected":"");
      marker.style.left=x+"%";marker.style.top=y+"%";marker.style.background=typeColors[item.content_type]||"#b8ef65";
      marker.title=item.title;marker.setAttribute("aria-label","Ver "+item.title);marker.textContent=(item.title||"?").trim().charAt(0).toUpperCase();
      marker.addEventListener("click",()=>{selectedId=item.id;renderContent();});
      markerLayer.appendChild(marker);
    });
  }
  function renderContent(){
    const items=filteredItems();$("results-count").textContent=items.length+" resultados";renderMap(items);
    if(!items.length){contentList.innerHTML='<div class="empty-item muted">Nenhum conteúdo corresponde aos filtros. Tente mudar a pesquisa ou as categorias.</div>';return}
    contentList.innerHTML=items.map(item=>{
      const spoiler=!!item.is_secret||(item.spoiler_level&&item.spoiler_level!=="none");
      const description=escapeHtml(item.description||"Descrição ainda não cadastrada.");
      const desc=spoiler?'<details><summary>Spoiler oculto — toque para revelar</summary><p>'+description+'</p></details>':'<p>'+description+'</p>';
      const status=item.verification_status==="verified"?"Verificado":item.verification_status==="disputed"?"Em discussão":"Pendente de verificação";
      return '<article class="content-item" id="item-'+escapeHtml(item.id)+'"><h3>'+escapeHtml(item.title)+'</h3>'+desc+
      '<div class="item-meta"><span>'+typeNames[item.content_type]+'</span><span>'+status+'</span>'+
      (item.region?'<span>'+escapeHtml(item.region)+'</span>':'')+
      (Number.isInteger(item.gamerscore)?'<span>'+item.gamerscore+'G</span>':'')+'</div>'+
      (currentUser?'<label class="completion-toggle"><input type="checkbox" data-content-id="'+escapeHtml(item.id)+'" '+(completedIds.has(item.id)?"checked":"")+'> Marcar como concluído</label>':'')+'</article>';
    }).join("");
    contentList.querySelectorAll("[data-content-id]").forEach(control=>control.addEventListener("change",async()=>{
      const contentId=control.dataset.contentId,wasChecked=!control.checked;control.disabled=true;
      const result=control.checked?await supabaseClient.from("player_progress").upsert({user_id:currentUser.id,content_id:contentId,is_completed:true,completed_at:new Date().toISOString()},{onConflict:"user_id,content_id"}):await supabaseClient.from("player_progress").delete().eq("user_id",currentUser.id).eq("content_id",contentId);
      control.disabled=false;
      if(result.error){control.checked=wasChecked;console.error(result.error);message("Não foi possível salvar. Confira as permissões do banco.",true);return}
      if(control.checked)completedIds.add(contentId);else completedIds.delete(contentId);
      await loadProgress();renderContent();
    }));
    if(selectedId){const selected=$("item-"+CSS.escape(selectedId));if(selected)selected.scrollIntoView({behavior:"smooth",block:"nearest"})}
  }
  async function loadCompletedIds(){
    completedIds=new Set();if(!currentUser)return;
    const {data,error}=await supabaseClient.from("player_progress").select("content_id").eq("user_id",currentUser.id).eq("is_completed",true);
    if(error){console.error(error);return}(data||[]).forEach(row=>completedIds.add(row.content_id));
  }
  async function loadContent(){
    if(!supabaseClient)return;contentList.innerHTML='<p class="muted">Consultando o catálogo…</p>';
    const {data,error}=await supabaseClient.from("game_content").select("id,content_type,title,description,category,region,latitude,longitude,is_secret,spoiler_level,verification_status,gamerscore").order("title",{ascending:true}).limit(500);
    if(error){contentList.innerHTML='<p class="muted">Não foi possível carregar o catálogo. Confira as permissões da tabela no Supabase.</p>';console.error(error);return}
    allContent=data||[];await loadCompletedIds();updateCounts();renderContent();
  }
  async function loadProgress(){
    if(!currentUser)return;
    const {data,error}=await supabaseClient.from("player_progress").select("id,is_completed,content_id,game_content(title,content_type)").eq("user_id",currentUser.id).order("updated_at",{ascending:false});
    if(error){$("progress-list").innerHTML='<p class="muted">Não foi possível carregar seu progresso.</p>';console.error(error);return}
    const completed=(data||[]).filter(row=>row.is_completed);$("progress-count").textContent=completed.length;
    $("progress-list").innerHTML=completed.length?completed.map(row=>'<div class="content-item"><div class="progress-row"><label><input type="checkbox" checked disabled><span>'+escapeHtml(row.game_content?.title||"Conteúdo")+'</span></label><span class="item-meta">Concluído</span></div></div>').join(""):'<p class="muted">Você ainda não marcou conteúdos como concluídos.</p>';
  }
  async function updateSession(session){
    currentUser=session?.user||null;accountArea.hidden=!!currentUser;signedInArea.hidden=!currentUser;
    if(currentUser){$("signed-in-label").textContent="Conectado como "+currentUser.email;await loadProgress()}else completedIds=new Set();
    renderContent();
  }
  async function init(){
    if(!window.supabase?.createClient||!window.LEONIDA_SUPABASE_URL||!window.LEONIDA_SUPABASE_PUBLISHABLE_KEY){setStatus("Configuração ausente",true);return}
    supabaseClient=window.supabase.createClient(window.LEONIDA_SUPABASE_URL,window.LEONIDA_SUPABASE_PUBLISHABLE_KEY);
    try{const {data,error}=await supabaseClient.auth.getSession();if(error)throw error;setStatus("Supabase conectado");await updateSession(data.session);
      supabaseClient.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>updateSession(session),0)});await loadContent();
    }catch(err){setStatus("Falha na conexão",true);console.error(err)}
  }
  $("auth-form").addEventListener("submit",async event=>{event.preventDefault();if(!supabaseClient)return message("A conexão ainda não está pronta.",true);
    $("login-button").disabled=true;const {error}=await supabaseClient.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});$("login-button").disabled=false;message(error?error.message:"Login realizado.",!!error)});
  $("signup-button").addEventListener("click",async()=>{if(!supabaseClient)return message("A conexão ainda não está pronta.",true);
    const email=$("email").value.trim(),password=$("password").value;if(!email||password.length<6)return message("Informe um e-mail e uma senha com pelo menos 6 caracteres.",true);
    const {data,error}=await supabaseClient.auth.signUp({email,password});if(error)return message(error.message,true);
    message(data.session?"Conta criada e conectada.":"Conta criada! Confira seu e-mail para confirmar o cadastro antes de entrar.")});
  $("logout-button").addEventListener("click",async()=>{const {error}=await supabaseClient.auth.signOut();if(error)message(error.message,true);else message("Você saiu da conta.")});
  $("content-search").addEventListener("input",renderContent);
  document.querySelectorAll(".type-filter").forEach(el=>el.addEventListener("change",renderContent));
  ["hide-completed","hide-spoilers"].forEach(id=>$(id).addEventListener("change",renderContent));
  $("select-all-categories").addEventListener("click",()=>{document.querySelectorAll(".type-filter").forEach(el=>el.checked=true);renderContent()});
  $("select-no-categories").addEventListener("click",()=>{document.querySelectorAll(".type-filter").forEach(el=>el.checked=false);renderContent()});
  $("clear-filters").addEventListener("click",()=>{$("content-search").value="";document.querySelectorAll(".type-filter").forEach(el=>el.checked=true);$("hide-completed").checked=false;$("hide-spoilers").checked=true;renderContent()});
  $("refresh-content").addEventListener("click",loadContent);
  init();
})();