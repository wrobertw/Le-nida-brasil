(() => {
  const $ = (id) => document.getElementById(id);
  const statusEl = $("connection-status");
  const contentList = $("content-list");
  const accountArea = $("account-area");
  const signedInArea = $("signed-in-area");
  let supabaseClient = null;
  let currentUser = null;
  let allContent = [];
  let completedIds = new Set();

  function setStatus(message, error = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle("error", error);
  }
  function message(text, error = false) {
    const el = $("auth-message");
    el.textContent = text;
    el.style.color = error ? "#ffb5a9" : "#b9d9a0";
  }
  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }
  const typeNames = {
    location:"Local", mission:"Missão", collectible:"Colecionável",
    achievement:"Conquista", activity:"Atividade"
  };

  async function loadContent() {
    if (!supabaseClient) return;
    contentList.innerHTML = '<p class="muted">Consultando o catálogo…</p>';
    const { data, error } = await supabaseClient
      .from("game_content")
      .select("id,content_type,title,description,category,region,is_secret,spoiler_level,verification_status,gamerscore")
      .order("title", { ascending: true })
      .limit(200);
    if (error) {
      contentList.innerHTML = '<p class="muted">Não foi possível carregar o catálogo. Confira as permissões da tabela no Supabase.</p>';
      console.error(error);
      return;
    }
    allContent = data || [];
    await loadCompletedIds();
    renderContent();
  }

  async function loadCompletedIds() {
    completedIds = new Set();
    if (!currentUser) return;
    const { data, error } = await supabaseClient
      .from("player_progress")
      .select("content_id")
      .eq("user_id", currentUser.id)
      .eq("is_completed", true);
    if (error) {
      console.error(error);
      return;
    }
    (data || []).forEach(row => completedIds.add(row.content_id));
  }

  function renderContent() {
    const filter = $("content-filter").value;
    const items = allContent.filter(item => filter === "all" || item.content_type === filter);
    if (!items.length) {
      contentList.innerHTML = '<div class="empty-item muted">Nenhum conteúdo cadastrado ainda. Os itens confirmados serão adicionados ao catálogo futuramente.</div>';
      return;
    }
    contentList.innerHTML = items.map(item => {
      const spoiler = item.is_secret || item.spoiler_level !== "none";
      const description = spoiler
        ? '<span class="spoiler-text">Spoiler oculto — toque para revelar</span>'
        : escapeHtml(item.description || "Descrição ainda não cadastrada.");
      const desc = spoiler
        ? `<details><summary>Spoiler oculto</summary><p>${escapeHtml(item.description || "Descrição ainda não cadastrada.")}</p></details>`
        : `<p>${description}</p>`;
      return `<article class="content-item">
        <h3>${escapeHtml(item.title)}</h3>
        ${desc}
        <div class="item-meta"><span>${typeNames[item.content_type] || "Conteúdo"}</span>
        <span>${escapeHtml(item.verification_status === "verified" ? "Verificado" : item.verification_status === "disputed" ? "Em discussão" : "Pendente de verificação")}</span>
        ${item.region ? `<span>${escapeHtml(item.region)}</span>` : ""}
        ${Number.isInteger(item.gamerscore) ? `<span>${item.gamerscore}G</span>` : ""}</div>
        ${currentUser ? `<label class="completion-toggle"><input type="checkbox" data-content-id="${item.id}" ${completedIds.has(item.id) ? "checked" : ""}> Marcar como concluído</label>` : ""}
      </article>`;
    }).join("");
    contentList.querySelectorAll("[data-content-id]").forEach(control => {
      control.addEventListener("change", async () => {
        const contentId = control.dataset.contentId;
        control.disabled = true;
        let result;
        if (control.checked) {
          result = await supabaseClient.from("player_progress").upsert({
            user_id: currentUser.id,
            content_id: contentId,
            is_completed: true,
            completed_at: new Date().toISOString()
          }, { onConflict: "user_id,content_id" });
        } else {
          result = await supabaseClient.from("player_progress")
            .delete().eq("user_id", currentUser.id).eq("content_id", contentId);
        }
        control.disabled = false;
        if (result.error) {
          control.checked = !control.checked;
          console.error(result.error);
          message("Não foi possível salvar. Confira as permissões do banco.", true);
          return;
        }
        if (control.checked) completedIds.add(contentId);
        else completedIds.delete(contentId);
        await loadProgress();
      });
    });
  }

  async function loadProgress() {
    if (!currentUser) return;
    const { data, error } = await supabaseClient
      .from("player_progress")
      .select("id,is_completed,content_id,game_content(title,content_type)")
      .eq("user_id", currentUser.id)
      .order("updated_at", { ascending: false });
    if (error) {
      $("progress-list").innerHTML = '<p class="muted">Não foi possível carregar seu progresso.</p>';
      console.error(error);
      return;
    }
    const completed = (data || []).filter(row => row.is_completed);
    $("progress-count").textContent = completed.length;
    $("progress-list").innerHTML = completed.length
      ? completed.map(row => `<div class="content-item"><div class="progress-row"><label><input type="checkbox" checked disabled><span>${escapeHtml(row.game_content?.title || "Conteúdo")}</span></label><span class="item-meta">Concluído</span></div></div>`).join("")
      : '<p class="muted">Você ainda não marcou conteúdos como concluídos.</p>';
  }

  async function updateSession(session) {
    currentUser = session?.user || null;
    accountArea.hidden = !!currentUser;
    signedInArea.hidden = !currentUser;
    if (currentUser) {
      $("signed-in-label").textContent = `Conectado como ${currentUser.email}`;
      await loadProgress();
    }
  }

  async function init() {
    if (!window.supabase?.createClient || !window.LEONIDA_SUPABASE_URL || !window.LEONIDA_SUPABASE_PUBLISHABLE_KEY) {
      setStatus("Configuração ausente", true);
      return;
    }
    supabaseClient = window.supabase.createClient(
      window.LEONIDA_SUPABASE_URL,
      window.LEONIDA_SUPABASE_PUBLISHABLE_KEY
    );
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      setStatus("Supabase conectado");
      await updateSession(data.session);
      supabaseClient.auth.onAuthStateChange((_event, session) => {
        // Evita operações assíncronas diretamente dentro do callback de auth.
        setTimeout(() => updateSession(session), 0);
      });
      await loadContent();
    } catch (err) {
      setStatus("Falha na conexão", true);
      console.error(err);
    }
  }

  $("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabaseClient) return message("A conexão ainda não está pronta.", true);
    const email = $("email").value.trim();
    const password = $("password").value;
    $("login-button").disabled = true;
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    $("login-button").disabled = false;
    message(error ? error.message : "Login realizado.");
  });

  $("signup-button").addEventListener("click", async () => {
    if (!supabaseClient) return message("A conexão ainda não está pronta.", true);
    const email = $("email").value.trim();
    const password = $("password").value;
    if (!email || password.length < 6) return message("Informe um e-mail e uma senha com pelo menos 6 caracteres.", true);
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) return message(error.message, true);
    message(data.session
      ? "Conta criada e conectada."
      : "Conta criada! Confira seu e-mail para confirmar o cadastro antes de entrar.");
  });

  $("logout-button").addEventListener("click", async () => {
    const { error } = await supabaseClient.auth.signOut();
    if (error) message(error.message, true);
    else message("Você saiu da conta.");
  });
  $("content-filter").addEventListener("change", renderContent);
  $("refresh-content").addEventListener("click", loadContent);
  init();
})();