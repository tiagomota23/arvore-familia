// Árvore da Família — avisos Web Push ao gestor (app instalada), ao lado do email (Tiago 18/12).
// Chamada pela função notify, depois do email (com a chave de serviço). Também aceita {type:'teste'} — só com a chave de serviço.
// Corpo: {type:'pedido'|'contribuicao'|'teste', title?, body?, url?}. Envia a todas as subscrições dos gestores (push_gestores()),
// apaga as mortas (404/410) e marca ultimo_ok nas que o serviço aceitou.
// Segredos do projeto (definidos pelo integrador; nunca no código): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (base64url, formato web-push),
// VAPID_SUBJECT (ex.: mailto:…). SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem nas funções do Supabase.
// Biblioteca: npm:web-push (a de referência; cifra aes128gcm + VAPID ES256; corre no Edge Runtime pela compatibilidade Node).
import webpush from 'npm:web-push@3.6.7';

const SB = Deno.env.get('SUPABASE_URL')!;
const SK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const PUB = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const PRIV = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const SUBJ = Deno.env.get('VAPID_SUBJECT') || '';
const HDR = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...HDR, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
// só a chave de serviço: igual à do ambiente, ou (outra chave de serviço) capaz de ler membros diretamente, como no teste da notify
async function eServico(req: Request) {
  const auth = req.headers.get('authorization') || '';
  const k = auth.replace(/^Bearer\s+/i, '');
  if (!k) return false;
  if (k === SK) return true;
  const chk = await fetch(`${SB}/rest/v1/membros?select=email&limit=1`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
  return chk.ok;
}

const PADRAO: Record<string, { title: string; body: string; url: string }> = {
  pedido: { title: 'Árvore: à espera de validação', body: 'Há um pedido novo na Gestão.', url: '#gestao' },
  contribuicao: { title: 'Árvore: nova contribuição', body: 'Há contribuições novas na Gestão.', url: '#gestao' },
  teste: { title: 'Árvore: teste de avisos', body: 'Se está a ler isto, os avisos funcionam neste dispositivo.', url: '#gestao' },
};
type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'só POST' }, 405);
  let b: { type?: string; title?: string; body?: string; url?: string } = {};
  try { b = await req.json(); } catch (_) { /* sem corpo */ }
  try {
    if (!await eServico(req)) return json({ error: 'só service_role' }, 403);   // ninguém de fora manda avisos ao gestor
    const base = PADRAO[b.type || ''];
    if (!base) return json({ error: 'tipo desconhecido' }, 400);
    if (!PUB || !PRIV || !SUBJ) return json({ error: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT em falta' }, 500);
    webpush.setVapidDetails(SUBJ, PUB, PRIV);
    const msg = JSON.stringify({
      title: String(b.title || base.title).slice(0, 120),
      body: String(b.body || base.body).slice(0, 300),
      url: String(b.url || base.url).slice(0, 300),
      tag: b.type,
    });
    const L: Sub[] = await rest('rpc/push_gestores', { method: 'POST', body: '{}' });
    if (!L.length) return json({ enviados: 0, nota: 'sem subscrições de gestor' });
    const ok: string[] = [], mortas: string[] = [], erros: unknown[] = [];
    await Promise.all(L.map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, msg, { TTL: 24 * 3600, urgency: 'normal' });
        ok.push(s.id);
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) mortas.push(s.id);
        else { erros.push({ status: st, erro: String((e as Error).message || e).slice(0, 200) }); console.error('push', st, e); }
      }
    }));
    if (mortas.length) await rest(`push_subscricoes?id=in.(${mortas.join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    if (ok.length) await rest(`push_subscricoes?id=in.(${ok.join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ultimo_ok: new Date().toISOString() }) });
    return json({ enviados: ok.length, removidas: mortas.length, erros });
  } catch (e) {
    console.error('push', e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
