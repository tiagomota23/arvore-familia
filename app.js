// Árvore da Família — sessão (Google via Supabase Auth), acesso pelo link + código da família, Pessoa associada, gestão e dados.
// A árvore (arvore.js) só desenha; aqui decide-se quem entra e que camada de dados recebe. A webapp só mostra: as decisões ficam no artifact (Tiago 08/12).
(() => {
  'use strict';
  const CFG = window.ARVORE_CONFIG || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const Q = new URLSearchParams(location.search);
  // Modo de demonstração só em localhost (?demo): sem Google, com a exportação local (export/, fora do git).
  //   ?demo            → gestor (Tiago)
  //   ?demo&membro=ID  → membro ancorado na pessoa ID (vê só a camada «familia»)
  //   ?demo&semconta   → ecrã de entrada
  const DEMO = ['localhost', '127.0.0.1'].includes(location.hostname) && Q.has('demo');
  const sb = !DEMO && window.supabase && CFG.SUPABASE_URL && !/COLOCAR/.test(CFG.SUPABASE_URL)
    ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } })
    : null;
  let ME = null; // meu_acesso(): { email, nome, papel, pessoa_id (Pessoa associada), associacao, familia_nome, casal_a, casal_b, ancora, … }

  // ---------- URL permanente da família (…/arvore-familia/tiago-mota → 404.html → ?f=tiago-mota; Tiago 13/12 ~22:00).
  // O slug guarda-se no dispositivo até a pessoa entrar. Links antigos com token (?familia=TOKEN) redirecionam para o URL da família.
  // Os convites antigos de uso único (?convite=TOKEN) foram retirados: quem abrir um vê «Convite expirado».
  const FAM_KEY = 'arvore.familia';
  // link do email de contribuição: …#gestao-c-‹id› abre a Gestão com essa contribuição destacada (Tiago 14/12)
  let CONTRIB_FOCO = null;
  if (/^#gestao-c-[0-9a-f-]{36}$/.test(location.hash)) { CONTRIB_FOCO = location.hash.slice(10); history.replaceState(null, '', location.pathname + location.search + '#gestao'); }
  // endereços antigos (tiago-mota…) e links com token (?familia=) foram descartados a 14/12 (Tiago): endereço desconhecido → «Endereço não encontrado»
  let CONVITE_ANTIGO = false, ENDERECO_INVALIDO = false;
  try {
    localStorage.removeItem('arvore.convite');
    const f = Q.get('f'), fm = Q.get('familia');
    if (Q.has('convite')) { CONVITE_ANTIGO = true; Q.delete('convite'); }
    if (f !== null) { if (/^[a-z0-9-]{1,60}$/.test(f)) localStorage.setItem(FAM_KEY, f); else { localStorage.removeItem(FAM_KEY); ENDERECO_INVALIDO = true; } Q.delete('f'); }
    if (fm !== null) { localStorage.removeItem(FAM_KEY); ENDERECO_INVALIDO = true; Q.delete('familia'); }
    if (!/^[a-z0-9-]{1,60}$/.test(localStorage.getItem(FAM_KEY) || 'x')) localStorage.removeItem(FAM_KEY);
    if (CONVITE_ANTIGO || f !== null || fm !== null) history.replaceState(null, '', location.pathname + (Q.toString() ? '?' + Q : '') + location.hash);
  } catch (e) {}
  const linkFamilia = () => { try { return localStorage.getItem(FAM_KEY); } catch (e) { return null; } };
  const esqueceLink = () => { try { localStorage.removeItem(FAM_KEY); } catch (e) {} };
  const URL_BASE = location.origin + location.pathname.replace(/[^/]*$/, '');
  const urlFamilia = slug => URL_BASE + slug;
  const EXPIRADO = 'Convite expirado — pede um novo link à família.';
  const NAO_ENCONTRADO = 'Endereço não encontrado — pede o endereço à tua família.';

  // ---------- ecrãs
  function gate(msg, showButton = true, extra = '') {
    $('#view-app').hidden = true; $('#view-login').hidden = false;
    $('#btn-google').hidden = !showButton;
    $('#login-msg').innerHTML = msg || (ENDERECO_INVALIDO ? NAO_ENCONTRADO : CONVITE_ANTIGO ? EXPIRADO : linkFamilia() ? 'Entre com a sua conta Google.' : '');
    $('#login-extra').innerHTML = extra;
  }
  // título da árvore = nome do casal raiz do utilizador (também nos ecrãs depois de entrar)
  const NOME_KEY = 'arvore.nome';   // último nome da família neste dispositivo (só o nome; ecrã de arranque — Tiago 13/12)
  function titulo(t) {
    if (!t) return;
    try { localStorage.setItem(NOME_KEY, t); } catch (e) {}
    document.title = t;
    const h = $('#view-login h1'); if (h) h.textContent = t;
    const m = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (m) m.content = t;
  }
  try { titulo(localStorage.getItem(NOME_KEY)); } catch (e) {}
  // ecrã de arranque: nome da família pelo URL (só o nome); link antigo com token → URL permanente da família
  const FAMILIA_PRONTA = (async () => {
    if (!sb) return;
    try {
      if (linkFamilia()) {
        const { data, error } = await sb.rpc('familia_por_slug', { p_slug: linkFamilia() });
        if (data) { titulo(data.nome); if (data.slug !== linkFamilia()) localStorage.setItem(FAM_KEY, data.slug); }
        else if (!error) { esqueceLink(); ENDERECO_INVALIDO = true; }
      }
      if (ENDERECO_INVALIDO) { const m = $('#login-msg'); if (m && !$('#view-login').hidden) m.textContent = NAO_ENCONTRADO; }
    } catch (e) {}
  })();
  $('#btn-google').onclick = async () => {
    if (!sb) { $('#login-msg').textContent = 'A app ainda não está ligada ao Supabase (config.js).'; return; }
    $('#login-msg').textContent = 'A abrir o Google…';
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) $('#login-msg').textContent = 'Erro: ' + error.message;
  };
  async function sair(msg) {
    // ===== OFFLINE (PWA parte 2): sem rede, o signOut do supabase-js devolve erro e deixa a sessão guardada → apaga-a à mão;
    // «Sair» apaga a camada guardada, as fichas, o acesso (ME) e a cache de imagens (a âncora por email fica, como antes)
    // avisos: o telemóvel deixa de os receber ao «Sair» (trazem o email de quem pede acesso); apaga a linha enquanto a sessão vale (18/12)
    try { const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(); const s = reg && reg.pushManager && await reg.pushManager.getSubscription();
      if (s) { const ep = s.endpoint; await s.unsubscribe().catch(() => {}); if (sb) await sb.from('push_subscricoes').delete().eq('endpoint', ep).then(() => {}, () => {}); } } catch (e) {}
    let saiu = false;
    try { if (sb) { const { error } = await sb.auth.signOut(); saiu = !error; } } catch (e) {}
    if (sb && !saiu) apagaSessaoLocal();
    await limpaPessoal();
    // ===== fim OFFLINE
    ME = null; gate(msg);
  }
  function conta() {
    $('#conta').innerHTML = `<span class="muted">${esc(ME.email)}${ME.papel === 'gestor' ? ' · gestor' : ''}</span> <button class="linkbtn" id="sair" type="button">Sair</button>`;
    $('#sair').onclick = () => sair(DEMO ? 'Modo de demonstração: recarregue a página para voltar.' : 'Sessão terminada.');
    pushBotao();   // avisos Web Push (bloco «avisos Web Push» mais abaixo)
  }

  // ===== OFFLINE (PWA parte 2, 18/12; avaliacao_app_iphone.md §2.2) =====================================================
  // Cópia local dos dados (IndexedDB «arvore», store «kv»): «<email>:<camada>» = { versao, dados } (o núcleo), «<email>:<camada>:em» =
  // quando foi confirmada atual pela última vez, «fichas» (blocos das fichas, arvore-render.js), «me» (meu_acesso, para arrancar sem rede),
  // «dono» (email a quem pertence tudo isto). Fica enquanto a sessão Supabase for válida; apaga-se ao «Sair», quando o Supabase dá a sessão
  // por inválida (SIGNED_OUT), quando o acesso deixa de existir, ou quando entra outra conta. NUNCA vai para a Cache Storage do service worker.
  let CONN = null;   // uma só ligação (antes abria uma por pedido e o deleteDatabase ficava bloqueado por elas)
  const idbFim = t => new Promise(ok => { t.oncomplete = t.onerror = t.onabort = () => ok(); });
  const cache = {
    db() {
      if (!CONN) CONN = new Promise((ok, ko) => { const r = indexedDB.open('arvore', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); CONN = null; }; ok(db); }; r.onerror = () => { CONN = null; ko(r.error); }; });
      return CONN;
    },
    async get(k) { try { const db = await this.db(); return await new Promise(ok => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => ok(null); }); } catch (e) { return null; } },
    async set(k, v) { try { const db = await this.db(); const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); await idbFim(t); } catch (e) {} },
    async clear() {
      try { const db = await this.db(); const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); await idbFim(t); db.close(); } catch (e) {}
      CONN = null; try { indexedDB.deleteDatabase('arvore'); } catch (e) {}
    },
  };

  // Imagens vistas (IndexedDB «arvore-img»): as últimas IMG_MAX, CHAVE = caminho do objeto no bucket (img/…), nunca o URL assinado.
  // Guarda-se exatamente o objeto servido (o mesmo que a app mostra; os docid_* já vêm com os números tapados): nada derivado, nenhum token.
  // Store «b»: caminho → Blob · store «t»: caminho → última vez vista (LRU).
  const IMG_MAX = 200;
  // imagem neutra: cores dos tokens --ph-bg / --ph-ink (DESIGN.md), lidas na primeira vez que é precisa
  let PH0 = null;
  const PH = () => { if (PH0) return PH0; const s = getComputedStyle(document.documentElement), a = s.getPropertyValue('--ph-bg').trim(), b = s.getPropertyValue('--ph-ink').trim();
    return (PH0 = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120"><rect width="160" height="120" fill="${a}"/><path d="M52 84l20-26 14 17 11-12 15 21z" fill="${b}"/><circle cx="102" cy="44" r="8" fill="${b}"/></svg>`)); };
  let ICONN = null;
  const imgDb = () => ICONN || (ICONN = new Promise((ok, ko) => {
    const r = indexedDB.open('arvore-img', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('b'); r.result.createObjectStore('t'); };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); ICONN = null; }; ok(db); };
    r.onerror = () => { ICONN = null; ko(r.error); };
  }));
  const imgCache = {
    async get(p) {   // devolve o Blob e marca-o como visto agora
      try {
        const db = await imgDb(), t = db.transaction(['b', 't'], 'readwrite'); let b = null;
        const r = t.objectStore('b').get(p); r.onsuccess = () => { b = r.result || null; if (b) t.objectStore('t').put(Date.now(), p); };
        await idbFim(t); return b;
      } catch (e) { return null; }
    },
    async put(p, blob) {
      try {
        const db = await imgDb(); let t = db.transaction(['b', 't'], 'readwrite');
        t.objectStore('b').put(blob, p); t.objectStore('t').put(Date.now(), p); await idbFim(t);
        // poda: fora as menos vistas recentemente além de IMG_MAX
        t = db.transaction(['b', 't'], 'readwrite'); const st = t.objectStore('t'), ks = st.getAllKeys(), vs = st.getAll();
        vs.onsuccess = () => {
          if (ks.result.length <= IMG_MAX) return;
          const L = ks.result.map((k, i) => [k, vs.result[i]]).sort((a, b) => a[1] - b[1]);
          for (const [k] of L.slice(0, L.length - IMG_MAX)) { st.delete(k); t.objectStore('b').delete(k); const u = OBJ.get(k); if (u) { OBJ.delete(k); setTimeout(() => URL.revokeObjectURL(u), 60e3); } }
        };
        await idbFim(t);
      } catch (e) {}
    },
    async clear() {
      try { const db = await imgDb(); const t = db.transaction(['b', 't'], 'readwrite'); t.objectStore('b').clear(); t.objectStore('t').clear(); await idbFim(t); db.close(); } catch (e) {}
      ICONN = null; try { indexedDB.deleteDatabase('arvore-img'); } catch (e) {}
    },
  };
  const OBJ = new Map(), EM_CURSO = new Map();   // caminho → object URL (desta página) · caminho → descarga em curso
  // fotos de perfil (img/fotos/<nome>) mudam de conteúdo com o MESMO nome (27/12): com rede, a 1.ª vez em cada abertura vem do servidor;
  // a cópia guardada só serve sem rede ou se a descarga falhar. As outras imagens têm nome novo quando mudam.
  const FRESCAS = new Set(), velha = p => /^img\/fotos\/[^/]+$/.test(p) && !FRESCAS.has(p) && !semRede();
  const ehImg = p => /^img\//.test(String(p || ''));
  const SIMULA_OFFLINE = DEMO && Q.has('offline');   // só para testar em localhost: ?demo&offline
  const semRede = () => SIMULA_OFFLINE || navigator.onLine === false;
  const ehErroRede = e => semRede() || /fetch|network|load failed|rede|timeout|aborted|offline/i.test(String(e && (e.message || e)));
  async function imagemLocal(p) {
    if (OBJ.has(p)) { imgCache.get(p); return OBJ.get(p); }   // (o get só atualiza o LRU)
    const b = await imgCache.get(p); if (!b) return null;
    if (OBJ.has(p)) return OBJ.get(p);
    const u = URL.createObjectURL(b); OBJ.set(p, u); return u;
  }
  function imagemRede(p, u) {   // descarrega o objeto servido tal e qual, guarda-o pelo caminho e devolve um object URL (ou null)
    if (EM_CURSO.has(p)) return EM_CURSO.get(p);
    const pr = (async () => {
      try {
        const r = await fetch(u, { credentials: 'omit', cache: 'no-store' }); if (!r.ok) return null;
        const b = await r.blob(); if (!b.size || /^(text|application\/json)/.test(b.type)) return null;
        await imgCache.put(p, b);
        const antes = OBJ.get(p);
        if (!antes || velha(p)) { OBJ.set(p, URL.createObjectURL(b)); if (antes) setTimeout(() => URL.revokeObjectURL(antes), 60e3); }
        FRESCAS.add(p);
        return OBJ.get(p);
      } catch (e) { return null; } finally { EM_CURSO.delete(p); }
    })();
    EM_CURSO.set(p, pr); return pr;
  }
  // tudo o que é pessoal neste dispositivo (a âncora por email, arv-anc-u:*, fica: preferência do utilizador)
  async function limpaPessoal() {
    for (const u of OBJ.values()) { try { URL.revokeObjectURL(u); } catch (e) {} }
    OBJ.clear(); EM_CURSO.clear(); FRESCAS.clear(); signed.clear(); for (const k in VER) delete VER[k];
    await Promise.all([cache.clear(), imgCache.clear()]);
  }
  // os dados guardados pertencem a uma só conta: se entrar outra (ou não se souber de quem são), apagam-se primeiro
  async function donoConfere(email) {
    const d = await cache.get('dono');
    if (d !== email) { await limpaPessoal(); await cache.set('dono', email); }
  }
  // sessão Supabase sem ir à rede: getSession() lê o localStorage; se o token de acesso expirou e não há rede, o supabase-js
  // devolve erro (sem apagar a sessão) → lê-se a sessão guardada (refresh token presente = sessão ainda não revogada que se saiba)
  const chaveSessao = () => { try { return Object.keys(localStorage).find(k => /^sb-.+-auth-token$/.test(k)) || null; } catch (e) { return null; } };
  async function sessaoLocal() {
    let r = null; try { r = await sb.auth.getSession(); } catch (e) { r = { error: e }; }
    if (r && r.data && r.data.session) return r.data.session;
    if (!r || !r.error || !ehErroRede(r.error)) return null;
    try {
      const k = chaveSessao(); const s = k && JSON.parse(localStorage.getItem(k)); if (!s || !s.refresh_token) return null;
      const u = s.user || JSON.parse(localStorage.getItem(k + '-user') || 'null'); const user = u && (u.user || u);
      return user && user.email ? { ...s, user } : null;
    } catch (e) { return null; }
  }
  function apagaSessaoLocal() { try { Object.keys(localStorage).filter(k => /^sb-.+-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
  // camada guardada (núcleo) e data em que foi confirmada atual
  const chaveCamada = c => `${ME.email}:${c}`;
  async function camadaGuardada(camada) {
    const c = await cache.get(chaveCamada(camada)); if (!c || !c.dados) return null;
    return { ...c, em: await cache.get(chaveCamada(camada) + ':em') };
  }
  // aviso discreto ao lado da conta: «sem rede · dados de <data>»
  let OFFLINE_ATIVO = false;
  function avisoRede(em) {
    OFFLINE_ATIVO = true;
    let a = $('#aviso-rede'); const c = $('#conta');
    if (!a && c) { a = document.createElement('span'); a.id = 'aviso-rede'; a.className = 'muted'; a.setAttribute('role', 'status'); c.insertBefore(a, c.firstChild); }
    if (a) a.textContent = 'sem rede · dados de ' + (em ? new Date(em).toLocaleDateString('pt-PT') : 'data desconhecida') + ' · ';
  }
  function avisoRedeFora() { OFFLINE_ATIVO = false; const a = $('#aviso-rede'); if (a) a.remove(); }
  // pedir armazenamento persistente (o Safari pode apagar dados de sites pouco usados) — uma vez, depois de entrar
  function persistir() {
    try {
      if (localStorage.getItem('arvore.persist') || !navigator.storage || !navigator.storage.persist) return;
      localStorage.setItem('arvore.persist', '1'); navigator.storage.persist().catch(() => {});
    } catch (e) {}
  }
  const SEM_REDE_MSG = 'Sem rede, e ainda não há dados guardados neste dispositivo. Ligue-se à Internet para abrir a árvore.';
  let GATE_SEM_REDE = false;
  async function arrancarSemRede(email) {   // sessão válida guardada, sem servidor: arranca com o acesso e a camada guardados
    const me = await cache.get('me');
    if (!me || me.email !== email || !me.papel) {
      GATE_SEM_REDE = true;
      gate(SEM_REDE_MSG, false, '<div class="gbtns entr"><button class="dbtn" id="e-rede">Tentar de novo</button></div>');
      $('#e-rede').onclick = () => location.reload();
      return;
    }
    ME = me; return arrancar();
  }
  // voltou a rede: confirma o acesso (pode ter sido retirado) e deixa o vigia da versão trazer dados novos
  window.addEventListener('online', async () => {
    if (DEMO) return;
    if (GATE_SEM_REDE && !ME) { GATE_SEM_REDE = false; return entrar(); }
    if (!OFFLINE_ATIVO || !ME) return;
    try {
      const a = await rpc('meu_acesso');
      if (!a || !a.papel) { await limpaPessoal(); ME = null; return gate('Já não tem acesso a esta árvore.'); }
      ME = a; await cache.set('me', a);
    } catch (e) {}
  });
  // ===== fim OFFLINE ========================================================================================================

  // ---------- dados da árvore: camada «gestor» (completa) ou «familia» (sem o trabalho interno)
  const VER = {};   // versão das camadas já carregadas (arvore_export.versao; no demo, o Last-Modified do export)
  async function versaoServidor(camada) {
    if (semRede()) throw new Error('sem rede');   // OFFLINE
    if (DEMO) { const r = await fetch(`export/${camada}.json`, { method: 'HEAD', cache: 'no-cache' }); return r.ok ? (r.headers.get('last-modified') || r.headers.get('etag')) : null; }
    const { data, error } = await sb.from('arvore_export').select('versao').eq('camada', camada).maybeSingle();
    if (error) throw error;
    return data && data.versao;
  }
  // dados ao vivo (BD fase 4, 07/12): cada decisão gera build + exportar.py --enviar; de 10 em 10 s, só com o separador visível,
  // vê se a versão mudou e recarrega só os dados (ARV.reload mantém separador, pessoa aberta, filtros e scroll)
  let VIGIA = null, AVER = false;
  function vigiarVersao(camada) {
    const ver = async () => {
      if (AVER || !ME || document.visibilityState !== 'visible') return;
      AVER = true;
      try {
        const v = await versaoServidor(camada);
        if (v && OFFLINE_ATIVO) avisoRedeFora();   // OFFLINE: o servidor respondeu → fora o aviso «sem rede»
        if (v && VER[camada] && v !== VER[camada]) { const d = await carregarDados(camada); if (window.ARV && ARV.reload) ARV.reload(d); }
      } catch (e) { console.warn('versão da árvore:', e); } finally { AVER = false; }
    };
    if (VIGIA) return;
    VIGIA = setInterval(ver, 10000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ver(); });
  }
  async function carregarDados(camada) {
    if (semRede()) throw new Error('sem rede');   // OFFLINE: nem tenta (o arranque usa a camada guardada)
    if (DEMO) { const r = await fetch(`export/${camada}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error('Falta export/' + camada + '.json — corra tools/exportar.py'); VER[camada] = r.headers.get('last-modified') || r.headers.get('etag');
      const d = await r.json(); await cache.set(chaveCamada(camada), { versao: VER[camada], dados: d }); await cache.set(chaveCamada(camada) + ':em', Date.now()); return d; }   // OFFLINE: guardada também no demo, para testar
    const { data: v, error: e1 } = await sb.from('arvore_export').select('versao').eq('camada', camada).maybeSingle();
    if (e1) throw e1;
    if (!v) throw new Error('A árvore ainda não foi exportada para o Supabase.');
    VER[camada] = v.versao;
    const key = `${ME.email}:${camada}`, c = await cache.get(key);
    if (c && c.versao === v.versao) { await cache.set(key + ':em', Date.now()); return c.dados; }   // OFFLINE: «:em» = confirmada atual agora
    const { data, error } = await sb.from('arvore_export').select('versao,dados').eq('camada', camada).single();
    if (error) throw error;
    const dados = await desembrulhar(data.dados);
    await cache.set(key, { versao: data.versao, dados });
    await cache.set(key + ':em', Date.now());
    return dados;
  }
  // o exportar.py envia «dados» como string "gz:" + base64(gzip(JSON)) — o upsert de 8 MB em jsonb dava statement timeout (57014)
  async function desembrulhar(d) {
    if (typeof d !== 'string' || !d.startsWith('gz:')) return d;
    const bin = Uint8Array.from(atob(d.slice(3)), c => c.charCodeAt(0));
    return JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }

  // ---------- imagens (bucket privado «arvore», URLs assinados de 1 hora)
  // ===== OFFLINE (PWA parte 2): primeiro a cache local das imagens (pelo caminho img/…); sem ela, URL assinado → descarga → cache.
  // Sem rede e sem cópia: imagem neutra (PH()). Os links (data-mh) usam a cópia local se houver, senão o URL assinado.
  const signed = new Map();
  async function assina(paths) {
    const falta = paths.filter(p => !signed.has(p)); if (!falta.length || semRede()) return;
    if (DEMO) { for (const p of falta) signed.set(p, 'export/' + p); return; }
    try {
      const { data } = await sb.storage.from('arvore').createSignedUrls(falta, 3600);
      for (const x of data || []) if (x.signedUrl) signed.set(x.path, x.signedUrl);
      setTimeout(() => falta.forEach(p => signed.delete(p)), 50 * 60e3);
    } catch (e) {}
  }
  const ehPerfil = p => /^img\/fotos\/[^/]+$/.test(String(p || ''));
  async function media(root) {
    const els = [...root.querySelectorAll('[data-m],[data-mh]')];
    if (!els.length) return;
    const paths = [...new Set(els.map(e => e.dataset.m || e.dataset.mh))];
    // foto de perfil: nunca sem src enquanto espera (senão vê-se uma imagem partida). Só nelas: nos documentos o recorte lê o 1.º «load»
    for (const e of els) if (ehPerfil(e.dataset.m) && !e.getAttribute('src')) e.src = PH();
    const loc = new Map();
    await Promise.all(paths.map(async p => { const u = await imagemLocal(p); if (u) loc.set(p, u); }));
    for (const e of els) { const l = loc.get(e.dataset.m); if (l) e.src = l; }   // a cópia guardada vê-se já, mesmo que venha outra
    await assina(paths.filter(p => !loc.has(p) || velha(p)));
    for (const e of els) {
      const p = e.dataset.m || e.dataset.mh, l = loc.get(p), u = signed.get(p);
      if (e.dataset.m) {
        if (u && (!l || velha(p))) imagemRede(p, u).then(o => {
          if (e.dataset.m !== p) return;
          if (!o && ehPerfil(p)) e.onerror = () => { e.onerror = null; e.src = PH(); };
          e.src = o || l || u;
        });
        else if (!l) e.src = PH();
      } else if (u || l) e.href = velha(p) && u ? u : l || u;
    }
  }

  async function url(p) {   // URL de uma imagem (visor dos assentos) ou de um bloco de fichas (fichas/…: sem cache de imagens)
    if (ehImg(p) && !velha(p)) { const l = await imagemLocal(p); if (l) return l; }
    await assina([p]);
    const u = signed.get(p);
    if (!ehImg(p)) return u;
    if (!u) return (await imagemLocal(p)) || PH();
    return (await imagemRede(p, u)) || (await imagemLocal(p)) || u;
  }
  // ===== fim OFFLINE (imagens)

  // ---------- API de gestão (RPCs no Supabase; em demonstração, localStorage)
  const demoStore = { get: k => { try { return JSON.parse(localStorage.getItem('arvore.demo.' + k)) ?? null; } catch (e) { return null; } }, set: (k, v) => localStorage.setItem('arvore.demo.' + k, JSON.stringify(v)) };
  function demoInit() {
    const fam = { id: 'f1', nome: 'Família de Tiago e Catarina Mota', casal_a: '1000003', casal_b: '1000005', ancora: null, url_token: null, url_ativo: false, tem_codigo: false };
    if (!demoStore.get('familias')) demoStore.set('familias', [fam]);
    if (!demoStore.get('membros')) demoStore.set('membros', [
      { email: 'gestor@demo', nome: 'Tiago (demo)', papel: 'gestor', pessoa_id: '1000003', associacao: 'confirmada', familia_id: 'f1', subst: {}, added_at: new Date().toISOString() },
      { email: 'prima@exemplo.pt', nome: 'Prima (exemplo)', papel: 'membro', pessoa_id: '1000004', associacao: 'por_confirmar', familia_id: 'f1', subst: {}, added_at: new Date().toISOString() }]);
    if (!demoStore.get('pedidos')) demoStore.set('pedidos', []);
  }
  function demoEfetivo(m, F) {   // o mesmo cálculo que membro_json() no servidor
    const f = F.find(x => x.id === m.familia_id) || {}, s = m.subst || {};
    return { ...m, familia: f.nome, casal_a: s.casal_a || f.casal_a, casal_b: s.casal_a ? s.casal_b : (s.casal_b || f.casal_b), familia_nome: s.familia_nome || f.nome,
      ancora: s.ancora || (!s.casal_a && f.ancora) || s.casal_a || f.casal_a || m.pessoa_id, ancora_omissao: !s.ancora };
  }
  async function rpc(fn, args = {}) {
    if (!DEMO) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }
    demoInit();
    const M = demoStore.get('membros'), P = demoStore.get('pedidos'), F = demoStore.get('familias');
    if (fn === 'gestao_listar') return { membros: M.map(m => demoEfetivo(m, F)), familias: F.map(f => ({ ...f, n_membros: M.filter(m => m.familia_id === f.id).length, pelo_url: [] })), pedidos: P.filter(p => p.estado === 'pendente') };
    if (fn === 'gestao_membro') { const m = M.find(x => x.email === args.p_email), p = args.p; m.subst = m.subst || {};
      if ('pessoa_id' in p) m.pessoa_id = p.pessoa_id; if ('familia_id' in p) m.familia_id = p.familia_id;
      if (p.recusar) { m.pessoa_id = null; m.associacao = 'por_confirmar'; } if (p.confirmar) m.associacao = 'confirmada'; demoStore.set('membros', M); return demoEfetivo(m, F); }
    if (fn === 'gestao_familia') { if (!args.p_id) { const f = { id: 'f' + Date.now(), ...args.p, url_ativo: false }; F.push(f); demoStore.set('familias', F); return f.id; }
      Object.assign(F.find(f => f.id === args.p_id), args.p); demoStore.set('familias', F); return args.p_id; }
    if (fn === 'familia_url') { const f = F.find(x => x.id === args.p_id); f.tem_url = true; f.url_ativo = true; f.url_em = new Date().toISOString(); demoStore.set('familias', F); return 'demo' + Math.random().toString(36).slice(2).padEnd(18, 'x'); }
    if (fn === 'pessoas_para_associar') { const t = String(args.p_q || '').split(/\s+/).filter(Boolean); return ARV.pessoas().filter(p => !p.nm && t.every(x => p._s.includes(x))).slice(0, 20).map(p => ({ id: String(p.id), n: p.n, datas: datasDe(p), pais: paisDe(p, ARV.by) })); }
    if (fn === 'familia_desativar') { F.find(x => x.id === args.p_id).url_ativo = false; demoStore.set('familias', F); return null; }
    if (fn === 'familia_codigo') { F.find(x => x.id === args.p_id).tem_codigo = true; demoStore.set('familias', F); return 'DEMO-2345'; }
    if (fn === 'remover_membro') { demoStore.set('membros', M.filter(x => x.email !== args.p_email)); return null; }
    if (fn === 'pessoas_ocupadas') return M.map(m => m.pessoa_id).filter(Boolean);
    if (fn === 'meu_acesso') return ME;
    throw new Error('rpc ' + fn);
  }

  // ---------- escolher uma pessoa da árvore (pesquisa por nome ou id; mostra datas e pais para distinguir homónimos)
  const nrmTxt = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const datasDe = p => p.nb && p.nm ? `${p.nb} – ${p.nm}` : p.nb ? 'n. ' + p.nb : p.nm ? '† ' + p.nm : 'sem datas';
  const paisDe = (p, by) => (p.pa || []).map(i => (by(i) || {}).n).filter(Boolean).join(' e ');
  function picker(el, initial, onPick, opt = {}) {
    el.innerHTML = `<div class="egobox pick"><input type="search" autocomplete="off" placeholder="${esc(opt.ph || 'Pessoa da árvore (nome ou id)…')}"><div class="egosug" role="listbox" hidden></div></div>`;
    const q = el.querySelector('input'), box = el.querySelector('.egosug');
    let chosen = null;
    const set = (id, quiet) => { chosen = id ? String(id) : null; q.value = chosen ? ARV.nome(chosen) : ''; if (!quiet) onPick(chosen); };
    q.addEventListener('input', () => {
      chosen = null; onPick(null);
      const t = nrmTxt(q.value.trim()).split(/\s+/).filter(Boolean);
      if (!t.length) { box.hidden = true; return; }
      const L = ARV.pessoas().filter(p => !p.del && t.every(x => p._s.includes(x))).slice(0, 10);
      box.innerHTML = L.map(p => `<button type="button" role="option" data-id="${esc(p.id)}">${esc(p.n)}<small>${esc(datasDe(p))}${paisDe(p, ARV.by) ? ' · pais: ' + esc(paisDe(p, ARV.by)) : ''} · ${esc(p.id)}</small></button>`).join('') || '<div class="egonote" style="padding:6px 10px">Ninguém com esse nome.</div>';
      box.hidden = false;
      box.querySelectorAll('button').forEach(b => b.onclick = () => { box.hidden = true; set(b.dataset.id); });
    });
    set(initial, true);
    return { get: () => chosen, set };
  }
  const pessoaLink = id => id ? `<a href="#p${esc(ARV.hk(id))}">${esc(ARV.nome(id))}</a>` : '<span class="muted">—</span>';
  const quando = d => d ? new Date(d).toLocaleDateString('pt-PT') : '';

  // ---------- contribuições dos utilizadores (Tiago 13/12; spec work/contribuicoes_utilizadores_spec.md)
  // A webapp NÃO escreve na árvore: grava em «contribuicoes» (RPC contribuir, que confirma o âmbito no servidor); o importador leva-as ao Decidor.
  const TIPOS_F = ['Nascimento', 'Batizado', 'Casamento', 'Morte', 'Sepultamento', 'Profissão', 'Residência', 'Educação', 'Estado civil', 'Nome alternativo', 'Nota'];
  const CANON = { Batismo: 'Batizado', MARR: 'Casamento', 'Ocupação': 'Profissão', 'Óbito': 'Morte', 'Nome alternativo ?': 'Nome alternativo' };
  const canon = t => CANON[String(t || '').trim()] || String(t || '').trim();
  const COM_DATA = new Set(['Nascimento', 'Batizado', 'Casamento', 'Morte', 'Sepultamento']);
  const ESTADO_C = { pendente: 'pendente', bloqueada_revisao: 'bloqueada — enviada para revisão', aceite: 'aceite', rejeitada: 'rejeitada', revertida: 'revertida' };
  const OPS = { novo: 'facto novo', editar: 'edição', remover: 'pedido de remoção', nova_pessoa: 'pessoa nova' };
  const REL = { conjuge: 'cônjuge', filho: 'filho/a', pai: 'pai', mae: 'mãe', irmao: 'irmão/ã' };
  let MINHAS = null;
  async function minhas(forcar) { if (!MINHAS || forcar) { try { MINHAS = (await rpc('minhas_contribuicoes')) || []; } catch (e) { MINHAS = []; } } return MINHAS; }
  function ambito() {
    const S = new Set(); const e = ME && ME.pessoa_id && ARV.by(ME.pessoa_id); if (!e) return S;
    const add = L => (L || []).forEach(i => S.add(String(i)));
    S.add(String(e.id)); add(e.pa); add(e.cj); add((e.fm || []).map(m => m.c).filter(Boolean)); add(e.fl); add(e.ir);
    for (const pa of e.pa || []) add((ARV.by(pa) || {}).fl);   // meios-irmãos
    return S;
  }
  function podeContribuir(pid) {
    if (!ME || DEMO && !ME) return false;
    if (ME.papel === 'gestor') return true;
    return ME.associacao === 'confirmada' && ambito().has(String(pid));
  }
  // datas: «12/03/1901», «1901», «c. 1900», «Antes de 1901», «03/1901»
  function dataP(t) {
    const s = String(t || '').trim(); if (!s) return null;
    const q = /^\s*(c\.|cerca|aprox)/i.test(s) ? 'c' : /^\s*antes/i.test(s) ? 'antes' : /^\s*depois/i.test(s) ? 'depois' : null;
    let m = s.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); if (m) return { y: +m[3], m: +m[2], d: +m[1], q };
    m = s.match(/(\d{1,2})[\/.-](\d{4})/); if (m) return { y: +m[2], m: +m[1], q };
    m = s.match(/\b(\d{4})\b/) || s.match(/(?:^|[^\w\/.])(\d{1,3})(?![\w\/ºª]|\.\S)/); return m ? { y: +m[1], q } : null;   // datas medievais (Base v2, 17/12)
  }
  function datasCompativeis(of, nv) {
    const a = dataP(of), b = dataP(nv); if (!a || !b) return true;
    const n = x => x.y * 10000 + (x.m || 0) * 100 + (x.d || 0);
    if (a.q === 'c') return Math.abs(a.y - b.y) <= 2;
    if (a.q === 'antes') return n(b) <= n(a);
    if (a.q === 'depois') return n(b) >= n(a);
    if (b.q === 'c') return Math.abs(a.y - b.y) <= 2;
    return a.y === b.y && (!a.m || !b.m || a.m === b.m) && (!a.d || !b.d || a.d === b.d);
  }
  function locaisCompativeis(of, nv) {
    const a = nrmTxt(of).replace(/[^a-z0-9 ,]/g, ' ').trim(), b = nrmTxt(nv).replace(/[^a-z0-9 ,]/g, ' ').trim();
    if (!a || !b) return true;
    if (a.includes(b) || b.includes(a)) return true;
    const pa = a.split(',').map(x => x.trim()).filter(Boolean), pb = b.split(',').map(x => x.trim()).filter(Boolean);
    return pa.some(x => pb.includes(x));
  }
  // aviso imediato no cliente: contradiz um facto OFICIAL (mesmo tipo; o verde do build = f.oficial)? — quem decide é o importador/Decidor
  function avisoOficial(p, facto, item, op) {
    const fs = [...(p.f || []), ...(p.fm || []).flatMap(m => m.f || [])].filter(f => f.oficial);
    const fonte = f => { const x = (f.fx || []).find(x => /assento|documento/.test(x.tipo || '') && x.titulo); return x ? x.titulo : String(f.ok_assento || 'fonte oficial'); };
    const resumo = f => [f.data, f.local].filter(Boolean).join(', ');
    if (op === 'remover') { const f = fs.find(f => f.item_id === item); return f ? `Bloqueado: ${f.tipo} confirmado por fonte oficial (${fonte(f)}${resumo(f) ? ': ' + resumo(f) : ''}).` : ''; }
    const t = canon(facto.tipo); if (!COM_DATA.has(t)) return '';
    for (const f of fs.filter(f => canon(f.tipo) === t)) {
      if (facto.data && f.data && !datasCompativeis(f.data, facto.data)) return `Bloqueado: ${fonte(f)} diz ${f.tipo.toLowerCase()} em ${f.data}${f.local ? ', ' + f.local : ''}.`;
      if (facto.local && f.local && !locaisCompativeis(f.local, facto.local)) return `Bloqueado: ${fonte(f)} diz ${f.tipo.toLowerCase()} em ${f.local}${f.data ? ' (' + f.data + ')' : ''}.`;
    }
    return '';
  }
  function avisoNovaPessoa(p, np) {
    if (np.relacao !== 'pai' && np.relacao !== 'mae') return '';
    const sx = np.relacao === 'pai' ? 'M' : 'F';
    const pa = (p.pa || []).find(i => (ARV.by(i) || {}).s === sx);
    if (pa && p.ok_pais && p.ok_pais[String(pa)]) return `Bloqueado: a filiação de ${p.n} (${np.relacao === 'pai' ? 'pai' : 'mãe'}: ${ARV.nome(pa)}) está provada por ${String(p.ok_pais[String(pa)]).replace(/^[^:]+:\s*/, '')}.`;
    return '';
  }
  const resumoC = c => {
    if (c.op === 'nova_pessoa') { const n = c.nova_pessoa || {}; return `${n.relacao === 'conjuge' && (n.sexo === 'M' || n.sexo === 'F') ? (n.sexo === 'M' ? 'marido' : 'mulher') : REL[n.relacao] || n.relacao}: ${n.nome || ''}`; }
    const f = c.facto || c.antes || {}; return [f.tipo, f.data, f.local, f.valor].filter(Boolean).join(' · ');
  };
  const estadoC = c => `<span class="pill cst-${esc(c.estado)}">${esc(ESTADO_C[c.estado] || c.estado)}</span>${c.razao ? ` <span class="muted">— ${esc(c.razao)}</span>` : c.estado === 'bloqueada_revisao' && c.aviso ? ` <span class="muted">— ${esc(c.aviso)}</span>` : ''}`;
  function formFacto(box, p, f, op, feito) {
    const tipos = TIPOS_F.includes(canon(f && f.tipo)) || !f ? TIPOS_F : [f.tipo, ...TIPOS_F];
    box.innerHTML = `<div class="ged cform">
      ${op === 'remover' ? `<div style="grid-column:1/-1">Pedir a remoção de <b>${esc(resumoC({ facto: f }))}</b>. Quem decide é o Decidor; nada se apaga sozinho.</div>` : `
      <label>Tipo</label><select class="ct">${tipos.map(t => `<option${canon(f && f.tipo) === canon(t) ? ' selected' : ''}>${esc(t)}</option>`).join('')}<option value="">outro…</option></select>
      <label class="ctol" hidden>Qual?</label><input class="cto" type="text" hidden>
      <label>Data</label><input class="cd" type="text" placeholder="ex.: 12/03/1901, c. 1900" value="${esc(f && f.data || '')}">
      <label>Local</label><input class="cl" type="text" placeholder="ex.: Loriga, Seia" value="${esc(f && f.local || '')}">
      <label>Texto</label><input class="cv" type="text" placeholder="ex.: professor; nome; descrição" value="${esc(f && (f.valor || '') || '')}">`}
      <label>Nota</label><input class="cn" type="text" placeholder="como sabe (opcional)">
      <div class="muted" style="grid-column:1/-1">Fonte: o seu testemunho («Testemunho de ${esc(ARV.nome(ME.pessoa_id) || ME.nome || ME.email)}»). O que contradiga uma fonte oficial fica «bloqueada — enviada para revisão».</div>
      <div class="caviso" style="grid-column:1/-1"></div>
      <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-env="1">Enviar</button><button class="linkbtn" data-cx="1">cancelar</button><span class="msg muted"></span></div></div>`;
    const $b = q => box.querySelector(q);
    const ct = $b('.ct'); if (ct) ct.onchange = () => { const o = !ct.value; $b('.cto').hidden = !o; $b('.ctol').hidden = !o; };
    const ler = () => op === 'remover' ? null : { tipo: ($b('.ct').value || $b('.cto').value || '').trim(), data: $b('.cd').value.trim(), local: $b('.cl').value.trim(), valor: $b('.cv').value.trim() };
    const verAviso = () => { const fx = ler(); const a = avisoOficial(p, fx || {}, f && f.item_id, op); $b('.caviso').innerHTML = a ? `<div class="kv aviso">${esc(a)}</div>` : ''; return a; };
    box.querySelectorAll('input,select').forEach(i => i.addEventListener('change', verAviso));
    verAviso();
    $b('[data-cx]').onclick = () => { box.hidden = true; box.innerHTML = ''; };
    $b('[data-env]').onclick = async () => {
      const fx = ler(); if (fx) { for (const k in fx) if (!fx[k]) delete fx[k]; if (!fx.tipo) { $b('.msg').textContent = 'Falta o tipo.'; return; } if (!fx.data && !fx.local && !fx.valor) { $b('.msg').textContent = 'Falta a data, o local ou o texto.'; return; } }
      const aviso = verAviso();
      if (aviso && !confirm(aviso + '\n\nA contribuição fica «bloqueada — enviada para revisão»: o oficial mantém-se e o Tiago decide. Enviar?')) return;
      $b('.msg').textContent = 'A enviar…';
      try {
        await rpc('contribuir', { p_op: op, p_pessoa: String(p.id), p_item: f && f.item_id || null, p_facto: fx, p_antes: f ? { tipo: f.tipo, data: f.data, local: f.local, valor: f.valor, oficial: !!f.oficial } : null, p_nova: null, p_nota: $b('.cn').value.trim() || null, p_aviso: aviso || null });
        await minhas(true); feito();
      } catch (e) { $b('.msg').textContent = 'Erro: ' + (e.message || e); }
    };
  }
  function formPessoa(box, p, feito) {
    box.innerHTML = `<div class="ged cform">
      <label>Relação com ${esc(p.n)}</label><select class="cr">${Object.entries(REL).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <label>Nome completo</label><input class="cnm" type="text">
      <label>Sexo</label><select class="csx"><option value="">—</option><option value="M">masculino</option><option value="F">feminino</option></select>
      <label>Nascimento</label><div class="cdl"><input class="cnd" type="text" placeholder="data"><input class="cnl" type="text" placeholder="local"></div>
      <label>Óbito</label><div class="cdl"><input class="cod" type="text" placeholder="data (vazio se vivo)"><input class="col" type="text" placeholder="local"></div>
      <label>Nota</label><input class="cn" type="text" placeholder="como sabe (opcional)">
      <div class="muted" style="grid-column:1/-1">Fica por decidir pelo Decidor, com a fonte «Testemunho de ${esc(ARV.nome(ME.pessoa_id) || ME.email)}».</div>
      <div class="caviso" style="grid-column:1/-1"></div>
      <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-env="1">Enviar</button><button class="linkbtn" data-cx="1">cancelar</button><span class="msg muted"></span></div></div>`;
    const $b = q => box.querySelector(q);
    const ler = () => { const o = { relacao: $b('.cr').value, nome: $b('.cnm').value.trim(), sexo: $b('.csx').value || null,
      nascimento: { data: $b('.cnd').value.trim() || null, local: $b('.cnl').value.trim() || null }, obito: { data: $b('.cod').value.trim() || null, local: $b('.col').value.trim() || null } };
      if ($b('.cr').value === 'pai') o.sexo = 'M'; if ($b('.cr').value === 'mae') o.sexo = 'F'; return o; };
    const verAviso = () => { const a = avisoNovaPessoa(p, ler()); $b('.caviso').innerHTML = a ? `<div class="kv aviso">${esc(a)}</div>` : ''; return a; };
    box.querySelectorAll('input,select').forEach(i => i.addEventListener('change', verAviso));
    $b('[data-cx]').onclick = () => { box.hidden = true; box.innerHTML = ''; };
    $b('[data-env]').onclick = async () => {
      const np = ler(); if (!np.nome) { $b('.msg').textContent = 'Falta o nome.'; return; }
      const aviso = verAviso();
      if (aviso && !confirm(aviso + '\n\nA contribuição fica «bloqueada — enviada para revisão». Enviar?')) return;
      $b('.msg').textContent = 'A enviar…';
      try { await rpc('contribuir', { p_op: 'nova_pessoa', p_pessoa: String(p.id), p_item: null, p_facto: null, p_antes: null, p_nova: np, p_nota: $b('.cn').value.trim() || null, p_aviso: aviso || null }); await minhas(true); feito(); }
      catch (e) { $b('.msg').textContent = 'Erro: ' + (e.message || e); }
    };
  }
  // na ficha: botões por facto, «Adicionar facto», «Acrescentar familiar» e as minhas contribuições sobre esta pessoa
  async function contribFicha(main, p) {
    const sec = main.querySelector('.contrib[data-pid]'); if (!sec || DEMO) return;
    const ego = ME.papel === 'gestor' || String(p.id) === String(ME.pessoa_id);
    const desenha = async () => {
      const L = (await minhas()).filter(c => String(c.pessoa_id) === String(p.id));
      sec.innerHTML = `<div class="gbtns"><button class="dbtn" data-add="1">+ Adicionar facto</button>${ego ? '<button class="dbtn" data-fam="1">+ Acrescentar familiar</button>' : ''}</div><div class="cbox" hidden></div>
        <div class="muted">Pode acrescentar e corrigir factos sobre si e os seus familiares diretos; a fonte é o seu testemunho. As contribuições passam pelo Decidor antes de entrarem na árvore.</div>
        ${L.length ? `<div class="kv"><b>As minhas contribuições sobre ${esc(p.n)}</b></div><div class="items">${L.map(c => `<div class="item"><div>${esc(OPS[c.op] || c.op)}: ${esc(resumoC(c))} <span class="muted">(${quando(c.created_at)})</span> ${estadoC(c)}</div></div>`).join('')}</div>` : ''}`;
      const box = sec.querySelector('.cbox');
      sec.querySelector('[data-add]').onclick = () => { box.hidden = false; formFacto(box, p, null, 'novo', desenha); box.scrollIntoView({ block: 'nearest' }); };
      const fb = sec.querySelector('[data-fam]'); if (fb) fb.onclick = () => { box.hidden = false; formPessoa(box, p, desenha); box.scrollIntoView({ block: 'nearest' }); };
      return box;
    };
    const box = await desenha();
    const fs = [...(p.f || []), ...(p.fm || []).flatMap(m => m.f || [])];
    main.querySelectorAll('.fact[data-iid]').forEach(el => {
      const f = fs.find(x => x.item_id === el.dataset.iid); if (!f || el.querySelector('.cbtns')) return;
      const d = document.createElement('div'); d.className = 'cbtns';
      d.innerHTML = '<button class="linkbtn" data-e="1">editar</button> · <button class="linkbtn" data-r="1">pedir remoção</button>';
      el.querySelector('.fd').appendChild(d);
      const abre = op => { const b = sec.querySelector('.cbox'); b.hidden = false; formFacto(b, p, f, op, desenha); b.scrollIntoView({ block: 'center' }); };
      d.querySelector('[data-e]').onclick = () => abre('editar');
      d.querySelector('[data-r]').onclick = () => abre('remover');
    });
  }

  // ---------- página «Gestão» (só gestor; o servidor confirma em cada RPC — Tiago 13/12, v2 às 23:15)
  // Famílias = uma ÂNCORA (o casal raiz é a âncora + o cônjuge); os utilizadores herdam tudo da família.
  // Utilizadores agrupados por família, ordenados pela distância de parentesco ao gestor; tocar num nome muda-o.
  const nome1 = id => String(ARV.nome(id) || '').replace(/^D\.\s+/, '').replace(/\(.*?\)/g, '').trim().split(/\s+/);
  const anoCas = m => { const f = (m.f || []).find(x => /casamento|marr/i.test(x.tipo || '') && x.data); const a = f && String(f.data).match(/\d{4}/); return a ? +a[0] : 0; };
  // «marido»/«mulher» conforme o sexo de quem está na lista; misto ou desconhecido fica «cônjuge» (Tiago 29/12)
  const conjug = L => { const x = [...new Set((L || []).map(c => (ARV.by(c) || {}).s || ''))]; return x.length === 1 && x[0] === 'M' ? 'marido' : x.length === 1 && x[0] === 'F' ? 'mulher' : 'cônjuge'; };
  const maiusc = t => t.charAt(0).toUpperCase() + t.slice(1);
  // cônjuges da pessoa, do casamento mais recente para o mais antigo
  const conjuges = id => { const p = ARV.by(id); if (!p) return []; const L = (p.fm || []).map((m, i) => ({ c: m.c && String(m.c), a: anoCas(m), i })).filter(x => x.c);
    return L.sort((x, y) => (y.a - x.a) || (y.i - x.i)).map(x => x.c); };
  // nome proposto: a mulher primeiro, apelido do marido — «Família de Catarina e Tiago Mota» (Tiago 13/12); casal do mesmo sexo: âncora primeiro
  const nomeFamilia = (a, b) => {
    let wa = nome1(a), wb = b ? nome1(b) : null;
    const sa = (ARV.by(a) || {}).s, sb = b ? (ARV.by(b) || {}).s : null;
    if (wb && sb === 'F' && sa !== 'F') [wa, wb] = [wb, wa];
    const ap = wb && sa !== sb ? (sa === 'M' ? nome1(a) : nome1(b)) : wa;
    return 'Família de ' + wa[0] + (wb ? ' e ' + wb[0] : '') + ' ' + ap[ap.length - 1]; };
  async function copiar(txt, que) {
    try { await navigator.clipboard.writeText(txt); alert((que || 'Texto') + ' copiado.'); } catch (e) { prompt('Copie:', txt); }
  }
  // parentesco com a pessoa associada do gestor: a linha de parentesco do build (p.ln, p.pr) parte da pessoa base da árvore
  const PESO = { pai: 1, 'mãe': 1, filho: 1, filha: 1, marido: 1, mulher: 1, 'irmão': 2, 'irmã': 2, tio: 3, tia: 3, sobrinho: 3, sobrinha: 3,
                 primo: 4, prima: 4, 'tio-avô': 4, 'tia-avó': 4, 'sobrinho-neto': 4, 'sobrinha-neta': 4 };
  function parentesco(id) {
    const p = id && ARV.by(id); const ego = ME && ME.pessoa_id && String(ME.pessoa_id);
    if (!p) return { d: 1e9, rel: '' };
    if (String(p.id) === ego) return { d: 0, rel: 'o próprio' };
    const ln = p.ln || [];
    if (!ln.length || String(ln[0][0]) !== ego) return { d: 1e8, rel: 'sem parentesco calculado' };
    return { d: ln.slice(1).reduce((s, x) => s + (PESO[x[1]] || 1), 0), rel: String(p.pr || '').replace(/\s*\(.*?\)\s*/g, ' ').trim() || 'parente' };
  }
  function ultimoTxt(d) {
    if (!d) return 'nunca entrou';
    const t = new Date(d), h = new Date(), hh = t.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), dd = (dia(h) - dia(t)) / 864e5;
    return dd === 0 ? 'hoje ' + hh : dd === 1 ? 'ontem ' + hh : t.toLocaleDateString('pt-PT');
  }
  // Gestão: famílias, grupos e utilizadores recolhíveis, fechados por omissão (Tiago 14/12); o que o gestor abre fica aberto ao redesenhar
  const G_ABERTAS = new Set();
  const aberta = k => G_ABERTAS.has(k) ? ' open' : '';
  const resumoFam = (L, np) => { const n = L.length, pc = L.filter(m => m.papel !== 'gestor' && (m.associacao === 'por_confirmar' || !m.pessoa_id)).length;
    return `· ${n} utilizador${n === 1 ? '' : 'es'} · ${pc} por confirmar${np.length ? ` · ${np.length} pedido${np.length === 1 ? '' : 's'}` : ''}`; };
  async function gestao(main) {
    main.innerHTML = '<div class="empty">A carregar…</div>';
    let G, C = [];
    try { G = await rpc('gestao_listar'); } catch (e) { main.innerHTML = `<div class="empty">Não foi possível ler a gestão (${esc(e.message || e)}).</div>`; return; }
    try { C = (await rpc('gestao_contribuicoes')) || []; } catch (e) {}
    const base = location.origin + location.pathname;
    const urlDe = f => urlFamilia(f.slug);
    const porConf = m => m.papel !== 'gestor' && (m.associacao === 'por_confirmar' || !m.pessoa_id);
    const por = G.membros.filter(porConf);
    const tap = (k, id, txt) => `<button type="button" class="tap" data-${k}="${esc(id || '')}">${txt}</button>`;
    const pnome = id => id ? esc(ARV.nome(id)) : '<span class="muted">escolher…</span>';
    for (const m of G.membros) { const r = m.pessoa_id ? parentesco(m.pessoa_id) : { d: 2e9, rel: '' }; m._d = r.d; m._rel = r.rel; }
    const ordena = L => L.slice().sort((x, y) => (x._d - y._d) || String(x.nome || x.email).localeCompare(String(y.nome || y.email), 'pt'));
    const grupos = G.familias.map(f => ({ f, L: ordena(G.membros.filter(m => m.familia_id === f.id)) }));
    const sem = ordena(G.membros.filter(m => !m.familia_id || !G.familias.some(f => f.id === m.familia_id)));
    if (sem.length) grupos.push({ f: null, L: sem });
    // contribuições do utilizador (Tiago 13/12): total e estados; tocar abre a lista filtrada
    const EST_PL = { aceite: ['aceite', 'aceites'], pendente: ['pendente', 'pendentes'], bloqueada_revisao: ['em revisão', 'em revisão'], rejeitada: ['rejeitada', 'rejeitadas'], revertida: ['revertida', 'revertidas'] };
    const contribTxt = email => {
      const L = C.filter(c => c.email === email); if (!L.length) return 'Contribuições: 0';
      const n = k => L.filter(c => c.estado === k).length;
      return `Contribuições: ${tap('cver', email, String(L.length))} — ${Object.keys(EST_PL).filter(k => n(k)).map(k => `${n(k)} ${EST_PL[k][n(k) === 1 ? 0 : 1]}`).join(' · ')}`;
    };
    const cartao = m => {
      const pc = porConf(m);
      const rel = m.pessoa_id ? `${esc(m._rel)}${pc ? ' (por confirmar)' : ''}` : 'sem pessoa';
      return `<div class="gi ucard${pc ? ' pc' : ''}" data-email="${esc(m.email)}">
        <div><b>${esc(m.nome || m.email)}</b> <span class="muted">${esc(m.email)}${m.papel === 'gestor' ? ' · gestor' : ''}</span>${pc ? ' <span class="tagpc">por confirmar</span>' : ''}</div>
        <div>Pessoa associada: ${tap('pes', m.pessoa_id, m.pessoa_id ? esc(ARV.nome(m.pessoa_id)) : '<span class="muted">sem pessoa — escolher…</span>')} · <span class="rel">${rel}</span></div>
        <div>Família: ${tap('mfam', m.familia_id, m.familia ? esc(m.familia) : '<span class="muted">sem família — escolher…</span>')}</div>
        <div class="muted">Último acesso: ${ultimoTxt(m.ultimo)} · Acessos: ${m.n_total || 0} no total, ${m.n_30 || 0} nos últimos 30 dias · ${contribTxt(m.email)}</div>
        <div class="gbtns">${pc ? `${m.pessoa_id ? '<button class="dbtn d-aprovado" data-ok="1">Confirmar</button>' : ''}<button class="linkbtn" data-tp="1">Trocar pessoa</button>${m.pessoa_id ? ' · <button class="linkbtn" data-rc="1">Recusar</button>' : ''} · ` : ''}${m.papel === 'gestor' ? '' : '<button class="linkbtn" data-rm="1">Retirar acesso</button>'}<span class="msg muted"></span></div>
        <div class="gpick" hidden></div></div>`;
    };
    // pedido de validação (a) na lista da família: Validar (com pessoa opcional; com pessoa fica confirmada) · Recusar
    const pedidoCartao = p => `<div class="gi ucard pc pedido" data-ped="${esc(p.id)}"><div><b>${esc(p.nome || p.email)}</b> <span class="muted">${esc(p.email)} · pediu ${quando(p.created_at)}</span> <span class="tagpc">pedido de acesso</span></div>
      <div>Pessoa (opcional): <span class="ppk"></span></div>
      <div class="gbtns"><button class="dbtn d-aprovado" data-pv="1">Validar</button><button class="linkbtn" data-pr="1">Recusar</button><span class="msg muted"></span></div></div>`;
    const cabecalho = f => {
      const cjs = conjuges(f.ancora);
      return `<div class="famh" data-fam="${esc(f.id)}">
        <h3>${tap('fnome', f.id, esc(f.nome))}</h3>
        <div>Âncora: ${tap('fanc', f.ancora, pnome(f.ancora))}${f.casal_b ? ` × ${tap('fcj', f.casal_b, pnome(f.casal_b))}` : cjs.length ? ` <span class="muted">× ${tap('fcj', '', `sem ${conjug(cjs)} no casal — escolher…`)}</span>` : ''}
          ${cjs.length > 1 ? `<span class="muted"> (vários casamentos: toque ${conjug(cjs) === 'mulher' ? 'na' : 'no'} ${conjug(cjs)} para trocar)</span>` : ''}</div>
        <div class="kv"><b>Endereço:</b> <div class="invout"><input readonly value="${esc(urlDe(f))}"> <button class="linkbtn" data-cpu="1">copiar</button> · ${tap('fslug', f.id, 'mudar')}</div>
          ${f.slug_sugerido && f.slug_sugerido !== f.slug ? `<div class="muted">O nome da família mudou: endereço proposto <b>${esc(f.slug_sugerido)}</b> · ${tap('fslugok', f.id, 'usar este')}</div>` : ''}
          ${(f.slugs_antigos || []).length ? `<div class="muted">Endereços antigos (continuam a levar aqui): ${f.slugs_antigos.map(esc).join(', ')}</div>` : ''}</div>
        <div class="kv"><b>Código:</b> ${f.codigo ? `<div class="invout codigo"><input readonly value="${esc(f.codigo)}"> <button class="linkbtn" data-cpc="1">copiar</button> · ${tap('fcod', f.id, 'mudar')}</div>` : `<span class="muted">a gerar…</span> ${tap('fcod', f.id, 'mudar')}`}
          ${f.codigo_em ? `<div class="muted">desde ${quando(f.codigo_em)}</div>` : ''}</div>
        <div class="msg muted"></div><div class="gpick" hidden></div></div>`;
    };
    main.innerHTML = `
      <div class="sec"><h2>Gestão</h2><div class="muted">Só o gestor vê e muda isto; o servidor confirma cada pedido. Cada família tem uma <b>âncora</b> (com o cônjuge, o casal raiz) e um nome (o título da árvore); os utilizadores herdam-nos. Toque num nome para o mudar. Cada família tem um endereço permanente; quem o abre entra com Google e pede validação, ou escreve o código da família (sempre à vista aqui, só para o gestor; 5 códigos errados bloqueiam a conta e o IP durante 1 hora). Ninguém entra na árvore sem escolher a sua pessoa.</div></div>
      ${por.length ? `<details class="sec" open><summary><h3>Associações por confirmar (${por.length})</h3></summary><div class="body gq">
        ${por.map(m => `<div class="gi"><b>${esc(m.nome || m.email)}</b> <span class="muted">${esc(m.familia || 'sem família')}</span> · escolheu ${m.pessoa_id ? esc(ARV.nome(m.pessoa_id)) + ' (' + esc(m._rel) + ')' : '<span class="muted">ainda ninguém</span>'} · <button class="linkbtn" data-ir="${esc(m.email)}">ver</button></div>`).join('')}
      </div></details>` : ''}
      <details class="sec gk" data-gk="familias"${aberta('familias')}><summary><h3>Famílias (${G.familias.length})</h3></summary><div class="body gq">
        ${G.familias.map(f => { const L = grupos.find(g => g.f === f).L, np = G.pedidos.filter(p => p.familia_id === f.id);
          return `<details class="sec gk fam" data-gk="f:${esc(f.id)}"${aberta('f:' + f.id)}><summary><h3>${esc(f.nome)}</h3> <span class="muted">${resumoFam(L, np)}</span></summary><div class="body">${cabecalho(f)}${np.length ? `<div class="ulist">${np.map(pedidoCartao).join('')}</div>` : ''}</div></details>`; }).join('')}
        <div class="gbtns"><button class="linkbtn" id="fam-nova">+ nova família</button></div><div id="fam-nova-ed" class="gi" hidden></div>
      </div></details>
      <details class="sec gk" data-gk="utilizadores"${aberta('utilizadores')}><summary><h3>Utilizadores (${G.membros.length})</h3></summary><div class="body gq">
        ${grupos.map(g => { const k = 'u:' + (g.f ? g.f.id : 'sem');
          return `<details class="sec gk fam" data-gk="${esc(k)}"${aberta(k)}><summary><h3>${g.f ? esc(g.f.nome) : 'Sem família'}</h3> <span class="muted">${resumoFam(g.L, [])}</span></summary><div class="body ulist">${g.L.map(m => `<details class="sec gk usr" data-gk="m:${esc(m.email)}"${aberta('m:' + m.email)}><summary><h3>${esc(m.nome || m.email)}</h3> <span class="muted">· ${m.pessoa_id ? esc(m._rel || 'sem relação') : 'sem pessoa'}${porConf(m) ? ' (por confirmar)' : ''} · ${ultimoTxt(m.ultimo)}</span></summary><div class="body">${cartao(m)}</div></details>`).join('') || '<div class="muted">Ainda sem utilizadores.</div>'}</div></details>`; }).join('')}
      </div></details>
      </div></details>
      <details class="sec" id="g-contrib"${C.some(c => c.estado === 'pendente' || c.estado === 'bloqueada_revisao') ? ' open' : ''}><summary><h3>Contribuições (${C.length})</h3></summary><div class="body gq">
        <div class="cfiltro muted" hidden></div>
        ${C.map(c => `<div class="gi" data-cid="${esc(c.id)}" data-cemail="${esc(c.email)}"><div>${esc(OPS[c.op] || c.op)} sobre ${pessoaLink(c.pessoa_id)}: ${esc(resumoC(c))}${c.nota ? ` <span class="muted">(«${esc(c.nota)}»)</span>` : ''}</div>
          <div class="muted">${esc(c.email)} · ${quando(c.created_at)}</div><div>${estadoC(c)}</div>
          ${c.estado !== 'revertida' ? '<div class="gbtns"><button class="linkbtn" data-rev="1">reverter</button><span class="msg muted"></span></div>' : ''}</div>`).join('') || '<div class="muted">Ainda não há contribuições.</div>'}
      </div></details>
      ${G.pedidos.some(p => !G.familias.some(f => f.id === p.familia_id)) ? `<details class="sec" open><summary><h3>Pedidos de acesso sem família (${G.pedidos.filter(p => !G.familias.some(f => f.id === p.familia_id)).length})</h3></summary><div class="body gq">
        ${G.pedidos.filter(p => !G.familias.some(f => f.id === p.familia_id)).map(p => `<div class="gi" data-id="${esc(p.id)}"><div><b>${esc(p.nome || '(sem nome)')}</b> <span class="muted">${esc(p.email)} · ${quando(p.created_at)}</span></div>
          <div class="gpick"></div><div class="gbtns"><select class="pfam">${G.familias.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('')}</select><button class="dbtn d-aprovado" data-a="ok" disabled>Aprovar</button><button class="dbtn d-rejeitado" data-a="no">Bloquear</button><span class="msg muted"></span></div></div>`).join('')}
      </div></details>` : ''}`;
    const msgDe = row => row.querySelector(':scope > .gbtns .msg') || row.querySelector(':scope > .msg') || row.querySelector('.msg');
    const busy = (row, t) => { const m = msgDe(row); if (m) m.textContent = t; };
    const again = () => gestao(main);
    const falha = (row, e) => busy(row, 'Erro: ' + (e.message || e));
    const abre = (row, html) => { const box = row.querySelector(':scope > .gpick'); box.hidden = false; box.innerHTML = html; return box; };
    const fecha = box => { box.hidden = true; box.innerHTML = ''; };
    // escolher uma pessoa (pesquisa em toda a árvore, com datas e pais)
    const escolhePessoa = (row, ph, onPick) => {
      const box = abre(row, `<div class="ged"><label>${esc(ph)}</label><div class="pk"></div><div class="gbtns" style="grid-column:1/-1"><button class="linkbtn" data-cx="1">cancelar</button></div></div>`);
      picker(box.querySelector('.pk'), null, id => { if (id) onPick(id, box); });
      box.querySelector('input').focus();
      box.querySelector('[data-cx]').onclick = () => fecha(box);
      return box;
    };
    const membro = (row, p, ok) => (async () => { busy(row, 'A guardar…'); try { await rpc('gestao_membro', { p_email: row.dataset.email, p }); again(); } catch (e) { falha(row, e); } })();
    // utilizadores
    main.querySelectorAll('.ucard').forEach(row => {
      const m = G.membros.find(x => x.email === row.dataset.email);
      const trocar = () => escolhePessoa(row, 'Pessoa associada', id => membro(row, { pessoa_id: id }));
      row.querySelector('[data-pes]').onclick = trocar;
      const tp = row.querySelector('[data-tp]'); if (tp) tp.onclick = trocar;
      const ok = row.querySelector('[data-ok]'); if (ok) ok.onclick = () => membro(row, { confirmar: true });
      const rc = row.querySelector('[data-rc]'); if (rc) rc.onclick = () => { if (confirm(`Recusar a associação de ${m.nome || m.email} a ${ARV.nome(m.pessoa_id)}? Fica sem pessoa e volta a escolher.`)) membro(row, { recusar: true }); };
      const rm = row.querySelector('[data-rm]'); if (rm) rm.onclick = async () => { if (!confirm(`Retirar o acesso a ${m.email}?`)) return; try { await rpc('remover_membro', { p_email: m.email }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-mfam]').onclick = () => {
        const box = abre(row, `<div class="ged"><label>Família</label><select class="efam">${G.familias.map(f => `<option value="${esc(f.id)}"${f.id === m.familia_id ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</select>
          <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">Mudar</button><button class="linkbtn" data-cx="1">cancelar</button></div></div>`);
        box.querySelector('[data-cx]').onclick = () => fecha(box);
        box.querySelector('[data-sv]').onclick = () => {
          const f = G.familias.find(x => x.id === box.querySelector('.efam').value); if (!f || f.id === m.familia_id) return fecha(box);
          if (confirm(`Passar ${m.nome || m.email} para «${f.nome}»? Muda o título e a âncora dele.`)) membro(row, { familia_id: f.id });
        };
      };
    });
    main.querySelectorAll('[data-cver]').forEach(b => b.onclick = () => {
      const sec = $('#g-contrib'), fl = sec.querySelector('.cfiltro'), email = b.dataset.cver, m = G.membros.find(x => x.email === email);
      sec.open = true;
      sec.querySelectorAll('.gi[data-cid]').forEach(r => { r.hidden = r.dataset.cemail !== email; });
      fl.hidden = false; fl.innerHTML = `Só as de ${esc(m ? m.nome || m.email : email)} · <button class="linkbtn">mostrar todas</button>`;
      fl.querySelector('button').onclick = () => { sec.querySelectorAll('.gi[data-cid]').forEach(r => { r.hidden = false; }); fl.hidden = true; };
      sec.scrollIntoView({ block: 'start' });
    });
    if (CONTRIB_FOCO) {
      const r = main.querySelector(`.gi[data-cid="${CSS.escape(CONTRIB_FOCO)}"]`); CONTRIB_FOCO = null;
      if (r) { $('#g-contrib').open = true; setTimeout(() => { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 2500); }, 50); }
    }
    main.querySelectorAll('details.gk').forEach(d => d.addEventListener('toggle', () => { if (d.open) G_ABERTAS.add(d.dataset.gk); else G_ABERTAS.delete(d.dataset.gk); }));
    main.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { const r = main.querySelector(`.ucard[data-email="${CSS.escape(b.dataset.ir)}"]`); for (let d = r && r.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1500); } });
    // famílias: tocar no nome, na âncora ou no cônjuge
    const familia = async (row, id, p) => { busy(row, 'A guardar…'); try { await rpc('gestao_familia', { p_id: id, p }); again(); } catch (e) { falha(row, e); } };
    // depois de escolher a âncora: casal (cônjuge mais recente, com troca) e nome proposto
    function casalENome(box, anc, f, row) {
      const cjs = conjuges(anc); let b = cjs[0] || null;
      box.innerHTML = `<div class="ged"><label>Âncora</label><div><b>${esc(ARV.nome(anc))}</b></div>
        <label>${cjs.length ? maiusc(conjug(cjs)) : 'Cônjuge'} (casal raiz)</label><div>${cjs.length ? `<select class="ecj">${cjs.map(c => `<option value="${esc(c)}">${esc(ARV.nome(c))}</option>`).join('')}<option value="">— só a âncora —</option></select>` : '<span class="muted">sem cônjuge na árvore</span>'}</div>
        <label>Nome da família</label><input class="enome" type="text" value="${esc(nomeFamilia(anc, b))}">
        <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">${f ? 'Guardar' : 'Criar a família'}</button><button class="linkbtn" data-cx="1">cancelar</button><span class="msg muted"></span></div></div>`;
      const sel = box.querySelector('.ecj'); if (sel) sel.onchange = () => { b = sel.value || null; box.querySelector('.enome').value = nomeFamilia(anc, b); };
      box.querySelector('[data-cx]').onclick = () => fecha(box);
      box.querySelector('[data-sv]').onclick = () => { const nome = box.querySelector('.enome').value.trim(); if (!nome) return; familia(f ? row : box, f ? f.id : null, { ancora: anc, casal_b: b || '', nome }); };
    }
    main.querySelectorAll('.famh[data-fam]').forEach(row => {
      const f = G.familias.find(x => x.id === row.dataset.fam);
      row.querySelector('[data-fnome]').onclick = () => {
        const box = abre(row, `<div class="ged"><label>Nome da família</label><input class="enome" type="text" value="${esc(f.nome)}"><div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">Guardar</button><button class="linkbtn" data-px="1">propor a partir do casal</button> · <button class="linkbtn" data-cx="1">cancelar</button></div></div>`);
        const i = box.querySelector('.enome'); i.focus(); i.select();
        box.querySelector('[data-px]').onclick = () => { i.value = nomeFamilia(f.ancora, f.casal_b); };
        box.querySelector('[data-cx]').onclick = () => fecha(box);
        box.querySelector('[data-sv]').onclick = () => { if (i.value.trim()) familia(row, f.id, { nome: i.value.trim() }); };
      };
      row.querySelector('[data-fanc]').onclick = () => escolhePessoa(row, 'Âncora (uma pessoa; o casal vem do cônjuge)', (id, box) => casalENome(box, id, f, row));
      const cj = row.querySelector('[data-fcj]');
      if (cj) cj.onclick = () => {
        const cjs = conjuges(f.ancora);
        const box = abre(row, `<div class="ged"><label>${cjs.length ? maiusc(conjug(cjs)) : 'Cônjuge'} no casal raiz</label><select class="ecj">${cjs.map(c => `<option value="${esc(c)}"${c === String(f.casal_b) ? ' selected' : ''}>${esc(ARV.nome(c))}</option>`).join('')}<option value=""${f.casal_b ? '' : ' selected'}>— só a âncora —</option></select>
          <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">Guardar</button><button class="linkbtn" data-cx="1">cancelar</button></div></div>`);
        box.querySelector('[data-cx]').onclick = () => fecha(box);
        box.querySelector('[data-sv]').onclick = () => familia(row, f.id, { casal_b: box.querySelector('.ecj').value });
      };
      const cpu = row.querySelector('[data-cpu]'); if (cpu) cpu.onclick = () => copiar(urlDe(f), 'Link');
      const cpc = row.querySelector('[data-cpc]'); if (cpc) cpc.onclick = () => copiar(f.codigo, 'Código');
      row.querySelector('[data-fslug]').onclick = () => {
        const box = abre(row, `<div class="ged"><label>Endereço da família</label><div class="invout"><span class="muted">${esc(URL_BASE)}</span><input class="eslug" type="text" value="${esc(f.slug)}"></div>
          <div class="muted" style="grid-column:1/-1">Só letras minúsculas, números e hífen. O endereço antigo continua a levar a esta família.</div>
          <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">Guardar</button><button class="linkbtn" data-cx="1">cancelar</button></div></div>`);
        const i = box.querySelector('.eslug'); i.focus(); i.select();
        box.querySelector('[data-cx]').onclick = () => fecha(box);
        box.querySelector('[data-sv]').onclick = () => { const v = i.value.trim().toLowerCase(); if (v && v !== f.slug) familia(row, f.id, { slug: v }); else fecha(box); };
      };
      row.querySelector('[data-fcod]').onclick = () => {
        const box = abre(row, `<div class="ged"><label>Código da família</label><input class="ecod" type="text" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="pelo menos 6 letras ou números">
          <div class="muted" style="grid-column:1/-1">Escreva um código novo ou gere outro. O código atual deixa logo de servir.</div>
          <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">Guardar</button><button class="linkbtn" data-gr="1">gerar outro</button><button class="linkbtn" data-cx="1">cancelar</button><span class="msg muted"></span></div></div>`);
        const i = box.querySelector('.ecod'); i.focus();
        const grava = async v => { try { await rpc('familia_codigo', { p_id: f.id, p_codigo: v }); again(); } catch (e) { falha(box, e); } };
        box.querySelector('[data-cx]').onclick = () => fecha(box);
        box.querySelector('[data-gr]').onclick = () => grava(null);
        box.querySelector('[data-sv]').onclick = () => { const v = i.value.trim(); if (v.replace(/[^A-Za-z0-9]/g, '').length < 6) { box.querySelector('.msg').textContent = 'O código tem de ter pelo menos 6 letras ou números.'; return; } grava(v); };
      };
      const sok = row.querySelector('[data-fslugok]'); if (sok) sok.onclick = () => familia(row, f.id, { slug: f.slug_sugerido });
    });
    $('#fam-nova').onclick = () => { const ed = $('#fam-nova-ed'); ed.hidden = false; ed.innerHTML = '<div class="gpick"></div>';
      escolhePessoa(ed, 'Âncora da nova família', (id, box) => casalENome(box, id, null, ed)); };
    main.querySelectorAll('.gi[data-cid]').forEach(row => {
      const b = row.querySelector('[data-rev]'); if (!b) return;
      b.onclick = async () => { const r = prompt('Reverter esta contribuição? Razão (opcional):', ''); if (r === null) return; try { await rpc('reverter_contribuicao', { p_id: row.dataset.cid, p_razao: r || null }); again(); } catch (e) { falha(row, e); } };
    });
    main.querySelectorAll('.gi[data-ped]').forEach(row => {
      const p = G.pedidos.find(x => String(x.id) === row.dataset.ped);
      const pk = picker(row.querySelector('.ppk'), null, () => {}, { ph: 'escolher já a pessoa (opcional)' });
      row.querySelector('[data-pv]').onclick = async () => { busy(row, 'A validar…'); try { await rpc('aprovar_pedido', { p_id: p.id, p_pessoa: pk.get() || null, p_familia: p.familia_id }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-pr]').onclick = async () => { if (!confirm(`Recusar o pedido de ${p.nome || p.email}?`)) return; try { await rpc('recusar_pedido', { p_id: p.id }); again(); } catch (e) { falha(row, e); } };
    });
    main.querySelectorAll('.gi[data-id]').forEach(row => {
      const p = G.pedidos.find(x => String(x.id) === row.dataset.id), ok = row.querySelector('[data-a="ok"]');
      const pk = picker(row.querySelector('.gpick'), p.pessoa_id, id => { ok.disabled = !id; });
      ok.onclick = async () => { busy(row, 'A aprovar…'); try { await rpc('aprovar_pedido', { p_id: p.id, p_pessoa: pk.get(), p_familia: row.querySelector('.pfam').value || null }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-a="no"]').onclick = async () => { if (!confirm(`Bloquear ${p.email}? Não volta a poder pedir acesso.`)) return; try { await rpc('bloquear_pedido', { p_id: p.id }); again(); } catch (e) { falha(row, e); } };
    });
    window.APP.media(main);
  }

  // fichas em blocos (partição dos dados 17/12): cópia local num só registo; só os blocos da versão atual ficam
  const cacheFichas = { get: () => cache.get('fichas'), set: v => cache.set('fichas', v) };
  window.APP = { media, url, gestao, podeContribuir, contribFicha, cacheFichas };

  // ===== SEPARADORES (Tiago 18/12): Pesquisa · Árvore · Pessoas · Gestão (só gestor), um de cada vez. Estado no URL: #pesquisa,
  // #arvore, #pessoas (= ficha da pessoa ativa; por omissão a âncora), #p<id> (ficha dessa pessoa, no separador Pessoas), #gestao.
  // Ecrã largo: Pesquisa = lista + ficha lado a lado (tocar numa pessoa fica na Pesquisa). Ecrã estreito: tocar numa pessoa
  // na Pesquisa abre o separador Pessoas, com «‹ Voltar» para a lista. Lembra o último separador (por omissão a Árvore).
  (() => {
    const KEY = 'arvore.aba';
    const HASH0 = location.hash;   // o endereço com que a app abriu (antes de a árvore pôr #arvore)
    const ICO = {
      arvore: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.5" r="2.3"/><circle cx="5" cy="19.5" r="2.3"/><circle cx="12" cy="19.5" r="2.3"/><circle cx="19" cy="19.5" r="2.3"/><path d="M12 7v6M5 17v-4h14v4M12 13v4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
      pesquisa: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="m15.2 15.2 5.3 5.3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
      pessoas: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.3"/><path d="M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6z"/><circle cx="17" cy="9" r="2.6" opacity=".6"/><path d="M15.8 14.6c2.9-.3 5.1 1.5 5.7 4.8h-4" opacity=".6"/></svg>',
      gestao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.4 5-1.9-.3a6.8 6.8 0 0 1-.6 1.5l1.1 1.6-1.9 1.9-1.6-1.1c-.5.3-1 .5-1.5.6l-.3 1.9h-2.8l-.3-1.9a6.8 6.8 0 0 1-1.5-.6l-1.6 1.1-1.9-1.9 1.1-1.6c-.3-.5-.5-1-.6-1.5L3.6 13.5v-2.8l1.9-.3c.1-.5.3-1 .6-1.5L5 7.3l1.9-1.9 1.6 1.1c.5-.3 1-.5 1.5-.6l.3-1.9h2.8l.3 1.9c.5.1 1 .3 1.5.6l1.6-1.1 1.9 1.9-1.1 1.6c.3.5.5 1 .6 1.5l1.9.3z" fill-rule="evenodd"/></svg>',
    };
    const NOMES = { pesquisa: 'Pesquisa', arvore: 'Árvore', pessoas: 'Pessoas', gestao: 'Gestão' };
    const largo = () => !matchMedia('(max-width:820px)').matches;
    const abaDe = h => { h = (h || '').replace(/^#/, ''); if (h === 'pesquisa') return 'pesquisa'; if (h === 'pessoas') return 'pessoas';
      if (/^p[\w-]+$/.test(h)) return largo() && ABA === 'pesquisa' ? 'pesquisa' : 'pessoas';   // ficha (#p<id>)
      if (h === 'gestao' || h.startsWith('gestao-')) return 'gestao'; return 'arvore'; };
    let ABA = 'arvore'; try { ABA = localStorage.getItem(KEY) || 'arvore'; } catch (e) {}
    let gestor = false, entrou = false;
    function desenhar() {
      const nav = $('#abas'); if (!nav) return;
      const L = ['pesquisa', 'arvore', 'pessoas'].concat(gestor ? ['gestao'] : []);
      nav.innerHTML = L.map(a => `<button type="button" class="aba" data-a="${a}" aria-label="${NOMES[a]}" aria-current="${a === ABA ? 'page' : 'false'}">${ICO[a]}<span>${NOMES[a]}</span></button>`).join('');
      nav.hidden = false;
      nav.querySelectorAll('.aba').forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === ABA && abaDe(location.hash) === a) { window.scrollTo({ top: 0, behavior: 'smooth' }); if (a === 'pesquisa') { const q = $('#q'); if (q) q.focus(); } return; }
        location.hash = a;
      });
    }
    function aplicar() {
      const a = abaDe(location.hash);
      if (a === 'gestao' && !gestor) return;
      ABA = a; try { localStorage.setItem(KEY, a); } catch (e) {}
      const B = document.body.classList;
      ['pesquisa', 'arvore', 'pessoas', 'gestao'].forEach(x => B.toggle('aba-' + x, x === ABA));
      const ficha = ABA === 'pessoas';
      document.querySelectorAll('#abas .aba').forEach(b => b.dataset.a === ABA ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
      if (ficha && matchMedia('(max-width:820px)').matches) { const m = $('#main'); if (m) m.scrollTop = 0; window.scrollTo(0, 0); }
    }
    // a ficha é o conteúdo do separador Pessoas (sem barra de voltar; Tiago 18/12): volta-se pela barra de baixo ou pelo voltar do sistema
    window.addEventListener('hashchange', aplicar);
    if (window.ARV && typeof ARV.start === 'function') {
      const start0 = ARV.start;
      ARV.start = function (d, ctx) {
        gestor = !!(window.ME_PAPEL_GESTOR || (ctx && ctx.gestor) || (typeof ME !== 'undefined' && ME && ME.papel === 'gestor'));
        // abertura sem destino → último separador; com destino (#p…, #gestao, aviso, atalho) → esse
        if (!entrou && (!HASH0 || HASH0 === '#' || HASH0 === '#arvore') && ABA !== 'arvore' && (ABA !== 'gestao' || gestor))
          history.replaceState(null, '', location.pathname + location.search + '#' + ABA);
        entrou = true;
        const r = start0.apply(this, arguments);
        desenhar(); aplicar();
        return r;
      };
    }
  })();

  // ---------- PWA, instalação (18/12): atalhos do manifest e aviso «Adicionar ao ecrã principal» no Safari do iPhone/iPad.
  // Bloco autónomo: não mexe no resto da app.
  (() => {
    // Atalhos (manifest.json «shortcuts»): #eu → ficha da Pessoa associada; #pesquisar → painel de pesquisa com o cursor na caixa.
    // #gestao já existe (a árvore manda quem não é gestor para #arvore). Sem pessoa associada, #eu abre a árvore.
    const hkey = id => String(id).replace(/[^A-Za-z0-9-]/g, '-');   // = hk() de arvore-render.js
    let CTX_ATALHO = null;
    const resolver = () => {
      const h = location.hash;
      if (h === '#eu') { history.replaceState(null, '', location.pathname + location.search + (CTX_ATALHO && CTX_ATALHO.pessoa ? '#p' + hkey(CTX_ATALHO.pessoa) : '#arvore')); return 'eu'; }
      if (h === '#pesquisar') { history.replaceState(null, '', location.pathname + location.search + '#pesquisa'); return 'pesquisar'; }
      return null;
    };
    const pesquisar = () => {
      const w = $('#wrap'), b = $('#sidetg'), q = $('#q');
      if (w && b && w.classList.contains('noside')) b.click();
      if (q) { q.scrollIntoView({ block: 'center' }); q.focus(); }
    };
    if (window.ARV && typeof ARV.start === 'function') {
      const start0 = ARV.start;
      ARV.start = function (d, ctx) { CTX_ATALHO = ctx || {}; const a = resolver(); const r = start0.apply(this, arguments); if (a === 'pesquisar') pesquisar(); return r; };
    }
    // com a app já aberta (o atalho só muda o #): este ouvinte corre antes do route() da árvore (registado depois), que já lê o destino
    window.addEventListener('hashchange', () => { if (CTX_ATALHO && resolver() === 'pesquisar') setTimeout(pesquisar, 0); });

    // ===== INSTALAR (Tiago 18/12: «o mais fácil possível»). O iOS não tem botão de instalar para sites: só Partilhar → «Adicionar ao
    // ecrã principal». Por isso: (1) Android/computador com beforeinstallprompt → um toque em «Instalar»; (2) iPhone/iPad no Safari ou
    // no Chrome/Edge/Firefox → passos com os ícones certos e seta para o sítio do botão; (3) dentro do Gmail, Facebook, Instagram… →
    // «Abrir no Safari» (x-safari-https, iOS 17+); (4) fechar (×) esconde o cartão 14 dias, mas fica sempre «Instalar app» na barra.
    // Em localhost, ?demo&a2hs força o modo iOS Safari; ?demo&a2hs=chrome / =inapp os outros.
    const KEY = 'arvore.a2hs.fechado';
    const ua = navigator.userAgent;
    const forcar = DEMO && Q.has('a2hs') ? (Q.get('a2hs') || 'safari') : '';
    const ios = !!forcar || /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);   // iPadOS pede o site de computador
    const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const inapp = forcar ? forcar === 'inapp' : /GSA\/|FBAN|FBAV|Instagram|Line\/|Snapchat|Twitter|LinkedInApp|MicroMessenger/.test(ua);
    const outro = forcar ? forcar === 'chrome' : /CriOS|FxiOS|EdgiOS/.test(ua);   // Chrome/Firefox/Edge no iOS: também instalam (iOS 16.4+), pelo seu Partilhar
    const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (standalone && !forcar) return;
    let pedidoAndroid = null;   // evento beforeinstallprompt (Chrome/Edge/Samsung no Android e no computador)
    const ICO_PART = `<svg class="ico" viewBox="0 0 24 24" aria-label="Partilhar" role="img"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M8 10H6v11h12V10h-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const ICO_MAIS = `<svg class="ico" viewBox="0 0 24 24" aria-label="Mais" role="img"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`;
    const ICO_PAG = `<svg class="ico pag" viewBox="0 0 24 24" aria-label="ícone da página" role="img"><path d="M4 7h6M4 12h16M4 17h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="13" y="4" width="7" height="5" rx="1.5" fill="currentColor" stroke="none"/></svg>`;
    const ICO_ADD = `<svg class="ico" viewBox="0 0 24 24" aria-label="Adicionar" role="img"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    function passos() {
      if (inapp) return `<ol class="a2p"><li>Esta página abriu dentro de outra aplicação, que não deixa instalar.</li>
        <li><button type="button" class="dbtn d-aprovado" id="a2safari">Abrir no Safari</button></li>
        <li>No Safari, volte a tocar em «Instalar app».</li></ol>`;
      if (outro) return `<ol class="a2p"><li>Toque em Partilhar ${ICO_PART} na barra do endereço (em cima, à direita).</li>
        <li>Escolha «Adicionar ao ecrã principal» ${ICO_ADD} (deslize a lista para baixo se não a vir).</li>
        <li>Toque em «Adicionar». A árvore fica com ícone próprio, como uma app.</li></ol>`;
      if (ipad) return `<ol class="a2p"><li>Toque em Partilhar ${ICO_PART}, em cima, ao lado do endereço (ou primeiro no ícone ${ICO_PAG} dentro do endereço).</li>
        <li>Escolha «Adicionar ao ecrã principal» ${ICO_ADD} (deslize a lista para baixo se não a vir).</li>
        <li>Toque em «Adicionar». A árvore fica com ícone próprio.</li></ol>`;
      // iOS 26, barra «Compacta» (a de origem): [‹] [ícone da página · endereço · ↻] [separadores] — o Partilhar está no menu do ícone
      // à esquerda do endereço (confirmado pelo Tiago no iPhone, 18/12). Barras «Em baixo»/«Em cima» e iOS antigo: Partilhar na barra de baixo.
      return `<ol class="a2p"><li>Na barra do Safari, em baixo, toque no ícone ${ICO_PAG} <b>à esquerda do endereço</b> (onde a seta aponta).</li>
        <li>No menu, toque em «Partilhar» ${ICO_PART}; depois deslize a lista para baixo e escolha «Adicionar ao ecrã principal» ${ICO_ADD}.</li>
        <li>Toque em «Adicionar». A árvore fica com ícone próprio e abre sem as barras do Safari.</li></ol>
        <p class="a2n">Se a sua barra mostrar o botão Partilhar ${ICO_PART} diretamente, toque nele e siga do segundo passo da lista. Não vê nada disto? Abra este endereço no Safari (não dentro do WhatsApp ou do Gmail).</p>`;
    }
    function abrirFolha() {
      if (pedidoAndroid) { const e = pedidoAndroid; e.prompt(); e.userChoice.then(r => { if (r.outcome === 'accepted') { pedidoAndroid = null; fecharTudo(); } }).catch(() => {}); return; }
      if (!ios) return;
      let f = $('#a2folha'); if (f) f.remove();
      f = document.createElement('div'); f.id = 'a2folha'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', 'Instalar a árvore no ecrã principal');
      f.innerHTML = `<div class="a2c"><div class="a2h"><img src="icons/icon-180.png?v=2" alt="" width="44" height="44"><div><b>Instalar a Árvore no ecrã principal</b><br><span class="muted">Três toques, uma vez só.</span></div>
        <button type="button" class="a2x" aria-label="Fechar" title="Fechar">×</button></div>${passos()}</div>
        ${!inapp && !outro && !ipad ? '<div class="a2seta" aria-hidden="true">↓</div>' : ''}`;
      document.body.appendChild(f);
      f.onclick = ev => { if (ev.target === f || ev.target.closest('.a2x')) f.remove(); };
      const s = $('#a2safari'); if (s) s.onclick = () => { location.href = 'x-safari-' + location.href; };
    }
    // INSTALAR ANTES DE ENTRAR (Tiago 18/12, padrão 6): no iOS a app instalada tem sessão própria; entrar primeiro no browser obriga a entrar outra vez.
    // No ecrã de entrada os passos aparecem ANTES do «Entrar com Google»: Android/computador → botão «Instalar»; iPhone/iPad → passos (Safari ou outro
    // browser); dentro de apps (Gmail, Instagram, WhatsApp…) → «Abrir no Safari». No iPhone há um link discreto «continuar no browser» para quem não quer instalar.
    // Na app instalada (standalone) esta IIFE nem chega aqui: só o login.
    const KEY_BR = 'arvore.a2hs.browser';
    function loginInstalar() {
      const el = $('#login-instalar'); if (!el) return;
      let br = false; try { br = sessionStorage.getItem(KEY_BR) === '1'; } catch (e) {}
      const p2 = $('#login-passo2');
      if (!ios && !pedidoAndroid) { el.hidden = true; el.innerHTML = ''; if (p2) p2.hidden = true; return; }
      if (ios && br && !inapp) { el.hidden = true; el.innerHTML = ''; if (p2) p2.hidden = true; return; }
      if (p2) p2.hidden = false;
      const chave = ios ? (inapp ? 'inapp' : outro ? 'outro' : ipad ? 'ipad' : 'iphone') : 'bip';
      if (el.dataset.k === chave && !el.hidden) return;
      el.dataset.k = chave; el.hidden = false;
      el.innerHTML = `<p class="a2t"><b>1. Primeiro, instalar a Árvore neste telemóvel</b></p><p class="muted a2e">A app instalada guarda a sua própria sessão: instale primeiro e entre a partir do ícone no ecrã principal.</p>`
        + (ios ? passos() : `<button type="button" class="dbtn d-aprovado a2ok2" id="a2ok-login">Instalar</button>`)
        + (ios && !inapp ? `<button type="button" class="linkbtn a2br" id="a2browser">continuar no browser</button>` : '');
      const s = $('#a2safari'); if (s) s.onclick = () => { location.href = 'x-safari-' + location.href; };
      const i = $('#a2ok-login'); if (i) i.onclick = abrirFolha;
      const b = $('#a2browser'); if (b) b.onclick = () => { try { sessionStorage.setItem(KEY_BR, '1'); } catch (e) {} loginInstalar(); };
    }
    function fecharTudo() { const l = $('#login-instalar'); if (l) { l.hidden = true; l.innerHTML = ''; } const p2 = $('#login-passo2'); if (p2) p2.hidden = true; const c = $('#a2hs'); if (c) c.remove(); document.body.classList.remove('com-a2hs'); document.querySelectorAll('.a2btn').forEach(b => b.remove()); }
    // cartão no fundo do ecrã (fechado há menos de 14 dias → não aparece; o botão na barra fica)
    function cartao() {
      if (!$('#view-login').hidden) return;   // no ecrã de entrada os passos já estão no próprio ecrã (login-instalar)
      let ate = 0; try { ate = +localStorage.getItem(KEY) || 0; } catch (e) {}
      if (ate === 1) ate = 0;   // valor antigo («fechado para sempre») → volta a mostrar
      if ($('#a2hs') || (Date.now() < ate && !forcar)) return;
      const el = document.createElement('div');
      el.id = 'a2hs'; el.setAttribute('role', 'note');
      el.innerHTML = `<img src="icons/icon-180.png?v=2" alt="" width="36" height="36">
        <p><b>Instale a árvore no telemóvel</b><br>Abre com um toque, como uma app, e funciona sem rede.</p>
        <button type="button" class="dbtn d-aprovado a2ok">Instalar</button>
        <button type="button" class="a2x" aria-label="Fechar o aviso" title="Fechar">×</button>`;
      el.querySelector('.a2ok').onclick = abrirFolha;
      el.querySelector('.a2x').onclick = () => { try { localStorage.setItem(KEY, String(Date.now() + 14 * 864e5)); } catch (e) {} el.remove(); document.body.classList.remove('com-a2hs'); };
      document.body.appendChild(el); document.body.classList.add('com-a2hs');
    }
    // botão permanente «Instalar app»: no ecrã de entrada e na barra da conta (reposto quando a barra é redesenhada)
    function botoes() {
      loginInstalar(); if ($('#view-login').hidden) cartao(); else { const c = $('#a2hs'); if (c) { c.remove(); document.body.classList.remove('com-a2hs'); } }
      const alvos = [$('#conta')].filter(Boolean);
      for (const a of alvos) if (!a.querySelector('.a2btn')) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'linkbtn a2btn'; b.textContent = '📲 Instalar app'; b.onclick = abrirFolha;
        a.id === 'conta' ? a.prepend(b) : a.appendChild(b);
      }
    }
    let obs = null;
    function mostrar() { cartao(); botoes(); if (!obs) { obs = new MutationObserver(botoes); obs.observe(document.body, { childList: true, subtree: true }); } }
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedidoAndroid = e; mostrar(); });
    window.addEventListener('appinstalled', () => { pedidoAndroid = null; fecharTudo(); });
    if (ios) mostrar();
  })();

  // ---------- avisar o gestor por email (função notify, pedido pendente)
  async function notificar() {
    if (DEMO || !sb) return;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session) await fetch(CFG.SUPABASE_URL + '/functions/v1/notify', { method: 'POST', headers: { apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'pedido' }) });
    } catch (e) {}
  }

  // ---------- utilizador novo, depois do login (Tiago 13/12 ~22:00): (a) aguardar validação · (b) tenho um código
  function escolherEntrada(email, msg) {
    gate(msg || 'Ainda não tem acesso a esta árvore. Pode pedir ao gestor que o valide, ou entrar já com o código da família.', false,
      `<div class="gbtns entr"><button class="dbtn d-aprovado" id="e-pedir">Aguardar validação</button><button class="dbtn" id="e-cod">Tenho um código</button></div>
       <p class="gate-note">Com a conta ${esc(email)} · <button type="button" class="linkbtn" id="outra">usar outra conta</button></p>`);
    $('#outra').onclick = () => sair();
    $('#e-cod').onclick = () => pedirCodigo(email);
    $('#e-pedir').onclick = async () => {
      let r; try { r = await rpc('pedir_validacao', { p_slug: linkFamilia() }); } catch (e) { return escolherEntrada(email, 'Erro: ' + esc(e.message || e)); }
      if (r.estado === 'membro') return entrar();
      if (r.estado === 'bloqueado') return gate(`A conta ${esc(email)} não tem acesso.`);
      if (r.notificar) await notificar();
      aEspera(email);
    };
  }
  function aEspera(email) {
    gate('O seu pedido está à espera de validação. O gestor foi avisado; quando o validar, volte a abrir este endereço.', false,
      `<div class="gbtns entr"><button class="dbtn" id="e-ver">Ver se já foi validado</button><button class="linkbtn" id="e-cod">Tenho um código</button></div>
       <p class="gate-note">Com a conta ${esc(email)} · <button type="button" class="linkbtn" id="outra">usar outra conta</button></p>`);
    $('#outra').onclick = () => sair();
    $('#e-ver').onclick = () => entrar();
    $('#e-cod').onclick = () => pedirCodigo(email);
  }
  function pedirCodigo(email, msg) {
    gate(msg || 'Escreva o código da família.', false,
      `<form id="fcod" class="fcod"><input id="cod" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX" maxlength="12" required aria-label="Código da família"> <button class="dbtn d-aprovado">Entrar</button></form>
       <p class="gate-note">Com a conta ${esc(email)} · <button type="button" class="linkbtn" id="voltar">voltar</button> · <button type="button" class="linkbtn" id="outra">usar outra conta</button></p>`);
    $('#outra').onclick = () => sair();
    $('#voltar').onclick = () => escolherEntrada(email);
    $('#fcod').onsubmit = async ev => {
      ev.preventDefault();
      const b = $('#fcod button'); b.disabled = true;
      let r;
      try { r = await rpc('entrar_codigo', { p_slug: linkFamilia(), p_codigo: $('#cod').value }); }
      catch (e) { return pedirCodigo(email, 'Erro: ' + esc(e.message || e)); }
      if (r.estado === 'membro') return entrar();
      if (r.estado === 'sem_acesso') return gate(`A conta ${esc(email)} não tem acesso.`);
      if (r.estado === 'familia_invalida') { esqueceLink(); return gate('Este endereço não corresponde a nenhuma família. Peça o endereço certo à família.'); }
      if (r.estado === 'bloqueado') return pedirCodigo(email, `Demasiadas tentativas erradas. Tente de novo depois das ${new Date(r.ate).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}.`);
      return pedirCodigo(email, `Código errado${r.restam ? ` (restam ${r.restam} tentativa${r.restam === 1 ? '' : 's'})` : ''}. Confirme o código que lhe mandaram.`);
    };
    $('#cod').focus();
  }

  // ---------- 1.º passo obrigatório: associar-se a uma pessoa da árvore (fica por confirmar pelo gestor)
  async function associar(d, msg) {
    gate(`<b>Quem é na árvore?</b> Antes de continuar, escolha a sua pessoa. Procure pelo nome; as datas e os pais ajudam a distinguir pessoas com o mesmo nome. O gestor confirma a escolha.${msg ? '<br>' + msg : ''}`, false,
      `<div class="assoc"><input type="search" id="aq" autocomplete="off" placeholder="O seu nome…" aria-label="Procurar a sua pessoa na árvore"><div id="al" class="alist"></div>
       <p class="gate-note">${esc(ME.email)} · <button type="button" class="linkbtn" id="asair">Sair</button></p></div>`);
    $('#asair').onclick = () => sair();
    const q = $('#aq'), L = $('#al'); let tm = null, seq = 0;
    // a lista vem do servidor: só pessoas vivas da árvore da família do link, sem as já associadas (Tiago 13/12)
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(procura, 250); };
    async function procura() {
      const t = nrmTxt(q.value.trim()); if (t.length < 2) { L.innerHTML = ''; return; }
      const n = ++seq; let R = [];
      try { R = (await rpc('pessoas_para_associar', { p_q: t })) || []; } catch (e) { L.innerHTML = `<div class="muted">Erro: ${esc(e.message || e)}</div>`; return; }
      if (n !== seq) return;
      L.innerHTML = R.map(p => `<button type="button" class="arow" data-id="${esc(p.id)}"><b>${esc(p.n)}</b><small>${esc(p.datas || 'sem datas')}${p.pais ? ' · pais: ' + esc(p.pais) : ''}</small></button>`).join('')
        || '<div class="muted">Ninguém com esse nome por escolher.</div>';
      L.querySelectorAll('.arow').forEach(b => b.onclick = async () => {
        const p = R.find(x => String(x.id) === b.dataset.id);
        if (!confirm(`Confirma que é ${p.n} (${p.datas || 'sem datas'})?`)) return;
        try { await rpc('associar_me', { p_pessoa: String(p.id), p_nome: p.n }); }
        catch (e) { return associar(d, 'Erro: ' + esc(e.message || e)); }
        await notificar();   // (b) entrada com código + pessoa escolhida → email ao gestor (um por pedido)
        ME = await rpc('meu_acesso');
        if (ME && ME.papel) await cache.set('me', ME);   // OFFLINE: acesso guardado para arrancar sem rede
        arrancar();
      });
    }
    q.focus();
  }

  // ===== INÍCIO: avisos Web Push (18/12) — bloco próprio (o resto da app não depende dele) =====
  // Botão «Ativar avisos» / «Desligar avisos» na barra da conta: só na app instalada (standalone), para todos os que leem a árvore (aniversários, 18/12; pedidos e contribuições só ao gestor),
  // e só onde há PushManager. Ativar: autorização → subscrição com a chave pública VAPID (config.js) → linha em push_subscricoes
  // (RLS: cada um só as suas). Desligar: cancela a subscrição e apaga a linha. Os avisos são enviados pela função push (via notify).
  const PUSH_PUB = CFG.VAPID_PUBLIC_KEY && !/COLOCAR/.test(CFG.VAPID_PUBLIC_KEY) ? String(CFG.VAPID_PUBLIC_KEY).replace(/=+$/, '') : '';
  const pushInstalada = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const pushB64u = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  const pushParaB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const pushPossivel = () => !DEMO && !!sb && !!ME && (ME.papel === 'gestor' || !!ME.pessoa_id) && !!PUSH_PUB && pushInstalada()
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let pushSincronizado = false;
  async function pushGuardar(sub) {
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscricoes').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 300) }, { onConflict: 'endpoint' });
    if (error) throw error;
  }
  async function pushBotao() {
    try {
      if (!pushPossivel()) return;
      const caixa = $('#conta'); if (!caixa) return;
      let b = $('#push-avisos');
      if (!b) { b = document.createElement('button'); b.id = 'push-avisos'; b.type = 'button'; b.className = 'linkbtn'; caixa.insertBefore(b, $('#sair')); }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const ligado = !!sub && Notification.permission === 'granted';
      b.textContent = ligado ? 'Desligar avisos' : 'Ativar avisos';
      b.title = ligado ? 'Deixar de receber avisos neste dispositivo' : 'Receber neste dispositivo um aviso por cada pedido de acesso e contribuição nova';
      b.disabled = false;
      b.onclick = () => (ligado ? pushDesligar(b) : pushAtivar(b));
      // já ligado: garante a linha no servidor (uma vez por arranque; ex.: depois de reinstalar a base)
      if (ligado && !pushSincronizado) { pushSincronizado = true; pushGuardar(sub).catch(e => console.warn('push', e)); }
    } catch (e) { console.warn('push', e); }
  }
  async function pushAtivar(b) {
    b.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { alert('Os avisos não foram autorizados. Pode autorizá-los nas definições do dispositivo, para esta app.'); return; }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      // subscrição antiga com outra chave VAPID (chaves renovadas): cancela e faz de novo
      if (sub && (!sub.options || !sub.options.applicationServerKey || pushParaB64u(sub.options.applicationServerKey) !== PUSH_PUB)) { await sub.unsubscribe().catch(() => {}); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushB64u(PUSH_PUB) });
      await pushGuardar(sub);
      pushSincronizado = true;
    } catch (e) { console.error(e); alert('Não foi possível ativar os avisos: ' + (e.message || e)); }
    finally { pushBotao(); }
  }
  async function pushDesligar(b) {
    b.disabled = true;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const ep = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        const { error } = await sb.from('push_subscricoes').delete().eq('endpoint', ep);
        if (error) throw error;
      }
    } catch (e) { console.error(e); alert('Não foi possível desligar os avisos: ' + (e.message || e)); }
    finally { pushBotao(); }
  }
  // toque num aviso com a app já aberta: o service worker manda o endereço; aqui só muda o # (#gestao-c-‹id› recarrega para destacar)
  if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.addEventListener('message', ev => {
    const d = ev.data || {};
    if (d.tipo !== 'push-abrir' || !d.url) return;
    let h = ''; try { h = new URL(d.url, location.href).hash; } catch (e) { return; }
    if (!h) return;
    if (/^#gestao-c-/.test(h)) { location.hash = h; location.reload(); } else location.hash = h;
  });
  // ===== FIM: avisos Web Push =====

  // ---------- arranque
  async function arrancar() {
    try {
      const camada = ME.papel === 'gestor' ? 'gestor' : 'familia';
      titulo(ME.familia_nome);
      if (!ME.pessoa_id && ME.papel !== 'gestor') return associar(null);   // ninguém entra na árvore sem pessoa escolhida
      gate('A carregar a árvore…', false);
      // ===== OFFLINE: sem rede (ou a descarga falhou por rede) → a camada guardada, com o aviso «sem rede · dados de <data>»
      let d, guardada = null;
      try { d = await carregarDados(camada); }
      catch (e) {
        if (!ehErroRede(e)) throw e;
        guardada = await camadaGuardada(camada);
        if (!guardada) { GATE_SEM_REDE = true; return gate(SEM_REDE_MSG, false); }
        d = guardada.dados; VER[camada] = guardada.versao;
      }
      // ===== fim OFFLINE
      $('#view-login').hidden = true; $('#view-app').hidden = false;
      conta();
      if (guardada) avisoRede(guardada.em); else avisoRedeFora();   // OFFLINE
      ARV.start(d, { gestor: ME.papel === 'gestor', pessoa: ME.pessoa_id, ancora: ME.ancora, titulo: ME.familia_nome, porConfirmar: ME.associacao === 'por_confirmar', email: ME.email });
      vigiarVersao(camada);
      persistir();   // OFFLINE: navigator.storage.persist(), uma vez
    } catch (e) { console.error(e); gate('Não foi possível carregar a árvore: ' + esc(e.message || e), false); }
  }
  async function entrar() {
    if (DEMO) {
      if (Q.has('semconta')) return gate();
      const m = Q.get('membro');
      ME = m ? { email: 'membro@demo', nome: 'Membro (demo)', papel: 'membro', pessoa_id: m === 'nenhum' ? null : m, associacao: 'por_confirmar', familia_nome: 'Família de Tiago e Catarina Mota', ancora: '1000003' }
             : { email: 'gestor@demo', nome: 'Tiago (demo)', papel: 'gestor', pessoa_id: '1000003', associacao: 'confirmada', familia_nome: 'Família de Tiago e Catarina Mota', ancora: '1000003' };
      await donoConfere(ME.email);   // OFFLINE: outra conta → apaga os dados guardados da anterior
      return arrancar();
    }
    if (!sb) return gate('A app ainda não está ligada ao Supabase (config.js).', false);
    // ===== OFFLINE: sessão lida localmente (getSession, não getUser); sem sessão, nada pessoal fica; outra conta → apaga a anterior;
    // sem servidor (rede) → arranca com o acesso e a camada guardados
    const session = await sessaoLocal();
    if (!session) { await limpaPessoal(); return gate(); }
    await donoConfere(session.user.email);
    if (semRede()) return arrancarSemRede(session.user.email);
    let acesso;
    try { acesso = await Promise.race([rpc('meu_acesso'), new Promise((_, ko) => setTimeout(() => ko(new Error('timeout')), 15000))]); }
    catch (e) { if (ehErroRede(e)) return arrancarSemRede(session.user.email); return gate('Sem ligação ao servidor. Tente de novo.'); }
    if (acesso && acesso.papel) { esqueceLink(); CONVITE_ANTIGO = false; ME = acesso; await cache.set('me', acesso); return arrancar(); }
    await limpaPessoal();   // sem acesso (retirado ou ainda por dar): os dados guardados deixam de lhe pertencer
    // ===== fim OFFLINE
    const email = esc(session.user.email);
    await FAMILIA_PRONTA;
    if (linkFamilia()) {
      let p = null; try { p = await rpc('meu_pedido'); } catch (e) {}
      if (p && p.estado === 'bloqueado') return gate(`A conta ${email} não tem acesso.`);
      if (p && p.estado === 'pendente') return aEspera(session.user.email);
      return escolherEntrada(session.user.email, p && p.estado === 'recusado' ? 'O seu pedido anterior foi recusado. Pode pedir de novo ou entrar com o código da família.' : '');
    }
    if (ENDERECO_INVALIDO) return gate(NAO_ENCONTRADO);
    if (CONVITE_ANTIGO) { try { await sb.auth.signOut(); } catch (e) {} return gate(EXPIRADO); }
    // sem acesso e sem link: fica registado o pedido e o gestor é avisado por email
    let r = null;
    try { r = await rpc('pedir_acesso'); } catch (e) {}
    if (r && r.notificar) await notificar();
    try { await sb.auth.signOut(); } catch (e) {}
    if (r && r.estado === 'bloqueado') return gate(`A conta ${email} não tem acesso.`);
    gate(`A conta ${email} ainda não tem acesso. Para entrar, abra o endereço da família que lhe mandaram. O gestor foi avisado deste pedido.`);
  }
  // acessos (Tiago 13/12): voltar à app depois de ≥ 30 min conta como novo acesso (o servidor não conta dois em 30 min)
  let escondidaEm = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { escondidaEm = Date.now(); return; }
    if (ME && !DEMO && escondidaEm && Date.now() - escondidaEm >= 30 * 60 * 1000) rpc('meu_acesso').catch(() => {});
    escondidaEm = 0;
  });
  // OFFLINE: SIGNED_OUT = sessão terminada ou dada por inválida pelo Supabase (não acontece só por falta de rede) → apaga os dados guardados
  if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { limpaPessoal(); if (ME) { ME = null; gate('Sessão terminada.'); } } });
  // atualização automática (30/11): procura versão nova ao voltar à app e de 30 em 30 min; quando o service worker novo assume, recarrega uma vez
  if ('serviceWorker' in navigator && !DEMO) {
    const tinha = !!navigator.serviceWorker.controller; let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha && !recarregou) { recarregou = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      const ver = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ver(); });
      setInterval(ver, 30 * 60 * 1000);
    }).catch(() => {});
  }
  entrar();
})();
