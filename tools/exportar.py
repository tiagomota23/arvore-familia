#!/usr/bin/env python3
"""Exporta a árvore de referência para a webapp (só lê; não altera nada na árvore).

Lê   <arvore>/site/data.json  (gerado por build.py, na sessão «Árvore de referência»)
     <arvore>/site/img/        (imagens dos assentos e fotos)
Gera export/familia.json  — a árvore e os factos aceites, sem o trabalho interno (estados do MyHeritage, filas,
                            decisões, origens, correspondências, pessoas apagadas)
     export/gestor.json   — igual à «familia» desde 08/12: a webapp é só visualizador, as decisões ficam
                            no artifact (Tiago). Mantém-se a linha para não mexer no RLS nem no app.js.
     export/img/            (cópia das imagens referidas, para o modo de demonstração)
Com --enviar: grava as duas camadas na tabela arvore_export e envia as imagens novas para o bucket
privado «arvore» do Supabase. Precisa da chave service_role, que nunca fica em ficheiros:
     SUPABASE_SERVICE_ROLE_KEY no ambiente, ou no Porta-chaves do macOS:
     security add-generic-password -a "$USER" -s arvore-familia-service-role -w   (o Tiago cola a chave)
Uso: python3 tools/exportar.py [--arvore PASTA] [--enviar]
"""
import unicodedata, argparse, base64, gzip, hashlib, shutil, json, os, re, subprocess, sys, urllib.request, urllib.error, urllib.parse
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARVORE = Path.home() / 'Projects/myheritage/Correspondências/arvore'

# ---------- camada «familia»
FACTO_OK = ('tipo', 'data', 'local', 'valor', 'morada', 'padrinhos', 'celebrante', 'testemunhas', 'causa', 'cotas', 'imagens_assento', 'desc', 'fontes', 'fl', 'cit', 'fx', 'ok_assento', 'item_id')
FACTO_FORA = {'por_validar', 'por_decidir', 'rejeitado', 'substituida'}  # ainda não aceites ou já anulados

def factos(L):
    # oficial: a mesma regra que dá o verde no build (f.ok_assento, «Confirmado por assento»); serve o bloqueio das contribuições (Tiago 13/12)
    return [{**{k: f[k] for k in FACTO_OK if f.get(k) not in (None, '', [])}, **({'oficial': True} if f.get('ok_assento') else {})} for f in L or []
            if f.get('estado_mh') not in FACTO_FORA and not f.get('apagar')]

ANO_VIVO = 1916   # viva = sem Morte nem Sepultamento e nascida há menos de 110 anos (Tiago 13/12; não há regra vivo/falecido no build)
def _ano(t):
    m = re.search(r'\b(\d{4})\b', str(t or '')); return int(m.group(1)) if m else None
def _busca(p):
    t = ' '.join(x for x in [p.get('n'), p.get('np'), p.get('ns')] + [v.get('v') for v in p.get('nv') or []] if x)
    return unicodedata.normalize('NFD', t).encode('ascii', 'ignore').decode().lower()

_PT = {'de', 'da', 'do', 'das', 'dos', 'e', 'd'}
def _wd(s):
    t = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return [x for x in re.split(r'[^a-z0-9]+', t) if x]
def _tk(s): return [x for x in _wd(s) if len(x) > 2 and x not in _PT]
def _mal(b, c):
    B, C = _wd(b), _wd(c); k = 0
    while k < len(B) and k < len(C) and B[k] == C[k]: k += 1
    return 0 < k < len(C) and k < len(B) and C[k - 1] in _PT
