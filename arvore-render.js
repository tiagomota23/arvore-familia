/* arvore-render.js — vista COMUM da árvore e das fichas, usada pela webapp e pelo artifact (sessão Páginas, Tiago 17/12).
   Uma só fonte: ~/Projects/arvore-familia/arvore-render.js (+ arvore-render.css). O artifact publica uma cópia deste ficheiro.
   Cada página define window.PG antes de o carregar:
     PG.interno=true  → artifact (vista interna): estados do MH e decisões, filtros de pendentes, det.json/trans.json/web.json a pedido,
                        escolha da pessoa associada no browser; as funções só do artifact (applyLive, initDb, queue, decisoes…) vêm no index.html dele.
     PG.interno=false → webapp: login/famílias/gestão/contribuições em app.js + arvore-web.js.
     (17/12: o centro da árvore é sempre o perfil ativo, nas duas páginas; deixou de haver PG.centro.)
   Imagens: sempre data-m (img) / data-mh (link) + APP.media(raiz) e APP.url(caminho); a webapp assina URLs, o artifact usa U() (assets.json). */
const PG=Object.assign({interno:false},window.PG||{}),INT=!!PG.interno,CPERFIL=true;   /* centro da árvore = perfil ativo nas DUAS páginas (Tiago 17/12); os ramos !CPERFIL ficam inertes */
let GESTOR=INT,CTX={};const ancKey=()=>'arv-anc-u:'+String(CTX.email||'').toLowerCase();   // GESTOR: a webapp liga-o no arranque (gestor da família); no artifact é sempre o Tiago
const LBL={no_mh:'no MyHeritage',por_gravar:'por gravar',por_decidir:'à espera do Tiago',por_validar:'por validar',diferente_mh:'diferente do MH',rejeitado:'rejeitado',substituida:'substituída',info:'info'};
const PEND=['por_gravar','por_decidir','por_validar','diferente_mh'];
const ACAO={newperson:'criar pessoa',relink:'religar',setname:'nome',setbirth:'nascimento',setdate:'corrigir data',famdate:'data/local do casamento (casal)',delfact:'apagar facto',addfact:'acrescentar facto',annotfact:'anotar facto',addnote:'nota do perfil',tag:'marcar imagem',extract:'extração (caminho antigo)',manual:'manual'};
let D=null,BY={},CUR=null,EGO=1000003,ANCORA=null,ANC0=null;const ROOT0=1000003;   // EGO = Pessoa associada; ANC0 = âncora do utilizador (Gestão); ANCORA = centro escolhido nesta sessão (gestor)
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const nrm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const SEM_PILL=new Set(['no_mh','por_gravar']);   // «no MyHeritage» e «por gravar» saem das fichas (Tiago 18/12)
const pill=s=>INT&&!SEM_PILL.has(s)?`<span class="pill s-${s||'info'}">${LBL[s]||esc(s)}</span>`:'';   // a webapp é só visualizador: sem estados do MyHeritage nem de decisões (Tiago 08/12)
const pend=p=>PEND.reduce((a,k)=>a+(p.cnt[k]||0),0);
const genLbl=g=>g===null||g===undefined?'—':(g>0?`+${g} (acima)`:g<0?`${g} (abaixo)`:`0 (${ancNome()})`);
const hk=id=>String(id).replace(/[^A-Za-z0-9-]/g,'-');
let CLOSED={};try{CLOSED=JSON.parse(localStorage.getItem('arv-fechadas')||'{}')}catch(e){}
function sec(key,title,body,startClosed){const closed=key in CLOSED?CLOSED[key]:!!startClosed;return `<details class="sec" data-k="${esc(key)}" ${closed?'':'open'}><summary><h3>${title}</h3></summary><div class="body">${body}</div></details>`}
function bindSecs(root){root.querySelectorAll('details.sec').forEach(d=>d.addEventListener('toggle',()=>{CLOSED[d.dataset.k]=!d.open;try{localStorage.setItem('arv-fechadas',JSON.stringify(CLOSED))}catch(e){}}))}
// capturas das fontes que são sites (camada: p.wc, vindo de web.json pelo exportar.py; pedido do Tiago 05/12)
let WEBU={},WEBB=null;const webU=()=>{if(WEBB!==BY){WEBU={};WEBB=BY;for(const k in BY)for(const c of BY[k].wc||[])WEBU[c.u]=c}return WEBU};
const capF=(c,f)=>{const o=c&&f&&c.fx&&c.fx[f.item_id];return o?{...c,box:o.box||c.box,achado:o.achado||c.achado,img:o.img||c.img,doFacto:true,recorte:!!o.img,imgBase:c.img,boxBase:c.box}:c};   // realce por facto nas capturas web (Tiago 13/12, artifact v571)
const capCopia=c=>c&&c.copia?`<div><a href="${esc(c.copia)}" target="_blank" rel="noopener">cópia Arquivo.pt${c.copia_data?' de '+esc(c.copia_data):''}</a></div>`:'';   // página viva já sem o conteúdo: imagem e marca vêm da cópia (artifact v574)
const capCap=c=>`${c.titulo||c.u.replace(/^https?:\/\/(www\.)?([^/]+).*/,'$2')}${c.tipo==='pdf'?' · PDF, p. '+c.pag:''}${c.doFacto&&c.achado?' · marcado «'+c.achado+'»':''}${c.copia?' · cópia Arquivo.pt'+(c.copia_data?' de '+c.copia_data:''):''} · captura de ${c.data} · ${c.u}`;
function capBtn(t){return capsOf(t,(typeof FXP!=='undefined'&&FXP)||null).map(c=>` <button class="linkbtn" data-lb="${esc(c.img)}" data-box="${esc(JSON.stringify(c.box||null))}" data-cap="${esc(capCap(c))}">ver captura${c.tipo==='pdf'?' (p. '+c.pag+')':''}</button>`).join('')}   // captura da pessoa aberta (Tiago 06/12)

// arranque: app.js chama ARV.start(dados, contexto) depois do login (ou em modo de demonstração)

let D0=null;
/* ===== Fichas em blocos (partição dos dados, Tiago 17/12, revisão de arquitetura R5): o núcleo (nucleo.json / camada) chega para a árvore,
   a lista e a pesquisa; as chaves da ficha (D0.fichas.chaves) vêm em fichas/[ver/]bNN.json e juntam-se a D0 em segundo plano.
   Depois de todos os blocos: relive() (o mesmo rebuild das decisões ao vivo) — tudo o que percorre todas as pessoas volta a ver os dados completos.
   Antes disso, ficha, pop-up e fontes mostram «a carregar» e redesenham-se (FICHAS_CB). url(caminho) → Promise<url> (APP.url nas duas páginas). */
let FICHAS_OK=true,FICHAS_ERR='',FICHAS_CB=[],FICHAS_N=0;
/* junta as fichas a um núcleo d (no lugar). F.b = nomes dos blocos (webapp: fichas/bNN-<hash>.json.gz, gzip); sem F.b: fichas/[ver/]bNN.json.
   cache = {get():Promise<{nome:bloco}>, set(obj)} opcional (webapp: IndexedDB) — bloco com o mesmo nome não se volta a descarregar */
async function juntaFichas(d,url,cache){const F=d&&d.fichas;if(!F||!F.n||F.ok)return;
  const nomes=F.b||Array.from({length:F.n},(_,i)=>'fichas/'+(F.ver?F.ver+'/':'')+'b'+String(i).padStart(2,'0')+'.json');
  let velho={};if(cache)try{velho=(await cache.get())||{}}catch(e){}
  const novo={},L=await Promise.all(nomes.map(async n=>{if(velho[n]){novo[n]=velho[n];FICHAS_N++;return velho[n]}
    const r=await fetch(await url(n));if(!r.ok)throw new Error('HTTP '+r.status+' em '+n);
    const o=/\.gz$/.test(n)?await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json():await r.json();FICHAS_N++;novo[n]=o;return o}));
  if(cache)try{cache.set(novo)}catch(e){}
  const by={};for(const p of d.pessoas)by[p.id]=p;for(const o of L)for(const k in o){const p=by[k];if(p)Object.assign(p,o[k])}F.ok=true}
function carregaFichas(url,cache){const F=D0&&D0.fichas;if(!F||!F.n||F.ok){FICHAS_OK=true;return Promise.resolve()}
  FICHAS_OK=false;FICHAS_ERR='';FICHAS_N=0;const alvo=D0;
  return juntaFichas(alvo,url,cache).then(()=>{if(D0!==alvo)return;   /* chegou um núcleo novo entretanto: esse traz o seu próprio carregamento */
      FICHAS_OK=true;const cb=FICHAS_CB;FICHAS_CB=[];relive();setTimeout(()=>cb.forEach(f=>{try{f()}catch(e){console.error(e)}}),120)},
    e=>{if(D0!==alvo)return;FICHAS_ERR=String(e&&e.message||e);console.error(e);route()})}
const fichaEspera=cb=>{if(FICHAS_OK)return false;if(cb)FICHAS_CB.push(cb);return true};
const fichaMsg=()=>`<div class="empty">${FICHAS_ERR?'Não consegui ler as fichas ('+esc(FICHAS_ERR)+'). Recarregue a página.':'A carregar a ficha…'}</div>`;
function prep(){
  if(D0&&D0.fichas&&D0.fichas.n&&!D0.fichas.ok)FICHAS_OK=false;   /* núcleo sem as fichas ainda: a ficha espera (carregaFichas) */
  if(INT){applyLive();hidrataWeb();if(FICHAS_OK&&typeof DET!=='undefined'&&DET&&typeof hidrataDet==='function')hidrataDet();if(FICHAS_OK&&typeof TR!=='undefined'&&TR&&typeof hidrataTrans==='function')hidrataTrans()}   /* det/trans voltam a aplicar-se depois de cada rebuild */   /* artifact: sobreposição ao vivo das decisões e capturas (web.json → p.wc) */
  // prefixo de tratamento (D.) só por decisão aprovada; passa a fazer parte do nome mostrado em todo o lado
  for(const p of D.pessoas){let v='';for(const d of p.dc||[])if(/^prefixo/i.test(String(d.campo||'').trim())&&d.decisao==='aprovado'&&d.estado_mh!=='substituida')v=String(d.valor_novo||'').trim();p.np=v}
  const PFX=D.pessoas.filter(p=>p.np);
  for(const p of PFX){p.n0=p.n;p.n=p.np+' '+p.n}
  for(const p of D.pessoas)for(const q of PFX)if(p.pr&&p.pr.includes(q.n0)&&!p.pr.includes(q.n))p.pr=p.pr.split(q.n0).join(q.n);
  for(const p of D.pessoas)for(const e of p.ig||[])if(e.trans)e.trans=limpa(e.trans);   /* transcrições limpas antes do negrito (artifact v578, hidrataTrans) */
  BY={};
  /* nome principal = nome completo de casada/casado, quando a pessoa o tem (Tiago 18/12); p.n0 guarda o de solteira/base («nascida …» na ficha,
     e a Pesquisa e o realce dos assentos continuam a encontrá-lo). Com mais de um nome de casada, o último (do último casamento). */
  /* SÓ quando há prova de que a mulher adotou o apelido do marido (Tiago/Decidor 18/12): um nome de casada REGISTADO na base (nv «casada», também o da
     árvore MH do Tiago) que contém QUALQUER apelido do marido (sem partículas nem apelidos de 1-2 letras) que ela não tinha de solteira. Nunca se constrói
     juntando apelidos. Nomes mal formados do GEDCOM (nome próprio a acabar em partícula: «Emília de Ferreira» sobre «Emília de Moura») não se aceitam. */
  {const byId={};for(const p of D.pessoas)byId[p.id]=p;const PT=new Set(['de','da','do','das','dos','e','d']),wd=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),tk=s=>wd(s).filter(t=>t.length>2&&!PT.has(t)),
    mal=(b,c)=>{const B=wd(b),C=wd(c);let k=0;while(k<B.length&&k<C.length&&B[k]===C[k])k++;return k>0&&k<C.length&&k<B.length&&PT.has(C[k-1])};
   for(const p of D.pessoas){if(p.n0!==undefined)continue;p.n0=p.n;if(p.s!=='F')continue;const base=new Set(tk(p.n)),sp=[...new Set([...(p.fm||[]).map(m=>m.c),...(p.cj||[])].filter(i=>i!=null&&byId[i]))];let r=null;
    for(const x of p.nv||[]){if(x.t!=='casada'||!String(x.v||'').trim()||mal(p.n,x.v))continue;const tv=new Set(tk(x.v));for(const i of sp){if(tk(byId[i].n).some(h=>tv.has(h)&&!base.has(h))){r=String(x.v).trim();break}}if(r)break}
    if(r&&r!==p.n)p.n=r}}
  for(const p of D.pessoas){BY[p.id]=p;BY[hk(p.id)]=p;p._s=nrm([p.np,/^d\.?$/i.test(p.np||'')?'dom':'',p.npg,p.n,p.n0,p.ns,p.nv.map(x=>x.v).join(' '),p.id,notavelTxt(p)].filter(Boolean).join(' '))}
  for(const p of D.pessoas){p._pr0=p.pr;p._g0=p.g;p._ln0=p.ln;p._c0=p.c;p._r0=p.r}
}
function renderHead(){
  const r=D.resumo;
  if(INT){const d=r.dados, tot=r.dados_total||1;
  $('#gen').innerHTML=`Gerado ${esc(r.gerado)} · ${r.pessoas} pessoas, ${r.familias} famílias · base: ${esc(r.base||'GEDCOM')} + gravações e decisões registadas depois<br>${liveTxt()}`;
  const w=k=>((d[k]||0)/tot*100).toFixed(2)+'%';
  $('#stats').innerHTML=`
   <div class="stat"><b>${r.pct_no_mh}%</b><span>dados no MyHeritage</span><div class="bar">${['no_mh','por_gravar','por_validar','por_decidir','diferente_mh'].map(k=>`<i class="d-${k}" style="width:${w(k)}"></i>`).join('')}</div></div>
   <div class="stat"><b>${d.por_gravar||0}</b><span>por gravar</span></div>
   <div class="stat"><b id="st-tiago">${D.filas.por_decidir.length}</b><span id="st-tiago-l">à espera do Tiago</span></div>
   <div class="stat"><b>${d.por_validar||0}</b><span>por validar</span></div>
   <div class="stat"><b>${r.pessoas}</b><span>pessoas (${r.pessoas_por_criar} por criar)</span></div>
   <div class="stat"><b>${r.correspondencias.por_gravar||0}</b><span>correspond. por aplicar</span></div>`;
  $('#tabs').innerHTML=[['','Pessoas',r.pessoas],['tiago','À espera do Tiago',D.filas.por_decidir.length],['validar','Por validar',D.filas.por_validar.length],['operador','Para o Operador',D.npend],['decisoes','Decisões','']]
    .map(([h,t,n])=>`<button class="tab" data-h="${h}">${t}${n===''?'':` <b>${n}</b>`}</button>`).join('');}
  else{
  $('#gen').innerHTML=`${r.pessoas} pessoas · atualizada em ${esc(r.gerado)}`;
  $('#tabs').innerHTML=[['','Pessoas'],...(GESTOR?[['gestao','Gestão']]:[])].map(([h,t])=>`<button class="tab" data-h="${h}">${t}</button>`).join('');}
  $('#tabs').querySelectorAll('.tab').forEach(b=>b.onclick=()=>{location.hash=b.dataset.h?b.dataset.h:('p'+hk(CUR||EGO))});
  const h=location.hash.slice(1);document.querySelectorAll('.tab').forEach(t=>t.setAttribute('aria-selected',(t.dataset.h||'')===tabOf(h)));
}
function init(){
  prep();renderHead();
  if(INT){   // artifact: pessoa associada e âncora escolhidas no browser
  try{const e=JSON.parse(localStorage.getItem('arv-ego'));if(e!==null&&BY[e])EGO=e}catch(e){}
  try{const a=JSON.parse(localStorage.getItem('arv-ancora'));if(a!==null&&BY[a])ANCORA=a}catch(e){}
  {const h=location.hash.slice(1);if(h.startsWith('ancora-')&&BY[h.slice(7)])ANCORA=BY[h.slice(7)].id}
  applyEgo();initEgo();}
  else{
  // Pessoa associada e âncora do utilizador (membros/familias no Supabase, definidas na Gestão; Tiago 13/12): já não há escolhas guardadas no browser
  try{['arv-ego','arv-ancora'].forEach(k=>localStorage.removeItem(k))}catch(e){}
  {const a=BY[CTX.pessoa];if(a)EGO=a.id}
  ANC0=BY[CTX.ancora]?BY[CTX.ancora].id:null;ANCORA=ANC0!==null&&ANC0!==EGO?ANC0:null;
  /* âncora escolhida por cada utilizador (Tiago 17/12: todos podem mudar a âncora): guardada só no browser, por email; não muda a da família */
  try{const a=JSON.parse(localStorage.getItem(ancKey()));if(a!==null&&BY[a])ANCORA=BY[a].id}catch(e){}
  {const h=location.hash.slice(1);if(h.startsWith('ancora-')&&BY[h.slice(7)])ANCORA=BY[h.slice(7)].id}
  if(!location.hash)history.replaceState(null,'','#arvore');
  applyEgo();CUR=ancA();}   // webapp: abre centrada na âncora guardada, como o artifact (30/11)
  try{const s=JSON.parse(localStorage.getItem('arv-filtros')||'{}');for(const k in s){const el=$('#'+k);if(el){el.type==='checkbox'?el.checked=s[k]:el.value=s[k]}}}catch(e){}
  for(const id of INT?['q','fnot','fest','fcat','framo','fgen']:['q','fnot','fcat','framo','fgen'])$('#'+id).addEventListener('input',list);
  window.addEventListener('hashchange',route);
  list();route();if(INT)initDb();
}
let RELIVE=null;
function relive(){clearTimeout(RELIVE);RELIVE=setTimeout(()=>{
  D=structuredClone(D0);prep();if(!BY[EGO])EGO=ROOT0;if(ANCORA!==null&&!BY[ANCORA])ANCORA=null;applyEgo();renderHead();list();route();if(INT)refreshTabs();
},60)}
// notáveis que aparecem na árvore da pessoa âncora segundo as regras de âmbito, calculadas só a partir dela (Tiago 05/12)
let NOTSC=null;const notScope=()=>{const a=ancA();if(!NOTSC||NOTSC.a!==a||NOTSC.d!==D)NOTSC={a,d:D,why:anchorCalc(a,true).why};return NOTSC.why};
/* datas na lista (Tiago 13/12): nascimento – morte; só uma → «n. …» ou «† …» */
const datasCurtas=p=>p.nb&&p.nm?`${p.nb} – ${p.nm}`:p.nb?`n. ${p.nb}`:p.nm?`† ${p.nm}`:'sem datas';
/* lista (Tiago 18/12): sem pesquisa, TODAS as pessoas, das mais próximas da âncora da família para as mais afastadas (passos na árvore:
   pais, filhos, cônjuges), em lotes de 10 («Mostrar mais», e sozinho ao chegar ao fim). Com pesquisa, o mesmo lote e a distância desempata. */
const famA=()=>INT?ROOT0:(ANC0!==null?ANC0:EGO);
let DISTC=null;
function distFam(){const a=famA();if(DISTC&&DISTC.a===a&&DISTC.d===D)return DISTC.m;
  const m=new Map([[a,0]]);let fr=[a];
  while(fr.length){const nx=[];for(const i of fr){const d=m.get(i)+1;for(const j of [...kPa(i),...kFl(i),...kCj(i),...(BY[i]?.fm||[]).map(x=>x.c).filter(kOk)])if(!m.has(j)){m.set(j,d);nx.push(j)}}fr=nx}
  DISTC={a,d:D,m};return m}
let NVIS=10,LLAST=[],LNT=false,LOBS=null;
function list(mais){
  if(mais!==true)NVIS=10;
  const q=nrm($('#q').value.trim()), nt=$('#fnot').checked, ca=$('#fcat').value, ra=$('#framo').value, ge=$('#fgen').value;
  const pe=false, sl=false,   /* «Só com pendentes» e «Só fonte local» saíram (Tiago 18/12) */
        es=INT?$('#fest').value:'';
  try{localStorage.setItem('arv-filtros',JSON.stringify(INT?{fnot:nt,fest:es,fcat:ca,framo:ra,fgen:ge}:{fnot:nt,fcat:ca,framo:ra,fgen:ge}))}catch(e){}
  const terms=q.split(/\s+/).filter(Boolean);
  const DI=distFam(),dist=p=>DI.has(p.id)?DI.get(p.id):1e9;
  let L=D.pessoas.filter(p=>(!terms.length||terms.every(t=>p._s.includes(t)))&&(!nt||(notavelTxt(p)&&!p.del&&notScope().has(p.id)))&&(!sl||p.sl>0)&&(!pe||pend(p)>0)&&(!es||(p.cnt[es]||0)>0)&&(!ca||p.c===ca)&&(!ra||p.r.includes(ra))&&(ge===''||String(p.g)===ge));
  L.sort((a,b)=>(a.del?1:0)-(b.del?1:0)||dist(a)-dist(b)||a.n.localeCompare(b.n,'pt'));
  if(pe||es)L.sort((a,b)=>pend(b)-pend(a));
  else if(terms.length){
    // palavras inteiras primeiro (ex.: «rei» encontra o prefixo «Rei» antes de «Ferreira»)
    const sc=p=>{const W=p._s.split(/[^a-z0-9.º]+/);return terms.reduce((n,t)=>n+(W.includes(t)?2:W.some(w=>w.startsWith(t))?1:0),0)};
    L=L.map(p=>[sc(p),p]).sort((a,b)=>b[0]-a[0]).map(x=>x[1]);
  }
  LLAST=L;LNT=nt;
  $('#count').textContent=`${L.length} pessoas${terms.length||nt||ca||ra||ge!==''||es?'':' · das mais próximas da âncora para as mais afastadas'}`;
  listRows();
}
function listRows(){
  const L=LLAST,nt=LNT,n=Math.min(NVIS,L.length);
  $('#list').innerHTML=L.slice(0,n).map(p=>`<button class="row" role="listitem" data-id="${esc(p.id)}" ${CUR===p.id?'aria-current="true"':''}><span class="nm" title="${esc(p.n)}"><span class="nmt">${p.del?`<s class="del">${esc(p.n)}</s>`:esc(p.n)}</span><span class="rl">${esc(datasCurtas(p))}</span><span class="rl">${esc(nt?notavelTxt(p):p.pr)} · ${esc(p.id)}</span></span><span class="dots">${PEND.filter(k=>p.cnt[k]).map(k=>`<i class="dot d-${k}" title="${p.cnt[k]} ${LBL[k]}"></i>`).join('')}</span></button>`).join('');
  $('#list').insertAdjacentHTML('beforeend',n<L.length?`<button type="button" class="lmais" id="lmais">Mostrar mais ${Math.min(10,L.length-n)} <span>(${n} de ${L.length})</span></button>`:'');
  /* tocar numa pessoa da Pesquisa também muda a âncora para ela (Tiago 18/12), como o botão «Árvore» da ficha; a ficha abre como antes */
  $('#list').querySelectorAll('.row').forEach(b=>b.onclick=()=>{const q=BY[b.dataset.id];if(!q)return go(b.dataset.id);if(ancA()!==q.id){CUR=q.id;setAnchor(q.id,true);toast(`Árvore centrada em ${nomeCurto(q)}`)}go(q.id)});
  const m=$('#lmais');if(m){m.onclick=()=>{NVIS+=10;listRows()};
    if(window.IntersectionObserver){if(LOBS)LOBS.disconnect();LOBS=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){LOBS.disconnect();NVIS+=10;listRows()}},{root:null,rootMargin:'0px 0px 200px 0px'});LOBS.observe(m)}}
}
function go(id){location.hash='p'+hk(id)}
function route(){
  const h=location.hash.slice(1);
  document.body.classList.toggle('vgestao',h==='gestao');   /* na Gestão saem a pesquisa e os notáveis (Tiago 13/12) */
  document.querySelectorAll('.tab').forEach(t=>t.setAttribute('aria-selected',(t.dataset.h||'')===tabOf(h)));
  if(h==='arvore')return renderTree();
  if(INT){
  if(h==='tiago')return queue('por_decidir','À espera do Tiago','Só informativo: o Tiago decide agora na webapp (tiagomota23.github.io/arvore-familia). O Arquiteto regista a resposta com decide.py.');
  if(h==='validar')return queue('por_validar','Por validar','Material das pesquisas (staging) que o Arquiteto ainda não validou.');
  if(h==='operador')return operador();
  if(h==='decisoes'||h.startsWith('decisoes-'))return decisoes(h.slice(9));}
  else{
  if(['tiago','validar','operador'].includes(h)||(!GESTOR&&h==='gestao')){location.hash='arvore';return}
  if(h==='gestao')return window.APP.gestao($('#main'));}
  if(h.startsWith('ancora-')){const a=BY[h.slice(7)];if(a&&ANCORA!==a.id)setAnchor(a.id,true);return renderTree()}
  const p=h.startsWith('p')?BY[h.slice(1)]:null;
  show(p||BY[CUR]||BY[EGO]);
}
function pl(id,extra){const p=BY[id];if(!p)return '';return `<button class="pl${p.del?' del':''}" data-id="${esc(id)}"><span title="${esc(p.n)}">${esc(nomeCurto(p))}${p.nc?' <span class="pill s-info">nome por confirmar</span>':''}</span><small>${esc(p.pr)}${extra?' · '+extra:''}</small></button>`}
// bloco «Família» com o código de cores da árvore (Tiago 30/11): nível da própria pessoa + ✓ da ligação (verde = assento, âmbar = nobiliário)
const ligPa=(ch,pa)=>{const c=BY[ch],k=String(BY[pa]?.id??pa);if(!c)return null;const o=c.ok_pais?.[k];if(o)return {ok:o};const n=c.nob_pais?.[k];return n?{nob:n}:null};
function plk(id,extra,lig){const p=BY[id];if(!p)return '';
  const lk=p.ok_assento?` lk-${p.ok_assento}`:p.nob_ref?' lk-nob':'',anc=p.id===ancA()?' lk-anc':'';
  const tt=p.ok_assento?(p.ok_assento==='pleno'?'Confirmado por assento — ':'Citado num assento — ')+(p.ok_ref||''):p.nob_ref?'Nobiliário publicado — '+p.nob_ref:'';
  const lg=lig?`<span class="lig${lig.ok?'':' nob'}" title="${esc((lig.ok?'Ligação confirmada por assento — ':'Ligação em nobiliário publicado — ')+(lig.ok||lig.nob))}">✓</span>`:'';
  return `<button class="pl${p.del?' del':''}${lk}${anc}" data-id="${esc(id)}"${tt?` title="${esc(tt)}"`:''}><span title="${esc(p.n)}">${esc(nomeCurto(p))}${p.nc?' <span class="pill s-info">nome por confirmar</span>':''}</span><small>${esc(p.pr)}${extra?' · '+extra:''}</small>${lg}</button>`}
function bindPl(root){root.querySelectorAll('.pl').forEach(b=>b.onclick=()=>go(b.dataset.id))}
const estimado=f=>{const L=f.fx||[];if(!/^\s*(c\.|ca\.|antes|depois|entre)/i.test(f.data||'')||!L.length||L.some(x=>!naoFonte(x)))return '';const d=L.find(x=>/^\s*dedução/i.test(x.titulo||''));if(!d)return '';
  let t=String(d.titulo).replace(/^\s*dedução( a partir das datas da família)?\s*[:\-–]?\s*/i,'').replace(/\(([^)]*(_m\d+|\bm\d{3,4}\b|\bD\d{4}\b|lote|por_gravar)[^)]*)\)/gi,'').replace(/\bD\d{4,5}\b|\blote\s*\w+|por_gravar\S*|coer[eê]ncia( da árvore)?|Arquiteto|Decidor|Operador/gi,'').replace(/\s{2,}/g,' ').replace(/\s+([;,.])/g,'$1').trim().replace(/[;:,\s]+$/,'');
  return /[A-Za-zÀ-ú]{3,}/.test(t)&&t.length>=8?t:''};
function fbox(f,sub){
  const k=[];
  const txt=f.valor||(/aprovado pelo Tiago|^Correção proposta/.test(f.desc||'')?'':f.desc);   /* sem valor, a descrição é o texto do facto (Tiago 13/12) */
  if(txt)k.push(`<div>${comLigas(textoFacto(f,txt))}</div>`);
  k.push(`<div class="when">${esc(f.data||'sem data')}${f.local?' · '+esc(f.local):''}${f.morada?' · '+esc(f.morada):''}</div>`);
  {const e=estimado(f);if(e)k.push(`<div class="estim muted"><i>estimado: ${esc(e)}</i></div>`)}   /* dedução real: não é fonte; explica o «c.»/«antes de» (Arquiteto 18/12, §32) */
  for(const [a,b] of [['padrinhos','Padrinhos'],['celebrante','Celebrante'],['testemunhas','Testemunhas'],['causa','Causa']]) if(f[a])k.push(`<div class="kv"><b>${b}:</b> ${esc(f[a])}</div>`);
  if(f.cotas)k.push(`<div class="kv"><b>Cota:</b> <span class="mono">${esc(f.cotas.join(', '))}</span>${f.imagens_assento?` <span class="mono">img. ${esc(f.imagens_assento.join(', '))}</span>`:''}</div>`);
  /* havendo fonte oficial, as fontes locais das pastas Mota/Albuquerque não se mostram; fica só a imagem do próprio assento (Tiago 18/12) */
  const ofc=!!(f.fr&&f.fr.assento)||(f.fx||[]).some(x=>!naoFonte(x)&&fxOficial(x));
  const FL=(f.fl||[]).filter(r=>!ofc||/—\s*\**Assento\b/.test(r.ti||''));
  if(f.fr){const r=f.fr,a=[];if(r.assento)a.push('assento');if(r.local.length&&(!ofc||FL.length))a.push('fonte local '+r.local.join(', '));
    if(a.length||f.sl)k.push(`<div class="kv">${a.length?`<b>Fontes:</b> ${esc(a.join(' · '))}`:''}${f.sl?' '+slPill(f.fl):''}</div>`)}
  for(const r of FL)k.push(`<div class="kv fl"><b class="mono">${esc(r.c)}</b>${r.pg?' '+esc(r.pg):''}${r.ti?` <span class="muted">— ${esc(r.ti)}</span>`:''}${r.ged?' <span class="muted">(citação no MyHeritage)</span>':''}${r.t?`<div class="muted">${esc(r.t)}</div>`:''}</div>`);
  if(f.cit)k.push(`<div class="kv"><b>${esc(f.cit)}</b></div>`);
  const det=[];
  if(f.valor&&f.desc&&!mesmoTexto(f.desc,f.valor)&&corpo(f,f.desc))det.push(`<div class="box">${comLigas(textoFacto(f,f.desc))}</div>`);
  if(f.anot)for(const a of f.anot) if(!mesmoTexto(a.t,f.desc)&&!mesmoTexto(a.t,f.valor)) det.push(`<div class="item">${pill(a.s)}<div>${esc(a.t)} <span class="mono muted">${escOrig(a.o)}</span></div></div>`);
  const ff=(f.fontes||[]).filter(t=>!naoFonte({titulo:t}));
  if(ff.length)det.push(`<div class="kv"><b>Fontes:</b><ul>${ff.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></div>`);
  k.push(fxList(f));
  if(det.length)k.push(`<details><summary>Descrição, fontes e anotações</summary><div class="items">${det.join('')}</div></details>`);
  const lab=sub===undefined?f.tipo:sub;
  if(INT&&f.substitui)k.push(`<div class="kv"><b>Substitui no MH:</b> ${esc(f.substitui)}</div>`);
  if(INT&&f.hist&&f.hist.length)k.push(`<div class="kv"><b>Antes (MH):</b> ${esc(f.hist.join(' → '))}</div>`);
  return `<div class="fact${lab?'':' nt'}"${f.item_id?` data-iid="${esc(f.item_id)}"`:''}>${lab?`<div class="ft${f.ok_assento?' ok':''}"${f.ok_assento?` title="${esc('Confirmado por assento — '+f.ok_assento)}"`:''}>${esc(lab)}</div>`:''}<div class="fd">${k.join('')}</div><div>${pill(f.estado_mh)}</div></div>`;
}
function fgroups(fs){
  if(!fs.length)return '<span class="muted">Sem factos.</span>';
  const G=new Map();for(const f of fs){const g=f._g||f.tipo||'Outro';if(!G.has(g))G.set(g,[]);G.get(g).push(f)}
  /* ordem cronológica (Tiago 18/12): os grupos pela data mais antiga; um grupo sem data fica logo a seguir ao grupo que o precedia
     na ordem habitual (sepultamento a seguir à morte); dentro de cada grupo, os factos por data, os sem data no fim */
  const dk=f=>{const s=String(f.data||''),m=/(\d{1,2})\/(\d{1,2})\/(\d{3,4})/.exec(s);if(m)return +m[3]*1e4+ +m[2]*100+ +m[1];
    const y=/(\d{1,2})\/(\d{3,4})/.exec(s);if(y)return +y[2]*1e4+ +y[1]*100;const a=anoDe(s);return a==null?null:a*1e4+(/antes|ant\./i.test(s)?-1:/depois/i.test(s)?9999:5000)};
  let prev=-Infinity,ix=0;const GS=[...G].map(([g,L])=>{L=[...L].sort((x,y)=>(dk(x)??Infinity)-(dk(y)??Infinity));const ds=L.map(dk).filter(v=>v!=null);
    const k=ds.length?Math.min(...ds):prev;if(ds.length)prev=k;return {g,L,k,i:ix++}}).sort((a,b)=>a.k-b.k||a.i-b.i);
  const out=[];
  for(const {g,L} of GS){
    const key='fg:'+g, closed=key in CLOSED?CLOSED[key]:false;
    const cnt={};for(const f of L)if(f.estado_mh&&!SEM_PILL.has(f.estado_mh))cnt[f.estado_mh]=(cnt[f.estado_mh]||0)+1;
    const pp=Object.entries(cnt).map(([k,n])=>`<span class="pill s-${k}">${n} ${LBL[k]||k}</span>`).join('');
    const okg=L.find(f=>f.ok_assento);
    out.push(`<details class="fg" data-k="${esc(key)}" ${closed?'':'open'}><summary${okg?` class="ok" title="${esc('Confirmado por assento — '+okg.ok_assento)}"`:''}>${esc(g)} <span class="n">${L.length}</span>${pp}</summary><div class="facts">${L.map(f=>fbox(f,f._sub||'')).join('')}</div></details>`);
  }
  return `<div class="fgbar"><button class="linkbtn" data-fg="1">Abrir todos</button><button class="linkbtn" data-fg="0">Fechar todos</button></div><div class="oklg"><span><i class="ll"></i>título a verde ✓ = facto confirmado por assento (com imagem)</span></div>`+out.join('');
}
function bindFg(root){
  root.querySelectorAll('details.fg').forEach(d=>d.addEventListener('toggle',()=>{CLOSED[d.dataset.k]=!d.open;try{localStorage.setItem('arv-fechadas',JSON.stringify(CLOSED))}catch(e){}}));
  root.querySelectorAll('[data-fg]').forEach(b=>b.addEventListener('click',()=>{const o=b.dataset.fg==='1';root.querySelectorAll('details.fg').forEach(d=>d.open=o)}));
}
function curto(n){const w=String(n||'').replace(/^D\.\s+/,'').replace(/\(.*?\)/g,'').trim().split(/\s+/);return w.length>1?w[0]+' '+w[w.length-1]:(w[0]||'')}
const LTYP={'pai':'par','mãe':'par','filho':'fil','filha':'fil','irmão':'ir','irmã':'ir','tio':'tio','tia':'tio','sobrinho':'sob','sobrinha':'sob','primo':'prim','prima':'prim','tio-avô':'tioavo','tia-avó':'tioavo','sobrinho-neto':'sobneto','sobrinha-neta':'sobneto','marido':'cj','mulher':'cj'};
const LFWD={par:['pai','mãe'],fil:['filho','filha'],ir:['irmão','irmã'],tio:['tio','tia'],sob:['sobrinho','sobrinha'],prim:['primo','prima'],tioavo:['tio-avô','tia-avó'],sobneto:['sobrinho-neto','sobrinha-neta'],cj:['marido','mulher']};
const LREL={tio:['tio','tia'],par:['pai','mãe'],fil:['filho','filha'],ir:['irmão','irmã'],prim:['primo','prima'],sob:['sobrinho','sobrinha'],tioavo:['tio-avô','tia-avó'],sobneto:['sobrinho-neto','sobrinha-neta'],cj:['marido','mulher']};
const relOf=(t,id)=>(LREL[t]||['',''])[BY[id]?.s==='F'?1:0];
const paOf=id=>BY[id]?.pa||[];
const isSib=(x,y)=>x!==y&&paOf(x).some(g=>paOf(y).includes(g));
// abre um nível de uma ligação abreviada (primo, sobrinho, irmão) na linha (ordem: do Tiago para a pessoa)
// seta curta (irmão, sobrinho, tio, primo) a verde quando TODOS os passos que ela resume são pai/mãe→filho confirmados por assento (Tiago 04/12)
function edgeOk(ln,e,d=0){
  const a=BY[ln[e-1][0]],b=BY[ln[e][0]],t=LTYP[ln[e][1]];if(!a||!b)return false;
  if(t==='fil')return !!b.ok_pais?.[String(a.id)];
  if(t==='par')return !!a.ok_pais?.[String(b.id)];
  if(d>4||!['ir','sob','prim','tio','tioavo','sobneto'].includes(t))return false;
  const nl=expandLn(ln,e);if(!nl)return false;
  for(let j=e;j<=e+nl.length-ln.length;j++)if(!edgeOk(nl,j,d+1))return false;
  return true}
function expandLn(ln,e){
  const a=ln[e-1][0], b=ln[e][0], t=LTYP[ln[e][1]]; let ins=null;
  if(t==='ir'){const g=paOf(b).find(g=>paOf(a).includes(g));if(g!==undefined)ins=[[g,relOf('par',g)],[b,relOf('fil',b)]]}
  else if(t==='sob'){const S=paOf(b).find(x=>isSib(x,a));if(S!==undefined)ins=[[S,relOf('ir',S)],[b,relOf('fil',b)]]}
  else if(t==='tio'){const P=paOf(a).find(x=>isSib(x,b));if(P!==undefined)ins=[[P,relOf('par',P)],[b,relOf('ir',b)]]}
  else if(t==='tioavo'){outer:for(const P of paOf(a))for(const G of paOf(P))if(isSib(G,b)){ins=[[P,relOf('par',P)],[G,relOf('par',G)],[b,relOf('ir',b)]];break outer}}
  else if(t==='sobneto'){outer:for(const F of paOf(b))for(const S of paOf(F))if(isSib(S,a)){ins=[[S,relOf('ir',S)],[F,relOf('fil',F)],[b,relOf('fil',b)]];break outer}}
  else if(t==='prim'){for(const U of paOf(b)){const P=paOf(a).find(x=>isSib(U,x));if(P!==undefined){ins=[[P,relOf('par',P)],[U,relOf('ir',U)],[b,relOf('fil',b)]];break}}}
  return ins?[...ln.slice(0,e),...ins,...ln.slice(e+1)]:null;
}

// ---------- «Pessoa base»: parentesco, geração e linha calculados a partir de qualquer pessoa (porta de build.py: kinship/lineage)
const egoNome=()=>{const p=BY[EGO];if(!p)return 'Tiago';const w=String(p.n0||p.n).replace(/\(.*?\)/g,'').trim().split(/\s+/);return w[0]+(w.length>1?' '+w[w.length-1]:'')};
const oa=(sx,m,f)=>sx==='F'?f:m;
/* «marido»/«mulher» em vez de «cônjuge», conforme o sexo de quem leva o rótulo; sem sexo conhecido ou em listas mistas fica o neutro (Tiago 29/12).
   Os dados e as transcrições não mudam: é só na apresentação. conjTxt = porta de build.py conj_txt (o âmbito por dentro continua «cônjuge de …»). */
const conj=sx=>sx==='M'?'marido':sx==='F'?'mulher':'cônjuge';
const cap1=t=>t.charAt(0).toUpperCase()+t.slice(1);
const cjSx=L=>{const s=[...new Set((L||[]).map(i=>BY[i]?.s||''))];return s.length===1?s[0]:''};
const conjN=(L,n=(L||[]).length)=>{const x=cjSx(L);return conj(x)==='mulher'?(n>1?'mulheres':'mulher'):conj(x)+(n>1?'s':'')};
function conjTxt(t,sx){const c=conj(sx);if(c==='cônjuge'||!String(t||'').includes('cônjuge'))return t;
  if(t==='outro cônjuge de cônjuge')return c==='marido'?'outro marido da mulher':'outra mulher do marido';
  return t.replace('2.º cônjuge',c==='marido'?'2.º marido':'2.ª mulher').replace('cônjuge de ',c+' de ')}
// campo, papel ou rótulo «cônjuge» vindo dos dados (só a palavra no início, ou depois de «— »)
const conjRot=(t,sx)=>String(t||'').replace(/(^|— )([Cc])ônjuge(?![\p{L}])/gu,(m,a,c)=>a+(c==='C'?cap1(conj(sx)):conj(sx)));
function klabel(a,b,sx,half,ssx){
  if(a===0&&b===0)return 'o próprio';
  if(a===0)return ({1:oa(sx,'filho','filha'),2:oa(sx,'neto','neta'),3:oa(sx,'bisneto','bisneta'),4:oa(sx,'trineto','trineta')})[b]||`descendente (${b} gerações)`;
  if(b===0)return ({1:oa(sx,'pai','mãe'),2:oa(sx,'avô','avó'),3:oa(sx,'bisavô','bisavó'),4:oa(sx,'trisavô','trisavó'),5:oa(sx,'tetravô','tetravó'),6:oa(sx,'pentavô','pentavó')})[a]||`${oa(sx,'antepassado','antepassada')} G${a}`;
  if(a===1&&b===1)return (half?'meio-':'')+oa(sx,'irmão','irmã');
  if(a===1)return ({2:oa(sx,'sobrinho','sobrinha'),3:oa(sx,'sobrinho-neto','sobrinha-neta'),4:oa(sx,'sobrinho-bisneto','sobrinha-bisneta')})[b]||`${oa(sx,'sobrinho','sobrinha')} (${b-1} gerações abaixo)`;
  if(b===1){const t=oa(sx,'tio','tia');return ({2:t,3:`${t}-${oa(sx,'avô','avó')}`,4:`${t}-${oa(sx,'bisavô','bisavó')}`,5:`${t}-${oa(sx,'trisavô','trisavó')}`})[a]||`${oa(sx,'irmão','irmã')} de antepassado G${a-1}`}
  const k=Math.min(a,b)-1, rm=Math.abs(a-b);
  if(b===2&&a>=4)return `${oa(sx,'filho','filha')} de ${ssx?oa(ssx,'irmão','irmã'):'irmão/irmã'} de antepassado G${a-1}`;
  const base=oa(sx,'primo','prima')+(k===1&&sx!=='F'?' direito':(k===1?' direita':` em ${k+1}.º grau`));
  return base+(rm?`, ${rm} ${rm===1?'geração':'gerações'} ${a>b?'acima':'abaixo'}`:'');
}
const kOk=x=>BY[x]&&!BY[x].del;  // pessoas «a apagar no MH» ficam fora do parentesco
const kPa=i=>(BY[i]?.pa||[]).filter(kOk), kFl=i=>(BY[i]?.fl||[]).filter(kOk), kCj=i=>(BY[i]?.cj||[]).filter(x=>kOk(x)&&x!==i);
function kGen(r,nb){const g=new Map([[r,0]]),st=[r];while(st.length){const i=st.pop();for(const p of nb(i))if(!g.has(p)||g.get(p)>g.get(i)+1){g.set(p,g.get(i)+1);st.push(p)}}return g}
function kBlood(root){const A=kGen(root,kPa),res=new Map();for(const [anc,a] of A)for(const [d,b] of kGen(anc,kFl)){const o=res.get(d);if(!o||a+b<o[0]+o[1])res.set(d,[a,b,anc])}return res}
function egoKin(ego){
  const out=new Map(), B=kBlood(ego);
  for(const [i,[a,b,anc]] of B){
    const sx=BY[i].s||''; let half=false, ssx='';
    if(a===1&&b===1)half=kPa(i).filter(x=>kPa(ego).includes(x)).length===1;
    if(b===2){const via=kPa(i).find(x=>kPa(x).includes(anc));ssx=via!==undefined?(BY[via].s||''):''}
    out.set(i,{pr:klabel(a,b,sx,half,ssx),g:a-b});
  }
  // família de sangue do(s) cônjuge(s) da pessoa base
  for(const sp of kCj(ego)){const nm=egoNome();for(const [i,[a,b]] of kBlood(sp)){if(out.has(i))continue;const sx=BY[i].s||'';
    out.set(i,{pr:(a===1&&b===0)?oa(sx,'sogro','sogra'):(a===0&&b===0)?conj(sx):`${klabel(a,b,sx)} ${oa(BY[sp].s,'do','da')} ${conj(BY[sp].s)} (${curto(BY[sp].n)})`,g:a-b})}}
  // afinidade: cônjuges de pessoas já rotuladas
  for(const p of D.pessoas){if(out.has(p.id))continue;for(const s of kCj(p.id)){const q=out.get(s);if(q&&q.pr){out.set(p.id,{pr:q.pr==='o próprio'?conj(p.s):`${conj(p.s)} ${oa(BY[s].s,'do','da')} ${q.pr} ${curto(BY[s].n)}`,g:q.g,af:1});break}}}
  // protegido/a (relação «outros», Tiago 30/11): «protegido dos pais», «protegida dos avós», ou «protegido de X (pai) e Y (…)»
  {const PL={'pai':'pais','mãe':'pais','avô':'avós','avó':'avós','bisavô':'bisavós','bisavó':'bisavós','tio':'tios','tia':'tios','sogro':'sogros','sogra':'sogros'};
   for(const p of D.pessoas){if(out.has(p.id)||!p.ro)continue;const rs=p.ro.filter(r=>/ de$/.test(r.rel));if(!rs.length)continue;const role=rs[0].rel.replace(/ de$/,''),prs=rs.map(r=>out.get(r.id)?.pr||'');
     const pl=[...new Set(prs.map(x=>PL[(x.split(' ')[0])]||''))];let t;
     if(prs.length===2&&pl.length===1&&pl[0])t=`${role} dos ${pl[0]}${/ (paterno|paterna|materno|materna)/.test(prs[0])?' '+(/patern/.test(prs[0])?'paternos':'maternos'):''}`;
     else if(prs.length&&prs.every(x=>/^(o próprio|a própria|marido|mulher|cônjuge)$/.test(x)))t=`${role} do casal`;
     else t=`${role} de ${rs.map((r,i)=>curto(BY[r.id]?.n||'')+(prs[i]?` (${prs[i]})`:'')).join(' e ')}`;
     out.set(p.id,{pr:t,g:null,ro:1})}}
  // (em empate a linha prefere pais/filhos às ligações abreviadas)
  // ligação indireta: pessoa rotulada mais próxima (pais/filhos/cônjuges), por BFS a partir de todas as rotuladas
  const seen=new Map();let fr=[];for(const [i,q] of out){if(!q.ind){seen.set(i,[i,0]);fr.push(i)}}
  while(fr.length){const nx=[];for(const x of fr){const [src,d]=seen.get(x);for(const y of [...kPa(x),...kFl(x),...kCj(x)]){if(seen.has(y))continue;seen.set(y,[src,d+1]);nx.push(y);
    if(!out.has(y)){const q=out.get(src);out.set(y,{pr:`ligado a ${BY[src].n} (${q.pr}) — ${d+1} passo(s)`,g:null,ind:1})}}}fr=nx}
  return out;
}
function egoLines(ego){
  const dist=new Map([[ego,0]]),prev=new Map(),H=[[0,0,ego]];let c=0;
  const push=x=>{H.push(x);let i=H.length-1;while(i>0){const j=(i-1)>>1;if(H[j][0]<H[i][0]||(H[j][0]===H[i][0]&&H[j][1]<=H[i][1]))break;[H[i],H[j]]=[H[j],H[i]];i=j}};
  const pop=()=>{const t=H[0],l=H.pop();if(H.length){H[0]=l;let i=0;for(;;){let m=i;const a=2*i+1,b=a+1;const lt=(p,q)=>H[p][0]<H[q][0]||(H[p][0]===H[q][0]&&H[p][1]<H[q][1]);if(a<H.length&&lt(a,m))m=a;if(b<H.length&&lt(b,m))m=b;if(m===i)break;[H[i],H[m]]=[H[m],H[i]];i=m}}return t};
  while(H.length){const [d,,i]=pop();if(d>(dist.get(i)??1e9))continue;
    const pa=kPa(i), sibs=[...new Set(pa.flatMap(kFl))].filter(x=>x!==i);
    const sobs=[...new Set(sibs.flatMap(kFl))];
    const tios=[...new Set(pa.flatMap(pp=>[...new Set(kPa(pp).flatMap(kFl))].filter(u=>u!==pp&&!pa.includes(u))))];
    const primos=[...new Set(pa.flatMap(pp=>kPa(pp).flatMap(g=>kFl(g).filter(u=>u!==pp).flatMap(kFl))))].filter(x=>x!==i&&!sibs.includes(x));
    const avs=[...new Set(pa.flatMap(kPa))],tavs=[...new Set(avs.flatMap(g=>kPa(g).flatMap(kFl)))].filter(u=>!avs.includes(u)&&u!==i),sobn=[...new Set(sobs.flatMap(kFl))].filter(x=>x!==i);
    const nb=[...pa.map(x=>[x,1,'par']),...kFl(i).map(x=>[x,1,'fil']),...sibs.map(x=>[x,1.001,'ir']),...tios.map(x=>[x,1.002,'tio']),...primos.map(x=>[x,1.003,'prim']),...sobs.map(x=>[x,1.002,'sob']),...tavs.map(x=>[x,1.004,'tioavo']),...sobn.map(x=>[x,1.004,'sobneto']),...kCj(i).map(x=>[x,1.5,'cj'])];
    for(const [n,w,r] of nb){const nd=d+w;if(nd<(dist.get(n)??1e9)){dist.set(n,nd);prev.set(n,[i,r]);push([nd,++c,n])}}}
  const L=new Map();
  for(const p of D.pessoas){const i=p.id;if(!dist.has(i)){L.set(i,[]);continue}
    const path=[i];let x=i;while(prev.has(x)){x=prev.get(x)[0];path.push(x)}path.reverse();
    L.set(i,path.map((y,k)=>k===0?[y,'eu']:[y,relOf(prev.get(y)[1],y)]))}
  return L;
}
function applyEgo(){
  if(EGO===ROOT0){for(const p of D.pessoas){p.pr=p._pr0;p.g=p._g0;p.ln=p._ln0}}
  else{const K=egoKin(EGO),L=egoLines(EGO);for(const p of D.pessoas){const k=K.get(p.id);p.pr=k?k.pr:'sem ligação conhecida';p.g=k?k.g:null;p.ln=L.get(p.id)||[]}}
  applyAnchor();
  if(INT){   // artifact: escolhe-se a pessoa associada aqui (initEgo/setEgo no index.html do artifact)
  $('#home').href='#p'+hk(EGO);$('#home').title='Ir para o perfil de '+(BY[EGO]?.n||'');
  $('#egoq').value=BY[EGO]?.n||'';
  $('#egonote').innerHTML=EGO===ROOT0?'Parentescos, âmbito, geração e ramo em relação ao Tiago.':`Parentescos, linhas, âmbito, geração e ramo em relação a ${esc(egoNome())}. <button class="linkbtn" id="egoreset">Voltar ao Tiago</button>`;
  const r=$('#egoreset');if(r)r.onclick=()=>setEgo(ROOT0);return}
  /* a caixa «Pessoa associada» saiu da webapp (Tiago 18/12): a ficha própria abre no separador Pessoas e no «⚓ centrar na âncora».
     Fica só o aviso de associação por confirmar, quando é o caso. */
  const w=$('#whoami');w.innerHTML=CTX.porConfirmar&&CTX.pessoa&&BY[CTX.pessoa]?'<div class="egonote">Associação por confirmar pelo gestor.</div>':'';w.hidden=!w.innerHTML;
}

// ---------- âncora da árvore: âmbito, geração e ramo calculados a partir de uma pessoa (porta de build.py: kinship, âmbito)
const ancA=()=>ANCORA!==null?ANCORA:(INT?ROOT0:EGO);
const ancOrig=()=>INT?ROOT0:(ANC0!==null?ANC0:EGO);   // a âncora antes de qualquer escolha do utilizador (para «repor âncora original»)   // artifact: âncora por omissão = o marido do casal raiz (Tiago 13/12); webapp: a pessoa associada
// nomes próprios + último apelido (com o prefixo «D.» quando decidido)
const nomeCurto=p=>{const full=String(p.n||p.n0||'').replace(/\(.*?\)/g,'').trim(),w=full.split(/\s+/);const gv=(p.gv||w[0]||'').trim();const last=w.length>gv.split(/\s+/).length?w[w.length-1]:'';return (p.np?p.np+' ':'')+gv+(last?' '+last:'')};
const pNome=p=>{const w=String(p.n0||p.n||'').replace(/\(.*?\)/g,'').trim().split(/\s+/);return w[0]||''};
const ancNome=()=>{const p=BY[EGO];if(!p)return 'Tiago';const w=String(p.n0||p.n).replace(/\(.*?\)/g,'').trim().split(/\s+/);return (p.np?p.np+' ':'')+w[0]+(w.length>1?' '+w[w.length-1]:'')};
function tabOf(h){return h==='arvore'||h.startsWith('ancora-')?'arvore':(h==='gestao'||['tiago','validar','operador'].includes(h)?h:h.startsWith('decisoes')?'decisoes':'')}
function anchorCalc(A,solo){
  const sp=kCj(A)[0], roots=[A].concat(!solo&&sp!==undefined?[sp]:[]);   // solo: só as regras da própria pessoa, sem a família do cônjuge (lista de notáveis, Tiago 05/12)
  const gen=new Map();for(const r of roots)for(const [x,g] of kGen(r,kPa))if(!gen.has(x)||gen.get(x)>g)gen.set(x,g);
  const why=new Map(),add=(i,w)=>{if(!why.has(i))why.set(i,w)};
  const st=[...gen].filter(([,g])=>g===3).map(([i])=>i),desc=new Set();
  const cjd=[];while(st.length){const i=st.pop();if(desc.has(i))continue;desc.add(i);for(const s of kCj(i)){cjd.push(s);st.push(...kFl(s))}st.push(...kFl(i))}
  for(const i of desc)add(i,'descendente dos bisavós');for(const s of cjd)add(s,'cônjuge de descendente dos bisavós');   // descendente ganha a cônjuge (Tiago 05/12)
  for(const [i,w] of [...why])if(w==='cônjuge de descendente dos bisavós')for(const s2 of kCj(i))add(s2,'outro cônjuge de cônjuge');
  for(const [i,g] of gen)add(i,`antepassado G${g}`);
  for(const [a,g] of gen){if(g<3)continue;
    for(const s of kCj(a))if(!gen.has(s))add(s,'2.º cônjuge de antepassado');
    const sibs=new Set(kPa(a).flatMap(kFl));sibs.delete(a);
    for(const s of sibs){if(gen.has(s))continue;add(s,'irmão de antepassado');for(const c of kCj(s))add(c,'cônjuge de irmão de antepassado');for(const c of kFl(s))add(c,'filho de irmão de antepassado')}}
  // ramos: avós de cada raiz
  const ramos=new Map();
  for(const r of roots)for(const [gp,g] of kGen(r,kPa))if(g===2){const w=String(BY[gp].n0||BY[gp].n).trim().split(/\s+/);const lab=`${w[w.length-1]} (${w[0]}) — ${pNome(BY[r])}`;
    for(const x of kGen(gp,kPa).keys()){if(!ramos.has(x))ramos.set(x,new Set());ramos.get(x).add(lab)}}
  const out=new Map();
  for(const [ri,r] of roots.entries())for(const [i,[a,b,anc]] of kBlood(r)){if(out.has(i))continue;
    out.set(i,{g:a-b,r:a>=2?[...(ramos.get(anc)||[])].sort():[ri===0?'família próxima':`família próxima (${pNome(BY[r])})`]})}
  for(const p of D.pessoas){if(out.has(p.id))continue;for(const s of kCj(p.id)){const q=out.get(s);if(q&&!q.af){out.set(p.id,{g:q.g,r:q.r,af:1});break}}}
  let fr=[...out.keys()];const seen=new Set(fr);
  while(fr.length){const nx=[];for(const x of fr)for(const y of [...kPa(x),...kFl(x),...kCj(x)]){if(seen.has(y))continue;seen.add(y);nx.push(y);if(!out.has(y))out.set(y,{g:null,r:out.get(x).r})}fr=nx}
  return {why,gen,out};
}
function applyAnchor(){
  const A=EGO;   // a base, não a âncora da árvore (Tiago, 22/11)
  if(A===ROOT0){for(const p of D.pessoas){p.c=p._c0;p.r=p._r0;p.g=p._g0}}
  else{const {why,gen,out}=anchorCalc(A);
    for(const p of D.pessoas){if(p.del){p.c=p.del.estado_mh==='no_mh'?'apagada no MH':'a apagar no MH';p.r=[];p.g=null;p.an=false;continue}const o=out.get(p.id);p.c=conjTxt(why.get(p.id),p.s)||'fora das regras (a partir da pessoa associada)';p.r=o?o.r:[];p.g=o?o.g:null;p.an=gen.has(p.id)&&gen.get(p.id)>0}}
  const sel=(id,vals,lbl,first)=>{const el=$('#'+id),cur=el.value;el.innerHTML=`<option value="">${first}</option>`+vals.map(v=>`<option value="${esc(v)}">${esc(lbl(v))}</option>`).join('');if([...el.options].some(o=>o.value===cur))el.value=cur};
  sel('fgen',[...new Set(D.pessoas.map(p=>p.g).filter(g=>g!==null&&g!==undefined))].sort((a,b)=>b-a),g=>'Geração '+genLbl(g),'Todas as gerações');
  sel('fcat',[...new Set(D.pessoas.map(p=>p.c))].sort(),c=>c,'Todo o âmbito');
  sel('framo',[...new Set(D.pessoas.flatMap(p=>p.r))].sort(),c=>c,'Todos os ramos');
  // título: o nome do casal raiz do utilizador (Gestão, Tiago 13/12); sem casal raiz, Família de <pessoa associada> (e cônjuge)
  let t='Família de Tiago e Catarina';
  if(INT)t='Família de Catarina e Tiago Mota';   // artifact: título fixo (Tiago 13/12)
  else if(CTX.titulo)t=CTX.titulo;
  else if(A!==ROOT0){const p=BY[A],sp=kCj(A)[0];t='Família de '+(sp!==undefined?`${nomeCurto(p)} e ${nomeCurto(BY[sp])}`:nomeCurto(p))}
  $('#titulo').textContent=t;document.title=t;{const m=document.querySelector('meta[name="apple-mobile-web-app-title"]');if(m)m.content=t}
  const bar=$('#ancbar');bar.hidden=true;   /* caixa verde «Árvore centrada… repor» saiu (Tiago 18/12): na árvore fica o link «repor âncora original» */
}
function setAnchor(id,fromHash){
  if(INT){ANCORA=id;try{id===null?localStorage.removeItem('arv-ancora'):localStorage.setItem('arv-ancora',JSON.stringify(id))}catch(e){}}
  else{ANCORA=id===null?(ANC0!==null&&ANC0!==EGO?ANC0:null):id;   // webapp: qualquer utilizador; guarda-se só para ele, neste browser; a âncora da família muda-se na Gestão
  try{id===null?localStorage.removeItem(ancKey()):localStorage.setItem(ancKey(),JSON.stringify(id))}catch(e){}}
  applyEgo();list();
  if(fromHash)return;
  if(location.hash.startsWith('#ancora-'))location.hash='arvore';else route();
}
// artifact: «O meu perfil» também reancora a árvore em quem sou eu; se já se está na árvore, fica-se nela (Tiago, 22/11)
if(INT)document.addEventListener('click',e=>{const h=e.target.closest('#home');if(!h)return;
  if(location.hash==='#arvore'){e.preventDefault();setAnchor(null)}else if(ANCORA!==null)setAnchor(null,true)});
// só fonte local: quando a fonte local é a imagem do próprio assento, é fonte primária
const slImg=fl=>(fl||[]).some(x=>/—\s*\**Assento\b/.test(x.ti||''));
const slPill=fl=>`<span class="pill s-local">só fonte local${slImg(fl)?' · imagem do assento':''}</span>`;
// transcrições: põe a negrito o nome da pessoa da ficha e o que o assento diz logo a seguir (profissão, naturalidade…)
const NSTOP=new Set(['de','da','do','das','dos','e']);
const NCOMUM=new Set(['maria','jose','joao','antonio','manuel','ana','francisco','joaquim','joana','catarina','isabel','domingos','pedro','luis','luiz']);
// grafia antiga e abreviaturas dos assentos: «M.el», «Roiz», «Izabel», «Catherina», «Manoel»… comparam como o nome atual
const NABR={mel:'manuel',mo:'manuel',manoel:'manuel',ma:'maria',anto:'antonio',ant:'antonio',frco:'francisco',franco:'francisco',franca:'francisca',frca:'francisca',roiz:'rodrigues',rois:'rodrigues',glz:'goncalves',frz:'fernandes',fz:'fernandes',domos:'domingos',rs:'rodrigues',dis:'dias',pumar:'pomar',joam:'joao',bapta:'baptista',catna:'catarina',josep:'jose',josef:'jose',jose:'jose',ingracia:'engracia',breatis:'beatris',luis:'luis'};
const ntok=w=>{let t=nrm(w).replace(/º/g,'o').replace(/ª/g,'a').replace(/^d'/,'').replace(/[.']/g,'');
  t=t.replace(/ph/g,'f').replace(/th/g,'t').replace(/y/g,'i').replace(/z/g,'s').replace(/([a-z])\1/g,'$1').replace(/^h(?=[aeiou])/,'').replace(/qu(?=[aou])/g,'c').replace(/oel$/,'uel').replace(/terina$/,'tarina');
  return NABR[t]||t};
function lev(a,b){if(Math.abs(a.length-b.length)>2)return 9;let r=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(r[j]+1,q[j-1]+1,r[j-1]+(a[i-1]===b[j-1]?0:1));r=q}return r[b.length]}
// negrito anotado à mão por pessoa e por imagem (campo «neg» do build): trechos exatos; ['∅'] = nada; a 1.ª linha (fonte) nunca fica a negrito
function boldNeg(txt,L,X){const sp=[],ex=[],i0=Math.max(0,txt.indexOf('\n'));for(const f of X||[]){if(!f)continue;let i=i0;while((i=txt.indexOf(f,i))>=0){ex.push([i,i+f.length]);i+=f.length}}
  for(const f of L){if(!f||f==='∅')continue;let i=i0;while((i=txt.indexOf(f,i))>=0){if(!ex.some(([a,b])=>i>=a&&i+f.length<=b)&&!sp.some(([a,b])=>i<b&&i+f.length>a))sp.push([i,i+f.length]);i+=f.length}}
  sp.sort((a,b)=>a[0]-b[0]);let out='',pos=0;for(const [i,j] of sp){out+=esc(txt.slice(pos,i))+'<b>'+esc(txt.slice(i,j))+'</b>';pos=j}return out+esc(txt.slice(pos))}
// nomes próprios usados na árvore (normalizados): servem para saber se a palavra antes de um nome é outro nome de pessoa
let GIVEN=null;
function givenSet(){if(GIVEN)return GIVEN;GIVEN=new Set(NCOMUM);for(const q of D.pessoas)for(const w of String(q.gv||'').split(/\s+/)){const t=ntok(w);if(t&&!NSTOP.has(t))GIVEN.add(t)}return GIVEN}
function boldPessoa(txt,p,main,what){
  const T=new Set();
  for(const n of [p.n,p.n0,...(p.nv||[]).map(x=>x.v)])for(const w of String(n||'').split(/[\s,()]+/)){const t=ntok(w);if(t&&!NSTOP.has(t))T.add(t)}
  const first=ntok(String(p.gv||p.n||'').split(/\s+/)[0]);
  const W=[...txt.matchAll(/[A-Za-zÀ-ÿºª]+(?:['.][A-Za-zÀ-ÿºª]+)*/g)].map(m=>({t:ntok(m[0]),i:m.index,j:m.index+m[0].length}));
  const has=t=>{if(T.has(t))return t;if(t.length<5)return null;for(const u of T)if(u.length>=5&&lev(t,u)<=(Math.min(t.length,u.length)>=8?2:1))return u;return null};
  // apelido parecido com um nome da pessoa (variante, abreviatura «Fr.z», «Galvoa»): não desqualifica (artifact v536)
  const sub=(a,b)=>{let i=0;for(const c of b)if(c===a[i])i++;return i===a.length};
  const pare=t=>{if(has(t))return true;for(const u of T){if(Math.min(t.length,u.length)>=4&&lev(t,u)<=2)return true;if(t.length>=2&&t.length<=4&&u.length>t.length&&t[0]===u[0]&&sub(t,u))return true}return false};
  const spans=[];let usedMain=false;
  for(let k=0;k<W.length;k++){
    if(!has(W[k].t))continue;
    let e=k,got=[has(W[k].t)];
    while(e+1<W.length){
      const gap=txt.slice(W[e].j,W[e+1].i);if(!/^\s+$/.test(gap))break;
      if(has(W[e+1].t)){e++;got.push(has(W[e].t));continue}
      if(NSTOP.has(W[e+1].t)&&e+2<W.length&&has(W[e+2].t)&&/^\s+$/.test(txt.slice(W[e+1].j,W[e+2].i))){e+=2;got.push(has(W[e].t));continue}
      break}
    // nome dentro de um nome mais longo de outra pessoa («Lúcio António de Sousa Campos»): a palavra anterior, com maiúscula, não é desta pessoa
    if(k>0&&/^\s+$/.test(txt.slice(W[k-1].j,W[k].i))&&/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(txt.slice(W[k-1].i))&&!NSTOP.has(W[k-1].t)&&!has(W[k-1].t)&&givenSet().has(W[k-1].t)){k=e;continue}
    // e o simétrico, só para um nome próprio comum sozinho: «neto de António Joaquim…» é outra pessoa
    // nome próprio sozinho (comum ou não): não é desta pessoa se vem depois de «padrinhos», «madrinha», «testemunhas», «avó»… (Tiago 08/12)
    if(got.length===1&&/\b(?:padrinhos?|madrinhas?|testemunhas?|av[óôo]s?|tios?|tias?|sogros?|sogras?|cunhad[oa]s?|irm[ãa]os?|irm[ãa]s?)\b[^.;]{0,40}$/i.test(txt.slice(Math.max(0,W[k].i-60),W[k].i))){k=e;continue}
    // …nem se é seguido de um apelido em maiúscula que não é dela («Josephina Gonçalves Martins» na ficha de Josefina Lopes de Abreu)
    if(got.length===1&&e+1<W.length&&/^\s+$/.test(txt.slice(W[e].j,W[e+1].i))&&/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(txt.slice(W[e+1].i))&&!NSTOP.has(W[e+1].t)&&!pare(W[e+1].t)){k=e;continue}
    // nome próprio comum sozinho («Maria», «Catherina») só conta se a pessoa é a protagonista do assento, e só a 1.ª vez
    const ok=got.includes(first)&&(got.length>=2||!NCOMUM.has(first)||(main&&!usedMain&&(usedMain=true)));
    if(!ok){k=e;continue}
    let end=W[e].j;{const m=txt.slice(end).match(/^\s*\(\d+\)/);if(m)end+=m[0].length}
    // estende ao aposto que se segue («, ferreiro, natural de…») até ao fim da oração
    if(txt[end]===','){const rest=txt.slice(end);const m=rest.search(main?/;|\.(?=\s+[A-ZÀ-Ú«]|\s*$)|»|, e (?:de|da|do|a|o) |, filh|, net[oa]|, os quaes|, «|,? (?:ambos|ambas|todos|todas)\b|, e ella|, e elle|\(continua/:/;|, (?:e que )?nasc|, foi bapti|, bapti|, falec|\.(?=\s+[A-ZÀ-Ú«]|\s*$)|»|, e (?:de|da|do|a|o) |, filh|, net[oa]|, os quaes|, «|,? (?:ambos|ambas|todos|todas)\b|, e ella|, e elle|\(continua/);
      const lim=m<0?Math.min(rest.length,160):Math.min(m,200);if(lim>1)end+=lim}
    // e para trás: «um indivíduo do sexo masculino a quem dei o nome de …» também é sobre a pessoa
    let ini=W[k].i;{const m=txt.slice(Math.max(0,ini-160),ini).match(/(?:um|uma)\s+ind[ií]v[ií]du[oa]\b[^.;»«]*?(?:o\s+nome\s+de|nome)\s*$/i);if(m)ini-=m[0].length}
    spans.push([ini,end]);k=e;
    while(k+1<W.length&&W[k+1].i<end)k++;
  }
  if(!spans.length&&/^Casamento/i.test(what||''))for(const m of txt.matchAll(/[^.;,«»]*\b(?:c[ôo]njuges|nubentes|noivos|contrahentes)\b[^.;,«»]*/gi)){const lead=m[0].match(/^\s*/)[0].length;spans.push([m.index+lead,m.index+m[0].length])}
  let out='',pos=0;for(const [i,j] of spans){out+=esc(txt.slice(pos,i))+'<b>'+esc(txt.slice(i,j))+'</b>';pos=j}
  return out+esc(txt.slice(pos));
}
const ANCL=CPERFIL?['Âncora atual','Ancorar aqui']:['Centro atual','Centrar aqui'];   // vocabulário: no artifact «centrar», nunca «ancorar»
let NPX={},_NCF=null;   // webapp: os nomes curtos vêm nos dados (q.npx, exportar.py); artifact: nomes_proprios.json
if(INT)try{fetch('nomes_proprios.json',{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then(j=>{NPX=j||{};_NCF=null;if(location.hash==='#arvore'&&D&&$('#tin'))renderTree()}).catch(()=>{})}catch(e){}
function nomeCx(q){const nz=w=>String(w).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z']/g,'');
  if(!_NCF){const SN={},GV={};for(const p of D.pessoas){for(const w of String(p.sn||'').split(/\s+/))if(w)SN[nz(w)]=(SN[nz(w)]||0)+1;const g=String(p.gv||'').trim().split(/\s+/).filter(Boolean);for(const w of g)GV[nz(w)]=(GV[nz(w)]||0)+1;
    const ws=String(p.n||'').trim().split(/\s+/);if(g.length&&g.every((w,i)=>ws[i]&&nz(ws[i])===nz(w)))for(const w of ws.slice(g.length))if(!['de','da','do','dos','das','e'].includes(nz(w)))SN[nz(w)]=(SN[nz(w)]||0)+1}_NCF={SN,GV,c:new Map()}}
  if(_NCF.c.has(q.id))return _NCF.c.get(q.id);
  const {SN,GV}=_NCF,PART=new Set(['de','da','do','dos','das','d','e',"d'",'ou','y','del']),PRE=/^(D\.|Dom|Dona|Frei|Fr\.|Soror|Sor\.)$/i,dado=k=>(GV[k]||0)>(SN[k]||0);
  const x=q.npx||NPX[String(q.id)]||(q.mh?NPX[String(q.mh)]:'');if(x){_NCF.c.set(q.id,x);return x}
  const ws=String(q.n||'').replace(/\s*\([^)]*\)/g,'').trim().split(/\s+/).filter(Boolean),pre=[];while(ws.length>1&&PRE.test(ws[0]))pre.push(ws.shift());
  let out=[];const gv=[];for(const w of String(q.gv||'').replace(/\s*\([^)]*\)/g,'').trim().split(/\s+/)){if(!w||PRE.test(w))continue;if(PART.has(nz(w))||/^d['’]/i.test(w))break;gv.push(w)}   /* GIVN «Virgínia dos Ramos» → «Virgínia» */
  if(ws.length===2&&!/[,;]/.test(ws[0])){const pw=new Set((typeof kPa==='function'?kPa(q.id):[]).flatMap(i=>String(BY[i]?.n||'').split(/\s+/).slice(1)).map(nz));if(!pw.has(nz(ws[1]))&&!PART.has(nz(ws[1]))&&dado(nz(ws[1]))){out=ws.slice()}}   /* 2.ª palavra mais vezes nome próprio do que apelido (Maria, Joaquina); exceções no ficheiro */
  if(!out.length){let i=0;if(gv.length&&gv.every((w,j)=>ws[j]&&nz(ws[j])===nz(w))){out=gv.slice(0,3);i=gv.length}
    for(;i<ws.length&&out.length<3;i++){const w=ws[i],k=nz(w);if(PART.has(k)||/^d['’]/i.test(w))break;if(out.length&&!dado(k)&&!(i>0&&!gv.length&&!(SN[k]||0)&&(GV[k]||0)))break;out.push(w.replace(/[,;]$/,''));if(/[,;]$/.test(w))break}}
  // nomes de devoção mariana (Tiago 30/11): «Maria de Fátima», «Maria do Céu», «Ana Maria das Dores» contam como nome próprio completo
  {const MAR=new Set(['fatima','conceicao','carmo','rosario','graca','gracas','luz','dores','anjos','ceu','gloria','lurdes','lourdes','piedade','assuncao','encarnacao','socorro','purificacao','neves','nazare','saudade','natividade','ascensao','visitacao','esperanca','paz','penha','guia','salvacao','soledade','remedios','merces','expectacao','anunciacao','apresentacao']);
   if(out.some(w=>nz(w)==='maria')){const j=ws.findIndex((w,i)=>i>=out.length-1&&nz(w)===nz(out[out.length-1]))+1;if(j>0&&['de','da','do','das','dos'].includes(nz(ws[j]||''))&&MAR.has(nz(ws[j+1]||'')))out.push(ws[j],ws[j+1])}}
  const r=[...pre,...out].join(' ')||ws[0]||'?';_NCF.c.set(q.id,r);return r}
let TREE_KIN=null;const prA=q=>(TREE_KIN&&TREE_KIN.get(q.id)?.pr)||q.pr||'';   /* parentesco relativo à âncora (Tiago 30/11) */
const ordensDe=q=>[...new Set((q.f||[]).filter(f=>/^(Condecora|Pr[ée]mio|Not[áa]vel)/i.test(f.tipo||'')&&/\bOrdem\b|Cruz de Guerra|Medalha (Militar|de Valor Militar|de M[ée]rito Militar)|Valor Militar|M[ée]rito Militar|Servi[çc]os Distintos|Pacificador|Medalha[^.;|]*Munic[íi]p|Medalha Municipal/i.test(String(f.valor||f.desc||''))).map(f=>String(f.valor||f.desc||'').split(/\.\s*Fonte|\s\|\s|;|\(/)[0].trim()))];   // condecorações: ordens honoríficas, militares (Cruz de Guerra, Medalha Militar…) e municipais (Tiago 05/12)
const medK=t=>/\bOrdem\b/.test(t)?'':/Munic/i.test(t)?'tmun':'tmil';   // ordem honorífica (dourada) × militar (azul) × municipal (roxa) (Tiago 05/12)
const medalha=q=>{const L=ordensDe(q),sx=q.s==='F'?'a':'o';return [['','com ordem honorífica'],['tmil','militar'],['tmun','com medalha municipal']].map(([k,t])=>{const M=L.filter(x=>medK(x)===k),S=M.length&&medSrc(q,k).length;return M.length?`<span class="tmed ${k}${S?' src':''}"${S?` data-sp="m" data-a="${esc(q.id)}" data-k="${k}" tabindex="0"`:''} role="${S?'button':'img'}" aria-label="Condecorad${sx} ${t}" title="${esc(M.join('\n'))}">🎖\uFE0F</span>`:''}).join('')};
const PROF_GEN=[[/^(oficial d[ao] (ex[ée]rcito|marinha)|capit[ãa]o|coronel|general|tenente|comandante|major|alferes)/i,'Militar'],[/^(ju[ií]z|desembargador|delegado do procurador)/i,'Juiz'],[/^(padre|vig[áa]rio|c[óo]nego|abade|arcebispo|bispo|cardeal|prior|reitor da igreja)/i,'Clérigo'],[/^(negociante|vendeiro|mercador|contratador)/i,'Comerciante'],[/^toz?ador/i,'Tosador'],[/^oficial de (carpinteiro|sapateiro|alfaiate|pedreiro)/i,m=>m[1]],[/^(presidente|administrador|ceo|diretor|director)/i,'Gestor']];   // profissão generalizada (Tiago 05/12): militar, gestor, juiz, clérigo… — os ofícios ficam como estão
const profGen=(t,q)=>{for(const [r,g] of PROF_GEN){const m=r.exec(t);if(m){let x=typeof g==='function'?g(m):g;x=x.charAt(0).toUpperCase()+x.slice(1).toLowerCase();if(q.s==='F'&&x==='Gestor')x='Gestora';return x}}return t};
const profCurta=q=>{if(q.pp)return q.pp==='-'?'':q.pp;   /* profissão principal escolhida (arvore/prof_principal.json): a que melhor descreve a pessoa, generalizada (Tiago 05/12) */const fs=(q.f||[]).filter(f=>(f.tipo==='Profissão'||f.tipo==='Ocupação')&&(f.valor||f.desc)&&!/\bD\d{4,}\b|^Complemento/.test(f.valor||f.desc));   /* sem notas internas («Complemento à D0400…») */if(!fs.length)return'';const yr=f=>{const m=/\d{4}/.exec(f.data||'');return m?+m[0]:-1},da=fs.filter(f=>yr(f)>0),f=da.length?da.reduce((a,b)=>yr(b)>yr(a)?b:a):fs[fs.length-1];
  let t=String(f.valor||f.desc).trim().replace(/^(Profiss[ãa]o|Ocupa[çc][ãa]o)\s*:\s*/i,'');t=t.split(/\.\s*Fonte|[;(,—]| - |\. /)[0].trim().replace(/^[ .:]+|[ .:]+$/g,'');t=profGen(t,q);return t.length>40?t.slice(0,39).trimEnd()+'…':t};   // profissão curta por baixo do nome (Tiago 05/12)
const conhecidoPor=q=>{const nn=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''),ns=[];for(const v of q.nv||[]){if(v.t!=='anterior'&&v.t!=='alcunha')continue;const x=String(v.v||'').trim();if(v.ox||!x||/^\(nome desconhecido\)/i.test(x)||nn(x)===nn(q.n))continue;const sw=w=>w.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''),W0=new Set(String(q.n).split(/\s+/).map(sw).filter(Boolean));if(x.split(/\s+/).map(sw).filter(Boolean).every(w=>W0.has(w)))continue;   // regra B: todas as palavras já estão no nome atual → não repete
const t=v.t==='alcunha'?'«'+x+'»':x;if(!ns.includes(t))ns.push(t)}return ns.length?'conhecid'+(q.s==='F'?'a':'o')+' por '+ns.join(' · '):''};   // nomes pelos quais era conhecida (anterior/alcunha), só na caixa (Tiago 05/12)
const lcCurto=(q,k)=>{if(TREE_COMPACT)return'';const T=k==='n'?['Nascimento','Batizado','Batismo']:['Morte','Sepultamento'];for(const t of T){const f=(q.f||[]).find(g=>g.tipo===t&&g.local);if(f){const l=String(f.local).split(',').map(x=>x.trim()).filter(x=>x&&!/^portugal$/i.test(x))[0];if(l)return l}}return''};   // local curto (1.º elemento) ao lado das datas, só na vista expandida (Tiago 05/12)
const NARROW_Q=window.matchMedia('(max-width:700px)'),lcw=t=>NARROW_Q.matches?36:(t.classList.contains('compact')?84:100);   // ecrã estreito: rótulos de geração rodados 90°, coluna só com a largura do texto (Tiago 05/12)
const cjCas=(a0,b0)=>{const L=[];if(a0==null||b0==null)return L;for(const [x,y] of [[a0,b0],[b0,a0]])for(const m of (BY[x]?.fm||[]).filter(m=>String(m.c)===String(y)))for(const f of m.f||[])if(f.tipo==='Casamento')L.push(f);
  for(const [x,y] of [[a0,b0],[b0,a0]]){const fm=BY[x]?.fm||[];if(fm.length===1&&String(fm[0].c)===String(y))for(const f of BY[x]?.f||[])if(f.tipo==='MARR'||f.tipo==='Casamento')L.push(f)}return L};   // também o casamento como facto da pessoa (MARR do MH/GEDCOM), quando ela só tem esse cônjuge (Tiago 05/12)
const locCas=v=>{const el=String(v).split(',').map(x=>x.replace(/\s*\([^)]*\)\s*/g,' ').trim()).filter(x=>x&&!/^portugal$/i.test(x));if(!el.length)return'';const e0=el[0],INST=/^(\d+\.\S*\s+)?(igreja|capela|ermida|s[ée](?=\s|$)|convento|mosteiro|bas[íi]lica|santu[áa]rio|par[óo]quia|conservat[óo]ria|posto do registo|registo civil|cart[óo]rio)/i,SANTO=/^(s\.|s[ãa]o|santo|santa|santos|nossa senhora|s[ée](?=\s|$))/i,PAIS=/^(brasil|usa|eua|espanha|fran[çc]a|angola|mo[çc]ambique|[a-z]{2})$/i;
  if((INST.test(e0)||SANTO.test(e0))&&el[1]&&!PAIS.test(el[1]))return el[1];   // igreja/conservatória/freguesia de santo → a terra do elemento seguinte
  if(!INST.test(e0))return e0;let w=e0.replace(/^.*\|/,'').split(/\s+/);while(w.length>1&&/^(\d+\.\S*|igreja|paroquial|matriz|capela|ermida|conservat[óo]ria|posto|registo|civil|de|do|da|dos|das)$/i.test(w[0]))w.shift();let r=w.join(' ');
  if(SANTO.test(r)){const m=/\s(?:de|do|da|dos|das)\s+(\S+(?:\s+(?:de|do|da)\s+\S+)?)$/i.exec(r);if(m)r=m[1]}return r};   // local curto do casamento: instituições e santos saltam para a terra (Webapp/Tiago 05/12)
const cjLocId=(a0,b0)=>{for(const f of cjCas(a0,b0)){if(!f.local)continue;const l=locCas(f.local);if(l)return l}return''};   // local curto do casamento (1.º elemento, sem «Portugal») (Tiago 05/12)
const cjW=(a0,b0)=>{const t=cjAnoId(a0,b0),l=cjLocId(a0,b0),n=Math.max(t.length,l.length);return n?n*5.8+12:0};   // largura para o ano e o local do casamento entre os cônjuges
const cjAnoId=(a0,b0)=>{if(a0==null||b0==null)return'';for(const f of cjCas(a0,b0)){if(!f.data)continue;const g=/\b(\d{4})\b/.exec(f.data);if(g)return(/c\.|ant|antes|depois|aprox|\[\?\]/i.test(f.data)?'c. ':'')+g[1]}return''};
/* casal base: o cônjuge da âncora também leva o ⚓, a vazio (Tiago 18/12) */
const ancCj=()=>{const a=ancA();return a==null?undefined:kCj(a)[0]};
function tbox(id,cls,tk){
  const q=id!==undefined&&id!==null?BY[id]:null;
  const k=tk?` data-tk="${tk}"`:'';
  if(!q)return `<div class="tb empty"${k}>—</div>`;
  const ft=q.ft&&q.ft.web?`<img class="tft" data-m="${esc(q.ft.web)}" alt="" loading="lazy">`:'';
  const tx=`<button class="tn" data-go="${esc(q.id)}" title="${esc(q.n)}" aria-label="${esc(q.n)}">${esc(q.n)}${medalha(q)}</button>${conhecidoPor(q)?`<small class="tkn">${esc(conhecidoPor(q))}</small>`:''}${profCurta(q)?(profSrc(q).length?`<small class="tprof src" data-sp="p" data-a="${esc(q.id)}" role="button" tabindex="0" title="Ver o assento de onde vem a profissão">${esc(profCurta(q))}</small>`:`<small class="tprof">${esc(profCurta(q))}</small>`):''}<small>${evLink(q,'n',q.nb?'n. '+esc(q.nb)+(lcCurto(q,'n')?', '+esc(lcCurto(q,'n')):''):'n. ?')}${q.nm?' · '+evLink(q,'d','† '+esc(q.nm)+(lcCurto(q,'m')?', '+esc(lcCurto(q,'m')):'')):''}</small>${/^(o próprio|a própria|marido|mulher|cônjuge)$/.test(prA(q))?'':`<small>${esc(prA(q))}</small>`}${cls==='root'?`<button class="ta" data-go="${esc(q.id)}">abrir a ficha</button>`:!GESTOR?'':`<button class="ta" data-anc="${esc(q.id)}">⚓ ${CPERFIL?'ancorar':'centrar'} aqui</button>`}`;
  const ok=q.ok_assento?` oka-${q.ok_assento}`:(q.nob_ref?' nob':''),okt=q.ok_assento?` title="${esc((q.ok_assento==='pleno'?'Confirmado por assento — ':'Citado num assento — ')+(q.ok_ref||''))}"`:(q.nob_ref?` title="${esc('Nobiliário publicado — '+q.nob_ref)}"`:'');
  const n1=`<span class="tn1"><span class="tn1t">${esc(nomeCx(q))}</span>${medalha(q)}${fotoBtn(q)}</span>`;
  const nL=String(q.n||'').length,nw=nL<=32?'':nL<=51?' nw1':nL<=70?' nw2':nL<=90?' nw3':' nw4';   /* nome comprido: 1.º alargar a caixa (até 360px), 2.º letra um pouco menor, 3.º reticências às 3 linhas (Tiago 18/12) */
  return `<div class="tb ${cls||''}${nw}${q.id===EGO?' ego':''}${q.id===ancA()?' anc':q.id===ancCj()?' ancj':''}${ft?' hasft':''}${ok} sx-${esc(q.s||'')}"${k} data-pid="${esc(q.id)}"${okt}>${n1}<button type="button" class="tbx" aria-label="Fechar caixa" title="Fechar caixa">×</button>${q.id===ancA()?`<span class="tba cur" role="img" aria-label="${ANCL[0]}" title="${ANCL[0]}">⚓\uFE0E</span>`:`<button type="button" class="tba${q.id===ancCj()?' cj':''}" data-anc="${esc(q.id)}" aria-label="${ANCL[1]}" title="${ANCL[1]}">⚓\uFE0E</button>`}${ft?ft+'<div class="tbt">'+tx+'</div>':tx}${fotoBtn(q)}</div>`;
}
let TREE_RO=null,TREE_EXP=new Map(),TREE_EXP_A=null,TREE_KEEP=null,TREE_LAST_A=null;   // níveis expandidos na árvore (Tiago, 22/11)
let tin0=null;
// «Vista compacta» (experiência, Tiago 30/11): só o 1.º nome nas caixas; a âncora e uma caixa escolhida ficam expandidas. Só no artifact, por agora.
/* nome curto nas caixas do Compacto (Tiago 20/12): nunca corta uma palavra; 1.º duas linhas (a caixa quebra entre palavras), 2.º letra um pouco menor,
   3.º abrevia os nomes próprios do meio («Maria J.»), nunca o último apelido */
function ajustaNomes(root){if(!root||!TREE_COMPACT)return;const PT=new Set(['de','da','do','dos','das','e','d']);
  const fit=e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;
  root.querySelectorAll('.tb:not(.cx) .tn1t').forEach(e=>{const full=e.dataset.full||(e.dataset.full=e.textContent),w=full.split(/\s+/);let ab=0;
    const mid=w.map((x,i)=>i>0&&i<w.length-1&&!PT.has(x.toLowerCase().replace(/[^a-z]/g,''))?i:-1).filter(i=>i>0);
    for(let k=0;k<=mid.length;k++){const t=w.map((x,i)=>mid.slice(0,k).includes(i)?x.charAt(0)+'.':x).join(' ');e.textContent=t;e.style.webkitLineClamp='';
      for(const fs of ['','.72rem','.66rem']){e.style.fontSize=fs;if(fit(e)){e.title=full;return}}}
    e.style.fontSize='.62rem';e.style.webkitLineClamp='3';e.title=full})}   /* último recurso: 3 linhas, sem cortar palavras */
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{try{const t=document.getElementById('tin');if(t&&t.classList.contains('compact'))ajustaNomes(t)}catch(e){}});
let TREE_CX_A=null,TREE_COMPACT=(()=>{try{return localStorage.getItem('arv-compacta2')!=='0'}catch(e){return true}})(),TREE_CXS=new Set();
// irmã/irmãs só quando todos os irmãos mostrados são do sexo feminino (Tiago, 22/11)
const irmL=(L,n)=>{const f=L.length>0&&L.every(x=>BY[x]?.s==='F');return n===1?(f?'irmã':'irmão'):(f?'irmãs':'irmãos')};
// «irmãos»: os irmãos abrem ao lado da pessoa, que fica no mesmo sítio, com as mesmas caixas da árvore, lado a lado; não muda a âncora (Tiago, 22/11)
function showSibs(id,tk,tin,stay,pick,kind){
  kind=kind||'sib';
  const q=BY[id],bx=tin.querySelector(`[data-tk="${tk}"]`),bt=tin.querySelector(`.tm-${kind}[data-tk="${tk}"]`);if(!q||!bx||!bt)return;
  const rightSide=bt.dataset.side==='r';
  // ordem do mais velho para o mais novo, com dia e mês quando a árvore os tem (nascimento; senão batismo; senão o ano mostrado)
  const yr=x=>{const z=BY[x]||{},F=z.f||[];for(const tp of [['Nascimento'],['Batizado','Batismo']]){const f=F.find(g=>tp.includes(g.tipo)&&/\d{4}/.test(g.data||''));if(f){const m=/(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{1,2})\/(\d{4})|(\d{4})/.exec(f.data);return m[3]?+m[3]*10000+m[2]*100+ +m[1]:m[5]?+m[5]*10000+m[4]*100:+m[6]*10000}}const m=/\d{1,4}/.exec(z.nb||'');return m?+m[0]*10000:99999999};   /* datas medievais (Base v2, 17/12): nb «990» */
  const L=kind==='ro'?[...((tin._rol||{})[tk]||[])]:kind==='cj'?[...((tin._cjl||{})[tk]||[])]:kind==='as'?[...((tin._asl||{})[tk]||[])]:kind==='ds'?[...((tin._dsl||{})[tk]||[])].sort((a,b)=>yr(a)-yr(b)):[...((tin._sbl||{})[tk]||(q.ir||[]).filter(kOk))].sort((a,b)=>yr(a)-yr(b));
  const old=tin.querySelector('.sibrow'),again=old&&old.dataset.tk===tk&&old.dataset.kind===kind;
  tin.querySelectorAll('.sibrow').forEach(e=>e.remove());tin.querySelectorAll('.sibsel').forEach(e=>e.classList.remove('sibsel'));tin.querySelectorAll('.tmbtn.on').forEach(e=>e.classList.remove('on'));if(tin.style.paddingLeft||tin.style.paddingRight||tin.style.paddingTop||tin.style.paddingBottom){tin.style.paddingLeft=tin._padL?tin._padL+'px':'';tin.style.paddingRight='';tin.style.paddingTop='';tin.style.paddingBottom='';tin._draw&&tin._draw()}
  if(again||!L.length)return;
  // o próprio botão «irmãos» é a ligação: a faixa abre logo à esquerda dele, à altura da caixa da pessoa
  const el=document.createElement('div');el.className='sibrow';el.dataset.tk=tk;el.dataset.kind=kind;el.style.cssText='left:0;top:0;visibility:hidden';
  el.innerHTML=`<div class="sibhd"><span>${kind==='ro'?'Outras relações':kind==='as'?'Ascendentes':kind==='ds'?((tin._dso||{})[tk]?'Outros descendentes':'Descendentes'):kind==='cj'?((tin._cjo||{})[tk]?`${cjSx(L)==='F'?(L.length>1?'Outras':'Outra'):(L.length>1?'Outros':'Outro')} ${conjN(L)}`:cap1(conjN(L))):esc(((tin._sbo||{})[tk]?(L.every(x=>BY[x]?.s==='F')?'Outras ':'Outros '):'')+(L.length&&L.every(x=>BY[x]?.s==='F')?((tin._sbo||{})[tk]?'irmãs':'Irmãs'):((tin._sbo||{})[tk]?'irmãos':'Irmãos')))} de ${esc(nomeCx(q))} (${L.length})</span><button type="button" class="sibx" aria-label="Fechar">✕</button></div><div class="sibcols">${L.map(x=>tbox(x,'')).join('')}</div>`;
  if(kind==='ro'){const rel=(tin._rorel||{})[tk]||{};el.querySelectorAll('.sibcols>.tb').forEach((b,i)=>{const r=rel[String(L[i])];if(r)b.insertAdjacentHTML('beforeend',`<small class="rorel">— ${esc(r)}</small>`)})}   /* protegido/a (Tiago 30/11) */
  if(kind==='sib'){const P0=kPa(id);el.querySelectorAll('.sibcols>.tb').forEach((b,i)=>{const P1=kPa(L[i]),com=P1.filter(v=>P0.includes(v));if(com.length===1&&(P0.length>1||P1.length>1)){const g=BY[com[0]]?.s,fm=BY[L[i]]?.s==='F';b.insertAdjacentHTML('beforeend',`<small class="rorel">(${fm?'meia-irmã':'meio-irmão'}${g==='M'?', por parte do pai':g==='F'?', por parte da mãe':''})</small>`)}})}   /* meios-irmãos (Tiago 30/11) */
  bx.classList.add('sibsel');bt.classList.add('on');tin.appendChild(el);if(window.APP&&APP.media)APP.media(el);
  for(const q of tin._path||[]){if(q.tk===tk&&q.kind===kind){const a=el.querySelector(`[data-anc="${q.id}"]`),t=a&&a.closest('.tb');if(t)t.classList.add('tb-path')}}
  // janela encostada à caixa, do lado da seta (▶ direita, ◀ esquerda, ▲ cima, ▼ baixo), com bico; vira ou desliza a árvore se não couber; nunca tapa a coluna dos rótulos (Tiago 30/11)
  const PAD=14,GAP=10,mw=()=>Math.max(200,[...el.querySelectorAll('.sibcols .tb')].reduce((a,x)=>a+x.getBoundingClientRect().width,0)+(L.length-1)*8+PAD);let w0=Math.max(200,[...el.querySelectorAll('.sibcols .tb')].reduce((a,x)=>a+x.getBoundingClientRect().width,0)+(L.length-1)*8+PAD);
  el.style.width=w0+'px';
  const tr=tin.parentElement,LCW=tin.querySelector('.tlabcol')?lcw(tin):0;
  const place=()=>{const box=tin.querySelector(`[data-tk="${tk}"]`),btn=tin.querySelector(`.tm-${kind}[data-tk="${tk}"]`);if(!box)return;
    const O=tin.getBoundingClientRect(),B=box.getBoundingClientRect(),T=btn?btn.getBoundingClientRect():B,V=tr.getBoundingClientRect(),vl=V.left+LCW+6,vr=V.right-6;
    const sideBtn=kind==='as'?'u':kind==='ds'?'d':(btn&&btn.dataset.side==='l'?'l':'r');
    const narrow=V.width<520;   /* telemóvel: não cabe ao lado */
    let side=sideBtn,w=w0;el.style.width=w+'px';let h=el.getBoundingClientRect().height;
    const fits=s=>s==='r'?B.right+GAP>=vl&&B.right+GAP+w<=vr:s==='l'?B.left-GAP-w>=vl&&B.left-GAP<=vr:true;
    if(narrow&&(side==='r'||side==='l'))side='d';   /* telemóvel: abre sempre por baixo da caixa */
    if((side==='r'||side==='l')&&!fits(side)){   /* a janela abre sempre para onde a seta aponta (Tiago 05/12): desliza a árvore e, se ela acabar, abre espaço com margem */
      const room=t=>t==='r'?(tr.scrollWidth-tr.clientWidth-tr.scrollLeft)-((B.right+GAP+w)-vr):tr.scrollLeft-(vl-(B.left-GAP-w));   /* quanto a árvore ainda pode deslizar para esse lado */
      if(w>vr-vl)side='d';
      else if(room(side)<0){const need=Math.ceil(-room(side))+8;if(side==='l'){tin.style.paddingLeft=((parseFloat(tin.style.paddingLeft)||0)+need)+'px'}else{tin.style.paddingRight=((parseFloat(tin.style.paddingRight)||0)+need)+'px'}return place()}}
    if((side==='d'||side==='u')&&w>vr-vl){w=Math.max(150,vr-vl);el.style.width=w+'px';h=el.getBoundingClientRect().height}
    if((side==='d'||side==='u')&&narrow){w=Math.max(150,vr-vl);el.style.width=w+'px';h=el.getBoundingClientRect().height}
    let x,y;const by=T.top+T.height/2;
    if(side==='r'){x=B.right+GAP;y=by-22}else if(side==='l'){x=B.left-GAP-w;y=by-22}else if(side==='u'){x=Math.min(Math.max(B.left,vl),vr-w);y=B.top-GAP-h}else{x=Math.min(Math.max(B.left,vl),vr-w);y=B.bottom+GAP}
    el.style.left=(x-O.left)+'px';el.style.top=(y-O.top)+'px';el.dataset.side=side;
    // bico a apontar para a caixa (alinhado com o botão)
    el.style.setProperty('--bico',side==='r'||side==='l'?Math.max(10,Math.min(h-14,by-y))+'px':Math.max(10,Math.min(w-14,(T.left+T.width/2)-x))+'px');
    // se ficou fora do visível (ou por cima da coluna dos rótulos), desliza a árvore
    const E=el.getBoundingClientRect();if(E.left<vl)tr.scrollLeft-=vl-E.left;else if(E.right>vr)tr.scrollLeft+=E.right-vr};
  place();el.style.visibility='';requestAnimationFrame(()=>{place();const E=el.getBoundingClientRect();if(E.bottom>innerHeight)window.scrollBy(0,E.bottom-innerHeight+8);else if(E.top<0)window.scrollBy(0,E.top-8)});   /* só na vertical: deslizar a árvore na horizontal poria a janela por cima da coluna */
  tin._sibPlace=place;el._refit=()=>{el.style.width='max-content';w0=mw();place()};   // caixa aberta/fechada dentro da janela: a janela ajusta a largura
  el.addEventListener('click',e=>{if(e.target.closest('.sibx')){el.remove();tin.querySelectorAll('.sibsel').forEach(z=>z.classList.remove('sibsel'));tin.querySelectorAll('.tmbtn.on').forEach(z=>z.classList.remove('on'));if(tin.style.paddingLeft||tin.style.paddingRight||tin.style.paddingTop||tin.style.paddingBottom){tin.style.paddingLeft=tin._padL?tin._padL+'px':'';tin.style.paddingRight='';tin.style.paddingTop='';tin.style.paddingBottom='';tin._draw&&tin._draw()}return}
    const b=e.target.closest('.tb');if(b&&TREE_COMPACT){if(e.target.closest('.tbx')){b.classList.remove('cx');el._refit();return}if(!b.classList.contains('cx')&&!e.target.closest('[data-anc]')){b.classList.add('cx');el._refit();return}}   // vista compacta: clicar num familiar da janela abre a caixa dele (Tiago 05/12)
    const g=e.target.closest('[data-go]');if(g){pick(BY[g.dataset.go]?.id);return}const a=e.target.closest('[data-anc]');if(a)stay(BY[a.dataset.anc].id)});
}
let CJL_A=[];const cjInn=i=>{for(let j=i-1;j>=0;j--)if(CJL_A[j]===CJL_A[i])return j;return -1};   // cônjuge da âncora mais perto do mesmo lado (Tiago 05/12)
function renderTree(){
  YRG={};
  // centro: o perfil ativo (a ficha aberta); a âncora só define o título, o âmbito e os parentescos
  if(!CPERFIL||!BY[CUR]||BY[CUR].del)CUR=CPERFIL?ancA():CUR;
  const A=CPERFIL&&BY[CUR]?BY[CUR].id:ancA(),a=BY[A];if(!a){$('#main').innerHTML='<div class="empty">Pessoa não encontrada.</div>';return}
  try{TREE_KIN=egoKin(ancA())}catch(e){TREE_KIN=null}
  const pais=i=>{const L=kPa(i).map(x=>BY[x]).filter(Boolean);const f=L.find(x=>x.s==='M'),m=L.find(x=>x.s==='F');const r=[f,m];for(const x of L)if(x!==f&&x!==m)r[r.indexOf(undefined)]=x;return r.map(x=>x?x.id:null)};
  const rows=[];let lvl=[A];
  for(let k=1;k<=3;k++){lvl=lvl.flatMap(i=>i===null?[null,null]:pais(i));if(lvl.every(x=>x===null))break;rows.push(lvl)}
  const LBLG=['Pais','Avós','Bisavós'];
  let CELLX=0;rows.forEach((r,k)=>{for(let j=0;j+1<r.length;j+=2){const a=r[j],b=r[j+1];if(a==null||b==null)continue;if(TREE_COMPACT&&!TREE_CXS.has(`a${k}_${j}`)&&!TREE_CXS.has(`a${k}_${j+1}`))continue;const w=cjW(a,b);if(w)CELLX=Math.max(CELLX,Math.ceil(w+8-24))}});   // o ano do casamento entra no cálculo: células mais largas quando algum casal de antepassados o mostra (Arquiteto 05/12)
  const CELL=200+CELLX,W=rows.length?CELL*rows[rows.length-1].length:0;
  // cada geração ocupa a mesma largura: os pais ficam centrados por cima do filho
  const upH=rows.map((r,k)=>`<div class="tgrp" data-lv="a${k}"><div class="tlab">${LBLG[k]}</div><div class="trow" style="width:${W}px;grid-template-columns:repeat(${r.length},1fr)">${r.map((i,j)=>{const ch=k?rows[k-1][j>>1]:A;return ch===null?'<div></div>':tbox(i,'',`a${k}_${j}`)}).join('')}</div></div>`);
  const sps=kCj(A),cjL=i=>BY[A]?.s==='M'?false:BY[A]?.s==='F'?true:i%2===1,   // cônjuges da âncora: 1.º do lado certo (a mulher à direita do marido), os seguintes alternam (Tiago 05/12)
    fl0=kFl(A),lsp=c=>{const s=kCj(c)[0];return s!==undefined&&s!==null&&kPa(s).length>0};   // cônjuge de um filho com pais conhecidos fica à esquerda do filho
  // os filhos ficam junto do cônjuge de quem são filhos (à esquerda, sem cônjuge mostrado ao meio, à direita) e a linha sai do traço entre os dois pais (Tiago, 22/11)
  const oth=c=>kPa(c).find(x=>x!==A&&sps.includes(x)),rk=c=>{const o=oth(c);if(o===undefined)return 0;const k=sps.indexOf(o);return cjL(k)?-(k+1):k+1};CJL_A=sps.map((x,i)=>cjL(i));
  const fl=fl0.map((c,i)=>[c,i]).sort((a,b)=>rk(a[0])-rk(b[0])||a[1]-b[1]).map(x=>x[0]);
  const fg=fl.map(c=>{const o=oth(c);return o===undefined?null:'s'+sps.indexOf(o)});
  // há mais gente para lá do que se mostra: linha tracejada para cima (pais dos bisavós) e para baixo (filhos dos netos)
  const topK=rows.length-1,upMore=rows.length&&topK===2?rows[topK].map((i,j)=>i!==null&&kPa(i).length?`a${topK}_${j}`:null).filter(Boolean):[];
  const sibs=[];{const nir=x=>x===null||x===undefined?0:(BY[x]?.ir||[]).filter(kOk).length,lbl=x=>{const L=(BY[x]?.ir||[]).filter(kOk);return `${L.length} ${irmL(L,L.length)}`};
    if(nir(A))sibs.push(['r',A,lbl(A)]);rows.forEach((r,k)=>r.forEach((x,j)=>{if(nir(x))sibs.push([`a${k}_${j}`,x,lbl(x)])}));
    // também os cônjuges da âncora e os dos filhos (os irmãos deles não aparecem na árvore): a faixa abre para o lado de fora
    sps.forEach((x,i)=>{if(nir(x))sibs.push([`s${i}`,x,lbl(x),cjL(i)?'l':'r'])});fl.forEach((c,i)=>kCj(c).forEach((x,j)=>{if(nir(x))sibs.push([`c${i}s${j}`,x,lbl(x),'r'])}))}
  const dnMore=[];fl.forEach((c,i)=>kFl(c).forEach((g,j)=>{if(kFl(g).length)dnMore.push(`g${i}_${j}`)}));
  const ng=fl.reduce((n,c)=>n+kFl(c).length,0);
  // uma geração por linha: filhos (com os cônjuges) numa linha, netos na linha de baixo, cada grupo por baixo dos pais
  // níveis expandidos pelos botões «ascendentes»/«descendentes» (não os «outros»): cada clique acrescenta um nível só desse ramo; o mesmo botão recolhe-o (Tiago, 22/11)
  if(TREE_EXP_A!==A){TREE_EXP=new Map();TREE_EXP_A=A}
  const shown=new Set([A,...sps,...fl,...rows.flat().filter(x=>x!==null),...fl.flatMap(c=>kCj(c)),...fl.flatMap(c=>kFl(c))]);
  const tkOf=new Map([[A,'r']]);rows.forEach((r,k)=>r.forEach((x,j)=>{if(x!==null)tkOf.set(x,`a${k}_${j}`)}));sps.forEach((x,i)=>tkOf.set(x,`s${i}`));
  fl.forEach((c,i)=>{tkOf.set(c,`c${i}`);kCj(c).forEach((x,j)=>tkOf.set(x,`c${i}s${j}`));kFl(c).forEach((g,j)=>tkOf.set(g,`g${i}_${j}`))});
  const lvX=new Map(),lvOf=tk=>tk.startsWith('x_')?lvX.get(tk):/^a\d+_/.test(tk)?'a'+/^a(\d+)_/.exec(tk)[1]:(tk==='r'||/^s\d+$/.test(tk))?'anc':tk[0]==='c'?'fil':'net';
  const bands=new Map(),xkind=new Map(),nbY=y=>{const m=/\d{1,4}/.exec(BY[y]?.nb||'');return m?+m[0]:9999};   /* datas medievais (Base v2, 17/12) */
  // descendentes (Tiago 30/11): cada pessoa com os cônjuges que são o outro progenitor; os filhos de cada casal descem da junção; calculado de baixo para cima (layDesc)
  const DN={},DSP=[];
  {const mk=(id,tk,d)=>{const n={id,tk,d,sp:[],gr:[]};DN[tk]=n;
      const op=k=>kPa(k).find(x=>x!==id);
      let kids,ktk;
      if(d===1){const ci=+tk.slice(1);kids=kFl(id).map((g,j)=>[g,`g${ci}_${j}`]);n.sp=kCj(id).map((x,j)=>({id:x,tk:`c${ci}s${j}`}))}
      else{kids=TREE_EXP.has('ds:'+id)?kFl(id).slice().sort((a,b)=>nbY(a)-nbY(b)).map(g=>[g,'x_'+g]):[];
        const ps=[];for(const [g] of kids){const o=op(g);if(o!==undefined&&o!==null&&!ps.includes(o))ps.push(o)}
        n.sp=ps.map((x,j)=>({id:x,tk:d===2?`${tk}s${j}`:'x_'+x}));n.sp.forEach(z=>{shown.add(z.id);tkOf.set(z.id,z.tk);if(z.tk.startsWith('x_'))lvX.set(z.tk,'net');DSP.push(z)})}
      const gm=new Map();for(const [g,t] of kids){if(d>1){shown.add(g);tkOf.set(g,t);lvX.set(t,'net');xkind.set(g,'ds')}const o=op(g),sp=n.sp.find(z=>z.id===o);const key=sp?sp.tk:'';if(!gm.has(key))gm.set(key,{sp:sp?sp.tk:null,key,kids:[]});gm.get(key).kids.push(t);mk(g,t,d+1)}
      n.gr=[...gm.values()];return n};
    fl.forEach((c,i)=>mk(c,`c${i}`,1))}
  // ramo lateral (cônjuges e quem se abre a partir deles): «ascendentes»/«descendentes» só mostram uma caixa; no ramo principal acrescentam um nível (Tiago, 23/11)
  const LATX=new Set(),lat=tk=>/^s\d+$|^c\d+s\d+$/.test(tk)||LATX.has(tk);
  {const done=new Set();let ch=true;while(ch){ch=false;for(const [key,{kind,id}] of TREE_EXP){if(done.has(key))continue;const tk=tkOf.get(id);if(!tk)continue;
    if(kind==='ds'&&DN[tk]){done.add(key);continue}   /* descendentes: tratados no bloco #tdesc (Tiago 30/11) */
    done.add(key);ch=true;
    const L=kind==='as'?kPa(id).filter(y=>!shown.has(y)).sort((a,b)=>(BY[a]?.s==='M'?0:1)-(BY[b]?.s==='M'?0:1)):kFl(id).filter(y=>!shown.has(y)).sort((a,b)=>nbY(a)-nbY(b));if(!L.length)continue;
    // a mesma geração fica sempre na mesma linha: os pais de quem está na linha dos filhos vão para a linha da âncora, etc. (Tiago, 22/11)
    const lv=lvOf(tk),tg=(kind==='as'?{fil:'anc',net:'fil'}:{anc:'fil',fil:'net'})[lv],ok=tg==='anc';   /* filhos e netos estão no bloco #tdesc: os pais abertos de quem lá está vão numa faixa por cima (Tiago 30/11) */
    const bid=ok?'rd:'+tg:(kind==='as'?'up:':'dn:')+lv;if(!bands.has(bid))bands.set(bid,{id:bid,groups:[]});
    const mi=/^c(\d+)/.exec(tk),ms=/^s(\d+)$/.exec(tk);bands.get(bid).groups.push({fromTk:tk,kind,ids:L,side:mi?(+mi[1]*2<fl.length-1?'l':'r'):ms?(cjL(+ms[1])?'l':'r'):'r'});
    if(lat(tk))L.forEach(y=>LATX.add('x_'+y));
    L.forEach(y=>{shown.add(y);tkOf.set(y,'x_'+y);lvX.set('x_'+y,ok?tg:bid);xkind.set(y,kind)})}}}
  // pedigree (Tiago 30/11): os ascendentes da âncora (pais, avós, bisavós e os níveis abertos com «▲ ascendentes» a partir deles) saem das faixas
  // e ficam num bloco próprio, calculado de baixo para cima: cada filho fica centrado por baixo da junção dos pais; sem espaço, a árvore alarga
  const pedTk=new Set(),pedG=[],pedD=new Map();rows.forEach((r,k)=>r.forEach((x,j)=>{if(x!==null||(k?rows[k-1][j>>1]!==null:true)){pedTk.add(`a${k}_${j}`);pedD.set(`a${k}_${j}`,k)}}));
  {let ch=true;while(ch){ch=false;for(const [bid,b] of [...bands]){const rest=[];for(const g of b.groups){if(g.kind==='as'&&pedTk.has(g.fromTk)){pedG.push(g);g.ids.forEach(y=>{pedTk.add('x_'+y);pedD.set('x_'+y,pedD.get(g.fromTk)+1)});ch=true}else rest.push(g)}b.groups=rest;if(!rest.length)bands.delete(bid)}}}
  const pedPar=tk=>{const m=/^a(\d+)_(\d+)$/.exec(tk);if(m&&+m[1]<rows.length-1){const k=+m[1]+1,j=+m[2]*2;return [`a${k}_${j}`,`a${k}_${j+1}`].filter(t=>pedTk.has(t))}const g=pedG.find(z=>z.fromTk===tk);return g?g.ids.map(y=>'x_'+y):[]};
  const pedNodes=[...pedTk].map(tk=>({tk,d:pedD.get(tk),par:pedPar(tk)}));
  const GENL=['Pais','Avós','Bisavós','Trisavós','Tetravós'],genL=d=>GENL[d]||`${d+1}.ª geração`,maxD=Math.max(-1,...pedNodes.map(n=>n.d));
  const pedHtml=rows.length?`<div class="tgrp tpedw"><div class="tped" id="tped">${pedNodes.map(n=>{const m=/^a(\d+)_(\d+)$/.exec(n.tk);return tbox(m?rows[+m[1]][+m[2]]:n.tk.slice(2),'',n.tk)}).join('')}${Array.from({length:maxD+1},(_,d)=>`<div class="tlab tplab" data-gl="${d}">${genL(d)}${anosLinha(pedNodes.filter(n=>n.d===d).map(n=>{const m=/^a(\d+)_(\d+)$/.exec(n.tk);return m?rows[+m[1]][+m[2]]:+n.tk.slice(2)}),-(d+1))}</div>`).join('')}</div></div>`:'';
  const rdG=t=>(bands.get('rd:'+t)?.groups||[]),rdB=(t,sd)=>rdG(t).filter(g=>!sd||g.side===sd).flatMap(g=>g.ids).map(y=>tbox(y,'','x_'+y));
  const around=L=>{const u=bands.get('up:'+L),d=bands.get('dn:'+L);return [...(u?around(u.id):[]),L,...(d?around(d.id):[])]};
  const bandH=(id,st)=>`<div class="tband" data-band="${id}"${st?` style="${st}"`:''}>${bands.get(id).groups.flatMap(g=>g.ids).map(y=>tbox(y,'','x_'+y)).join('')}</div>`;
  const togX=(kind,id)=>{const k=kind+':'+id;if(TREE_EXP.has(k))TREE_EXP.delete(k);else TREE_EXP.set(k,{kind,id});const t=$('#tin');TREE_KEEP={x:t?t.parentElement.scrollLeft:0,y:window.scrollY};renderTree()};
  const up=pedHtml+rows.map((r,k)=>k).reverse().map(k=>around('a'+k).filter(L=>L!=='a'+k&&bands.has(L)).map(L=>bandH(L)).join('')).join('');
  const aA=around('anc'),ai=aA.indexOf('anc'),ancPre=aA.slice(0,ai).map(L=>bandH(L)).join(''),ancPost=aA.slice(ai+1).map(L=>bandH(L)).join('');
  const DLBL=['','Filhos','Netos','Bisnetos','Trinetos','Tetranetos','Pentanetos','Hexanetos'],dcount={},dids={};Object.values(DN).forEach(n=>{dcount[n.d]=(dcount[n.d]||0)+1;(dids[n.d]=dids[n.d]||[]).push(n.id,...n.sp.map(z=>z.id))});
  const descBands=[...around('fil'),...around('net')].filter(L=>L!=='fil'&&L!=='net'&&bands.has(L)).map(L=>bandH(L)).join('');
  const descHtml=fl.length?`${descBands}<div class="tdesc" id="tdesc">${Object.values(DN).map(n=>tbox(n.id,'',n.tk)+n.sp.map(z=>tbox(z.id,'',z.tk)).join('')).join('')}${Object.keys(dcount).map(d=>`<div class="tlab tdlab" data-dl="${d}">${DLBL[d]||`${d}.ª geração`}${anosLinha(dids[d],+d)}</div>`).join('')}</div>`:`<div class="tgrp"><div class="tlab">Filhos</div><span class="muted">—</span></div>`;
  const gl=[];
  const nXf=rdB('fil').length,nXn=rdB('net').length,kids=gl.map((L,ri)=>{const r=ri+1;return L==='fil'?rdB('fil').map((h,k)=>`<div class="tunit" style="grid-row:${r};grid-column:${fl.length+k+1}">${h}</div>`).join('')+fl.map((c,i)=>{const Sx=kCj(c).map((s,j)=>tbox(s,'',`c${i}s${j}`)),lf=lsp(c);return `<div class="tunit" style="grid-row:${r};grid-column:${i+1}">${lf?Sx[0]:''}${tbox(c,'',`c${i}`)}${Sx.slice(lf?1:0).join('')}</div>`}).join(''):L==='LBL'?`<div class="tlab" style="grid-row:${r}">Netos (${ng})</div>`:L==='net'?rdB('net').map((h,k)=>`<div class="tgk" style="grid-row:${r};grid-column:${fl.length+k+1}">${h}</div>`).join('')+fl.map((c,i)=>`<div class="tgk" style="grid-row:${r};grid-column:${i+1}">${kFl(c).map((g,j)=>tbox(g,'',`g${i}_${j}`)).join('')}</div>`).join(''):bandH(L,`grid-row:${r};grid-column:1/-1`)}).join('');
  $('#main').innerHTML=`<div class="sec"><h2 class="sr-only">Árvore de ${esc(a.n)}</h2><div class="tvsw"><div class="tseg" id="tvmodo" role="group" aria-label="Tamanho das caixas"><button type="button" data-c="1" aria-pressed="${TREE_COMPACT}">Compacto</button><button type="button" data-c="0" aria-pressed="${!TREE_COMPACT}">Expandido</button></div><button type="button" class="tinfo" id="tinfo" aria-label="Legenda das cores" aria-expanded="false" aria-controls="oklg" title="Legenda das cores">ⓘ</button><div class="oklg" id="oklg" role="dialog" aria-label="Legenda das cores" hidden><button type="button" class="oklgx" id="oklgx" aria-label="Fechar a legenda">×</button><span><i class="lp"></i>confirmado por assento (facto vital)</span><span><i class="lc"></i>citado num assento</span><span><i class="ll"></i>ligação confirmada por assento</span><span><i class="lnb"></i><i class="ln"></i>nobiliário publicado (NFP, Raízes da Beira…)</span><span class="muted so-rato">— passe o rato por uma caixa para ver a referência</span><span class="muted so-toque">— toque numa pessoa para ver as fontes</span></div>${(()=>{const o=ancOrig();return ancA()!==o&&BY[o]?`<button type="button" class="linkbtn trepor" id="ancorig">repor âncora original (${esc(nomeCurto(BY[o]))})</button>`:''})()}</div>${/* sem texto explicativo (Tiago 18/12): só o botão de voltar à âncora, numa linha */''}${!CPERFIL?(A!==ROOT0?`<div class="tancl"><button type="button" class="tmbtn tm-base" id="ancreset2" title="Voltar a centrar a árvore na âncora">⚓ centrar na âncora (${esc(raizNome())})</button></div>`:''):(A!==ancA()?`<div class="tancl"><button type="button" class="tmbtn tm-base" id="ancreset2" title="Voltar a pôr a âncora no centro da árvore">⚓ centrar na âncora (${esc(nomeCurto(BY[ancA()]))})</button></div>`:'')}</div>
   <div class="tree"><div class="tin${upMore.length?' mup':''}${dnMore.length?' mdn':''}" id="tin"><svg id="tsvg" aria-hidden="true"></svg>${up}${ancPre}
   <div class="tgrp"><div class="tlab">${CPERFIL?'Perfil ativo':'Centro'}${anosLinha([A,...sps],0)}</div><div class="tcenter">${rdB('anc','l').join('')}${sps.map((s,i)=>cjL(i)?tbox(s,'',`s${i}`):'').reverse().join('')}${tbox(A,'root','r')}${sps.map((s,i)=>cjL(i)?'':tbox(s,'',`s${i}`)).join('')}${rdB('anc','r').join('')}</div></div>${ancPost}
   ${descHtml}</div></div>`;
  fillYrs($('#main'));
  // clicar num nome muda o perfil ativo e recentra a árvore; clicar no centro abre a ficha
  const pick=id=>{if(id===undefined)return;if(id===A||!CPERFIL)go(id);else recentra(id)};
  const recentra=id=>{CUR=id;document.querySelectorAll('.row').forEach(r=>r.setAttribute('aria-current',r.dataset.id==String(id)));renderTree()};
  $('#main').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const p=BY[b.dataset.go];if(!p)return;if(p.id===A||!CPERFIL){go(p.id);return}recentra(p.id)});
  // mudar a âncora aqui não sai da vista árvore: o endereço fica sempre em #arvore
  const stay=id=>{if(BY[id])CUR=id;if(location.hash==='#arvore')setAnchor(id);else{setAnchor(id,true);location.hash='arvore'}};
  $('#main').querySelectorAll('[data-anc]').forEach(b=>b.onclick=()=>stay(BY[b.dataset.anc].id));
  const r2=$('#ancreset2');if(r2)r2.onclick=CPERFIL?()=>{CUR=ancA();renderTree()}:()=>stay(null);
  // «mais ascendentes» / «mais descendentes» / «irmãos»: mudam a âncora (Tiago, 22/11)
  window.APP.media($('#main'));
  tin0=$('#tin');if(TREE_EXP_A!==TREE_CX_A){TREE_CXS.clear();TREE_CX_A=TREE_EXP_A}tin0.classList.toggle('compact',TREE_COMPACT);tin0.classList.toggle('narrow',NARROW_Q.matches);ajustaNomes(tin0);
  {const r=$('#ancorig');if(r)r.onclick=()=>{const o=ancOrig();CUR=o;setAnchor(null,true);TREE_KEEP=null;renderTree();toast(`Árvore centrada em ${nomeCurto(BY[o])}`)}}
  /* legenda das cores atrás do ⓘ (Tiago 18/12): abre um popover; fecha com ×, Esc ou toque fora; o foco entra e volta */
  {const b=$('#tinfo'),L=$('#oklg');if(b&&L){const fecha=f=>{L.hidden=true;b.setAttribute('aria-expanded','false');if(f)b.focus()};
    b.onclick=e=>{e.stopPropagation();if(!L.hidden)return fecha(false);L.hidden=false;b.setAttribute('aria-expanded','true');$('#oklgx').focus()};
    $('#oklgx').onclick=()=>fecha(true);L.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();fecha(true)}};
    if(!window.__oklgFora){window.__oklgFora=1;document.addEventListener('click',e=>{const l=$('#oklg');if(l&&!l.hidden&&!l.contains(e.target)&&!e.target.closest('#tinfo')){l.hidden=true;$('#tinfo')?.setAttribute('aria-expanded','false')}})}}}
  /* «Compacto | Expandido» (Tiago 18/12): controlo segmentado no lugar do interruptor; o estado continua em arv-compacta2 */
  $('#tvmodo')?.querySelectorAll('button').forEach(b=>b.onclick=()=>{const c=b.dataset.c==='1';if(c===TREE_COMPACT)return;TREE_COMPACT=c;TREE_CXS.clear();try{localStorage.setItem('arv-compacta2',TREE_COMPACT?'1':'0')}catch(e){}const t=$('#tin');TREE_KEEP={x:t?t.parentElement.scrollLeft:0,y:window.scrollY};renderTree();$('#tvmodo button[aria-pressed="true"]')?.focus()});
  // vista compacta (Tiago 30/11, 2.ª versão): todas as caixas começam fechadas (também a âncora); clicar numa fechada abre-a; o × fecha-a; várias abertas ao mesmo tempo
  tin0.addEventListener('click',ev=>{if(!TREE_COMPACT)return;const e=ev.target.closest('.tb');if(!e||e.closest('.sibrow'))return;const tk=e.dataset.tk;if(!tk)return;
    if(ev.target.closest('.tbx')){ev.stopPropagation();tin0.querySelector('.sibrow .sibx')?.click();TREE_CXS.delete(tk);e.classList.remove('cx')}   /* fechar a caixa fecha também as janelas abertas por cima (irmãos, cônjuges, descendentes…) (Tiago 05/12) */
    else if(ev.target.closest('[data-anc]'))return;   /* âncora a vazio numa caixa fechada: só muda a âncora, não abre a caixa (Tiago 18/12) */
    else if(!e.classList.contains('cx')){ev.preventDefault();ev.stopPropagation();TREE_CXS.add(tk);e.classList.add('cx')}
    else return;
    tin0._draw&&tin0._draw()},true);
  tin0.addEventListener('click',ev=>{const b=ev.target.closest('.tmbtn');if(!b)return;const m=/^(a|g)(\d+)_(\d+)$/.exec(b.dataset.tk)||[],act=b.dataset.act;let id=null;
    if(act==='ds'){const e=dsb.find(z=>z[0]===b.dataset.tk);if(e){if(b.dataset.xp)togX('ds',e[1]);else showSibs(e[1],b.dataset.tk,tin0,stay,pick,'ds')}return}
    else if(act==='sib'){const e=sibs.find(z=>z[0]===b.dataset.tk);if(e)showSibs(e[1],b.dataset.tk,tin0,stay,pick,'sib');return}
    else if(act==='as'){const e=asb.find(z=>z[0]===b.dataset.tk);if(e){if(b.dataset.xp)togX('as',e[1]);else showSibs(e[1],b.dataset.tk,tin0,stay,pick,'as')}return}
    else if(act==='ro'){const e=(tin0._rob||[]).find(z=>z[0]===b.dataset.tk);if(e)showSibs(e[1],b.dataset.tk,tin0,stay,pick,'ro');return}
    else if(act==='cj'){const k=b.dataset.tk;const e=cjb.find(z=>z[0]===k);if(e)showSibs(e[1],k,tin0,stay,pick,'cj');return}
    if(id!==null&&id!==undefined&&BY[id])(CPERFIL?recentra:stay)(id)});
  // «outros cônjuges»: cônjuges de quem está na árvore que a árvore não mostra (os dos pais/avós, dos cônjuges da âncora, dos cônjuges dos filhos e dos netos)
  const cjb=[],cjl={},cjo={};
  const addcj=(tk,x,side)=>{if(x===null||x===undefined)return;const L=kCj(x).filter(y=>!shown.has(y));if(L.length){const ja=kCj(x).some(y=>shown.has(y));   // «outro(s) cônjuge(s)» só se já se mostra algum cônjuge da pessoa
    cjl[tk]=L;cjo[tk]=ja;cjb.push([tk,x,`${L.length>1?L.length+' ':''}${ja?(cjSx(L)==='F'?(L.length>1?'outras ':'outra '):(L.length>1?'outros ':'outro ')):''}${conjN(L)} ${side==='l'?'◀':'▶'}`,side])}};
  rows.forEach((r,k)=>r.forEach((x,j)=>addcj(`a${k}_${j}`,x,'r')));sps.forEach((x,i)=>addcj(`s${i}`,x,cjL(i)?'l':'r'));
  fl.forEach((c,i)=>{kCj(c).forEach((x,j)=>addcj(`c${i}s${j}`,x,'r'));kFl(c).forEach((g,j)=>addcj(`g${i}_${j}`,g,'r'))});
  // também as pessoas abertas pelos botões «ascendentes»/«descendentes» (ex.: a mãe do cônjuge de um filho) têm botões de cônjuges e irmãos
  xkind.forEach((k,y)=>{addcj('x_'+y,y,'r');const L=(BY[y]?.ir||[]).filter(kOk);if(L.length)sibs.push(['x_'+y,y,`${L.length} ${irmL(L,L.length)}`,'r'])});
  // «descendentes»: filhos de quem está na árvore que a árvore não mostra (antepassados, cônjuges, cônjuges dos filhos e netos)
  const DIRS=new Set(['r',...pedTk,...Object.keys(DN)]);   /* linha direta da âncora: só aqui ▲/▼ alargam a árvore (Tiago 30/11) */
  const dsb=[],dsl={},dso={};{const addds=(tk,x)=>{if(x===null||x===undefined)return;const xp=TREE_EXP.has('ds:'+x),D2=kFl(x).filter(y=>!shown.has(y));if(D2.length||(xp&&kFl(x).length)){dsl[tk]=D2;dso[tk]=!xp&&kFl(x).some(y=>shown.has(y));dsb.push([tk,x,dso[tk],!dso[tk]&&DIRS.has(tk),xp])}};   // «outros descendentes» se já se mostra algum filho da pessoa (Tiago, 22/11)
    rows.forEach((r,k)=>r.forEach((x,j)=>addds(`a${k}_${j}`,x)));sps.forEach((x,i)=>addds(`s${i}`,x));fl.forEach((c,i)=>{kCj(c).forEach((x,j)=>addds(`c${i}s${j}`,x));kFl(c).forEach((g,j)=>addds(`g${i}_${j}`,g))});xkind.forEach((k,y)=>addds('x_'+y,y))}
  // botões dentro das caixas (irmãos, cônjuges, descendentes), um por baixo do outro, por baixo do «ancorar aqui» (Tiago, 22/11)
  // «outros»: relações que não são parentesco (protegido/a de…, Tiago 30/11): janela como irmãos/cônjuges
  const rob=[];tin0._rol={};tin0._rorel={};for(const [id,tk] of tkOf){const ro=BY[id]?.ro;if(!ro||!ro.length||!tin0.querySelector(`[data-tk="${tk}"]`))continue;rob.push([tk,id]);tin0._rol[tk]=[...new Set(ro.map(r=>r.id))];tin0._rorel[tk]=Object.fromEntries(ro.map(r=>[String(r.id),r.rel]))}
  tin0._rob=rob;
  // irmãos: só contam os que NÃO estão desenhados na árvore; «outros irmãos» se algum já está (Tiago 30/11)
  const sibLM=id=>{const L=(BY[id]?.ir||[]).filter(kOk);return [L,L.filter(y=>!shown.has(y))]},
    sibLab=(L,M)=>{const w=irmL(M,M.length),ja=M.length<L.length,f=w==='irmã'||w==='irmãs';return `${M.length} ${ja?(f?(M.length>1?'outras ':'outra '):(M.length>1?'outros ':'outro ')):''}${w}`};
  tin0._sbl={};tin0._sbo={};
  for(let i=sibs.length-1;i>=0;i--){const z=sibs[i],[L,M]=sibLM(z[1]);if(!M.length){sibs.splice(i,1);continue}z[2]=sibLab(L,M);tin0._sbl[z[0]]=M;tin0._sbo[z[0]]=M.length<L.length}
  const slots={};sibs.forEach(z=>(slots[z[0]]=slots[z[0]]||[]).push('sib'));cjb.forEach(z=>(slots[z[0]]=slots[z[0]]||[]).push('cj'));tin0._roSib={};rob.forEach(z=>{const sb=sibs.find(y=>y[0]===z[0]);if(sb&&sb[3]!=='r'){const n=(tin0._rol[z[0]]||[]).length;tin0._roSib[z[0]]=Math.ceil((String(sb[2]).length+2)*6.4+16+(`${n} outro${n>1?'s':''} ▶`).length*6.4+16+30);return}(slots[z[0]]=slots[z[0]]||[]).push('ro')});   // «irmãos» à esquerda e «outros» à direita na mesma linha (Tiago 05/12)
  const insb=slots;
  Object.keys(slots).forEach(tk=>{const e=document.querySelector(`#tin [data-tk="${tk}"]`);if(e)e.style.paddingBottom=(6+24*slots[tk].length)+'px'});
  Object.entries(tin0._roSib).forEach(([tk,w])=>{const e=document.querySelector(`#tin [data-tk="${tk}"]`);if(e)e.style.setProperty('--rosib-w',w+'px')});
  dsb.filter(z=>z[3]).forEach(([tk])=>{const e=document.querySelector(`#tin [data-tk="${tk}"]`);if(e)e.style.marginBottom='28px'});   // espaço para o botão «descendentes», que fica por baixo da caixa
  const tin=$('#tin'),draw=(n)=>{tin.querySelectorAll('.tb.cx').forEach(z=>z.classList.remove('cx'));if(TREE_COMPACT)TREE_CXS.forEach(k=>{const z=tin.querySelector(`[data-tk="${k}"]`);if(z)z.classList.add('cx')});sps.forEach((s,i)=>{const e=tin.querySelector(`[data-tk="s${i}"]`);if(!e)return;e.style.marginLeft=e.style.marginRight='';const w=Math.ceil(cjW(A,s)),vis=!TREE_COMPACT||TREE_CXS.has('r')||TREE_CXS.has(`s${i}`);if(vis&&w>12)e.style[cjL(i)?'marginRight':'marginLeft']=Math.max(0,w-(TREE_COMPACT?12:28)+8)+'px'});   // espaço para a data e o local do casamento da âncora, só com o casal aberto (Tiago 05/12)
    const pass=()=>{layPed(tin);layBands(tin);layDesc(tin);treeLines(tin,rows,sps.length,fl.map(c=>[kCj(c).length,kFl(c).length,lsp(c)]),upMore,dnMore,sibs,fg,cjb,insb,asb,dsb)};pass();pass();pass();placeLabs(tin);if(tin.querySelector('.sibrow')&&tin._sibPlace)tin._sibPlace();   // 2.ª e 3.ª passagens: os deslocamentos de centragem dos filhos mudam a posição de quem pediu os pais
    // nenhuma caixa pode ficar cortada à esquerda por causa dos deslocamentos de centragem: a árvore ganha padding-left
    n=typeof n==='number'?n:0;if(n<5){const O=tin.getBoundingClientRect(),LCW=lcw(tin)+6;let m=1e9;tin.querySelectorAll('.tb').forEach(e=>{if(!e.closest('.sibrow'))m=Math.min(m,e.getBoundingClientRect().left-O.left)});
      if(m<LCW){tin._padL=(tin._padL||0)+Math.ceil(LCW-m);if(!tin.querySelector('.sibrow'))tin.style.paddingLeft=tin._padL+'px';draw(n+1)}}};
  // «ascendentes» dos cônjuges (da âncora e dos filhos): os pais deles, se houver na árvore
  const asb=[],asl={};const addas=(tk,x)=>{if(x===null||x===undefined)return;const P2=kPa(x);if(P2.length){asl[tk]=P2;asb.push([tk,x,DIRS.has(tk),TREE_EXP.has('as:'+x)])}};
  sps.forEach((x,i)=>addas(`s${i}`,x));fl.forEach((c,i)=>kCj(c).forEach((x,j)=>addas(`c${i}s${j}`,x)));DSP.forEach(z=>addas(z.tk,z.id));
  upMore.forEach(tk=>{const m=/^a(\d+)_(\d+)$/.exec(tk);if(m)addas(tk,rows[+m[1]][+m[2]])});xkind.forEach((k,y)=>{if(k==='as')addas('x_'+y,y)});   // ascendentes dos antepassados de topo
  // toda a caixa tem o conjunto completo de navegação (Tiago 30/11): irmãos, outros cônjuges, ascendentes, outros descendentes (e «outros»); fora da linha direta abrem janela
  {const has=(L,tk)=>L.some(z=>z[0]===tk);for(const [id,tk] of tkOf){if(!tin0.querySelector(`[data-tk="${tk}"]`))continue;
    {const [L,M]=sibLM(id);if(M.length&&!has(sibs,tk)){sibs.push([tk,id,sibLab(L,M),'r']);tin0._sbl[tk]=M;tin0._sbo[tk]=M.length<L.length}}
    if(!has(cjb,tk))addcj(tk,id,'r');
    if(!has(asb,tk)&&kPa(id).some(x=>!shown.has(x)))addas(tk,id);
    if(!has(dsb,tk)){const D2=kFl(id).filter(y=>!shown.has(y));if(D2.length){dsl[tk]=D2;dso[tk]=kFl(id).some(y=>shown.has(y));dsb.push([tk,id,dso[tk],false,false])}}}
   tin0._asTop=new Set(asb.filter(z=>!z[2]).map(z=>z[0]));   // «▲ ascendentes» no topo da caixa, por cima do nome e da foto (Tiago 05/12)
   tin0._asTop.forEach(tk=>{const e=document.querySelector(`#tin [data-tk="${tk}"]`);if(e)e.classList.add('astop')});dsb.filter(z=>!z[3]).forEach(z=>(slots[z[0]]=slots[z[0]]||[]).push('ds'));
   Object.keys(slots).forEach(tk=>{const e=document.querySelector(`#tin [data-tk="${tk}"]`);if(e)e.style.paddingBottom=(6+24*slots[tk].length)+'px'})}
  tin._bands=[...bands.values()];tin._xg=[...tin._bands.flatMap(b=>b.groups),...pedG];
  tin._ped={nodes:pedNodes,root:['a0_0','a0_1'].filter(t=>pedTk.has(t)),maxD,pad:{}};
  tin._desc={by:DN,root:fl.map((c,i)=>`c${i}`),fg:fg.slice()};
  tin._cgrp=[...new Set(fg)].map(g=>({g,ks:fl.map((c,i)=>fg[i]===g?`c${i}`:null).filter(Boolean)}));   // filhos de cada casal da âncora
  tin._cjl=cjl;tin._cjo=cjo;tin._asl=asl;tin._dsl=dsl;tin._dso=dso;
  // caminho mais curto da âncora até à pessoa base (Tiago, 22/11): as linhas da árvore nesse caminho ficam a vermelho; onde o caminho sai da árvore, o botão fica a vermelho; nos empates ficam todos
  tin._path=null;if(EGO!==A&&BY[EGO]&&!shown.has(EGO)){const has=new Set([...sibs.map(z=>z[0]+'|sib'),...cjb.map(z=>z[0]+'|cj'),...dsb.map(z=>z[0]+'|ds'),...asb.map(z=>z[0]+'|as')]);
    const irm=x=>(BY[x]?.ir||[]).filter(kOk),nb=u=>[...kPa(u).map(v=>[v,'as']),...kFl(u).map(v=>[v,'ds']),...kCj(u).map(v=>[v,'cj']),...irm(u).map(v=>[v,'sib'])];   // v é pai/filho/cônjuge/irmão de u → botão de u
    const dist=src=>{const d=new Map([[src,0]]);let fr=[src];while(fr.length){const nx=[];for(const u of fr)for(const [v] of nb(u))if(!d.has(v)){d.set(v,d.get(u)+1);nx.push(v)}fr=nx}return d};
    const dA=dist(A),dE=dist(EGO),D=dA.get(EGO);
    if(D!==undefined){const hit=[];for(const u of shown){const tu=tkOf.get(u);if(!tu||dA.get(u)+dE.get(u)!==D)continue;
      for(const [v,kd] of nb(u)){if(dE.get(v)!==dE.get(u)-1||dA.get(v)!==dA.get(u)+1)continue;
        if(!shown.has(v)&&has.has(tu+'|'+kd))hit.push({tk:tu,kind:kd,id:v})}}
      if(hit.length)tin._path=hit}}
  tin._draw=draw;if(tin.parentElement)tin.parentElement.onscroll=()=>placeLabs(tin);   // o padding da faixa dos irmãos não muda o tamanho observado: redesenha-se à mão
  draw();
  if(TREE_RO)TREE_RO.disconnect();
  if(window.ResizeObserver){TREE_RO=new ResizeObserver(()=>draw());TREE_RO.observe(tin)}
  // a âncora fica ao centro do ecrã quando a árvore é mais larga do que a janela
  const tr=tin.parentElement,rb=tin.querySelector('[data-tk="r"]');
  if(TREE_KEEP){tr.scrollLeft=TREE_KEEP.x;window.scrollTo(0,TREE_KEEP.y);TREE_KEEP=null}
  else if(rb&&tr.scrollWidth>tr.clientWidth)tr.scrollLeft=rb.offsetLeft+rb.offsetWidth/2-tr.clientWidth/2;
  // nova âncora: a vista vai até ela, ao centro do ecrã (Tiago, 22/11)
  if(TREE_LAST_A!==null&&TREE_LAST_A!==A&&rb)requestAnimationFrame(()=>rb.scrollIntoView({block:'center',inline:'center',behavior:'smooth'}));
  TREE_LAST_A=A;
}
// pedigree dos ascendentes (Tiago 30/11): largura de cada pessoa = soma das larguras das subárvores dos pais; o filho fica centrado na junção dos pais
// (meio entre a caixa do pai e a da mãe), por isso as linhas pais→filho são só verticais; caixas que se tocariam alargam a árvore entre o pai e a mãe do descendente comum
// rótulos das gerações numa coluna própria, fixa à esquerda ao deslizar (Tiago 30/11); a árvore começa à direita da coluna
// intervalo de anos de uma linha de gerações: nascimento (ou batismo) mais antigo → morte mais recente; «hoje» se alguém está vivo (Tiago 30/11)
/* ano de uma data: 4 algarismos mandam; sem eles, número isolado de 1–3 (datas medievais «c. 990», Base v2 17/12; sem lookbehind por causa do Safari) */
const anoDe=s=>{s=String(s||'');const m=/\d{4}/.exec(s)||/(?:^|[^\w\/.])(\d{1,3})(?![\w\/ºª]|\.\S)/.exec(s);return m?+(m[1]||m[0]):null};
const yrOf=(x,T)=>{const F=(BY[x]||{}).f||[];for(const t of T){const f=F.find(g=>g.tipo===t&&anoDe(g.data)!=null);if(f)return anoDe(f.data)}return null};
let YRG={};
function anosLinha(ids,g){YRG[g]=ids;return `<span class="tyr" data-yg="${g}"></span>`}
function anosRaw(ids){const now=new Date().getFullYear();let a=null,b=null,viv=false;
  for(const x of ids||[]){if(x===null||x===undefined||!BY[x])continue;const n=yrOf(x,['Nascimento','Batizado','Batismo']),m=yrOf(x,['Morte','Sepultamento']);
    if(n!==null)a=a===null?n:Math.min(a,n);if(m!==null)b=b===null?m:Math.max(b,m);if(m===null&&n!==null&&now-n<110)viv=true}
  return {a,b,viv}}
// sem datas numa geração: estimativa a partir da geração com nascimentos mais próxima (de preferência a de baixo, mais nova), ± 30 anos por geração (Tiago 30/11)
function fillYrs(root){const now=new Date().getFullYear(),G=Object.keys(YRG).map(Number),R={};G.forEach(g=>R[g]=anosRaw(YRG[g]));
  for(const sp of root.querySelectorAll('.tyr[data-yg]')){const g=+sp.dataset.yg,r=R[g];
    if(r.a!==null||r.b!==null){sp.textContent=`${r.a===null?'?':r.a}–${r.viv?'hoje':r.b===null?'?':r.b}`;continue}
    const ks=G.filter(k=>R[k].a!==null).sort((x,y)=>(Math.abs(x-g)-Math.abs(y-g))||(y-x));if(!ks.length){sp.remove();continue}
    const k=ks[0],dy=30*(g-k),a=R[k].a+dy,b=R[k].b!==null?R[k].b+dy:a+70;
    sp.textContent=`c. ${a}–${b>=now?'hoje':b}`;sp.classList.add('est');sp.title='estimativa: sem datas nesta geração'}}
function placeLabs(tin){const O=tin.getBoundingClientRect(),tr=tin.parentElement,sl=tr?tr.scrollLeft:0,LCW=lcw(tin);
  let col=tin.querySelector(':scope>.tlabcol');if(!col){col=document.createElement('div');col.className='tlabcol';tin.appendChild(col)}
  col.style.left=sl+'px';col.style.width=LCW+'px';col.style.height=tin.offsetHeight+'px';
  const put=(lab,cont)=>{const off=cont?cont.getBoundingClientRect().left-O.left:0;lab.style.left=(sl+4-off)+'px';lab.style.width=(LCW-8)+'px'};
  const tp=tin.querySelector('#tped'),td=tin.querySelector('#tdesc');
  if(tp)tp.querySelectorAll(':scope>.tplab').forEach(l=>put(l,tp));if(td)td.querySelectorAll(':scope>.tdlab').forEach(l=>put(l,td));
  for(const g of [...tin.children].filter(e=>e.classList.contains('tgrp')&&!e.classList.contains('tpedw'))){const lab=g.querySelector(':scope>.tlab'),ref=g.querySelector('[data-tk="r"]')||g.querySelector('.tb');if(lab){lab.classList.add('tlabL');if(ref){const r=ref.getBoundingClientRect();lab.style.top=(r.top-O.top+r.height/2-8)+'px'}put(lab,null)}}}
// descendentes de baixo para cima (Tiago 30/11): unidade = pessoa + cônjuges (à direita, encostados); os filhos de cada casal ficam centrados na junção do casal;
// largura de cada pessoa = a do casal e da subárvore; grupos de irmãos lado a lado, sem se intercalarem; a árvore alarga quando falta espaço
function layDesc(tin){const D=tin._desc,c=tin.querySelector('#tdesc');if(!D||!c)return;
  const CP=tin.classList.contains('compact'),GAP=CP?10:24,V=CP?44:78,TOP=CP?26:34,E=tk=>c.querySelector(`[data-tk="${tk}"]`),W={},RW={},BH={},N=D.by;
  const meas=tk=>{if(W[tk]!==undefined)return;const e=E(tk);if(!e){W[tk]=RW[tk]=BH[tk]=0;return}RW[tk]=e.offsetWidth;BH[tk]=e.offsetHeight;W[tk]=CP&&!e.classList.contains('cx')?e.offsetWidth:Math.max(e.offsetWidth,168)};
  const grp=g=>{const ks=g.kids.map(k=>N[k]).filter(Boolean);ks.forEach(lay);let x=0;const pos=[];ks.forEach((k,i)=>{if(i)x+=GAP;x+=k.L;pos.push(x);x+=k.R});if(!ks.length)return {g,ks,pos:[],gL:0,gR:0,w:0};
    const a=pos[0]-ks[0].L,b=pos[pos.length-1]+ks[ks.length-1].R,mid=(pos[0]-RW[ks[0].tk]/2+pos[pos.length-1]+RW[ks[ks.length-1].tk]/2)/2;   /* centro pelas bordas reais do 1.º e do último filho */
    return {g,ks,pos:pos.map(p=>p-mid),gL:mid-a,gR:b-mid,w:b-a}};
  // cônjuges com filhos alternados à volta da pessoa (1.º à direita, 2.º à esquerda…), cada um encostado com a sua junção; sem filhos nesta vista: do lado de fora (Tiago 30/11)
  function lay(n){meas(n.tk);n.sp.forEach(z=>meas(z.tk));const gl=n.gr.map(grp),gOf=t=>gl.find(o=>o.g.sp===t);
    const comF=n.sp.filter(z=>gOf(z.tk)),semF=n.sp.filter(z=>!gOf(z.tk)),Rs=[],Ls=[];
    const sx0=BY[n.id]?.s;[...comF,...semF].forEach((z,i)=>(sx0==='M'?Rs:sx0==='F'?Ls:(i%2?Ls:Rs)).push(z));   // a mulher fica sempre à direita do marido (Tiago 05/12)
    const yx=z=>{if(!(!TREE_COMPACT||TREE_CXS.has(n.tk)||TREE_CXS.has(z.tk)))return 0;return cjW(n.id,z.id)};const gapR=Rs.map(z=>GAP+yx(z)),gapL=Ls.map(z=>GAP+yx(z));n.inner={};
    const place=()=>{n.rowX={[n.tk]:0};let e=RW[n.tk]/2,ee=W[n.tk]/2,inT=n.tk;
      Rs.forEach((z,i)=>{const sx=ee+gapR[i]+W[z.tk]/2;n.rowX[z.tk]=sx;const o=gOf(z.tk);if(o)o.cx=((n.rowX[inT]+RW[inT]/2)+(sx-RW[z.tk]/2))/2;n.inner[z.tk]=inT;inT=z.tk;ee=sx+W[z.tk]/2});n.R0=ee;
      ee=W[n.tk]/2;inT=n.tk;Ls.forEach((z,i)=>{const sx=-(ee+gapL[i]+W[z.tk]/2);n.rowX[z.tk]=sx;const o=gOf(z.tk);if(o)o.cx=((sx+RW[z.tk]/2)+(n.rowX[inT]-RW[inT]/2))/2;n.inner[z.tk]=inT;inT=z.tk;ee=-sx+W[z.tk]/2});n.L0=ee;
      const nul=gl.find(o=>!o.g.sp);if(nul)nul.cx=0};
    place();
    for(let it=0;it<40;it++){const gs=gl.filter(o=>o.ks.length).sort((a,b)=>a.cx-b.cx);let fix=false;
      for(let k=1;k<gs.length;k++){const a=gs[k-1],b=gs[k],def=(a.cx+a.gR+GAP)-(b.cx-b.gL);if(def<=.5)continue;
        const ib=Rs.findIndex(z=>z.tk===b.g.sp),ia=Ls.findIndex(z=>z.tk===a.g.sp);
        if(ib>=0)gapR[ib]+=Math.ceil(2*def);else if(ia>=0)gapL[ia]+=Math.ceil(2*def);else continue;fix=true;break}
      if(!fix)break;place()}
    n.L=n.L0;n.R=n.R0;for(const o of gl){if(!o.ks.length)continue;n.L=Math.max(n.L,o.gL-o.cx);n.R=Math.max(n.R,o.cx+o.gR)}n.gl=gl}
  // grupos de filhos da âncora: centrados na junção de cada casal da âncora (posição real da linha da âncora)
  const O=tin.getBoundingClientRect(),RR=tk=>{const e=tin.querySelector(`[data-tk="${tk}"]`);return e&&e.getBoundingClientRect()};
  if(!RR('r'))return;const keys=[...new Set(D.fg)],sideOf=o=>!o.g0?'c':CJL_A[+o.g0.slice(1)]?'l':'r';
  // cada grupo de filhos fica centrado por baixo da junção do seu casal; se não couber, o cônjuge afasta-se para fora (esquerda/direita) em vez de o grupo fugir da junção (Tiago 05/12)
  let roots;
  for(let it=0;it<12;it++){const rt=RR('r');
    roots=keys.map(g=>{const ks=D.root.filter((t,i)=>D.fg[i]===g);const o=grp({kids:ks});o.g0=g;let x0=(rt.left+rt.right)/2;
      if(g){const sp=RR(g),n=+g.slice(1),inn=cjInn(n)<0?rt:RR(`s${cjInn(n)}`);if(sp&&inn){const dir=(sp.left+sp.right)>(inn.left+inn.right);x0=((dir?inn.right:sp.right)+(dir?sp.left:inn.left))/2}}
      o.want=x0-O.left;return o});
    const C=roots.filter(o=>sideOf(o)==='c'),R=roots.filter(o=>sideOf(o)==='r').sort((a,b)=>a.want-b.want),L=roots.filter(o=>sideOf(o)==='l').sort((a,b)=>b.want-a.want);
    let pr=-1e9,pl=1e9;C.forEach(o=>{o.cx=o.want;pr=Math.max(pr,o.cx+o.gR);pl=Math.min(pl,o.cx-o.gL)});
    if(!C.length&&L.length&&R.length){const a=L[0].want+L[0].gR,b=R[0].want-R[0].gL;if(a+GAP>b){const m=(a+b)/2;pr=m-GAP/2;pl=m+GAP/2}}
    R.forEach(o=>{o.cx=Math.max(o.want,pr+GAP+o.gL);pr=o.cx+o.gR});
    L.forEach(o=>{o.cx=Math.min(o.want,pl-GAP-o.gR);pl=o.cx-o.gL});
    let moved=false;
    for(const o of [...R,...L]){const d=Math.abs(o.cx-o.want);if(d<=.5)continue;const e=tin.querySelector(`[data-tk="${o.g0}"]`);if(!e)continue;const k=sideOf(o)==='l'?'marginRight':'marginLeft';e.style[k]=((parseFloat(e.style[k])||0)+Math.ceil(2*d))+'px';moved=true}
    if(!moved)break}
  roots.sort((a,b)=>a.cx-b.cx);
  const X={};const put=(n,x)=>{for(const t in n.rowX)X[t]=x+n.rowX[t];for(const o of n.gl)o.ks.forEach((k,i)=>put(k,x+o.cx+o.pos[i]))};
  for(const o of roots)o.ks.forEach((k,i)=>put(k,o.cx+o.pos[i]));
  const dep={};for(const n of Object.values(N)){dep[n.tk]=n.d;n.sp.forEach(z=>dep[z.tk]=n.d)}
  const H={};for(const t in X){meas(t);H[dep[t]]=Math.max(H[dep[t]]||0,BH[t])}
  const top={};let y=TOP;for(const d of Object.keys(H).map(Number).sort((a,b)=>a-b)){top[d]=y;y+=H[d]+V}
  const cl=c.getBoundingClientRect().left-O.left;let mx=0;
  for(const t in X){const e=E(t);if(!e)continue;e.style.left=(X[t]-RW[t]/2-cl)+'px';e.style.top=(top[dep[t]]+(H[dep[t]]-BH[t])/2)+'px';mx=Math.max(mx,X[t]+RW[t]/2-cl)}
  c.querySelectorAll(':scope>.tdlab').forEach(l=>{const d=+l.dataset.dl;if(top[d]!==undefined)l.style.top=(top[d]+H[d]/2-8)+'px'});
  c.style.height=(y-V+12)+'px';c.style.width=Math.max(0,mx+8)+'px';D.roots=roots}
function layPed(tin){const P=tin._ped,c=tin.querySelector('#tped');if(!P||!c||!P.nodes.length)return;
  const CP=tin.classList.contains('compact'),GAP=CP?10:24,V=CP?40:78,TOP=CP?22:34,LG=4,E=tk=>c.querySelector(`[data-tk="${tk}"]`),N={},bw={},rw={},bh={},ch={};
  for(const n of P.nodes){const e=E(n.tk);if(!e)continue;N[n.tk]=n;rw[n.tk]=e.offsetWidth;bw[n.tk]=CP&&!e.classList.contains('cx')?e.offsetWidth:Math.max(e.offsetWidth,168);bh[n.tk]=e.offsetHeight}   // 168: espaço para o botão «outros descendentes» por baixo
  N.ROOT={tk:'ROOT',d:-1,par:P.root};bw.ROOT=0;rw.ROOT=0;
  for(const k in N)for(const t of N[k].par)if(N[t])ch[t]=k;
  const pad=P.pad,par=tk=>(N[tk].par||[]).filter(t=>N[t]);let cx={};
  const gp=tk=>{const ps=par(tk);if(ps.length!==2)return GAP;if(CP&&!ps.some(t=>TREE_CXS.has(t)))return GAP;return GAP+Math.ceil(cjW(E(ps[0])?.dataset.pid,E(ps[1])?.dataset.pid))};   // caixa aberta: espaço para o ano do casamento entre o pai e a mãe (Tiago 05/12)
  for(let it=0;it<40;it++){const W={};
    const wf=tk=>{if(W[tk]!==undefined)return W[tk];const ps=par(tk);const s=ps.reduce((a,t)=>a+wf(t),0)+(ps.length>1?(ps.length-1)*gp(tk)+(pad[tk]||0):0);return W[tk]=Math.max(bw[tk],s)};
    cx={};const place=(tk,x0)=>{const ps=par(tk);if(!ps.length){cx[tk]=x0+wf(tk)/2;return}
      const S=ps.reduce((a,t)=>a+wf(t),0)+(ps.length-1)*gp(tk)+(ps.length>1?(pad[tk]||0):0);let x=x0+(wf(tk)-S)/2;
      ps.forEach((t,i)=>{place(t,x);x+=wf(t)+gp(tk)+(i===0&&ps.length>1?(pad[tk]||0):0)});
      cx[tk]=ps.length>=2?((cx[ps[0]]+rw[ps[0]]/2)+(cx[ps[ps.length-1]]-rw[ps[ps.length-1]]/2))/2:cx[ps[0]]};
    wf('ROOT');place('ROOT',0);
    // sobreposições na mesma geração: alarga entre o pai e a mãe do descendente comum
    let fix=false;for(let d=0;d<=P.maxD&&!fix;d++){const L=Object.keys(N).filter(t=>N[t].d===d).sort((a,b)=>cx[a]-cx[b]);
      for(let i=1;i<L.length;i++){const u=L[i-1],v=L[i],def=(cx[u]+bw[u]/2+GAP)-(cx[v]-bw[v]/2);if(def>.5){const au=new Set();for(let t=u;t;t=ch[t])au.add(t);let w=v;while(w&&!au.has(w))w=ch[w];const lca=w||'ROOT';pad[lca]=(pad[lca]||0)+Math.ceil(def);fix=true;break}}}
    if(!fix)break}
  const H={};for(const k in N)if(k!=='ROOT')H[N[k].d]=Math.max(H[N[k].d]||0,bh[k]);
  const top={};let y=TOP;for(let d=P.maxD;d>=0;d--){top[d]=y;y+=(H[d]||0)+V}
  const ks=Object.keys(N).filter(k=>k!=='ROOT'),minL=Math.min(...ks.map(k=>cx[k]-bw[k]/2)),maxR=Math.max(...ks.map(k=>cx[k]+bw[k]/2));
  for(const k of ks){const e=E(k);e.style.left=(LG+cx[k]-rw[k]/2-minL)+'px';e.style.top=(top[N[k].d]+((H[N[k].d]||0)-bh[k])/2)+'px'}
  c.querySelectorAll('[data-gl]').forEach(l=>{const d=+l.dataset.gl;l.style.top=(top[d]+(H[d]||0)/2-8)+'px'});
  c.style.width=(LG+maxR-minL+8)+'px';c.style.height=(y-V+8)+'px'}
// faixas dos níveis expandidos: cada grupo fica por cima/por baixo de quem o pediu, sem se sobreporem (Tiago, 22/11)
function layBands(tin,again){again=again||0;if(!again){tin._lastGap=undefined;tin._gapStop=false}
  let need=0,gapN=0,ugN=0,ugK=null;
  for(const [k,v] of Object.entries(tin._ug||{})){const e=tin.querySelector(`.tunit [data-tk="${k}"]`),u=e&&e.closest('.tunit');if(u)u.style.gap=(28+v)+'px'}   // mais distância entre o filho e o cônjuge, para os pais deste caberem por cima dele sem tapar a âncora
  {const kd=tin.querySelector('.tkids');if(kd)kd.style.columnGap=tin._gapX?(26+tin._gapX)+'px':''}   // folga extra entre os filhos, se for preciso para centrar cada filho por baixo dos pais
  tin.querySelectorAll('.tcenter>[data-tk]').forEach(e=>{e.style.transform=''});   // parte-se sempre do zero: os deslocamentos da passagem anterior não podem contaminar as medições
  // pais abertos de um filho (ou do cônjuge dele) ficam do lado da linha da âncora mais próximo desse filho (decidido pela posição real)
  {const tc=tin.querySelector('.tcenter');if(tc){const rg=(tin._bands||[]).filter(b=>b.id==='rd:anc').flatMap(b=>b.groups).filter(g=>/^c\d+/.test(g.fromTk)),kc=[...tin.querySelectorAll('.tunit>[data-tk]')].filter(e=>/^c\d+$/.test(e.dataset.tk)).map(e=>{const q=e.getBoundingClientRect();return q.left+q.width/2-(parseFloat((/translateX\((-?[\d.]+)px/.exec(e.closest('.tunit').style.transform)||[])[1])||0)});
      if(rg.length&&kc.length){const mid=(Math.min(...kc)+Math.max(...kc))/2;rg.forEach(g=>g.ids.forEach(y=>{const e=tin.querySelector(`[data-tk="x_${y}"]`);if(e)e.style.transform=''}));
        const items=rg.map(g=>{const f=tin.querySelector(`[data-tk="${g.fromTk}"]`),q=f&&f.getBoundingClientRect(),bx=g.ids.map(y=>tin.querySelector(`[data-tk="x_${y}"]`)).filter(Boolean);return {g,bx,cx:q?q.left+q.width/2-(parseFloat((/translateX\((-?[\d.]+)px/.exec((f.closest('.tunit')||{style:{}}).style.transform)||[])[1])||0):0}}).sort((a,c)=>a.cx-c.cx);
        const anc=[...tc.children].filter(e=>!(e.dataset.tk||'').startsWith('x_')),first=anc[0],last=anc[anc.length-1];let lastR=last;
        for(const it of items){const left=it.cx<mid;it.g.side=left?'l':'r';if(left)it.bx.forEach(e=>tc.insertBefore(e,first));else it.bx.forEach(e=>{tc.insertBefore(e,lastR.nextSibling);lastR=e})}}}}
  // filho centrado sob o meio dos pais (Tiago 30/11): a âncora fica com o centro no ponto médio dos pais (o cônjuge fica ao lado, sem a empurrar);
  // depois o conjunto dos filhos fica centrado sob o meio do casal. Sem pais à vista, mantém-se a regra de 22/11 (âncora e cônjuge centrados entre os filhos).
  {const tc=tin.querySelector('.tcenter'),kd=tin.querySelector('.tkids');if(tc){tc.style.transform='';if(kd)kd.style.transform='';
    const Q=e=>e&&e.getBoundingClientRect(),cx=q=>q.left+q.width/2,rtE=tin.querySelector('[data-tk="r"]'),G=tin._cgrp||[];
    const couple=()=>{const r=Q(rtE);let x0=cx(r);const g=G.length===1?G[0].g:null;if(g){const sp=Q(tin.querySelector(`[data-tk="${g}"]`)),n=+g.slice(1),inn=cjInn(n)<0?r:Q(tin.querySelector(`[data-tk="s${cjInn(n)}"]`));if(sp&&inn){const dir=cx(sp)>cx(inn);x0=((dir?inn.right:sp.right)+(dir?sp.left:inn.left))/2}}return x0};
    const kids=()=>G.length===1?G[0].ks.map(k=>Q(tin.querySelector(`.tunit [data-tk="${k}"]`))).filter(Boolean):[];
    const pa=['a0_0','a0_1'].map(k=>Q(tin.querySelector(`[data-tk="${k}"]`))).filter(Boolean).sort((a,b)=>a.left-b.left);
    if(rtE&&pa.length){const tgt=pa.length===2?(pa[0].right+pa[1].left)/2:cx(pa[0]),dx=tgt-cx(Q(rtE));if(Math.abs(dx)>.5)tc.style.transform=`translateX(${dx}px)`;
      const ks=kids();if(kd&&ks.length>1){const d2=couple()-(Math.min(...ks.map(cx))+Math.max(...ks.map(cx)))/2;if(Math.abs(d2)>.5)kd.style.transform=`translateX(${d2}px)`}}
    else if(rtE){const ks=kids();if(ks.length>1){const dx=(Math.min(...ks.map(cx))+Math.max(...ks.map(cx)))/2-couple();if(Math.abs(dx)>.5)tc.style.transform=`translateX(${dx}px)`}}
    {const L0=tin.getBoundingClientRect().left+4,ls=[tc.firstElementChild,...(kd?kd.querySelectorAll('.tb'):[])].filter(Boolean).map(e=>Q(e).left);if(ls.length)need=Math.max(need,L0-Math.min(...ls))}}}
  for(const b of tin._bands||[]){const el=tin.querySelector(`.tband[data-band="${b.id}"]`);if(!el)continue;el.style.marginLeft=tin._padL&&!tin.querySelector('.sibrow')?-tin._padL+'px':'';const E=el.getBoundingClientRect();let H=0,right=-1e9;
    const G=b.groups.map(g=>{const f=tin.querySelector(`[data-tk="${g.fromTk}"]`),fr=f&&f.getBoundingClientRect(),bx=g.ids.map(y=>el.querySelector(`[data-tk="x_${y}"]`)).filter(Boolean),ws=bx.map(e=>e.offsetWidth);
      return {cx:fr?(fr.left+fr.right)/2-E.left:E.width/2,off:g.kind==='as'&&bx.length===2?ws[0]+8:null,bx,ws,w:ws.reduce((a,x)=>a+x,0)+Math.max(0,bx.length-1)*16}}).sort((a,c)=>a.cx-c.cx);
    if(G.length)need=Math.max(need,4-(G[0].cx-(G[0].off??G[0].w/2)));   // o grupo centrado sobre quem o pediu não cabe à esquerda: a árvore desloca-se para a direita
    for(const g of G){const l=Math.max(g.cx-(g.off??g.w/2),right+24,4);let x=l;g.bx.forEach((e,i)=>{e.style.left=x+'px';e.style.top='30px';x+=g.ws[i]+16;H=Math.max(H,e.offsetHeight)});right=l+g.w}
    el.style.height=(H+60)+'px'}
  // pais/filhos abertos na linha de outra geração: ficam por cima/por baixo de quem os pediu (o meio do casal na vertical da pessoa), sem tapar as caixas vizinhas
  {const O=tin.getBoundingClientRect(),rds=(tin._bands||[]).filter(b=>b.id.startsWith('rd:')),box=g=>g.ids.map(y=>tin.querySelector(`[data-tk="x_${y}"]`)).filter(Boolean);
    rds.forEach(b=>b.groups.forEach(g=>box(g).forEach(e=>{e.style.transform=''})));
    tin.querySelectorAll('.tcenter>[data-tk]').forEach(e=>{e.style.transform=''});
    const ord=rds.flatMap(b=>b.groups).sort((a,c)=>{const f=x=>{const e=tin.querySelector(`[data-tk="x_${x.ids[0]}"]`);return e?e.getBoundingClientRect().left:0};return f(a)-f(c)});
    for(const g of ord){const f=tin.querySelector(`[data-tk="${g.fromTk}"]`),bx=box(g);if(!f||!bx.length)continue;
      const F=f.getBoundingClientRect(),r0=bx[0].getBoundingClientRect(),r1=bx[bx.length-1].getBoundingClientRect(),mid=bx.length===2?(r0.right+r1.left)/2:(r0.left+r1.right)/2;let dx=(F.left+F.right)/2-mid;
      const host=e=>e.parentElement.classList.contains('tcenter')?e:e.parentElement,h0=host(bx[0]),sib=[...h0.parentElement.children].filter(c=>c.style.gridRow===h0.style.gridRow&&!bx.some(e=>host(e)===c)).map(c=>c.getBoundingClientRect());
      if(bx[0].parentElement.classList.contains('tcenter')){   // linha da âncora: o filho manda; o que estiver no caminho (a âncora, o cônjuge, outros pais) é empurrado para o lado
        const tr=(e,d)=>{const m=/translateX\((-?[\d.]+)px/.exec(e.style.transform||'');e.style.transform=`translateX(${(m?+m[1]:0)+d}px)`};
        const els=[...h0.parentElement.children].filter(c=>!bx.includes(c));
        const um=/^(c\d+)s\d+$/.exec(g.fromTk);
        if(dx>0){const nx=els.filter(e=>e.getBoundingClientRect().left>=r1.right-1),L=nx.length?Math.min(...nx.map(e=>e.getBoundingClientRect().left)):1e9,push=Math.max(0,r1.right+dx+16-L);if(push>0){if(um&&!(tin._cgrp||[]).some(q=>q.ks.length>1)){ugN=Math.max(ugN,push);ugK=um[1];dx=Math.max(0,dx-push)}else if(nx.some(e=>(e.dataset.tk||'').startsWith('x_'))){gapN=Math.max(gapN,push);dx=Math.max(0,dx-push)}else nx.forEach(e=>tr(e,push))}}
        else if(dx<0){const pv=els.filter(e=>e.getBoundingClientRect().right<=r0.left+1),R2=pv.length?Math.max(...pv.map(e=>e.getBoundingClientRect().right)):-1e9,push=Math.max(0,R2+16-(r0.left+dx));if(push>0){if(um&&!(tin._cgrp||[]).some(q=>q.ks.length>1)){ugN=Math.max(ugN,push);ugK=um[1];dx=Math.min(0,dx+push)}else if(pv.some(e=>(e.dataset.tk||'').startsWith('x_'))){gapN=Math.max(gapN,push);dx=Math.min(0,dx+push)}else pv.forEach(e=>tr(e,-push))}}}
      else
      if(dx>0){const nx=sib.filter(r=>r.left>=r1.right-1).map(r=>r.left);if(nx.length)dx=Math.min(dx,Math.max(0,Math.min(...nx)-16-r1.right))}
      else{const pv=sib.filter(r=>r.right<=r0.left+1).map(r=>r.right);if(pv.length)dx=-Math.min(-dx,Math.max(0,r0.left-16-Math.max(...pv)))}
      {const want=(F.left+F.right)/2-mid;if(Math.abs(want-dx)>.5&&h0.classList.contains('tcenter')||Math.abs(want-dx)>.5&&bx[0].parentElement.classList.contains('tcenter'))gapN=Math.max(gapN,Math.abs(want-dx))}
      if(Math.abs(dx)>.5)bx.forEach(e=>e.style.transform=`translateX(${dx}px)`);
      need=Math.max(need,O.left+4-(r0.left+dx))}}
  if(ugN>.5&&again<10&&(tin._ug&&tin._ug[ugK]||0)<700){tin._ug=tin._ug||{};tin._ug[ugK]=(tin._ug[ugK]||0)+Math.ceil(ugN);layBands(tin,again+1);return}
  if(gapN>.5&&again<10&&!tin._gapStop){   // só se a folga ajudar de facto (senão desfaz e pára)
    if(tin._lastGap!==undefined&&gapN>=tin._lastGap-1){tin._gapX=Math.max(0,(tin._gapX||0)-tin._lastInc);tin._gapStop=true;layBands(tin,again+1);return}
    tin._lastGap=gapN;tin._lastInc=Math.min(Math.ceil(gapN*2),600);tin._gapX=Math.min((tin._gapX||0)+tin._lastInc,900);layBands(tin,again+1);return}
  if(need>.5&&again<10){tin._padL=(tin._padL||0)+Math.ceil(need);if(!tin.querySelector('.sibrow'))tin.style.paddingLeft=tin._padL+'px';layBands(tin,again+1)}
}
function treeLines(tin,rows,nsp,fl,upMore,dnMore,sibs,fg,cjb,insb,asb,dsb){
  const svg=tin.querySelector('#tsvg');if(!svg||!tin.isConnected)return;
  const O=tin.getBoundingClientRect();
  tin.querySelectorAll('.tb').forEach(e=>{e.style.translate=''});   // afastamentos do ano do casamento recalculados em cada desenho
  const R=tk=>{const e=tin.querySelector(`[data-tk="${tk}"]`);if(!e)return null;const r=e.getBoundingClientRect();return {l:r.left-O.left,r:r.right-O.left,t:r.top-O.top,b:r.bottom-O.top,cx:(r.left+r.right)/2-O.left,cy:(r.top+r.bottom)/2-O.top,el:e,pid:e.dataset.pid}};
  const P=[],C=[],G=[];   // G: troços confirmados por assento [d, classe, dica]
  const okPa=(ch,pa)=>ch&&pa&&BY[ch.pid]?.ok_pais?.[String(pa.pid)];
  const nobPa=(ch,pa)=>ch&&pa&&!okPa(ch,pa)&&BY[ch.pid]?.nob_pais?.[String(pa.pid)];
  const okCj=(a,b)=>a&&b&&(BY[a.pid]?.fm||[]).find(m=>String(m.c)===String(b.pid))?.ok_assento;
  const YR=[];   // ano do casamento sobre o traço do casal (Tiago 05/12): só o ano; «c. AAAA» se aproximado; nada sem casamento
  const cjAno=(a,b)=>a&&b?cjAnoId(a.pid,b.pid):'';
  const yrVis=(l,r)=>!tin.classList.contains('compact')||[l,r].some(b=>b.el&&b.el.classList.contains('cx'));   // data e local do casamento só com uma das caixas do casal aberta (Tiago 05/12)
  const sep=(a,b)=>{if(!a||!b||!yrVis(a,b))return[a,b];const t=cjAno(a,b);if(!t)return[a,b];if(a.cx>b.cx)[a,b]=[b,a];const need=t.length*5.8+12,gap=b.l-a.r;if(gap>=need)return[a,b];const d=(need-gap)/2,sh=(e,x)=>{const c=parseFloat(e.style.translate)||0;e.style.translate=(c+x)+'px 0'};   // o ano do casamento abre espaço entre os cônjuges (Tiago 05/12)
    sh(a.el,-d);sh(b.el,d);return[R(a.el.dataset.tk),R(b.el.dataset.tk)]};
  const yrTxt=(l,r,ym)=>{if(!yrVis(l,r))return;const t=cjAno(l,r),lc=cjLocId(l.pid,r.pid),cS=cjSrc(l.pid,r.pid),cs=cS.length?' src':'',ca=cS.length?` data-sp="c" data-a="${esc(l.pid)}" data-b="${esc(r.pid)}" role="button" tabindex="0"`:'',x=(l.r+r.l)/2,w=r.l-l.r;if(lc&&w>=lc.length*5.8+4)YR.push(`<text x="${x}" y="${ym-3}" text-anchor="middle" class="cjyr${cs}"${ca}>${esc(lc)}</text>`);if(t&&w>=t.length*5.8+4)YR.push(`<text x="${x}" y="${ym-(lc&&w>=lc.length*5.8+4?15:3)}" text-anchor="middle" class="cjyr${cs}"${ca}>${t}</text>`)};   // ano e, por baixo dele, o local do casamento (Tiago 05/12)
  const push=(d,arr,ok,cls)=>{if(ok)G.push([d,cls||'ok',ok]);else arr.push(d)};
  const pushN=(d,arr,ok,nob)=>{if(ok)G.push([d,'ok',ok]);else if(nob)G.push([d,'nob',nob,1]);else arr.push(d)};
  // pais (dois de cima) ligados ao filho (em baixo), em cotovelo
  const my=(a,b)=>(Math.max(a.t,b.t)+Math.min(a.b,b.b))/2;   // altura comum às duas caixas: o traço entre cônjuges é sempre horizontal
  const fam=(ps,ch)=>{ps=ps.filter(Boolean).sort((a,b)=>a.cx-b.cx);if(!ps.length||!ch)return;
    const y=ch.t-11;
    if(ps.length===2&&ps[0].r<ps[1].l){const ym=my(ps[0],ps[1]),m=(ps[0].r+ps[1].l)/2;   // casal: traço horizontal entre os dois e a linha do filho sai do meio
      push(`M${ps[0].r},${ym}H${ps[1].l}`,C,okCj(ps[0],ps[1]),'okcj');yrTxt(ps[0],ps[1],ym);const k=okPa(ch,ps[0])&&okPa(ch,ps[1])?okPa(ch,ps[0]):'';
      pushN(`M${m},${ym}V${y}M${Math.min(m,ch.cx)},${y}H${Math.max(m,ch.cx)}M${ch.cx},${y}V${ch.t}`,P,k,!k&&nobPa(ch,ps[0])&&nobPa(ch,ps[1])?nobPa(ch,ps[0]):'');return}
    const xs=ps.map(p=>p.cx).concat([ch.cx]);
    for(const p of ps)pushN(`M${p.cx},${p.b}V${y}`,P,okPa(ch,p),nobPa(ch,p));
    push(`M${Math.min(...xs)},${y}H${Math.max(...xs)}M${ch.cx},${y}V${ch.t}`,P,ps.some(p=>okPa(ch,p))?ps.map(p=>okPa(ch,p)).find(Boolean):'')};
  rows.forEach((r,k)=>{for(let j=0;j<r.length;j+=2){const ch=R(k?`a${k-1}_${j>>1}`:'r');fam([R(`a${k}_${j}`),R(`a${k}_${j+1}`)],ch)}});
  tin.querySelectorAll('[data-ctr]').forEach(e=>{e.style.transform='';e.removeAttribute('data-ctr')});   /* filhos e netos: posições do layDesc (Tiago 30/11) */
  // casamento da âncora: traço entre os cônjuges
  const rt=R('r');
  for(let i=0;i<nsp;i++){const s=R(`s${i}`),inn=cjInn(i)<0?rt:R(`s${cjInn(i)}`);if(s&&inn){push(s.l<inn.l?`M${s.r},${my(s,inn)}H${inn.l}`:`M${inn.r},${my(s,inn)}H${s.l}`,C,okCj(rt,s),'okcj');const i2={...inn,pid:rt.pid};yrTxt(s.l<inn.l?s:i2,s.l<inn.l?i2:s,my(s,inn))}}   // data e local do casamento da âncora, dos dois lados (Tiago 05/12)   // cônjuges de um lado e do outro da âncora (1.º à direita, 2.º à esquerda…), ligados a ela
  // filhos: descem do meio do traço entre a pessoa e o cônjuge de quem são filhos (ou da pessoa, se o outro progenitor não é um cônjuge mostrado)
  if(rt&&fl.length){for(const g of [...new Set(fg||[])]){
    const ks=fl.map((c,i)=>fg[i]===g?R(`c${i}`):null).filter(Boolean);if(!ks.length)continue;
    let x0=rt.cx,y0=rt.b;
    if(g){const sp=R(g),n=+g.slice(1),inn=cjInn(n)<0?rt:R(`s${cjInn(n)}`);if(sp&&inn){const dir=sp.cx>inn.cx;x0=((dir?inn.r:sp.r)+(dir?sp.l:inn.l))/2;y0=my(sp,inn)}}
    const y=Math.min(...ks.map(k=>k.t))-11,xs=ks.map(k=>k.cx).concat([x0]);
    const sp0=g?R(g):null,okk=k=>okPa(k,rt)&&(!sp0||okPa(k,sp0))?okPa(k,rt):'';
    push(`M${x0},${y0}V${y}M${Math.min(...xs)},${y}H${Math.max(...xs)}`,P,ks.every(okk)?okk(ks[0]):'');for(const k of ks)push(`M${k.cx},${y}V${k.t}`,P,okk(k))}}
  // descendentes (layDesc): traço de casamento entre a pessoa e cada cônjuge (encostados, à direita); os filhos de cada casal descem da junção
  for(const n of Object.values(tin._desc?.by||{})){const pb=R(n.tk);if(!pb)continue;
    for(const z of n.sp){const b=R(z.tk),inn=R((n.inner||{})[z.tk]||n.tk);if(!b||!inn)continue;const l=b.cx<inn.cx?b:inn,r=b.cx<inn.cx?inn:b;push(`M${l.r},${my(l,r)}H${r.l}`,C,okCj(pb,b),'okcj');yrTxt(l,r,my(l,r))}
    for(const o of n.gl||[]){const ks=o.ks.map(k=>R(k.tk)).filter(Boolean);if(!ks.length)continue;let x0=pb.cx,y0=pb.b,sp=null;
      if(o.g.sp){sp=R(o.g.sp);const inn=R((n.inner||{})[o.g.sp]||n.tk);if(sp&&inn){const l=sp.cx<inn.cx?sp:inn,r=sp.cx<inn.cx?inn:sp;x0=(l.r+r.l)/2;y0=my(l,r)}}
      const y=Math.min(...ks.map(k=>k.t))-11,xs=ks.map(k=>k.cx).concat([x0]),okk=k=>okPa(k,pb)&&(!sp||okPa(k,sp))?okPa(k,pb):'';
      push(`M${x0},${y0}V${y}M${Math.min(...xs)},${y}H${Math.max(...xs)}`,P,ks.every(okk)?okk(ks[0]):'');for(const k of ks)push(`M${k.cx},${y}V${k.t}`,P,okk(k))}}
  // caminho até à pessoa base: troços a vermelho por cima das linhas normais
  // níveis expandidos: pais por cima / filhos por baixo da pessoa
  for(const g of tin._xg||[]){const f=R(g.fromTk);if(!f)continue;if(g.kind==='as')fam(g.ids.map(y=>R('x_'+y)),f);else g.ids.forEach(y=>fam([f],R('x_'+y)))}
  const BT=[];
  const pos=(tk,kind)=>{if(kind==='ro'&&tin._roSib&&tin._roSib[tk])kind='sib';const sl=insb&&insb[tk]||[],n=sl.length,i=sl.indexOf(kind);return 6+24*(n-i)};   // distância do fundo da caixa ao fundo do botão... (ver top)
  const CP=tin.classList.contains('compact'),big=tk=>{const e=tin.querySelector(`[data-tk="${tk}"]`);return !CP||!e||e.classList.contains('cx')};   // vista compacta: só a âncora e a caixa aberta têm os botões completos
  for(const [tk,id,n,sd] of sibs||[]){const b=R(tk);if(!b||CP&&!big(tk))continue;   /* vista compacta: as janelas só nas caixas abertas (Tiago 30/11) */
    const lft=tk==='r'&&nsp>=2?R(`s${nsp%2?nsp-2:nsp-1}`):null;void lft;
    BT.push(`<button type="button" class="tmbtn tm-sib" data-act="sib" data-tk="${tk}" data-in="1" data-side="${sd||'l'}" style="${sd==='r'?`left:${b.r-7}px;transform:translateX(-100%)`:`transform:none;left:${b.l+7}px`};top:${b.b-pos(tk,'sib')-2}px" title="Mostrar os irmãos">${sd==='r'?`${n} ▶`:`◀ ${n}`}</button>`)}
  for(const [tk,id] of tin._rob||[]){const b=R(tk);if(!b||CP&&!big(tk))continue;const n=(tin._rol[tk]||[]).length;BT.push(`<button type="button" class="tmbtn tm-ro" data-act="ro" data-tk="${tk}" data-side="r" style="left:${b.r-7}px;top:${b.b-pos(tk,'ro')-2}px;transform:translateX(-100%)" title="Outras relações (não são parentesco)">${n} outro${n>1?'s':''} ▶</button>`)}
  for(const [tk,id,lab,side] of cjb||[]){const b=R(tk);if(!b||CP&&!big(tk))continue;BT.push(`<button type="button" class="tmbtn tm-cj" data-act="cj" data-tk="${tk}" data-side="${side}" style="left:${b.r-7}px;top:${b.b-pos(tk,'cj')-2}px;transform:translateX(-100%)" title="Mostrar ${cjSx(tin._cjl[tk])==='F'?(tin._cjl[tk].length>1?'as':'a'):(tin._cjl[tk].length>1?'os':'o')} ${conjN(tin._cjl[tk])}">${lab}</button>`)}
  for(const [tk,id,ou,ex,on] of dsb||[]){const b=R(tk);if(!b||CP&&!ex&&!big(tk))continue;const sm=!big(tk);
    if(!ex){BT.push(`<button type="button" class="tmbtn tm-ds" data-act="ds" data-tk="${tk}" data-in="1" style="left:${b.l+7}px;top:${b.b-pos(tk,'ds')-2}px;transform:none" title="Mostrar os ${ou?'outros ':''}descendentes (janela)">▼ ${ou?'outros ':''}descendentes</button>`);continue}   /* fechadas: só o ▼ que alarga; abertas: também «outros descendentes» */BT.push(`<button type="button" class="tmbtn tm-ds${on?' xpd':''}${sm?' tmsm':''}" data-act="ds" data-tk="${tk}"${ex?' data-xp="1"':''} style="left:${sm?b.r-2:b.cx}px;top:${sm?b.b+2:b.b+8}px;transform:translateX(${sm?'-100%':'-50%'})" title="${ex?(on?'Recolher este nível':'Mostrar mais um nível só deste ramo'):'Mostrar os outros descendentes'}">${sm?'▼':`▼ ${ou?'outros ':''}descendentes`}</button>`)}
  for(const [tk,id,ex,on] of asb||[]){const b=R(tk);if(!b||CP&&!ex&&!big(tk))continue;const sm=!big(tk);
    if(!ex){BT.push(`<button type="button" class="tmbtn tm-as" data-act="as" data-tk="${tk}" data-in="1" style="left:${b.l+7}px;top:${b.t+6}px;transform:none" title="Mostrar os ascendentes (janela)">▲ ascendentes</button>`);continue}BT.push(`<button type="button" class="tmbtn tm-as${on?' xpd':''}${sm?' tmsm':''}" data-act="as" data-tk="${tk}"${ex?' data-xp="1"':''} style="${on||sm?`left:${b.l+(sm?0:2)}px;top:${b.t-(sm?17:24)}px;transform:none`:`left:${b.cx}px;top:${b.t-26}px;transform:translateX(-50%)`}" title="${ex?(on?'Recolher este nível':'Mostrar mais um nível só deste ramo'):'Mostrar os ascendentes'}">${on?(sm?'−':'▲ −'):(sm?'▲':'▲ ascendentes')}</button>`)}   // aberto: botão compacto à esquerda, fora da linha que desce da junção dos pais (Tiago 30/11)
  svg.setAttribute('width',tin.scrollWidth);svg.setAttribute('height',tin.offsetHeight);
  svg.innerHTML=`<path d="${P.join('')}"/>`+(C.length?`<path class="cj" d="${C.join('')}"/>`:'')+G.map(([d,c,t,nb])=>`<path class="${c}" d="${d}"><title>${esc((nb?'Nobiliário publicado — ':'Confirmado por assento — ')+t)}</title></path>`).join('')+YR.join('');
  tin.querySelectorAll('.tmbtn').forEach(e=>e.remove());tin.insertAdjacentHTML('beforeend',BT.join(''));
  {const o=tin.querySelector('.sibrow');if(o){const b=tin.querySelector(`.tm-${o.dataset.kind||'sib'}[data-tk="${o.dataset.tk}"]`);if(b)b.classList.add('on')}}
  for(const q of tin._path||[]){const b=tin.querySelector(`.tm-${q.kind}[data-tk="${q.tk}"]`);if(b&&!b.classList.contains('tm-path')){b.classList.add('tm-path');b.title+=' — caminho até à pessoa associada'}}
}
/* «Pessoa base» escolhida no browser e o seu seletor saíram (Tiago 13/12): a Pessoa associada vem da Gestão */
let LNCUR=null;
// a linha de parentesco vai até à Pessoa associada (Tiago 13/12; antes, desde 05/12, ia até à âncora)
let LNA={a:null};
function lnBase(p){const A=INT&&ANCORA!==null?ANCORA:EGO;   // artifact: parentescos até à âncora escolhida (05/12); webapp: até à Pessoa associada (13/12)
  if(A===EGO||!BY[A])return {ln:p.ln,pr:p.pr,nm:egoNome()};
  if(LNA.a!==A)LNA={a:A,L:egoLines(A),K:egoKin(A)};const q=BY[A],w=String(q.n0||q.n).replace(/\(.*?\)/g,'').trim().split(/\s+/),k=LNA.K.get(p.id);
  return {ln:LNA.L.get(p.id)||[],pr:k?k.pr:'sem ligação conhecida',nm:w[0]+(w.length>1?' '+w[w.length-1]:'')}}
function linha(p,ln){
  const LB=lnBase(p);ln=ln||LB.ln; LNCUR=ln;
  if(!ln.length)return `<span class="muted">Sem ligação conhecida a ${esc(LB.nm)}.</span>`;
  // ln vai do Tiago até à pessoa; mostra-se ao contrário, da pessoa até ao Tiago
  const n=ln.length, steps=[];
  for(let k=n-1;k>=0;k--){
    const q=BY[ln[k][0]];let lab;
    // Tiago 13/12: cada caixa diz o que a pessoa é em relação à caixa SEGUINTE, a caminho da âncora («pai de»); a âncora fecha a linha, sem relação
    if(k===0)lab='';
    else{const t=LTYP[ln[k][1]],pair=LFWD[t]||['',''],rel=q?.s==='F'?pair[1]:q?.s==='M'?pair[0]:ln[k][1];
      lab=`${rel} de`}   // sem o nome: está na caixa seguinte (Tiago 13/12)
    // por cima só «esta pessoa» (1.ª caixa); a relação vem por baixo da caixa que descreve, antes da seta e da seguinte (Tiago 14/12)
    const topo=k===n-1?(n===1?`${esc(LB.nm)} (eu)`:'esta pessoa'):'';
    let arr='';
    if(k<n-1){const e=k+1, can=['ir','sob','prim','tio','tioavo','sobneto'].includes(LTYP[ln[e][1]])&&expandLn(ln,e);
      // verde = ligação pai/mãe → filho confirmada por assento (a mesma regra das linhas da árvore: id do progenitor em filho.ok_pais) (Tiago 30/11)
      const nx=BY[ln[e][0]],t=LTYP[ln[e][1]],okl=q&&nx?(t==='fil'?nx.ok_pais?.[String(q.id)]:t==='par'?q.ok_pais?.[String(nx.id)]:can&&edgeOk(ln,e)?'todos os passos desta ligação':''):'';
      const nobl=!okl&&q&&nx?(t==='fil'?nx.nob_pais?.[String(q.id)]:t==='par'?q.nob_pais?.[String(nx.id)]:''):'';   // âmbar: nobiliário publicado (§20)
      const tt=okl?'Confirmado por assento — '+okl:nobl?'Nobiliário publicado — '+nobl:'';
      arr=can?`<button class="arr arr-x${okl?' ok':nobl?' nob':''}" data-e="${e}" title="${esc((tt?tt+' · ':'')+'Mostrar o caminho completo desta ligação')}">→</button>`:`<span class="arr${okl?' ok':nobl?' nob':''}"${tt?` title="${esc(tt)}"`:' aria-hidden="true"'}>→</span>`}
    const anc=q&&q.id===ancA(),lk=q&&q.ok_assento?` lk-${q.ok_assento}`:q&&q.nob_ref?' lk-nob':'',lkt=q&&q.ok_assento?` title="${esc((q.ok_assento==='pleno'?'Confirmado por assento — ':'Citado num assento — ')+(q.ok_ref||''))}"`:q&&q.nob_ref?` title="${esc('Nobiliário publicado — '+q.nob_ref)}"`:'';
    steps.push(`<div class="step">${arr}<div>${topo?`<div class="rk sx-${esc(q?.s||'')}">${topo}</div>`:''}${q?`<button class="pl${anc?' lk-anc':''}${lk}" data-id="${esc(q.id)}"${lkt}><span title="${esc(q.n)}">${esc(nomeCurto(q))}</span><small>${q.nb?'n. '+esc(q.nb):'n. ?'}${q.nm?' · † '+esc(q.nm):''}</small></button>`:''}${lab?`<div class="rk sx-${esc(q?.s||'')}">${lab}</div>`:''}</div></div>`);
  }
  const ab=ln.some((x,e)=>e>0&&['ir','sob','prim','tio','tioavo','sobneto'].includes(LTYP[x[1]])&&expandLn(ln,e));
  return `<div class="muted">${n-1} passo(s) até ${esc(LB.nm)} · ${esc(LB.pr)}${ab?' · as setas sublinhadas abrem a ligação':''}${ln!==LB.ln?' · <button class="linkbtn" data-reset="1">voltar à linha curta</button>':''}</div><div class="linha">${steps.join('')}</div>`;
}
function bindLinha(p){
  const box=document.querySelector('details.sec[data-k="linha"] > .body'); if(!box)return;
  box.querySelectorAll('.arr-x').forEach(b=>b.onclick=()=>{const nl=expandLn(LNCUR,+b.dataset.e);if(nl){box.innerHTML=linha(p,nl);bindPl(box);bindLinha(p)}});
  box.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>{box.innerHTML=linha(p);bindPl(box);bindLinha(p)});
}
const NOTAVEL=new Set(['Profissão','Ocupação','Educação','Graduação','Degree','Título','Condecoração','Condecoração militar','Prémio','Serviço militar','Military Promotion']);
function fotoBox(p){
  // só quando existe imagem; sem foto não se mostra nada
  const f=p.ft; if(!f||!f.web)return '';
  const img=`<a class="foto" data-mh="${esc(f.web)}" target="_blank" rel="noopener" title="${esc(INT?`Foto: ${f.fonte||''}${f.licenca?' · '+f.licenca:''}${f.autor?' · '+f.autor:''} · ${f.estado_mh==='no_mh'?'no MyHeritage':(LBL[f.estado_mh]||f.estado_mh)}`:'Foto: '+(f.fonte||''))}"><img data-m="${esc(f.web)}" alt="Foto de ${esc(p.n)}"></a>`;
  if(!f.licenca&&!f.autor)return img;
  const src=f.url_pagina?`<a href="${esc(f.url_pagina)}" target="_blank" rel="noopener">fonte</a>`:'';
  return `<figure class="fotof">${img}<figcaption>${f.autor?esc(f.autor)+' · ':''}${esc(f.licenca||'')}${src?' · '+src:''}<br>${pill(f.estado_mh)}${f.mh_tem_outra?' <span class="muted">(o MH tem outra foto principal)</span>':''}</figcaption></figure>`;
}
function notavelTxt(p){const N=(p.dc||[]).filter(d=>/not[aá]vel/i.test(d.campo||'')&&d.decisao==='aprovado'&&d.valor_novo&&d.estado_mh!=='substituida');return N.length?N[N.length-1].valor_novo:''}
function notaveis(p){
  // só o facto principal: a decisão «Notável» aprovada mais recente
  const N=p.dc.filter(d=>/not[aá]vel/i.test(d.campo||'')&&d.decisao==='aprovado'&&d.valor_novo&&d.estado_mh!=='substituida');
  if(!N.length)return '';
  const d=N[N.length-1];
  return `<div class="notavel">${esc(d.valor_novo)}${d.estado_mh!=='no_mh'?' '+pill(d.estado_mh):''}</div>`;
}
// ---------- pop-up da pessoa (v397, Tiago 05/12): clicar no NOME ou na FOTO de uma caixa da árvore abre o resumo; os outros cliques ficam como estavam
let MODAL_ID=null;
function ensureDet(cb){if(!INT||DET||!DETload&&!(BY[MODAL_ID]&&BY[MODAL_ID].dk)){cb&&cb();return}if(!DETload){DETload=true;fetch('det.json').then(r=>r.ok?r.json():{}).catch(()=>({})).then(j=>{DET=j||{};hidrataDet();cb&&cb()})}}   // webapp: fontes/notas já vêm nos dados (exportar.py); artifact: det.json a pedido
function ensureTrans(L,cb){if(!INT)return;if(TR){hidrataTrans();cb&&cb();return}if(L.some(e=>e&&e.tid&&!e.trans)&&!TRload){TRload=true;fetch('trans.json').then(r=>r.ok?r.json():{}).catch(()=>({})).then(j=>{TR=j||{};hidrataTrans();cb&&cb()})}}   // artifact: trans.json a pedido
function modalHtml(p){
  const L=(f)=>[f.data,f.local].filter(Boolean).join(' · ');
  const F=(t)=>(p.f||[]).filter(f=>t.includes(f.tipo)&&(f.data||f.local)).map(f=>`<div class="mrow"><b>${esc(f.tipo==='Batizado'?'Batismo':f.tipo)}</b> ${esc(L(f))}</div>`).join('');
  const prof=[...new Set((p.f||[]).filter(f=>f.tipo==='Profissão'||f.tipo==='Ocupação').map(f=>profCurta({f:[f]})).filter(Boolean))].slice(0,4);
  const cas=(p.fm||[]).flatMap(m=>(m.f||[]).filter(f=>f.tipo==='Casamento').map(f=>`<div class="mrow"><b>Casamento</b> ${esc(L(f))||'—'} <span class="muted">com</span> <button type="button" class="mlk" data-mid="${esc(m.c)}">${esc(BY[m.c]?.n||m.c)}</button></div>`)).join('');
  const lk=(a)=>(a||[]).filter(i=>BY[i]).map(i=>`<button type="button" class="mlk" data-mid="${esc(i)}">${esc(BY[i].n)}</button>`).join(' ')||'<span class="muted">—</span>';
  const nota=notavelTxt(p)||(((p.nt||[]).find(n=>n.texto)||{}).texto||'');
  const f=p.ft&&p.ft.web?`<img class="mfoto" data-m="${esc(p.ft.web)}" alt="Foto de ${esc(p.n)}">`:'';
  const ns=(p.ig||[]).length,nsrc=(p.src||[]).length;
  return `<div class="mhd">${f}<div><h2 id="mtit">${esc(p.n)}${medalha(p)}</h2>${conhecidoPor(p)?`<div class="muted"><i>${esc(conhecidoPor(p))}</i></div>`:''}${prof.length?`<div class="mprof">${prof.map(esc).join(' · ')}</div>`:''}${ordensDe(p).length?`<div class="mord">${ordensDe(p).map(o=>`<div${medOSrc(p,o).length?` class="mo src" data-sp="mo" data-a="${esc(p.id)}" data-o="${esc(o)}" role="button" tabindex="0" title="Ver a fonte da condecoração"`:''}><span class="${medK(o)}">🎖\uFE0F</span> ${esc(o)}</div>`).join('')}</div>`:''}${prA(p)?`<div class="muted">${esc(prA(p))}</div>`:''}</div></div>
  <div class="msec">${F(['Nascimento'])||''}${F(['Batizado','Batismo'])}${cas}${F(['Morte','Sepultamento'])}${!(p.f||[]).some(f=>['Nascimento','Batizado','Batismo','Morte'].includes(f.tipo)&&(f.data||f.local))&&!cas?'<div class="muted">Sem datas conhecidas.</div>':''}</div>
  <div class="msec"><div class="mrow"><b>Pais</b> ${lk(p.pa)}</div><div class="mrow"><b>${(p.cj||[]).some(i=>BY[i])?cap1(conjN(p.cj.filter(i=>BY[i]))):'Cônjuges'}</b> ${lk(p.cj)}</div><div class="mrow"><b>Filhos</b> ${lk(p.fl)}</div></div>
  ${nota?`<div class="msec mnota">${esc(String(nota).slice(0,320))}${String(nota).length>320?'…':''}</div>`:''}
  <div class="msec muted">${ns?ns+(ns>1?' assentos':' assento'):'Sem assentos'}${nsrc?' · '+nsrc+(nsrc>1?' fontes do perfil':' fonte do perfil'):''}</div>
  <div class="mbtns">${CPERFIL?`<button type="button" class="mctr" data-mctr="${esc(p.id)}">Centrar a árvore aqui</button>`:''}<button type="button" class="mfull" data-mfull="${esc(p.id)}">Abrir página completa</button><button type="button" class="mclose">Fechar</button></div>`}
function modalClose(){const m=document.getElementById('pmodal');if(m)m.remove();MODAL_ID=null}
function modalOpen(id){
  const p=BY[id];if(!p)return;MODAL_ID=p.id;
  let m=document.getElementById('pmodal');
  if(!m){m=document.createElement('div');m.id='pmodal';m.className='pmodal';m.innerHTML='<div class="pmbox" role="dialog" aria-modal="true" aria-labelledby="mtit"><button type="button" class="mx" aria-label="Fechar">✕</button><div id="pmbody"></div></div>';document.body.appendChild(m);
    m.addEventListener('click',e=>{if(e.target===m||e.target.closest('.mx,.mclose'))return modalClose();const l=e.target.closest('[data-mid]');if(l)return modalOpen(l.dataset.mid);const c=e.target.closest('[data-mctr]');if(c){const q=BY[c.dataset.mctr];modalClose();if(q){CUR=q.id;if(location.hash==='#arvore')renderTree();else location.hash='arvore'}return}const f=e.target.closest('[data-mfull]');if(f){const i=f.dataset.mfull;modalClose();go(i)}})}
  const draw=()=>{if(fichaEspera(()=>{if(MODAL_ID!=null&&document.getElementById('pmodal'))draw()})){const b=document.getElementById('pmbody');if(b)b.innerHTML=fichaMsg();return}const q=BY[MODAL_ID];if(q){const b=document.getElementById('pmbody');b.innerHTML=modalHtml(q);if(window.APP&&APP.media)APP.media(b)}};draw();ensureDet(draw);ensureTrans(p.ig||[],null);
  const b=m.querySelector('.mclose');b&&b.focus()}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('pmodal')){e.stopPropagation();modalClose()}},true);
document.addEventListener('click',e=>{const t=e.target.closest('#tin .tb .tn[data-go], #tin .tb img');if(!t)return;const b=t.closest('.tb'),n=b&&b.querySelector('.tn[data-go]');if(!n)return;e.preventDefault();e.stopPropagation();modalOpen(n.dataset.go)},true);
function show(p){
  if(fichaEspera()){$('#main').innerHTML=fichaMsg();return}   /* route() volta a chamar show depois de relive() */
  if(INT&&p){if(!DET&&p.dk&&!DETload){DETload=true;fetch('det.json').then(r=>r.ok?r.json():{}).catch(()=>({})).then(j=>{DET=j||{};hidrataDet();if(CUR!=null&&BY[CUR])show(BY[CUR])})}
    if(!TR)ensureTrans(p.ig||[],()=>{if(CUR!=null&&BY[CUR])show(BY[CUR])})}
  if(!p){$('#main').innerHTML='<div class="empty">Pessoa não encontrada.</div>';return}
  FXP=p;CAPV=[];DOCS=docsDe(p);CUR=p.id;document.querySelectorAll('.row').forEach(b=>b.setAttribute('aria-current',b.dataset.id==String(p.id)));
  const c=p.cnt, H=[];
  H.push(`<div class="sec">${INT?`<div class="meta"><span class="mono">${typeof p.id==='number'?'id MyHeritage '+p.id:'por criar no MyHeritage'}</span>${p.cd?'<span class="pill s-info">criada depois de 12/11</span>':''}${p.pc?pill('por_gravar'):''}</div>`:p.mh_id||typeof p.id==='number'?`<div class="meta g-only"><span class="mono">id MyHeritage ${esc(typeof p.id==='number'?p.id:p.mh_id)}</span></div>`:''}
   <div class="hd">${fotoBox(p)}<div class="hdt">${INT&&p.del?`<div class="delban">${pill(p.del.estado_mh==='no_mh'?'no_mh':'por_gravar')} <b>${p.del.estado_mh==='no_mh'?'Apagada no MH':'A apagar no MH'}</b> (${esc(p.del.did)}). Fora da árvore: não conta como antepassado nem como notável.${p.del.nota?`<div class="muted">${esc(p.del.nota)}</div>`:''}</div>`:''}<h2 class="hnome${p.del?' del':''}" title="${esc(p.n)}" aria-label="${esc(p.n)}">${esc(p.n)}${p.ns?` <span class="npfx">${esc(p.ns)}</span>`:''}${medalha(p)}</h2>${p.n0&&p.n0!==p.n?`<div class="nasc muted">${p.s==='F'?'nascida':'nascido'} ${esc(p.n0)}</div>`:''}${notaveis(p)}<div class="ancrow"><button type="button" class="anc-tree" data-arv="${esc(p.id)}" title="Pôr a âncora nesta pessoa e abrir a árvore centrada nela">Árvore</button></div></div></div>
   <div class="meta"><span><strong>${esc(p.pr)}</strong></span>${GESTOR?`<span>Âmbito: <strong>${esc(p.c)}</strong></span>`:''}<span>Geração: <strong>${genLbl(p.g)}</strong></span>${p.r.length?`<span>Ramo: <strong>${esc(p.r.join(' · '))}</strong></span>`:''}<span>Sexo: <strong>${esc(p.s||'?')}</strong></span></div>
   ${INT?`<div class="meta">${PEND.filter(k=>c[k]&&!SEM_PILL.has(k)).map(k=>`<span class="pill s-${k}">${c[k]} ${LBL[k]}</span>`).join('')}${p.cr&&(p.cr.confirmadas||p.cr.por_aplicar)?`<span>Correspondências: ${p.cr.confirmadas||0} confirmadas, ${p.cr.rejeitadas||0} rejeitadas, ${p.cr.por_aplicar||0} por aplicar</span>`:''}</div>`:''}
   ${(()=>{const L=p.nv.filter(x=>x.v!==p.n&&x.v!==p.n0);return L.length?`<div class="kv"><b>Outros nomes:</b> ${L.map(x=>`${esc(x.v)} <span class="muted">(${esc(x.t)})</span>`).join('; ')}</div>`:''})()}</div>`);
  H.push(sec('linha','Linha de parentesco',linha(p)));
  const fam=p.fm.map(m=>{const ff=m.f.filter(f=>f.data||f.local).map(f=>`${f.tipo} ${f.data||''}`).join(', ');return plk(m.c,ff,m.ok_assento?{ok:m.ok_assento}:null)||`<div class="muted">cônjuge desconhecido${ff?' · '+esc(ff):''}</div>`}).join('');
  H.push(sec('familia','Família',`<div class="rels">
   <div><h3>Pais</h3>${p.pa.map(i=>plk(i,'',ligPa(p.id,i))).join('')||'<span class="muted">—</span>'}${provaPais(p)}</div>
   <div><h3>${p.fm.length?cap1(conjN(p.fm.map(m=>m.c))):'Cônjuges'}</h3>${fam||'<span class="muted">—</span>'}</div>
   <div><h3>Filhos (${p.fl.length})</h3>${p.fl.map(i=>plk(i,'',ligPa(i,p.id))).join('')||'<span class="muted">—</span>'}</div>
   <div><h3>Irmãos (${p.ir.length})</h3>${p.ir.slice(0,40).map(i=>plk(i)).join('')||'<span class="muted">—</span>'}</div></div>`));
  const famFacts=p.fm.flatMap(m=>m.f.map(f=>({...f,_g:f.tipo,_sub:BY[m.c]?'com '+BY[m.c].n:'',tipo:f.tipo+(BY[m.c]?' com '+BY[m.c].n:'')})));
  {/* «Notável» não é um facto em si: o distintivo no cabeçalho já o mostra e o que o sustenta (condecoração, cargo) é facto próprio (Tiago 18/12) */
  const FF=[...p.f,...famFacts].filter(f=>!/^not[áa]vel$/i.test(f.tipo||''));H.push(sec('factos',`Factos (${FF.length})`,fgroups(FF)));}
  if(window.APP&&APP.podeContribuir&&APP.podeContribuir(p.id))H.push(sec('contrib','Contribuir',`<div class="contrib" data-pid="${esc(p.id)}"></div>`));   /* contribuições dos utilizadores (Tiago 13/12) */
  if(p.q.length)H.push(sec('questoes',`Questões dos assentos (${p.q.length})`,`<div class="items">${p.q.map(q=>`<div class="item">${pill(q.s)}<div>${esc(q.t)}${q.nt?` <em class="muted">— ${esc(q.nt)}</em>`:''} <span class="mono muted">${escOrig(q.o)}</span></div></div>`).join('')}</div>`));
  if(INT&&p.ex.length)H.push(sec('extracoes',`Extrações de correspondências (${p.ex.length})`,`<div class="items">${p.ex.map(e=>`<div class="item">${pill(e.s)}<div>j${e.j}, lote ${e.l}: ${esc(e.n)}${e.d?`<details><summary>Dados da correspondência</summary><div class="box">${esc(e.d)}</div></details>`:''} <span class="mono muted">${esc(e.o)}</span></div></div>`).join('')}</div>`,true));
  if(p.nt.length)H.push(sec('notas',`Notas (${p.nt.length})`,`<div class="items">${p.nt.map(n=>`<div class="item">${pill(n.s)}<details><summary>${esc(n.k||'nota')} <span class="mono muted">${escOrig(n.o)}</span></summary><div class="box">${esc(n.t)}</div></details></div>`).join('')}</div>`));
  // dupla confirmação (Arquiteto 26/11): assentos que confirmam esta pessoa (campo cf do build, de confirmacoes.jsonl)
  if(p.cf&&p.cf.length){const nA=new Set(p.cf.map(c=>c.f)).size,lig=t=>esc(t).replace(/\b1\d{6}\b/g,i=>BY[+i]?esc(BY[+i].n):i);
    H.push(sec('confirmacoes',`Confirmado por ${nA} assento${nA>1?'s':''}`,`<div class="items">${p.cf.map(c=>`<div class="item"><span class="pill s-${c.g==='confirma'?'no_mh':'por_validar'}">${c.g==='confirma'?'confirma':'confirma em parte'}</span><div>${c.p?`<b>${esc(c.p)}</b> em `:''}${esc(c.a)}${c.b?` <span class="muted">· ${lig(c.b)}</span>`:''} <button class="linkbtn" data-goigf="${esc(c.f)}">ver imagem</button></div></div>`).join('')}</div>`))}
  if(INT&&p.cri.length)H.push(sec('corresp',`Correspondências por aplicar no site (${p.cri.length})`,`<div class="muted">${p.cri.map(x=>`${x.a==='confirm'?'confirmar':'rejeitar'} j${x.j} (lote ${x.l})`).join(' · ')}</div>`,true));
  /* «Fontes» (Tiago 18/12): documentos, capturas e outras fontes debaixo de um só separador */
  if(DOCS)docTitulos(p,DOCS.L);
  /* documentos e capturas dos sites numa só secção (Tiago 18/12) */
  {const W=p.wc||[],nD=DOCS?DOCS.L.length:0;if(nD||W.length)H.push(sec('documentos',`Documentos (${nD+W.length})`,`${nD?DOCS.L.map(d=>docFig(p,d)).join(''):''}${W.length?`${W.map(c=>{
    const b=c.box?`<div class="mark" style="left:${c.box[0]*100}%;top:${c.box[1]*100}%;width:${(c.box[2]-c.box[0])*100}%;height:${(c.box[3]-c.box[1])*100}%"></div>`:'';
    return fonteIt('cap:'+c.img,`${esc((()=>{const s=siteNome(c),tt=capTitF(p,c),tc=String(tt).split(/\s+[–—|·-]\s+/)[0];return s?(tc&&tc!==s&&!/^(biography|apresenta|home)/i.test(tc)?s+' · '+tc:s):tt})())}${c.tipo==='pdf'?` <span class="pill s-info">PDF · p. ${esc(c.pag)}</span>`:''}`,`<figure class="asimg webcap"><a class="frame" data-mh="img/${esc(c.img)}" data-lb="${esc(c.img)}" data-box="${esc(JSON.stringify(c.box||null))}" data-cap="${esc(capCap(c))}" title="Abrir a captura"><div class="in"><img data-m="img/${esc(c.img)}" loading="lazy" alt="${esc(c.titulo||c.u)}">${b}</div></a>
      <figcaption>${(()=>{const fs=capFactos(p,c);return `<div class="prova${fs.length?'':' sem'}">${esc(provaTxt(fs))}</div>`})()}<div class="muted capsrc"><a href="${esc(c.u)}" target="_blank" rel="noopener">${esc(siteNome(c)||c.u.replace(/^https?:\/\/(www\.)?([^/]+).*/,'$2'))}</a> · captura de ${esc(c.data)}${c.achado?` · realce em «${esc(c.achado)}»`:' · sem trecho realçado'}</div>${capCopia(c)}</figcaption></figure>`,'captura')}).join('')}`:''}`))}
  {const FO=fotosOrd(p);if(FO.length)H.push(sec('fotos',`Fotos (${FO.length})`,(FO.length>1?evoHtml(p,FO)+'<div class="evo-minis">':'')+FO.map(c=>`<figure class="asimg foto"><a class="frame" data-mh="img/${esc(c.img)}" data-lb="${esc(c.img)}" data-box="${esc(JSON.stringify(c.box||null))}" data-cap="${esc(anoFoto(c))}" title="Ampliar a foto"><div class="in"><img data-m="img/${esc(c.img)}" loading="lazy" alt="${esc(p.n||'')}, ${esc(anoFoto(c))}">${c.box?`<div class="mark" style="left:${c.box[0]*100}%;top:${c.box[1]*100}%;width:${(c.box[2]-c.box[0])*100}%;height:${(c.box[3]-c.box[1])*100}%"></div>`:''}</div></a><figcaption class="mono muted">${esc(anoFoto(c))}</figcaption></figure>`).join('')+(FO.length>1?'</div>':'')))}
  {const h=outrasFontes(p);if(h)H.push(h)}
  /* decisões no fim, recolhidas, só na vista do Tiago (Tiago 18/12) */
  if(INT&&p.dc&&p.dc.length)H.push(sec('decisoesP',`Decisões (${p.dc.length})`,`<div class="kv"><a class="muted" href="#decisoes-${esc(hk(p.id))}">Ver as ${p.dc.length} decisões desta pessoa →</a></div>`,true));   /* «Outras fontes» recolhido no fim (artifact v575, Tiago 13/12) */
  $('#main').innerHTML=montaFicha(H);aparaDocs($('#main'));
  $('#main').querySelectorAll('[data-goimg]').forEach(b=>b.onclick=()=>{const f=[...$('#main').querySelectorAll('[data-imgdec]')].find(x=>x.dataset.imgdec.split(' ').includes(b.dataset.goimg));if(!f)return;for(let s=f.closest('details');s;s=s.parentElement&&s.parentElement.closest('details'))s.open=true;f.scrollIntoView({behavior:'smooth',block:'center'});f.classList.add('flash');setTimeout(()=>f.classList.remove('flash'),1600)});
  $('#main').querySelectorAll('.webcap .frame').forEach(f=>{const i=f.querySelector('img'),go=()=>{let b=null;try{b=JSON.parse(f.dataset.box||'null')}catch(e){}if(b&&i.offsetHeight)f.scrollTop=Math.max(0,b[1]*i.offsetHeight-80)};i.complete&&i.naturalWidth?go():i.addEventListener('load',go)});   // miniatura deslocada até à marca
  $('#main').querySelectorAll('[data-godoc]').forEach(b=>b.onclick=()=>{const f=document.getElementById('doc-'+b.dataset.godoc);if(!f)return;for(let s=f.closest('details');s;s=s.parentElement&&s.parentElement.closest('details'))s.open=true;
    const Zm=b.dataset.goz?f.querySelector(`.mark[data-z="${b.dataset.goz}"]`):null,alvo=Zm||f,vai=sm=>alvo.scrollIntoView({behavior:sm?'smooth':'auto',block:'center'});vai(true);[700,1500].forEach(ms=>setTimeout(()=>vai(false),ms));   /* imagens preguiçosas acima mudam a posição: repetir */
    const Z=b.dataset.goz?f.querySelectorAll(`[data-z="${b.dataset.goz}"]`):[];const el=Z.length?[...Z]:[f];el.forEach(x=>x.classList.add('flash'));setTimeout(()=>el.forEach(x=>x.classList.remove('flash')),1800)});
  $('#main').querySelectorAll('h2.hnome').forEach(h=>{h.onclick=()=>{if(h.scrollHeight>h.clientHeight+1||h.classList.contains('aberto'))h.classList.toggle('aberto')}});   /* nome cortado às 3 linhas: um toque mostra-o inteiro */
  $('#main').querySelectorAll('[data-gocap]').forEach(b=>b.onclick=ev=>{ev.preventDefault();const d=[...$('#main').querySelectorAll('details.fonte')].find(x=>x.dataset.k==='fo:cap:'+b.dataset.gocap);if(!d)return;
    for(let s=d;s;s=s.parentElement&&s.parentElement.closest('details'))s.open=true;d.scrollIntoView({behavior:'smooth',block:'start'});d.classList.add('flash');setTimeout(()=>d.classList.remove('flash'),1800)});
  $('#main').querySelectorAll('[data-goigf]').forEach(b=>b.onclick=()=>{const f=[...$('#main').querySelectorAll('[data-igf]')].find(x=>x.dataset.igf===b.dataset.goigf);if(!f)return;for(let s=f.closest('details');s;s=s.parentElement&&s.parentElement.closest('details'))s.open=true;f.scrollIntoView({behavior:'smooth',block:'center'});f.classList.add('flash');setTimeout(()=>f.classList.remove('flash'),1600)});
  bindPl($('#main'));bindSecs($('#main'));bindFg($('#main'));bindLinha(p);window.APP.media($('#main'));if(window.APP.contribFicha)window.APP.contribFicha($('#main'),p);
  /* «Árvore» (Tiago 18/12): o ⚓ da ficha saiu; o botão muda a âncora (por utilizador, como o ⚓ fazia) para esta pessoa e abre a
     árvore centrada nela, sem confirmação (reverte-se noutra ficha ou com «repor âncora original»); aviso curto */
  $('#main').querySelectorAll('[data-arv]').forEach(b=>b.onclick=()=>{const q=BY[b.dataset.arv];if(!q)return;CUR=q.id;setAnchor(q.id,true);location.hash='arvore';toast(`Árvore centrada em ${nomeCurto(q)}`)});
  if(window.innerWidth<=820)$('#main').scrollIntoView({block:'start'});
}

/* «Outras fontes» (Tiago 13/12): fontes do perfil, fontes locais e ligações; §31 e sem repetir o que os factos já mostram */
const semDec=s=>String(s||'').replace(/\s*\(decisão D\d[^()]*(?:\([^()]*\))*[^()]*\)\s*$/,'').replace(/\s*\((?:imagens? em assentos\/|imagem em )[^()]*\)/gi,'').trim();
const foraS31=s=>/^\s*(GEDCOM\b|biografias?\b|dedução|correção\b|nome próprio \(|leitura do perfil)|staging|auditoria|pelo Operador|do Operador|busca às cegas|sessão local_|pedido do Tiago|artifact|arvore\/|work\/|\.(py|jsonl)\b|tagphoto|Web Site — Tiago Mota\b|mota-family-tree|árvore (MH |MyHeritage )?do Tiago|^\s*Decisão do Tiago\b/i.test(s);
/* a mesma cota + imagem já citada num facto conta como repetida */
const cotasDe=t=>String(t||'').match(/PT\/[A-Z]+(?:\/[A-Z0-9-]+)+|\b[A-Z]{3,}\d{2}\/\d{3}\/\d{4,5}\b|\bm\d{4}\b|ALB-IMG-\d+/g)||[];
function outrasFontes(p){
  const facts=[...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])];
  const blob=facts.map(f=>[f.valor,f.desc,...(f.fx||[]).filter(x=>!naoFonte(x)).map(x=>[x.titulo,x.ref,x.link,x.copia].join(' '))].join(' ')).join(' ');
  const chave=u=>u.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,''),J=new Set(urls(blob).map(chave)),nb=nrm(blob).replace(/[^a-z0-9]+/g,'');
  const ja=t=>{const u=urls(t);if(u.length)return u.every(x=>J.has(chave(x)));const c=cotasDe(t);if(c.length&&c.every(k=>blob.includes(k)))return true;const n=nrm(t).replace(/[^a-z0-9]+/g,'');return n.length>11&&nb.includes(n)};
  const usadas=DOCS&&DOCS.L&&DOCS.L.usadas||new Set();
  const src=[...new Set((p.src||[]).filter(x=>!foraS31(x)).map(semDec))].filter(x=>x&&!/^\s*§\s*\d+\s*$/.test(x)&&!ja(x)&&!usadas.has(x));
  const loc=[],visto=new Set();for(const r of p.flp||[]){const k=[r.c,r.ca,r.d,r.t,r.pg].join('|');if(!visto.has(k)&&!foraS31(r.t||'')){visto.add(k);loc.push(r)}}
  const lk=(p.lk||[]).filter(l=>!ja(l.u)&&!src.some(x=>x.includes(l.u)));
  const n=src.length+loc.length+lk.length;if(!n)return '';
  const hs=x=>{let h=0;for(const c of String(x))h=(h*31+c.charCodeAt(0))|0;return (h>>>0).toString(36)};
  return sec('outras',`Outras fontes (${n})`,src.map(x=>fonteIt('src:'+hs(x),comLigas(fonteTit(x)),`<div>${comLigas(x)}${capBtn(x)}</div>`,'')).join('')
    +lk.map(l=>fonteIt('lk:'+hs(l.u),esc((()=>{let h='';try{h=new URL(l.u).hostname.replace(/^www\./,'')}catch(e){}return !l.n?h||l.u:l.n.length<6&&h?`${l.n} (${h})`:l.n})()),`<div><a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.u)}</a>${capBtn(l.u)}</div>`,'ligação')).join('')
    +loc.map(r=>fonteIt('loc:'+hs([r.c,r.ca,r.d,r.t,r.pg].join('|')),esc(r.c?r.c+(r.ca?' — '+conjRot(r.ca,cjSx(p.cj))+(r.d?' '+r.d:''):''):fonteTit(r.t)),`<div>${comLigas(r.t||'')}${r.pg?` <span class="muted">(${esc(r.pg)})</span>`:''}${r.ti?`<div class="muted">${esc(r.ti)}</div>`:''}</div>`,r.c||'local')).join(''),true);
}
// ---- sem referências internas na ficha (Tiago 13/12: «Nos factos, não faças referências a decisões»): filtro geral sobre o que é mostrado; a vista «Decisões» fica como está
const INTERNO=/\bD\d{4,}\b|\blotes? ?\d|por_gravar|(pelo|do|ao) (Arquiteto|Decidor|Operador)\b|\bDecidor\b|local_[0-9a-f]{6}|sessão local|\.(jsonl|md|py|ged)\b|\b(arvore|work|biografias|assentos|staging)\/|§ ?\d|pedido do Tiago|enviad[oa]s? pelo Tiago|NÃO guardados|\bMOTA-(HIST|LISTA)\b|subagente|delegad[oa] pelo Tiago/i;
const BLOCO_INTERNO=/subagente|\bVaga \d|CONCLUSÃO \(lotes|\bNOVOS\b[^]*pessoas\.jsonl/;   /* diário de pesquisa: sai o bloco inteiro */
function limpaParenteses(t){
  let out='',i=0;
  while(i<t.length){
    if(t[i]!=='('){out+=t[i++];continue}
    let n=0,j=i;for(;j<t.length;j++){if(t[j]==='(')n++;else if(t[j]===')'&&!--n)break}
    if(j>=t.length){out+=t[i++];continue}
    const dentro=t.slice(i+1,j);
    if(!INTERNO.test(dentro))out+='('+dentro+')';
    else{const fica=dentro.includes(';')?dentro.split(';').filter(x=>!INTERNO.test(x)).join(';').trim():'';
      if(fica)out+='('+fica+')';else out=out.replace(/[ \t]+$/,'')}
    i=j+1;
  }
  return out;
}
function limpa(t){
  if(!INTERNO.test(t))return t;
  let s=limpaParenteses(t)
    .replace(/(Imagem|Ficheiro):\s*`(assentos|arvore|work|biografias)\/[^`]*`\.?/g,'').replace(/\s*[;,]?\s*peço[^.;\n]*ao (Arquiteto|Decidor)\b/g,'')
    .replace(/[^.\n;»]*(OK do Arquiteto|[Ll]eitura por subagente|delegad[oa] pelo Tiago)[^.\n;«]*\.?/g,'').replace(/\b(Leitura|Correção) do (Arquiteto|Decidor)\b/g,'$1').replace(/\bDecidor\b,?\s*/g,'')
    .replace(/Ligad[ao]s? a D\d{4,}(\s*«(?:[^«»]|«[^»]*»)*»)?(\s*(,|e)\s*D\d{4,}(\s*«(?:[^«»]|«[^»]*»)*»)?)*\s*(…|\.\.\.)?\.?/g,'')
    .replace(/(fonte local )?\bMOTA-HIST\b/g,'Histórico dos Ascendentes (Rui Mota)').replace(/(fonte local )?\bMOTA-LISTA\b/g,'Lista de Ascendentes (Rui Mota)')
    .replace(/[,;]?\s*enviad[oa]s? pelo Tiago[^;.]*/gi,'').replace(/\s*Imagens e números NÃO guardados[^.]*(\.|$)/gi,'')
    .replace(/[,;]?\s*((re)?(vist|transcrit|lid|verificad|conferid)[oa]s?|releitura|complemento conferido)\b[^;.()«»]{0,60}?\b(pelo|do) (Arquiteto|Decidor|Operador)\b[^;.()«»]*/gi,'')
    .replace(/(confirmação\s*)?\(?(c[óo]pias? em |[;,]?\s*image(m|ns) (em )?|ficheiro |procurad[oa] em |procurei em )?(\.\.\/)?\b((arvore|work|biografias|assentos|staging)\/[^\s)»,;]*|[\w-]+\.(jsonl|md|py|ged)(:\d+)?\b)\)?/gi,'')
    .replace(/(?:\s*[—–])?\s*(?:\b(?:ref\.?:?|ver|cf\.|decis(?:ão|ões)|nota)\s+)?\bD\d{4,}\b(?:\s*(?:[,;\/+→-]|e)\s*D\d{4,}\b)*(?:\s*«[^»]*»)?:?/gi,'')
    .replace(/\bLote \d+\s*[—–-]\s*/g,'').replace(/(?:\b(?:Com|No|Nos|Ver) )?(?:\b(?:o|os) )?\blotes? ?\d+(?:\s*[–—-]\s*\d+)?,?/gi,'')
    .replace(/[^.\n;»]*\b(do|pelo|ao) (Arquiteto|Operador)\b[^.\n;«]*\.?/g,'')
    .replace(/\s*§ ?\d+/g,'').replace(/\bpedido do Tiago[^;.)»]*/gi,'').replace(/\bsessão local_?[0-9a-f]*/gi,'');
  return s.replace(/\(\s*[;,·—–-]*\s*\)/g,'').replace(/\*\*\s*\*\*/g,'').replace(/[ \t]+([,;.:)])/g,'$1').replace(/([,;:])(\s*[,;.])+/g,'$1').replace(/[ \t]{2,}/g,' ').replace(/^\s*[·,;:—–-]+\s*/,' ').replace(/(\s*[·,;:—–])+\s*$/,'');
}
const VAZIO=/^[\s·,;:.—–()«»*-]*$/;
let LIMPOS=0;
function limpaDOM(raiz){
  if(/^#(gestao|decisoes|operador|validar|tiago)/.test(location.hash))return;   /* gestão (webapp) e vistas de decisões (artifact) ficam de fora */
  if(raiz.nodeType!==1){if(raiz.nodeType===3&&!/^(SCRIPT|STYLE|TEXTAREA)$/.test(raiz.parentNode&&raiz.parentNode.nodeName)&&INTERNO.test(raiz.nodeValue)){raiz.nodeValue=limpa(raiz.nodeValue);LIMPOS++}return}
  for(const b of [raiz,...raiz.querySelectorAll('.item,.box,li')])if(b.matches('.item,.box,li')&&BLOCO_INTERNO.test(b.textContent)){b.remove();LIMPOS++}
  const w=document.createTreeWalker(raiz,NodeFilter.SHOW_TEXT),L=[];let n;
  while((n=w.nextNode()))if(INTERNO.test(n.nodeValue)&&!/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName))L.push(n);
  for(const x of L){
    const v=limpa(x.nodeValue);if(v===x.nodeValue)continue;x.nodeValue=v;LIMPOS++;
    let e=x.parentNode;while(e&&e!==raiz&&/^(SPAN|EM|LI|DIV|B|UL)$/.test(e.nodeName)&&VAZIO.test(e.textContent)&&!e.querySelector('img,a,button,input,svg')){const p=e.parentNode;e.remove();e=p}
  }
  for(const e of [raiz,...raiz.querySelectorAll('[title],[data-cap],[alt]')])for(const a of ['title','data-cap','alt']){const v=e.getAttribute(a);if(v&&INTERNO.test(v))e.setAttribute(a,limpa(v))}
}
new MutationObserver(ms=>{for(const m of ms)for(const x of m.addedNodes)if(x.isConnected)limpaDOM(x)}).observe(document.body||document.documentElement,{childList:true,subtree:true});

// ---- prova da filiação, junto dos pais (Tiago 13/12): o assento/documento que os nomeia; sem prova → «filiação sem fonte», a cinzento e sem ligação (§31)
const RE_FILH=/filh[oa]s?\b[^;»]{0,170}/i;
const trechoFilh=t=>{const m=RE_FILH.exec(t||'');if(!m)return '';let x=m[0].split(/\.\s+(?=[A-ZÀ-Ú«])/)[0];if(x.length>=170)x=x.replace(/\s\S*$/,'');return x.trim()};
function provaDe(p,pa){
  const dir=p.prova_pais&&p.prova_pais[String(pa)];   /* campo próprio do build, quando existir */
  const ref=(p.ok_pais||{})[String(pa)];
  const factos=[...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])];
  let best=null;const cand=[];
  if(dir)best={x:dir,e:null,sc:99};
  else if(ref){
    for(const f of factos){
      const doRef=!!f.ok_assento&&ref.startsWith(f.tipo+': '+f.ok_assento);
      if(!doRef&&!/^(Batizado|Batismo|Nascimento)$/.test(f.tipo))continue;
      for(const x of f.fx||[]){
        if(!/^(assento|documento oficial)$/.test(x.tipo)||naoFonte(x))continue;
        const e=x.ig!=null&&p.ig?p.ig[x.ig]:null,img=x.img||(e&&e.f),tr=(e&&e.trans)||'';
        if(e&&/—\s*(pai|m[ãa]e|av[ôó]|bisav[ôó]|padrinho|madrinha|testemunha|irm[ãa]o?|ti[oa]|sogr[oa]|declarante)\b/i.test(String(e.what||e.w||'')))continue;   /* assento de terceiro */
        if(!img&&!x.excerto)continue;
        const sc=(doRef?8:0)+(RE_FILH.test(x.excerto||'')?4:0)+(RE_FILH.test(tr)?2:0)+(img?1:0)+(okBox(x.box||(e&&e.box))?1:0);
        cand.push({x,img});if(!best||sc>best.sc)best={x,e,sc};
      }
    }
  }
  if(best){
    const x=best.x,e=best.e||(x.ig!=null&&p.ig?p.ig[x.ig]:null),tr=x.trans||(e&&e.trans)||'',m=trechoFilh(tr),tem=RE_FILH.test(x.excerto||'');
    /* título da mesma imagem que não aponte para outra (ex.: título m0409 numa imagem m0010) */
    const img=x.img||(e&&e.f),bate=z=>{const n=String(z.titulo||'').match(/m\d{4}/g);return !n||n.includes((String(img).match(/m\d{4}/)||[])[0])};
    const t=bate(x)?x:((cand.find(c=>c.img===img&&bate(c.x))||{}).x||{titulo:String(img||'')});
    return {nivel:x.tipo||'assento',titulo:String(t.titulo||'').replace(/\.jpg$/i,''),ref:t.ref&&t.ref!==t.titulo&&t.ref!=='texto'?t.ref:'',link:x.link,img:x.img||(e&&e.f),box:x.box||(e&&e.box),boxes:x.boxes,
      excerto:dir||tem||!m?x.excerto:m,trecho:dir?x.trecho:(tem?x.trecho:!!m),trans:tr,e};
  }
  if(ref){const t=ref.replace(/\s*\(sem verificação de nome\)$/,'').replace(/^[^:]+:\s*/,'');
    return {nivel:/^Documento de identificação/.test(ref)?'documento oficial':'assento',titulo:/^Documento de identificação/.test(ref)?ref:(t==='texto'?ref.split(':')[0]+' (assento)':t)}}
  const d=(p.dc||[]).find(d=>d.campo==='Pais (confirmação)'&&d.decisao==='aprovado'&&!d.substituida_por&&!d.anulada_por&&!/GEDCOM|dedu/i.test(String(d.valor_novo))&&(!/\(\d{7}\)/.test(d.valor_novo)||String(d.valor_novo).includes(String(pa))));
  if(d)return {nivel:'documento',titulo:semDec(d.valor_novo).replace(/\s*\(\d{7}\)/g,'')};
  const nob=(p.nob_pais||{})[String(pa)];
  if(nob)return {nivel:'nobiliário',titulo:nob};
  return null;
}
function provaPais(p){
  if(!p.pa||!p.pa.length)return '';
  const G=new Map(),sem=[];
  for(const pa of p.pa){const r=provaDe(p,pa);if(!r){sem.push(pa);continue}
    const k=[r.nivel,r.titulo,r.img,r.excerto].join('|');if(!G.has(k))G.set(k,{r,q:[]});G.get(k).q.push(pa)}
  const nome=i=>{const q=BY[i];return q?(q.s==='F'?'mãe':q.s==='M'?'pai':'')+' — '+nomeCurto(q):String(i)};
  const quem=L=>p.pa.length>1&&L.length<p.pa.length?`<div class="muted">${L.map(i=>esc(nome(i))).join(' · ')}</div>`:'';
  const blocos=[...G.values()].map(({r,q})=>{
    const bold=t=>r.e&&r.e.neg?boldNeg('\n'+t,r.e.neg,r.e.nx).replace(/^\n/,''):boldPessoa(t,p,true,''),cap=r.titulo+(r.ref?' · '+r.ref:'');
    let img=r.img,aviso='';if(img&&r.e&&r.e.noimg){aviso='<div class="muted">Imagem não publicada (sem autorização do arquivo).</div>';img=null}
    const zona=okBox(r.box)||okBoxes(r.boxes).length;
    const inteira=img&&!zona?`<a class="fxv semzona" data-mh="img/${esc(img)}" data-lb="${esc(img)}" data-cap="${esc(cap)}" title="Abrir a imagem"><img data-m="img/${esc(img)}" loading="lazy" alt="${esc(cap)}"></a>`:'';
    return `<div class="fxi fx-${esc(r.nivel.replace(/\s+/g,'-'))}">${quem(q)}<span class="fxt">${esc(r.nivel)}</span>${r.link?ligar(r.link,fxTit(r)||r.link):comLigas(fxTit(r))}${r.ref?` <span class="mono muted">${esc(r.ref)}</span>`:''}${aviso}${inteira}${renderFonteFacto({img:zona?img:null,box:r.box,boxes:r.boxes,cap,excerto:r.excerto,trecho:r.trecho,trans:r.trans||undefined,bold})}</div>`}).join('');
  const semH=sem.length?`<div>${quem(sem)}<span class="pill semf">filiação sem fonte</span></div>`:'';
  // recolhível, fechada por omissão; fechada mostra o título e o tipo da prova (Tiago 13/12)
  const tipos=[...new Set([...G.values()].map(x=>x.r.nivel))].map(n=>`<span class="fxt fx-${esc(n.replace(/\s+/g,'-'))}">${esc(n)}</span>`).join(' ');
  return `<div class="fxl provapais">${blocos?sec('prova',`Prova da filiação</h3> ${tipos}<h3 hidden>`,blocos,true):''}${semH}</div>`;
}
// ---- fontes por facto (f.fx do build) e visor de imagens em sobreposição
let FXP=null;
/* ===== Documentos da ficha (Tiago 17/12): «um documento só aparece uma vez em cada ficha».
   Nos factos: só o recorte da zona que sustenta o facto (como o trecho da transcrição) + ligação «doc. N · zona k».
   Depois dos factos: secção «Documentos», cada imagem uma vez, com todas as zonas contornadas e numeradas. */
let DOCS=null;
/* páginas do mesmo documento (…_p1.jpg, …_p2.jpg) juntam-se num só documento: título, as imagens das páginas, uma legenda; zonas numeradas seguidas (Tiago 18/12) */
/* imagens de um livro digitalizado (…_m0029, …_m0030) só são o mesmo documento quando a descrição diz que são o mesmo registo
   («n.º 30, início» / «n.º 30, continuação»); registos diferentes do mesmo livro ficam separados */
const docReg=w=>{w=String(w||'').replace(/\s+—\s+.*$/,'').replace(/[,;]?\s*\b(in[íi]cio|continua[çc][ãa]o|continua|cont\.|fim)\b/gi,'').replace(/\(\s*[,;]?\s*\)/g,'').replace(/,\s*\)/g,')').replace(/\s+/g,' ').trim();return w.length>8?w.toLowerCase():''};
const docChave=(img,e)=>{img=String(img);const m=/^(.*)_m\d{3,5}(\.\w+)$/.exec(img),k=m&&docReg(e&&e.what);if(k)return m[1]+'_m#'+m[2]+'|'+k;
  return img.replace(/([_\-\s]p(?:ag)?\.?\s*)\d+(?=\.\w+$)/i,'$1#')};
const docPag=img=>{const m=/(?:[_\-\s]p(?:ag)?\.?\s*|_m)(\d+)\.\w+$/i.exec(String(img));return m?+m[1]:0};
function docsDe(p){const M=new Map(),L=[],GM=new Map();
  const doc=(img,e,cap)=>{let d=M.get(img);if(!d){const k=docChave(img,e);let g=GM.get(k);if(!g){g={n:L.length+1,k,pags:[],zc:0};GM.set(k,g);L.push(g)}
      d={g,img,pag:docPag(img),e:e||null,cap:cap||'',z:[]};M.set(img,d);g.pags.push(d);g.pags.sort((a,b)=>a.pag-b.pag)}else{if(e&&!d.e)d.e=e;if(cap&&!d.cap)d.cap=cap}return d};
  for(const f of [...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])])for(const x of f.fx||[]){if(naoFonte(x))continue;
    const e=x.ig!=null&&p.ig?p.ig[x.ig]:null,img=x.img||(e&&e.f);if(!img)continue;
    const d=doc(img,e,(x.titulo||'')+(x.ref&&x.ref!==x.titulo?' · '+x.ref:'')),bs=zonaBs(x,e);if(!bs.length)continue;
    const z=docZona(d,bs,true),lab=[f.tipo||'Facto',f.data].filter(Boolean).join(' ');if(!z.lab.includes(lab))z.lab.push(lab);if(x.trecho&&x.excerto&&!z.ex.includes(x.excerto))z.ex.push(x.excerto)}
  for(const e of p.ig||[]){const d=doc(e.f,e,'');if(!d.z.length&&okBox(e.box)){const z=docZona(d,[e.box],true);if(e.what)z.lab.push(e.what)}}
  return {M,L}}
const zonaBs=(x,e)=>{const bs=okBoxes(x.boxes);if(bs.length)return bs;const b=x.box||(e&&e.box);return okBox(b)?[b]:[]};
function docZona(d,bs,cria){const k=JSON.stringify(bs);let z=d.z.find(z=>z.k===k);if(!z&&cria){z={n:d.g?++d.g.zc:d.z.length+1,k,bs,lab:[],ex:[]};d.z.push(z)}return z||null}
const docRef=(d,z)=>d?`<button type="button" class="linkbtn docref" data-godoc="${d.g.n}"${z?` data-goz="${z.n}"`:''} title="Ver o documento inteiro, na secção «Documentos»">ver no documento${z?' · zona '+z.n:''}</button>`:'';
const markSt=b=>`left:${b[0]*100}%;top:${b[1]*100}%;width:${(b[2]-b[0])*100}%;height:${(b[3]-b[1])*100}%`;
function docPagFig(p,d){const e=d.e,cap=(e&&e.titulo||d.cap||'')+' · '+d.img,todas=d.z.flatMap(z=>z.bs);
  const bt0=t=>e&&e.neg?boldNeg('\n'+t,e.neg,e.nx).replace(/^\n/,''):boldPessoa(t,p,!/—\s*(pai|mãe|av[óô]|padrinho|madrinha|testemunha|irm|ti[oa]\b|sogr|noiv|cônjuge|marido|mulher|fim|início|continua)/i.test(e&&e.what||''),e&&e.what||''),
        btF=t=>e&&e.neg?boldNeg(t,e.neg,e.nx):bt0(t),bt=t=>e&&e.dec&&!e.fact?boldPessoa(t,p,false,''):bt0(t);
  const dl=e?(e.dec||[]).map(x=>{const q=p.dc.find(y=>y.did===x);return q?`${esc(x)} «${esc(conjRot(q.campo,cjSx(p.cj)))}»`:esc(x)}).join(', '):'';
  const marks=d.z.map(z=>z.bs.map((b,i)=>`<div class="mark zm" data-z="${z.n}" style="${markSt(b)}">${i?'':`<span class="zn">${z.n}</span>`}</div>`).join('')).join('');
  const im=e&&e.noimg?`<div class="noimg">Imagem não publicada (sem autorização do arquivo).${e.cit?' '+esc(e.cit):''}</div>`
    :`<a class="frame" data-mh="img/${esc(d.img)}" data-lb="${esc(d.img)}" data-box="${esc(JSON.stringify(todas.length?boxUniao(todas):null))}"${todas.length>1?` data-boxes="${esc(JSON.stringify(todas))}"`:''} data-cap="${esc(cap)}" title="Abrir a imagem"><img data-m="img/${esc(d.img)}" loading="lazy" alt="${esc(conjRot(e&&e.what,cjSx(p.cj))||cap)}">${marks}</a>`;
  const ex=d.z.flatMap(z=>z.ex),tr=e&&e.trans?`<details class="dtr"${ex.length?'':' open'}><summary>Transcrição</summary><div class="trans">${fxMarca(e.trans,ex,bt,btF)}</div></details>`:'';
  const multi=d.g.pags.length>1;
  return `<div class="docpag" data-igf="${esc(d.img)}"${e&&e.dec?` data-imgdec="${esc(e.dec.join(' '))}"`:''}>${multi?`<div class="muted">Página ${d.g.pags.indexOf(d)+1}${/_m\d+\.\w+$/.test(d.img)?' <span class="mono">('+esc(d.img.replace(/^.*_(m\d+)\.\w+$/,'$1'))+')</span>':''}</div>`:''}${im}${dl?`<div class="muted">Ligada a ${dl}</div>`:''}${e&&e.papel?`<div class="kv"><b>Papel nesta transcrição:</b> ${esc(conjRot(e.papel,p.s))}${e.auto?' <span class="pill s-local">negrito auto</span>':''}</div>`:''}${tr}</div>`}
/* ===== Modelo da ficha (Tiago 18/12: «uma arquitetura de fichas que aplique este template para todos») =====
   Todas as fichas saem deste modelo: a ordem das secções, o que fica junto debaixo de um título e o que só o Tiago vê.
   Cada secção é gerada no show() com sec(<k>,…); o montaFicha arruma-as por esta ordem. Secção nova = uma linha aqui. */
const FICHA_MODELO=[
  {k:'cabecalho'},                                   // nome, datas, foto, âmbito
  {k:'linha'},{k:'familia'},                          // linha de parentesco; pais, cônjuges, filhos, irmãos (+ prova da filiação)
  {k:'fotos'},                                       // fotos e «Evolução», antes dos factos (Tiago 26/12)
  {k:'factos'},                                      // factos por ordem cronológica, cada um com o recorte que o sustenta
  {k:'contrib'},{k:'questoes'},{k:'notas'},{k:'confirmacoes'},
  {k:'extracoes',so:'tiago'},{k:'corresp',so:'tiago'},
  {k:'fontes',titulo:'Fontes',filhos:['documentos','outras']},   // documentos (assentos, certidões, capturas dos sites) e as outras fontes que não repetem um documento
  {k:'decisoesP',so:'tiago'}];                       // decisões da pessoa, recolhidas, só na vista do Tiago
function montaFicha(H){const M=new Map(),extra=[];
  H.forEach((h,i)=>{const m=/^<details class="sec" data-k="([^"]+)"/.exec(h);const k=m?m[1]:i===0?'cabecalho':null;if(k&&!M.has(k))M.set(k,h);else extra.push(h)});
  const ve=s=>!s.so||(s.so==='tiago'&&INT),out=[];
  for(const s of FICHA_MODELO){if(!ve(s))continue;
    if(s.filhos){const corpo=h=>{const i=h.indexOf('<div class="body">');return i<0?h:h.slice(i+18,h.length-'</div></details>'.length)};
      const sub=s.filhos.map(k=>M.get(k)).filter(Boolean).map(corpo).join('');s.filhos.forEach(k=>M.delete(k));
      const n=(sub.match(/<details class="fg fonte"/g)||[]).length;if(sub)out.push(sec(s.k,`${s.titulo}${n?` (${n})`:''}`,`<div class="fontes">${sub}</div>`));continue}
    if(M.has(s.k)){out.push(M.get(s.k));M.delete(s.k)}}
  return out.concat([...M.values()],extra).join('')}   /* o que não estiver no modelo vai para o fim (nunca se perde) */
/* registo de documentos (documentos.json → p.dr = {t:{imagem:título completo}, abs:[fontes do perfil que são esse documento]}) */
let IMGT=null,IMGT_D=null;   /* imagem → título, de todas as fichas: o documento tem o mesmo título em todas as pessoas que o citam */
const imgTit=()=>{if(IMGT&&IMGT_D===D)return IMGT;IMGT={};IMGT_D=D;for(const q of (D&&D.pessoas)||[]){const t=q.dr&&q.dr.t;if(t)for(const k in t)if(!IMGT[k])IMGT[k]=t[k]}return IMGT};
/* último recurso: título lido da cota no nome da imagem (nunca o nome do ficheiro): «ADLSB, livro PGVA18/001/B1, img. m0201» */
const LIVRO={'001':'batismos','002':'casamentos','003':'óbitos','004':'registos mistos'};
const cotaTit=img=>{let m=/^PT-([A-Z]+)-PRQ-([A-Z]+\d+)-(\d{3})-([A-Z0-9]+)_(m\d{4})/.exec(img||'');
  if(m)return `${m[1]}, livro de ${LIVRO[m[3]]||'registos'} ${m[2]}/${m[3]}/${m[4]}, img. ${m[5]}`;
  m=/^PT-([A-Z]+)-(.+?)_(m?\d{4})\.\w+$/.exec(img||'');if(m)return `${m[1]}, ${m[2].replace(/-(?=\d)/g,'/')}, img. ${m[3]}`;return null};
/* título de uma fonte de facto: nunca o nome do ficheiro — o do registo de documentos, senão o lido da cota (Tiago 18/12) */
const locTit=s=>{const m=/^\s*(?:[^—]*\/)?([^\/—]+?)\.(pdf|jpe?g|png|webp|heic)\s*(?:—\s*([^]*))?$/i.exec(s||'');if(!m)return s;   /* fonte local «pasta/ficheiro.ext — descrição» */
  if(/^pdf$/i.test(m[2]))return m[1].replace(/_/g,', ').replace(/\s+/g,' ').trim()+(m[3]?' — '+m[3]:'');
  return m[3]||'Fotografia de documento (cópia da família)'};
const legCod=s=>String(s||'').replace(/\b(PT-[A-Z]+-(?:PRQ|PAR|TSO)-[\w-]+?_m?\d{4})(?:\.(?:jpe?g|png))?\b/g,(c,k)=>{const im=k+'.jpg';const r=imgTit()[im]||cotaTit(im);return r||c});   /* códigos de imagem citados no texto → cota legível */
const fxTit=x=>legCod(fxTit0(x)).replace(/^\s*novo:\S+\s*/,'').replace(/\s*\(auditoria [^)]*\)/gi,'').replace(/\s*\(ver por_gravar [^)]*\)/gi,'').replace(/\s*\(lote [^)]*\)/gi,'');
const fxTit0=x=>{const s0=x&&x.titulo||'';const s=x&&!x.img?locTit(s0):s0;
  {const c=/^\s*((?:PT|CRC)-[\w-]+?_(?:m|p)\d{1,4})(\.\w+)?\s*$/.exec(s);if(c){const im=c[1]+(c[2]||'.jpg');return imgTit()[im]||cotaTit(im)||s}}if(!x||!x.img||!(/\.(jpe?g|png|webp|gif|pdf)$/i.test(s.trim())||!/\s/.test(s.trim())))return s;return imgTit()[x.img]||cotaTit(x.img)||s};
const drTit=(p,g)=>{const t=(p&&p.dr&&p.dr.t)||{},G=imgTit();for(const d of g.pags){if(t[d.img])return t[d.img]}for(const d of g.pags){if(G[d.img])return G[d.img]}
  const fic=s=>!s||/\.(jpe?g|png|webp|gif|pdf)\b/i.test(s)||!/\s/.test(String(s).trim());const e=g.pags[0].e;
  if(e&&e.titulo&&!fic(e.titulo))return null;const c=g.pags.map(d=>cotaTit(d.img)).filter(Boolean);
  return c.length?(c.length>1?c[0].replace(/img\. (m\d{4})$/,(x,a)=>'img. '+a+'–'+g.pags[g.pags.length-1].img.match(/m\d{4}/)[0]):c[0]):null};
/* fontes do perfil que descrevem um documento já mostrado: dão-lhe o título completo e saem de «Outras fontes» (Tiago 18/12) */
function docTitulos(p,L){const usadas=new Set(),src=[...new Set((p.src||[]).map(semDec))];
  for(const g of L){const txt=g.pags.map(d=>[d.cap,d.e&&d.e.ref,d.e&&d.e.titulo].join(' ')).join(' ');
    const rx=[];for(const m of txt.matchAll(/\b[A-Z]{2,4}\/[A-Z]{3,5}\/0*(\d+)\/(\d{4})\b/g))rx.push(new RegExp('n\\.?\\s*º\\s*'+m[1]+'\\s*\\/\\s*'+m[2]+'\\b'));
    const ms=src.filter(s=>rx.some(r=>r.test(s)));g.ft=drTit(p,g)||(ms.length?ms.reduce((a,b)=>b.length<a.length?b:a):null);ms.forEach(s=>usadas.add(s))}
  for(const s of (p.dr&&p.dr.abs)||[])usadas.add(semDec(s));
  L.usadas=usadas}

/* imagens dos documentos sem margens brancas: lê os píxeis, recorta a zona com conteúdo e reposiciona as zonas (Tiago 18/12) */
/*RECORTES-INI (gerado por tools/recortes_docs.py; não editar à mão)*/const RECORTES={"CRC-GVA-NASC-0067-2026_p1.jpg":[0.3,0,0.9,0.89],"CRC-GVA-NASC-0067-2026_p2.jpg":[0.39,0.2,0.78,0.69],"PT-ADBGC-PRQ-TMC16-001-00007_m0021.jpg":[0.101,0.043,0.974,1],"PT-ADBGC-PRQ-TMC16-001-00035_m0029.jpg":[0.076,0.075,0.875,0.97],"PT-ADBGC-PRQ-TMC16-001-00035_m0030.jpg":[0.056,0.062,0.89,0.968],"PT-ADBGC-PRQ-TMC16-002-00001_m0007.jpg":[0.118,0.04,0.998,0.983],"PT-ADBGC-PRQ-TMC16-002-00003_m0050.jpg":[0.009,0.023,0.968,0.983],"PT-ADBGC-PRQ-TMC16-002-00025_m0015.jpg":[0.019,0.037,0.979,0.949],"PT-ADBM-PRQ-TMC16-001-00006_m0069.jpg":[0.082,0.056,0.909,0.974],"PT-ADBM-PRQ-TMC16-002-00004_m0089.jpg":[0.07,0.085,0.895,0.995],"PT-ADBM-PRQ-TMC19-001-00001_m0050.jpg":[0.126,0.052,1,0.994],"PT-ADBM-PRQ-TMC19-002-0001M_m0033.jpg":[0.079,0.019,1,0.942],"PT-ADBM-PRQ-TMC19-002-0004M_m0003.jpg":[0.067,0.058,0.942,0.966],"PT-ADGRD-PRQ-PFAG05-001-00001_m0193.jpg":[0.044,0.03,0.978,0.981],"PT-ADGRD-PRQ-PFAG05-001-00002_m0049.jpg":[0.03,0.034,0.989,0.969],"PT-ADGRD-PRQ-PFAG05-002-00001_m0056.jpg":[0.052,0.041,1,0.985],"PT-ADGRD-PRQ-PFAG05-002-00001_m0163.jpg":[0.038,0.045,0.969,0.985],"PT-ADGRD-PRQ-PFAG05-002-00001_m0164.jpg":[0.047,0.042,0.975,0.985],"PT-ADGRD-PRQ-PFAG05-003-00004_m0079.jpg":[0.015,0.027,0.983,0.973],"PT-ADGRD-PRQ-PGRD42-001-00035_m0043.jpg":[0.006,0.018,0.994,0.987],"PT-ADGRD-PRQ-PGRD42-001-00040_m0031.jpg":[0.004,0.022,0.996,0.989],"PT-ADGRD-PRQ-PGVA10-002-00001_m0003.jpg":[0.047,0.293,0.985,0.999],"PT-ADGRD-PRQ-PGVA17-001-00001_m0049.jpg":[0,0.032,0.985,0.981],"PT-ADGRD-PRQ-PGVA17-001-00002_m0265.jpg":[0.03,0.075,0.975,0.99],"PT-ADGRD-PRQ-PGVA17-001-00003_m0091.jpg":[0,0.079,1,0.978],"PT-ADGRD-PRQ-PGVA17-003-00001_m0019.jpg":[0.0,0.132,1.0,0.994],"PT-ADGRD-PRQ-PGVA17-003-00001_m0028.jpg":[0.02,0.12,0.975,0.995],"PT-ADGRD-PRQ-PGVA19-001-00001_m0010.jpg":[0.004,0.022,0.998,0.992],"PT-ADGRD-PRQ-PGVA19-002-00001_m0001.jpg":[0,0,0.976,0.986],"PT-ADGRD-PRQ-PGVA19-002-00001_m0004.jpg":[0.004,0.017,0.996,0.986],"PT-ADGRD-PRQ-PGVA19-002-00001_m0016.jpg":[0.009,0.017,0.991,0.992],"PT-ADGRD-PRQ-PGVA19-002-00001_m0029.jpg":[0.009,0.017,0.991,0.989],"PT-ADGRD-PRQ-PGVA19-002-00001_m0045.jpg":[0.006,0.017,0.994,0.991],"PT-ADGRD-PRQ-PGVA19-002-00001_m0047.jpg":[0.004,0.017,0.996,0.992],"PT-ADGRD-PRQ-PGVA19-003-00001_m0006.jpg":[0.011,0.017,0.989,0.983],"PT-ADGRD-PRQ-PGVA19-003-00001_m0009.jpg":[0.011,0.014,0.994,0.983],"PT-ADGRD-PRQ-PGVA19-003-00001_m0018.jpg":[0.011,0.014,0.994,0.983],"PT-ADGRD-PRQ-PGVA19-003-00001_m0026.jpg":[0.009,0.016,0.994,0.978],"PT-ADGRD-PRQ-PGVA19-003-00001_m0027.jpg":[0.013,0.017,0.987,0.981],"PT-ADGRD-PRQ-PGVA19-003-00001_m0040.jpg":[0.004,0.014,0.994,0.984],"PT-ADGRD-PRQ-PGVA19-003-00001_m0045.jpg":[0.002,0.017,0.996,0.989],"PT-ADGRD-PRQ-PGVA19-003-00001_m0051.jpg":[0.004,0.014,0.998,0.989],"PT-ADGRD-PRQ-PGVA19-003-00001_m0071.jpg":[0.009,0.016,0.996,0.984],"PT-ADGRD-PRQ-PSEI07-001-00003_m0007.jpg":[0,0.095,0.998,0.983],"PT-ADGRD-PRQ-PSEI07-001-00006_m0006.jpg":[0.002,0.027,0.994,0.991],"PT-ADGRD-PRQ-PSEI07-003-00001_m0002.jpg":[0.006,0.026,0.994,0.997],"PT-ADGRD-PRQ-PSEI07-003-00002_m0003.jpg":[0.002,0.022,0.996,0.99],"PT-ADGRD-PRQ-PSEI07-003-00005_m0004.jpg":[0,0.089,1.0,0.996],"PT-ADGRD-PRQ-PSEI07-003-00011_m0003.jpg":[0.004,0.018,0.998,0.991],"PT-ADGRD-PRQ-PSEI07-003-00014_m0005.jpg":[0.004,0.026,0.998,1],"PT-ADGRD-PRQ-PSEI07-003-00015_m0015.jpg":[0,0.015,0.998,0.982],"PT-ADGRD-PRQ-PSEI07-003-00020_m0002.jpg":[0.004,0.021,0.998,0.988],"PT-ADGRD-PRQ-PSEI07-003-00025_m0005.jpg":[0,0.078,1.0,0.995],"PT-ADGRD-PRQ-PSEI07-003-00026_m0005.jpg":[0.011,0.032,0.991,1],"PT-ADGRD-PRQ-PSEI07-003-00028_m0016.jpg":[0.006,0.017,0.989,0.996],"PT-ADGRD-PRQ-PSEI07-003-00031_m0005.jpg":[0.002,0.023,1.0,0.994],"PT-ADGRD-PRQ-PSEI07-003-00031_m0006.jpg":[0.004,0.032,1.0,0.994],"PT-ADGRD-PRQ-PSEI07-003-00032_m0015.jpg":[0.013,0.032,0.994,0.994],"PT-ADGRD-PRQ-PTCS28-001-00002_m0298.jpg":[0.044,0.021,0.986,0.994],"PT-ADGRD-PRQ-PTCS28-001-00024_m0006.jpg":[0.004,0.017,0.998,0.992],"PT-ADLSB-PRQ-PCLB18-004-M2_m0027.jpg":[0.071,0.135,0.938,0.948],"PT-ADLSB-PRQ-PCVL14-003-O1_m0040.jpg":[0.054,0.12,0.953,0.966],"PT-ADLSB-PRQ-PCVL14-003-O1_m0074.jpg":[0.058,0.116,0.957,0.965],"PT-ADLSB-PRQ-PCVL14-004-M3_m0014.jpg":[0.048,0.211,0.958,0.972],"PT-ADLSB-PRQ-PCVL14-004-M3_m0019.jpg":[0.051,0.209,0.958,0.974],"PT-ADLSB-PRQ-PCVL14-004-M3_m0023.jpg":[0.036,0.209,0.972,0.968],"PT-ADLSB-PRQ-PCVL14-004-M3_m0036.jpg":[0.088,0.215,0.961,0.97],"PT-ADLSB-PRQ-PCVL14-004-M3_m0040.jpg":[0.085,0.209,0.961,0.973],"PT-ADLSB-PRQ-PCVL14-004-M3_m0047.jpg":[0.034,0.21,0.964,0.972],"PT-ADLSB-PRQ-PCVL14-004-M3_m0053.jpg":[0.045,0.215,0.961,0.968],"PT-ADLSB-PRQ-PCVL14-004-M3_m0060.jpg":[0.051,0.214,0.946,0.957],"PT-ADLSB-PRQ-PCVL14-004-M3_m0066.jpg":[0.054,0.207,0.949,0.965],"PT-ADLSB-PRQ-PCVL14-004-M4_m0028.jpg":[0.034,0.23,0.952,0.97],"PT-ADLSB-PRQ-PCVL14-004-M4_m0029.jpg":[0.039,0.225,0.941,0.969],"PT-ADLSB-PRQ-PCVL14-004-M4_m0038.jpg":[0.042,0.225,0.941,0.97],"PT-ADLSB-PRQ-PCVL14-004-M4_m0039.jpg":[0.045,0.228,0.952,0.972],"PT-ADLSB-PRQ-PCVL14-004-M4_m0054.jpg":[0.039,0.237,0.969,0.97],"PT-ADLSB-PRQ-PCVL14-004-M4_m0110.jpg":[0.051,0.237,0.946,0.97],"PT-ADLSB-PRQ-PCVL14-004-M4_m0127.jpg":[0.062,0.234,0.969,0.964],"PT-ADLSB-PRQ-PCVL14-004-M4_m0172.jpg":[0.062,0.183,0.938,1],"PT-ADLSB-PRQ-PCVL14-004-M4_m0173.jpg":[0.059,0.185,0.941,0.965],"PT-ADLSB-PRQ-PCVL14-004-M4_m0182.jpg":[0.071,0.102,0.946,1],"PT-ADLSB-PRQ-PFAG05-001-B4_m0084.jpg":[0.069,0.031,0.931,0.978],"PT-ADLSB-PRQ-PFAG05-001-B4_m0116.jpg":[0.073,0.032,0.925,0.978],"PT-ADLSB-PRQ-PFND11-001-B2_m0123.jpg":[0.031,0.126,0.966,0.966],"PT-ADLSB-PRQ-PFND11-001-B2_m0134.jpg":[0.039,0.123,0.966,0.966],"PT-ADLSB-PRQ-PGVA04-004-M1_m0019.jpg":[0.045,0.18,0.901,1],"PT-ADLSB-PRQ-PGVA09-001-B1_m0082.jpg":[0.077,0.052,0.933,0.945],"PT-ADLSB-PRQ-PGVA09-001-B1_m0146.jpg":[0.092,0.17,0.933,0.966],"PT-ADLSB-PRQ-PGVA09-001-B1_m0147.jpg":[0.094,0.17,0.933,0.966],"PT-ADLSB-PRQ-PGVA09-001-B1_m0327.jpg":[0.129,0.056,0.968,0.966],"PT-ADLSB-PRQ-PGVA09-001-B1_m0343.jpg":[0.127,0,0.974,1],"PT-ADLSB-PRQ-PGVA09-001-B2_m0003.jpg":[0.054,0.051,0.97,0.964],"PT-ADLSB-PRQ-PGVA09-001-B2_m0007.jpg":[0.026,0.048,0.961,0.96],"PT-ADLSB-PRQ-PGVA09-001-B2_m0020.jpg":[0.024,0.043,0.966,0.966],"PT-ADLSB-PRQ-PGVA09-001-B2_m0025.jpg":[0.028,0.051,0.97,0.958],"PT-ADLSB-PRQ-PGVA09-001-B2_m0042.jpg":[0.028,0.057,0.972,0.96],"PT-ADLSB-PRQ-PGVA09-001-B2_m0053.jpg":[0.028,0.055,0.966,0.962],"PT-ADLSB-PRQ-PGVA09-001-B2_m0079.jpg":[0.024,0.057,0.974,0.966],"PT-ADLSB-PRQ-PGVA09-001-B2_m0080.jpg":[0.055,0.04,0.955,0.995],"PT-ADLSB-PRQ-PGVA09-001-B2_m0090.jpg":[0.028,0.052,0.976,0.963],"PT-ADLSB-PRQ-PGVA09-001-B2_m0095.jpg":[0.028,0.054,0.972,0.96],"PT-ADLSB-PRQ-PGVA09-001-B3_m0095.jpg":[0.032,0.05,0.974,0.962],"PT-ADLSB-PRQ-PGVA09-001-B4_m0052.jpg":[0.024,0.123,0.966,0.967],"PT-ADLSB-PRQ-PGVA09-002-C1_m0043.jpg":[0.026,0.132,0.959,0.962],"PT-ADLSB-PRQ-PGVA09-002-C1_m0057.jpg":[0.034,0.123,0.959,0.959],"PT-ADLSB-PRQ-PGVA09-002-C1_m0058.jpg":[0.034,0.119,0.955,0.958],"PT-ADLSB-PRQ-PGVA09-002-C1_m0106.jpg":[0.054,0.154,0.974,0.954],"PT-ADLSB-PRQ-PGVA09-002-C1_m0108.jpg":[0.052,0.152,0.951,0.956],"PT-ADLSB-PRQ-PGVA09-003-O1_m0080.jpg":[0.028,0.129,0.968,0.96],"PT-ADLSB-PRQ-PGVA09-003-O1_m0097.jpg":[0.032,0.128,0.972,0.96],"PT-ADLSB-PRQ-PGVA09-003-O1_m0099.jpg":[0.028,0.131,0.968,0.957],"PT-ADLSB-PRQ-PGVA09-003-O1_m0100.jpg":[0.032,0.131,0.972,0.957],"PT-ADLSB-PRQ-PGVA09-003-O1_m0103.jpg":[0.026,0.128,0.953,0.962],"PT-ADLSB-PRQ-PGVA09-004-M2_m0099.jpg":[0.215,0.045,0.945,0.95],"PT-ADLSB-PRQ-PGVA09-004-M2_m0248.jpg":[0.045,0.053,0.974,0.961],"PT-ADLSB-PRQ-PGVA09-004-M2_m0256.jpg":[0.055,0.04,0.945,0.995],"PT-ADLSB-PRQ-PGVA09-004-M2_m0263.jpg":[0.06,0.048,0.972,0.964],"PT-ADLSB-PRQ-PGVA09-004-M2_m0270.jpg":[0.052,0.047,0.974,0.962],"PT-ADLSB-PRQ-PGVA09-004-M3_m0007.jpg":[0.032,0.048,0.948,0.966],"PT-ADLSB-PRQ-PGVA09-004-M3_m0021.jpg":[0.028,0.051,0.953,0.96],"PT-ADLSB-PRQ-PGVA09-004-M3_m0035.jpg":[0.049,0.055,0.955,0.963],"PT-ADLSB-PRQ-PGVA09-004-M3_m0055.jpg":[0.047,0.164,0.944,0.966],"PT-ADLSB-PRQ-PGVA09-004-M3_m0083.jpg":[0.056,0.166,0.961,0.963],"PT-ADLSB-PRQ-PGVA09-004-M3_m0084.jpg":[0.054,0.164,0.957,0.962],"PT-ADLSB-PRQ-PGVA09-004-M3_m0161.jpg":[0.026,0.147,0.948,0.947],"PT-ADLSB-PRQ-PGVA10-001-B1_m0153.jpg":[0.071,0.165,0.951,0.969],"PT-ADLSB-PRQ-PGVA10-001-B1_m0324.jpg":[0.065,0.214,0.975,0.971],"PT-ADLSB-PRQ-PGVA10-001-B1_m0329.jpg":[0.065,0.211,0.972,0.974],"PT-ADLSB-PRQ-PGVA11-001-B1_m0009.jpg":[0.042,0.205,0.964,0.972],"PT-ADLSB-PRQ-PGVA12-002-C1_m0025.jpg":[0.037,0.134,0.957,0.951],"PT-ADLSB-PRQ-PGVA12-002-C1_m0034.jpg":[0.034,0.127,0.957,0.95],"PT-ADLSB-PRQ-PGVA12-004-M1_m0099.jpg":[0.005,0.185,0.961,0.893],"PT-ADLSB-PRQ-PGVA16-001-B1_m0007.jpg":[0.037,0.138,0.963,0.97],"PT-ADLSB-PRQ-PGVA16-001-B1_m0008.jpg":[0.041,0.137,0.961,0.975],"PT-ADLSB-PRQ-PGVA16-001-B1_m0015.jpg":[0.058,0.141,0.961,0.973],"PT-ADLSB-PRQ-PGVA16-001-B1_m0019.jpg":[0.058,0.052,0.963,0.968],"PT-ADLSB-PRQ-PGVA16-001-B1_m0023.jpg":[0.058,0.139,0.959,0.97],"PT-ADLSB-PRQ-PGVA16-001-B1_m0030.jpg":[0.056,0.19,0.959,0.968],"PT-ADLSB-PRQ-PGVA16-001-B1_m0032.jpg":[0.06,0.053,0.948,0.968],"PT-ADLSB-PRQ-PGVA16-001-B1_m0037.jpg":[0.064,0.14,0.946,0.972],"PT-ADLSB-PRQ-PGVA16-001-B1_m0046.jpg":[0.009,0.05,0.933,0.971],"PT-ADLSB-PRQ-PGVA16-001-B1_m0051.jpg":[0.034,0.165,0.938,0.979],"PT-ADLSB-PRQ-PGVA16-001-B1_m0054.jpg":[0.062,0.163,0.938,0.978],"PT-ADLSB-PRQ-PGVA16-001-B1_m0059.jpg":[0.062,0.162,0.94,0.976],"PT-ADLSB-PRQ-PGVA16-001-B1_m0066.jpg":[0.055,0.165,0.97,0.99],"PT-ADLSB-PRQ-PGVA16-001-B1_m0068.jpg":[0.064,0.159,0.938,0.976],"PT-ADLSB-PRQ-PGVA16-001-B1_m0072.jpg":[0.067,0.16,0.936,0.978],"PT-ADLSB-PRQ-PGVA16-001-B1_m0073.jpg":[0.067,0.159,0.938,0.986],"PT-ADLSB-PRQ-PGVA16-001-B1_m0104.jpg":[0.071,0.161,0.974,0.978],"PT-ADLSB-PRQ-PGVA16-001-B1_m0112.jpg":[0.067,0.162,0.963,0.978],"PT-ADLSB-PRQ-PGVA16-001-B1_m0121.jpg":[0.071,0.164,0.961,0.975],"PT-ADLSB-PRQ-PGVA16-001-B1_m0133.jpg":[0.071,0.163,0.963,0.976],"PT-ADLSB-PRQ-PGVA16-001-B1_m0136.jpg":[0.069,0.163,0.961,0.976],"PT-ADLSB-PRQ-PGVA16-001-B1_m0144.jpg":[0.073,0.163,0.963,0.973],"PT-ADLSB-PRQ-PGVA16-001-B2_m0007.jpg":[0.026,0.123,0.983,0.981],"PT-ADLSB-PRQ-PGVA16-001-B2_m0008.jpg":[0.026,0.123,0.983,0.984],"PT-ADLSB-PRQ-PGVA16-001-B2_m0017.jpg":[0.028,0.155,0.959,0.984],"PT-ADLSB-PRQ-PGVA16-001-B2_m0027.jpg":[0.056,0.16,0.951,0.984],"PT-ADLSB-PRQ-PGVA16-001-B2_m0037.jpg":[0.058,0.159,0.942,0.984],"PT-ADLSB-PRQ-PGVA16-001-B2_m0065.jpg":[0.086,0.164,0.942,0.981],"PT-ADLSB-PRQ-PGVA16-001-B2_m0085.jpg":[0.073,0.158,0.948,0.984],"PT-ADLSB-PRQ-PGVA16-001-B2_m0112.jpg":[0.069,0.155,0.974,0.978],"PT-ADLSB-PRQ-PGVA16-001-B2_m0114.jpg":[0.067,0.153,0.976,0.978],"PT-ADLSB-PRQ-PGVA16-001-B2_m0128.jpg":[0.064,0.151,0.972,0.979],"PT-ADLSB-PRQ-PGVA16-001-B2_m0141.jpg":[0.064,0.151,0.972,0.979],"PT-ADLSB-PRQ-PGVA16-003-O1_m0004.jpg":[0.009,0.227,0.979,0.985],"PT-ADLSB-PRQ-PGVA16-004-M1_m0060.jpg":[0.039,0.03,0.854,1],"PT-ADLSB-PRQ-PGVA16-004-M1_m0062.jpg":[0.047,0.031,0.927,0.945],"PT-ADLSB-PRQ-PGVA16-004-M1_m0063.jpg":[0.045,0.037,0.927,0.951],"PT-ADLSB-PRQ-PGVA16-004-M1_m0065.jpg":[0.047,0.03,0.927,1],"PT-ADLSB-PRQ-PGVA16-004-M1_m0067.jpg":[0.049,0.03,0.927,1],"PT-ADLSB-PRQ-PGVA16-004-M1_m0078.jpg":[0.052,0.04,0.927,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0091.jpg":[0.056,0.038,0.858,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0097.jpg":[0.067,0.041,0.927,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0098.jpg":[0.067,0.037,0.933,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0100.jpg":[0.064,0.041,0.925,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0102.jpg":[0.071,0.035,0.925,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0110.jpg":[0.055,0.03,0.965,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0111.jpg":[0.054,0.032,0.925,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0112.jpg":[0.049,0.035,0.923,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0116.jpg":[0.052,0.038,0.923,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0119.jpg":[0.034,0.035,0.918,0.984],"PT-ADLSB-PRQ-PGVA16-004-M1_m0121.jpg":[0.058,0.035,0.921,0.984],"PT-ADLSB-PRQ-PGVA16-004-M1_m0125.jpg":[0.06,0.035,0.925,0.974],"PT-ADLSB-PRQ-PGVA16-004-M1_m0133.jpg":[0.043,0.037,0.925,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0137.jpg":[0.062,0.038,0.918,0.968],"PT-ADLSB-PRQ-PGVA16-004-M1_m0140.jpg":[0.062,0.032,0.916,0.974],"PT-ADLSB-PRQ-PGVA16-004-M1_m0145.jpg":[0.039,0.031,0.916,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0146.jpg":[0.039,0.034,0.912,0.969],"PT-ADLSB-PRQ-PGVA16-004-M1_m0150.jpg":[0.034,0.035,0.914,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0153.jpg":[0.032,0.136,0.912,0.974],"PT-ADLSB-PRQ-PGVA16-004-M1_m0154.jpg":[0.037,0.031,0.916,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0155.jpg":[0.034,0.038,0.914,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0157.jpg":[0.049,0.035,0.912,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0159.jpg":[0.049,0.038,0.912,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0161.jpg":[0.052,0.041,0.912,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0162.jpg":[0.054,0.036,0.899,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0163.jpg":[0.054,0.041,0.912,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0164.jpg":[0.054,0.035,0.912,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0166.jpg":[0.056,0.038,0.914,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0168.jpg":[0.054,0.035,0.912,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0169.jpg":[0.054,0.04,0.912,0.975],"PT-ADLSB-PRQ-PGVA16-004-M1_m0172.jpg":[0.052,0.038,0.886,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0174.jpg":[0.056,0.038,0.882,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0175.jpg":[0.052,0.035,0.882,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0179.jpg":[0.056,0.121,0.88,0.981],"PT-ADLSB-PRQ-PGVA16-004-M1_m0182.jpg":[0.058,0.041,0.888,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0183.jpg":[0.052,0.035,0.925,0.972],"PT-ADLSB-PRQ-PGVA16-004-M1_m0188.jpg":[0.06,0.039,0.968,0.979],"PT-ADLSB-PRQ-PGVA16-004-M1_m0190.jpg":[0.056,0.036,0.957,0.979],"PT-ADLSB-PRQ-PGVA16-004-M1_m0193.jpg":[0.06,0.035,0.966,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0194.jpg":[0.058,0.036,0.946,0.976],"PT-ADLSB-PRQ-PGVA16-004-M1_m0195.jpg":[0.058,0.035,0.968,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0200.jpg":[0.062,0.041,0.966,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0205.jpg":[0.064,0.114,0.968,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0206.jpg":[0.062,0.032,0.968,0.979],"PT-ADLSB-PRQ-PGVA16-004-M1_m0210.jpg":[0.064,0.036,0.966,0.976],"PT-ADLSB-PRQ-PGVA16-004-M1_m0213.jpg":[0.062,0.113,0.959,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0216.jpg":[0.071,0.027,0.966,0.979],"PT-ADLSB-PRQ-PGVA16-004-M1_m0217.jpg":[0.073,0.032,0.968,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0218.jpg":[0.073,0,0.968,0.979],"PT-ADLSB-PRQ-PGVA16-004-M1_m0219.jpg":[0.073,0,0.968,0.974],"PT-ADLSB-PRQ-PGVA16-004-M1_m0247.jpg":[0.015,0.102,0.906,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0249.jpg":[0.013,0.102,0.908,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0250.jpg":[0.013,0.105,0.906,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0253.jpg":[0.011,0.107,0.91,0.983],"PT-ADLSB-PRQ-PGVA16-004-M1_m0254.jpg":[0.013,0.099,0.906,0.985],"PT-ADLSB-PRQ-PGVA16-004-M1_m0256.jpg":[0.011,0.101,1,0.985],"PT-ADLSB-PRQ-PGVA16-004-M1_m0262.jpg":[0.013,0.105,0.912,0.982],"PT-ADLSB-PRQ-PGVA16-004-M1_m0263.jpg":[0.013,0.102,0.912,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0268.jpg":[0.011,0.093,0.914,0.977],"PT-ADLSB-PRQ-PGVA16-004-M1_m0271.jpg":[0.011,0.102,0.914,0.98],"PT-ADLSB-PRQ-PGVA16-004-M1_m0274.jpg":[0.019,0.114,0.914,1],"PT-ADLSB-PRQ-PGVA16-004-M1_m0286.jpg":[0.041,0.108,0.914,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0288.jpg":[0.024,0.114,0.91,1],"PT-ADLSB-PRQ-PGVA16-004-M1_m0333.jpg":[0.047,0.11,0.983,0.976],"PT-ADLSB-PRQ-PGVA16-004-M1_m0336.jpg":[0.052,0.11,0.985,0.976],"PT-ADLSB-PRQ-PGVA16-004-M1_m0370.jpg":[0.017,0.112,0.961,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0372.jpg":[0.034,0.111,0.983,0.983],"PT-ADLSB-PRQ-PGVA16-004-M1_m0375.jpg":[0.032,0.111,0.981,0.978],"PT-ADLSB-PRQ-PGVA16-004-M1_m0376.jpg":[0.043,0.111,0.985,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0005.jpg":[0.049,0.044,0.957,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0006.jpg":[0.045,0.057,0.961,0.979],"PT-ADLSB-PRQ-PGVA16-004-M2_m0013.jpg":[0.047,0.061,0.959,0.981],"PT-ADLSB-PRQ-PGVA16-004-M2_m0015.jpg":[0.045,0.044,0.957,0.981],"PT-ADLSB-PRQ-PGVA16-004-M2_m0018.jpg":[0.043,0.044,0.955,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0025.jpg":[0.021,0.049,0.931,0.982],"PT-ADLSB-PRQ-PGVA16-004-M2_m0038.jpg":[0.043,0.035,0.94,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0096.jpg":[0.056,0.038,0.951,0.981],"PT-ADLSB-PRQ-PGVA16-004-M2_m0102.jpg":[0.032,0.032,0.97,0.977],"PT-ADLSB-PRQ-PGVA16-004-M2_m0103.jpg":[0.056,0.05,0.953,0.982],"PT-ADLSB-PRQ-PGVA16-004-M2_m0105.jpg":[0.056,0.044,0.963,0.981],"PT-ADLSB-PRQ-PGVA16-004-M2_m0110.jpg":[0.079,0.042,0.931,0.98],"PT-ADLSB-PRQ-PGVA16-004-M2_m0150.jpg":[0.088,0.048,0.963,0.977],"PT-ADLSB-PRQ-PGVA16-004-M2_m0160.jpg":[0.082,0.048,0.968,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0176.jpg":[0.073,0.106,0.953,0.974],"PT-ADLSB-PRQ-PGVA16-004-M2_m0177.jpg":[0.047,0.05,0.951,0.975],"PT-ADLSB-PRQ-PGVA16-004-M2_m0179.jpg":[0.071,0.045,0.951,0.977],"PT-ADLSB-PRQ-PGVA16-004-M2_m0202.jpg":[0.107,0.043,0.946,0.983],"PT-ADLSB-PRQ-PGVA16-004-M2_m0204.jpg":[0.067,0.041,0.944,0.978],"PT-ADLSB-PRQ-PGVA16-004-M2_m0205.jpg":[0.071,0.047,0.94,0.981],"PT-ADLSB-PRQ-PGVA16-004-M2_m0212.jpg":[0.06,0.032,0.948,0.98],"PT-ADLSB-PRQ-PGVA18-001-B1_m0096.jpg":[0.108,0.127,0.884,1],"PT-ADLSB-PRQ-PGVA18-001-B1_m0108.jpg":[0.108,0.133,0.895,1],"PT-ADLSB-PRQ-PGVA18-001-B1_m0288.jpg":[0.099,0.135,0.921,0.946],"PT-ADLSB-PRQ-PGVA18-001-B1_m0290.jpg":[0.101,0.136,0.923,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0297.jpg":[0.099,0.135,0.916,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0298.jpg":[0.099,0.133,0.914,0.946],"PT-ADLSB-PRQ-PGVA18-001-B1_m0301.jpg":[0.094,0.135,0.912,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0304.jpg":[0.097,0.137,0.916,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0308.jpg":[0.094,0.137,0.916,0.947],"PT-ADLSB-PRQ-PGVA18-001-B1_m0310.jpg":[0.101,0.137,0.918,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0311.jpg":[0.103,0.137,0.921,0.947],"PT-ADLSB-PRQ-PGVA18-001-B1_m0312.jpg":[0.099,0.137,0.918,0.947],"PT-ADLSB-PRQ-PGVA18-001-B1_m0313.jpg":[0.099,0.135,0.921,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0314.jpg":[0.099,0.135,0.923,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0316.jpg":[0.099,0.139,0.923,0.947],"PT-ADLSB-PRQ-PGVA18-001-B1_m0318.jpg":[0.101,0.137,0.925,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0319.jpg":[0.101,0.137,0.925,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0320.jpg":[0.101,0.137,0.923,0.947],"PT-ADLSB-PRQ-PGVA18-001-B1_m0324.jpg":[0.099,0.139,0.927,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0328.jpg":[0.103,0.137,0.929,0.949],"PT-ADLSB-PRQ-PGVA18-001-B1_m0331.jpg":[0.099,0.142,0.927,0.952],"PT-ADLSB-PRQ-PGVA18-001-B1_m0332.jpg":[0.101,0.142,0.925,0.954],"PT-ADLSB-PRQ-PGVA18-001-B1_m0337.jpg":[0.11,0.125,0.925,0.99],"PT-ADLSB-PRQ-PGVA18-001-B1_m0342.jpg":[0.101,0.138,0.966,0.931],"PT-ADLSB-PRQ-PGVA18-001-B1_m0345.jpg":[0.105,0.139,0.966,0.931],"PT-ADLSB-PRQ-PGVA18-001-B1_m0348.jpg":[0.105,0.142,0.966,0.931],"PT-ADLSB-PRQ-PGVA18-001-B1_m0352.jpg":[0.103,0.139,0.966,0.926],"PT-ADLSB-PRQ-PGVA18-001-B1_m0354.jpg":[0.105,0.137,0.966,0.926],"PT-ADLSB-PRQ-PGVA18-001-B1_m0357.jpg":[0.105,0.137,0.968,0.926],"PT-ADLSB-PRQ-PGVA18-001-B1_m0365.jpg":[0.109,0.141,0.959,0.941],"PT-ADLSB-PRQ-PGVA18-001-B1_m0371.jpg":[0.105,0.137,0.953,0.94],"PT-ADLSB-PRQ-PGVA18-001-B1_m0374.jpg":[0.105,0.14,0.953,0.948],"PT-ADLSB-PRQ-PGVA18-001-B1_m0375.jpg":[0.107,0.136,0.953,0.938],"PT-ADLSB-PRQ-PGVA18-001-B1_m0376.jpg":[0.105,0.136,0.953,0.938],"PT-ADLSB-PRQ-PGVA18-001-B1_m0388.jpg":[0.107,0.136,0.953,0.953],"PT-ADLSB-PRQ-PGVA18-001-B1_m0392.jpg":[0.103,0.138,0.951,0.938],"PT-ADLSB-PRQ-PGVA18-001-B1_m0396.jpg":[0.095,0.15,0.93,0.99],"PT-ADLSB-PRQ-PGVA18-001-B1_m0400.jpg":[0.097,0.136,0.944,0.938],"PT-ADLSB-PRQ-PGVA18-001-B1_m0404.jpg":[0.101,0.138,0.94,0.938],"PT-ADLSB-PRQ-PGVA18-001-B2_m0011.jpg":[0.062,0.111,0.948,0.945],"PT-ADLSB-PRQ-PGVA18-001-B2_m0012.jpg":[0.064,0.111,0.951,0.94],"PT-ADLSB-PRQ-PGVA18-001-B2_m0018.jpg":[0.056,0.108,0.94,0.937],"PT-ADLSB-PRQ-PGVA18-001-B2_m0020.jpg":[0.056,0.108,0.942,0.935],"PT-ADLSB-PRQ-PGVA18-001-B2_m0026.jpg":[0.056,0.106,0.942,0.937],"PT-ADLSB-PRQ-PGVA18-001-B2_m0030.jpg":[0.056,0.108,0.942,0.937],"PT-ADLSB-PRQ-PGVA18-001-B2_m0047.jpg":[0.07,0.17,0.96,0.99],"PT-ADLSB-PRQ-PGVA18-001-B2_m0055.jpg":[0.052,0.167,0.931,0.944],"PT-ADLSB-PRQ-PGVA18-001-B2_m0061.jpg":[0.049,0.168,0.929,0.945],"PT-ADLSB-PRQ-PGVA18-001-B2_m0079.jpg":[0.12,0.112,0.921,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0090.jpg":[0.118,0.114,0.914,0.94],"PT-ADLSB-PRQ-PGVA18-001-B2_m0095.jpg":[0.12,0.112,0.916,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0097.jpg":[0.055,0.115,0.955,0.94],"PT-ADLSB-PRQ-PGVA18-001-B2_m0099.jpg":[0.12,0.112,0.916,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0104.jpg":[0.12,0.112,0.914,0.945],"PT-ADLSB-PRQ-PGVA18-001-B2_m0106.jpg":[0.122,0.107,0.916,0.939],"PT-ADLSB-PRQ-PGVA18-001-B2_m0111.jpg":[0.127,0.11,0.916,0.944],"PT-ADLSB-PRQ-PGVA18-001-B2_m0112.jpg":[0.127,0.112,0.916,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0118.jpg":[0.107,0.11,0.903,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0159.jpg":[0.108,0.172,0.969,0.938],"PT-ADLSB-PRQ-PGVA18-001-B2_m0161.jpg":[0.112,0.167,0.966,0.939],"PT-ADLSB-PRQ-PGVA18-001-B2_m0166.jpg":[0.026,0.169,0.968,0.942],"PT-ADLSB-PRQ-PGVA18-001-B2_m0172.jpg":[0.026,0.17,0.968,0.944],"PT-ADLSB-PRQ-PGVA18-001-B2_m0177.jpg":[0.026,0.172,0.903,0.944],"PT-ADLSB-PRQ-PGVA18-001-B3_m0004.jpg":[0.077,0.132,0.925,0.931],"PT-ADLSB-PRQ-PGVA18-001-B3_m0005.jpg":[0.079,0.134,0.925,0.929],"PT-ADLSB-PRQ-PGVA18-001-B3_m0012.jpg":[0.082,0.136,0.914,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0013.jpg":[0.086,0.131,0.914,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0015.jpg":[0.084,0.133,0.925,0.93],"PT-ADLSB-PRQ-PGVA18-001-B3_m0017.jpg":[0.086,0.131,0.929,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0019.jpg":[0.086,0.133,0.929,0.93],"PT-ADLSB-PRQ-PGVA18-001-B3_m0022.jpg":[0.088,0.131,0.923,0.929],"PT-ADLSB-PRQ-PGVA18-001-B3_m0028.jpg":[0.073,0.133,0.914,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0030.jpg":[0.062,0.135,0.903,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0036.jpg":[0.062,0.136,0.923,0.93],"PT-ADLSB-PRQ-PGVA18-001-B3_m0038.jpg":[0.06,0.12,0.9,0.995],"PT-ADLSB-PRQ-PGVA18-001-B3_m0041.jpg":[0.06,0.13,0.921,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0042.jpg":[0.06,0.13,0.921,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0043.jpg":[0.058,0.13,0.912,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0047.jpg":[0.058,0.127,0.912,0.924],"PT-ADLSB-PRQ-PGVA18-001-B3_m0049.jpg":[0.056,0.13,0.91,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0055.jpg":[0.045,0.127,0.897,0.921],"PT-ADLSB-PRQ-PGVA18-001-B3_m0056.jpg":[0.045,0.13,0.897,0.924],"PT-ADLSB-PRQ-PGVA18-001-B3_m0057.jpg":[0.045,0.135,0.897,0.924],"PT-ADLSB-PRQ-PGVA18-001-B3_m0058.jpg":[0.039,0.125,0.893,0.918],"PT-ADLSB-PRQ-PGVA18-001-B3_m0062.jpg":[0.054,0.131,0.927,0.929],"PT-ADLSB-PRQ-PGVA18-001-B3_m0063.jpg":[0.052,0.133,0.925,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0069.jpg":[0.054,0.133,0.925,0.93],"PT-ADLSB-PRQ-PGVA18-001-B3_m0070.jpg":[0.054,0.131,0.912,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0071.jpg":[0.054,0.136,0.912,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0077.jpg":[0.045,0.13,0.921,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0080.jpg":[0.047,0.127,0.923,0.924],"PT-ADLSB-PRQ-PGVA18-001-B3_m0088.jpg":[0.037,0.131,0.918,0.929],"PT-ADLSB-PRQ-PGVA18-001-B3_m0091.jpg":[0.039,0.133,0.918,0.927],"PT-ADLSB-PRQ-PGVA18-001-B3_m0094.jpg":[0.047,0.134,0.929,0.932],"PT-ADLSB-PRQ-PGVA18-001-B3_m0102.jpg":[0.043,0.136,0.927,0.93],"PT-ADLSB-PRQ-PGVA18-001-B3_m0109.jpg":[0.058,0.138,0.942,0.922],"PT-ADLSB-PRQ-PGVA18-001-B3_m0119.jpg":[0.055,0.195,0.93,0.935],"PT-ADLSB-PRQ-PGVA18-001-B3_m0133.jpg":[0.058,0.202,0.944,0.938],"PT-ADLSB-PRQ-PGVA18-001-B3_m0146.jpg":[0.058,0.203,0.944,0.939],"PT-ADLSB-PRQ-PGVA18-001-B3_m0147.jpg":[0.056,0.201,0.942,0.936],"PT-ADLSB-PRQ-PGVA18-001-B3_m0148.jpg":[0.056,0.203,0.942,0.939],"PT-ADLSB-PRQ-PGVA18-001-B3_m0152.jpg":[0.058,0.203,0.944,0.939],"PT-ADLSB-PRQ-PGVA18-001-B3_m0161.jpg":[0.058,0.201,0.944,0.936],"PT-ADLSB-PRQ-PGVA18-001-B3_m0169.jpg":[0.056,0.202,0.942,0.941],"PT-ADLSB-PRQ-PGVA18-001-B3_m0170.jpg":[0.056,0.202,0.944,0.939],"PT-ADLSB-PRQ-PGVA18-001-B3_m0174.jpg":[0.056,0.202,0.944,0.939],"PT-ADLSB-PRQ-PGVA18-001-B3_m0180.jpg":[0.056,0.198,0.94,0.936],"PT-ADLSB-PRQ-PGVA18-001-B3_m0181.jpg":[0.056,0.199,0.94,0.941],"PT-ADLSB-PRQ-PGVA18-001-B3_m0182.jpg":[0.056,0.199,0.94,0.938],"PT-ADLSB-PRQ-PGVA18-001-B3_m0183.jpg":[0.058,0.199,0.942,0.941],"PT-ADLSB-PRQ-PGVA18-001-B3_m0189.jpg":[0.056,0.198,0.936,0.939],"PT-ADLSB-PRQ-PGVA18-001-B4_m0024.jpg":[0.079,0.149,0.953,0.952],"PT-ADLSB-PRQ-PGVA18-001-B4_m0036.jpg":[0.129,0.142,0.957,0.952],"PT-ADLSB-PRQ-PGVA18-001-B4_m0043.jpg":[0.124,0.141,0.946,0.949],"PT-ADLSB-PRQ-PGVA18-001-B4_m0063.jpg":[0.114,0.144,0.957,0.948],"PT-ADLSB-PRQ-PGVA18-001-B5_m0005.jpg":[0.101,0.136,0.97,0.942],"PT-ADLSB-PRQ-PGVA18-001-B5_m0007.jpg":[0.105,0.136,0.976,0.94],"PT-ADLSB-PRQ-PGVA18-001-B5_m0015.jpg":[0.086,0.134,0.957,0.944],"PT-ADLSB-PRQ-PGVA18-001-B5_m0021.jpg":[0.09,0.133,0.963,0.947],"PT-ADLSB-PRQ-PGVA18-001-B5_m0029.jpg":[0.088,0.133,0.963,0.949],"PT-ADLSB-PRQ-PGVA18-001-B5_m0030.jpg":[0.088,0.137,0.963,0.95],"PT-ADLSB-PRQ-PGVA18-001-B5_m0049.jpg":[0.088,0.138,0.959,0.949],"PT-ADLSB-PRQ-PGVA18-001-B5_m0053.jpg":[0.09,0.137,0.959,0.944],"PT-ADLSB-PRQ-PGVA18-001-B5_m0058.jpg":[0.086,0.138,0.957,0.949],"PT-ADLSB-PRQ-PGVA18-001-B5_m0074.jpg":[0.073,0.136,0.938,0.949],"PT-ADLSB-PRQ-PGVA18-001-B5_m0124.jpg":[0.105,0.133,0.957,0.949],"PT-ADLSB-PRQ-PGVA18-004-M1_m0111.jpg":[0.077,0.097,0.88,0.908],"PT-ADLSB-PRQ-PGVA18-004-M1_m0112.jpg":[0.075,0.097,0.88,0.908],"PT-ADLSB-PRQ-PGVA18-004-M1_m0297.jpg":[0.081,0.194,0.916,1],"PT-ADLSB-PRQ-PGVA18-004-M1_m0412.jpg":[0.098,0.076,0.914,1],"PT-ADLSB-PRQ-PGVA18-004-M1_m0415.jpg":[0.098,0.074,0.914,1],"PT-ADLSB-PRQ-PGVA18-004-M1_m0416.jpg":[0.1,0.079,0.916,1],"PT-ADLSB-PRQ-PGVA18-004-M1_m0418.jpg":[0.081,0.199,0.91,1],"PT-ADLSB-PRQ-PGVA18-004-M2_m0008.jpg":[0.054,0.139,0.938,0.927],"PT-ADLSB-PRQ-PGVA18-004-M2_m0035.jpg":[0.094,0.147,0.938,0.927],"PT-ADLSB-PRQ-PGVA18-004-M2_m0043.jpg":[0.052,0.146,0.94,0.927],"PT-ADLSB-PRQ-PGVA18-004-M2_m0054.jpg":[0.103,0.141,0.94,0.927],"PT-ADLSB-PRQ-PGVA18-004-M2_m0056.jpg":[0.092,0.144,0.936,0.931],"PT-ADLSB-PRQ-PGVA18-004-M2_m0069.jpg":[0.092,0.084,0.936,0.924],"PT-ADLSB-PRQ-PGVA18-004-M2_m0070.jpg":[0.092,0.084,0.936,0.924],"PT-ADLSB-PRQ-PGVA18-004-M2_m0072.jpg":[0.092,0.086,0.938,0.922],"PT-ADLSB-PRQ-PGVA18-004-M2_m0081.jpg":[0.084,0.144,0.925,0.929],"PT-ADLSB-PRQ-PGVA18-004-M2_m0174.jpg":[0,0.172,0.924,0.932],"PT-ADLSB-PRQ-PGVA18-004-M2_m0180.jpg":[0,0.168,0.932,0.929],"PT-ADLSB-PRQ-PGVA18-004-M3_m0007.jpg":[0.064,0.095,0.899,0.903],"PT-ADLSB-PRQ-PGVA18-004-M3_m0008.jpg":[0.069,0.1,0.901,0.906],"PT-ADLSB-PRQ-PGVA18-004-M3_m0029.jpg":[0.071,0.1,0.906,0.911],"PT-ADLSB-PRQ-PGVA18-004-M3_m0034.jpg":[0.077,0.101,0.908,0.913],"PT-ADLSB-PRQ-PGVA18-004-M3_m0040.jpg":[0.084,0.096,0.903,0.913],"PT-ADLSB-PRQ-PGVA18-004-M3_m0073.jpg":[0.099,0.101,0.91,0.913],"PT-ADLSB-PRQ-PGVA18-004-M3_m0098.jpg":[0.071,0.107,0.91,0.915],"PT-ADLSB-PRQ-PGVA18-004-M3_m0108.jpg":[0.08,0.155,0.91,0.97],"PT-ADLSB-PRQ-PGVA18-004-M3_m0139.jpg":[0.073,0.099,0.929,0.911],"PT-ADLSB-PRQ-PGVA18-004-M3_m0146.jpg":[0.079,0.099,0.931,0.911],"PT-ADLSB-PRQ-PGVA18-004-M3_m0153.jpg":[0.084,0.099,0.929,0.912],"PT-ADLSB-PRQ-PGVA23-004-M1_m0046.jpg":[0.059,0.151,0.864,1],"PT-ADLSB-PRQ-PGVA23-004-M1_m0132.jpg":[0.042,0.122,0.921,1],"PT-ADLSB-PRQ-PGVA23-004-M1_m0178.jpg":[0.079,0.108,0.906,1],"PT-ADLSB-PRQ-PSEI01-004-M1_m0005.jpg":[0.099,0.148,0.951,1],"PT-ADLSB-PRQ-PSEI01-004-M1_m0009.jpg":[0.09,0.066,0.927,0.929],"PT-ADLSB-PRQ-PSEI01-004-M1_m0015.jpg":[0.129,0.095,0.916,0.924],"PT-ADLSB-PRQ-PSEI01-004-M1_m0026.jpg":[0.079,0.103,0.914,1],"PT-ADLSB-PRQ-PSEI01-004-M1_m0079.jpg":[0.075,0.165,0.959,0.922],"PT-ADLSB-PRQ-PSEI01-004-M1_m0091.jpg":[0.073,0.138,0.974,0.942],"PT-ADLSB-PRQ-PSEI01-004-M1_m0100.jpg":[0.075,0.17,0.968,0.931],"PT-ADLSB-PRQ-PSEI01-004-M1_m0119.jpg":[0.082,0.172,0.966,0.931],"PT-ADLSB-PRQ-PSEI01-004-M1_m0126.jpg":[0.086,0.174,0.963,0.936],"PT-ADLSB-PRQ-PSEI01-004-M1_m0134.jpg":[0.088,0.181,0.968,0.937],"PT-ADLSB-PRQ-PSEI01-004-M1_m0139.jpg":[0.086,0.173,0.97,0.932],"PT-ADLSB-PRQ-PSEI01-004-M1_m0193.jpg":[0.112,0.171,0.974,0.933],"PT-ADLSB-PRQ-PSEI01-004-M1_m0198.jpg":[0.114,0.171,0.974,0.933],"PT-ADLSB-PRQ-PSEI01-004-M1_m0200.jpg":[0.12,0.167,0.974,0.93],"PT-ADLSB-PRQ-PSEI01-004-M1_m0203.jpg":[0.114,0.167,0.972,0.93],"PT-ADLSB-PRQ-PSEI01-004-M1_m0207.jpg":[0.12,0.168,0.974,0.933],"PT-ADLSB-PRQ-PSEI01-004-M1_m0208.jpg":[0.12,0.171,0.974,0.933],"PT-ADLSB-PRQ-PSEI01-004-M2_m0305.jpg":[0.077,0.168,0.94,0.932],"PT-ADLSB-PRQ-PSEI01-004-M2_m0306.jpg":[0.079,0.175,0.948,0.935],"PT-ADLSB-PRQ-PSEI01-004-M2_m0310.jpg":[0.079,0.178,0.948,0.931],"PT-ADLSB-PRQ-PSEI07-001-B1_m0008.jpg":[0.073,0.163,0.914,0.963],"PT-ADLSB-PRQ-PSEI07-001-B1_m0010.jpg":[0.069,0.159,0.916,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0014.jpg":[0.073,0.147,0.942,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0016.jpg":[0.071,0.084,0.921,0.964],"PT-ADLSB-PRQ-PSEI07-001-B1_m0019.jpg":[0.06,0.158,0.929,0.957],"PT-ADLSB-PRQ-PSEI07-001-B1_m0020.jpg":[0.064,0.154,0.906,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0021.jpg":[0.062,0.155,0.912,0.961],"PT-ADLSB-PRQ-PSEI07-001-B1_m0023.jpg":[0.067,0.152,0.936,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0024.jpg":[0.064,0.062,0.933,0.961],"PT-ADLSB-PRQ-PSEI07-001-B1_m0026.jpg":[0.064,0.141,0.929,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0031.jpg":[0.056,0.145,0.884,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0042.jpg":[0.056,0.145,0.903,0.965],"PT-ADLSB-PRQ-PSEI07-001-B1_m0044.jpg":[0.049,0.143,0.882,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0046.jpg":[0.054,0.141,0.884,0.967],"PT-ADLSB-PRQ-PSEI07-001-B1_m0047.jpg":[0.052,0.143,0.882,0.964],"PT-ADLSB-PRQ-PSEI07-001-B1_m0048.jpg":[0.052,0.148,0.882,0.964],"PT-ADLSB-PRQ-PSEI07-001-B1_m0050.jpg":[0.054,0.153,0.946,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0059.jpg":[0.047,0.147,0.91,0.965],"PT-ADLSB-PRQ-PSEI07-001-B1_m0060.jpg":[0.011,0.147,0.828,0.963],"PT-ADLSB-PRQ-PSEI07-001-B1_m0065.jpg":[0.047,0.153,0.908,0.968],"PT-ADLSB-PRQ-PSEI07-001-B1_m0075.jpg":[0.049,0.161,0.946,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0077.jpg":[0.049,0.15,0.942,0.95],"PT-ADLSB-PRQ-PSEI07-001-B1_m0079.jpg":[0.047,0.148,0.948,0.951],"PT-ADLSB-PRQ-PSEI07-001-B1_m0080.jpg":[0.082,0.145,0.944,0.95],"PT-ADLSB-PRQ-PSEI07-001-B1_m0084.jpg":[0.047,0.148,0.951,0.954],"PT-ADLSB-PRQ-PSEI07-001-B1_m0091.jpg":[0.045,0.138,0.869,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0092.jpg":[0.043,0.136,0.878,0.95],"PT-ADLSB-PRQ-PSEI07-001-B1_m0093.jpg":[0.047,0.153,0.871,0.947],"PT-ADLSB-PRQ-PSEI07-001-B1_m0097.jpg":[0.045,0.151,0.942,0.95],"PT-ADLSB-PRQ-PSEI07-001-B1_m0098.jpg":[0.043,0.145,0.878,0.951],"PT-ADLSB-PRQ-PSEI07-001-B1_m0100.jpg":[0.045,0.145,0.88,0.954],"PT-ADLSB-PRQ-PSEI07-001-B1_m0102.jpg":[0.045,0.15,0.899,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0105.jpg":[0.045,0.149,0.903,0.955],"PT-ADLSB-PRQ-PSEI07-001-B1_m0107.jpg":[0.045,0.154,0.948,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0109.jpg":[0.045,0.137,0.948,0.957],"PT-ADLSB-PRQ-PSEI07-001-B1_m0112.jpg":[0.043,0.153,0.946,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0113.jpg":[0.045,0.155,0.946,0.964],"PT-ADLSB-PRQ-PSEI07-001-B1_m0115.jpg":[0.043,0.154,0.976,0.96],"PT-ADLSB-PRQ-PSEI07-001-B1_m0118.jpg":[0.045,0.137,0.968,0.954],"PT-ADLSB-PRQ-PSEI07-001-B1_m0121.jpg":[0.045,0.145,0.961,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0126.jpg":[0.045,0.144,0.976,0.967],"PT-ADLSB-PRQ-PSEI07-001-B1_m0129.jpg":[0.043,0.14,0.946,0.961],"PT-ADLSB-PRQ-PSEI07-001-B1_m0134.jpg":[0.045,0.143,0.946,0.96],"PT-ADLSB-PRQ-PSEI07-001-B1_m0141.jpg":[0.043,0.137,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0144.jpg":[0.043,0.141,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0149.jpg":[0.045,0.143,0.944,0.964],"PT-ADLSB-PRQ-PSEI07-001-B1_m0152.jpg":[0.043,0.135,0.946,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0153.jpg":[0.112,0.137,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0156.jpg":[0.041,0.139,0.946,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0171.jpg":[0.041,0.137,0.944,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0183.jpg":[0.041,0.14,0.944,0.959],"PT-ADLSB-PRQ-PSEI07-001-B1_m0196.jpg":[0.041,0.138,0.946,1],"PT-ADLSB-PRQ-PSEI07-001-B1_m0197.jpg":[0.041,0.142,0.869,0.945],"PT-ADLSB-PRQ-PSEI07-001-B1_m0246.jpg":[0.133,0.143,0.946,0.943],"PT-ADLSB-PRQ-PSEI07-001-B1_m0247.jpg":[0.131,0.133,0.948,0.941],"PT-ADLSB-PRQ-PSEI07-001-B1_m0249.jpg":[0.131,0.139,0.948,0.941],"PT-ADLSB-PRQ-PSEI07-001-B1_m0259.jpg":[0.06,0.135,0.865,0.995],"PT-ADLSB-PRQ-PSEI07-001-B1_m0275.jpg":[0.075,0.125,0.945,0.99],"PT-ADLSB-PRQ-PSEI07-001-B1_m0287.jpg":[0.124,0.148,0.953,0.942],"PT-ADLSB-PRQ-PSEI07-001-B1_m0327.jpg":[0.127,0.139,0.948,0.939],"PT-ADLSB-PRQ-PSEI07-001-B1_m0351.jpg":[0.135,0.136,0.951,0.941],"PT-ADLSB-PRQ-PSEI07-001-B1_m0367.jpg":[0.124,0.125,0.948,0.939],"PT-ADLSB-PRQ-PSEI07-001-B1_m0370.jpg":[0.135,0.128,0.944,0.932],"PT-ADLSB-PRQ-PSEI07-001-B1_m0378.jpg":[0.131,0.129,0.944,0.941],"PT-ADLSB-PRQ-PSEI07-001-B1_m0384.jpg":[0.115,0.1,0.89,0.955],"PT-ADLSB-PRQ-PSEI07-001-B1_m0392.jpg":[0.011,0.124,0.888,0.927],"PT-ADLSB-PRQ-PSEI07-001-B1_m0407.jpg":[0.028,0.137,0.942,0.935],"PT-ADLSB-PRQ-PSEI07-001-B1_m0408.jpg":[0.03,0.136,0.94,0.945],"PT-ADLSB-PRQ-PSEI07-001-B1_m0421.jpg":[0.142,0.135,0.953,0.96],"PT-ADLSB-PRQ-PSEI07-001-B1_m0424.jpg":[0.146,0.139,0.948,0.965],"PT-ADLSB-PRQ-PSEI07-001-B1_m0429.jpg":[0.146,0.137,0.953,0.963],"PT-ADLSB-PRQ-PSEI07-001-B1_m0431.jpg":[0.155,0.131,0.944,0.96],"PT-ADLSB-PRQ-PSEI07-001-B1_m0436.jpg":[0.152,0.138,0.953,0.96],"PT-ADLSB-PRQ-PSEI07-001-B1_m0439.jpg":[0.148,0.136,0.951,0.95],"PT-ADLSB-PRQ-PSEI07-001-B1_m0442.jpg":[0.163,0.14,0.951,0.965],"PT-ADLSB-PRQ-PSEI07-001-B1_m0453.jpg":[0.112,0.141,0.944,0.966],"PT-ADLSB-PRQ-PSEI07-001-B1_m0455.jpg":[0.146,0.136,0.944,0.958],"PT-ADLSB-PRQ-PSEI07-001-B1_m0463.jpg":[0.146,0.129,0.94,0.951],"PT-ADLSB-PRQ-PSEI07-001-B1_m0468.jpg":[0.152,0.131,0.966,0.958],"PT-ADLSB-PRQ-PSEI07-001-B1_m0472.jpg":[0.144,0.121,0.938,0.946],"PT-ADLSB-PRQ-PSEI07-001-B1_m0479.jpg":[0.011,0.117,0.854,0.962],"PT-ADLSB-PRQ-PSEI07-001-B1_m0486.jpg":[0.028,0.116,0.974,0.963],"PT-ADLSB-PRQ-PSEI07-001-B1_m0487.jpg":[0.034,0.117,0.966,0.956],"PT-ADLSB-PRQ-PSEI07-001-B1_m0495.jpg":[0.032,0.123,0.955,0.953],"PT-ADLSB-PRQ-PSEI07-003-O1_m0006.jpg":[0.043,0.117,0.94,0.965],"PT-ADLSB-PRQ-PSEI07-003-O1_m0009.jpg":[0.045,0.119,0.938,0.968],"PT-ADLSB-PRQ-PSEI07-003-O1_m0012.jpg":[0.049,0.118,0.936,0.967],"PT-ADLSB-PRQ-PSEI07-003-O1_m0013.jpg":[0.049,0.115,0.931,0.965],"PT-ADLSB-PRQ-PSEI07-003-O1_m0014.jpg":[0.047,0.113,0.931,0.964],"PT-ADLSB-PRQ-PSEI07-003-O1_m0018.jpg":[0.054,0.113,0.931,0.964],"PT-ADLSB-PRQ-PSEI07-003-O1_m0020.jpg":[0.047,0.112,0.933,0.959],"PT-ADLSB-PRQ-PSEI07-003-O1_m0021.jpg":[0.094,0.112,0.933,0.965],"PT-ADLSB-PRQ-PSEI07-003-O1_m0024.jpg":[0.045,0.113,0.929,0.967],"PT-ADLSB-PRQ-PSEI07-003-O1_m0025.jpg":[0.094,0.109,0.933,0.963],"PT-ADLSB-PRQ-PSEI07-003-O1_m0033.jpg":[0.041,0.116,0.927,0.963],"PT-ADLSB-PRQ-PSEI07-003-O1_m0035.jpg":[0.011,0.113,0.88,0.966],"PT-ADLSB-PRQ-PSEI07-003-O1_m0046.jpg":[0.034,0.117,0.933,0.962],"PT-ADLSB-PRQ-PSEI07-003-O1_m0051.jpg":[0.067,0.112,0.929,0.967],"PT-ADLSB-PRQ-PSEI07-003-O1_m0052.jpg":[0.034,0.115,0.933,0.965],"PT-ADLSB-PRQ-PSEI07-003-O1_m0054.jpg":[0.037,0.121,0.931,0.956],"PT-ADLSB-PRQ-PSEI07-003-O1_m0060.jpg":[0.034,0.123,0.933,0.954],"PT-ADLSB-PRQ-PSEI07-003-O1_m0061.jpg":[0.034,0.12,0.936,0.952],"PT-ADLSB-PRQ-PSEI07-003-O1_m0062.jpg":[0.034,0.121,0.936,0.956],"PT-ADLSB-PRQ-PSEI07-003-O1_m0063.jpg":[0.034,0.12,0.931,0.954],"PT-ADLSB-PRQ-PSEI07-003-O1_m0066.jpg":[0.097,0.123,0.936,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0005.jpg":[0,0.09,0.931,0.948],"PT-ADLSB-PRQ-PSEI07-004-M1_m0010.jpg":[0.002,0.093,0.929,0.945],"PT-ADLSB-PRQ-PSEI07-004-M1_m0011.jpg":[0,0.096,0.921,0.945],"PT-ADLSB-PRQ-PSEI07-004-M1_m0012.jpg":[0.002,0.098,0.925,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0014.jpg":[0,0.098,0.925,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0018.jpg":[0.101,0.098,0.925,0.919],"PT-ADLSB-PRQ-PSEI07-004-M1_m0019.jpg":[0.107,0.095,0.927,0.948],"PT-ADLSB-PRQ-PSEI07-004-M1_m0020.jpg":[0.107,0.101,0.925,0.949],"PT-ADLSB-PRQ-PSEI07-004-M1_m0021.jpg":[0,0.103,0.91,0.93],"PT-ADLSB-PRQ-PSEI07-004-M1_m0025.jpg":[0.0,0.095,0.918,0.963],"PT-ADLSB-PRQ-PSEI07-004-M1_m0026.jpg":[0.002,0.091,0.979,0.955],"PT-ADLSB-PRQ-PSEI07-004-M1_m0028.jpg":[0,0.098,0.927,0.926],"PT-ADLSB-PRQ-PSEI07-004-M1_m0029.jpg":[0,0.098,0.914,0.927],"PT-ADLSB-PRQ-PSEI07-004-M1_m0030.jpg":[0.004,0.096,0.996,0.927],"PT-ADLSB-PRQ-PSEI07-004-M1_m0032.jpg":[0.006,0.092,0.903,0.927],"PT-ADLSB-PRQ-PSEI07-004-M1_m0034.jpg":[0.021,0.094,0.998,0.927],"PT-ADLSB-PRQ-PSEI07-004-M1_m0035.jpg":[0.006,0.096,1.0,0.929],"PT-ADLSB-PRQ-PSEI07-004-M1_m0037.jpg":[0.02,0.085,0.975,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0038.jpg":[0.009,0.089,0.996,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0040.jpg":[0.032,0.086,0.901,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0041.jpg":[0.058,0.086,0.994,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0042.jpg":[0.0,0.098,0.914,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0043.jpg":[0.052,0.092,1.0,0.956],"PT-ADLSB-PRQ-PSEI07-004-M1_m0044.jpg":[0.028,0.096,0.903,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0046.jpg":[0.058,0.101,1,0.956],"PT-ADLSB-PRQ-PSEI07-004-M1_m0047.jpg":[0.039,0.101,1.0,0.959],"PT-ADLSB-PRQ-PSEI07-004-M1_m0049.jpg":[0.009,0.101,1.0,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0050.jpg":[0.004,0.104,0.903,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0052.jpg":[0.03,0.104,0.946,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0054.jpg":[0.039,0.223,0.924,0.977],"PT-ADLSB-PRQ-PSEI07-004-M1_m0055.jpg":[0.045,0.223,0.995,0.977],"PT-ADLSB-PRQ-PSEI07-004-M1_m0056.jpg":[0.045,0.219,1,0.971],"PT-ADLSB-PRQ-PSEI07-004-M1_m0058.jpg":[0.043,0.095,0.996,0.972],"PT-ADLSB-PRQ-PSEI07-004-M1_m0059.jpg":[0.039,0.1,0.987,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0060.jpg":[0.034,0.1,0.912,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0062.jpg":[0.045,0.221,1,0.971],"PT-ADLSB-PRQ-PSEI07-004-M1_m0064.jpg":[0.048,0.22,1,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0073.jpg":[0.039,0.067,0.998,0.971],"PT-ADLSB-PRQ-PSEI07-004-M1_m0074.jpg":[0.065,0.2,0.96,0.998],"PT-ADLSB-PRQ-PSEI07-004-M1_m0078.jpg":[0.052,0.022,0.951,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0079.jpg":[0.037,0.023,0.974,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0080.jpg":[0.039,0.031,0.968,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0082.jpg":[0.011,0.033,0.929,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0083.jpg":[0.049,0.024,0.976,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0086.jpg":[0.037,0.098,0.97,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0088.jpg":[0.034,0.109,0.97,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0089.jpg":[0.041,0.028,0.97,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0090.jpg":[0.008,0.106,0.966,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0092.jpg":[0.05,0.075,0.99,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0094.jpg":[0.022,0.013,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0095.jpg":[0.025,0.013,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0096.jpg":[0.016,0.097,0.972,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0097.jpg":[0.039,0.084,0.966,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0098.jpg":[0.073,0.083,0.974,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0099.jpg":[0.019,0.026,0.969,0.993],"PT-ADLSB-PRQ-PSEI07-004-M1_m0100.jpg":[0.031,0.102,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0101.jpg":[0.025,0.099,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0103.jpg":[0.022,0.105,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0104.jpg":[0.127,0.106,0.976,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0105.jpg":[0.031,0.102,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0106.jpg":[0.022,0.095,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0107.jpg":[0.082,0.096,0.976,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0109.jpg":[0.091,0.113,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0110.jpg":[0.059,0.098,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0113.jpg":[0.065,0.075,0.98,0.998],"PT-ADLSB-PRQ-PSEI07-004-M1_m0114.jpg":[0.068,0.11,0.975,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0117.jpg":[0.082,0.102,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0118.jpg":[0.034,0.098,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0119.jpg":[0.085,0.095,0.966,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0120.jpg":[0.039,0.097,0.966,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0121.jpg":[0.091,0.098,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0122.jpg":[0.039,0.094,0.912,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0123.jpg":[0.045,0.07,0.915,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0125.jpg":[0.101,0.103,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0126.jpg":[0.114,0.098,0.974,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0128.jpg":[0.118,0.1,0.974,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0129.jpg":[0.091,0.101,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0130.jpg":[0.133,0.108,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0131.jpg":[0.088,0.103,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0133.jpg":[0.127,0.103,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0134.jpg":[0.131,0.105,0.97,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0137.jpg":[0.122,0.106,0.979,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0138.jpg":[0.12,0.105,0.976,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0139.jpg":[0.127,0.108,0.976,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0140.jpg":[0.124,0.104,0.976,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0141.jpg":[0.133,0.104,0.981,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0142.jpg":[0.12,0.11,0.981,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0143.jpg":[0.118,0.107,0.981,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0144.jpg":[0.039,0.106,0.888,0.984],"PT-ADLSB-PRQ-PSEI07-004-M1_m0146.jpg":[0.131,0.105,0.981,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0147.jpg":[0.131,0.105,0.983,0.984],"PT-ADLSB-PRQ-PSEI07-004-M1_m0148.jpg":[0.14,0.108,0.983,0.992],"PT-ADLSB-PRQ-PSEI07-004-M1_m0149.jpg":[0.131,0.105,0.983,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0150.jpg":[0.129,0.105,0.983,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0152.jpg":[0.124,0.102,0.989,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0153.jpg":[0.131,0.105,0.985,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0154.jpg":[0.122,0.104,0.985,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0155.jpg":[0.127,0.104,0.987,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0156.jpg":[0.037,0.097,0.876,0.986],"PT-ADLSB-PRQ-PSEI07-004-M1_m0157.jpg":[0.122,0.095,0.983,0.984],"PT-ADLSB-PRQ-PSEI07-004-M1_m0158.jpg":[0.122,0.104,0.985,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0159.jpg":[0.127,0.098,0.983,0.985],"PT-ADLSB-PRQ-PSEI07-004-M1_m0160.jpg":[0.043,0.097,0.897,0.987],"PT-ADLSB-PRQ-PSEI07-004-M1_m0162.jpg":[0.137,0.098,0.981,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0164.jpg":[0.102,0.093,0.986,0.989],"PT-ADLSB-PRQ-PSEI07-004-M1_m0165.jpg":[0.043,0.101,0.929,0.992],"PT-ADLSB-PRQ-PSEI07-004-M1_m0166.jpg":[0.091,0.1,0.992,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0167.jpg":[0.099,0.102,0.992,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0169.jpg":[0.122,0.094,0.989,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0170.jpg":[0.124,0.103,0.985,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0171.jpg":[0.071,0.106,0.989,0.993],"PT-ADLSB-PRQ-PSEI07-004-M1_m0173.jpg":[0.129,0.104,0.994,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0174.jpg":[0.112,0.101,1,0.993],"PT-ADLSB-PRQ-PSEI07-004-M1_m0175.jpg":[0.112,0.1,1,0.993],"PT-ADLSB-PRQ-PSEI07-004-M1_m0176.jpg":[0.118,0.1,1,0.993],"PT-ADLSB-PRQ-PSEI07-004-M1_m0177.jpg":[0.116,0.097,1.0,0.982],"PT-ADLSB-PRQ-PSEI07-004-M1_m0178.jpg":[0.015,0.097,0.951,0.994],"PT-ADLSB-PRQ-PSEI07-004-M1_m0179.jpg":[0.068,0.2,0.964,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0180.jpg":[0.014,0.201,0.969,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0181.jpg":[0.16,0.17,0.895,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0183.jpg":[0.008,0.201,0.964,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0184.jpg":[0.065,0.196,0.966,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0186.jpg":[0.071,0.198,1,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0187.jpg":[0.014,0.198,0.964,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0188.jpg":[0.011,0.199,0.961,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0191.jpg":[0.008,0.204,0.978,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0192.jpg":[0.008,0.202,0.998,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0193.jpg":[0.011,0.204,0.978,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0194.jpg":[0.008,0.206,0.978,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0195.jpg":[0.011,0.201,0.946,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0196.jpg":[0.011,0.201,0.949,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0198.jpg":[0.008,0.203,0.941,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0199.jpg":[0.005,0.207,0.972,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0200.jpg":[0.005,0.203,0.938,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0201.jpg":[0.008,0.206,0.981,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0203.jpg":[0.011,0.204,0.952,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0204.jpg":[0.008,0.201,0.952,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0205.jpg":[0.011,0.207,0.966,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0206.jpg":[0.011,0.206,0.975,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0207.jpg":[0.011,0.207,0.949,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0208.jpg":[0.011,0.206,0.938,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0209.jpg":[0.011,0.203,0.935,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0211.jpg":[0.016,0.198,0.932,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0212.jpg":[0.019,0.205,0.955,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0213.jpg":[0.019,0.203,0.964,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0215.jpg":[0.016,0.204,0.949,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0216.jpg":[0.016,0.204,0.949,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0217.jpg":[0.022,0.207,0.978,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0220.jpg":[0.025,0.206,0.944,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0221.jpg":[0.022,0.207,0.969,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0223.jpg":[0.016,0.207,0.958,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0224.jpg":[0.02,0.19,0.945,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0225.jpg":[0.019,0.207,0.978,0.997],"PT-ADLSB-PRQ-PSEI07-004-M1_m0228.jpg":[0.019,0.21,0.981,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0229.jpg":[0.016,0.204,0.944,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0230.jpg":[0.019,0.204,0.938,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0231.jpg":[0.019,0.21,0.946,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0232.jpg":[0.019,0.207,0.941,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0233.jpg":[0.019,0.208,0.975,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0234.jpg":[0.022,0.205,0.995,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0235.jpg":[0.019,0.208,0.932,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0236.jpg":[0.022,0.202,0.935,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0237.jpg":[0.022,0.205,0.964,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0238.jpg":[0.019,0.207,0.961,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0239.jpg":[0.022,0.205,0.998,0.997],"PT-ADLSB-PRQ-PSEI07-004-M1_m0240.jpg":[0.019,0.207,0.946,0.996],"PT-ADLSB-PRQ-PSEI07-004-M1_m0241.jpg":[0.02,0.19,0.91,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0243.jpg":[0.025,0.195,0.955,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0244.jpg":[0.025,0.209,0.935,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0245.jpg":[0.025,0.207,0.924,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0246.jpg":[0.025,0.211,0.935,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0247.jpg":[0.025,0.208,0.938,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0248.jpg":[0.025,0.21,0.941,0.999],"PT-ADLSB-PRQ-PSEI07-004-M1_m0250.jpg":[0.025,0.21,0.924,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0251.jpg":[0.028,0.207,0.969,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0252.jpg":[0.025,0.207,0.949,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0253.jpg":[0.031,0.208,0.906,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0254.jpg":[0.032,0.213,0.998,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0257.jpg":[0.028,0.211,0.938,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0259.jpg":[0.028,0.209,0.921,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0270.jpg":[0.091,0.162,0.901,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0271.jpg":[0.011,0.157,0.991,0.963],"PT-ADLSB-PRQ-PSEI07-004-M1_m0282.jpg":[0.109,0.164,1,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0283.jpg":[0.103,0.167,0.957,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0285.jpg":[0,0.165,0.914,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0287.jpg":[0.009,0.162,0.991,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0288.jpg":[0.011,0.159,0.835,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0302.jpg":[0.107,0.165,0.948,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0303.jpg":[0.109,0.164,0.925,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0306.jpg":[0.109,0.168,0.927,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0315.jpg":[0.111,0.165,0.926,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0316.jpg":[0.108,0.168,0.932,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0319.jpg":[0.114,0.165,0.929,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0320.jpg":[0.114,0.166,0.959,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0322.jpg":[0.111,0.168,0.932,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0324.jpg":[0.011,0.164,0.839,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0325.jpg":[0.111,0.172,0.958,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0331.jpg":[0.116,0.171,0.959,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0332.jpg":[0.122,0.165,0.959,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0334.jpg":[0.119,0.168,0.941,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0335.jpg":[0.118,0.168,0.94,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0337.jpg":[0.12,0.171,0.942,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0341.jpg":[0.111,0.17,0.941,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0344.jpg":[0.085,0.155,0.93,1.0],"PT-ADLSB-PRQ-PSEI07-004-M1_m0345.jpg":[0.124,0.168,0.94,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0346.jpg":[0.119,0.168,0.941,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0348.jpg":[0.119,0.172,0.941,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0349.jpg":[0.122,0.17,0.941,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0351.jpg":[0.011,0.167,0.843,0.97],"PT-ADLSB-PRQ-PSEI07-004-M1_m0352.jpg":[0.12,0.168,0.942,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0354.jpg":[0.124,0.172,0.942,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0357.jpg":[0.125,0.174,0.944,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0358.jpg":[0.125,0.168,0.944,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0368.jpg":[0.068,0.167,0.924,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0372.jpg":[0.056,0.172,0.946,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0375.jpg":[0.054,0.17,0.946,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0382.jpg":[0.056,0.177,0.949,0.97],"PT-ADLSB-PRQ-PSEI07-004-M1_m0391.jpg":[0.059,0.176,0.955,0.97],"PT-ADLSB-PRQ-PSEI07-004-M1_m0392.jpg":[0.062,0.175,0.958,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0393.jpg":[0.011,0.166,0.852,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0397.jpg":[0.034,0.189,0.961,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0398.jpg":[0.011,0.034,0.843,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0399.jpg":[0.034,0.163,0.955,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0408.jpg":[0.026,0.164,0.974,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0409.jpg":[0.011,0.155,0.966,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0417.jpg":[0.011,0.034,0.83,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0418.jpg":[0.034,0.173,0.946,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0419.jpg":[0.095,0.15,0.955,0.995],"PT-ADLSB-PRQ-PSEI07-004-M1_m0421.jpg":[0.056,0.035,0.875,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0423.jpg":[0.031,0.172,0.949,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0425.jpg":[0.031,0.171,0.958,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0429.jpg":[0.036,0.18,0.949,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0431.jpg":[0.036,0.173,0.955,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0433.jpg":[0.031,0.172,0.955,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0447.jpg":[0.036,0.172,0.946,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0449.jpg":[0.034,0.167,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0450.jpg":[0.076,0.172,0.944,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0451.jpg":[0.034,0.17,0.944,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0454.jpg":[0.034,0.168,0.946,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0455.jpg":[0.034,0.167,0.946,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0456.jpg":[0.036,0.174,0.946,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0463.jpg":[0.011,0.166,0.878,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0464.jpg":[0.034,0.174,0.946,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0466.jpg":[0.079,0.175,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0467.jpg":[0.074,0.174,0.946,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0468.jpg":[0.079,0.175,0.946,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0469.jpg":[0.079,0.174,0.944,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0471.jpg":[0.011,0.171,0.88,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0473.jpg":[0.042,0.168,0.938,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0474.jpg":[0.042,0.175,0.938,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0477.jpg":[0.042,0.171,0.941,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0482.jpg":[0.039,0.169,0.941,0.955],"PT-ADLSB-PRQ-PSEI07-004-M1_m0486.jpg":[0.042,0.171,0.969,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0489.jpg":[0.036,0.176,0.929,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0491.jpg":[0.034,0.171,0.926,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0494.jpg":[0.039,0.175,0.926,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0498.jpg":[0.039,0.173,0.926,0.963],"PT-ADLSB-PRQ-PSEI07-004-M1_m0510.jpg":[0.039,0.166,0.924,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0512.jpg":[0.039,0.169,0.924,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0515.jpg":[0.011,0.171,0.865,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0523.jpg":[0.034,0.168,0.926,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0528.jpg":[0.036,0.166,0.926,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0537.jpg":[0.122,0.177,0.972,0.957],"PT-ADLSB-PRQ-PSEI07-004-M1_m0539.jpg":[0.125,0.173,0.969,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0540.jpg":[0.036,0.169,0.969,0.95],"PT-ADLSB-PRQ-PSEI07-004-M1_m0541.jpg":[0.036,0.173,0.969,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0548.jpg":[0.036,0.098,0.912,0.943],"PT-ADLSB-PRQ-PSEI07-004-M1_m0554.jpg":[0.036,0.094,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0555.jpg":[0.036,0.093,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0558.jpg":[0.036,0.17,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0560.jpg":[0.039,0.175,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0562.jpg":[0.136,0.173,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0563.jpg":[0.139,0.176,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0564.jpg":[0.036,0.176,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0566.jpg":[0.039,0.17,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0567.jpg":[0.036,0.178,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0568.jpg":[0.039,0.169,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0570.jpg":[0.082,0.169,0.968,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0572.jpg":[0.134,0.179,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0573.jpg":[0.055,0.15,0.97,0.99],"PT-ADLSB-PRQ-PSEI07-004-M1_m0575.jpg":[0.011,0.033,0.888,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0577.jpg":[0.011,0.176,0.886,0.934],"PT-ADLSB-PRQ-PSEI07-004-M1_m0582.jpg":[0.039,0.173,0.972,0.95],"PT-ADLSB-PRQ-PSEI07-004-M1_m0583.jpg":[0.125,0.175,0.969,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0584.jpg":[0.128,0.092,0.969,0.947],"PT-ADLSB-PRQ-PSEI07-004-M1_m0586.jpg":[0.039,0.175,0.972,0.954],"PT-ADLSB-PRQ-PSEI07-004-M1_m0587.jpg":[0.039,0.094,0.972,0.954],"PT-ADLSB-PRQ-PSEI07-004-M1_m0588.jpg":[0.039,0.094,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0590.jpg":[0.036,0.094,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0593.jpg":[0.039,0.098,0.972,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0596.jpg":[0.039,0.157,0.972,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0597.jpg":[0.122,0.178,0.972,0.952],"PT-ADLSB-PRQ-PSEI07-004-M1_m0598.jpg":[0.119,0.175,0.969,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0599.jpg":[0.119,0.177,0.958,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0600.jpg":[0.114,0.176,0.955,0.97],"PT-ADLSB-PRQ-PSEI07-004-M1_m0601.jpg":[0.108,0.176,0.969,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0602.jpg":[0.011,0.173,0.873,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0603.jpg":[0.116,0.176,0.972,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0605.jpg":[0.122,0.168,0.972,0.952],"PT-ADLSB-PRQ-PSEI07-004-M1_m0606.jpg":[0.128,0.173,0.969,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0608.jpg":[0.039,0.181,0.966,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0609.jpg":[0.039,0.179,0.966,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0610.jpg":[0.042,0.18,0.966,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0614.jpg":[0.042,0.178,0.964,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0615.jpg":[0.039,0.034,0.964,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0616.jpg":[0.039,0.176,0.964,0.963],"PT-ADLSB-PRQ-PSEI07-004-M1_m0617.jpg":[0.051,0.18,0.964,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0618.jpg":[0.045,0.175,0.964,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0619.jpg":[0.031,0.179,0.969,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0621.jpg":[0.039,0.178,0.964,0.963],"PT-ADLSB-PRQ-PSEI07-004-M1_m0622.jpg":[0.039,0.176,0.966,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0624.jpg":[0.034,0.18,0.966,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0625.jpg":[0.043,0.179,0.966,0.964],"PT-ADLSB-PRQ-PSEI07-004-M1_m0628.jpg":[0.042,0.175,0.964,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0629.jpg":[0.011,0.168,0.854,1],"PT-ADLSB-PRQ-PSEI07-004-M1_m0631.jpg":[0.034,0.179,0.966,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0632.jpg":[0.031,0.177,0.949,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0634.jpg":[0.042,0.174,0.966,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0635.jpg":[0.042,0.175,0.972,0.968],"PT-ADLSB-PRQ-PSEI07-004-M1_m0636.jpg":[0.04,0.145,0.92,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0637.jpg":[0.045,0.177,0.969,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0639.jpg":[0.048,0.175,0.969,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0642.jpg":[0.054,0.173,0.944,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0650.jpg":[0.056,0.239,0.968,0.969],"PT-ADLSB-PRQ-PSEI07-004-M1_m0653.jpg":[0.048,0.156,0.875,0.966],"PT-ADLSB-PRQ-PSEI07-004-M1_m0656.jpg":[0.051,0.096,0.918,0.961],"PT-ADLSB-PRQ-PSEI07-004-M1_m0657.jpg":[0.056,0.163,0.944,0.96],"PT-ADLSB-PRQ-PSEI07-004-M1_m0658.jpg":[0.049,0.095,0.878,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0664.jpg":[0.048,0.098,0.878,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0667.jpg":[0.051,0.152,0.912,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0668.jpg":[0.051,0.094,0.915,0.967],"PT-ADLSB-PRQ-PSEI07-004-M1_m0676.jpg":[0.054,0.038,0.929,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0680.jpg":[0.054,0.168,0.932,0.965],"PT-ADLSB-PRQ-PSEI07-004-M1_m0681.jpg":[0.054,0.095,0.866,0.962],"PT-ADLSB-PRQ-PSEI07-004-M1_m0684.jpg":[0.056,0.166,0.921,0.971],"PT-ADLSB-PRQ-PSEI07-004-M1_m0685.jpg":[0.054,0.094,0.85,0.972],"PT-ADLSB-PRQ-PSEI07-004-M1_m0686.jpg":[0.054,0.165,0.964,0.953],"PT-ADLSB-PRQ-PSEI07-004-M2_m0003.jpg":[0.082,0.084,0.946,1],"PT-ADLSB-PRQ-PSEI07-004-M2_m0005.jpg":[0.073,0.125,0.942,0.968],"PT-ADLSB-PRQ-PSEI07-004-M2_m0006.jpg":[0.075,0.123,0.906,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0009.jpg":[0.077,0.126,0.912,0.956],"PT-ADLSB-PRQ-PSEI07-004-M2_m0010.jpg":[0.077,0.126,0.946,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0012.jpg":[0.077,0.123,0.948,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0013.jpg":[0.079,0.128,0.914,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0014.jpg":[0.118,0.123,0.899,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0015.jpg":[0.079,0.121,0.948,0.968],"PT-ADLSB-PRQ-PSEI07-004-M2_m0016.jpg":[0.035,0.115,0.925,0.995],"PT-ADLSB-PRQ-PSEI07-004-M2_m0017.jpg":[0.03,0.118,0.94,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0019.jpg":[0.031,0.115,0.944,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0020.jpg":[0.031,0.11,0.944,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0022.jpg":[0.031,0.114,0.944,0.962],"PT-ADLSB-PRQ-PSEI07-004-M2_m0023.jpg":[0.034,0.116,0.94,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0025.jpg":[0.03,0.116,0.927,0.962],"PT-ADLSB-PRQ-PSEI07-004-M2_m0026.jpg":[0.034,0.111,0.935,0.962],"PT-ADLSB-PRQ-PSEI07-004-M2_m0027.jpg":[0.036,0.125,0.935,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0028.jpg":[0.039,0.12,0.941,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0029.jpg":[0.039,0.121,0.941,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0030.jpg":[0.045,0.119,0.927,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0031.jpg":[0.045,0.124,0.944,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0033.jpg":[0.045,0.122,0.927,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0034.jpg":[0.011,0.121,0.86,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0035.jpg":[0.047,0.123,0.94,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0036.jpg":[0.039,0.129,0.929,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0037.jpg":[0.042,0.134,0.929,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0038.jpg":[0.042,0.138,0.932,0.963],"PT-ADLSB-PRQ-PSEI07-004-M2_m0039.jpg":[0.042,0.142,0.932,0.969],"PT-ADLSB-PRQ-PSEI07-004-M2_m0040.jpg":[0.048,0.132,0.938,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0041.jpg":[0.045,0.131,0.921,0.962],"PT-ADLSB-PRQ-PSEI07-004-M2_m0042.jpg":[0.047,0.131,0.899,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0043.jpg":[0.048,0.141,0.929,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0047.jpg":[0.037,0.127,0.903,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0049.jpg":[0.048,0.126,0.952,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0050.jpg":[0.059,0.126,0.958,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0051.jpg":[0.054,0.126,0.958,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0054.jpg":[0.059,0.131,0.958,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0055.jpg":[0.062,0.128,0.952,0.966],"PT-ADLSB-PRQ-PSEI07-004-M2_m0057.jpg":[0.065,0.13,0.955,0.97],"PT-ADLSB-PRQ-PSEI07-004-M2_m0062.jpg":[0.065,0.137,0.958,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0063.jpg":[0.065,0.13,0.958,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0065.jpg":[0.051,0.129,0.949,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0066.jpg":[0.056,0.133,0.949,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0067.jpg":[0.062,0.133,0.949,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0070.jpg":[0.065,0.13,0.949,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0071.jpg":[0.065,0.129,0.955,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0073.jpg":[0.065,0.13,0.952,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0075.jpg":[0.065,0.127,0.949,0.963],"PT-ADLSB-PRQ-PSEI07-004-M2_m0089.jpg":[0.071,0.127,0.906,0.967],"PT-ADLSB-PRQ-PSEI07-004-M2_m0099.jpg":[0.071,0.128,0.969,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0112.jpg":[0.076,0.133,0.961,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0120.jpg":[0.056,0.132,0.966,0.965],"PT-ADLSB-PRQ-PSEI07-004-M2_m0130.jpg":[0.051,0.122,0.969,0.964],"PT-ADLSB-PRQ-PSEI07-004-M2_m0142.jpg":[0.045,0.139,0.972,0.968],"PT-ADLSB-PRQ-PSEI07-004-M2_m0143.jpg":[0.045,0.131,0.955,0.963],"PT-ADLSB-PRQ-PSEI13-001-B1_m0457.jpg":[0.048,0.083,0.961,0.936],"PT-ADLSB-PRQ-PSEI13-001-B1_m0479.jpg":[0.054,0.046,0.933,0.918],"PT-ADLSB-PRQ-PSEI13-001-B1_m0491.jpg":[0.074,0.157,0.952,0.937],"PT-ADLSB-PRQ-PSEI13-001-B1_m0508.jpg":[0.054,0.163,0.946,0.949],"PT-ADLSB-PRQ-PSEI22-004-M1_m0300.jpg":[0.065,0.183,0.975,1],"PT-ADLSB-PRQ-PSEI25-004-M1_m0240.jpg":[0.082,0.169,0.926,0.97],"PT-ADLSB-PRQ-PSEI25-004-M1_m0261.jpg":[0.102,0.166,0.932,0.969],"PT-ADLSB-PRQ-PSEI25-004-M1_m0291.jpg":[0.051,0.171,1,0.946],"PT-ADLSB-PRQ-PSEI25-004-M1_m0309.jpg":[0.065,0.163,1,1],"PT-ADLSB-PRQ-PSEI25-004-M1_m0335.jpg":[0.072,0.162,0.954,1],"PT-ADLSB-PRQ-PSEI25-004-M1_m0415.jpg":[0.034,0.156,0.969,0.968],"PT-ADLSB-PRQ-PSEI25-004-M1_m0551.jpg":[0.079,0.145,0.969,0.929],"PT-ADLSB-PRQ-PSEI25-004-M1_m0601.jpg":[0.042,0.165,0.955,0.944],"PT-ADLSB-PRQ-PSEI25-004-M1_m0602.jpg":[0.045,0.168,0.961,1],"PT-ADLSB-PRQ-PSEI28-004-M1_m0531.jpg":[0.137,0.094,0.931,1],"PT-ADLSB-PRQ-PSEI28-004-M1_m0706.jpg":[0.071,0.098,0.944,0.902],"PT-ADLSB-PRQ-PTMC16-001-B2_m0017.jpg":[0.026,0.055,0.972,0.956],"PT-ADLSB-PRQ-PTMC16-001-B2_m0037.jpg":[0.049,0.056,0.972,0.961],"PT-ADLSB-TSO-CG-A-008-001-2927_m0003.jpg":[0,0.045,0.917,1],"PT-ADLSB-TSO-CG-A-008-001-2927_m0013.jpg":[0,0.03,0.908,0.985],"PT-ADSTR-PRQ-PFZZ04-001-0041_m0021.jpg":[0.006,0.018,1,0.993],"PT-ADSTR-PRQ-PFZZ04-001-0041_m0022.jpg":[0.006,0.025,1,0.996],"PT-ADSTR-PRQ-PFZZ04-002-0036_m0009.jpg":[0.004,0.021,1,0.99],"PT-ADVIS-PRQ-PMGL04-004-0001_m0018.jpg":[0.067,0.094,0.927,0.925],"PT-ADVIS-PRQ-PMGL04-004-0001_m0050.jpg":[0.043,0.204,0.961,0.935],"PT-ADVIS-PRQ-PMGL04-004-0001_m0057.jpg":[0.047,0.124,0.963,0.942],"PT-ADVIS-PRQ-PMGL04-004-0002_m0014.jpg":[0.079,0.085,0.901,0.93],"PT-ADVIS-PRQ-PMGL04-004-0002_m0065.jpg":[0.084,0.088,0.957,0.933],"PT-ADVIS-PRQ-PMGL04-004-0002_m0066.jpg":[0.082,0.087,0.957,0.931],"PT-ADVIS-PRQ-PMGL18-001-0001_m0041.jpg":[0.099,0.106,0.925,0.905],"PT-ADVIS-PRQ-PMGL18-001-0001_m0048.jpg":[0.094,0.109,0.927,0.905],"PT-ADVIS-PRQ-PMGL18-002-0001_m0002.jpg":[0.139,0.043,0.931,1],"PT-ADVIS-PRQ-PMGL18-003-0001_m0015.jpg":[0.088,0.104,0.923,0.907],"PT-ADVIS-PRQ-PMGL18-003-0006_m0048.jpg":[0.018,0.026,1,0.981],"PT-ADVIS-PRQ-PMGL18-004-0001_m0178.jpg":[0.06,0.1,0.951,0.94],"PT-ADVIS-PRQ-PMGL18-004-0002_m0042.jpg":[0.077,0.089,0.921,0.941],"PT-ADVIS-PRQ-PMGL18-004-0002_m0044.jpg":[0.037,0.09,0.914,0.941],"PT-ADVIS-PRQ-PMGL18-004-0002_m0046.jpg":[0.043,0.092,0.91,0.939],"PT-ADVIS-PRQ-PMGL18-004-0002_m0081.jpg":[0.039,0.09,0.903,0.939],"PT-ADVIS-PRQ-PMGL18-004-0002_m0101.jpg":[0.052,0.087,0.912,0.935],"PT-ADVIS-PRQ-PMGL18-004-0002_m0140.jpg":[0,0.066,0.951,0.948],"PT-ADVIS-PRQ-PMGL18-004-0002_m0144.jpg":[0,0.067,0.925,0.944],"PT-ADVIS-PRQ-PMGL18-004-0002_m0217.jpg":[0.082,0.079,0.929,0.948],"PT-ADVIS-PRQ-PMGL18-004-0002_m0218.jpg":[0.034,0.079,0.927,0.948],"PT-ADVIS-PRQ-PMGL18-004-0002_m0221.jpg":[0.032,0.081,0.931,1],"PT-ADVIS-PRQ-PMGL18-004-0002_m0254.jpg":[0.077,0.134,0.916,0.951],"PT-ADVIS-PRQ-PMGL18-004-0002_m0285.jpg":[0.118,0.094,0.927,1],"PT-ADVIS-PRQ-PMGL18-004-0002_m0287.jpg":[0.122,0.098,0.925,0.914],"PT-ADVIS-PRQ-PMGL18-004-0003_m0014.jpg":[0.045,0,0.929,1],"PT-ADVIS-PRQ-PMGL18-004-0003_m0015.jpg":[0.045,0.078,0.929,0.95],"PT-ADVIS-PRQ-PMGL18-004-0003_m0328.jpg":[0.037,0.066,1,0.942],"PT-ADVIS-PRQ-PMGL18-004-0003_m0347.jpg":[0.073,0.078,0.963,0.941],"PT-ADVIS-PRQ-PMGL18-004-0003_m0348.jpg":[0.075,0.078,0.968,0.942],"PT-ADVIS-PRQ-PPCT08-001-0001_m0059.jpg":[0.035,0.017,0.965,0.991],"PT-ADVIS-PRQ-PSAT06-002-0001_m0003.jpg":[0.026,0.051,0.925,0.958],"PT-ADVIS-PRQ-PVIS24-004-0004_m0002.jpg":[0.107,0,1,1],"PT-ADVIS-PRQ-PVIS24-004-0004_m0094.jpg":[0.076,0.143,0.949,0.957],"PT-AHU-MU-DGAPC-RNPAC-001-0139-00001_m0001.jpg":[0.051,0.047,0.952,0.959],"PT-AHU-MU-DGAPC-RNPAC-001-0139-00001_m0002.jpg":[0.061,0.051,0.946,0.958],"PT-AHU-MU-DGAPC-RNPAC-001-0139-00001_m0014.jpg":[0.016,0.115,0.995,1],"PT-AUC-PAR-AGN08-001-0002_m0049.jpg":[0.037,0.021,0.974,0.976],"PT-AUC-PAR-AGN08-001-0002_m0149.jpg":[0.054,0.022,0.94,0.984],"PT-AUC-PAR-AGN08-001-0002_m0274.jpg":[0.071,0.055,0.94,0.991],"PT-AUC-PAR-AGN12-002-0001_m0061.jpg":[0.002,0.04,0.884,0.875],"PT-AUC-PAR-OHP02-001-0002_m0132.jpg":[0.001,0.026,0.935,0.967],"PT-AUC-PAR-OHP15-001-0001_m0343.jpg":[0.07,0.02,0.93,0.95],"PT-AUC-PAR-OHP15-001-0001_m0345.jpg":[0.144,0.034,0.957,0.929],"PT-AUC-PAR-OHP15-001-0001_m0347.jpg":[0.049,0,0.957,0.989],"PT-AUC-PAR-OHP15-001-0001_m0350.jpg":[0.142,0,0.897,0.933],"PT-AUC-PAR-OHP15-001-0001_m0352.jpg":[0.146,0,0.897,0.933],"PT-AUC-PAR-OHP15-001-0001_m0360.jpg":[0.114,0.017,0.996,1],"PT-AUC-PAR-OHP15-001-0001_m0366.jpg":[0.124,0.03,0.878,0.928],"PT-AUC-PAR-OHP15-001-0001_m0372.jpg":[0.112,0.03,0.884,0.926],"PT-AUC-PAR-OHP18-001-0001_m0090.jpg":[0.079,0,0.933,0.948],"PT-AUC-PAR-OHP18-001-0001_m0123.jpg":[0.097,0.02,0.929,0.986],"PT-AUC-PAR-OHP18-001-0001_m0307.jpg":[0.09,0.026,0.974,0.952],"PT-AUC-PAR-OHP18-002-0001_m0215.jpg":[0.071,0.036,0.929,0.987],"PT-AUC-PAR-OHP18-002-0001_m0219.jpg":[0.071,0.026,0.931,0.987],"PT-AUC-PAR-OHP18-002-0001_m0404.jpg":[0.064,0.031,0.994,0.984],"PT-AUC-PAR-OHP18-002-0001_m0405.jpg":[0.045,0.033,0.994,0.985],"PT-AUC-PAR-OHP18-004-0001_m0026.jpg":[0.082,0.025,0.91,0.944],"PT-AUC-PAR-OHP18-004-0001_m0139.jpg":[0.099,0.023,0.944,0.974],"PT-AUC-PAR-OHP18-004-0001_m0245.jpg":[0.088,0.038,0.991,0.962],"PT-AUC-PAR-OHP18-004-0001_m0312.jpg":[0.084,0.035,0.989,0.968],"PT-AUC-PAR-OHP18-004-0001_m0323.jpg":[0.028,0.032,0.989,0.965],"PT-AUC-PAR-OHP19-002-0002_m0286.jpg":[0.055,0.01,0.97,0.985],"PT-AUC-PAR-OHP19-002-0003_m0012.jpg":[0.015,0.023,0.983,0.983],"PT-AUC-PAR-OHP19-002-0003_m0071.jpg":[0.032,0.024,0.996,0.988],"PT-AUC-PAR-OHP19-004-0001_m0224.jpg":[0.071,0.023,0.974,0.987],"docid_1000001_CC.jpg":[0.105,0.075,0.91,0.835],"docid_1000002_CC_p1.jpg":[0.02,0.012,0.465,0.23],"docid_1000002_CC_p2.jpg":[0.02,0.015,0.47,0.225],"docid_1000003_CC.jpg":[0.092,0.08,0.61,0.56],"docid_1000005_CC.jpg":[0.08,0.365,0.965,0.6],"docid_1000005_passaporte_2019.jpg":[0.13,0.3,0.895,0.935],"docid_1000010_CC.jpg":[0.12,0.08,0.725,0.67],"docid_1000010_passaporte_2015.jpg":[0.0,0.0,0.735,0.99],"docid_1000011_CC.jpg":[0.06,0.43,0.945,0.67],"docid_1000011_passaporte_2015.jpg":[0.0,0.0,0.725,0.985],"docid_1000012_passaporte_2024_p2.jpg":[0,0,1,0.94],"docid_1000013_CC.jpg":[0.08,0.38,0.955,0.615],"docid_1000013_passaporte_PT_2017.jpg":[0,0,1,0.925]};/*RECORTES-FIM*/
/*APARAR-INI (gerado por tools/aparar.py; não editar à mão)*/const APARAR={"CRC-GVA-NASC-0067-2026_p2.jpg":[0.0767,0.0941,1,0.9786],"docid_1000001_CC.jpg":[0.1026,0.0683,0.9209,0.8483],"docid_1000002_CC_p1.jpg":[0,0,0.4562,0.3108],"docid_1000002_CC_p2.jpg":[0,0,0.4738,0.2317],"docid_1000003_CC.jpg":[0.0877,0.085,0.615,0.5608],"docid_1000005_CC.jpg":[0.085,0.3725,0.9738,0.6025],"docid_1000010_CC.jpg":[0.1262,0.0767,0.7268,0.665],"docid_1000011_CC.jpg":[0.0615,0.435,0.9503,0.6733],"docid_1000013_CC.jpg":[0.085,0.4017,0.9797,0.6233]};/*APARAR-FIM*/
/* recorte de apresentação (Arquiteto/Tiago 18/12): RECORTES (tools/recortes_docs.py) tem prioridade sobre APARAR (margens brancas dos documentos); os ficheiros de imagem não mudam */
const cropDe=k=>(typeof RECORTES!=='undefined'&&RECORTES[k])||APARAR[k]||null;
function aparaDocs(root){(root||document).querySelectorAll('.asimg .frame').forEach(fr=>{const im=fr.querySelector('img');if(!im||fr.dataset.ap)return;
  const vai=()=>{if(fr.dataset.ap||!im.naturalWidth)return;fr.dataset.ap='1';let b=null;if(fr.dataset.rz){try{b=JSON.parse(fr.dataset.rz)}catch(e){}}else b=cropDe(String(im.dataset.m||'').replace(/^img\//,''));if(!b)return;   /* zona pré-calculada (tools/aparar.py): igual no artifact e na webapp */const bw=b[2]-b[0],bh=b[3]-b[1];
    const tw=document.createElement('div'),ti=document.createElement('div');tw.className='tw';ti.className='ti';
    tw.style.aspectRatio=(bw*im.naturalWidth)+' / '+(bh*im.naturalHeight);
    Object.assign(ti.style,{width:(100/bw)+'%',left:(-b[0]/bw*100)+'%',top:(-b[1]/bh*100)+'%'});
    while(fr.firstChild)ti.appendChild(fr.firstChild);tw.appendChild(ti);fr.appendChild(tw);fr.classList.add('aparada')};
  if(im.complete&&im.naturalWidth)vai();else im.addEventListener('load',vai)})}
/* cada fonte é um item recolhido, como os factos: título no resumo; ao abrir, a descrição, a imagem e a legenda (Tiago 18/12) */
/* título de uma captura: o seu, senão o da fonte do facto que ela sustenta, senão o nome do site (nunca o URL) */
/* «Prova:» nas capturas web (Tiago 18/12): os factos desta pessoa que citam a captura (o URL nas fontes do facto, ou o realce próprio
   do facto em c.fx). Sem facto → «Fonte sem facto associado». */
const capFactos=(p,c)=>{const ch=u=>String(u||'').replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,''),U=ch(c.u),ks=Object.keys(c.fx||{});
  return [...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])].filter(f=>ks.includes(f.item_id)||capsOf([f.valor,f.desc,...(f.fx||[]).map(x=>(x.titulo||'')+' '+(x.ref||'')+' '+(x.link||''))].join(' '),p).some(k=>ch(k.u)===U))};
const provaTxt=fs=>{const v=[...new Set(fs.map(f=>{const tp=String(f.tipo||'').trim(),vl=String(f.valor||'').trim()||(()=>{let d=String(f.desc||'').split(/\s*[(:;]|\.\s/)[0].trim();if(d.length>90)d=d.slice(0,d.lastIndexOf(' ',88)>40?d.lastIndexOf(' ',88):88)+'…';return d||String(f.local||'').trim()})();return tp&&vl?`${tp.toLowerCase()} — ${vl}`:(tp||vl).toLowerCase()}).filter(Boolean))];return v.length?'Prova: '+v.join('; '):'Fonte sem facto associado'};
/* título legível do site (Tiago 18/12): nome curto do site em vez do <title> cru */
const SITES=[[/^fenix\.tecnico\.ulisboa\.pt/,'Página do IST (Fénix)'],[/^scholar\.tecnico\.ulisboa\.pt/,'Perfil Scholar (IST, ULisboa)'],[/(^|\.)geneall\.net/,'Geneall'],[/^arquivo\.pt/,'Arquivo.pt'],[/(^|\.)linkedin\.com/,'LinkedIn'],[/(^|\.)wikipedia\.org/,'Wikipédia'],[/^dre\.pt|^diariodarepublica\.pt/,'Diário da República'],[/(^|\.)apdc\.pt/,'APDC']];
const siteNome=c=>{let h='';try{h=new URL(String(c.u).replace(/^https?:\/\/arquivo\.pt\/wayback\/\d+(id_)?\//,'')).hostname.replace(/^www\./,'')}catch(e){}for(const [re,n] of SITES)if(re.test(h))return n;return ''};
const capTitF=(p,c)=>{if(c.titulo)return c.titulo;const ks=Object.keys(c.fx||{}),ch=u=>String(u||'').replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'');
  for(const f of [...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])])if(ks.includes(f.item_id))for(const x of f.fx||[])if(x.titulo&&!/^https?:/.test(x.titulo)&&(ch(x.ref)===ch(c.u)||ch(x.link)===ch(c.u)))return x.titulo;
  try{return new URL(c.u).hostname.replace(/^www\./,'')}catch(e){return c.u||''}};
function fonteIt(key,tit,body,kind,id){kind='';   /* só o título, sem rótulo de tipo (Tiago 18/12) */const k='fo:'+key,closed=k in CLOSED?CLOSED[k]:true;return `<details class="fg fonte" data-k="${esc(k)}"${id?` id="${esc(id)}"`:''} ${closed?'':'open'}><summary>${kind?`<span class="fxt">${esc(kind)}</span>`:''}<span class="ftit">${tit}</span></summary><div class="fbody">${body}</div></details>`}
const fonteTit=s=>{s=String(s||'').trim();{const u=/^(https?:\/\/\S+)(\s*\([^)]*\))?\s*$/.exec(s);if(u){try{const h=new URL(u[1]).hostname.replace(/^www\./,'');return /geneall/.test(h)?'Geneall':h}catch(e){}}}const a=s.split(/\s+—\s+/)[0];const t=a.length>=8&&a.length<=140?a:s;return t.length>140?t.slice(0,t.lastIndexOf(' ',130)>60?t.lastIndexOf(' ',130):130)+'…':t};
function docFig(p,g){const d0=g.pags[0],e=d0.e,zs=g.pags.flatMap(d=>d.z).sort((a,b)=>a.n-b.n);
  const fic=s=>/\.(jpe?g|png|webp|gif|pdf)$/i.test(String(s||'').trim());
  const cps=String(d0.cap||'').split(' · '),ref=(cps[1]||'').replace(/,?\s*img\.?\s*p?\d+\s*$/i,'').trim();
  let tit=g.ft?g.ft:e&&e.titulo&&!fic(e.titulo)?e.titulo:cps[0]&&!fic(cps[0])?cps[0]:ref||d0.img;
  if(g.pags.length>1&&!g.ft)tit=tit.replace(/,?\s*(img\.?|p\.?|página)\s*\d+\s*$/i,'');
  const fich=g.pags.map(d=>d.img).join(' · ');
  const what=[...new Set(g.pags.map(d=>d.e&&d.e.what).filter(w=>w&&!/^fonte\s*\(origem\)$/i.test(w)))];
  const leg=zs.length?`<ol class="zl">${zs.map(z=>`<li data-z="${z.n}"><span class="zb">${z.n}</span>${esc(z.lab.map(t=>conjRot(t,cjSx(p.cj))).join(' · ')||'zona da pessoa')}</li>`).join('')}</ol>`:'';
  const est=INT?g.pags.map(d=>d.e&&d.e.estado_mh).filter(Boolean):[];
  const sub=!g.ft&&what.length===1&&what[0]!==tit?what[0]:'';
  return fonteIt('doc-'+g.n,esc(tit),`<figure class="asimg doc">${sub||e&&e.cit?`<figcaption>${sub?`<div class="muted">${esc(conjRot(sub,cjSx(p.cj)))}</div>`:''}${e&&e.cit?`<div class="kv"><b>${esc(e.cit)}</b></div>`:''}</figcaption>`:''}
    ${g.pags.map(d=>docPagFig(p,d)).join('')}${leg}</figure>`,'','doc-'+g.n)}
/* cada facto mostra, em cada fonte, a imagem com a zona, o trecho e, nas fontes que são sites, a captura (Tiago 12/12, artifact v559); sem fonte não há imagem; na webapp as imagens são privadas (data-m/data-mh + APP.media) */
/* «Nos factos, apenas mostra a zona cropped — o screenshot completo fica nas fontes» (Tiago 18/12): com recorte, a imagem do
   recorte (tocar leva à captura completa em Fontes); sem recorte, só a legenda e «ver captura» (abre a página no visualizador). */
/* «Nos factos nunca aparece a página toda» (Tiago 18/12): mostra só a zona do achado (c.box) com margem de ~4 %, à largura da coluna,
   sem scroll; sem box e sem recorte, só a linha da fonte. Um recorte igual na mesma ficha aparece uma só vez. */
let CAPV=[];
const zonaRz=b=>{const m=.04,cl=v=>Math.max(0,Math.min(1,v));return [cl(b[0]-m),cl(b[1]-m),cl(b[2]+m),cl(b[3]+m)]};
const boxIoU=(a,b)=>{const w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);if(w<=0||h<=0)return 0;const i=w*h,u=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-i;return i/u};
const capIgual=(c,o)=>c.imgBase===o.imgBase&&(c.recorte?(o.recorte&&c.achado&&c.achado===o.achado&&c.box&&o.box&&boxIoU(c.box,o.box)>.8):(!o.recorte&&c.box&&o.box&&boxIoU(c.box,o.box)>.8));
const capVisto=c=>CAPV.find(o=>capIgual(c,o));
const capRegista=(c,f)=>{c.rid='rcz'+CAPV.length;c.fxn=f.tipo||'facto';CAPV.push(c)};
const capFacto=c=>{const s=esc(siteNome(c)||String(c.u).replace(/^https?:\/\/(www\.)?([^/]+).*/,'$2')),d=esc(c.data||''),
  lb=`data-lb="${esc(c.imgBase||c.img)}" data-box="${esc(JSON.stringify((c.recorte?c.boxBase:c.box)||null))}" data-cap="${esc(capCap({...c,img:c.imgBase||c.img}))}"`,
  v=capVisto(c);
  if(v&&v!==c)return `<div class="capsem muted">${s} · captura de ${d} — <button type="button" class="linkbtn" data-rcgo="${esc(v.rid)}">recorte em ${esc(v.fxn)}</button></div>`;
  if(!c.recorte&&!c.box)return `<div class="capsem muted">${s} · captura de ${d} — <button type="button" class="linkbtn" ${lb}>ver captura</button>${capCopia(c)}</div>`;
  const rz=c.box?` data-rz="${esc(JSON.stringify(zonaRz(c.box)))}"`:'';
  return `<figure class="asimg webcap recorte" ${c.rid?`id="${c.rid}"`:''}><a class="frame"${rz} data-mh="img/${esc(c.img)}" data-lb="${esc(c.img)}" data-box="${esc(JSON.stringify(c.box||null))}" data-cap="${esc(capCap(c))}" title="Ampliar"><div class="in"><img data-m="img/${esc(c.img)}" loading="lazy" alt="${esc(c.titulo||c.u)}">${c.box?`<div class="mark" style="left:${c.box[0]*100}%;top:${c.box[1]*100}%;width:${(c.box[2]-c.box[0])*100}%;height:${(c.box[3]-c.box[1])*100}%"></div>`:''}</div></a><figcaption class="muted">${s} · captura de ${d}${c.recorte?' · recorte':''} — <button type="button" class="linkbtn" ${lb}>página completa</button>${capCopia(c)}</figcaption></figure>`};
const webFig=c=>`<figure class="asimg webcap"><a class="frame" data-mh="img/${esc(c.img)}" data-lb="${esc(c.img)}" data-box="${esc(JSON.stringify(c.box||null))}" data-cap="${esc(capCap(c))}" title="Abrir a captura"><div class="in"><img data-m="img/${esc(c.img)}" loading="lazy" alt="${esc(c.titulo||c.u)}">${c.box?`<div class="mark" style="left:${c.box[0]*100}%;top:${c.box[1]*100}%;width:${(c.box[2]-c.box[0])*100}%;height:${(c.box[3]-c.box[1])*100}%"></div>`:''}</div></a><figcaption class="mono muted">${esc(capCap(c))}${capCopia(c)}</figcaption></figure>`;
/* §31 (Tiago 12/12): GEDCOM, biografia (staging) e a árvore MH do Tiago não são fontes; nem deduções ou auditorias internas */
const escOrig=s=>/\.ged\b|GEDCOM/i.test(String(s||''))?'':esc(s||'');
/* o texto do facto não repete a fonte que já aparece por baixo, nem mostra recados internos (Tiago 12/12) */
const semRecados=s=>String(s||'').replace(/\s*\(\s*(?:ver\s+)?D\d{4,}(?:\s*(?:[,;\/+→-]|e)\s*D\d{4,})*\s*\)/g,'').replace(/^\s*Complemento à D\d{4,}\s*[:.—-]?\s*/i,'').replace(/\s*\([^()]*(?:a pedir|Pesquisa de arquivos|pesquisar a cota)[^()]*\)/gi,'');
const semClausula=s=>{const t=semRecados(s),m=t.match(/\s*Fontes?:\s*((?:(?!Fontes?:)[\s\S])*?)consultad[oa]s? (?:em )?\d\d\/\d\d\/\d{4}\.?\s*$/);if(!m)return t.trim();const p=m[1].split(';');return p.length>1&&!p.every(x=>/https?:\/\//.test(x))?t.trim():t.slice(0,m.index).trim()};
const mesmoTexto=(a,b)=>{const n=s=>semClausula(s).toLowerCase().replace(/[\s.,;:]+/g,'');return !!n(a)&&n(a)===n(b)};
const codigos=x=>String(x||'').match(/\b[A-Z]{3,}\d*(?:\/\d+)*\/[A-Z]+\d+\b|\bm\d{3,5}\b|ALB-IMG-\d+|Rui Manuel|casamento n\.º \d+\/\d{4}/g)||[];
const semListada=(f,s)=>{const m=s.match(/\s*Fontes?:\s*((?:(?!Fontes?:)[\s\S])*?)\s*$/);if(!m)return s;const n=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const R=(f.fx||[]).filter(x=>!naoFonte(x)),todos=R.map(x=>[x.titulo,x.ref,x.img].join(' ')).join(' ');
  const listada=seg=>{const c=n(seg);if(!c)return true;const k=codigos(seg);return seg.length<=300&&k.some(t=>todos.includes(t))||R.some(x=>{const t=n(x.titulo);return t.length>8&&(c.includes(t.slice(0,30))||t.includes(c.slice(0,30)))&&c.length<=t.length+60})};
  return m[1].split(';').every(listada)?s.slice(0,m.index).trim():s};
const corpo=(f,t)=>{if(!((f.fx||[]).some(x=>!naoFonte(x))||citadas(f).length))return semRecados(t).trim();
  let s=semClausula(t);if((f.fx||[]).some(x=>!naoFonte(x)&&/Rui Manuel/.test(x.titulo||'')))s=s.replace(/^\s*Fonte: Rui Manuel[^\n]*?\(numeração do Rui Manuel de Almeida Mota\)[\s·.]*/,'');return semListada(f,s).trim()};
const textoFacto=(f,t)=>corpo(f,t)||semRecados(t);
const comLigas=t=>esc(t).replace(/https?:\/\/(?:&amp;|[^\s<>"&)\]»«,;])*[^\s<>"&)\]»«,;.:']/g,u=>`<a href="${u}" target="_blank" rel="noopener">${/^https?:\/\/(www\.)?myheritage\./i.test(u)?'ver no MyHeritage':u}</a>`);
/* a mesma origem (mesmo endereço) só aparece uma vez num facto */
const semRepetidas=L=>{const R=[],M={};for(const x of L){const u=x.link||urls((x.titulo||'')+' '+(x.ref||''))[0],ja=u&&M[u];
  if(!ja||(ja.img&&x.img&&ja.img!==x.img)){const y={...x,ref:x.ref==='texto'?'':x.ref};if(u&&!ja)M[u]=y;R.push(y);continue}
  if(/https?:/.test(ja.titulo||'')&&!/https?:/.test(x.titulo||'')&&x.titulo)ja.titulo=x.titulo;
  for(const k of ['link','consulta','copia','img','ig','box','boxes','excerto','trecho','papel'])if(ja[k]==null&&x[k]!=null)ja[k]=x[k]}
  return R};
const naoFonte=x=>{const t=String(x.titulo||'')+' '+String(x.ref||'');return (x.tipo==='gedcom'&&!/https?:\/\//.test(t+' '+(x.link||'')))||x.tipo==='sem_fonte'||/^\s*(o próprio texto de cada facto|assentos paroquiais já encontrados \(cobertura|Geneall \(fichas confirmadas pelo Operador)/i.test(x.titulo||'')||/^\s*(GEDCOM\b|biografia \(staging\)|Verificação do Operador no site)|mota-family-tree|árvore (MH |MyHeritage )?do Tiago/i.test(t)||(x.tipo==='outra'&&/^\s*(dedução|correção de grafia|(arvore\/)?auditoria_duplicados)/i.test(t))||/^\s*dedução|coer[eê]ncia da árvore/i.test(t)||(x.tipo==='outra'&&(/^\s*normaliza|coer[eê]ncia|\bmapa\b/i.test(t)||(/por_gravar|\bD\d{4}\b/i.test(t)&&!/https?:\/\//.test(t))))};
/* origens citadas no texto do facto: «Fonte: … (url)», enquanto a base não reatribui */
const citadas=f=>{const L=[];for(const t of [f.valor,f.desc])for(const k of semRecados(t).matchAll(/Fontes?:\s*((?:(?!Fontes?:)[\s\S])*?)(?:,?\s*(consultad[oa]s? (?:em )?\d\d\/\d\d\/\d{4})|(?=Fontes?:)|$)/g))for(const m of k[1].matchAll(/([^;]*?)\s*\(?\s*(https?:\/\/[^\s"<>\]»«;]+)\)?/g)){let u=m[2].replace(/[.,:»']+$/,'');while(u.endsWith(')')&&u.split('(').length<u.split(')').length)u=u.slice(0,-1);if(!L.some(y=>y.u===u))L.push({u,t:m[1].replace(/^[\s,.—-]+|[\s,(—-]+$/g,''),c:(k[2]||'').replace('consultados','consultado')})}return L};
const nivel=u=>/geneall\.net/.test(u)?'Geneall':/ordens\.presidencia|diariodarepublica|dre\.pt|digitarq|arquivos\./.test(u)?'oficial':/myheritage\./.test(u)?'outra árvore':'publicação';
const urls=t=>[...new Set((String(t||'').match(/https?:\/\/[^\s"<>)\]»«,;]+/g)||[]).map(u=>u.replace(/[.,;:)»']+$/,'')))];
const ligar=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
/* fontes de um facto (Tiago 17/12): a oficial (assento, documento oficial) vem primeiro; havendo oficial, não se mostram
   os dossiers Albuquerque, o «Histórico de Ascendentes» de Rui Mota nem a árvore MyHeritage do Tiago (GEDCOM) */
const fxTxt=x=>[x.titulo,x.ref].join(' ');
/* oficial = assento ou documento oficial — exceto deduções e notas GEDCOM com esse tipo; e também registos oficiais guardados com outro tipo,
   reconhecidos pela cota (PT-AD…-PRQ, ADBM/ADBGC TMC…), pela conservatória (CRC, registo civil) ou pela imagem do assento (revisão por sub-agentes 17/12) */
const fxOficial=x=>{const t=fxTxt(x);if(/^\s*dedu[çc][ãa]o|\bGEDCOM\b|sem assento online/i.test(t))return false;
  if(fxFamilia(x)&&!/^\s*Assento n\.º/i.test(x.titulo||''))return false;   /* o dossier/Histórico cita cotas, mas não é o registo */
  return /^(assento|documento oficial)$/.test(x.tipo)||/\bPT[-\/](AD[A-Z]{2,5}|TT)[-\/]PRQ\b|\bAD(BM|BGC)\s+TMC\d|\bCRC\b|registo civil|—\s*Assento:|imagem do assento|^\s*Assento n\.º|\b(batismo|casamento)s?(\s+\d{4},)?\s+n\.º\s*\d+\/\d{4}/i.test(t)};
const fxFamilia=x=>{const t=[x.titulo,x.ref,x.link].join(' ');
  return /dossier\s+(mestre\s+)?albuquerque/i.test(t)||/Rui\s+(Manuel\s+de\s+Almeida\s+)?Mota\b[^()]{0,40}(Hist[óo]rico|Lista)|Hist[óo]rico\s+d[eo]s?\s+ascendentes|Rui Mota_/i.test(t)||(!/^\s*[áa]rvore\s/i.test(x.titulo||'')&&/\(Rui\s+Manuel\s+de\s+Almeida\s+Mota,\s*n\.º\s*\d+\)/i.test(x.titulo||''))
    ||/\bGEDCOM\b|Verifica[çc][ãa]o do Operador|[áa]rvore\s+(MH|MyHeritage)\b/i.test(t)};
const fxOrdena=L=>L.some(fxOficial)?[...L.filter(fxOficial),...L.filter(x=>!fxOficial(x)&&!fxFamilia(x))]:L;
function fxList(f){
  const TL={assento:'assento',oral:'oral',geneall:'Geneall',documento:'documento','documento oficial':'documento oficial',gedcom:'publicação','outra árvore':'outra árvore',outra:'outra'};
  const feitas=new Set(),caps=t=>capsOf(t,FXP).map(c=>capF(c,f)).filter(c=>!feitas.has(c.img)&&feitas.add(c.img)).map(c=>{if(!capVisto(c)&&(c.recorte||c.box))capRegista(c,f);return capFacto(c)}).join('');
  const todas=f.fx||[],reais=semRepetidas(fxOrdena(todas.filter(x=>!naoFonte(x))).map(x=>x.tipo==='gedcom'?{...x,tipo:'outra',link:x.link||urls((x.titulo||'')+' '+(x.ref||''))[0],ref:''}:x)),txt=[f.valor,f.desc].join(' ');
  const cit=citadas(f).filter(c=>!reais.some(x=>(String(x.titulo)+' '+String(x.ref)+' '+String(x.link)).includes(c.u)));
  const fontes=reais.map(x0=>{
    // CC, BI e passaportes: imagem só a tapada; nunca números, ref nem excerto (ordens §19, 30/11)
    const x=!INT&&x0.tipo==='documento oficial'?{tipo:x0.tipo,titulo:x0.titulo,papel:x0.papel,img:x0.img,box:x0.box,boxes:x0.boxes}:x0;
    const e=(x.ig!=null&&FXP&&FXP.ig)?FXP.ig[x.ig]:null;
    const bold=t=>e&&e.neg?boldNeg('\n'+t,e.neg,e.nx).replace(/^\n/,''):(FXP?boldPessoa(t,FXP,true,''):esc(t));
    const cls='fx-'+String(x.tipo).replace(/\s+/g,'-');
    const cap=(x.titulo||'')+(x.ref?' · '+x.ref:''),box=x.box||e&&e.box;
    let img=x.img||e&&e.f,aviso='';
    if(img&&e&&e.noimg){aviso='<div class="muted">Imagem não publicada (sem autorização do arquivo).</div>';img=null}
    const dD=DOCS&&img?DOCS.M.get(img):null,zD=dD?docZona(dD,zonaBs(x,e),false):null;
    if(img){const k=img+JSON.stringify([box||null,x.boxes||null]);if(feitas.has(k))img=null;else feitas.add(k)}
    const zona=okBox(box)||okBoxes(x.boxes).length;
    if(dD)return `<div class="fxi ${cls}"><span class="fxt">${esc(x.link?nivel(x.link):TL[x.tipo]||x.tipo)}</span>${x.link?ligar(x.link,fxTit(x)||x.link):esc(fxTit(x))}${x.consulta?` <span class="muted">consultado ${esc(x.consulta)}</span>`:''}${x.copia?' '+ligar(x.copia,'cópia no Arquivo.pt'):''}${x.ref&&x.ref!==x.titulo?` <span class="mono muted">${esc(x.ref)}</span>`:''}${x.papel?` <span class="muted">(${esc(conjRot(x.papel,p.s))})</span>`:''}${urls((x.titulo||'')+' '+(x.ref||'')).map(u=>' '+ligar(u,'abrir página')).join('')} ${docRef(dD,zD)}
      ${aviso}${renderFonteFacto({img:zona?img:null,box,boxes:x.boxes,cap,excerto:x.excerto,trecho:x.trecho,trans:null,bold,crop:true,zn:zD&&zD.n})}${caps((x.titulo||'')+' '+(x.ref||'')+' '+(x.link||''))}</div>`;
    const inteira=img&&!zona?`<a class="fxv semzona" data-mh="img/${esc(img)}" data-lb="${esc(img)}" data-cap="${esc(cap)}" title="Abrir a imagem"><img data-m="img/${esc(img)}" loading="lazy" alt="${esc(cap)}"></a>`:'';
    return `<div class="fxi ${cls}"><span class="fxt">${esc(x.link?nivel(x.link):TL[x.tipo]||x.tipo)}</span>${x.link?ligar(x.link,fxTit(x)||x.link):esc(fxTit(x))}${x.consulta?` <span class="muted">consultado ${esc(x.consulta)}</span>`:''}${x.copia?' '+ligar(x.copia,'cópia no Arquivo.pt'):''}${x.ref&&x.ref!==x.titulo?` <span class="mono muted">${esc(x.ref)}</span>`:''}${x.papel?` <span class="muted">(${esc(conjRot(x.papel,p.s))})</span>`:''}${urls((x.titulo||'')+' '+(x.ref||'')).map(u=>' '+ligar(u,'abrir página')).join('')}
      ${aviso}${inteira}${renderFonteFacto({img:zona?img:null,box,boxes:x.boxes,cap,excerto:x.excerto,trecho:x.trecho,trans:e&&e.trans,bold})}${caps((x.titulo||'')+' '+(x.ref||'')+' '+(x.link||''))}</div>`}).join('');
  const citadasH=cit.map(c=>`<div class="fxi"><span class="fxt">${nivel(c.u)}</span>${ligar(c.u,c.t||c.u)}${c.c?' <span class="muted">'+esc(c.c)+'</span>':''}${caps(c.u)}</div>`).join('');
  /* outros endereços citados no facto: a captura da página */
  const resto=caps(txt),n=reais.length+cit.length;
  if(!n&&!resto){if(!todas.some(x=>x.tipo==='sem_fonte')||f.cit||f.ok_assento||(f.fl&&f.fl.length))return '';
    const nota=todas.filter(x=>/^\s*dedução/i.test(x.titulo||'')).map(x=>x.titulo);
    return `<div class="fxl"><div><span class="pill semf">sem fonte</span>${nota.length?` <span class="muted">${esc(nota.join(' · '))}</span>`:''}</div></div>`}
  return `<div class="fxl">${n?`<div class="kv"><b>Fontes deste facto (${n})</b></div>`:''}${fontes}${citadasH}${resto}</div>`;
}
/* factos da pessoa cuja fonte aponta para a imagem i com box própria ou trecho */
function fxDaImg(p,i){const out=[],seen=new Set();for(const f of [...(p.f||[]),...(p.fm||[]).flatMap(m=>m.f||[])])for(const x of f.fx||[])if(x.ig===i&&(okBox(x.box)||x.trecho)){const k=(f.tipo||'')+'|'+(x.excerto||'')+'|'+JSON.stringify(x.box||'');if(!seen.has(k)){seen.add(k);out.push({f,x})}}return out}
/* ===== renderFonteFacto: ÚNICA forma de mostrar uma fonte de facto (imagem de assento/documento + transcrição), pedido do Tiago 08/12 «do it across the app» (artifact)
   o = {img, box, cap, excerto, trecho, trans, bold, noimg}; na webapp as imagens são privadas: data-m/data-mh + APP.media */
const okBox=b=>!!(b&&b.length===4&&b[2]>b[0]&&b[3]>b[1]);
/* várias zonas no mesmo facto (ex.: data e local separados por um número tapado): fx.boxes → um contorno por zona; box = união (enquadramento e zoom) (Arquiteto 08/12) */
const okBoxes=bs=>Array.isArray(bs)?bs.filter(okBox):[];
const boxUniao=bs=>[Math.min(...bs.map(b=>b[0])),Math.min(...bs.map(b=>b[1])),Math.max(...bs.map(b=>b[2])),Math.max(...bs.map(b=>b[3]))];
function fxImg(img,box,cap,boxes,crop,zn){const bs=okBoxes(boxes);if(bs.length)box=boxUniao(bs);if(!img||!okBox(box))return '';const multi=bs.length>1;return `<a class="fxv${crop?' crop':FXV_INTEIRA?' inteira':''}" data-mh="img/${esc(img)}" data-lb="${esc(img)}" data-box="${esc(JSON.stringify(box))}"${multi?` data-boxes="${esc(JSON.stringify(bs))}"`:''} data-cap="${esc(cap||'')}" title="Abrir a imagem no facto"><img data-m="img/${esc(img)}" loading="lazy" alt="${esc(cap||'')}">${(multi?bs:[0]).map((_,i)=>`<div class="mark">${zn&&!i?`<span class="zn">${zn}</span>`:''}</div>`).join('')}</a>`}
function fxTrans(o){const B=o.bold||esc,ex=o.excerto,t=o.trans,ts=o.trechos||(o.trecho&&ex?[ex]:[]);
  if(ex){let h=`<div class="trans${o.trecho?' trecho':''}">${B(ex)}</div>`;if(t&&t.length>ex.length+20)h+=`<details><summary>ver transcrição completa</summary><div class="trans">${ts.length?fxMarca(t,ts,B):B(t)}</div></details>`;return h}
  return t?`<div class="trans">${ts.length?fxMarca(t,ts,B):B(t)}</div>`:''}
function renderFonteFacto(o){return `<div class="rff">${o.noimg?'':fxImg(o.img,o.box,o.cap,o.boxes,o.crop,o.zn)}${fxTrans(o)}</div>`}
const FXV_INTEIRA=true,FXV_INTEIRA_G=FXV_INTEIRA;   // experiência do Tiago aprovada (artifact v523, 08/12): imagem inteira, contorno só no facto; false volta ao recorte
function fxvFit(img){const a=img.closest('.fxv');if(!a||a.classList.contains('full'))return;let b=null;try{b=JSON.parse(a.dataset.box)}catch(e){}if(!b)return;const FXV_INTEIRA=!a.classList.contains('crop')&&FXV_INTEIRA_G;
  const iw=img.naturalWidth||1,ih=img.naturalHeight||1,x0=b[0]*iw,y0=b[1]*ih,bw=(b[2]-b[0])*iw,bh=(b[3]-b[1])*ih,mx=bw*.1,my=Math.max(bh*.1,ih*.02);
  const X=FXV_INTEIRA?0:Math.max(0,x0-mx),Y=FXV_INTEIRA?0:Math.max(0,y0-my),W=FXV_INTEIRA?iw:Math.min(iw,x0+bw+mx)-X,H=FXV_INTEIRA?ih:Math.min(ih,y0+bh+my)-Y,P=v=>v*100+'%';
  a.style.aspectRatio=W+' / '+H;
  if(a.classList.contains('crop'))a.style.maxWidth='min(100%, '+Math.round(W)+'px)';   /* recortes nunca ampliados: no máximo ao tamanho natural (Tiago 18/12) */
  Object.assign(img.style,{width:P(iw/W),left:P(-X/W),top:P(-Y/H)});
  let bs=null;try{bs=JSON.parse(a.dataset.boxes||'null')}catch(e){}if(!Array.isArray(bs)||!bs.length)bs=[b];
  a.querySelectorAll('.mark').forEach((m,i)=>{const q=bs[i];if(!q)return;Object.assign(m.style,{left:P((q[0]*iw-X)/W),top:P((q[1]*ih-Y)/H),width:P((q[2]-q[0])*iw/W),height:P((q[3]-q[1])*ih/H)})})}
document.addEventListener('load',ev=>{if(ev.target.tagName==='IMG'&&ev.target.parentElement&&ev.target.parentElement.classList.contains('fxv'))fxvFit(ev.target)},true);
/* transcrição completa com os trechos dos factos contornados (um ou vários) */
function fxMarca(t,exs,bold,boldFirst){const cs=[].concat(exs||[]).map(ex=>String(ex||'').replace(/^[«"\s…]+|[»"\s…]+$/g,'')).filter(c=>c.length>10);
  const R=[];for(const c of cs){const i=t.indexOf(c);if(i>=0&&!R.some(r=>i<r[1]&&i+c.length>r[0]))R.push([i,i+c.length])}const B0=boldFirst||bold;if(!R.length)return B0(t);
  R.sort((a,b)=>a[0]-b[0]);let h='',k=0;for(const [a,b] of R){h+=(k?bold:B0)(t.slice(k,a))+'<span class="trecho">'+bold(t.slice(a,b))+'</span>';k=b}return h+bold(t.slice(k))}
// profissão e data/local do casamento na árvore: um clique abre a imagem e a transcrição do assento de onde vêm (Tiago 06/12)
const srcOk=x=>x&&!naoFonte(x)&&(x.img||x.excerto||x.ig!=null||x.cap);
const capsOf=(t,...Q)=>{const W=webU(),h=x=>String(x).replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,''),mine=Q.flatMap(q=>q&&q.wc||[]);return [...new Set([...new Set((String(t||'').match(/https?:\/\/[^\s"<>)\]»«,;]+/g)||[]).map(u=>u.replace(/[.,;:)»']+$/,'')))].map(u=>{const hu=h(u),root=!hu.includes('/');return mine.find(c=>h(c.u)===hu)||W[u]||Object.values(W).find(c=>h(c.u)===hu)||(root?mine.find(c=>h(c.u).split('/')[0]===hu):null)}).filter(Boolean))]};   // capturas por pessoa: a da própria pessoa primeiro (pesquisas por POST têm o mesmo URL para todos; endereço só do site → captura da pessoa nesse site) (Tiago 06/12)
const factSrc=(q,f)=>{const L=(f.fx||[]).filter(srcOk).map(x=>[q,f,x]);for(const c of capsOf([f.valor,f.desc,...(f.fx||[]).map(x=>(x.titulo||'')+' '+(x.ref||''))].join(' '),q).map(c=>capF(c,f)))if(!L.some(y=>y[2].cap&&y[2].cap.img===c.img))L.push([q,f,{cap:c,titulo:capCap(c)}]);return L};   // fonte que é um site: mostra a captura de ecrã
function profSrc(q){const fs=(q.f||[]).filter(f=>/Profiss|Ocupa/.test(f.tipo||'')).map(f=>[f,factSrc(q,f)]).filter(([,L])=>L.length);const pc=nrm(profCurta(q)||'');const m=fs.filter(([f])=>pc&&nrm(String(f.valor||f.desc||'')).includes(pc));return (m.length?m:fs).flatMap(([,L])=>L)}
function cjSrc(a,b){const L=[];for(const f of cjCas(a,b))for(const x of [...(f.fx||[]),...capsOf([f.desc,...(f.fx||[]).map(x=>(x.titulo||'')+' '+(x.ref||''))].join(' '),BY[a],BY[b]).map(c=>capF(c,f)).map(c=>({cap:c,titulo:capCap(c)}))])if(srcOk(x)&&!L.some(y=>y[2].img===x.img&&y[2].titulo===x.titulo)){const o=[a,b].map(i=>BY[i]).find(q=>q&&x.ig!=null&&q.ig&&q.ig[x.ig]&&q.ig[x.ig].f===x.img)||BY[a];L.push([o,f,x])}return L}
// realce nas janelas da profissão e do casamento: além do nome, a profissão; os dois cônjuges, o local e a data (Tiago 06/12)
const hlFold=s=>String(s).split('').map(c=>c.normalize('NFD')[0].toLowerCase()).join('');
function hlB(h){const t=document.createElement('textarea');let s='';const sp=[];for(const m of h.split(/(<\/?b>)/)){if(m==='<b>'){sp.push([s.length,s.length]);continue}if(m==='</b>'){if(sp.length)sp[sp.length-1][1]=s.length;continue}t.innerHTML=m;s+=t.value}return [s,sp]}
function hlR(T,S){S=S.filter(x=>x&&x[1]>x[0]).sort((a,b)=>a[0]-b[0]);const M=[];for(const x of S){const l=M[M.length-1];if(l&&x[0]<=l[1])l[1]=Math.max(l[1],x[1]);else M.push([x[0],x[1]])}let out='',pos=0;for(const [i,j] of M){out+=esc(T.slice(pos,i))+'<b>'+esc(T.slice(i,j))+'</b>';pos=j}return out+esc(T.slice(pos))}
function hlRe(T,re){const F=hlFold(T),S=[];if(!re)return S;for(const m of F.matchAll(new RegExp(re,'g')))if(m[0].length)S.push([m.index,m.index+m[0].length]);return S}
const HLSTOP=new Set(['de','da','do','das','dos','e','em','na','no','com','para','por','sem','ate']);
function hlProf(T,vals){const W=new Set();for(const v of vals)for(const w of hlFold(String(v||'').split(/\.\s*Fonte|\s\|\s|;/)[0].replace(/\([^)]*\)/g,' ')).split(/[^a-z]+/))if(w.length>=4&&!HLSTOP.has(w))W.add(w.slice(0,Math.max(4,w.length-2)));return W.size?hlRe(T,`\\b(?:${[...W].join('|')})[a-z]*`):[]}
function hlLoc(T,loc){const c=hlFold(String(loc||'').split(',')[0]).trim().split(/[^a-z]+/).filter(Boolean);return c.length&&c.join('').length>=3?hlRe(T,`\\b${c.join('\\s+(?:de\\s+|da\\s+|do\\s+)?')}\\b`):[]}
const HW1=['','um|hum|uma|huma','dois|dous|duas','tres|trez','quatro','cinco|cinquo','seis','sete','oito|outo','nove','dez','onze','doze','treze','catorze|quatorze','quinze','dezasseis|dezesseis|dezaseis|dezeseis','dezassete|dezessete|dezasete|dezesete','dezoito|dezouto','dezanove|dezenove'];
const HW10=['','','vinte','trinta','quarenta','cinquenta|cincoenta|sincoenta','sessenta','setenta','oitenta|outenta','noventa'];
const HW100=['','cento|cem','duzentos','trezentos','quatro\\s*centos','quinhentos','seis\\s*centos','sete\\s*centos','oito\\s*centos|outo\\s*centos','nove\\s*centos'];
const HE='(?:\\s+e\\s+|\\s+)';
const hlN=n=>n<20?`(?:${HW1[n]})`:`(?:${HW10[Math.floor(n/10)]})`+(n%10?HE+`(?:${HW1[n%10]})`:'');
const hlAno=y=>{const h=Math.floor(y%1000/100),r=y%100;return `(?:mil${h?HE+`(?:${HW100[h]})`:''}${r?HE+hlN(r):''}|${y})`};
const HMES=['janeiro','fevereiro|fevereyro','marco','abril','maio|mayo','junho','julho','agosto','setembro|septembro','outubro|outtubro','novembro','dezembro'];
function hlData(T,d){d=String(d||'');let m=d.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/),D,M,Y;if(m){D=+m[1];M=+m[2];Y=+m[3]}else{m=d.match(/\b(\d{4})\b/);if(!m)return[];Y=+m[1]}
  const G='(?:(?!\\.\\s)[\\s\\S])';const yr=hlAno(Y);if(!D)return hlRe(T,`\\b${yr}\\b`);
  const dy=`(?:${hlN(D)}${D===1?'|primeiro|primeyro':''}|0?${D})`,ms=`(?:${HMES[M-1]}|0?${M})`;
  let S=hlRe(T,`\\b${dy}\\b${G}{0,40}?\\b${ms}\\b${G}{0,40}?\\b${yr}\\b`);
  if(!S.length)S=hlRe(T,`\\b${dy}\\b${G}{0,30}?\\b${ms}\\b`).concat(hlRe(T,`\\b${yr}\\b`));
  return S.concat(hlRe(T,`\\b0?${D}\\s*[\\/.-]\\s*0?${M}\\s*[\\/.-]\\s*(?:${Y}|${String(Y).slice(2)})\\b`))}
const hlCas=T=>hlRe(T,'\\b(?:casa(?:r|ram|ment[a-z]*)|casou|casei|matrimoni[a-z]*|contrah?ir[a-z]*|contrah?iram|recebera[mo][^.;]{0,30}?matrimoni[a-z]*|receb[a-z]*\\s+(?:por|em)\\s+(?:marido|mulher|esposa?)|esposa[a-z]*)\\b');
function hlCasExt(T,q,f,a,b){const N=[a,b].filter(p=>p!==q).flatMap(p=>hlB(boldPessoa(T,p,true,''))[1]),Dt=hlData(T,f.data),C=hlCas(T),L=hlLoc(T,f.local),hit=(S,i,j)=>S.some(x=>x[0]>=i&&x[0]<j);
  const ok=[...T.matchAll(/[^.;\n]+/g)].map(m=>[m.index,m.index+m[0].length]).filter(([i,j])=>hit(Dt,i,j)||(hit(C,i,j)&&hit(N,i,j)));
  const inOk=x=>ok.some(([i,j])=>x[0]>=i&&x[0]<j);return N.concat(Dt,C.filter(inOk),L.filter(inOk))}
const EVT={n:[/^(Nascimento|Batizado|Batismo|Baptismo)/,'\\b(?:batiz[a-z]*|baptiz[a-z]*|bautiz[a-z]*|nasce[a-z]*|nascid[a-z]*|nasceo)\\b','Nascimento e batismo'],d:[/^(Morte|Óbito|Obito|Falecimento|Sepultamento|Enterro)/,'\\b(?:falec[a-z]*|obito|morre[a-z]*|morte|sepult[a-z]*|enterr[a-z]*)\\b','Óbito']};
function evSrc(q,w){const L=[],seen=new Set();for(const f of (q.f||[]).filter(f=>EVT[w][0].test(f.tipo||'')))for(const r of factSrc(q,f)){const x=r[2],e=x.ig!=null&&q.ig?q.ig[x.ig]:null,k=x.img||(e&&e.f)||(x.cap&&x.cap.img)||x.excerto||x.titulo;if(k&&seen.has(k))continue;seen.add(k);L.push(r)}return L}
const evLink=(q,w,h)=>evSrc(q,w).length?`<span class="tev src" data-sp="${w}" data-a="${esc(q.id)}" role="button" tabindex="0" title="Ver o assento">${h}</span>`:h;
function hlEvExt(T,q,f,w){const N=hlB(boldPessoa(T,q,true,''))[1],Dt=(q.f||[]).filter(g=>EVT[w][0].test(g.tipo||'')).flatMap(g=>hlData(T,g.data)),W=hlRe(T,EVT[w][1]),L=hlLoc(T,f.local),hit=(S,i,j)=>S.some(x=>x[0]>=i&&x[0]<j);
  const ok=[...T.matchAll(/[^.;\n]+/g)].map(m=>[m.index,m.index+m[0].length]).filter(([i,j])=>hit(Dt,i,j)||(hit(W,i,j)&&hit(N,i,j)));
  const inOk=x=>ok.some(([i,j])=>x[0]>=i&&x[0]<j);return Dt.concat(W.filter(inOk),L.filter(inOk))}
function medFs(q){return (q.f||[]).filter(f=>/^(Condecora|Pr[ée]mio|Not[áa]vel)/i.test(f.tipo||'')&&ordensDe({f:[f]}).length)}
function medOSrc(q,o){return medFs(q).filter(f=>ordensDe({f:[f]})[0]===o).flatMap(f=>factSrc(q,f))}
function medSrc(q,k){return medFs(q).filter(f=>medK(ordensDe({f:[f]})[0])===k).flatMap(f=>factSrc(q,f))}   // a medalha abre a fonte da condecoração (Tiago 06/12)
function srcPop(tit,sub,L,ext){
  let m=document.getElementById('spmodal');if(m)m.remove();
  m=document.createElement('div');m.id='spmodal';m.className='pmodal';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-label',tit);
  const draw=()=>{m.innerHTML=`<div class="pmbox"><button class="mx" data-spx aria-label="Fechar">×</button><h2>${esc(tit)}</h2><div class="muted">${esc(sub)}</div>${L.map(([q,f,x])=>{
    const e=x.ig!=null&&q.ig?q.ig[x.ig]:null,semRec=x.cap&&!x.cap.recorte,img=semRec?null:x.img||(e&&e.f)||(x.cap&&x.cap.img),box=x.box||(e&&e.box)||(x.cap&&x.cap.box),t=(e&&e.trans)||x.excerto||(x.cap?String(f.valor||f.desc||''):'');
    const bold=s=>{const h=e&&e.neg?boldNeg('\n'+s,e.neg,e.nx).replace(/^\n/,''):boldPessoa(s,q,true,'');if(!ext)return h;const [T,S]=hlB(h),cut=T.search(/\.\s*Fonte\b/);return hlR(T,S.concat(ext(T,q,f).filter(x=>cut<0||x[0]<cut)))};
    const mk=box?`<div class="mark" style="left:${box[0]*100}%;top:${box[1]*100}%;width:${(box[2]-box[0])*100}%;height:${(box[3]-box[1])*100}%"></div>`:'';
    return `<div class="spit"><div><b>${esc(f.tipo)}${f.valor||f.data?': '+esc(f.valor||f.data):''}</b></div><div class="muted">${esc(fxTit(x))}${x.ref&&x.ref!==x.titulo&&fxTit(x)===x.titulo?` <span class="mono">${esc(x.ref)}</span>`:''}</div>${semRec?capFacto(x.cap):capCopia(x.cap)}
      ${img&&!x.cap&&(okBox(box)||okBoxes(x.boxes).length)?fxImg(img,box,x.titulo||img,x.boxes):img?`<figure class="asimg"><a class="frame${x.cap&&box?' capf':''}" data-mh="img/${esc(img)}" data-lb="${esc(img)}" data-box="${esc(JSON.stringify(box||null))}" data-cap="${esc(x.titulo||img)}" title="Abrir a imagem"><div class="in" style="position:relative"><img data-m="img/${esc(img)}" alt="${esc(x.titulo||img)}">${mk}</div></a></figure>`:''}
      ${x.trecho&&x.excerto?fxTrans({excerto:x.excerto,trecho:true,trans:e&&e.trans,bold}):t?`<div class="trans">${bold(t)}</div>`:(img?'':'<div class="muted">Sem imagem nem transcrição.</div>')}</div>`}).join('')}</div>`;
    const b=m.querySelector('[data-spx]');b&&b.focus();
    aparaDocs(m);m.querySelectorAll('.frame').forEach(fr=>{const k=fr.querySelector('.mark'),im=fr.querySelector('img');if(!k||!im)return;const go=()=>{if(!fr.isConnected||!im.offsetHeight)return;const fq=fr.getBoundingClientRect(),kq=k.getBoundingClientRect();fr.scrollTop=Math.max(0,fr.scrollTop+(kq.top-fq.top)-(fr.clientHeight-kq.height)/2)};if(window.ResizeObserver)new ResizeObserver(go).observe(im);im.addEventListener('load',()=>requestAnimationFrame(go),{once:true});requestAnimationFrame(go)});if(window.APP&&APP.media)APP.media(m)};   // abre no trecho marcado
  draw();document.body.append(m);
  m.addEventListener('click',e=>{if(e.target===m||e.target.closest('[data-spx]'))m.remove()});
  ensureTrans(L.map(([q,,x])=>x.ig!=null&&q.ig?q.ig[x.ig]:null),()=>{if(m.isConnected)draw()});
}   // na webapp as transcrições já vêm no export (exportar.py hidrata_trans); no artifact vêm de trans.json
function srcGo(el){if(fichaEspera(()=>{if(el.isConnected)srcGo(el)}))return;const d=el.dataset;if(d.sp==='p'){const q=BY[d.a];if(q)srcPop('Profissão: '+profCurta(q),q.n,profSrc(q),(T,q2,f)=>hlProf(T,[profCurta(q),f.valor,f.desc]))}
  else if(d.sp==='n'||d.sp==='d'){const q=BY[d.a],w=d.sp;if(q)srcPop(EVT[w][2],q.n,evSrc(q,w),(T,q2,f)=>hlEvExt(T,q,f,w))}
  else if(d.sp==='mo'){const q=BY[d.a],o=d.o;if(q)srcPop('Condecoração: '+o,q.n,medOSrc(q,o),(T,q2,f)=>hlProf(T,[o]).concat(hlData(T,f.data)))}
  else if(d.sp==='m'){const q=BY[d.a];if(q)srcPop('Condecoração',q.n,medSrc(q,d.k||''),(T,q2,f)=>hlProf(T,[ordensDe({f:[f]})[0]]).concat(hlData(T,f.data)))}
  else{const a=BY[d.a],b=BY[d.b];if(a&&b)srcPop('Casamento',`${a.n} × ${b.n}`,cjSrc(a.id,b.id),(T,q,f)=>hlCasExt(T,q,f,a,b))}}
window.addEventListener('click',e=>{let t=e.target.closest&&e.target.closest('[data-sp]');
  if(!t&&e.target.closest('#tin')&&!e.target.closest('button,.tb'))t=[...document.querySelectorAll('#tin .cjyr.src')].find(x=>{const r=x.getBoundingClientRect();return e.clientX>=r.left-3&&e.clientX<=r.right+3&&e.clientY>=r.top-3&&e.clientY<=r.bottom+3});   // o ano/local do casamento fica por baixo das faixas da árvore
  if(!t)return;e.preventDefault();e.stopPropagation();srcGo(t)},true);
for(const ev of ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend'])window.addEventListener(ev,e=>{if(e.target.closest&&e.target.closest('#tin [data-sp]'))e.stopPropagation()},true);   // o clique na fonte não abre também a ficha (Tiago 06/12)
document.addEventListener('keydown',e=>{const s=document.getElementById('spmodal');if(e.key==='Escape'&&s&&!document.getElementById('lb')?.classList.contains('on')){e.stopPropagation();s.remove();return}
  const t=e.target.closest&&e.target.closest('[data-sp]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();srcGo(t)}},true);
const LB={s:1,x:0,y:0};
function lbOpen(src,box,cap,boxes,key){
  let el=document.getElementById('lb');
  if(!el){el=document.createElement('div');el.id='lb';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Imagem do assento');
    el.innerHTML='<div class="lbv"><div class="lbw"><img alt=""><div class="mark" hidden></div></div></div><div class="lbbar"><button data-z="1.25" aria-label="Aumentar">+</button><button data-z="0.8" aria-label="Diminuir">−</button><button data-z="0" aria-label="Ajustar ao ecrã">⟲</button><button data-f="1" class="lbf" hidden>Ver assento inteiro</button><button data-r="1" class="lbf" hidden>Ver imagem inteira</button><button data-x="1" aria-label="Fechar">×</button></div><div class="lbcap"></div>';
    document.body.appendChild(el);
    const v=el.querySelector('.lbv'),w=el.querySelector('.lbw');let d=null;
    /* limites: escala entre metade do enquadramento e 12×; a imagem nunca sai toda do ecrã (fica sempre ≥ 60 px à vista) */
    const ap=()=>{const im=w.querySelector('img'),r=v.getBoundingClientRect(),d=LB.dim(),iw=d[0]*LB.s,ih=d[1]*LB.s,M=60;
      LB.x=Math.min(r.width-M,Math.max(M-iw,LB.x));LB.y=Math.min(r.height-M,Math.max(M-ih,LB.y));w.style.transform=`translate(${LB.x}px,${LB.y}px) scale(${LB.s})`};LB.ap=ap;
    const zoom=(k,cx,cy)=>{const r=v.getBoundingClientRect();cx=cx??r.width/2;cy=cy??r.height/2;const ns=Math.min(12,Math.max((LB.s0||.2)*.5,LB.s*k));LB.x=cx-(cx-LB.x)*ns/LB.s;LB.y=cy-(cy-LB.y)*ns/LB.s;LB.s=ns;ap()};
    LB.zoom=zoom;
    /* pinça (artifact v506, Tiago 08/12): ps() guarda o estado inicial, pm() escala à volta do ponto médio e desloca com ele */
    LB.ps=(m,dist)=>{const r=v.getBoundingClientRect();LB.p0={s:LB.s,x:LB.x,y:LB.y,mx:m.x-r.left,my:m.y-r.top,d:Math.max(dist,1)}};
    LB.pm=(m,dist)=>{const b=LB.p0;if(!b)return;const r=v.getBoundingClientRect(),mx=m.x-r.left,my=m.y-r.top,ns=Math.min(12,Math.max((LB.s0||.2)*.5,b.s*dist/b.d));LB.x=mx-(b.mx-b.x)*ns/b.s;LB.y=my-(b.my-b.y)*ns/b.s;LB.s=ns;ap()};
    const P=new Map(),two=()=>{const[a,b]=[...P.values()];return{m:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},d:Math.hypot(a.x-b.x,a.y-b.y)}};
    v.addEventListener('wheel',ev=>{ev.preventDefault();const r=v.getBoundingClientRect();zoom(ev.ctrlKey?Math.exp(-ev.deltaY*.01):(ev.deltaY<0?1.15:1/1.15),ev.clientX-r.left,ev.clientY-r.top)},{passive:false});
    v.addEventListener('pointerdown',ev=>{P.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});try{v.setPointerCapture(ev.pointerId)}catch(e){}v.classList.add('drag');
      if(P.size===2){d=null;const t=two();LB.ps(t.m,t.d)}else if(P.size===1){LB.p0=null;d={x:ev.clientX-LB.x,y:ev.clientY-LB.y}}});
    v.addEventListener('pointermove',ev=>{if(!P.has(ev.pointerId))return;P.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
      if(P.size>=2){const t=two();LB.pm(t.m,t.d)}else if(d){LB.x=ev.clientX-d.x;LB.y=ev.clientY-d.y;ap()}});
    const up=ev=>{P.delete(ev.pointerId);LB.p0=null;if(P.size===1){const[q]=[...P.values()];d={x:q.x-LB.x,y:q.y-LB.y}}else if(P.size>=2){const t=two();LB.ps(t.m,t.d)}else{d=null;v.classList.remove('drag')}};
    v.addEventListener('pointerup',up);v.addEventListener('pointercancel',up);
    for(const g of ['gesturestart','gesturechange','gestureend'])el.addEventListener(g,ev=>ev.preventDefault(),{passive:false});
    el.addEventListener('touchmove',ev=>ev.preventDefault(),{passive:false});   /* nada no lightbox faz scroll nem zoom à página */
    el.addEventListener('touchstart',ev=>{if(ev.touches.length>1)ev.preventDefault()},{passive:false});
    /* duplo toque (dedo): amplia 2,5× no ponto; se já está ampliado, volta ao enquadramento */
    let tap=null;v.addEventListener('pointerup',ev=>{if(ev.pointerType==='mouse')return;const n=Date.now();if(tap&&n-tap.t<320&&Math.hypot(ev.clientX-tap.x,ev.clientY-tap.y)<30){tap=null;const r=v.getBoundingClientRect();if(LB.s>(LB.sf||LB.s0)*1.3)LB.fit();else zoom(2.5,ev.clientX-r.left,ev.clientY-r.top)}else tap={t:n,x:ev.clientX,y:ev.clientY}});
    v.addEventListener('dblclick',ev=>{if(ev.pointerType&&ev.pointerType!=='mouse')return;const r=v.getBoundingClientRect();zoom(2,ev.clientX-r.left,ev.clientY-r.top)});
    el.querySelector('.lbbar').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;if(b.dataset.x)return lbClose();if(b.dataset.f){LB.full=!LB.full;LB.lbl();return LB.fit()}if(b.dataset.r){LB.raw=!LB.raw;LB.apply();return}const z=+b.dataset.z;z?zoom(z):LB.fit()});
    document.addEventListener('keydown',ev=>{if(!el.classList.contains('on'))return;if(ev.key==='Escape')lbClose();if(ev.key==='+'||ev.key==='=')zoom(1.25);if(ev.key==='-')zoom(.8)});
  }
  const img=el.querySelector('img'),mk=el.querySelector('.mark'),v=el.querySelector('.lbv');
  el.querySelector('.lbcap').textContent=cap||'';
  /* o lightbox ocupa a área visível (visualViewport), mesmo se a página transbordar na largura (ex.: links longos no telemóvel) */
  /* se a página já estiver ampliada (zoom do browser), o lightbox desfaz essa escala: botões e legenda ficam sempre do mesmo tamanho */
  LB.vv=()=>{const VV=window.visualViewport;if(!VV)return;const k=VV.scale||1;Object.assign(el.style,{left:VV.offsetLeft+'px',top:VV.offsetTop+'px',width:VV.width*k+'px',height:VV.height*k+'px',right:'auto',bottom:'auto',transformOrigin:'0 0',transform:k!==1?`scale(${1/k})`:''})};LB.vv();
  if(!LB.vvOn&&window.visualViewport){LB.vvOn=1;const f=()=>{if(el.classList.contains('on'))LB.vv()};visualViewport.addEventListener('resize',f);visualViewport.addEventListener('scroll',f)}
  /* com box: abre enquadrado no facto (box + ~15 % de margem de cada lado); «Ver assento inteiro» ajusta a imagem toda e mantém o contorno (pedido do Tiago 08/12, artifact v508) */
  const box0=box,boxes0=boxes,hasBox=!!(box&&box.length===4&&box[2]>box[0]&&box[3]>box[1]),fb=el.querySelector('[data-f]'),rb=el.querySelector('[data-r]');LB.crop=cropDe(String(key||'').replace(/^img\//,''));LB.raw=false;rb.hidden=!LB.crop;LB.full=!hasBox;fb.hidden=!hasBox;
  LB.lbl=()=>{fb.textContent=LB.full?'Ver o facto':'Ver assento inteiro';fb.setAttribute('aria-pressed',String(LB.full))};LB.lbl();
  LB.dim=()=>{const nw=img.naturalWidth||1,nh=img.naturalHeight||1,c=LB.crop&&!LB.raw?LB.crop:null;return c?[nw*(c[2]-c[0]),nh*(c[3]-c[1])]:[nw,nh]};   /* recorte: o visor mostra só a página; «Ver imagem inteira» volta à imagem toda */
  LB.fit=()=>{const r=v.getBoundingClientRect(),dm=LB.dim(),iw=dm[0],ih=dm[1];
    LB.s0=Math.min(r.width/iw,r.height/ih)*.96;
    if(LB.full||!hasBox){LB.s=LB.s0;LB.x=(r.width-iw*LB.s)/2;LB.y=(r.height-ih*LB.s)/2;return LB.ap()}
    const bw=(box[2]-box[0])*iw,bh=(box[3]-box[1])*ih,mx=Math.max(bw*.15,iw*.02),my=Math.max(bh*.15,ih*.02);
    /* a margem não passa das bordas da imagem (box larga = no máximo a largura toda) */
    const X0=Math.max(0,box[0]*iw-mx),X1=Math.min(iw,box[2]*iw+mx),Y0=Math.max(0,box[1]*ih-my),Y1=Math.min(ih,box[3]*ih+my),w=X1-X0,h=Y1-Y0;
    LB.s=Math.min(12,Math.max(.1,Math.min(r.width/w,(r.height-56)/h)));
    /* ecrã estreito e box larga demais para se ler: abre à escala de leitura (≥ 60 % do tamanho real), ancorado ao canto superior esquerdo da box; desliza-se com um dedo (Arquiteto 08/12) */
    if(r.width<700&&LB.s<.6){LB.s=.6;LB.x=12-X0*LB.s;LB.y=64-Y0*LB.s;return LB.ap()}
    LB.x=r.width/2-(X0+w/2)*LB.s;LB.y=r.height/2-(box[1]*ih+bh/2)*LB.s;LB.ap()};
  {const f0=LB.fit;LB.fit=()=>{f0();LB.sf=LB.s}}   /* escala do enquadramento: o duplo toque volta a ela */
  LB.ready=false;LB.p0=null;
  /* âncora: põe o ponto (fx,fy) da imagem debaixo do ponto m do ecrã (passagem da miniatura para o lightbox) */
  LB.anchor=(fx,fy,m)=>{const r=v.getBoundingClientRect();const c=LB.crop&&!LB.raw?LB.crop:null,dm=LB.dim();if(c){fx=(fx-c[0])/(c[2]-c[0]);fy=(fy-c[1])/(c[3]-c[1])}LB.x=m.x-r.left-fx*dm[0]*LB.s;LB.y=m.y-r.top-fy*dm[1]*LB.s;LB.ap()};
  LB.rl=()=>{rb.textContent=LB.raw?'Ver só a página':'Ver imagem inteira';rb.setAttribute('aria-pressed',String(LB.raw))};
  /* LB.apply: dimensiona a moldura (recorte ou imagem inteira), remapeia a(s) caixa(s) verde(s) para o recorte e reenquadra */
  LB.apply=()=>{const w2=mk.parentElement;w2.querySelectorAll('.mark.extra').forEach(x=>x.remove());const c=LB.crop&&!LB.raw?LB.crop:null,nw=img.naturalWidth||1,nh=img.naturalHeight||1;
    if(c){Object.assign(w2.style,{width:nw*(c[2]-c[0])+'px',height:nh*(c[3]-c[1])+'px',overflow:'hidden'});Object.assign(img.style,{position:'absolute',left:(-c[0]*nw)+'px',top:(-c[1]*nh)+'px'})}else{w2.style.width=w2.style.height=w2.style.overflow='';img.style.position=img.style.left=img.style.top=''}
    const mp=q=>c?[(q[0]-c[0])/(c[2]-c[0]),(q[1]-c[1])/(c[3]-c[1]),(q[2]-c[0])/(c[2]-c[0]),(q[3]-c[1])/(c[3]-c[1])]:q;
    box=box0&&box0.length===4?mp(box0):box0;const bs=(Array.isArray(boxes0)&&boxes0.length>1?boxes0:(box0&&box0.length===4?[box0]:[])).map(mp);
    const pos=(m,q)=>Object.assign(m.style,{left:q[0]*100+'%',top:q[1]*100+'%',width:(q[2]-q[0])*100+'%',height:(q[3]-q[1])*100+'%'});
    if(bs.length){mk.hidden=false;pos(mk,bs[0]);bs.slice(1).forEach(q=>{const m=document.createElement('div');m.className='mark extra';pos(m,q);w2.append(m)})}else mk.hidden=true;LB.rl();LB.fit()};
  img.onload=()=>{LB.apply();LB.ready=true};
  img.src=src;img.alt=cap||'Imagem do assento';
  el.classList.add('on');LB.prev=document.activeElement;el.querySelector('[data-x]').focus();
}
function lbClose(){const el=document.getElementById('lb');if(el)el.classList.remove('on');if(LB.prev&&LB.prev.focus)LB.prev.focus()}
/* ===== «Evolução»: até 2 fotos por pessoa e ano, em apresentação; a fila tem um botão por ano (Tiago 26/12 e 27/12). fotos.json: {img, ano, data, box?, ret?, ap?}.
   «ret» = retrato 4:5 já recortado (img é o mesmo ficheiro); sem «ret», enquadra-se pela caixa. Só se carrega a foto à vista e as 3 seguintes. ===== */
const anoFoto=c=>(c.ap?'c. ':'')+c.ano;
const fotosOrd=p=>(p.fo||[]).slice().sort((a,b)=>(a.ano-b.ano)||String(a.data||'').localeCompare(String(b.data||'')));
/* idade só com ano de nascimento certo (4 algarismos, sem «c.», «antes de»…); com as duas datas completas conta o dia */
function idadeFoto(p,c){const nb=String(p.nb||'').trim();if(!/^\d{4}$/.test(nb))return '';let a=c.ano-+nb;
  const f=(p.f||[]).find(x=>x.tipo==='Nascimento'),n=f&&/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(String(f.data||'').trim()),d=/^\d{4}-(\d\d)-(\d\d)/.exec(c.data||'');
  if(!c.ap&&n&&d&&n[3]===nb&&d[1]+d[2]<n[2]+n[1])a--;
  if(a<0)return '';return (c.ap&&a>0?'c. ':'')+(a===0?'menos de 1 ano':a===1?'1 ano':a+' anos')}
const legendaFoto=(p,c)=>[anoFoto(c),idadeFoto(p,c)].filter(Boolean).join(' · ');
const EVO_MS=1000;
function evoHtml(p,FO){const tot={},vez={};FO.forEach(c=>tot[c.ano]=(tot[c.ano]||0)+1);
  const L=FO.map(c=>({img:c.img,box:c.ret?null:c.box||null,y:c.ano,leg:legendaFoto(p,c)+(tot[c.ano]>1?` · ${vez[c.ano]=(vez[c.ano]||0)+1} de ${tot[c.ano]}`:'')}));
  /* um botão por ano: vai à 1.ª foto do ano; «c.» só se todas as desse ano forem estimadas */
  const anos=FO.map((c,i)=>i&&FO[i-1].ano===c.ano?'':`<button type="button" data-evo-i="${i}" ${i?'':'aria-current="true"'} aria-label="${esc(legendaFoto(p,c)+(tot[c.ano]>1?`, ${tot[c.ano]} fotos`:''))}">${esc(anoFoto({ano:c.ano,ap:FO.every(o=>o.ano!==c.ano||o.ap)}))}</button>`).join('');
  return `<div class="evo" tabindex="0" role="group" aria-roledescription="apresentação" aria-label="Evolução de ${esc(p.n||'')}" data-evo="${esc(JSON.stringify(L))}" data-i="0">`
   +`<div class="evo-leg mono" aria-live="polite">${esc(L[0].leg)}</div>`
   +`<a class="evo-st" data-lb="${esc(L[0].img)}" data-box="${esc(JSON.stringify(L[0].box))}" data-cap="${esc(L[0].leg)}" title="Ampliar a foto"><span class="evo-sl on"><img data-m="img/${esc(L[0].img)}" data-box="${esc(JSON.stringify(L[0].box))}" alt="${esc((p.n||'')+', '+L[0].leg)}"></span><span class="evo-sl"><img alt=""></span></a>`
   +`<div class="evo-ctl"><button type="button" class="btn small" data-evo-go="-1" aria-label="Foto anterior">‹</button><button type="button" class="btn small" data-evo-play aria-pressed="false">▶ Reproduzir</button><button type="button" class="btn small" data-evo-go="1" aria-label="Foto seguinte">›</button></div>`
   +`<div class="evo-anos">${anos}</div></div>`}
/* retrato pela caixa: recorte 4:5 à volta da caixa, dentro da imagem (sem caixa: object-fit cover do CSS) */
function evoEnquadra(im){let b=null;try{b=JSON.parse(im.dataset.box||'null')}catch(e){}const W=im.naturalWidth,H=im.naturalHeight;
  if(!b||!W||!H){im.removeAttribute('style');return}
  let h=Math.max((b[3]-b[1])*H*1.12,(b[2]-b[0])*W*1.12*1.25,Math.min(H,320));h=Math.min(h,Math.max(H,W*1.25));const w=h*.8;
  const clamp=(v,T,t)=>t>T?(T-t)/2:Math.max(0,Math.min(T-t,v));
  const x=clamp((b[0]+b[2])/2*W-w/2,W,w),y=clamp((b[1]+b[3])/2*H-h/2,H,h);
  Object.assign(im.style,{position:'absolute',width:W/w*100+'%',height:'auto',maxWidth:'none',left:-x/w*100+'%',top:-y/h*100+'%',objectFit:'fill'})}
const evoUrl=img=>Promise.resolve(window.APP.url('img/'+img));
function evoSeguinte(ev,L,i){ev._pre||=new Map();for(let k=1;k<=3;k++){const x=L[(i+k)%L.length];if(x&&!ev._pre.has(x.img)){const im=new Image();ev._pre.set(x.img,im);evoUrl(x.img).then(u=>{if(u){im.src=u;im.decode?.().catch(()=>{})}})}}}
function evoVai(ev,i){const L=JSON.parse(ev.dataset.evo),n=L.length;i=((i%n)+n)%n;const x=L[i],ped=ev._ped=(ev._ped||0)+1;ev.dataset.i=i;
  ev.querySelector('.evo-leg').textContent=x.leg;
  ev.querySelectorAll('[data-evo-i]').forEach(b=>{const s=L[+b.dataset.evoI].y===x.y;s?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current');
    if(s){const r=b.parentElement;r.scrollTo({left:b.offsetLeft-r.offsetLeft-r.clientWidth/2+b.offsetWidth/2,behavior:'auto'})}});
  const st=ev.querySelector('.evo-st');if(!ev.closest('#evomodal'))st.dataset.lb=x.img;st.dataset.box=JSON.stringify(x.box);st.dataset.cap=x.leg;
  return evoUrl(x.img).then(u=>new Promise(res=>{if(!u||ped!==ev._ped)return res();
    const sl=[...st.querySelectorAll('.evo-sl')],novo=sl.find(s=>!s.classList.contains('on'))||sl[1],im=novo.querySelector('img');
    const mostra=()=>{if(ped===ev._ped){evoEnquadra(im);sl.forEach(s=>s.classList.toggle('on',s===novo));im.alt=x.leg;sl.forEach(s=>{if(s!==novo)s.querySelector('img').alt=''});evoSeguinte(ev,L,i)}res()};
    im.removeAttribute('data-m');im.dataset.box=JSON.stringify(x.box);
    if(im.getAttribute('src')===u&&im.complete)return mostra();
    im.onload=mostra;im.onerror=()=>res();im.src=u}))}
function evoPara(ev){clearTimeout(ev._t);ev._on=false;const b=ev.querySelector('[data-evo-play]');if(b){b.textContent='▶ Reproduzir';b.setAttribute('aria-pressed','false')}}
function evoToca(ev){const n=JSON.parse(ev.dataset.evo).length;ev._on=true;const b=ev.querySelector('[data-evo-play]');b.textContent='❚❚ Pausar';b.setAttribute('aria-pressed','true');
  const passo=()=>{ev._t=setTimeout(()=>{if(!ev._on)return;if(!ev.isConnected||ev.offsetParent===null)return evoPara(ev);
    evoVai(ev,+ev.dataset.i+1).then(()=>{if(!ev._on)return;if(+ev.dataset.i===n-1)return evoPara(ev);passo()})},EVO_MS)};
  if(+ev.dataset.i===n-1)evoVai(ev,0).then(()=>{if(ev._on)passo()});else passo()}
/* a primeira foto vem pelo data-m (APP.media); ao carregar, enquadra-se e pede-se já a seguinte */
document.addEventListener('load',e=>{const im=e.target;if(!im.matches||!im.matches('.evo-sl.on img[data-m]'))return;const ev=im.closest('.evo');evoEnquadra(im);evoSeguinte(ev,JSON.parse(ev.dataset.evo),+ev.dataset.i)},true);
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('.evo [data-evo-go],.evo [data-evo-play],.evo [data-evo-i]');if(!t)return;const ev=t.closest('.evo');
  if(t.hasAttribute('data-evo-play'))return ev._on?evoPara(ev):evoToca(ev);
  evoPara(ev);evoVai(ev,t.hasAttribute('data-evo-i')?+t.dataset.evoI:+ev.dataset.i+ +t.dataset.evoGo)});
document.addEventListener('keydown',e=>{const ev=e.target.closest&&e.target.closest('.evo');if(!ev||e.altKey||e.ctrlKey||e.metaKey)return;
  const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;if(!d)return;e.preventDefault();e.stopPropagation();evoPara(ev);evoVai(ev,+ev.dataset.i+d)});
let EVO_TQ=null,EVO_DESL=0;
document.addEventListener('touchstart',e=>{const st=e.target.closest&&e.target.closest('.evo-st');EVO_TQ=st&&e.touches.length===1?{ev:st.closest('.evo'),x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true});
document.addEventListener('touchend',e=>{const q=EVO_TQ;EVO_TQ=null;if(!q)return;const t=e.changedTouches[0],dx=t.clientX-q.x,dy=t.clientY-q.y;
  if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy))return;EVO_DESL=Date.now();evoPara(q.ev);evoVai(q.ev,+q.ev.dataset.i+(dx<0?1:-1))},{passive:true});
/* depois de deslizar, o clique que o telemóvel gera não abre o visor */
document.addEventListener('click',e=>{if(Date.now()-EVO_DESL<500&&e.target.closest&&e.target.closest('.evo-st')){e.preventDefault();e.stopImmediatePropagation()}},true);
/* botão de fotografia nas caixas da árvore → «Evolução» por cima da árvore (Tiago 26/12); só em quem tem fotos */
const ICO_FOTO='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const fotoBtn=q=>q&&(q.fo||[]).length?`<button type="button" class="tfoto" data-fotos="${esc(q.id)}" title="Ver fotos" aria-label="Ver fotos de ${esc(q.n||'')}" aria-haspopup="dialog">${ICO_FOTO}</button>`:'';
/* quando o fotos.json chega depois de a árvore estar desenhada (artifact) */
function marcaFotos(){const tin=document.getElementById('tin');if(!tin)return;let n=0;
  tin.querySelectorAll('.tb[data-pid]').forEach(b=>{if(b.querySelector('.tfoto'))return;const q=BY[b.dataset.pid],h=fotoBtn(q);if(!h)return;b.insertAdjacentHTML('beforeend',h);b.querySelector(':scope>.tn1')?.insertAdjacentHTML('beforeend',h);n++});
  if(n&&tin._draw)tin._draw()}
let EVOM=null;
function evoFecha(foco){const m=document.getElementById('evomodal');if(!m)return;const ev=m.querySelector('.evo');if(ev)evoPara(ev);m.remove();const o=EVOM;EVOM=null;
  if(foco!==false&&o){const b=o.el.isConnected?o.el:[...document.querySelectorAll(`#tin [data-fotos="${CSS.escape(o.id)}"]`)].find(x=>x.offsetParent);b&&b.focus({preventScroll:true})}}
function evoAbre(id,origem){const q=BY[id],FO=q?fotosOrd(q):[];if(!FO.length)return;evoFecha(false);EVOM={el:origem,id:String(id)};
  const m=document.createElement('div');m.id='evomodal';m.className='pmodal';
  m.innerHTML=`<div class="pmbox" role="dialog" aria-modal="true" aria-labelledby="evotit"><button type="button" class="mx" aria-label="Fechar">✕</button><h2 id="evotit">${esc(q.n||'')}</h2>${evoHtml(q,FO)}</div>`;
  const ev=m.querySelector('.evo'),st=ev.querySelector('.evo-st');ev.classList.toggle('um',FO.length<2);st.removeAttribute('data-lb');st.removeAttribute('title');
  document.body.appendChild(m);if(window.APP&&APP.media)APP.media(m);
  m.addEventListener('click',e=>{if(e.target===m||e.target.closest('.mx'))evoFecha()});
  ev.focus({preventScroll:true})}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-fotos]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();evoAbre(b.dataset.fotos,b)},true);
document.addEventListener('keydown',e=>{const m=document.getElementById('evomodal');if(!m)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();return evoFecha()}
  if(e.key==='Tab'){const F=[...m.querySelectorAll('button,.evo')].filter(x=>x.offsetParent);if(!F.length)return;const i=F.indexOf(document.activeElement),j=i<0?0:(i+(e.shiftKey?-1:1)+F.length)%F.length;e.preventDefault();F[j].focus();return}
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.target.closest?.('.evo')){const ev=m.querySelector('.evo');e.preventDefault();e.stopImmediatePropagation();evoPara(ev);evoVai(ev,+ev.dataset.i+(e.key==='ArrowLeft'?-1:1))}},true);
window.addEventListener('hashchange',()=>evoFecha(false));
// imagens privadas: o visor pede o URL assinado ao app.js
document.addEventListener('click',ev=>{const g=ev.target.closest('[data-rcgo]');if(g){ev.preventDefault();const e=document.getElementById(g.dataset.rcgo);if(e){let d=e.closest('details');while(d){d.open=true;d=d.parentElement&&d.parentElement.closest('details')}e.scrollIntoView({block:'center',behavior:'smooth'})}return}
  const b=ev.target.closest('[data-lb]');if(!b)return;ev.preventDefault();let box=null;try{box=JSON.parse(b.dataset.box||'null')}catch(e){}let bs=null;try{bs=JSON.parse(b.dataset.boxes||'null')}catch(e){}
  window.APP.url('img/'+b.dataset.lb).then(u=>{if(u)lbOpen(u,box,b.dataset.cap,bs,b.dataset.lb)})});
/* pinça nos outros visualizadores (miniaturas, figuras, fotos): abre o lightbox na mesma imagem e o zoom continua lá; um dedo mantém o scroll (artifact v506).
   Na webapp a miniatura já tem o URL assinado da mesma imagem, por isso o lightbox abre logo com ele. */
const PZSEL='.asimg img,.webcap img,.fxv img,.pmbox .mfoto,a.foto img';
function pzOpen(t,m){const im=t.closest(PZSEL);if(!im||im.closest('#lb'))return false;const src=im.currentSrc||im.src;if(!src)return false;const a=im.closest('[data-lb]');let box=null;const q=im.getBoundingClientRect(),cl=x=>Math.min(1,Math.max(0,x));PZA={fx:cl((m.x-q.left)/(q.width||1)),fy:cl((m.y-q.top)/(q.height||1)),m};
  if(a){let bs=null;try{box=JSON.parse(a.dataset.box||'null');bs=JSON.parse(a.dataset.boxes||'null')}catch(e){}lbOpen(src,box,a.dataset.cap,bs,a.dataset.lb)}else lbOpen(src,null,im.alt,null,String(im.dataset.m||'').replace(/^img\//,''));return true}
let PZ=null,PZA=null;
document.addEventListener('touchstart',ev=>{if(ev.touches.length!==2||PZ)return;const[a,b]=ev.touches;
  if(!a.target.closest||!a.target.closest(PZSEL)||a.target.closest(PZSEL)!==(b.target.closest&&b.target.closest(PZSEL)))return;
  ev.preventDefault();if(pzOpen(a.target,{x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2}))PZ={};},{passive:false});
document.addEventListener('touchmove',ev=>{if(!PZ)return;ev.preventDefault();if(ev.touches.length<2||!LB.ready)return;const[a,b]=ev.touches,m={x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2},d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  if(!LB.p0){if(PZA){LB.anchor(PZA.fx,PZA.fy,m);PZA=null}LB.ps(m,d)}else LB.pm(m,d)},{passive:false});
const pzEnd=ev=>{if(PZ&&ev.touches.length===0){PZ=null;LB.p0=null}};
document.addEventListener('touchend',pzEnd);document.addEventListener('touchcancel',pzEnd);
/* Safari (iOS): o pinch nas imagens dos visualizadores nunca amplia a página — vai para o lightbox */
for(const g of ['gesturestart','gesturechange'])document.addEventListener(g,ev=>{const t=ev.target;if(document.getElementById('lb')?.classList.contains('on')||(t&&t.closest&&t.closest(PZSEL+',.fxv,.asimg,.webcap')))ev.preventDefault()},{passive:false});
document.addEventListener('touchmove',ev=>{if(ev.touches.length<2)return;const t=ev.touches[0].target;if(document.getElementById('lb')?.classList.contains('on')||(t&&t.closest&&t.closest(PZSEL+',.fxv,.asimg,.webcap')))ev.preventDefault()},{passive:false});
document.addEventListener('wheel',ev=>{if(!ev.ctrlKey||!ev.target.closest||ev.target.closest('#lb')||!ev.target.closest(PZSEL))return;const k=Math.exp(-ev.deltaY*.01);if(k<=1)return;ev.preventDefault();
  const m={x:ev.clientX,y:ev.clientY};if(!pzOpen(ev.target,m))return;const go=()=>{if(!LB.ready)return setTimeout(go,30);if(PZA){LB.anchor(PZA.fx,PZA.fy,m);PZA=null}LB.zoom(k,m.x,m.y)};go()},{passive:false});
(function(){const w=document.getElementById('wrap'),b=document.getElementById('sidetg');if(!w||!b)return;
function set(h){w.classList.toggle('noside',h);b.textContent=h?'›':'‹';b.title=h?'Mostrar o painel de pesquisa':'Esconder o painel de pesquisa';b.setAttribute('aria-expanded',String(!h));try{localStorage.setItem('arv-semlado',h?'1':'0')}catch(e){}window.dispatchEvent(new Event('resize'))}
let h=false;try{h=localStorage.getItem('arv-semlado')==='1'}catch(e){}set(h);
b.addEventListener('click',()=>set(!w.classList.contains('noside')));
const m=document.getElementById('main');let q=0;
function place(){q=0;const r=m.getBoundingClientRect(),H=b.offsetHeight,t=Math.max(r.top,0),u=Math.min(r.bottom,innerHeight);if(u-t<24||getComputedStyle(b).display==='none'){b.style.visibility='hidden';return}let y=(t+u)/2-H/2;y=Math.max(r.top,Math.min(y,r.bottom-H));b.style.left=Math.max(0,r.left-b.offsetWidth/2)+'px';b.style.top=y+'px';b.style.visibility='visible'}
function sched(){if(!q)q=requestAnimationFrame(place)}
addEventListener('scroll',sched,{passive:true,capture:true});addEventListener('resize',sched);if(window.ResizeObserver)new ResizeObserver(sched).observe(m);sched();})();

/* aviso curto no fundo do ecrã (Tiago 18/12) */
function toast(msg){let el=document.getElementById('toast');if(!el){el=document.createElement('div');el.id='toast';el.className='toast';el.setAttribute('role','status');el.setAttribute('aria-live','polite');document.body.append(el)}
  el.textContent=msg;el.classList.add('on');clearTimeout(toast._t);toast._t=setTimeout(()=>el.classList.remove('on'),2200)}
