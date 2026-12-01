# Smart Environment Kabupaten Bekasi

Pusat data dan dashboard realtime lima bahaya lingkungan di 23 kecamatan Kabupaten Bekasi: **banjir, titik api, kualitas udara, cuaca ekstrem, dan gempa**. Website ini juga menjadi sumber data bagi tim AI Agent (Hermes). Tugas mata kuliah Smart City, domain **Smart Environment**.

**Halaman:** `index.html` (Siaga Banjir) · `lingkungan.html` (Indeks Lingkungan Terpadu)

**Web (lama):** https://bekasi-siaga-banjir.vercel.app

## Modul Smart Environment (Indeks Lingkungan Terpadu)

Semua API luar diambil **di server Vercel**. Dashboard dan agent hanya membaca endpoint berikut. Semuanya dilayani satu fungsi `api/lingkungan.js` (lewat rewrite di `vercel.json`), supaya tetap di bawah batas 12 fungsi Vercel Hobby.

| Endpoint | Isi | Sumber (di server) | Kunci |
|---|---|---|---|
| `/api/indeks` | Status terpadu 23 kecamatan, rekap 5 bahaya, bahaya ganda, aturan lintas agent | gabungan semua modul | – |
| `/api/udara` | ISPU dari PM2.5/PM10 24 jam, prakiraan 48 jam, stasiun terukur terdekat | Open-Meteo Air Quality (CAMS) + WAQI | `WAQI_TOKEN` (opsional, untuk stasiun) |
| `/api/titik-api` | Titik api 48 jam, kecamatan, FRP, arah asap & kecamatan terdampak | NASA FIRMS (MODIS/VIIRS) + angin Open-Meteo | `FIRMS_MAP_KEY` |
| `/api/cuaca-ekstrem` | Suhu terasa, hembusan angin, hujan per jam, badai petir 24 jam ke depan | Open-Meteo Forecast | – |
| `/api/gempa` | Gempa terbaru, jarak ke Bekasi, intensitas di Bekasi | BMKG data terbuka | – |
| `/api/sumber` | Daftar situs sumber data per bahaya (penyedia, alamat situs, endpoint API) | – | – |
| `/api/skenario` | Katalog skenario simulasi (`?sim=<id>` di endpoint mana pun) | – | – |
| `/api/sim-agent` | Status simulasi untuk AI Agent (GET); aktifkan/hentikan dengan POST + PIN (`SIM_PIN`) | Vercel Blob | – |

## Agent dengan bot Telegram sendiri

Setiap agent spesialis (Banyu, Semilir, Geni, Srengenge, Lindu) bisa dipasang sebagai profil Hermes terpisah dengan bot Telegram dan model sendiri. Lihat [`hermes-agents/README.md`](hermes-agents/README.md).

## Sumber data

| Penyedia | Data | Situs |
|---|---|---|
| BMKG | Prakiraan cuaca per desa | https://data.bmkg.go.id/prakiraan-cuaca/ |
| BMKG | Peringatan dini cuaca (nowcast) | https://www.bmkg.go.id/alerts/nowcast/id |
| BMKG | Gempa terkini, M5+, dirasakan | https://data.bmkg.go.id/gempabumi/ |
| Open-Meteo | Hujan, suhu terasa, angin, petir, elevasi | https://open-meteo.com/en/docs |
| Open-Meteo / Copernicus GloFAS | Debit sungai | https://open-meteo.com/en/docs/flood-api |
| Open-Meteo / Copernicus Marine | Muka laut & pasang surut | https://open-meteo.com/en/docs/marine-weather-api |
| Open-Meteo / Copernicus CAMS | PM2.5, PM10, O₃, NO₂, CO | https://open-meteo.com/en/docs/air-quality-api |
| WAQI / aqicn.org | AQI stasiun terukur | https://aqicn.org/ |
| NASA FIRMS | Titik panas satelit MODIS & VIIRS | https://firms.modaps.eosdis.nasa.gov/map/ |
| PetaBencana.id | Laporan banjir warga (pelengkap) | https://petabencana.id/ |