def nome_pub(p, BY):
    """nome principal mostrado (Tiago 18/12): o nome de casada REGISTADO na base (nv «casada») só se contém QUALQUER apelido do marido que ela
    não tinha (prova de adoção), sem partículas nem apelidos de 1-2 letras; nunca se constrói; nomes mal formados do GEDCOM não se aceitam;
    senão o nome de base. Igual à regra do módulo arvore-render.js"""
    if p.get('s') != 'F': return p.get('n')
    base, sp = set(_tk(p.get('n'))), []
    for i in [m.get('c') for m in p.get('fm') or []] + list(p.get('cj') or []):
        if i is not None and i in BY and i not in sp: sp.append(i)
    for v in p.get('nv') or []:
        if v.get('t') != 'casada' or not str(v.get('v') or '').strip() or _mal(p.get('n'), v['v']): continue
        tv = set(_tk(v['v']))
        for i in sp:
            if any(h in tv and h not in base for h in _tk(BY[i].get('n'))): return v['v'].strip()
    return p.get('n')

def relacoes(fam):
    """arvore_rel no Supabase: pais, cônjuges, filhos e irmãos de cada pessoa (âmbito das contribuições) e, para o diálogo inicial
    de associação, o nome, as datas, os pais e «vivo» — o servidor filtra a partir daqui"""
    S = lambda L: [str(x) for x in L or []]
    BY = {p['id']: p for p in fam['pessoas']}
    morta = lambda p: bool(p.get('nm')) or any(f.get('tipo') in ('Morte', 'Sepultamento', 'Óbito') for f in p.get('f') or [])
    def ano(p):   # ano de nascimento; sem ele, estimado pelo parente mais próximo com data (pais +25, filhos −25, cônjuge ±0)
        a = _ano(p.get('nb')) or next((_ano(f.get('data')) for f in p.get('f') or [] if f.get('tipo') in ('Nascimento', 'Batizado', 'Batismo') and _ano(f.get('data'))), None)
        if a: return a
        for L, d in ((p.get('pa'), 25), (p.get('fl'), -25), ([m.get('c') for m in p.get('fm') or []] + list(p.get('cj') or []), 0)):
            v = [_ano(BY[i].get('nb')) for i in L or [] if i in BY and _ano(BY[i].get('nb'))]
            if v: return round(sum(v) / len(v)) + d
        return None
    def nasc(p):   # aniversários (Tiago 18/12): dia/mês/ano só de uma data de nascimento EXATA dd/mm/aaaa (sem «c.», «ant.», …)
        for f in p.get('f') or []:
            if f.get('tipo') == 'Nascimento':
                m = re.fullmatch(r'\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*', str(f.get('data') or ''))
                if m and 1 <= int(m[1]) <= 31 and 1 <= int(m[2]) <= 12: return int(m[1]), int(m[2]), int(m[3])
        return None, None, None
    out = []
    for p in fam['pessoas']:
        a = ano(p); nb, nm = p.get('nb') or '', p.get('nm') or ''
        out.append({'pessoa_id': str(p['id']), 'pa': S(p.get('pa')), 'cj': sorted(set(S(p.get('cj')) + [str(m['c']) for m in p.get('fm') or [] if m.get('c')])),
                    'fl': S(p.get('fl')), 'ir': S(p.get('ir')), 'nome': nome_pub(p, BY), 'busca': _busca(p) + ' ' + str(p['id']),
                    'datas': f'{nb} – {nm}' if nb and nm else f'n. {nb}' if nb else f'† {nm}' if nm else '',
                    'pais': ' e '.join(nome_pub(BY[i], BY) for i in p.get('pa') or [] if i in BY), 'vivo': bool(a and a >= ANO_VIVO and not morta(p)),
                    **dict(zip(('nasc_dia', 'nasc_mes', 'nasc_ano'), nasc(p) if a and a >= ANO_VIVO and not morta(p) else (None, None, None)))})
    return out

