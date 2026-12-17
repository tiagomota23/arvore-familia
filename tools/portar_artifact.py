# OBSOLETO desde 17/12: a webapp e o artifact usam o mesmo módulo arvore-render.js; já não se porta código do artifact.
# Copia a árvore do artifact (site/index.html, v320+) para a webapp (arvore.js), com as adaptações da webapp.
# Substitui o bloco «tbox … treeLines» (de `function tbox(` até antes de `function setEgo(`) pelo bloco do artifact
# (de `let NPX=` até antes de `function setEgo(`) e aplica as adaptações:
#  - centro da árvore = perfil ativo (CUR), não a âncora; clicar num nome recentra; clicar no centro abre a ficha
#  - imagens privadas por APP.media (data-m), não pelo armazém do artifact (U/AM)
#  - o ⚓ que ancora é só do gestor; a caixa central tem «abrir a ficha»
#  - nomes curtos da vista compacta vêm nos dados (q.npx, exportar.py), não de nomes_proprios.json
# Uso: python3 tools/portar_artifact.py <artifact index.html> arvore.js
import sys,re
A=open(sys.argv[1]).read(); WP=sys.argv[2]; W=open(WP).read()
def rep(s,o,n,cnt=1):
    assert s.count(o)==cnt,('FALHOU',s.count(o),o[:100]); return s.replace(o,n)
def ext(src,f):
    m=re.search(r"^function "+f+r"\(.*?^\}$",src,re.S|re.M); assert m,f; return m.group(0)
