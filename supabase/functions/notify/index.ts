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
  return json({ sent: true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let b: { type?: string } = {};
  try { b = await req.json(); } catch (_) { /* sem corpo */ }
  try {
    if (b.type === 'pedido') return await onPedido(req);
    // teste do envio, só com a chave service_role (tools/ ou o Tiago): devolve a resposta do Resend
    // teste do envio, só com a chave service_role: o email real de «à espera de validação», com o assunto «[TESTE] …»
    if (b.type === 'teste') {
      const auth = req.headers.get('authorization') || '';
      const chk = await fetch(`${SB}/rest/v1/membros?select=email&limit=1`, { headers: { apikey: auth.replace(/^Bearer /, ''), Authorization: auth } });
      if (!chk.ok) return json({ error: 'só service_role' }, 403);  // só a chave de serviço lê membros diretamente
      const [f] = await rest('familias?select=id&order=created_at&limit=1');
      const { subject, html } = await montar({ email: 'exemplo.teste@gmail.com', nome: 'Utilizador de teste', familia_id: f?.id, pessoa_nome: 'Pessoa de exemplo (teste)' });
      const r = await enviar('[TESTE] ' + subject, html);
      return json({ ...r, chave: { comprimento: (RESEND || '').length, re_: (RESEND || '').startsWith('re_') } });
    }
    return json({ error: 'tipo desconhecido' }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