def familia(d):
    vivos = {p['id'] for p in d['pessoas'] if not p.get('del')}
    ok = lambda L: [i for i in (L or []) if i in vivos]
    P = []
    for p in d['pessoas']:
        if p['id'] not in vivos:
            continue
        q = {k: p.get(k) for k in ('id', 'n', 's', 'nb', 'nm', 'gv', 'sn', 'np', 'npg', 'ns', 'pr', 'pt', 'g', 'ga', 'an', 'c', 'r', 'src', 'lk', 'flp', 'mh_id', 'wc', 'dr', 'fo', 'ok_assento', 'ok_ref', 'ok_pais', 'prova_pais', 'nob_ref', 'nob_pais')}
        q['cf'] = [{k: c.get(k) for k in ('f', 'p', 'a', 'b', 'g')} for c in p.get('cf') or []]   # «Confirmado por N assentos» (Arquiteto 26/11)
        q.update(e='', o='', cnt={}, cr={}, cri=[], q=[], ex=[], h=[], ni=[], fi=[], gd=[], ge='', im=[], del_=None, sl=0, nc=p.get('nc', False), cd=False, pc=False)
        q['del'] = q.pop('del_')
        q['nv'] = [{k: x.get(k) for k in ('v', 't', 'ox') if x.get(k) is not None} for x in p.get('nv') or []]   # ox: nome «anterior» errado, fora das caixas (v397)
        q['f'] = factos(p.get('f'))
        q['fm'] = [{'c': m['c'], 'f': factos(m.get('f')), 'ok_assento': m.get('ok_assento')} for m in p.get('fm') or [] if m.get('c') in vivos or m.get('c') is None]
        q['pa'], q['cj'], q['fl'], q['ir'] = ok(p.get('pa')), ok(p.get('cj')), ok(p.get('fl')), ok(p.get('ir'))
        q['ln'] = [x for x in p.get('ln') or [] if x[0] in vivos]
        q['ro'] = [{'id': r['id'], 'rel': r.get('rel')} for r in p.get('ro') or [] if r.get('id') in vivos]   # «outros» (protegidos), artifact v320
        if p.get('npx'):
            q['npx'] = p['npx']   # nome curto da vista compacta (nomes_proprios.json)
        if p.get('pp'):
            q['pp'] = p['pp']   # profissão principal generalizada (prof_principal.json; «-» = não mostrar), artifact pp 05/12
        # só as decisões que mudam o que se mostra: «notável» e prefixo do nome (aprovadas)
        q['dc'] = [{'campo': x.get('campo'), 'decisao': 'aprovado', 'valor_novo': x.get('valor_novo'), 'estado_mh': 'no_mh'}
                   for x in p.get('dc') or [] if x.get('decisao') == 'aprovado' and x.get('estado_mh') != 'substituida'
                   and not x.get('substituida_por') and not x.get('anulada_por')
                   and re.match(r'(?i)^\s*(not[aá]vel|prefixo|pais \(confirma)', str(x.get('campo') or ''))]   # + «Pais (confirmação)» para a prova da filiação (13/12)
        q['nt'] = [{'k': x.get('k'), 't': x.get('t')} for x in p.get('nt') or [] if x.get('s') not in FACTO_FORA]
        # D0663: imagens do AUC sem autorização — «noimg» + «cit». Até o arvore.js saber mostrar a transcrição sem imagem, ficam de fora (MOSTRA_SEM_IMG).
        q['ig'] = [{k: x[k] for k in ('f', 'what', 'titulo', 'trans', 'box', 'boxes', 'fact', 'facto', 'excerto', 'trecho', 'neg', 'nx', 'noimg', 'cit', 'papel', 'auto') if k in x} for x in p.get('ig') or []
                   if MOSTRA_SEM_IMG or not x.get('noimg')]
        ft = p.get('ft') or {}
        q['ft'] = {k: ft[k] for k in ('fonte', 'url_pagina', 'licenca', 'autor', 'web') if ft.get(k)} if ft.get('web') else {}
        P.append(q)
    r = d['resumo']
    return {'snap': {'ts': d.get('snap', {}).get('ts', '')}, 'resumo': {'gerado': r.get('gerado'), 'pessoas': len(P), 'familias': r.get('familias'), 'dados': {}, 'dados_total': 0, 'correspondencias': {}},
            'pessoas': P, 'apagados': [], 'filas': {'por_decidir': [], 'por_validar': []}, 'pend': {}, 'npend': 0, 'pacao': {}, 'gdec': []}

