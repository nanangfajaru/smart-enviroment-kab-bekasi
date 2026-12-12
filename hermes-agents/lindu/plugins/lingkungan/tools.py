"""Tool agent Lingkungan. Aturan Hermes: handler(args, **kwargs) -> str JSON, tidak pernah raise."""

from __future__ import annotations

import json

from . import core

_KEC = {"type": "string", "description": "Opsional. Nama kecamatan di Kabupaten Bekasi, mis. 'Setu', 'Cikarang Pusat'. Kosongkan untuk seluruh kabupaten."}


def _json(x) -> str:
    return json.dumps(x, ensure_ascii=False, default=str)


def _aman(fn):
    def h(args: dict, **kw) -> str:
        try:
            return _json(fn(args or {}))
        except Exception as e:
            return _json({"error": f"{type(e).__name__}: {e}"})
    h.__name__ = fn.__name__
    return h


def _modul(nama: str, args: dict, ringkas_lain) -> dict:
    """Pola umum: satu kecamatan → baris lengkap; seluruh kabupaten → yang berisiko lengkap, sisanya ringkas."""
    d = core.ambil(nama)
    if d.get("_error"):
        return {"error": d["_error"]}
    meta = {k: v for k, v in d.items() if k not in ("kecamatan", "titik", "daftar", "stasiun")}
    rows = d.get("kecamatan", [])
    if args.get("kecamatan"):
        r = core.cari_kecamatan(rows, args["kecamatan"])
        return {**meta, "kecamatan": r} if r else {"error": f'Kecamatan "{args["kecamatan"]}" tidak ditemukan.'}
    berisiko = [r for r in rows if core.rank(r.get("status")) > 0]
    return {**meta, "jumlahPerStatus": {s: sum(1 for r in rows if r.get("status") == s) for s in core.STATUS},
            "kecamatanBerisiko": berisiko, "kecamatanLain": [ringkas_lain(r) for r in rows if core.rank(r.get("status")) == 0]}


@_aman
def lingkungan_indeks(a):
    ix = core.ambil("indeks")
    if ix.get("_error"):
        return {"error": ix["_error"]}
    return {k: v for k, v in ix.items() if k != "kecamatan"} | {
        "kecamatan": [{"nama": k["nama"], "status": k["status"], "skorTerpadu": k["skorTerpadu"], "dominan": k["dominan"],
                       "bahayaAktif": {b: s for b, s in k["bahaya"].items() if core.rank(s)}, "catatan": k["catatan"]} for k in ix["kecamatan"]]}


@_aman
def lingkungan_kecamatan(a):
    ix = core.ambil("indeks")
    if ix.get("_error"):
        return {"error": ix["_error"]}
    k = core.cari_kecamatan(ix.get("kecamatan", []), a.get("kecamatan", ""))
    if not k:
        return {"error": f'Kecamatan "{a.get("kecamatan")}" tidak ditemukan.'}
    peringkat = [x["id"] for x in ix["kecamatan"]].index(k["id"]) + 1
    return {"waktuData": ix.get("diperbarui"), "peringkat": f"{peringkat} dari {len(ix['kecamatan'])}", **k, "sumberTidakAktif": ix.get("sumberTidakAktif")}


@_aman
def lingkungan_riwayat(a):
    return core.riwayat(a.get("modul") or "indeks", a.get("kecamatan") or None, a.get("jam") or 72)


@_aman
def udara_status(a):
    out = _modul("udara", a, lambda r: {"nama": r["nama"], "ispu": (r.get("model") or {}).get("ispu"), "kategori": (r.get("model") or {}).get("kategori")})
    d = core.ambil("udara")
    if not d.get("_error"):
        st = d.get("stasiun", {})
        out["stasiunTerukur"] = {"aktif": st.get("aktif"), "stasiun": st.get("stasiun", []), "keterangan": d.get("sumber", {}).get("stasiun")}
    return out


@_aman
def titik_api_status(a):
    d = core.ambil("titik-api")
    if d.get("_error"):
        return {"error": d["_error"]}
    if d.get("ok") is False:
        return {"aktif": False, "keterangan": d.get("catatan"), "sumber": d.get("sumber")}
    out = _modul("titik-api", a, lambda r: r["nama"])
    out["titikTerbaru"] = [p for p in d.get("titik", []) if p.get("umurJam", 99) <= 48][:25]
    return out


@_aman
def cuaca_ekstrem_status(a):
    return _modul("cuaca-ekstrem", a, lambda r: {"nama": r["nama"], "terasaMaks": ((r.get("puncak24Jam") or {}).get("terasa") or {}).get("nilai"),
                                                 "hujan6Jam": r.get("hujan6Jam")})


