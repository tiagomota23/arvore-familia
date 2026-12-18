"""Margens brancas dos documentos (Tiago 18/12): calcula, para cada imagem de site/img, a zona com conteúdo
e grava-a no módulo comum arvore-render.js (bloco APARAR) — artifact e webapp usam o MESMO recorte (§34).
O recorte já não é feito no browser (no artifact o canvas não pode ler as imagens). Correr após novas imagens."""
import json, re, sys, os
from PIL import Image
IMG = os.path.expanduser('~/Projects/myheritage/Correspondências/arvore/site/img')
JS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arvore-render.js')
def zona(fp):
    im = Image.open(fp).convert('RGB'); W, H = im.size; s = min(1, 240 / max(W, H))
    w, h = max(1, round(W * s)), max(1, round(H * s)); px = im.resize((w, h), Image.BILINEAR).load()
    fun = lambda x, y: min(px[x, y]) < 232
    lin = lambda y: sum(fun(x, y) for x in range(w)) > w * .01
    col = lambda x: sum(fun(x, y) for y in range(h)) > h * .01
    y0, y1, x0, x1 = 0, h - 1, 0, w - 1
    while y0 < y1 and not lin(y0): y0 += 1
    while y1 > y0 and not lin(y1): y1 -= 1
    while x0 < x1 and not col(x0): x0 += 1
    while x1 > x0 and not col(x1): x1 -= 1
    m = .015; b = [max(0, x0 / w - m), max(0, y0 / h - m), min(1, (x1 + 1) / w + m), min(1, (y1 + 1) / h + m)]
    bw, bh = b[2] - b[0], b[3] - b[1]
    return [round(v, 4) for v in b] if bw * bh < .85 and bw > .1 and bh > .1 else None
A = {}
for f in sorted(os.listdir(IMG)):
    if not re.search(r'\.(jpe?g|png|webp)$', f, re.I): continue
    try:
        z = zona(os.path.join(IMG, f))
    except Exception as e:
        print('erro', f, e, file=sys.stderr); continue
    if z: A[f] = z
t = open(JS).read()
blk = '/*APARAR-INI (gerado por tools/aparar.py; não editar à mão)*/const APARAR=' + json.dumps(A, separators=(',', ':')) + ';/*APARAR-FIM*/'
t2 = re.sub(r'/\*APARAR-INI.*?/\*APARAR-FIM\*/', lambda m: blk, t, flags=re.S) if '/*APARAR-INI' in t else t.replace('function aparaImg(', blk + '\nfunction aparaImg(', 1)
open(JS, 'w').write(t2); print(len(A), 'imagens com margens recortadas')
