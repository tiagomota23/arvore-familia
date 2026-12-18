// Só a "casca" da app fica em cache (para abrir depressa e offline). Os dados da árvore NUNCA passam por aqui:
// vêm do Supabase (com sessão) e ficam em IndexedDB (app.js), apagado ao «Sair». Imagens assinadas também não passam por aqui (outra origem):
// a cache das imagens vistas é do app.js (IndexedDB «arvore-img», pelo caminho img/…).
const CACHE = 'arvore-v184';
const SHELL = ['./', 'index.html', 'arvore-render.css?v=9', 'app.css?v=18', 'arvore-render.js?v=22', 'arvore-web.js?v=2', 'app.js?v=28', 'config.js?v=9', 'manifest.json', 'icons/icon-192.png?v=2', 'icons/icon-180.png?v=2'];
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