SEM_IMG_PREF = ()   # D0677 (20/11) substitui a D0663: as imagens do AUC publicam-se (uso pessoal); prefixos a não enviar, se voltar a ser preciso
MOSTRA_SEM_IMG = True           # o arvore.js mostra a transcrição das entradas «noimg» (com «cit»)

def imagens(d):
    out = set()
    for p in d['pessoas']:
        for x in p.get('ig') or []:
            if x.get('noimg') or x['f'].startswith(SEM_IMG_PREF): continue
            out.add('img/' + x['f'])
        w = (p.get('ft') or {}).get('web')
        if w:
            out.add(w)
        for c in p.get('fo') or []:   # fotos das pessoas (fotos.json, 20/12)
            if c.get('img'):
                out.add('img/' + c['img'])
        for c in p.get('wc') or []:   # capturas de ecrã das fontes que são sites (web.json, Tiago 05/12)
            if c.get('img'):
                out.add('img/' + c['img'])
            for o in (c.get('fx') or {}).values():   # realce por facto com imagem própria (Tiago 13/12)
                if o.get('img'):
                    out.add('img/' + o['img'])
        # imagens das fontes por facto que não estão em ig (ex.: documentos de identificação tapados, docid_*; §19, 30/11)
        for f in (p.get('f') or []) + [g for m in p.get('fm') or [] for g in m.get('f') or []]:
            for x in f.get('fx') or []:
                if x.get('img') and not x['img'].startswith(SEM_IMG_PREF):
                    out.add('img/' + x['img'])
    return sorted(out)

# ---------- envio para o Supabase
def chave():
    k = os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if k:
        return k
    try:
        return subprocess.run(['security', 'find-generic-password', '-s', 'arvore-familia-service-role', '-w'], capture_output=True, text=True, check=True).stdout.strip()
    except Exception:
        sys.exit('Falta a chave service_role (SUPABASE_SERVICE_ROLE_KEY ou Porta-chaves «arvore-familia-service-role").')

def url_supabase():
    m = re.search(r"SUPABASE_URL:\s*'([^']+)'", (RAIZ / 'config.js').read_text())
    if not m or 'COLOCAR' in m.group(1):
        sys.exit('config.js ainda não tem o SUPABASE_URL do projeto.')
    return m.group(1).rstrip('/')

