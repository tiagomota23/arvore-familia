# Árvore da Família

Webapp (PWA, telemóvel e computador) com a árvore genealógica da família do Tiago e da Ana Catarina: ficha de cada pessoa, árvore de antepassados e descendentes, linha de parentesco, imagens dos assentos e fotos. Substitui o artifact da árvore de referência.

Projeto **independente**: Supabase, cliente Google OAuth, repositório e chave Resend próprios. Não partilha nada com outros projetos.

- **Código:** público (este repositório), alojado no GitHub Pages.
- **Dados:** nunca no repositório nem no Pages. Ficam no Supabase, protegidos por RLS, e só saem para utilizadores aprovados. `export/` está no `.gitignore`.
- **Entrada:** conta Google (Supabase Auth, `signInWithOAuth`). Só entra quem está na tabela `membros`.

## Utilizadores, convites e âncora
- Cada pessoa da árvore pode vir a ser utilizador. Só o **gestor** (Tiago) convida, aprova, muda âncoras e retira acessos.
- **Convidar** (separador *Gestão*): escolher a pessoa da árvore → «Criar convite» → link `…/?convite=TOKEN` (30 dias, uma utilização) para partilhar.
- Quem abre o link entra com Google e fica com um **pedido de acesso** (tabela `pedidos`) já ligado à pessoa do convite. O gestor recebe um email (Resend) com o botão «Abrir a Gestão».
- **Aprovar:** em *Gestão → Pedidos*, confirmar (ou trocar) a pessoa-âncora e carregar em «Aprovar». Sem convite também se pode aprovar, escolhendo a âncora.
- **Âncora:** a árvore abre nessa pessoa; o título é «Árvore da Família de ‹âncora› e ‹cônjuge›»; os parentescos são calculados a partir dela. O utilizador não a pode mudar; o gestor muda-a em *Gestão → Utilizadores → Mudar âncora*.
- **Bloquear / Retirar acesso:** a pessoa deixa de entrar e não volta a poder pedir acesso.

## O que cada um vê
| | Membro | Gestor |
|---|---|---|
| Árvore, fichas, factos aceites, notas, imagens dos assentos, fotos, fontes locais | ✓ | ✓ |
| Estados do MyHeritage, contadores, filtros de pendentes, origens, decisões, correspondências, Geni, pessoas apagadas | — | ✓ |
| *À espera do Tiago* (aprovar / rejeitar / adiar), *Por validar*, *Para o Operador*, *Gestão* | — | ✓ |
| Mudar «Quem sou eu» e a âncora | — | ✓ |

A separação está nos dados, não só no ecrã: há duas camadas na tabela `arvore_export` — `familia` (sem o trabalho interno) e `gestor` (completa) — e a RLS só entrega a `gestor` ao gestor.

## Dados: exportação a partir da árvore de referência
A árvore de referência (sessão «Árvore de referência», pasta `MyHeritage/Correspondências/arvore/`) é a fonte. A webapp só a **lê**:

```bash
python3 tools/exportar.py            # gera export/gestor.json e export/familia.json (iguais desde 08/12) e export/img/ (modo de demonstração)
python3 tools/exportar.py --enviar   # e grava as duas camadas no Supabase + envia as imagens novas para o bucket privado «arvore»
```
Lê `arvore/site/data.json` (gerado por `build.py`) e `arvore/site/img/`. Correr depois de cada `build.py`. A app compara a versão e só descarrega de novo quando muda.

## Decisões
A webapp é só visualizador da árvore e dos factos: as decisões ficam no artifact (Tiago 08/12). A antiga tabela `respostas` foi retirada (esquema em `backups/respostas_schema_20261208.sql`).

## Chaves (nunca em ficheiros)
- `config.js`: URL e chave **anon** do projeto (públicas, como em qualquer app Supabase).
- Chave **service_role** (para `exportar.py --enviar`): no Porta-chaves do macOS
  ```bash
  security add-generic-password -a "$USER" -s arvore-familia-service-role -w
  ```
  (pede a chave; cola-se lá) ou na variável `SUPABASE_SERVICE_ROLE_KEY`.
- Segredos da função `notify` (no Supabase): `RESEND_API_KEY`, `APP_URL` (ex.: `https://<utilizador>.github.io/arvore-familia/`), opcional `EMAIL_FROM`.

## Instalação (uma vez)
1. **Supabase:** criar um projeto novo só para a Árvore (região UE). SQL Editor → correr `supabase/schema.sql`. Depois, à parte, inserir o gestor:
   `insert into public.membros (email, nome, papel, pessoa_id, added_by) values ('<email Google>', 'Tiago', 'gestor', '1000003', 'instalação');`
