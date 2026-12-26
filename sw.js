// Só a "casca" da app fica em cache (para abrir depressa e offline). Os dados da árvore NUNCA passam por aqui:
// vêm do Supabase (com sessão) e ficam em IndexedDB (app.js), apagado ao «Sair». Imagens assinadas também não passam por aqui (outra origem):
// a cache das imagens vistas é do app.js (IndexedDB «arvore-img», pelo caminho img/…).
const CACHE = 'arvore-v219';
const SHELL = ['./', 'index.html', 'arvore-render.css?v=32', 'app.css?v=27', 'arvore-render.js?v=45', 'arvore-web.js?v=2', 'app.js?v=39', 'config.js?v=11', 'manifest.json', 'icons/icon-192.png?v=2', 'icons/icon-180.png?v=2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // só a casca: nada do Supabase (dados, Storage, auth — outra origem), nada de export/ (demo), nenhum fetch() de dados (destination vazio)
  if (req.method !== 'GET' || url.origin !== location.origin || /supabase\.co$/.test(url.hostname)) return;
  if (/\/export\//.test(url.pathname) || !(req.mode === 'navigate' || ['script', 'style', 'image', 'manifest', 'font'].includes(req.destination))) return;
  // rede primeiro, sempre revalidada (cache: 'no-cache'; o GitHub Pages manda guardar 10 min); sem rede, a cópia guardada
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })
    .catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? caches.match('./') : Response.error())));
});

// ===== INÍCIO: avisos Web Push (18/12) — bloco próprio; não mexe na cache acima =====
// A função push manda {title, body, url, tag}; o toque abre (ou traz para a frente) a app em url (ex.: #gestao).
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  const url = new URL(d.url || '#gestao', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || 'Árvore da Família', {
    body: d.body || '', icon: 'icons/icon-192.png?v=2', badge: 'icons/icon-192.png?v=2', tag: d.tag || undefined, renotify: !!d.tag, data: { url },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil((async () => {
    const L = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = L.find(w => w.url.startsWith(self.registration.scope));
    // app já aberta: a própria app trata o endereço (só o # muda; #gestao-c-‹id› recarrega para destacar a contribuição)
    if (c) { try { await c.focus(); } catch (_) {} c.postMessage({ tipo: 'push-abrir', url }); return; }
    await self.clients.openWindow(url);
  })());
});
// ===== FIM: avisos Web Push =====