# ---- bloco da árvore
a0=A.index('\nlet NPX=')+1; a1=A.index('\nfunction setEgo(')+1
w0=(W.index('\nlet NPX=') if '\nlet NPX=' in W else W.index('\nfunction tbox('))+1; w1=W.index('\nfunction setEgo(')+1
B=A[a0:a1]; wR=ext(W[w0:w1],'renderTree'); wl=wR.splitlines()
# nomes curtos: nos dados (npx), sem fetch
B=re.sub(r"^let NPX=\{\},_NCF=null;.*$","let NPX={},_NCF=null;   // webapp: os nomes curtos vêm nos dados (q.npx, exportar.py)",B,count=1,flags=re.M)
B=rep(B,"const x=NPX[String(q.id)]||(q.mh?NPX[String(q.mh)]:'');","const x=q.npx||NPX[String(q.id)]||(q.mh?NPX[String(q.mh)]:'');")
# tbox
B=rep(B,"""<img class="tft" src="${esc(U(q.ft.web))}" alt="" loading="lazy">""","""<img class="tft" data-m="${esc(q.ft.web)}" alt="" loading="lazy">""")
B=rep(B,"""${cls==='root'?'':`<button class="ta" data-anc="${esc(q.id)}">⚓ ancorar aqui</button>`}""","""${cls==='root'?`<button class="ta" data-go="${esc(q.id)}">abrir a ficha</button>`:!GESTOR?'':`<button class="ta" data-anc="${esc(q.id)}">⚓ ancorar aqui</button>`}""")
B=rep(B,""":`<button type="button" class="tba" data-anc="${esc(q.id)}" aria-label="Ancorar aqui\"""",""":!GESTOR?'':`<button type="button" class="tba" data-anc="${esc(q.id)}" aria-label="Ancorar aqui\"""")
# showSibs
B=rep(B,"function showSibs(id,tk,tin,stay,kind){","function showSibs(id,tk,tin,stay,pick,kind){")
B=rep(B,"const g=e.target.closest('[data-go]');if(g){go(g.dataset.go);return}","const g=e.target.closest('[data-go]');if(g){pick(BY[g.dataset.go]?.id);return}")
B=rep(B,"bt.classList.add('on');tin.appendChild(el);","bt.classList.add('on');tin.appendChild(el);if(window.APP&&APP.media)APP.media(el);")
# renderTree
r=ext(B,'renderTree'); r0=r
i0=next(k for k,l in enumerate(wl) if l.startswith('  // centro: o perfil ativo')); i1=next(k for k,l in enumerate(wl) if l.startswith('  const A=BY[CUR]'))
r=rep(r,"""  const A=ancA(),a=BY[A];if(!a){$('#main').innerHTML='<div class="empty">Âncora não encontrada.</div>';return}""","\n".join(wl[i0:i1+1]))
r=rep(r,"try{TREE_KIN=egoKin(A)}","try{TREE_KIN=egoKin(ancA())}")   # parentescos relativos à âncora (o centro é o perfil ativo)
r=rep(r,"Antepassados para cima, descendentes para baixo. ${A!==EGO?`<button","Antepassados para cima, descendentes para baixo. Toque num nome para o pôr no centro (passa a ser o perfil ativo); toque na pessoa do centro para abrir a ficha.${A!==EGO?` <button")
r=rep(r,":'Âncora: a pessoa base.'}",":' Âncora: a pessoa base.'}")
r=rep(r,"""<div class="tlab">Âncora${""","""<div class="tlab">Perfil ativo${""")   # só «Perfil ativo», sem «e cônjuge» (Tiago 05/12)
i=next(k for k,l in enumerate(wl) if l.startswith('  // clicar num nome muda o perfil ativo'))
r=rep(r,"  $('#main').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));","\n".join(wl[i:i+4]))
r=rep(r,"\n  tin0=$('#tin');","\n  window.APP.media($('#main'));\n  tin0=$('#tin');")   # imagens privadas antes de medir a árvore
r,n=re.subn(r"showSibs\(e\[1\],(b\.dataset\.tk|k),tin0,stay,'",r"showSibs(e[1],\1,tin0,stay,pick,'",r); assert n>=5,n
r=rep(r,"    if(id!==null&&id!==undefined)stay(id)});","    if(id!==null&&id!==undefined&&BY[id])recentra(id)});")
r=rep(r,"const r2=$('#ancreset2');if(r2)r2.onclick=()=>stay(null);","const r2=$('#ancreset2');if(r2)r2.onclick=()=>{CUR=EGO;if(GESTOR&&ANCORA!==null)setAnchor(null);else renderTree()};")
r=rep(r,"const stay=id=>{if(location.hash==='#arvore')setAnchor(id);","const stay=id=>{if(BY[id])CUR=id;if(location.hash==='#arvore')setAnchor(id);")
assert 'stay(id)' not in r and 'go(b.dataset.go)' not in r
B=rep(B,r0,r)
assert not re.search(r"(?<![A-Za-z_.$])U\(",B), 'U( do artifact'
W=W[:w0]+B+W[w1:]
# globais da árvore fora do bloco (no artifact estão junto das fichas): ficam na webapp logo antes de `function tbox(`
# bloco contíguo no artifact: de `const profCurta=` (ou `const lcCurto=`) até ao fim da linha `const cjAnoId=` (há helpers com mais de uma linha)
def gblk(S):
    st=[S.index('\n'+g)+1 for g in ('const PROF_GEN=','const profCurta=','const lcCurto=') if '\n'+g in S]
    if not st or '\nconst cjAnoId=' not in S: return None
    i=min(st); j=S.index('\nconst cjAnoId=')+1; return i,S.index('\n',j)+1
ga=gblk(A)
if ga:
    la=A[ga[0]:ga[1]]; gw=gblk(W)
    if gw: W=W[:gw[0]]+la+W[gw[1]:]
    else: W=W.replace('\nfunction tbox(','\n'+la+'function tbox(',1)
# ---- parentescos: «cônjuge do pai X» e protegidos («outros», v320)
ea=A[A.index('function egoKin('):]; ew=W[W.index('function egoKin('):]
st="  for(const p of D.pessoas){if(out.has(p.id))continue;for(const s of kCj(p.id))"
end="out.set(p.id,{pr:t,g:null,ro:1})}}\n"
ka=ea[ea.index(st):ea.index(end)+len(end)]
kw=ew[ew.index(st):ew.index('\n',ew.index(st))+1]
if end not in ew[:ew.index('\n}\n')]: W=rep(W,kw,ka)   # já portado: não duplicar
open(WP,'w').write(W); print('ok')
