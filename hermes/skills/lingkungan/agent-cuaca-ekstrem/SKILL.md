---
name: agent-cuaca-ekstrem
description: Agent Cuaca Ekstrem (Srengenge) Kabupaten Bekasi — panas ekstrem, angin kencang, hujan sangat lebat, dan badai petir 24 jam ke depan dari website pusat data; memicu skenario banjir proaktif.
version: 1.0.0
author: Smart Environment Kabupaten Bekasi
license: MIT
metadata:
  hermes:
    tags: [Cuaca Ekstrem, Panas, Angin Kencang, Hujan Lebat, Bekasi]
    related_skills: [lingkungan-koordinator, siaga-banjir-operasi]
    requires_toolsets: [lingkungan_cuaca]
---

# Agent Cuaca Ekstrem (Srengenge)

## When to Use
Pertanyaan panas, angin kencang/puting beliung, hujan lebat, petir; cron `cuaca-watchdog`.

## Data (`cuaca_ekstrem_status`)
Skor per kecamatan (24 jam ke depan): suhu terasa ≥42 °C +1, ≥46 +2 · hembusan ≥45 km/jam +1, ≥60 +2 · hujan ≥10 mm/jam +1, ≥20 +2 · badai petir +1. Status 1–2 Waspada, 3–4 Siaga, ≥5 Awas. Setiap puncak disertai jamnya. UV ≥11 = informasi.

## Procedure
1. `cuaca_ekstrem_status`. Utamakan **jam kejadian** (warga butuh "kapan").
2. **Proaktif banjir**: jika `hujan6Jam` ≥50 mm di suatu kecamatan, panggil `siaga_skenario(tambah_hujan_mm=<hujan6Jam>)` (bila toolset banjir tersedia) dan sebut kecamatan yang akan naik status banjir.
3. Imbauan:
   - Panas: minum air, hindari kerja luar ruang 11.00–15.00, perhatikan pekerja kawasan industri dan anak sekolah.
   - Angin kencang/petir: jauhi pohon besar, baliho, tiang; amankan atap; nelayan Muaragembong waspada.
   - Hujan sangat lebat: bersihkan saluran, siagakan pompa, hindari underpass/jalan rawan genangan.

## Peringatan (cron)
```
⛈️ CUACA EKSTREM – <jam> WIB
<Kecamatan>: <status> – <faktor + jam>
Dampak banjir (skenario): <kecamatan yang naik status, bila ada>
Imbauan: ...
```

## Pitfalls
- Prakiraan model bisa meleset waktu 1–3 jam; sebut "sekitar pukul".
- Peringatan dini resmi tetap dari BMKG; arahkan ke peringatan BMKG bila ada.

## Mode simulasi
Jika konteks memuat `SIMULASI`, ini uji sistem: awali pesan dengan `[SIMULASI – bukan kejadian nyata]`, kirim hanya ke petugas/grup uji, jangan siaran publik, dan tutup dengan satu baris "Cek uji: …" yang membandingkan tindakanmu dengan daftar `harapan` skenario.
