#!/usr/bin/env python3
"""Ecrãs de arranque do iPhone (apple-touch-startup-image), claro e escuro: fundo da app + ícone ao centro.
Gera icons/splash-<L>x<A>[-escuro].png e imprime as <link> para o index.html. Correr da raiz do repositório:
    python3 tools/splash.py        (precisa de Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

# (largura, altura) em px físicos, largura/altura CSS = px / dpr
ECRAS = [
    (1320, 2868, 3),  # 16 Pro Max, 17 Pro Max
    (1206, 2622, 3),  # 16 Pro, 17, 17 Pro
    (1260, 2736, 3),  # Air
    (1290, 2796, 3),  # 14 Pro Max, 15 Plus/Pro Max, 16 Plus
    (1179, 2556, 3),  # 14 Pro, 15, 15 Pro, 16
    (1284, 2778, 3),  # 12/13 Pro Max, 14 Plus
    (1170, 2532, 3),  # 12, 13, 14, 12/13 Pro, 16e
    (1125, 2436, 3),  # X, XS, 11 Pro, 12/13 mini
    (1242, 2688, 3),  # XS Max, 11 Pro Max
    (828, 1792, 2),   # XR, 11
    (1242, 2208, 3),  # 6+/7+/8 Plus
    (750, 1334, 2),   # SE 2.ª/3.ª, 6/7/8
]
TEMAS = {'': '#f3f5f4', '-escuro': '#111715'}   # --bg de arvore-render.css (claro / escuro); manifest background_color = claro

raiz = Path(__file__).resolve().parent.parent
icone = Image.open(raiz / 'icons/icon-512.png').convert('RGBA')
links = []
for w, h, dpr in ECRAS:
    lado = round(w * 0.30)                       # ícone com 30 % da largura, cantos arredondados como no ecrã principal
    ic = icone.resize((lado * 4, lado * 4), Image.LANCZOS)
    m = Image.new('L', ic.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, ic.width - 1, ic.height - 1), radius=round(ic.width * 0.225), fill=255)
    ic.putalpha(m)
    ic = ic.resize((lado, lado), Image.LANCZOS)
    for suf, cor in TEMAS.items():
        im = Image.new('RGBA', (w, h), cor)
        im.alpha_composite(ic, ((w - lado) // 2, (h - lado) // 2))
        im = im.convert('RGB').quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        nome = f'icons/splash-{w}x{h}{suf}.png'
        im.save(raiz / nome, optimize=True)
        esquema = ' and (prefers-color-scheme: dark)' if suf else ' and (prefers-color-scheme: light)'
        links.append(f'<link rel="apple-touch-startup-image" media="(device-width: {w // dpr}px) and (device-height: {h // dpr}px) and (-webkit-device-pixel-ratio: {dpr}) and (orientation: portrait){esquema}" href="{nome}">')
print('\n'.join(links))