2. **Google Cloud:** projeto próprio «Árvore da Família» → ecrã de consentimento (externo, só `email`/`profile`, estado **Em produção** para não ter de listar utilizadores de teste) → cliente OAuth «Aplicação Web» com o URI de redirecionamento `https://<projeto>.supabase.co/auth/v1/callback`.
3. **Supabase → Authentication:** ativar Google com o Client ID/Secret; *URL Configuration*: Site URL e Redirect URLs = endereço do Pages (e `http://localhost:8765/` para testes).
4. **Resend:** chave API própria para este projeto; `supabase secrets set RESEND_API_KEY=… APP_URL=…` e `supabase functions deploy notify`.
5. **config.js:** URL e chave anon do projeto.
6. **GitHub:** repositório público `arvore-familia` → Settings → Pages (branch `main`, raiz).
7. `python3 tools/exportar.py --enviar`.

Sem domínio verificado no Resend, o remetente de teste só entrega ao dono da conta Resend — chega para o gestor.

Teste do email (só com a chave service_role; devolve a resposta do Resend e envia «Árvore: teste de email» ao gestor):
```bash
K=$(security find-generic-password -s arvore-familia-service-role -w); curl -s -X POST https://khuybebmdnzttexjdngf.supabase.co/functions/v1/notify -H "apikey: $K" -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{"type":"teste"}'
```

## Avisos (Web Push)
Além do email, o gestor pode receber um aviso no telemóvel/computador por cada pedido de acesso e cada contribuição (os mesmos momentos do email: `notify` chama a função `push` logo depois de cada email que saiu; se o push falhar, o email não muda).
- **Botão «Ativar avisos»** na barra da conta: só aparece na **app instalada** (ecrã principal / «Instalar app»), só ao gestor e só em browsers com Web Push (no iPhone, iOS 16.4+ e só com a app instalada). «Desligar avisos» cancela neste dispositivo.
- Tabela `push_subscricoes` (uma linha por dispositivo; RLS: cada um só as suas) — `supabase/migracoes/20261218_push.sql`. Destinatários: `push_gestores()` (subscrições cujo dono é gestor em `membros`). Subscrições mortas (404/410) são apagadas no envio.
- Função `supabase/functions/push` (`npm:web-push`, VAPID + aes128gcm); só aceita a chave service_role.

Instalação (uma vez, por esta ordem):
1. SQL Editor → correr `supabase/migracoes/20261218_push.sql`.
2. Chaves VAPID — geradas e gravadas nos segredos **sem aparecerem no ecrã nem em disco**; só a pública vai para `config.js`:
   ```bash
   supabase link --project-ref khuybebmdnzttexjdngf     # se ainda não estiver ligado
   tools/vapid_chaves.sh 'mailto:<email do gestor>'      # grava VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT e escreve a pública em config.js
   supabase secrets list                                  # confirma os nomes (mostra só resumos, não os valores)
   ```
   Gerar de novo invalida as subscrições: o gestor volta a carregar em «Ativar avisos».
3. Publicar as funções: `supabase functions deploy push` e `supabase functions deploy notify` (a `notify` passou a chamar a `push`).
4. Publicar o site com o `config.js` novo; abrir a app instalada como gestor → «Ativar avisos» → autorizar.

Teste (só com a chave service_role; responde `{"enviados":N,"removidas":M,"erros":[]}` e mostra «Árvore: teste de avisos» nos dispositivos do gestor):
```bash
K=$(security find-generic-password -s arvore-familia-service-role -w); curl -s -X POST https://khuybebmdnzttexjdngf.supabase.co/functions/v1/push -H "apikey: $K" -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{"type":"teste"}'
```

## Modo de demonstração (localhost)
```bash
python3 tools/exportar.py
python3 -m http.server 8765 --bind 127.0.0.1
```
- `http://localhost:8765/?demo` — gestor (sem Google; gestão em localStorage)
- `http://localhost:8765/?demo&membro=1000045` — membro ancorado na pessoa 1000045 (camada `familia`)
- `http://localhost:8765/?demo&semconta` — ecrã de entrada

## Ficheiros
- `index.html`, `arvore-render.css` + `arvore-render.js` (**código comum**: desenho da árvore e das fichas, o MESMO que o artifact usa — desde 17/12), `arvore-web.js` (arranque da vista na webapp), `app.css`, `app.js` (sessão, acesso, gestão, dados, imagens)
- O módulo comum serve as duas páginas: `window.PG={interno,centro}` antes de o incluir (webapp: valores por omissão; artifact: `{interno:true,centro:'ancora'}`). Qualquer mudança em `arvore-render.*` tem de ser publicada também no artifact (sessão Páginas).
- `sw.js` (só a «casca» da app em cache; os dados ficam em IndexedDB, apagado ao sair), `manifest.json`, `icons/`, `privacidade.html`
- `supabase/schema.sql`, `supabase/functions/notify/` (email do pedido de acesso), `supabase/functions/push/` (avisos Web Push), `tools/vapid_chaves.sh` (chaves VAPID)
- `tools/exportar.py`
- `backups/respostas_schema_20261208.sql` (esquema da tabela `respostas`, retirada a 08/12)
