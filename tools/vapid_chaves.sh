#!/bin/bash
# Avisos Web Push: gera um par de chaves VAPID (P-256) e grava-o nos segredos do Supabase SEM o mostrar nem o escrever em disco.
# Só a chave PÚBLICA vai para config.js (é pública: o browser precisa dela para subscrever).
# Uso:  tools/vapid_chaves.sh 'mailto:<email do gestor>'      (ou um URL https:// da app como VAPID_SUBJECT)
# Correr UMA vez (gerar de novo invalida as subscrições existentes: o gestor volta a carregar em «Ativar avisos»).
set -euo pipefail
cd "$(dirname "$0")/.."
SUBJ="${1:-}"
[[ "$SUBJ" =~ ^(mailto:|https://) ]] || { echo "uso: $0 'mailto:…' | 'https://…'" >&2; exit 1; }
REF="${SUPABASE_PROJECT_REF:-khuybebmdnzttexjdngf}"
umask 077
# chave EC P-256 em DER (SEC1, 121 bytes): privada = bytes 7..38; pública (não comprimida, 0x04‖X‖Y) = últimos 65
HEX=$(openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null | openssl ec -outform DER 2>/dev/null | xxd -p | tr -d '\n')
[ "${#HEX}" -eq 242 ] && [ "${HEX:0:14}" = "30770201010420" ] && [ "${HEX:112:2}" = "04" ] || { echo "formato DER inesperado; nada foi gravado" >&2; exit 1; }
b64u() { xxd -r -p | base64 | tr -d '\n=' | tr '+/' '-_'; }
PRIV=$(printf %s "${HEX:14:64}" | b64u)
PUB=$(printf %s "${HEX:112:130}" | b64u)
HEX=
[ "${#PRIV}" -eq 43 ] && [ "${#PUB}" -eq 87 ] || { echo "tamanhos inesperados; nada foi gravado" >&2; exit 1; }
# segredos por ficheiro virtual (process substitution): não aparecem na linha de comando nem ficam em disco
supabase secrets set --yes --remote="$REF" --env-file <(printf 'VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\nVAPID_SUBJECT=%s\n' "$PUB" "$PRIV" "$SUBJ")
PRIV=
# config.js: só a pública (substitui o valor que lá estiver)
sed -i '' -E "s|VAPID_PUBLIC_KEY: '[^']*'|VAPID_PUBLIC_KEY: '$PUB'|" config.js
grep -q "VAPID_PUBLIC_KEY: '$PUB'" config.js && echo "ok: segredos VAPID_* gravados no Supabase ($REF); chave pública escrita em config.js"
