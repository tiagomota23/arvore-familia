"""Recortes de apresentação das imagens dos assentos e documentos (Tiago/Arquiteto 18/12). CÓDIGO, sem tokens por imagem.
NÃO altera os ficheiros de imagem: grava recortes.json (img -> [x0,y0,x1,y1] em frações) e o bloco RECORTES de arvore-render.js,
que mostra a imagem recortada e remapeia as zonas. Os recortes manuais da revisão visual (revisao_visual.jsonl) têm sempre prioridade.
v2: ignora preto contínuo nas bordas e as faixas (etiquetas do arquivo, cartões do scanner) acima/abaixo da página do livro;
margem de 1,5 %. Não recorta se tirar mais de ~35 % da área ou se a confiança for baixa (lista em recortes_pendentes.txt).
Uso: tools/recortes_docs.py [--validar] [--gravar]"""
import json, os, re, sys
from PIL import Image
RAIZ = os.path.expanduser('~/Projects/myheritage/Correspondências')
IMG = os.path.join(RAIZ, 'arvore/site/img')
REV = os.path.join(RAIZ, 'work/recortes_documentos_1812/revisao_visual.jsonl')
AQUI = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(AQUI, '..', 'arvore-render.js')
MARGEM = .015; MAX_PERDA = .35

LUT = {}
def binaria(g, thr):
    return g.point(lambda v: 255 if v > thr else 0)
def linhas(b, x0=0, x1=None):
    w, h = b.size; x1 = x1 or w
    return [v / 255 for v in b.crop((x0, 0, x1, h)).resize((1, h), Image.BOX).getdata()]
def colunas(b, y0=0, y1=None):
    w, h = b.size; y1 = y1 or h
    return [v / 255 for v in b.crop((0, y0, w, y1)).resize((w, 1), Image.BOX).getdata()]

def corrida(fr, lim, folga):
    """maior corrida de posições com fração > lim, tolerando buracos de até `folga` posições; devolve (início, fim)"""
    best = (0, -1); i = 0; n = len(fr)
    while i < n:
        if fr[i] > lim:
            j = i; k = i
            while k < n and k - j <= folga:
                if fr[k] > lim: j = k
                k += 1
            if j - i > best[1] - best[0]: best = (i, j)
            i = j + 1
        else: i += 1
    return best

def extremos(fr, lim, jan):
    """primeira e última posição de `jan` posições seguidas acima de `lim` (a lombada do livro não parte a página)"""
    n = len(fr); ok = [f > lim for f in fr]
    a = next((i for i in range(n - jan + 1) if all(ok[i:i + jan])), None)
    b = next((i for i in range(n - 1, jan - 2, -1) if all(ok[i - jan + 1:i + 1])), None)
    return a, b

MIN_L = MIN_T = MIN_B = 45
ULT = .35
def media_l(g, x0, x1):
    w, h = g.size; return list(g.crop((int(w * x0), 0, int(w * x1), h)).resize((1, h), Image.BOX).getdata())
def media_c(g, y0, y1):
    w, h = g.size; return list(g.crop((0, int(h * y0), w, int(h * y1))).resize((w, 1), Image.BOX).getdata())
def degrau(v, ini, fim, sinal, k, minimo, ultimo=0):
    """posição do degrau mais forte (média de k posições depois menos antes) entre ini e fim; sinal=+1 sobe (escuro→claro), -1 desce"""
    best, pos = 0, None
    for i in range(max(k, ini), min(len(v) - k, fim)):
        d = sinal * (sum(v[i:i + k]) - sum(v[i - k:i])) / k
        if d > best: best, pos = d, i
    if ultimo and pos is not None and best >= minimo:
        # topo: o degrau da etiqueta branca é o mais forte, mas a página começa mais abaixo: último degrau com ≥ `ultimo` × o mais forte
        for i in range(max(k, ini), min(len(v) - k, fim)):
            d = sinal * (sum(v[i:i + k]) - sum(v[i - k:i])) / k
            if d >= max(minimo, ultimo * best) and i > pos: pos = i
    return (pos, best) if best >= minimo else (None, best)

