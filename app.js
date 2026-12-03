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
  let mapScale=1,mapX=0,mapY=0,isMapDragging=false,dragStart=null;
  function applyMapTransform(){
    const world=$("map-world");if(!world)return;
    world.style.transform="translate("+mapX+"px,"+mapY+"px) scale("+mapScale+")";
    $("zoom-in").disabled=mapScale>=3.5;$("zoom-out").disabled=mapScale<=1;
  }
  function resetMapView(){mapScale=1;mapX=0;mapY=0;applyMapTransform()}
  function zoomMap(factor,clientX,clientY){
    const canvas=$("map-canvas"),rect=canvas.getBoundingClientRect(),cx=clientX??rect.left+rect.width/2,cy=clientY??rect.top+rect.height/2;
    const px=cx-rect.left,py=cy-rect.top,next=Math.max(1,Math.min(3.5,mapScale*factor)),ratio=next/mapScale;
    mapX=px-(px-mapX)*ratio;mapY=py-(py-mapY)*ratio;mapScale=next;applyMapTransform();
  }
  function coordinatesFor(item){
    const points=allContent.filter(p=>p.latitude!==null&&p.longitude!==null&&Number.isFinite(Number(p.latitude))&&Number.isFinite(Number(p.longitude)));
    if(!points.length)return null;
    const lats=points.map(p=>Number(p.latitude)),lons=points.map(p=>Number(p.longitude));
    const minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons);
    return {x:maxLon===minLon?50:10+((Number(item.longitude)-minLon)/(maxLon-minLon))*80,y:maxLat===minLat?50:90-((Number(item.latitude)-minLat)/(maxLat-minLat))*80};
  }
  function hasCoordinates(item){return item&&item.latitude!==null&&item.longitude!==null&&String(item.latitude).trim()!==""&&String(item.longitude).trim()!==""&&Number.isFinite(Number(item.latitude))&&Number.isFinite(Number(item.longitude))}
  function focusOnItem(item){
    if(!hasCoordinates(item))return;
    const pos=coordinatesFor(item),canvas=$("map-canvas"),w=canvas.clientWidth,h=canvas.clientHeight;
    mapScale=Math.max(mapScale,1.65);mapX=w/2-(pos.x/100*w)*mapScale;mapY=h/2-(pos.y/100*h)*mapScale;applyMapTransform();
  }
  function openItem(id,focus=false){
    selectedId=id;renderContent();
    const item=allContent.find(entry=>entry.id===id);
    if(focus&&item&&hasCoordinates(item))focusOnItem(item);
  }
  function renderSelectedDetail(){
    const panel=$("selected-detail"),item=allContent.find(entry=>entry.id===selectedId);
    if(!item){panel.hidden=true;return}
    panel.hidden=false;$("detail-title").textContent=item.title||"Conteúdo";
    const spoiler=!!item.is_secret||(item.spoiler_level&&item.spoiler_level!=="none");
    $("detail-description").textContent=spoiler&&$("hide-spoilers").checked?"Descrição protegida por spoiler. Desative o filtro de spoilers para consultar o conteúdo.":(item.description||"Descrição ainda não cadastrada.");
    const status=item.verification_status==="verified"?"Verificado":item.verification_status==="disputed"?"Em discussão":"Pendente de verificação";
    $("detail-meta").innerHTML="<span>"+escapeHtml(typeNames[item.content_type]||"Conteúdo")+"</span><span>"+status+"</span>"+(item.region?"<span>"+escapeHtml(item.region)+"</span>":"")+(hasCoordinates(item)?"<span>Coordenadas cadastradas</span>":"<span>Sem coordenadas</span>");
    $("focus-selected").hidden=!hasCoordinates(item);
  }
  function renderMap(items){
    const markerLayer=$("map-markers"),mapEmpty=$("map-empty"),points=items.filter(hasCoordinates);
    markerLayer.innerHTML="";$("map-total").textContent=points.length+" pontos";
    $("map-status").textContent=points.length?"Pontos cadastrados no catálogo":"Nenhum ponto visível";
    mapEmpty.hidden=points.length>0;
    if(!points.length){
      const hasAny=allContent.some(hasCoordinates);
      mapEmpty.querySelector("strong").textContent=hasAny?"Nenhum ponto neste filtro":"Mapa em preparação";
      mapEmpty.querySelector("span:last-child").textContent=hasAny?"Altere a pesquisa ou selecione outras categorias para visualizar os pontos.":"A camada cartográfica será integrada quando tivermos uma fonte autorizada. Marcadores aparecerão quando houver coordenadas verificadas.";
    }
    points.forEach(item=>{
      const pos=coordinatesFor(item);if(!pos)return;
      const marker=document.createElement("button");marker.type="button";marker.className="map-marker"+(selectedId===item.id?" selected":"");
      marker.style.left=pos.x+"%";marker.style.top=pos.y+"%";marker.style.background=typeColors[item.content_type]||"#b8ef65";
      marker.title=item.title;marker.setAttribute("aria-label","Ver detalhes de "+item.title);marker.setAttribute("aria-pressed",selectedId===item.id?"true":"false");
      marker.textContent=(item.title||"?").trim().charAt(0).toUpperCase();marker.addEventListener("click",event=>{event.stopPropagation();openItem(item.id,false)});
      markerLayer.appendChild(marker);
    });
    applyMapTransform();
  }
  function renderContent(){
    const items=filteredItems();if(selectedId&&!items.some(item=>item.id===selectedId))selectedId=null;$("results-count").textContent=items.length+" resultados";renderMap(items);renderSelectedDetail();
    if(!items.length){contentList.innerHTML='<div class="empty-item muted">Nenhum conteúdo corresponde aos filtros. Tente mudar a pesquisa ou as categorias.</div>';return}
    contentList.innerHTML=items.map(item=>{
      const spoiler=!!item.is_secret||(item.spoiler_level&&item.spoiler_level!=="none");
      const description=escapeHtml(item.description||"Descrição ainda não cadastrada.");
      const desc=spoiler?'<details><summary>Spoiler oculto — toque para revelar</summary><p>'+description+'</p></details>':'<p>'+description+'</p>';
      const status=item.verification_status==="verified"?"Verificado":item.verification_status==="disputed"?"Em discussão":"Pendente de verificação";
      const selected=selectedId===item.id;
      return '<article class="content-item'+(selected?" is-selected":"")+'" id="item-'+escapeHtml(item.id)+'"><h3>'+escapeHtml(item.title)+'</h3>'+desc+
      '<div class="item-meta"><span>'+typeNames[item.content_type]+'</span><span>'+status+'</span>'+
      (item.region?'<span>'+escapeHtml(item.region)+'</span>':'')+
      (Number.isInteger(item.gamerscore)?'<span>'+item.gamerscore+'G</span>':'')+'</div>'+
      '<div class="content-item-actions"><button class="item-action" type="button" data-open-item="'+escapeHtml(item.id)+'">Ver detalhes</button>'+(hasCoordinates(item)?'<button class="item-action item-action-primary" type="button" data-focus-item="'+escapeHtml(item.id)+'">Ver no mapa ↗</button>':'')+'</div>'+
      (currentUser?'<label class="completion-toggle"><input type="checkbox" data-content-id="'+escapeHtml(item.id)+'" '+(completedIds.has(item.id)?"checked":"")+' > Marcar como concluído</label>':'')+'</article>';
    }).join("");
    contentList.querySelectorAll("[data-open-item]").forEach(control=>control.addEventListener("click",()=>openItem(control.dataset.openItem,false)));
    contentList.querySelectorAll("[data-focus-item]").forEach(control=>control.addEventListener("click",()=>openItem(control.dataset.focusItem,true)));
    contentList.querySelectorAll("[data-content-id]").forEach(control=>control.addEventListener("change",async()=>{
      const contentId=control.dataset.contentId,wasChecked=!control.checked;control.disabled=true;
      const result=control.checked?await supabaseClient.from("player_progress").upsert({user_id:currentUser.id,content_id:contentId,is_completed:true,completed_at:new Date().toISOString()},{onConflict:"user_id,content_id"}):await supabaseClient.from("player_progress").delete().eq("user_id",currentUser.id).eq("content_id",contentId);
      control.disabled=false;
      if(result.error){control.checked=wasChecked;console.error(result.error);message("Não foi possível salvar. Confira as permissões do banco.",true);return}
      if(control.checked)completedIds.add(contentId);else completedIds.delete(contentId);
      await loadProgress();renderContent();
    }));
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
  $("zoom-in").addEventListener("click",()=>zoomMap(1.25));
  $("zoom-out").addEventListener("click",()=>zoomMap(0.8));
  $("map-reset").addEventListener("click",resetMapView);
  const mapViewer=$("map-viewer"),fullscreenButton=$("map-fullscreen");
  function updateFullscreenButton(){
    const active=document.fullscreenElement===mapViewer||mapViewer.classList.contains("fullscreen-fallback");
    fullscreenButton.innerHTML=active?'⛶ <span>Sair da tela cheia</span>':'⛶ <span>Tela cheia</span>';
    fullscreenButton.setAttribute("aria-label",active?"Sair da tela cheia":"Abrir mapa em tela cheia");
    fullscreenButton.title=active?"Sair da tela cheia":"Abrir mapa em tela cheia";
  }
  async function toggleMapFullscreen(){
    try{
      if(document.fullscreenElement===mapViewer){await document.exitFullscreen()}
      else if(document.fullscreenElement){await document.exitFullscreen();await mapViewer.requestFullscreen()}
      else if(mapViewer.requestFullscreen){await mapViewer.requestFullscreen()}
      else{mapViewer.classList.toggle("fullscreen-fallback");document.body.classList.toggle("map-fullscreen-open",mapViewer.classList.contains("fullscreen-fallback"))}
    }catch(error){
      mapViewer.classList.toggle("fullscreen-fallback");
      document.body.classList.toggle("map-fullscreen-open",mapViewer.classList.contains("fullscreen-fallback"));
    }
    updateFullscreenButton();setTimeout(applyMapTransform,80);
  }
  fullscreenButton.addEventListener("click",toggleMapFullscreen);
  document.addEventListener("fullscreenchange",()=>{updateFullscreenButton();setTimeout(applyMapTransform,80)});
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&mapViewer.classList.contains("fullscreen-fallback")){
      mapViewer.classList.remove("fullscreen-fallback");document.body.classList.remove("map-fullscreen-open");updateFullscreenButton();
    }
  });

  $("close-detail").addEventListener("click",()=>{selectedId=null;renderContent()});
  $("focus-selected").addEventListener("click",()=>{const item=allContent.find(entry=>entry.id===selectedId);if(item)focusOnItem(item)});
  const mapCanvas=$("map-canvas");
  mapCanvas.addEventListener("pointerdown",event=>{
    if(event.button!==0||event.target.closest(".map-marker"))return;
    isMapDragging=true;dragStart={x:event.clientX,y:event.clientY,mapX,mapY};mapCanvas.classList.add("is-dragging");mapCanvas.setPointerCapture(event.pointerId);
  });
  mapCanvas.addEventListener("pointermove",event=>{
    if(!isMapDragging||!dragStart)return;
    mapX=dragStart.mapX+(event.clientX-dragStart.x);mapY=dragStart.mapY+(event.clientY-dragStart.y);applyMapTransform();
  });
  const stopMapDrag=()=>{isMapDragging=false;dragStart=null;mapCanvas.classList.remove("is-dragging")};
  mapCanvas.addEventListener("pointerup",stopMapDrag);mapCanvas.addEventListener("pointercancel",stopMapDrag);mapCanvas.addEventListener("lostpointercapture",stopMapDrag);
  mapCanvas.addEventListener("wheel",event=>{event.preventDefault();zoomMap(event.deltaY<0?1.12:0.89,event.clientX,event.clientY)},{passive:false});
  mapCanvas.addEventListener("keydown",event=>{
    if(event.target!==mapCanvas)return;
    if(event.key==="+"||event.key==="="){event.preventDefault();zoomMap(1.2)}
    if(event.key==="-"){event.preventDefault();zoomMap(0.85)}
    if(event.key==="Escape"&&selectedId){selectedId=null;renderContent()}
  });
  $("content-search").addEventListener("input",renderContent);
  document.querySelectorAll(".type-filter").forEach(el=>el.addEventListener("change",renderContent));
  ["hide-completed","hide-spoilers"].forEach(id=>$(id).addEventListener("change",renderContent));
  $("select-all-categories").addEventListener("click",()=>{document.querySelectorAll(".type-filter").forEach(el=>el.checked=true);renderContent()});
  $("select-no-categories").addEventListener("click",()=>{document.querySelectorAll(".type-filter").forEach(el=>el.checked=false);renderContent()});
  $("clear-filters").addEventListener("click",()=>{$("content-search").value="";document.querySelectorAll(".type-filter").forEach(el=>el.checked=true);$("hide-completed").checked=false;$("hide-spoilers").checked=true;renderContent()});
  $("refresh-content").addEventListener("click",loadContent);
  init();
})();