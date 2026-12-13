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

  // ---------- link da família (?familia=TOKEN): guarda-se até a pessoa entrar com Google e escrever o código (Tiago 13/12).
  // Os convites antigos de uso único (?convite=TOKEN) foram retirados: quem abrir um vê «Convite expirado».
  const FAM_KEY = 'arvore.familia';
  let CONVITE_ANTIGO = false;
  try {
    localStorage.removeItem('arvore.convite');
    const fm = Q.get('familia');
    if (Q.has('convite')) { CONVITE_ANTIGO = true; Q.delete('convite'); }
    if (fm !== null) { if (/^[A-Za-z0-9_-]{16,64}$/.test(fm)) localStorage.setItem(FAM_KEY, fm); Q.delete('familia'); }
    if (CONVITE_ANTIGO || fm !== null) history.replaceState(null, '', location.pathname + (Q.toString() ? '?' + Q : '') + location.hash);
  } catch (e) {}
  const linkFamilia = () => { try { return localStorage.getItem(FAM_KEY); } catch (e) { return null; } };
  const esqueceLink = () => { try { localStorage.removeItem(FAM_KEY); } catch (e) {} };
  const EXPIRADO = 'Convite expirado — pede um novo link à família.';

  // ---------- ecrãs
  function gate(msg, showButton = true, extra = '') {
    $('#view-app').hidden = true; $('#view-login').hidden = false;
    $('#btn-google').hidden = !showButton;
    $('#login-msg').innerHTML = msg || (CONVITE_ANTIGO ? EXPIRADO : linkFamilia() ? 'Recebeu o link da família para a Árvore. Entre com a sua conta Google; a seguir escreva o código que lhe mandaram noutra mensagem.' : '');
    $('#login-extra').innerHTML = extra;
  }
  // título da árvore = nome do casal raiz do utilizador (também nos ecrãs depois de entrar)
  function titulo(t) {
    if (!t) return;
    document.title = t;
    const h = $('#view-login h1'); if (h) h.textContent = t;
    const m = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (m) m.content = t;
  }
  $('#btn-google').onclick = async () => {
    if (!sb) { $('#login-msg').textContent = 'A app ainda não está ligada ao Supabase (config.js).'; return; }
    $('#login-msg').textContent = 'A abrir o Google…';
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) $('#login-msg').textContent = 'Erro: ' + error.message;
  };
  async function sair(msg) {
    try { if (sb) await sb.auth.signOut(); } catch (e) {}
    await cache.clear();
    ME = null; gate(msg);
  }
  function conta() {
    $('#conta').innerHTML = `<span class="muted">${esc(ME.email)}${ME.papel === 'gestor' ? ' · gestor' : ''}</span> <button class="linkbtn" id="sair" type="button">Sair</button>`;
    $('#sair').onclick = () => sair(DEMO ? 'Modo de demonstração: recarregue a página para voltar.' : 'Sessão terminada.');
  }

  // ---------- cópia local dos dados (IndexedDB; apagada ao sair)
  const cache = {
    db() { return new Promise((ok, ko) => { const r = indexedDB.open('arvore', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); },
    async get(k) { try { const db = await this.db(); return await new Promise(ok => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; } },
    async set(k, v) { try { const db = await this.db(); db.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) {} },
    async clear() { try { indexedDB.deleteDatabase('arvore'); } catch (e) {} },
  };

  // ---------- dados da árvore: camada «gestor» (completa) ou «familia» (sem o trabalho interno)
  const VER = {};   // versão das camadas já carregadas (arvore_export.versao; no demo, o Last-Modified do export)
  async function versaoServidor(camada) {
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
        if (v && VER[camada] && v !== VER[camada]) { const d = await carregarDados(camada); if (window.ARV && ARV.reload) ARV.reload(d); }
      } catch (e) { console.warn('versão da árvore:', e); } finally { AVER = false; }
    };
    if (VIGIA) return;
    VIGIA = setInterval(ver, 10000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ver(); });
  }
  async function carregarDados(camada) {
    if (DEMO) { const r = await fetch(`export/${camada}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error('Falta export/' + camada + '.json — corra tools/exportar.py'); VER[camada] = r.headers.get('last-modified') || r.headers.get('etag'); return r.json(); }
    const { data: v, error: e1 } = await sb.from('arvore_export').select('versao').eq('camada', camada).maybeSingle();
    if (e1) throw e1;
    if (!v) throw new Error('A árvore ainda não foi exportada para o Supabase.');
    VER[camada] = v.versao;
    const key = `${ME.email}:${camada}`, c = await cache.get(key);
    if (c && c.versao === v.versao) return c.dados;
    const { data, error } = await sb.from('arvore_export').select('versao,dados').eq('camada', camada).single();
    if (error) throw error;
    const dados = await desembrulhar(data.dados);
    await cache.set(key, { versao: data.versao, dados });
    return dados;
  }
  // o exportar.py envia «dados» como string "gz:" + base64(gzip(JSON)) — o upsert de 8 MB em jsonb dava statement timeout (57014)
  async function desembrulhar(d) {
    if (typeof d !== 'string' || !d.startsWith('gz:')) return d;
    const bin = Uint8Array.from(atob(d.slice(3)), c => c.charCodeAt(0));
    return JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }

  // ---------- imagens (bucket privado «arvore», URLs assinados de 1 hora)
  const signed = new Map();
  async function media(root) {
    const els = [...root.querySelectorAll('[data-m],[data-mh]')];
    if (!els.length) return;
    const paths = [...new Set(els.map(e => e.dataset.m || e.dataset.mh))];
    if (DEMO) { for (const p of paths) signed.set(p, 'export/' + p); }
    else {
      const falta = paths.filter(p => !signed.has(p));
      if (falta.length) {
        const { data } = await sb.storage.from('arvore').createSignedUrls(falta, 3600);
        for (const x of data || []) if (x.signedUrl) signed.set(x.path, x.signedUrl);
        setTimeout(() => falta.forEach(p => signed.delete(p)), 50 * 60e3);
      }
    }
    for (const e of els) {
      const u = signed.get(e.dataset.m || e.dataset.mh); if (!u) continue;
      if (e.dataset.m) e.src = u; else e.href = u;
    }
  }

  async function url(p) {   // URL assinado de uma imagem (visor dos assentos)
    if (DEMO) return 'export/' + p;
    if (!signed.has(p)) {
      const { data } = await sb.storage.from('arvore').createSignedUrl(p, 3600);
      if (data && data.signedUrl) { signed.set(p, data.signedUrl); setTimeout(() => signed.delete(p), 50 * 60e3); }
    }
    return signed.get(p);
  }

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
      for (const k of ['casal_a', 'casal_b', 'familia_nome', 'ancora']) if (k in p) m.subst[k] = p[k] || null;
      if (p.confirmar) m.associacao = 'confirmada'; demoStore.set('membros', M); return demoEfetivo(m, F); }
    if (fn === 'gestao_familia') { if (!args.p_id) { const f = { id: 'f' + Date.now(), ...args.p, url_ativo: false }; F.push(f); demoStore.set('familias', F); return f.id; }
      Object.assign(F.find(f => f.id === args.p_id), args.p); demoStore.set('familias', F); return args.p_id; }
    if (fn === 'familia_url') { const f = F.find(x => x.id === args.p_id); f.url_token = 'demo' + Math.random().toString(36).slice(2).padEnd(18, 'x'); f.url_ativo = true; demoStore.set('familias', F); return f.url_token; }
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
    m = s.match(/\b(\d{4})\b/); return m ? { y: +m[1], q } : null;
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
    if (c.op === 'nova_pessoa') { const n = c.nova_pessoa || {}; return `${REL[n.relacao] || n.relacao}: ${n.nome || ''}`; }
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

  // ---------- página «Gestão» (só gestor; o servidor confirma em cada RPC — Tiago 13/12)
  const nome1 = id => String(ARV.nome(id) || '').replace(/^D\.\s+/, '').replace(/\(.*?\)/g, '').trim().split(/\s+/);
  const conjuge = id => { const p = ARV.by(id); return p && p.fm && p.fm[0] && p.fm[0].c ? String(p.fm[0].c) : null; };
  // casal proposto a partir de uma pessoa: ela e o (1.º) cônjuge, com o marido como pessoa A; nome «Família de ‹1.º nome› e ‹1.º nome do cônjuge› ‹apelido›»
  function propostaCasal(id) {
    if (!id) return null;
    let a = String(id), b = conjuge(id);
    if (b && (ARV.by(a) || {}).s === 'F' && (ARV.by(b) || {}).s !== 'F') [a, b] = [b, a];
    const wa = nome1(a), wb = b ? nome1(b) : null;
    return { casal_a: a, casal_b: b, nome: 'Família de ' + wa[0] + (wb ? ' e ' + wb[0] : '') + ' ' + wa[wa.length - 1] };
  }
  async function copiar(txt, que) {
    try { await navigator.clipboard.writeText(txt); alert((que || 'Texto') + ' copiado.'); } catch (e) { prompt('Copie:', txt); }
  }
  async function gestao(main) {
    main.innerHTML = '<div class="empty">A carregar…</div>';
    let G, C = [];
    try { G = await rpc('gestao_listar'); } catch (e) { main.innerHTML = `<div class="empty">Não foi possível ler a gestão (${esc(e.message || e)}).</div>`; return; }
    try { C = (await rpc('gestao_contribuicoes')) || []; } catch (e) {}
    const base = location.origin + location.pathname;
    const urlDe = f => base + '?familia=' + f.url_token;
    const por = G.membros.filter(m => m.associacao === 'por_confirmar' || !m.pessoa_id);
    const famOpts = sel => G.familias.map(f => `<option value="${esc(f.id)}"${f.id === sel ? ' selected' : ''}>${esc(f.nome)}</option>`).join('');
    const ancTxt = (anc, omissao) => `${pessoaLink(anc)}${omissao ? ' <span class="muted">(por omissão: marido do casal)</span>' : ''}`;
    main.innerHTML = `
      <div class="sec"><h2>Gestão</h2><div class="muted">Só o gestor vê e muda isto; o servidor confirma cada pedido. Cada utilizador tem uma <b>Pessoa associada</b> (parentescos, geração, ramo, linha de parentesco e «O meu perfil»), um <b>casal raiz</b> com o nome da família (o título da árvore) e uma <b>âncora</b> (onde a árvore abre; por omissão, o marido do casal). Quem entra pelo link da família herda o casal, o título e a âncora da família.</div></div>
      <details class="sec" open><summary><h3>Associações por confirmar (${por.length})</h3></summary><div class="body gq">
        ${por.map(m => `<div class="gi" data-pc="${esc(m.email)}"><div><b>${esc(m.nome || m.email)}</b> <span class="muted">${esc(m.email)} · ${esc(m.familia || 'sem família')} · ${quando(m.added_at)}</span>
          <div>Escolheu: ${m.pessoa_id ? pessoaLink(m.pessoa_id) : '<span class="muted">ainda não escolheu a pessoa</span>'}</div></div>
          <div class="gbtns">${m.pessoa_id ? '<button class="dbtn d-aprovado" data-ok="1">Confirmar</button>' : ''}<button class="linkbtn" data-ed="1">Trocar a pessoa / editar</button> · <button class="linkbtn" data-rm="1">Retirar acesso</button><span class="msg muted"></span></div></div>`).join('') || '<div class="muted">Nenhuma associação por confirmar.</div>'}
      </div></details>
      <details class="sec" open><summary><h3>Famílias (${G.familias.length})</h3></summary><div class="body gq">
        ${G.familias.map(f => `<div class="gi" data-fam="${esc(f.id)}"><div><b>${esc(f.nome)}</b> <span class="muted">· ${f.n_membros} utilizador${f.n_membros === 1 ? '' : 'es'}</span>
            <div>Casal raiz: ${pessoaLink(f.casal_a)} × ${f.casal_b ? pessoaLink(f.casal_b) : '<span class="muted">—</span>'} · Âncora: ${ancTxt(f.ancora || f.casal_a, !f.ancora)}</div></div>
          <div class="kv"><b>Link da família:</b> ${f.url_token ? `<span class="${f.url_ativo ? '' : 'muted'}">${f.url_ativo ? 'ativo' : 'desativado'}</span>` : '<span class="muted">ainda não gerado</span>'}
            ${f.url_token && f.url_ativo ? `<div class="invout"><input readonly value="${esc(urlDe(f))}"> <button class="linkbtn" data-cpu="1">copiar o link</button></div>` : ''}
            <div class="gbtns"><button class="linkbtn" data-url="1">${f.url_token ? 'gerar link novo (o atual deixa de servir)' : 'gerar link'}</button>${f.url_ativo ? ' · <button class="linkbtn" data-off="1">desativar o link</button>' : ''}</div></div>
          <div class="kv"><b>Código:</b> ${f.tem_codigo ? `definido${f.codigo_em ? ' a ' + quando(f.codigo_em) : ''} <span class="muted">(guardado só em hash; não se pode voltar a ver)</span>` : '<span class="muted">ainda não gerado</span>'}
            <div class="gbtns"><button class="linkbtn" data-cod="1">${f.tem_codigo ? 'trocar o código' : 'gerar código'}</button></div><div class="codout"></div></div>
          <div class="muted">Mande o link numa mensagem e o código noutra. 5 códigos errados bloqueiam a conta e o IP durante 1 hora.</div>
          ${f.pelo_url.length ? `<div class="kv"><b>Entraram pelo link atual:</b> ${f.pelo_url.map(x => `${esc(x.nome || x.email)} <span class="muted">(${esc(x.email)}, ${quando(x.em)})</span>`).join(' · ')}</div>` : ''}
          <div class="gbtns"><button class="linkbtn" data-fed="1">editar a família</button><span class="msg muted"></span></div><div class="gpick" hidden></div></div>`).join('')}
        <div class="gbtns"><button class="linkbtn" id="fam-nova">+ nova família</button></div><div id="fam-nova-ed" class="gi" hidden></div>
      </div></details>
      <details class="sec" open><summary><h3>Utilizadores (${G.membros.length})</h3></summary><div class="body gq">
        ${G.membros.map(m => `<div class="gi" data-email="${esc(m.email)}"><div><b>${esc(m.nome || m.email)}</b> <span class="muted">${esc(m.email)}${m.papel === 'gestor' ? ' · gestor' : ''}${m.associacao === 'por_confirmar' ? ' · <b>por confirmar</b>' : ''}</span>
            <div>Pessoa associada: ${pessoaLink(m.pessoa_id)}</div>
            <div>Família: ${esc(m.familia || '—')} · Casal raiz: ${pessoaLink(m.casal_a)} × ${m.casal_b ? pessoaLink(m.casal_b) : '<span class="muted">—</span>'}${m.subst && (m.subst.casal_a || m.subst.casal_b) ? ' <span class="muted">(próprio)</span>' : ''}</div>
            <div>Nome da família: <b>${esc(m.familia_nome || '—')}</b>${m.subst && m.subst.familia_nome ? ' <span class="muted">(próprio)</span>' : ''} · Âncora: ${ancTxt(m.ancora, m.ancora_omissao)}</div></div>
          <div class="gbtns"><button class="linkbtn" data-ed="1">Editar</button>${m.papel === 'gestor' ? '' : ' · <button class="linkbtn" data-rm="1">Retirar acesso</button>'}<span class="msg muted"></span></div><div class="gpick" hidden></div></div>`).join('')}
      </div></details>
      <details class="sec"${C.some(c => c.estado === 'pendente' || c.estado === 'bloqueada_revisao') ? ' open' : ''}><summary><h3>Contribuições (${C.length})</h3></summary><div class="body gq">
        ${C.map(c => `<div class="gi" data-cid="${esc(c.id)}"><div>${esc(OPS[c.op] || c.op)} sobre ${pessoaLink(c.pessoa_id)}: ${esc(resumoC(c))}${c.nota ? ` <span class="muted">(«${esc(c.nota)}»)</span>` : ''}</div>
          <div class="muted">${esc(c.email)} · ${quando(c.created_at)}</div><div>${estadoC(c)}</div>
          ${c.estado !== 'revertida' ? '<div class="gbtns"><button class="linkbtn" data-rev="1">reverter</button><span class="msg muted"></span></div>' : ''}</div>`).join('') || '<div class="muted">Ainda não há contribuições.</div>'}
      </div></details>
      ${G.pedidos.length ? `<details class="sec" open><summary><h3>Pedidos de acesso sem link (${G.pedidos.length})</h3></summary><div class="body gq">
        ${G.pedidos.map(p => `<div class="gi" data-id="${esc(p.id)}"><div><b>${esc(p.nome || '(sem nome)')}</b> <span class="muted">${esc(p.email)} · ${quando(p.created_at)}</span></div>
          <div class="gpick"></div><div class="gbtns"><select class="pfam">${famOpts(G.familias[0] && G.familias[0].id)}</select><button class="dbtn d-aprovado" data-a="ok" disabled>Aprovar</button><button class="dbtn d-rejeitado" data-a="no">Bloquear</button><span class="msg muted"></span></div></div>`).join('')}
      </div></details>` : ''}`;
    const busy = (row, t) => { const m = row.querySelector(':scope > .gbtns .msg') || row.querySelector('.msg'); if (m) m.textContent = t; };
    const again = () => gestao(main);
    const falha = (row, e) => busy(row, 'Erro: ' + (e.message || e));

    // editor de um utilizador: pessoa associada (propõe o casal e o nome), família, casal raiz, nome, âncora
    function editarMembro(row, m) {
      const box = row.querySelector('.gpick'); box.hidden = false;
      const s = m.subst || {};
      box.innerHTML = `<div class="ged">
        <label>Pessoa associada</label><div class="pk" data-k="pessoa"></div>
        <label>Família</label><select class="efam"><option value="">— sem família —</option>${famOpts(m.familia_id)}</select>
        <label>Casal raiz — marido (ou pessoa A)</label><div class="pk" data-k="a"></div>
        <label>Casal raiz — mulher (ou pessoa B)</label><div class="pk" data-k="b"></div>
        <label>Nome da família (título)</label><input class="enome" type="text" value="${esc(s.familia_nome || '')}" placeholder="${esc(m.familia_nome || '')}">
        <label>Âncora</label><div><div class="pk" data-k="anc"></div><div class="muted eanc"></div></div>
        <div class="gbtns" style="grid-column:1/-1"><button class="linkbtn" data-fam0="1">usar o casal e o nome da família</button>${m.associacao === 'por_confirmar' ? '<label class="muted"><input type="checkbox" class="econf" checked> confirmar a associação</label>' : ''}<button class="dbtn d-aprovado" data-sv="1">Guardar</button><button class="linkbtn" data-cx="1">cancelar</button></div></div>`;
      const st = { casal_a: s.casal_a, casal_b: s.casal_b, ancora: s.ancora, mexeuCasal: false, mexeuAnc: false };
      let pa, pb, pc;
      const eanc = () => { box.querySelector('.eanc').innerHTML = st.ancora ? '<button class="linkbtn" data-anc0="1">voltar ao valor por omissão (marido do casal)</button>' : 'por omissão: marido do casal'; const z = box.querySelector('[data-anc0]'); if (z) z.onclick = () => { st.ancora = null; st.mexeuAnc = true; pc.set(null, true); eanc(); }; };
      const pp = picker(box.querySelector('[data-k="pessoa"]'), m.pessoa_id, id => {
        if (!id || id === String(m.pessoa_id)) return;
        const c = propostaCasal(id); if (!c) return;   // propõe o casal e o nome; o gestor pode alterar antes de gravar
        st.casal_a = c.casal_a; st.casal_b = c.casal_b; st.mexeuCasal = true; pa.set(c.casal_a, true); pb.set(c.casal_b, true); box.querySelector('.enome').value = c.nome;
      });
      pa = picker(box.querySelector('[data-k="a"]'), m.casal_a, id => { st.casal_a = id; st.mexeuCasal = true; });
      pb = picker(box.querySelector('[data-k="b"]'), m.casal_b, id => { st.casal_b = id; st.mexeuCasal = true; });
      pc = picker(box.querySelector('[data-k="anc"]'), s.ancora || null, id => { st.ancora = id; st.mexeuAnc = true; eanc(); }, { ph: 'por omissão: marido do casal' });
      eanc();
      box.querySelector('[data-fam0]').onclick = () => { st.casal_a = st.casal_b = null; st.mexeuCasal = true; const f = G.familias.find(x => x.id === box.querySelector('.efam').value); pa.set(f ? f.casal_a : null, true); pb.set(f ? f.casal_b : null, true); box.querySelector('.enome').value = ''; };
      box.querySelector('[data-cx]').onclick = () => { box.hidden = true; box.innerHTML = ''; };
      box.querySelector('[data-sv]').onclick = async () => {
        const p = {};
        if (pp.get() && pp.get() !== String(m.pessoa_id)) p.pessoa_id = pp.get();
        const fam = box.querySelector('.efam').value; if (fam !== (m.familia_id || '')) p.familia_id = fam;
        if (st.mexeuCasal) { p.casal_a = st.casal_a || ''; p.casal_b = st.casal_b || ''; }
        const nm = box.querySelector('.enome').value.trim(); if (nm !== (s.familia_nome || '')) p.familia_nome = nm;
        if (st.mexeuAnc) p.ancora = st.ancora || '';
        const cf = box.querySelector('.econf'); if (cf && cf.checked) p.confirmar = true;
        if (!Object.keys(p).length) { box.hidden = true; return; }
        busy(row, 'A guardar…');
        try { await rpc('gestao_membro', { p_email: m.email, p }); again(); } catch (e) { falha(row, e); }
      };
    }
    // editor de uma família (ou de uma nova): nome, casal raiz, âncora
    function editarFamilia(box, f, row) {
      box.hidden = false;
      box.innerHTML = `<div class="ged">
        <label>Marido (ou pessoa A)</label><div class="pk" data-k="a"></div>
        <label>Mulher (ou pessoa B)</label><div class="pk" data-k="b"></div>
        <label>Nome da família (título)</label><input class="enome" type="text" value="${esc(f ? f.nome : '')}">
        <label>Âncora</label><div><div class="pk" data-k="anc"></div><div class="muted">vazio = por omissão: o marido do casal</div></div>
        <div class="gbtns" style="grid-column:1/-1"><button class="dbtn d-aprovado" data-sv="1">${f ? 'Guardar' : 'Criar a família'}</button><button class="linkbtn" data-cx="1">cancelar</button><span class="msg muted"></span></div></div>`;
      const pa = picker(box.querySelector('[data-k="a"]'), f ? f.casal_a : null, id => { if (!f && id) { const c = propostaCasal(id); pa.set(c.casal_a, true); pb.set(c.casal_b, true); box.querySelector('.enome').value = c.nome; } });
      const pb = picker(box.querySelector('[data-k="b"]'), f ? f.casal_b : null, () => {});
      const pc = picker(box.querySelector('[data-k="anc"]'), f ? f.ancora : null, () => {}, { ph: 'por omissão: o marido do casal' });
      box.querySelector('[data-cx]').onclick = () => { box.hidden = true; box.innerHTML = ''; };
      box.querySelector('[data-sv]').onclick = async () => {
        const p = { nome: box.querySelector('.enome').value.trim(), casal_a: pa.get() || '', casal_b: pb.get() || '', ancora: pc.get() || '' };
        if (!p.casal_a || !p.nome) { box.querySelector('.msg').textContent = 'Faltam o marido (pessoa A) ou o nome.'; return; }
        box.querySelector('.msg').textContent = 'A guardar…';
        try { await rpc('gestao_familia', { p_id: f ? f.id : null, p }); again(); } catch (e) { box.querySelector('.msg').textContent = 'Erro: ' + (e.message || e); }
      };
    }
    const remover = async (row, email) => { if (!confirm(`Retirar o acesso a ${email}?`)) return; try { await rpc('remover_membro', { p_email: email }); again(); } catch (e) { falha(row, e); } };
    main.querySelectorAll('.gi[data-pc]').forEach(row => {
      const m = G.membros.find(x => x.email === row.dataset.pc);
      const ok = row.querySelector('[data-ok]');
      if (ok) ok.onclick = async () => { busy(row, 'A confirmar…'); try { await rpc('gestao_membro', { p_email: m.email, p: { confirmar: true } }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-ed]').onclick = () => { const r2 = main.querySelector(`.gi[data-email="${CSS.escape(m.email)}"]`); r2.scrollIntoView({ block: 'center' }); editarMembro(r2, m); };
      row.querySelector('[data-rm]').onclick = () => remover(row, m.email);
    });
    main.querySelectorAll('.gi[data-email]').forEach(row => {
      const m = G.membros.find(x => x.email === row.dataset.email);
      row.querySelector('[data-ed]').onclick = () => editarMembro(row, m);
      const rm = row.querySelector('[data-rm]'); if (rm) rm.onclick = () => remover(row, m.email);
    });
    main.querySelectorAll('.gi[data-fam]').forEach(row => {
      const f = G.familias.find(x => x.id === row.dataset.fam);
      const cpu = row.querySelector('[data-cpu]'); if (cpu) cpu.onclick = () => copiar(urlDe(f), 'Link');
      row.querySelector('[data-url]').onclick = async () => { if (f.url_token && !confirm('Gerar um link novo? O link atual deixa de servir.')) return; try { await rpc('familia_url', { p_id: f.id }); again(); } catch (e) { falha(row, e); } };
      const off = row.querySelector('[data-off]'); if (off) off.onclick = async () => { if (!confirm('Desativar o link? Ninguém mais entra por ele (quem já entrou continua).')) return; try { await rpc('familia_desativar', { p_id: f.id }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-cod]').onclick = async () => {
        if (f.tem_codigo && !confirm('Trocar o código? O código atual deixa de servir.')) return;
        try {
          const c = await rpc('familia_codigo', { p_id: f.id });
          f.tem_codigo = true;
          row.querySelector('.codout').innerHTML = `<div class="invout codigo"><span>Código (mostrado só agora):</span> <input readonly value="${esc(c)}"> <button class="linkbtn">copiar o código</button></div>`;
          row.querySelector('.codout button').onclick = () => copiar(c, 'Código');
        } catch (e) { falha(row, e); }
      };
      row.querySelector('[data-fed]').onclick = () => editarFamilia(row.querySelector('.gpick'), f, row);
    });
    $('#fam-nova').onclick = () => editarFamilia($('#fam-nova-ed'), null);
    main.querySelectorAll('.gi[data-cid]').forEach(row => {
      const b = row.querySelector('[data-rev]'); if (!b) return;
      b.onclick = async () => { const r = prompt('Reverter esta contribuição? Razão (opcional):', ''); if (r === null) return; try { await rpc('reverter_contribuicao', { p_id: row.dataset.cid, p_razao: r || null }); again(); } catch (e) { falha(row, e); } };
    });
    main.querySelectorAll('.gi[data-id]').forEach(row => {
      const p = G.pedidos.find(x => String(x.id) === row.dataset.id), ok = row.querySelector('[data-a="ok"]');
      const pk = picker(row.querySelector('.gpick'), p.pessoa_id, id => { ok.disabled = !id; });
      ok.onclick = async () => { busy(row, 'A aprovar…'); try { await rpc('aprovar_pedido', { p_id: p.id, p_pessoa: pk.get(), p_familia: row.querySelector('.pfam').value || null }); again(); } catch (e) { falha(row, e); } };
      row.querySelector('[data-a="no"]').onclick = async () => { if (!confirm(`Bloquear ${p.email}? Não volta a poder pedir acesso.`)) return; try { await rpc('bloquear_pedido', { p_id: p.id }); again(); } catch (e) { falha(row, e); } };
    });
    window.APP.media(main);
  }

  window.APP = { media, url, gestao, podeContribuir, contribFicha };

  // ---------- avisar o gestor por email (função notify, pedido pendente)
  async function notificar() {
    if (DEMO || !sb) return;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session) await fetch(CFG.SUPABASE_URL + '/functions/v1/notify', { method: 'POST', headers: { apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'pedido' }) });
    } catch (e) {}
  }

  // ---------- código da família (depois de entrar com Google pelo link)
  function pedirCodigo(email, msg) {
    gate(msg || 'Escreva o código da família (recebeu-o numa mensagem à parte do link).', false,
      `<form id="fcod" class="fcod"><input id="cod" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX" maxlength="12" required aria-label="Código da família"> <button class="dbtn d-aprovado">Entrar</button></form>
       <p class="gate-note">Com a conta ${esc(email)} · <button type="button" class="linkbtn" id="outra">usar outra conta</button></p>`);
    $('#outra').onclick = () => sair();
    $('#fcod').onsubmit = async ev => {
      ev.preventDefault();
      const b = $('#fcod button'); b.disabled = true;
      let r;
      try { r = await rpc('entrar_familia', { p_token: linkFamilia(), p_codigo: $('#cod').value }); }
      catch (e) { return pedirCodigo(email, 'Erro: ' + esc(e.message || e)); }
      if (r.estado === 'membro') { esqueceLink(); return entrar(); }
      if (r.estado === 'link_invalido') { esqueceLink(); try { await sb.auth.signOut(); } catch (e) {} return gate('Este link da família já não serve — pede um novo link à família.'); }
      if (r.estado === 'bloqueado') return pedirCodigo(email, `Demasiadas tentativas erradas. Tente de novo depois das ${new Date(r.ate).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}.`);
      return pedirCodigo(email, `Código errado${r.restam ? ` (restam ${r.restam} tentativa${r.restam === 1 ? '' : 's'})` : ''}. Confirme o código que lhe mandaram.`);
    };
    $('#cod').focus();
  }

  // ---------- 1.º passo obrigatório: associar-se a uma pessoa da árvore (fica por confirmar pelo gestor)
  async function associar(d, msg) {
    let ocup = [];
    try { ocup = (await rpc('pessoas_ocupadas')) || []; } catch (e) {}
    const OC = new Set(ocup.map(String)), BYd = new Map(d.pessoas.map(p => [String(p.id), p])), by = i => BYd.get(String(i));
    const idx = d.pessoas.filter(p => !p.del && !OC.has(String(p.id))).map(p => [nrmTxt(p.n + ' ' + p.id), p]);
    gate(`<b>Quem é na árvore?</b> Antes de continuar, escolha a sua pessoa. Procure pelo nome; as datas e os pais ajudam a distinguir pessoas com o mesmo nome. O Tiago confirma a escolha.${msg ? '<br>' + msg : ''}`, false,
      `<div class="assoc"><input type="search" id="aq" autocomplete="off" placeholder="O seu nome…" aria-label="Procurar a sua pessoa na árvore"><div id="al" class="alist"></div>
       <p class="gate-note">${esc(ME.email)} · <button type="button" class="linkbtn" id="asair">Sair</button></p></div>`);
    $('#asair').onclick = () => sair();
    const q = $('#aq'), L = $('#al');
    q.oninput = () => {
      const t = nrmTxt(q.value.trim()).split(/\s+/).filter(Boolean);
      if (!t.length) { L.innerHTML = ''; return; }
      const R = idx.filter(([k]) => t.every(x => k.includes(x))).slice(0, 15).map(x => x[1]);
      L.innerHTML = R.map(p => `<button type="button" class="arow" data-id="${esc(p.id)}"><b>${esc(p.n)}</b><small>${esc(datasDe(p))}${paisDe(p, by) ? ' · pais: ' + esc(paisDe(p, by)) : ''}</small></button>`).join('')
        || '<div class="muted">Ninguém com esse nome por escolher.</div>';
      L.querySelectorAll('.arow').forEach(b => b.onclick = async () => {
        const p = by(b.dataset.id);
        if (!confirm(`Confirma que é ${p.n} (${datasDe(p)})?`)) return;
        try { await rpc('associar_me', { p_pessoa: String(p.id), p_nome: p.n }); }
        catch (e) { return associar(d, 'Erro: ' + esc(e.message || e)); }
        notificar();
        ME = await rpc('meu_acesso');
        arrancar();
      });
    };
    q.focus();
  }

  // ---------- arranque
  async function arrancar() {
    try {
      const camada = ME.papel === 'gestor' ? 'gestor' : 'familia';
      titulo(ME.familia_nome);
      gate('A carregar a árvore…', false);
      const d = await carregarDados(camada);
      if (!ME.pessoa_id) return associar(d);
      $('#view-login').hidden = true; $('#view-app').hidden = false;
      conta();
      ARV.start(d, { gestor: ME.papel === 'gestor', pessoa: ME.pessoa_id, ancora: ME.ancora, titulo: ME.familia_nome, porConfirmar: ME.associacao === 'por_confirmar', email: ME.email });
      vigiarVersao(camada);
    } catch (e) { console.error(e); gate('Não foi possível carregar a árvore: ' + esc(e.message || e), false); }
  }
  async function entrar() {
    if (DEMO) {
      if (Q.has('semconta')) return gate();
      const m = Q.get('membro');
      ME = m ? { email: 'membro@demo', nome: 'Membro (demo)', papel: 'membro', pessoa_id: m === 'nenhum' ? null : m, associacao: 'por_confirmar', familia_nome: 'Família de Tiago e Catarina Mota', ancora: '1000003' }
             : { email: 'gestor@demo', nome: 'Tiago (demo)', papel: 'gestor', pessoa_id: '1000003', associacao: 'confirmada', familia_nome: 'Família de Tiago e Catarina Mota', ancora: '1000003' };
      return arrancar();
    }
    if (!sb) return gate('A app ainda não está ligada ao Supabase (config.js).', false);
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return gate();
    let acesso;
    try { acesso = await rpc('meu_acesso'); } catch (e) { return gate('Sem ligação ao servidor. Tente de novo.'); }
    if (acesso && acesso.papel) { esqueceLink(); CONVITE_ANTIGO = false; ME = acesso; return arrancar(); }
    const email = esc(session.user.email);
    if (linkFamilia()) return pedirCodigo(session.user.email);
    if (CONVITE_ANTIGO) { try { await sb.auth.signOut(); } catch (e) {} return gate(EXPIRADO); }
    // sem acesso e sem link: fica registado o pedido e o gestor é avisado por email
    let r = null;
    try { r = await rpc('pedir_acesso'); } catch (e) {}
    if (r && r.notificar) await notificar();
    try { await sb.auth.signOut(); } catch (e) {}
    if (r && r.estado === 'bloqueado') return gate(`A conta ${email} não tem acesso.`);
    gate(`A conta ${email} ainda não tem acesso. Para entrar, abra o link da família que lhe mandaram (e tenha o código à mão). O Tiago foi avisado deste pedido.`);
  }
  if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && ME) { ME = null; gate('Sessão terminada.'); } });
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
