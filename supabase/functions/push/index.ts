// Árvore da Família — avisos Web Push ao gestor (app instalada), ao lado do email (Tiago 18/12).
// Chamada pela função notify, depois do email (com a chave de serviço). Também aceita {type:'teste'} — só com a chave de serviço.
// Corpo: {type:'pedido'|'contribuicao'|'teste'|'aniversarios'|'teste_aniversario'|'teste_familia', title?, body?, url?, pessoa_id?, forcar?}. Envia a todas as subscrições dos gestores (push_gestores()),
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

// envia uma ou mais mensagens a uma lista de subscrições; apaga as mortas (404/410) e marca ultimo_ok nas aceites
async function enviar(L: Sub[], msgs: string[]) {
  const ok = new Set<string>(), mortas = new Set<string>(), erros: unknown[] = [];
  let n = 0;
  await Promise.all(L.map(async s => {
    for (const msg of msgs) {
      if (mortas.has(s.id)) break;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, msg, { TTL: 24 * 3600, urgency: 'normal' });
        ok.add(s.id); n++;
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) mortas.add(s.id);
        else { erros.push({ status: st, erro: String((e as Error).message || e).slice(0, 200) }); console.error('push', st, e); }
      }
    }
  }));
  if (mortas.size) await rest(`push_subscricoes?id=in.(${[...mortas].join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  const vivas = [...ok].filter(i => !mortas.has(i));
  if (vivas.length) await rest(`push_subscricoes?id=in.(${vivas.join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ultimo_ok: new Date().toISOString() }) });
  return { enviados: n, dispositivos: vivas.length, removidas: mortas.size, erros };
}

