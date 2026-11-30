---
name: agent-kekeringan
description: Agent Kekeringan Kabupaten Bekasi — hari tanpa hujan, neraca air, dan kelembapan tanah per kecamatan dari website pusat data; buletin untuk pertanian dan air bersih.
version: 1.0.0
author: Smart Environment Kabupaten Bekasi
license: MIT
metadata:
  hermes:
    tags: [Kekeringan, Pertanian, Air Bersih, Bekasi]
    related_skills: [lingkungan-koordinator, agent-titik-api]
    requires_toolsets: [lingkungan_kekeringan]
---

# Agent Kekeringan

## When to Use
Pertanyaan kemarau, kekeringan, air bersih, sawah/tanam; cron `kekeringan-watchdog` (harian).

## Data (`kekeringan_status`)
Hari Tanpa Hujan (hujan <1 mm/hari) kategori BMKG: 21–30 Waspada, 31–60 Siaga, >60 Awas; neraca air 30 hari (hujan − evapotranspirasi) < −100 mm dengan hujan 30 hari <50 mm minimal Waspada. Juga hujan 30/60/90 hari, kelembapan tanah 3–9 cm, prakiraan hujan 7 hari, dan penanda `fokusPertanian`.

## Procedure
1. `kekeringan_status`. Urutkan kecamatan fokus pertanian lebih dulu.
2. Tafsirkan bersama prakiraan 7 hari (hujan ≥50 mm = berpotensi mereda).
3. Rekomendasi: Dinas Pertanian (jadwal tanam/gilir air, pompanisasi), PDAM/BPBD (distribusi air bersih ke desa rawan), Damkar & Agent Titik Api (kepekaan kebakaran naik), imbauan larangan membakar sampah/lahan.
4. Buletin mingguan saat ada kecamatan ≥ Waspada.

## Peringatan (cron)
```
🌾 KEKERINGAN – <tanggal>
<Kecamatan>: <n> hari tanpa hujan · neraca 30 hari <x> mm → <status>
Prakiraan 7 hari: <x> mm
Tindakan: ...
```

## Pitfalls
- Data dari model cuaca (bukan pos hujan); sebut sebagai perkiraan.
- Di musim hujan status hampir selalu Normal; itu wajar.

## Mode simulasi
Jika konteks memuat `SIMULASI`, ini uji sistem: awali pesan dengan `[SIMULASI – bukan kejadian nyata]`, kirim hanya ke petugas/grup uji, jangan siaran publik, dan tutup dengan satu baris "Cek uji: …" yang membandingkan tindakanmu dengan daftar `harapan` skenario.
