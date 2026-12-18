#!/bin/bash
# Versão no ecrã de carregamento (Tiago 18/12): escreve versao.js com a versão da cache (sw.js) e o commit curto do código,
# e faz um commit «versão <hash>». Correr DEPOIS do commit do código e ANTES do push:  tools/versao.sh && git push
# (o commit do código não pode conter o próprio hash; por isso o versao.js vai num commit a seguir e mostra o hash do código.)
set -euo pipefail
cd "$(dirname "$0")/.."
CACHE=$(grep -o "arvore-v[0-9]*" sw.js | head -1)
H=$(git rev-parse --short=7 HEAD)
EM=$(date '+%d/%m/%Y %H:%M')
cat > versao.js <<JS
// Gerado por tools/versao.sh — não editar à mão. Mostra a versão no ecrã de carregamento.
window.VERSAO = { cache: '$CACHE', commit: '$H', em: '$EM' };
(function () { var e = document.getElementById('versao'); if (e) e.textContent = 'versão ' + VERSAO.cache.replace('arvore-', '') + ' · ' + VERSAO.commit; })();
JS
git add versao.js
git commit -q -m "versão $CACHE · $H

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && echo "versao.js: $CACHE · $H"