Daftar yang sama tersedia sebagai JSON di `/api/sumber` dan ditampilkan di bagian "Cara status dihitung & sumber data" setiap tab.

**Memasang kunci** (Vercel → Settings → Environment Variables, lalu Redeploy):
- `WAQI_TOKEN` dari https://aqicn.org/data-platform/token
- `FIRMS_MAP_KEY` dari https://firms.modaps.eosdis.nasa.gov/api/map_key

Tanpa kunci, halaman dan agent tetap jalan. Udara memakai model CAMS saja, sedangkan titik api tampil sebagai "belum aktif".

**Aturan status:**
- Udara: ISPU Tidak Sehat = Waspada, Sangat Tidak Sehat = Siaga, Berbahaya = Awas.
- Titik api: 1 titik = Waspada; ≥3 titik atau FRP ≥20 MW = Siaga; ≥8 titik = Awas; kecamatan yang dilewati asap = Waspada.
- Cuaca ekstrem: suhu terasa ≥42/46 °C, hembusan angin ≥45/60 km/jam, hujan ≥10/20 mm/jam, badai petir.
- Gempa: berdasarkan intensitas di Bekasi atau magnitudo dan jarak.
- Status terpadu: bahaya terburuk.
- Aturan lintas agent: hujan ≥50 mm dalam 6 jam menjadi peringatan dini banjir.

Rincian lengkap ada di halaman `lingkungan.html`.

## Isi dashboard

- **Kartu indikator**: curah hujan, debit sungai, pasang laut (rob), peringatan dini, dan laporan warga, lengkap dengan nilai saat ini, cara masuk ke skor, dan sumber data live.
- **Status kabupaten dan per kecamatan** (Normal, Waspada, Siaga, Awas), dihitung otomatis dari data live.
- **Peta risiko** dengan grafik debit sungai di sampingnya, dan **tabel peringkat risiko** semua kecamatan beserta faktor penyebabnya.
- **Curah hujan per jam**: 24 jam terakhir dan 24 jam ke depan.
- **Prakiraan cuaca BMKG 2 hari** (besok dan lusa) per desa pantau, dibagi pagi 06.00, siang 12.00, dan malam 18.00.
- **Debit sungai** Citarum dan Kali Bekasi: 14 hari lalu dan 7 hari prakiraan.
- **Pasang laut (rob)** pesisir utara: tinggi muka laut per jam, 2 hari lalu dan 7 hari prakiraan, dengan batas waspada/siaga/awas.
- **Peringatan dini cuaca BMKG** dan **laporan banjir warga**.
- **Rekomendasi tindakan pemerintah daerah** yang berubah mengikuti status.
- **Simulasi tanggal**: pilih tanggal s.d. 15 hari ke depan (prakiraan) atau sejak 2019 (arsip), termasuk putar ulang banjir 1 Jan 2020, 20 Feb 2021, 4 Mar 2025, dan rob 15 Des 2024.
- **Simulasi manual**: tambah hujan, debit sungai, dan muka laut dengan slider untuk peragaan.
- **Mode monitor**: tombol layar penuh untuk monitor besar di ruang kendali. Menampilkan ringkasan status, peta, dan grafik sungai, selalu data live, dan memuat ulang otomatis setiap 2 menit. Bisa dibuka langsung lewat `?monitor=1`.

## Sumber data (semua gratis, tanpa API key)

| Sumber | Endpoint | Isi |
|---|---|---|
| BMKG | `api.bmkg.go.id/publik/prakiraan-cuaca?adm4=...` | Prakiraan cuaca 3-jaman per desa |
| BMKG | `www.bmkg.go.id/alerts/nowcast/id/rss.xml` | Peringatan dini cuaca |
| Open-Meteo | `api.open-meteo.com/v1/forecast` | Curah hujan per jam dan elevasi |
| Open-Meteo Marine (SMOC) | `marine-api.open-meteo.com/v1/marine` | Tinggi muka laut per jam (pasang surut), sejak Nov 2022 |
| Open-Meteo (GloFAS) | `flood-api.open-meteo.com/v1/flood` | Debit sungai harian |
| Open-Meteo Archive (ERA5) | `archive-api.open-meteo.com/v1/archive` | Arsip curah hujan untuk simulasi tanggal lampau |
| PetaBencana.id | `api.petabencana.id/reports` | Laporan banjir warga |