@_aman
def lingkungan_sumber(a):
    d = core.ambil("sumber")
    if d.get("_error"):
        return {"error": d["_error"]}
    m = a.get("modul") or "indeks"
    return {"modul": m, "sumberData": d.get(m) or d.get("indeks"), "ket": d.get("ket")}


@_aman
def gempa_terkini(a):
    d = core.ambil("gempa")
    if d.get("_error"):
        return {"error": d["_error"]}
    n = max(1, min(int(a.get("jumlah") or 5), 15))
    return {k: v for k, v in d.items() if k != "daftar"} | {"daftar": d.get("daftar", [])[:n]}


@_aman
def lingkungan_prakiraan(a):
    hari = [int(h) for h in (a.get("hari") or [1, 2, 3]) if str(h).isdigit() and 1 <= int(h) <= 3] or [1, 2, 3]
    return core.ringkas_prakiraan(hari, a.get("kecamatan") or None)


AGEN_TIM = ["banyu", "semilir", "geni", "sinar", "lindu"]


@_aman
def tim_tanya_agent(args: dict) -> dict:
    q = (args.get("pertanyaan") or "").strip()
    if not q:
        return {"error": "Isi 'pertanyaan'."}
    peserta = [a for a in (args.get("agent") or []) if a in AGEN_TIM] or None
    ok = core.mulai_rapat(q[:80], peserta, "koordinator", mode="tanya", pertanyaan=q)
    if not ok:
        return {"ok": False, "error": "Tim tidak bisa dipanggil (skrip rapat tidak ditemukan). Jawab sendiri memakai tool-mu."}
    return {"ok": True, "info": ("Balasanmu sekarang: teruskan pertanyaan langsung ke agent yang ditanya, satu kalimat natural, "
                                 "mis. 'Banyu, Sinar — gimana kondisi Pebayuran sore ini?' JANGAN menjelaskan proses (bahwa pertanyaan sudah diteruskan, "
                                 "akan dijawab, atau kapan pesan muncul) dan jangan menebak jawaban. Mereka menjawab dari bot masing-masing; ringkasanmu terkirim otomatis.")}


@_aman
def tim_rapat(args: dict) -> dict:
    topik = (args.get("topik") or "").strip()
    if not topik:
        return {"error": "Isi 'topik'."}
    peserta = [a for a in (args.get("agent") or []) if a in AGEN_TIM] or None
    if not core.mulai_rapat(topik[:120], peserta, "manual", pembuka=False):
        return {"ok": False, "error": "Rapat tidak bisa dimulai (skrip rapat tidak ditemukan)."}
    return {"ok": True, "info": ("Balasanmu sekarang ADALAH pembuka rapat: satu kalimat natural yang menyapa tim dan meminta laporan, "
                                 "mis. 'Baik, tim — kita bahas kondisi hari ini. Silakan laporkan kondisi bidang masing-masing.' "
                                 "JANGAN menjelaskan bahwa rapat sudah dimulai, urutan giliran, siapa yang mulai, atau bahwa pesan akan muncul. "
                                 "Agent lalu melapor dari bot masing-masing dan penutupmu terkirim otomatis.")}


