// Árvore da Família — aviso por email ao gestor quando alguém fica à espera de validação.
// Chamada pela app logo a seguir a pedir_validacao(), associar_me() ou pedir_acesso() (com a sessão Google da pessoa). Só envia se houver um pedido
// pendente ainda não notificado para esse email; marca notified_at (não há emails repetidos).
// Segredos do projeto (o Tiago define-os; nunca no código): RESEND_API_KEY, APP_URL. SUPABASE_URL e
// SUPABASE_SERVICE_ROLE_KEY já existem nas funções do Supabase.
const SB = Deno.env.get('SUPABASE_URL')!;
const SK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY');
const APP = Deno.env.get('APP_URL') || '';
const FROM = Deno.env.get('EMAIL_FROM') || 'Árvore da Família <onboarding@resend.dev>';
const HDR = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...HDR, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

// email «à espera de validação» (Tiago 14/12): (a) pedido «Aguardar validação», (b) entrada com código + pessoa escolhida
// (associação por confirmar), (c) recusado que volta a pedir. Um email por pedido: só pedidos pendentes com notified_at vazio.
type Ped = { id?: string; email: string; nome?: string; familia_id?: string | null; pessoa_id?: string | null; pessoa_nome?: string | null };
async function montar(p: Ped) {
  let fam: { nome?: string; slug?: string } = {};
  let fid = p.familia_id;
  if (!fid) { const [m] = await rest(`membros?email=eq.${encodeURIComponent(p.email)}&select=familia_id`); fid = m?.familia_id; }
  if (fid) [fam] = await rest(`familias?id=eq.${fid}&select=nome,slug`);
  fam = fam || {};
  let pessoa = p.pessoa_nome || '';
  if (p.pessoa_id && !pessoa) { const [r] = await rest(`arvore_rel?pessoa_id=eq.${encodeURIComponent(p.pessoa_id)}&select=nome`); pessoa = r?.nome || p.pessoa_id; }
  const base = APP ? APP.replace(/[?#].*$/, '').replace(/\/?$/, '/') : '';
  const link = base ? `${base}${fam.slug || ''}#gestao` : '';
  const famTxt = fam.nome || 'sem família';
  const subject = `Árvore: ${p.email} à espera de validação — ${famTxt}`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #d8dfdb;border-radius:12px;overflow:hidden">
    <div style="background:#23614a;color:#fff;padding:16px 22px;font-size:20px">Árvore da Família</div>
    <div style="padding:22px;color:#1d2622;font-size:15px;line-height:1.5"><h2 style="margin:0 0 12px;font-size:18px;color:#23614a">À espera de validação</h2>
    <p><b>${esc(p.nome || p.email)}</b><br>Conta Google: ${esc(p.email)}</p>
    <p>Família: <b>${esc(famTxt)}</b><br>Pessoa escolhida: ${pessoa ? `<b>${esc(pessoa)}</b>` : '<i>ainda nenhuma</i>'}</p>
    ${link ? `<p><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:22px;background:#23614a;color:#fff;text-decoration:none;font-weight:bold">Abrir a Gestão</a></p><p style="color:#5d6b65;font-size:13px">${esc(link)}</p>` : ''}
    <p style="color:#5d6b65;font-size:13px">A validação faz-se na Gestão, com a sua sessão de gestor.</p></div></div>`;
  return { subject, html };
}
async function enviar(subject: string, html: string) {
  const gestores = (await rest('membros?papel=eq.gestor&select=email')).map((x: { email: string }) => x.email);
  if (!gestores.length) throw new Error('sem gestor');
  if (!RESEND) throw new Error('RESEND_API_KEY em falta');
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: gestores, subject, html }) });
  const t = await r.text();
  if (!r.ok) console.error('Resend', r.status, t.slice(0, 300));
  return { ok: r.ok, status: r.status, resposta: t.slice(0, 300), para: gestores };
}

// ---------- Web Push (18/12): depois de cada email que saiu, o mesmo aviso no telemóvel do gestor (função push).
// Sem esperar pela resposta para decidir nada: erros só no registo; o email nunca depende disto. Só quando o email saiu
// (um email repetido por nova tentativa daria também avisos repetidos).
declare const EdgeRuntime: { waitUntil?: (p: Promise<unknown>) => void } | undefined;
function avisarPush(type: 'pedido' | 'contribuicao', subject: string, url = '#gestao') {
  const p = fetch(`${SB}/functions/v1/push`, { method: 'POST', headers: HDR, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ type, body: subject.replace(/^Árvore:\s*/, ''), url }) })
    .then(async r => { if (!r.ok) console.error('push', r.status, (await r.text()).slice(0, 300)); })
    .catch(e => console.error('push', String(e)));
  try { if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) { EdgeRuntime.waitUntil(p); return Promise.resolve(); } } catch (_) { /* fora do Edge Runtime */ }
  return p;   // sem waitUntil: quem chama espera (p nunca rejeita)
}

async function onPedido(req: Request) {
  const u = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SK, Authorization: req.headers.get('authorization') || '' } });
  if (!u.ok) return json({ error: 'sem sessão' }, 401);
  const email = String((await u.json()).email || '').toLowerCase();
  if (!email) return json({ error: 'sem sessão' }, 401);
  const [p] = await rest(`pedidos?email=eq.${encodeURIComponent(email)}&estado=eq.pendente&notified_at=is.null&select=*`);
  if (!p) return json({ skipped: true });
  // marca antes de enviar: dois pedidos seguidos da app não dão dois emails
  const marcados = await rest(`pedidos?id=eq.${p.id}&notified_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  if (!marcados?.length) return json({ skipped: true });
  const { subject, html } = await montar(p);
  const r = await enviar(subject, html);
  if (!r.ok) {
    await rest(`pedidos?id=eq.${p.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ notified_at: null }) });
    return json({ error: 'Resend ' + r.status }, 502);
  }
  await avisarPush('pedido', subject);
  return json({ sent: true });
}

// email por contribuição (Tiago 14/12): acrescentar/corrigir facto, pedir remoção, acrescentar familiar. Agrupa as de uma
// pessoa até ficar 10 min sem contribuir (no máximo 30 min); nunca as do gestor. Chamado pelo pg_cron (tipo contrib_lote).
const OPS: Record<string, string> = { novo: 'acrescentar facto', editar: 'corrigir facto', remover: 'pedir a remoção', nova_pessoa: 'acrescentar familiar' };
type Contrib = { id: string; email: string; autor_pessoa?: string; pessoa_id?: string; op: string; facto?: Record<string, unknown> | null;
  antes?: Record<string, unknown> | null; nova_pessoa?: Record<string, any> | null; nota?: string | null; aviso?: string | null; estado: string; created_at: string };
const fFacto = (f?: Record<string, unknown> | null) => f ? ['tipo', 'data', 'local', 'valor', 'desc'].map(k => f[k]).filter(Boolean).join(' · ') : '';
const fNova = (n?: Record<string, any> | null) => n ? `${n.relacao || 'familiar'}: ${n.nome || '?'}${n.nascimento?.data || n.nascimento?.local ? `, n. ${[n.nascimento.data, n.nascimento.local].filter(Boolean).join(', ')}` : ''}${n.obito?.data || n.obito?.local ? `, † ${[n.obito.data, n.obito.local].filter(Boolean).join(', ')}` : ''}` : '';
async function nomes(ids: string[]) {
  const L = [...new Set(ids.filter(Boolean))]; if (!L.length) return {} as Record<string, string>;
  const R = await rest(`arvore_rel?pessoa_id=in.(${L.map(encodeURIComponent).join(',')})&select=pessoa_id,nome`);
  return Object.fromEntries(R.map((r: { pessoa_id: string; nome: string }) => [r.pessoa_id, r.nome])) as Record<string, string>;
}
async function montarContrib(L: Contrib[], autor: { nome?: string; familia_id?: string } = {}) {
  const N = await nomes(L.flatMap(c => [c.pessoa_id || '', c.autor_pessoa || '']));
  let slug = '';
  if (autor.familia_id) { const [f] = await rest(`familias?id=eq.${autor.familia_id}&select=slug`); slug = f?.slug || ''; }
  const base = APP ? APP.replace(/[?#].*$/, '').replace(/\/?$/, '/') + slug : '';
  const quem = autor.nome || L[0].email;
  const pes = [...new Set(L.map(c => N[c.pessoa_id || ''] || c.pessoa_id || '?'))];
  const subject = `Árvore: ${quem} contribuiu — ${pes[0]}${pes.length > 1 ? ` e mais ${pes.length - 1}` : L.length > 1 ? ` (${L.length} contribuições)` : ''}`;
  const linha = (k: string, v: string) => v ? `<tr><td style="color:#5d6b65;padding:2px 10px 2px 0;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:2px 0">${v}</td></tr>` : '';
  const blocos = L.map(c => {
    const proposto = c.op === 'nova_pessoa' ? fNova(c.nova_pessoa) : c.op === 'remover' ? '(remover)' : fFacto(c.facto);
    const estado = c.estado === 'bloqueada_revisao' ? `<b style="color:#a15c00">bloqueada — revisão</b>${c.aviso ? ': ' + esc(c.aviso) : ''}` : c.estado === 'pendente' ? 'aceite para revisão' : esc(c.estado);
    const link = base ? `${base}#gestao-c-${c.id}` : '';
    return `<div style="border-top:1px solid #d8dfdb;padding:10px 0"><table style="font-size:14px;border-collapse:collapse">
      ${linha('Sobre', `<b>${esc(N[c.pessoa_id || ''] || c.pessoa_id || '?')}</b>`)}${linha('Operação', esc(OPS[c.op] || c.op))}
      ${linha('Proposto', esc(proposto))}${linha('Atual', esc(fFacto(c.antes)))}${linha('Nota', esc(c.nota || ''))}${linha('Estado', estado)}
      ${linha('', link ? `<a href="${link}" style="color:#23614a">Ver na Gestão</a>` : '')}</table></div>`;
  }).join('');
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #d8dfdb;border-radius:12px;overflow:hidden">
    <div style="background:#23614a;color:#fff;padding:16px 22px;font-size:20px">Árvore da Família</div>
    <div style="padding:18px 22px;color:#1d2622;font-size:15px;line-height:1.5"><h2 style="margin:0 0 10px;font-size:18px;color:#23614a">${L.length === 1 ? 'Nova contribuição' : L.length + ' contribuições'}</h2>
    <p style="margin:0 0 6px"><b>${esc(quem)}</b> · ${esc(L[0].email)}<br>Pessoa associada: ${esc(N[L[0].autor_pessoa || ''] || L[0].autor_pessoa || 'nenhuma')}</p>${blocos}
    <p style="color:#5d6b65;font-size:13px">As contribuições são revistas antes de entrar na árvore.</p></div></div>`;
  return { subject, html };
}
async function contribLote() {
  const L: Contrib[] = await rest('contribuicoes?notificado_em=is.null&select=*&order=created_at');
  if (!L.length) return json({ nada: true });
  const gestores = (await rest('membros?papel=eq.gestor&select=email')).map((x: { email: string }) => x.email);
  const doGestor = L.filter(c => gestores.includes(c.email));
  if (doGestor.length) await rest(`contribuicoes?id=in.(${doGestor.map(c => c.id).join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ notificado_em: new Date().toISOString() }) });
  const por: Record<string, Contrib[]> = {};
  for (const c of L) if (!gestores.includes(c.email)) (por[c.email] ||= []).push(c);
  const agora = Date.now(), res: unknown[] = [];
  for (const [email, G] of Object.entries(por)) {
    const ultima = Date.parse(G[G.length - 1].created_at), primeira = Date.parse(G[0].created_at);
    if (agora - ultima < 10 * 60e3 && agora - primeira < 30 * 60e3) { res.push({ email: '…', espera: true }); continue; }
    const marc: Contrib[] = await rest(`contribuicoes?id=in.(${G.map(c => c.id).join(',')})&notificado_em=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notificado_em: new Date().toISOString() }) });
    if (!marc.length) continue;
    const [m] = await rest(`membros?email=eq.${encodeURIComponent(email)}&select=nome,familia_id`);
    const { subject, html } = await montarContrib(marc.sort((x, y) => x.created_at.localeCompare(y.created_at)), m || {});
    const r = await enviar(subject, html);
    if (!r.ok) await rest(`contribuicoes?id=in.(${marc.map(c => c.id).join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ notificado_em: null }) });
    else await avisarPush('contribuicao', subject, marc.length === 1 ? `#gestao-c-${marc[0].id}` : '#gestao');
    res.push({ n: marc.length, ok: r.ok });
  }
  return json({ res });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let b: { type?: string } = {};
  try { b = await req.json(); } catch (_) { /* sem corpo */ }
  try {
    if (b.type === 'pedido') return await onPedido(req);
    if (b.type === 'contrib_lote') return await contribLote();
    // teste do envio, só com a chave service_role (tools/ ou o Tiago): devolve a resposta do Resend
    // teste do envio, só com a chave service_role: o email real de «à espera de validação», com o assunto «[TESTE] …»
    if (b.type === 'teste') {
      const auth = req.headers.get('authorization') || '';
      const chk = await fetch(`${SB}/rest/v1/membros?select=email&limit=1`, { headers: { apikey: auth.replace(/^Bearer /, ''), Authorization: auth } });
      if (!chk.ok) return json({ error: 'só service_role' }, 403);  // só a chave de serviço lê membros diretamente
      const [f] = await rest('familias?select=id&order=created_at&limit=1');
      if ((b as { qual?: string }).qual === 'contrib') {   // um exemplo de cada tipo, num só email agrupado
        const t = new Date().toISOString(), ex = { email: 'exemplo.teste@gmail.com', autor_pessoa: '1000010', created_at: t };
        const L: Contrib[] = [
          { ...ex, id: 'teste-1', pessoa_id: '1000010', op: 'novo', facto: { tipo: 'Profissão', data: '2024', valor: 'estudante' }, estado: 'pendente', nota: 'exemplo' },
          { ...ex, id: 'teste-2', pessoa_id: '1000003', op: 'editar', facto: { tipo: 'Nascimento', data: '03/04/1975', local: 'Lisboa' }, antes: { tipo: 'Nascimento', data: '02/04/1975', local: 'Lisboa' }, estado: 'bloqueada_revisao', aviso: 'Há fonte oficial para este facto: Nascimento 02/04/1975' },
          { ...ex, id: 'teste-3', pessoa_id: '1000003', op: 'remover', antes: { tipo: 'Residência', data: '1999', local: 'Porto' }, estado: 'pendente' },
          { ...ex, id: 'teste-4', pessoa_id: '1000010', op: 'nova_pessoa', nova_pessoa: { relacao: 'filho', nome: 'Exemplo Teste Mota', nascimento: { data: '2025', local: 'Lisboa' } }, estado: 'pendente' }];
        const { subject, html } = await montarContrib(L, { nome: 'Utilizador de teste', familia_id: f?.id });
        return json(await enviar('[TESTE] ' + subject, html));
      }
      const { subject, html } = await montar({ email: 'exemplo.teste@gmail.com', nome: 'Utilizador de teste', familia_id: f?.id, pessoa_nome: 'Pessoa de exemplo (teste)' });
      const r = await enviar('[TESTE] ' + subject, html);
      return json({ ...r, chave: { comprimento: (RESEND || '').length, re_: (RESEND || '').startsWith('re_') } });
    }
    return json({ error: 'tipo desconhecido' }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