## Struktur

| File | Isi |
|---|---|
| `api/cuaca.js` | Mengambil BMKG (23 desa pantau) dan Open-Meteo |
| `api/sungai.js` | Debit sungai dari Open-Meteo Flood API |
| `api/laporan.js` | Laporan banjir PetaBencana.id, difilter untuk Bekasi |
| `api/simulasi.js` | Data hujan, sungai, dan muka laut untuk tanggal pilihan |
| `api/laut.js` | Tinggi muka laut (pasang/rob) dari Open-Meteo Marine API |
| `api/peringatan.js` | Peringatan dini BMKG, dicocokkan dengan nama kecamatan |
| `api/_lib.js` | Daftar kecamatan (kode desa BMKG, koordinat) dan titik sungai |
| `index.html`, `assets/` | Tampilan dashboard |

Endpoint `api/` berjalan sebagai Vercel Serverless Functions. Data di-cache 5–60 menit, dan halaman memuat ulang otomatis setiap 10 menit.

## Cara status dihitung

Skor per kecamatan:

- **Curah hujan** (nilai terbesar dari 24 jam lalu, prakiraan Open-Meteo, dan prakiraan BMKG): ≥20 mm +1, ≥50 mm +2, ≥100 mm +3, ≥150 mm +4.
- **Peringatan dini BMKG** untuk kecamatan tersebut: +2.
- **Laporan banjir warga**: +2 jika dalam 24 jam, +1 jika dalam 7 hari.
- **Sungai** yang melintas: debit tertinggi hari itu s.d. 3 hari ke depan dibanding persentil debit harian 2019–2026 (model GloFAS): ≥P90 +1, ≥P95 +2, ≥P99 +3. Normal (median) Citarum hilir ±239 m³/s, Kali Bekasi ±18 m³/s.
- **Pasang laut (rob)** untuk kecamatan pesisir (Muaragembong, Tarumajaya, Babelan): puncak muka laut 24 jam ke depan dibanding persentil puncak harian Nov 2022–Okt 2026: ≥P90 (1,20 m) +1, ≥P95 (1,26 m) +2, ≥P99 (1,34 m) +3. Puncak tertinggi tercatat 14–17 Des 2024 (±1,37 m), saat rob besar di pesisir utara.
- **Dataran rendah** (≤5 m) +1, hanya jika ada faktor lain.

Status: 0 = Normal, 1–2 = Waspada, 3–4 = Siaga, ≥5 = Awas.

## Tim AI Agent Hermes (model bebas)

Folder [`hermes/`](hermes/README.md) berisi tim agent untuk [Hermes Agent](https://hermes-agent.nousresearch.com) (Nous Research). Model AI-nya bebas, dan agent dipakai lewat Telegram (atau WhatsApp, Discord, CLI). Website tidak punya chat sendiri: tanya-jawab dilakukan di bot Telegram. Isinya:
- **Koordinator** sebagai wajah di Telegram
- **5 agent spesialis**: banjir, kualitas udara, titik api, cuaca ekstrem, gempa

Semua agent membaca data dari website ini. Masing-masing punya toolset, skill, dan watchdog sendiri yang tidak memakai token AI saat kondisi aman. Fitur lain:
- briefing dan laporan terjadwal
- delegasi analisis lintas bahaya
- siaran publik yang selalu meminta persetujuan petugas

Pemasangan: `hermes profile install ./hermes --alias`. Langkah lengkapnya ada di [hermes/README.md](hermes/README.md).

Dashboard ini bersifat informatif dan bukan penetapan status bencana resmi.
