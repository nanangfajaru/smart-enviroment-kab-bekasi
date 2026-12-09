# Hermes Agent: Tim Smart Environment Kabupaten Bekasi

Tim AI Agent berbasis [Hermes Agent](https://hermes-agent.nousresearch.com) (Nous Research, open-source MIT) untuk mengelola lima bahaya lingkungan di 23 kecamatan Kabupaten Bekasi. Agent ini **bisa memakai model apa pun**, misalnya Nous Portal, OpenRouter, Anthropic, OpenAI, Gemini, Kimi, GLM, NVIDIA NIM, atau model lokal lewat Ollama/vLLM.

**Prinsip utama: website adalah pusat data.** Agent tidak memanggil BMKG, NASA, atau WAQI secara langsung. Semua data dibaca dari endpoint website (`/api/indeks`, `/api/udara`, dan seterusnya). Status dan skor sudah dihitung di server, jadi angka yang disampaikan agent sama dengan yang tampil di dashboard. Kunci API luar cukup disimpan di Vercel.

## Susunan tim

| Agent | Perintah Telegram | Toolset | Skill | Watchdog (cron) | Endpoint yang dibaca |
|---|---|---|---|---|---|
| **Koordinator (Aang)** (wajah di Telegram) | `/aang` atau chat biasa | `lingkungan_koordinator` | `lingkungan-koordinator` | tiap 30 menit: bahaya ganda & peringatan dini banjir | `/api/indeks` |
| Agent Banjir (**Banyu**) | `/banyu` (Agent Banjir) | `siaga_banjir` | `siaga-banjir-operasi` | tiap 15 menit | `/api/cuaca`, `/api/sungai`, `/api/laut`, ... |
| Agent Kualitas Udara (**Semilir**) | `/semilir` (Agent Kualitas Udara) | `lingkungan_udara` | `agent-udara` | tiap 1 jam | `/api/udara` |
| Agent Titik Api (**Geni**) | `/geni` (Agent Titik Api) | `lingkungan_titik_api` | `agent-titik-api` | tiap 30 menit | `/api/titik-api` |
| Agent Cuaca Ekstrem (**Sinar**) | `/sinar` (Agent Cuaca Ekstrem) | `lingkungan_cuaca` | `agent-cuaca-ekstrem` | tiap 30 menit | `/api/cuaca-ekstrem` |
| Agent Gempa (**Lindu**) | `/lindu` (Agent Gempa) | `lingkungan_gempa` | `agent-gempa` | tiap 5 menit | `/api/gempa` |

Bicara langsung dengan satu agent: `/semilir kualitas udara Cibitung besok?` → dijawab "🌫️ Agent Kualitas Udara (Semilir): …". Tanpa pertanyaan (`/lindu`) agent memberi ringkasan statusnya. Chat biasa dijawab Koordinator.

Jadwal Koordinator: koordinator-watchdog (30 menit), simulasi-watchdog (1 menit), laporan mingguan Senin 07.00 WIB, dan aktivitas-sinkron (10 menit). Briefing pagi/sore tidak dijadwalkan (bisa diminta kapan saja lewat chat).

### Cara tim bekerja sama
- **Peran terpisah.** Setiap watchdog menjalankan agent dengan toolset dan skill perannya sendiri. Contohnya, agent gempa hanya bisa memakai tool gempa.
- **Nol token saat aman.** Skrip watchdog membaca website tanpa AI. Model baru dibangunkan saat status naik, pulih, atau ada gempa baru, dan pesan yang sama tidak dikirim ulang.
- **Delegasi.** Untuk analisis mendalam lintas bahaya, Koordinator membagi pekerjaan ke agent spesialis secara paralel dengan `delegate_task`, lalu menyatukan hasilnya.
- **Aturan lintas agent** (dihitung di server):
  - Hujan ≥50 mm dalam 6 jam memicu peringatan dini banjir. Koordinator kemudian menjalankan `siaga_skenario`.
- **Keamanan.**
  - Siaran publik selalu meminta persetujuan manusia dan hanya bisa dikirim oleh petugas terdaftar.
  - Status yang diberikan bersifat informatif. Status resmi tetap dari BPBD dan DLH.

### Perintah cepat (tanpa AI, tanpa biaya token)
- `/lingkungan`: indeks terpadu kabupaten
- `/lingkungan setu`: semua bahaya di satu kecamatan
- `/siaga pebayuran`: detail banjir

## Pemasangan di VPS

```bash
# 1. Ambil repo dan pasang profil
git clone https://github.com/nanangfajaru/smart-enviroment-kab-bekasi.git
hermes profile install ./smart-enviroment-kab-bekasi/hermes --alias

# 2. Pilih model (bebas penyedia)
smartenv-aang model

# 3. Isi .env profil: ~/.hermes/profiles/smartenv-aang/.env
#    Paling penting: SMARTENV_BASE_URL = domain Vercel website ini

# 4. Aktifkan & cek plugin
smartenv-aang plugins enable siaga_banjir
smartenv-aang plugins enable lingkungan
smartenv-aang plugins doctor lingkungan
smartenv-aang chat          # coba: /lingkungan

# 5. Gateway host: SATU untuk semua profil (Aang + 5 agent), dijalankan dari profil default.
#    Token bot tiap profil dibaca dari .env profilnya; profil baru terdeteksi otomatis (≤30 detik).
hermes gateway install
hermes gateway start
hermes gateway status

# 6. Jadwal dari distribusi terpasang PAUSE. Tinjau lalu aktifkan yang diinginkan:
smartenv-aang cron list
for j in banjir-watchdog udara-watchdog titik-api-watchdog cuaca-watchdog gempa-watchdog \
         koordinator-watchdog simulasi-watchdog \
         koordinator-laporan-mingguan aktivitas-sinkron; do
  smartenv-aang cron resume $j
done
```

Pembaruan: `git pull` lalu `hermes profile install ./smart-enviroment-kab-bekasi/hermes --force`. Memori, sesi, riwayat, dan `.env` tidak tersentuh.

### Variabel `.env` profil

| Variabel | Fungsi |
|---|---|
| `SMARTENV_BASE_URL` | **Alamat website pusat data** (domain Vercel repo ini) |
| Kunci model | Diatur otomatis oleh `model` / `setup` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_USERS`, `TELEGRAM_HOME_CHANNEL` | Bot, pengguna yang diizinkan, dan grup petugas tujuan peringatan |
| `SIAGA_PETUGAS_IDS` | ID Telegram petugas yang boleh memverifikasi kejadian & mengirim siaran |
| `SIAGA_SIARAN_CHAT_ID` | Kanal siaran warga (opsional) |
| `SIAGA_ALARM_MIN`, `LINGKUNGAN_MIN_UDARA`, `LINGKUNGAN_MIN_TITIK_API`, `LINGKUNGAN_MIN_CUACA_EKSTREM` | Status minimum pemicu peringatan tiap agent (`waspada`/`siaga`/`awas`) |

Token **WAQI** dan **FIRMS** tidak diisi di sini, tetapi di **Vercel** (lihat README utama).

## Rapat agent (dipimpin Aang)

Telegram tidak meneruskan pesan bot ke bot lain, jadi giliran bicara diatur `scripts/rapat.py`: Aang (Koordinator) membuka dan bertanya, tiap agent menjawab dari **bot dan model profilnya sendiri** (`hermes -p smartenv-<agent> -z …`), lalu Aang menutup dengan kesimpulan dan 3 tindakan per dinas. Maksimal 10 pesan.

- Manual: `/rapat banjir Pebayuran` di bot Aang.
- Otomatis: saat **bahaya ganda** (jeda 60 menit per topik) dan saat **simulasi dari website** (menggantikan pesan ringkasan; diakhiri Cek uji).
- Agent yang belum punya profil/bot dijawab Aang atas namanya. Matikan rapat otomatis dengan `RAPAT_OTOMATIS=0` di `.env`.

## Menguji pemicu agent dengan simulasi

**Dari website (paling mudah):** pilih **Simulasi skenario** di dashboard, lalu di kotak **🤖 Picu AI Agent** masukkan PIN dan tekan **Kirim ke AI Agent**. Job `simulasi-watchdog` (tiap 1 menit) mendeteksinya, menjalankan semua watchdog dengan data skenario, dan Koordinator mengirim **satu pesan gabungan [SIMULASI]** ke grup Telegram (±1–3 menit). Tombol **Hentikan untuk agent** atau kedaluwarsa → pesan "simulasi selesai" dan alarm uji dibersihkan. Syarat di Vercel: penyimpanan **Blob** terhubung ke project dan env **`SIM_PIN`**. Job `simulasi-watchdog` harus di-*resume*.

**Dari bot:**

Website punya skenario bahaya buatan (`/api/skenario`) yang dihitung dengan rumus yang sama seperti data live. Di dashboard: pilih **Simulasi skenario** pada bar di bawah tab. Di agent:

```bash
# di Telegram (atau `smartenv-aang chat`)
/simulasi daftar                 # lihat semua skenario
/simulasi banjir-awas 30         # aktifkan 30 menit (default 30, maks 180)

# di VPS: jalankan watchdog sekarang tanpa menunggu jadwal
smartenv-aang cron run banjir-watchdog
smartenv-aang cron run koordinator-watchdog

/simulasi                        # status + daftar "yang seharusnya terjadi"
/simulasi stop                   # kembali ke data live, alarm uji dihapus
```

Selama simulasi: semua tool & watchdog membaca `?sim=` dari website, alarm disimpan terpisah (`sim:*` / `alarm_sim`) sehingga alarm nyata tidak terganggu, riwayat tidak dicatat, pesan diberi label `[SIMULASI – bukan kejadian nyata]`, dan `siaga_kirim_siaran` diblokir di kode. Simulasi mati otomatis saat kedaluwarsa.

| Skenario | Watchdog yang seharusnya bangun |
|---|---|
| `banjir-siaga`, `banjir-awas`, `rob-pesisir` | banjir-watchdog (+ koordinator bila bahaya ganda) |
| `udara-tidak-sehat`, `udara-sangat-tidak-sehat` | udara-watchdog |
| `titik-api` | titik-api-watchdog |
| `cuaca-badai`, `panas-ekstrem` | cuaca-watchdog (badai juga peringatan dini banjir di koordinator) |
| `gempa-dirasakan`, `gempa-kuat` | gempa-watchdog (sekali per aktivasi) |
| `api-asap` | titik-api-watchdog, udara-watchdog, koordinator |
| `hujan-ekstrem`, `darurat-ganda` | beberapa watchdog + koordinator |

## Isi folder

```
hermes/
├── distribution.yaml · SOUL.md (Koordinator) · config.yaml
├── plugins/siaga_banjir/      Agent Banjir: 11 tool siaga_*, /siaga, riwayat & evaluasi akurasi
├── plugins/lingkungan/        Koordinator + 5 agent: 8 tool, /lingkungan, riwayat, watchdog
├── scripts/watchdog_*.py      7 watchdog (gerbang wakeAgent)
├── skills/siaga-banjir/       SOP banjir, briefing, laporan mingguan, verifikasi laporan warga
├── skills/lingkungan/         koordinator, agent-udara, agent-titik-api, agent-cuaca-ekstrem, agent-gempa
└── cron/jobs.json             10 jadwal
```

## Pengembangan lanjutan
1. **Profil terpisah per agent + Kanban Hermes.** Agent spesialis dipasang sebagai profil sendiri, dengan model dan memori masing-masing, lalu berkoordinasi lewat papan Kanban (`kanban.db`).
2. **Sensor IoT & CCTV lewat website.** Tinggi muka air BBWS dan sensor udara murah ditambahkan sebagai endpoint baru di website, dan agent langsung bisa membacanya.
3. **Kualitas air sungai.** Bisa ditambahkan bila ada akses data ONLIMO KLHK atau DLH.
4. **Prediksi berbasis ML** dari riwayat snapshot, serta kalibrasi ambang yang diusulkan agent sebagai Pull Request.
5. **Kanal warga** lewat WhatsApp dan voice note, dengan langganan peringatan per desa.

## Status pengujian
Sudah diuji offline dengan data tiruan dan pengganti API plugin Hermes:
- 19 tool
- 7 watchdog (bangun saat ada perubahan, senyap saat sama, tidak mengulang, tetap senyap saat sumber belum aktif)
- hook dan slash command
- skor banjir di Python sama persis dengan skor di dashboard

Kompatibilitas sudah dicek terhadap kode sumber Hermes v0.23.5. Uji di Hermes sungguhan (`plugins doctor`) dan dengan data live belum dilakukan.