// ===== ANIVERSÁRIOS (Tiago 18/12): «🎂 Hoje faz anos: Nome (N anos)»; o toque abre a ficha (#p<id>).
// Até 3 pessoas no dia: um aviso por pessoa; mais de 3: um só aviso com todas (o toque abre a 1.ª). Só nome e idade, nada mais.
type Aniv = { pessoa_id: string; nome: string; anos: number | null };
const tituloAniv = (a: Aniv) => `🎂 Hoje faz anos: ${a.nome}${a.anos != null && a.anos >= 0 ? ` (${a.anos} anos)` : ''}`;
function msgsAniv(A: Aniv[]) {
  const dia = new Date().toISOString().slice(0, 10);
  if (A.length <= 3) return A.map(a => JSON.stringify({ title: tituloAniv(a).slice(0, 120), body: 'Toque para abrir a ficha.', url: `#p${a.pessoa_id}`, tag: `aniv-${dia}-${a.pessoa_id}` }));
  const nomes = A.map(a => a.nome + (a.anos != null && a.anos >= 0 ? ` (${a.anos})` : '')).join(' · ');
  return [JSON.stringify({ title: `🎂 Hoje fazem anos ${A.length} pessoas`, body: nomes.slice(0, 300), url: `#p${A[0].pessoa_id}`, tag: `aniv-${dia}` })];
}
const horaLisboa = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const diaLisboa = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());   // AAAA-MM-DD

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'só POST' }, 405);
  let b: { type?: string; title?: string; body?: string; url?: string } = {};
  try { b = await req.json(); } catch (_) { /* sem corpo */ }
  try {
    const servico = await eServico(req);
    if (!PUB || !PRIV || !SUBJ) return json({ error: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT em falta' }, 500);
    webpush.setVapidDetails(SUBJ, PUB, PRIV);
    // aniversários do dia: o cron chama com a chave anon (como o notify-contribuicoes). Seguro: só às 09h de Lisboa e só UMA vez por
    // dia (push_envios), e só com o que aniversarios_hoje() devolve; o serviço pode forçar a hora com {forcar:true} (nunca o dia).
    if (b.type === 'aniversarios') {
      if (horaLisboa() !== 9 && !(servico && (b as { forcar?: boolean }).forcar)) return json({ enviados: 0, nota: 'fora das 09h de Lisboa' });
      const marca = await rest('push_envios?on_conflict=dia,tipo', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ dia: diaLisboa(), tipo: 'aniversarios' }) });
      if (!marca || !marca.length) return json({ enviados: 0, nota: 'já enviado hoje' });
      // só a família próxima de cada utilizador (Tiago 18/12): push_aniversarios() dá, por subscrição, os aniversários de hoje que
      // estão na família próxima da pessoa associada desse utilizador; cada dispositivo recebe só os seus (agrupados se > 3)
      const R: (Sub & Aniv)[] = await rest('rpc/push_aniversarios', { method: 'POST', body: '{}' });
      const G = new Map<string, { s: Sub; A: Aniv[] }>();
      for (const x of R) { const g = G.get(x.id) || { s: { id: x.id, endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth }, A: [] }; g.A.push({ pessoa_id: x.pessoa_id, nome: x.nome, anos: x.anos }); G.set(x.id, g); }
      const res = await Promise.all([...G.values()].map(g => enviar([g.s], msgsAniv(g.A))));
      const r = { enviados: res.reduce((n, x) => n + x.enviados, 0), dispositivos: res.reduce((n, x) => n + x.dispositivos, 0), removidas: res.reduce((n, x) => n + x.removidas, 0) };
      const nP = new Set(R.map(x => x.pessoa_id)).size;
      await rest(`push_envios?dia=eq.${diaLisboa()}&tipo=eq.aniversarios`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ n: nP }) });
      return json({ ...r, aniversarios: nP, subscricoes: G.size });
    }
    if (!servico) return json({ error: 'só service_role' }, 403);   // ninguém de fora manda os outros avisos
    // teste: um aniversário (pessoa_id dado, ou os de hoje, ou um vivo qualquer com data) SÓ para o gestor
    if (b.type === 'teste_aniversario') {
      const pid = String((b as { pessoa_id?: string }).pessoa_id || '').replace(/\D/g, '');
      let A: Aniv[] = [];
      if (pid) {
        const R = await rest(`arvore_rel?pessoa_id=eq.${pid}&select=pessoa_id,nome,nasc_ano,vivo`);
        if (R.length) A = [{ pessoa_id: R[0].pessoa_id, nome: R[0].nome, anos: R[0].nasc_ano ? Number(diaLisboa().slice(0, 4)) - R[0].nasc_ano : null }];
      } else {
        A = await rest('rpc/aniversarios_hoje', { method: 'POST', body: '{}' });
        if (!A.length) { const R = await rest('arvore_rel?vivo=is.true&nasc_dia=not.is.null&select=pessoa_id,nome,nasc_ano&limit=1');
          A = R.map((x: { pessoa_id: string; nome: string; nasc_ano: number | null }) => ({ pessoa_id: x.pessoa_id, nome: x.nome, anos: x.nasc_ano ? Number(diaLisboa().slice(0, 4)) - x.nasc_ano : null })); }
      }
      if (!A.length) return json({ error: 'sem pessoa para o teste' }, 404);
      const L: Sub[] = await rest('rpc/push_gestores', { method: 'POST', body: '{}' });
      if (!L.length) return json({ enviados: 0, nota: 'sem subscrições de gestor' });
      return json({ ...(await enviar(L, msgsAniv(A))), pessoas: A.map(a => a.pessoa_id) });
    }
    // teste da família próxima (Tiago 18/12): SÓ ao gestor, quantas pessoas cada utilizador tem na lista (sem nomes nem emails)
    if (b.type === 'teste_familia') {
      const C: { n_membro: number; papel: string; com_avisos: boolean; pessoas: number }[] = await rest('rpc/familia_proxima_contagens', { method: 'POST', body: '{}' });
      const txt = C.map(c => `${c.papel === 'gestor' ? 'gestor' : 'membro ' + c.n_membro}: ${c.pessoas}${c.com_avisos ? '' : ' (sem avisos ligados)'}`).join(' · ');
      const L: Sub[] = await rest('rpc/push_gestores', { method: 'POST', body: '{}' });
      if (!L.length) return json({ enviados: 0, nota: 'sem subscrições de gestor', contagens: C });
      const msg = JSON.stringify({ title: '🎂 Aniversários: família próxima por utilizador', body: (txt || 'nenhum utilizador com pessoa associada').slice(0, 300), url: '#gestao', tag: 'teste-familia' });
      return json({ ...(await enviar(L, [msg])), contagens: C });
    }
    const base = PADRAO[b.type || ''];
    if (!base) return json({ error: 'tipo desconhecido' }, 400);
    const msg = JSON.stringify({
      title: String(b.title || base.title).slice(0, 120),
      body: String(b.body || base.body).slice(0, 300),
      url: String(b.url || base.url).slice(0, 300),
      tag: b.type,
    });
    const L: Sub[] = await rest('rpc/push_gestores', { method: 'POST', body: '{}' });
    if (!L.length) return json({ enviados: 0, nota: 'sem subscrições de gestor' });
    return json(await enviar(L, [msg]));
  } catch (e) {
    console.error('push', e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