def pedido(metodo, url, k, corpo=None, tipo='application/json', extra=None):
    h = {'apikey': k, 'Authorization': 'Bearer ' + k, 'Content-Type': tipo, **(extra or {})}
    req = urllib.request.Request(url, data=corpo, method=metodo, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            t = r.read()
            return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        sys.exit(f'{metodo} {url.split("?")[0]} → {e.code}: {e.read()[:300].decode(errors="replace")}')

FICHAS_MARGEM = 15 * 60   # s: blocos de versões anteriores ficam este tempo (página aberta que ainda os esteja a descarregar)
def limpa_fichas(sb, k, atuais, margem=FICHAS_MARGEM):
    """Apaga do bucket «arvore» os blocos fichas/… que a versão atual não usa e têm mais de `margem` segundos (Tiago 17/12).
    Os blocos são derivados (refazem-se a cada exportação): apagar não perde dados."""
    import datetime as _dt
    lista = lambda pre: pedido('POST', f'{sb}/storage/v1/object/list/arvore', k,
                               json.dumps({'prefix': pre, 'limit': 10000, 'offset': 0}).encode()) or []
    agora, velhos = _dt.datetime.now(_dt.timezone.utc), []
    pend = ['fichas']
    while pend:
        pre = pend.pop()
        for x in lista(pre):
            caminho = f"{pre}/{x['name']}"
            if not x.get('id'):          # pasta (ex.: fichas/<ver>/ do formato de 17/12 15:53)
                pend.append(caminho); continue
            idade = (agora - _dt.datetime.fromisoformat(x['created_at'].replace('Z', '+00:00'))).total_seconds()
            if caminho not in atuais and idade > margem:
                velhos.append(caminho)
    for i in range(0, len(velhos), 100):
        pedido('DELETE', f'{sb}/storage/v1/object/arvore', k, json.dumps({'prefixes': velhos[i:i + 100]}).encode())
    return len(velhos)

def por_enviar(paths, img_dir, existe):
    """Imagens a enviar: as que faltam no bucket e as refeitas com o mesmo nome. «existe»: caminho → (tamanho, eTag) da lista do bucket.
    Compara o conteúdo (o eTag de um envio simples é o md5), não só o tamanho: uma correção com o mesmo tamanho não seguia (29/12).
    eTag que não seja um md5 (envio por partes) → só o tamanho."""
    out = []
    for p in paths:
        f = img_dir / p[4:]
        if not f.is_file():
            continue
        if p not in existe:
            out.append(p)
            continue
        tam, tag = existe[p]
        if tam is not None and tam != f.stat().st_size:
            out.append(p)
        elif re.fullmatch(r'[0-9a-f]{32}', tag) and tag != hashlib.md5(f.read_bytes()).hexdigest():
            out.append(p)
    return out

def enviar(camadas, img_dir, paths, fichas=None, R=None):
    sb, k = url_supabase(), chave()
    # fichas ANTES da camada: quando a webapp vê a versão nova, os blocos dessa versão já lá estão
    for p_, b_ in (fichas or {}).items():
        pedido('POST', f'{sb}/storage/v1/object/arvore/{urllib.parse.quote(p_)}', k, b_, 'application/gzip', {'x-upsert': 'true'})
    if fichas:
        print(f'fichas: {len(fichas)} blocos enviados')
    for nome, dados in camadas.items():
        corpo = json.dumps(dados, ensure_ascii=False, separators=(',', ':')).encode()
        ver = hashlib.sha256(corpo).hexdigest()[:16]
        # «dados» vai comprimido (string "gz:" + base64 de gzip): o jsonb de 8 MB dava statement timeout 57014; o app.js descomprime
        gz = 'gz:' + base64.b64encode(gzip.compress(corpo, 6, mtime=0)).decode()
        linha = json.dumps({'camada': nome, 'versao': ver, 'gerado': dados['resumo'].get('gerado'), 'dados': gz}, separators=(',', ':')).encode()
        pedido('POST', f'{sb}/rest/v1/arvore_export?on_conflict=camada', k, linha, extra={'Prefer': 'resolution=merge-duplicates,return=minimal'})
        print(f'camada {nome}: {len(corpo)/1e6:.1f} MB ({len(gz)/1e6:.1f} MB comprimida), versão {ver}')
    # relações (âmbito das contribuições): upsert com a versão desta exportação e apaga as pessoas que já não existem
    R = R if R is not None else relacoes(camadas['familia']); rv = hashlib.sha256(json.dumps(R, sort_keys=True).encode()).hexdigest()[:16]
    for i in range(0, len(R), 1000):
        pedido('POST', f'{sb}/rest/v1/arvore_rel?on_conflict=pessoa_id', k, json.dumps([{**r, 'versao': rv} for r in R[i:i + 1000]]).encode(), extra={'Prefer': 'resolution=merge-duplicates,return=minimal'})
    pedido('DELETE', f'{sb}/rest/v1/arvore_rel?versao=neq.{rv}', k, extra={'Prefer': 'return=minimal'})
    print(f'arvore_rel: {len(R)} pessoas (versão {rv})')
    # blocos das versões anteriores: só depois de a camada nova estar lá (Tiago 17/12)
    if fichas:
        print(f'fichas: {limpa_fichas(sb, k, set(fichas))} blocos antigos apagados')
    # imagens: envia só as que faltam (lista do bucket por pasta)
    existe = {}   # caminho → (tamanho, eTag) no bucket
    for pasta in sorted({p.rsplit('/', 1)[0] for p in paths}):
        off = 0
        while True:
            L = pedido('POST', f'{sb}/storage/v1/object/list/arvore', k, json.dumps({'prefix': pasta, 'limit': 1000, 'offset': off}).encode()) or []
            for x in L:
                md = x.get('metadata') or {}
                existe[f'{pasta}/{x["name"]}'] = (md.get('size'), str(md.get('eTag') or '').strip('"'))
            if len(L) < 1000:
                break
            off += 1000
    novas = por_enviar(paths, img_dir, existe)
    for i, p in enumerate(novas, 1):
        f = img_dir / p[4:]
        tipo = 'image/png' if f.suffix.lower() == '.png' else 'image/jpeg'
        pedido('POST', f'{sb}/storage/v1/object/arvore/{urllib.parse.quote(p)}', k, f.read_bytes(), tipo, {'x-upsert': 'true'})
        print(f'  imagem {i}/{len(novas)}: {p}')
    print(f'imagens: {len(novas)} novas ou alteradas (conteúdo), {len(paths) - len(novas)} já lá estavam')

def hidrata_trans(d, site):
    """Transcrições separadas (Árvore 29/11): data.json tem ig[].tid e site/trans.json = {tid: texto}. Repõe ig[].trans para a webapp não mudar."""
    tj = site / 'trans.json'
    if not tj.exists():
        return
    TR = json.loads(tj.read_text())
    n = falta = 0
    for p in d['pessoas']:
        for e in p.get('ig') or []:
            t = e.get('tid')
            if t and not e.get('trans'):
                if t in TR:
                    e['trans'] = TR[t]; n += 1
                else:
                    falta += 1
    print(f'trans.json: {n} transcrições repostas' + (f', {falta} tid sem texto' if falta else ''))
    if falta:
        sys.exit('trans.json incompleto: há tid sem texto (não envio para não perder transcrições).')

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--arvore', type=Path, default=ARVORE)
    ap.add_argument('--enviar', action='store_true')
    a = ap.parse_args()
    site = a.arvore / 'site'
    d = json.loads((site / 'data.json').read_text())
    hidrata_trans(d, site)
    # fontes do perfil (src) e nota/fonte das decisões (dc[i]) estão em det.json desde 05/12 (p.dk=1): repõem-se aqui, como o hidrataDet do artifact
    dj = site / 'det.json'
    if dj.exists():
        DET = json.loads(dj.read_text()); n_det = 0
        for p in d['pessoas']:
            e_ = DET.get(str(p['id']))
            if not e_:
                continue
            n_det += 1
            if e_.get('s') and not p.get('src'):
                p['src'] = e_['s']
            for i, v in (e_.get('d') or {}).items():
                if int(i) < len(p.get('dc') or []):
                    p['dc'][int(i)].update(v)
        print(f'det.json: {n_det} pessoas com fontes/notas repostas')
    # mh_id das pessoas novo:* já criadas no MH: o build grava-o em pessoas.jsonl mas não no data.json (Arquiteto 26/11)
    pj = a.arvore / 'pessoas.jsonl'
    if pj.exists():
        mh = {}
        for l in pj.open(encoding='utf-8'):
            o_ = json.loads(l)
            if o_.get('mh_id'):
                mh[o_['id']] = o_['mh_id']
        n_mh = 0
        for p in d['pessoas']:
            if p['id'] in mh and not p.get('mh_id'):
                p['mh_id'] = mh[p['id']]; n_mh += 1
        print(f'mh_id: {n_mh} pessoas novo:* com id real no MyHeritage')
    # nome curto das caixas fechadas da vista compacta: exceções em nomes_proprios.json (id da pessoa ou id do MH)
    npf = a.arvore / 'nomes_proprios.json'
    if npf.exists():
        NP = {k: v for k, v in json.loads(npf.read_text()).items() if not k.startswith('_')}
        n_np = 0
        for p in d['pessoas']:
            v = NP.get(str(p['id'])) or (NP.get(str(p['mh_id'])) if p.get('mh_id') else None)
            if v:
                p['npx'] = v; n_np += 1
        print(f'npx: {n_np} nomes curtos (nomes_proprios.json)')
    # capturas de ecrã das fontes que são sites (web.json: pessoa → capturas; imagens em img/web/), pedido do Tiago 05/12
    wj = site / 'web.json'
    if wj.exists():
        WJ = json.loads(wj.read_text()); n_wc = 0
        for p in d['pessoas']:
            L = WJ.get(str(p['id']))
            if L:
                p['wc'] = L; n_wc += len(L)
        print(f'web.json: {n_wc} capturas de sites')
    # fotos das pessoas (fotos.json: pessoa → [{img, ano, data, box}]; até duas por ano; Tiago 20/12: vivos permitidos nas duas páginas)
    fj = site / 'fotos.json'
    if fj.exists():
        FJ = json.loads(fj.read_text()); n_fo = 0
        for p in d['pessoas']:
            L = FJ.get(str(p['id']))
            if L:
                p['fo'] = L; n_fo += len(L)
        print(f'fotos.json: {n_fo} fotos')
    # registo de documentos (documentos.json: pessoa → {t: {imagem: título completo}, abs: [fontes do perfil que são esse documento]}), Tiago 18/12
    dr = site / 'documentos.json'
    if dr.exists():
        DR = json.loads(dr.read_text()); n_dr = 0
        for p in d['pessoas']:
            r = DR.get(str(p['id']))
            if r:
                p['dr'] = r; n_dr += 1
        print(f'documentos.json: {n_dr} pessoas')
    fam = familia(d)
    REL = relacoes(fam)   # antes da partição: lê os factos (f)
    paths = imagens(fam)   # antes da partição: as imagens referidas estão nas chaves da ficha
    # partição dos dados (Tiago 17/12, R5): camada = núcleo leve; fichas em blocos no bucket «arvore», em fichas/<ver>/bNN.json
    # (mesmas regras que Correspondências/work/paginas/partir.py, que é a especificação; a webapp junta-as em segundo plano)
    sys.path.insert(0, str(Path.home() / 'Projects/myheritage/Correspondências/work/paginas'))
    import partir as PT
    blocos = PT.partir(fam, 100)
    fichas = {}
    for b, o in sorted(blocos.items()):   # nome com o hash do conteúdo: bloco igual = mesmo nome = não se descarrega outra vez
        raw = json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode()
        fichas[f'fichas/b{b:02d}-{hashlib.sha256(raw).hexdigest()[:10]}.json.gz'] = gzip.compress(raw, 6, mtime=0)
    fam['fichas'].update({'b': list(fichas), 'gz': True})
    camadas = {'gestor': fam, 'familia': fam}
    out = RAIZ / 'export'
    out.mkdir(exist_ok=True)
    for nome, dados in camadas.items():
        (out / f'{nome}.json').write_text(json.dumps(dados, ensure_ascii=False, separators=(',', ':')))
    shutil.rmtree(out / 'fichas', ignore_errors=True)
    for p_, b_ in fichas.items():
        (out / p_).parent.mkdir(parents=True, exist_ok=True); (out / p_).write_bytes(b_)
    print(f'partição: núcleo {len(json.dumps(fam, ensure_ascii=False))/1e6:.1f} MB + {len(fichas)} blocos gzip ({sum(map(len, fichas.values()))/1e6:.1f} MB)')
    # cópia das imagens referidas (para o modo de demonstração; export/ está fora do git)
    for p in paths:
        src, dst = site / 'img' / p[4:], out / p
        if src.is_file() and (not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime):
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    print(f"{d['resumo']['gerado']}: {len(d['pessoas'])} pessoas (família: {len(camadas['familia']['pessoas'])}), {len(paths)} imagens referidas")
    if a.enviar:
        enviar(camadas, site / 'img', paths, fichas, REL)

if __name__ == '__main__':
    main()
