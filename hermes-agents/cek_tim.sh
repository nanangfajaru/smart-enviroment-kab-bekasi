#!/usr/bin/env bash
# Cek kesiapan tim untuk rapat: profil terpasang, token bot ada, dan bot mana yang dipakai (token TIDAK ditampilkan).
#   bash hermes-agents/cek_tim.sh
# Model dibaca dari config.yaml profil (bagian `model:` → default + provider).
model_profil() {
  awk '
    /^model:[[:space:]]*[^[:space:]]/ { sub(/^model:[[:space:]]*/, ""); gsub(/["\047]/, ""); print; found=1; exit }
    /^model:[[:space:]]*$/ { inm=1; next }
    inm && /^[^[:space:]#]/ { exit }
    inm && /^[[:space:]]+default:/ { sub(/^[[:space:]]+default:[[:space:]]*/, ""); gsub(/["\047]/, ""); d=$0 }
    inm && /^[[:space:]]+provider:/ { sub(/^[[:space:]]+provider:[[:space:]]*/, ""); gsub(/["\047]/, ""); pv=$0 }
    END { if (!found) { if (d != "") print d (pv != "" ? " (" pv ")" : ""); else print "BELUM DIPILIH" } }
  ' "$1/config.yaml" 2>/dev/null || echo "BELUM DIPILIH"
}

for a in aang banyu semilir geni sinar lindu; do
  p="$HOME/.hermes/profiles/smartenv-$a"
  if [ ! -d "$p" ]; then echo "✗ $a: profil belum terpasang"; continue; fi
  if [ "$a" != aang ] && [ ! -f "$p/peran.txt" ]; then echo "✗ $a: peran.txt tidak ada → jalankan: hermes profile install hermes-agents/$a --force"; continue; fi
  T=$(grep -E '^(export )?TELEGRAM_BOT_TOKEN=' "$p/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"' ")
  if [ -z "$T" ]; then echo "✗ $a: .env tanpa TELEGRAM_BOT_TOKEN → di rapat dijawab Aang (jalankan: bash hermes-agents/siapkan.sh $a)"; continue; fi
  U=$(curl -s "https://api.telegram.org/bot$T/getMe" | grep -o '"username":"[^"]*"' | cut -d'"' -f4)
  echo "✓ $a: bot @${U:-TOKEN-TIDAK-VALID} · model: $(model_profil "$p")"
done