TOOLS = [
    ("lingkungan_koordinator", "lingkungan_indeks", lingkungan_indeks,
     "Indeks Lingkungan Terpadu Kabupaten Bekasi: status terpadu, rekap lima bahaya (banjir, titik api, kualitas udara, cuaca ekstrem, gempa), kecamatan bahaya ganda, top 5, dan catatan aturan lintas agent. Panggil pertama untuk pertanyaan umum kondisi lingkungan.",
     {}, []),
    ("lingkungan_koordinator", "lingkungan_kecamatan", lingkungan_kecamatan,
     "Semua bahaya lingkungan untuk satu kecamatan: status tiap bahaya, faktor penyebab, catatan lintas agent, dan peringkatnya.",
     {"kecamatan": {**_KEC, "description": "Nama kecamatan"}}, ["kecamatan"]),
    ("lingkungan_koordinator", "lingkungan_riwayat", lingkungan_riwayat,
     "Riwayat status yang direkam watchdog: kapan status berubah, puncak, dan kecamatan siaga/awas dari waktu ke waktu. Gunakan untuk 'sejak kapan', tren, dan laporan berkala.",
     {"modul": {"type": "string", "enum": ["indeks", "udara", "titik-api", "cuaca-ekstrem"]}, "kecamatan": _KEC,
      "jam": {"type": "integer", "description": "Rentang ke belakang (jam), default 72"}}, ["modul"]),
    ("lingkungan_udara", "udara_status", udara_status,
     "Kualitas udara: ISPU (dari rata-rata 24 jam PM2.5 & PM10 model CAMS), prakiraan 48 jam, PM2.5/ozon/NO2, dan stasiun terukur terdekat (AQI US-EPA) per kecamatan.",
     {"kecamatan": _KEC}, []),
    ("lingkungan_titik_api", "titik_api_status", titik_api_status,
     "Titik api satelit NASA FIRMS 48 jam di dan sekitar Kabupaten Bekasi: lokasi, waktu, keyakinan, FRP, kecamatan, arah asap, dan kecamatan yang berpotensi terkena asap.",
     {"kecamatan": _KEC}, []),
    ("lingkungan_cuaca", "cuaca_ekstrem_status", cuaca_ekstrem_status,
     "Cuaca ekstrem 24 jam ke depan per kecamatan: suhu terasa puncak, hembusan angin, hujan per jam, hujan 6 & 24 jam, UV, badai petir, beserta jamnya.",
     {"kecamatan": _KEC}, []),
    ("lingkungan_gempa", "gempa_terkini", gempa_terkini,
     "Gempa BMKG terbaru: magnitudo, kedalaman, wilayah, jarak ke Bekasi, intensitas yang dirasakan di Bekasi (MMI), potensi tsunami, dan status kabupaten.",
     {"jumlah": {"type": "integer", "description": "Jumlah gempa terbaru (1–15, default 5)"}}, []),
    ("lingkungan_koordinator", "tim_tanya_agent", tim_tanya_agent,
     "Khusus Koordinator (Aang): minta agent spesialis menjawab langsung di grup petugas lewat bot mereka sendiri, lalu ringkasanmu terkirim otomatis. "
     "Pakai untuk pertanyaan lintas bidang, permintaan laporan/pendapat tim, atau saat situasi butuh penilaian spesialis. "
     "Bot agent tidak bisa membaca pesanmu di grup, jadi hanya tool ini yang bisa membuat mereka bicara. Kosongkan 'agent' agar dipilih otomatis dari isi pertanyaan.",
     {"pertanyaan": {"type": "string", "description": "Pertanyaan untuk tim, dalam kalimat jelas (mis. 'Bagaimana risiko banjir dan hujan di Pebayuran 6 jam ke depan?')"},
      "agent": {"type": "array", "items": {"type": "string", "enum": AGEN_TIM}, "description": "Opsional. Agent yang ditanya (maks 4)."}},
     ["pertanyaan"]),
    ("lingkungan_koordinator", "tim_rapat", tim_rapat,
     "Khusus Koordinator (Aang): mulai RAPAT/DISKUSI tim di grup petugas. Kamu membuka, agent terkait menjawab dari bot mereka sendiri "
     "dan saling menanggapi, lalu kamu menutup dengan kesimpulan dan prioritas. Pakai saat petugas minta rapat/diskusi/'ajak tim ngobrol', "
     "atau situasi lintas bidang butuh dibahas bersama. Jangan pernah menulis jawaban agent sendiri.",
     {"topik": {"type": "string", "description": "Topik rapat, mis. 'risiko banjir dan hujan lebat sore ini di Bekasi utara'"},
      "agent": {"type": "array", "items": {"type": "string", "enum": AGEN_TIM}, "description": "Opsional. Peserta (maks 4); kosongkan agar dipilih otomatis."}},
     ["topik"]),
    ("lingkungan_koordinator", "lingkungan_prakiraan", lingkungan_prakiraan,
     "PRAKIRAAN kondisi lingkungan 1–3 hari ke depan per hari (besok, lusa, 3 hari lagi): status banjir, kualitas udara, risiko kebakaran lahan, "
     "dan cuaca ekstrem per kecamatan, dihitung website dengan ambang yang sama dengan data live. Pakai untuk pertanyaan 'besok/lusa/minggu ini gimana', "
     "persiapan, dan outlook. Gempa tidak dapat diprakirakan.",
     {"hari": {"type": "array", "items": {"type": "integer", "enum": [1, 2, 3]}, "description": "1 = besok, 2 = lusa, 3 = 3 hari lagi (default semua)"},
      "kecamatan": {**_KEC, "description": "Opsional: batasi ke satu kecamatan"}}, []),
    ("lingkungan_koordinator", "lingkungan_sumber", lingkungan_sumber,
     "Daftar sumber data resmi yang dibaca website (penyedia, nama, alamat situs, endpoint API, kegunaan). Pakai saat pengguna bertanya 'datanya dari mana' atau saat laporan butuh rujukan.",
     {"modul": {"type": "string", "enum": ["indeks", "banjir", "udara", "titik-api", "cuaca-ekstrem", "gempa"], "description": "Bahaya yang ditanya (default indeks = semua)"}}, []),
]
