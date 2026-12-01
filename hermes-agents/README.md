# Agent spesialis dengan bot Telegram & model sendiri

Folder ini berisi paket profil Hermes untuk 5 agent spesialis. Setiap agent punya **bot Telegram sendiri**, **model sendiri**, dan **jadwal watchdog sendiri**. Koordinator tetap memakai profil `smart-environment-bekasi` (folder `hermes/`).

| Agent | Profil / perintah | Tool | Jadwal |
|---|---|---|---|
| Agent Banjir (Banyu) | `smartenv-banyu` | `siaga_*` | banjir-watchdog 15 m + simulasi-watchdog 1 m |
| Agent Kualitas Udara (Semilir) | `smartenv-semilir` | `udara_status` | udara-watchdog 1 j + simulasi-watchdog |
| Agent Titik Api (Geni) | `smartenv-geni` | `titik_api_status` | titik-api-watchdog 30 m + simulasi-watchdog |
| Agent Cuaca Ekstrem (Srengenge) | `smartenv-srengenge` | `cuaca_ekstrem_status` | cuaca-watchdog 30 m + simulasi-watchdog |
| Agent Gempa (Lindu) | `smartenv-lindu` | `gempa_terkini` | gempa-watchdog 5 m + simulasi-watchdog |
| Koordinator | `smart-environment-bekasi` | indeks, kecamatan, riwayat, sumber (+ semua untuk delegasi) | koordinator-watchdog 30 m, briefing 06.00, outlook 17.00, laporan Senin 07.00, simulasi-watchdog |

Peran profil ditentukan file `peran.txt`: plugin `lingkungan` hanya mendaftarkan tool bidang agent itu. Simulasi dari website: bot agent hanya bicara bila bidangnya terdampak; Koordinator mengirim ringkasan dan pesan "selesai".

## Pasang (di VPS)
1. Buat 5 bot di @BotFather (`/newbot`), lalu `/setprivacy` → Disable untuk tiap bot, dan masukkan semuanya ke grup petugas.
2. Ambil kode terbaru dan perbarui Koordinator:
   ```bash
   cd ~/smart-enviroment-kab-bekasi && git pull
   hermes profile install ./hermes --force
   ```
3. Pasang tiap agent (skrip menyalin setelan bersama dari Koordinator dan meminta token bot tanpa menampilkannya):
   ```bash
   bash hermes-agents/siapkan.sh banyu
   bash hermes-agents/siapkan.sh semilir
   bash hermes-agents/siapkan.sh geni
   bash hermes-agents/siapkan.sh srengenge
   bash hermes-agents/siapkan.sh lindu
   ```
4. Untuk tiap agent: `smartenv-<agent> model`, `smartenv-<agent> gateway setup` (Telegram), `gateway install`, `gateway start`, lalu `cron resume` kedua jadwalnya.
5. Di website (Vercel → Environment Variables), isi username bot agar karakter di Dunia Tim Agent membuka bot masing-masing: `TELEGRAM_BOT_BANYU`, `TELEGRAM_BOT_SEMILIR`, `TELEGRAM_BOT_GENI`, `TELEGRAM_BOT_SRENGENGE`, `TELEGRAM_BOT_LINDU` (tanpa @), lalu Redeploy.

## Memperbarui
Isi paket dibuat dari folder `hermes/` dengan `python3 hermes-agents/buat.py`. Setelah `git pull`, jalankan ulang `bash hermes-agents/siapkan.sh <agent>` (token boleh dikosongkan) untuk memperbarui profil.
