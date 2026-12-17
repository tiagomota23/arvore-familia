/* arvore-web.js — só da webapp: arranque depois do login (app.js chama ARV.start) e recarga dos dados.
   A vista da árvore e das fichas está em arvore-render.js (comum com o artifact). */
window.ARV={start(d,ctx){CTX=ctx||{};GESTOR=!!CTX.gestor;document.body.classList.toggle('gestor',GESTOR);D0=d;D=structuredClone(d);
  try{init()}catch(e1){   // estado guardado (ego, âncora, filtros, hash) pode rebentar o arranque: limpa e tenta uma vez sem ele
    try{['arv-ego','arv-ancora','arv-filtros'].forEach(k=>localStorage.removeItem(k))}catch(_){}
    EGO=ROOT0;ANCORA=null;D=structuredClone(d);try{history.replaceState(null,'',location.pathname+location.search)}catch(_){}
    try{init()}catch(e2){const m=document.querySelector('#main');if(m)m.innerHTML='<div class="empty">Erro ao abrir a árvore: '+String(e2&&e2.message||e2).replace(/</g,'&lt;')+'</div>';console.error(e2)}
  }
  carregaFichas(APP.url,APP.cacheFichas)},   /* fichas em blocos, em segundo plano (partição dos dados 17/12) */reload:d=>reloadData(d),rerender:()=>route(),pessoas:()=>D?D.pessoas:[],by:id=>BY[id],nome:id=>BY[id]?BY[id].n:String(id),hk:id=>hk(id)};
// dados novos no servidor (o app.js vê arvore_export.versao de 10 em 10 s, BD fase 4, 07/12): recarrega só os dados,
// sem perder separador, pessoa aberta, filtros nem scroll; espera enquanto alguém está a escrever num campo
let RELOAD_T=null;
function reloadBusy(){const a=document.activeElement;
  if(a&&a.matches&&a.matches('textarea,input:not([type=checkbox]):not([type=radio]),select')&&a.closest('#main,.pmodal,#spmodal'))return true;   // a escrever
  return false}
function reloadData(d){   /* versão nova: junta primeiro as fichas dela e só depois troca os dados (sem «a carregar» a cada atualização) */
  juntaFichas(d,APP.url,APP.cacheFichas).catch(e=>console.error(e)).then(()=>reloadData0(d))}
function reloadData0(d){D0=d;clearTimeout(RELOAD_T);(function go(){if(reloadBusy()){RELOAD_T=setTimeout(go,3000);return}
  const tr=document.querySelector('.tree'),st={y:scrollY,tl:tr?tr.scrollLeft:null,tt:tr?tr.scrollTop:null,ls:$('#list')?$('#list').scrollTop:null};
  GIVEN=null;_NCF=null;LNA={a:null};
  D=structuredClone(D0);prep();if(!BY[EGO])EGO=ROOT0;if(ANCORA!==null&&!BY[ANCORA])ANCORA=null;applyEgo();renderHead();list();route();
  const rs=()=>{scrollTo(0,st.y);const t=document.querySelector('.tree');if(t&&st.tl!==null){t.scrollLeft=st.tl;t.scrollTop=st.tt}const l=$('#list');if(l&&st.ls!==null)l.scrollTop=st.ls};
  rs();requestAnimationFrame(rs);setTimeout(rs,200);if(D0.fichas&&D0.fichas.n&&!D0.fichas.ok)carregaFichas(APP.url,APP.cacheFichas)})()}
