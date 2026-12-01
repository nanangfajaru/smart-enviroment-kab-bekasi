#!/usr/bin/env bash
# Pasang profil Hermes untuk satu agent spesialis (bot Telegram & model sendiri).
#   bash hermes-agents/siapkan.sh banyu|semilir|geni|sinar|lindu
# Langkah: install profil → salin setelan bersama dari profil Koordinator → minta token bot agent (tidak ditampilkan) → aktifkan plugin.
set -euo pipefail
A="${1:-}"
case "$A" in banyu|semilir|geni|sinar|lindu) ;; *) echo "Pakai: bash hermes-agents/siapkan.sh <banyu|semilir|geni|sinar|lindu>"; exit 1;; esac
SINI="$(cd "$(dirname "$0")" && pwd)"
P="smartenv-$A"
KOOR="$HOME/.hermes/profiles/smartenv-aang/.env"
[ -f "$KOOR" ] || KOOR="$HOME/.hermes/profiles/smart-environment-bekasi/.env"   # nama profil lama
DST="$HOME/.hermes/profiles/$P/.env"

echo "== 1. Pasang profil $P"
if hermes profile list 2>/dev/null | grep -q "$P"; then
  hermes profile install "$SINI/$A" --force
else
  hermes profile install "$SINI/$A" --alias
fi

echo "== 2. Setelan bersama dari profil Koordinator (alamat website, ID petugas, grup)"
touch "$DST"; chmod 600 "$DST"
if [ -f "$KOOR" ]; then
  for K in SMARTENV_BASE_URL TELEGRAM_ALLOWED_USERS TELEGRAM_HOME_CHANNEL SIAGA_PETUGAS_IDS SIAGA_ALARM_MIN GOOGLE_API_KEY; do
    V="$(grep -E "^$K=" "$KOOR" | tail -1 || true)"
    if [ -n "$V" ]; then sed -i "/^$K=/d" "$DST"; echo "$V" >> "$DST"; echo "   $K ✓"; fi
  done
else
  echo "   (profil Koordinator belum ada; isi $DST manual)"
fi

echo "== 3. Token bot Telegram KHUSUS agent $A (dari @BotFather; tidak ditampilkan)"
read -r -s -p "   Tempel token bot $A lalu Enter (kosongkan untuk lewati): " TOK; echo
if [ -n "$TOK" ]; then sed -i "/^TELEGRAM_BOT_TOKEN=/d" "$DST"; echo "TELEGRAM_BOT_TOKEN=$TOK" >> "$DST"; echo "   TELEGRAM_BOT_TOKEN ✓"; fi
unset TOK

echo "== 4. Aktifkan plugin"
"$P" plugins enable lingkungan || true
[ "$A" = "banyu" ] && { "$P" plugins enable siaga_banjir || true; }

cat <<EOF

Selesai memasang $P. Lanjutkan:
  $P model                 # pilih model untuk agent ini
  # Bot ikut dilayani gateway host (satu untuk semua profil); tunggu ≤30 detik atau: hermes gateway restart
  $P cron list             # 1 jadwal bidang (masih pause)
  $P cron resume <nama-job>   # jadwal bidang dari daftar di atas
Uji: chat pribadi ke bot $A di Telegram.
EOF