def pagina(fp):
    """bbox [x0,y0,x1,y1] da página do livro (sem o preto do scanner nem as etiquetas do arquivo): degraus de luminosidade nas bordas.
    Lados: degrau escuro→claro na esquerda e claro→escuro na direita (colunas do miolo); topo: o ÚLTIMO degrau forte no terço de cima (as etiquetas ficam fora);
    fundo: degrau claro→escuro nos últimos 12 %. Sem degrau forte, a borda da imagem. Margem de 1,5 % para fora."""
    im = Image.open(fp).convert('L'); W, H = im.size; k = max(1, min(W, H) // 300)
    g = im.resize((max(1, W // k), max(1, H // k)), Image.BOX); w, h = g.size; kk = max(2, w // 80)
    cm = media_c(g, .3, .7)
    xl, _ = degrau(cm, 0, int(w * .30), +1, kk, MIN_L)
    xr, _ = degrau(cm, int(w * .70), w, -1, kk, MIN_L)
    x0 = xl if xl is not None else 0; x1 = xr if xr is not None else w
    lm = media_l(g, max(0, x0 / w + .08), min(1, x1 / w - .08)); kh = max(2, h // 80)
    yt, _ = degrau(lm, 0, int(h * .34), +1, kh, MIN_T, ULT)
    yb, _ = degrau(lm, int(h * .85), h, -1, kh, MIN_B)
    y0 = yt if yt is not None else 0; y1 = yb if yb is not None else h
    if (x1 - x0) < w * .3 or (y1 - y0) < h * .3: return None, 'sem página'
    b = [max(0, x0 / w - MARGEM), max(0, y0 / h - MARGEM), min(1, x1 / w + MARGEM), min(1, y1 / h + MARGEM)]
    return [round(v, 3) for v in b], 1.0

def fundo_escuro(fp):
    """o anel exterior da imagem (3 %) é escuro: há fundo preto do scanner para cortar"""
    g = Image.open(fp).convert('L'); g.thumbnail((200, 200)); w, h = g.size; m = max(1, round(min(w, h) * .03)); px = g.load()
    v = [px[x, y] for x in range(w) for y in (*range(m), *range(h - m, h))] + [px[x, y] for y in range(h) for x in (*range(m), *range(w - m, w))]
    return sum(v) / len(v) < 80

def rev():
    return {r['f']: r for r in map(json.loads, open(REV))}

def validar():
    R = rev(); ok = tot = 0; rows = []
    for f, r in R.items():
        esp = r['recorte'] if r['recorte'] else [0, 0, 1, 1]
        b, c = pagina(os.path.join(IMG, f))
        if b is None: b = [0, 0, 1, 1]
        e = max(abs(b[i] - esp[i]) for i in range(4)); tot += 1; ok += e <= .02
        rows.append((e, f, b, esp))
    ass = [r for r in rows if not re.match(r'(docid|CRC|LOCAL)', r[1])]
    print(f'validação (automático vs revisão visual, só assentos): {sum(r[0] <= .02 for r in ass)}/{len(ass)} = {100 * sum(r[0] <= .02 for r in ass) / len(ass):.0f} % com erro ≤ 2 % por lado')
    print(f'(todas as 60, incluindo documentos de fundo branco, que usam o recorte manual: {ok}/{tot})')
    for e, f, b, esp in sorted(rows, reverse=True)[:12]: print(f'  erro {e:.3f}  {f}  auto={b}  esperado={esp}')
    return ok / tot

def gerar():
    R = rev(); out = {}; pend = []; man = 0
    for f in sorted(os.listdir(IMG)):
        if not re.search(r'\.(jpe?g|png|webp)$', f, re.I): continue
        if f in R:
            if R[f]['recorte']: out[f] = R[f]['recorte']; man += 1
            continue
        try:
            if not fundo_escuro(os.path.join(IMG, f)): continue   # fundo claro: documentos com margem branca já têm o recorte do bloco APARAR
            b, c = pagina(os.path.join(IMG, f))
        except Exception as e: pend.append(f'{f}: erro {e}'); continue
        if b is None: pend.append(f'{f}: {c}'); continue
        area = (b[2] - b[0]) * (b[3] - b[1])
        if area >= 1 - .03: continue   # quase nada a tirar
        if area < 1 - MAX_PERDA: pend.append(f'{f}: tiraria {100 * (1 - area):.0f} % da área {b}'); continue
        out[f] = b
    return out, pend, man

if __name__ == '__main__':
    if '--validar' in sys.argv: validar()
    if '--gravar' in sys.argv:
        out, pend, man = gerar()
        json.dump(out, open(os.path.join(AQUI, '..', 'recortes.json'), 'w'), indent=0, ensure_ascii=False)
        t = open(JS).read()
        blk = '/*RECORTES-INI (gerado por tools/recortes_docs.py; não editar à mão)*/const RECORTES=' + json.dumps(out, separators=(',', ':')) + ';/*RECORTES-FIM*/'
        t = re.sub(r'/\*RECORTES-INI.*?/\*RECORTES-FIM\*/', lambda m: blk, t, flags=re.S) if '/*RECORTES-INI' in t else t.replace('/*APARAR-INI', blk + '\n/*APARAR-INI', 1)
        open(JS, 'w').write(t)
        open(os.path.join(AQUI, '..', 'recortes_pendentes.txt'), 'w').write('\n'.join(pend) + '\n')
        print(f'{len(out)} imagens recortadas ({man} manuais da revisão); {len(pend)} casos pendentes (recortes_pendentes.txt)')
