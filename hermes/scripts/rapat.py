#!/usr/bin/env python3
"""Rapat agent di grup Telegram – dipimpin Koordinator (Aang).

Telegram tidak meneruskan pesan bot ke bot lain, jadi giliran bicara diatur skrip ini:
setiap giliran dijawab oleh profil Hermes agent itu sendiri (`hermes -p <profil> -z <prompt>`, model & tool masing-masing)
lalu dikirim ke grup lewat bot agent itu (token dari .env profilnya). Bila profil/bot agent belum dipasang,
Koordinator menjawab atas nama agent tersebut dan mengirim lewat botnya sendiri (diberi label).

    python3 rapat.py --topik "banjir Pebayuran" [--peserta banyu,sinar] [--sumber manual|ganda|simulasi] [--maks 10]
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HOME = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HOME / "plugins" / "lingkungan"))
import core  # noqa: E402
import aktivitas  # noqa: E402

AGEN = {
    "banyu": ("🌊", "Agent Banjir", "Banyu", "banjir, genangan, rob, debit sungai"),
    "semilir": ("🌫️", "Agent Kualitas Udara", "Semilir", "kualitas udara, ISPU, asap"),
    "geni": ("🔥", "Agent Titik Api", "Geni", "titik api, kebakaran lahan, arah asap"),
    "sinar": ("⛈️", "Agent Cuaca Ekstrem", "Sinar", "hujan lebat, angin kencang, panas ekstrem, petir"),
    "lindu": ("🌐", "Agent Gempa", "Lindu", "gempa BMKG"),
}
KATA = {
    "banyu": ["banjir", "genangan", "rob", "sungai", "kali", "pasang", "luapan"],
    "semilir": ["udara", "ispu", "asap", "polusi", "masker", "pm2", "pm10"],
    "geni": ["api", "kebakaran", "hotspot", "titik panas", "bakar"],
    "sinar": ["cuaca", "hujan", "angin", "panas", "petir", "badai", "suhu"],
    "lindu": ["gempa", "guncangan", "lindu", "tsunami"],
}
BAHAYA_KE_AGEN = {"banjir": "banyu", "udara": "semilir", "titikApi": "geni", "cuacaEkstrem": "sinar", "gempa": "lindu"}
AANG = ("🧭", "Koordinator", "Aang")
HERMES = os.environ.get("HERMES_BIN", "hermes")
TG = os.environ.get("TELEGRAM_API_BASE", "https://api.telegram.org").rstrip("/")


def baca_env(path: Path) -> dict:
    out = {}
    try:
        for baris in path.read_text(encoding="utf-8").splitlines():
            if "=" in baris and not baris.lstrip().startswith("#"):
                k, v = baris.split("=", 1)
                out[k.strip().removeprefix("export ").strip()] = v.split(" #")[0].strip().strip('"').strip("'")
    except OSError:
        pass
    return out


PROFIL_KOOR = HOME.name
DIR_PROFIL = HOME.parent
ENV_KOOR = {**baca_env(HOME / ".env"), **{k: v for k, v in os.environ.items() if k.startswith("TELEGRAM_")}}


ALASAN: dict = {}  # aid → kenapa dijawab Aang (untuk diagnosis)


def profil_agen(aid: str) -> tuple[str, dict] | None:
    p = DIR_PROFIL / f"smartenv-{aid}"
    if not (p / "peran.txt").exists():
        ALASAN[aid] = f"profil {p} belum terpasang (peran.txt tidak ada)"
        return None
    env = baca_env(p / ".env")
    if not env.get("TELEGRAM_BOT_TOKEN"):
        ALASAN[aid] = f"{p}/.env tidak berisi TELEGRAM_BOT_TOKEN"
        return None
    return p.name, env


SIM_ENV: dict = {}


def tanya(profil: str, prompt: str) -> str:
    try:
        o = subprocess.run([HERMES, "-p", profil, "-z", prompt], capture_output=True, text=True, timeout=240, env={**os.environ, **SIM_ENV})
        teks = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", o.stdout).strip()
        return teks or f"(tidak ada jawaban; kode {o.returncode})"
    except Exception as e:  # noqa: BLE001
        return f"(gagal menjawab: {str(e)[:120]})"


def kirim(token: str, chat: str, teks: str) -> bool:
    data = urllib.parse.urlencode({"chat_id": chat, "text": teks[:4000], "disable_web_page_preview": "true"}).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{TG}/bot{token}/sendMessage", data=data), timeout=20) as r:
            return json.loads(r.read().decode()).get("ok", False)
    except Exception:  # noqa: BLE001
        return False


def pilih_peserta(topik: str, ix: dict) -> list[str]:
    t = topik.lower()
    dari_kata = [a for a, ks in KATA.items() if any(k in t for k in ks)]
    if dari_kata:
        return dari_kata
    rek = ix.get("rekapPerBahaya") or {}
    aktif = sorted(((r.get("awas", 0) * 100 + r.get("siaga", 0) * 10 + r.get("waspada", 0), b) for b, r in rek.items()), reverse=True)
    pilih = [BAHAYA_KE_AGEN[b] for skor, b in aktif if skor > 0 and b in BAHAYA_KE_AGEN]
    urutan = pilih + [x for x in ["banyu", "sinar", "semilir", "geni", "lindu"] if x not in pilih]
    return urutan  # topik umum ("kondisi hari ini"): semua agent melapor, yang bahayanya aktif lebih dulu


def kunci_path() -> Path:
    return core.sim_path().with_name("rapat.lock")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--topik", required=True)
    ap.add_argument("--peserta", default="")
    ap.add_argument("--sumber", default="manual")
    ap.add_argument("--maks", type=int, default=int(os.environ.get("RAPAT_MAKS_PESAN", "10")))
    ap.add_argument("--mode", choices=["rapat", "tanya"], default="rapat")
    ap.add_argument("--pertanyaan", default="")
    ap.add_argument("--tanpa-pembuka", action="store_true", help="pembuka sudah dikirim Aang sebagai balasan chat")
    a = ap.parse_args()

    kp = kunci_path()
    kp.parent.mkdir(parents=True, exist_ok=True)
    if kp.exists() and time.time() - kp.stat().st_mtime < 900:
        print(json.dumps({"ok": False, "alasan": "rapat lain masih berlangsung"}))
        return
    kp.write_text(str(os.getpid()))
    try:
        jalan(a)
    finally:
        kp.unlink(missing_ok=True)


def jalan(a) -> None:
    chat = ENV_KOOR.get("TELEGRAM_HOME_CHANNEL")
    tok_koor = ENV_KOOR.get("TELEGRAM_BOT_TOKEN")
    if not (chat and tok_koor):
        print(json.dumps({"ok": False, "alasan": "TELEGRAM_HOME_CHANNEL / TELEGRAM_BOT_TOKEN Koordinator belum diisi"}))
        return
    ix = core.ambil("indeks", ttl=60)
    sim = core.sim_aktif()
    if sim:  # teruskan skenario ke profil agent agar tool mereka membaca data simulasi yang sama
        SIM_ENV["LINGKUNGAN_SIM_PAKSA"] = json.dumps({k: sim.get(k) for k in ("id", "nama", "ket", "harapan", "banjir", "simid", "mulai", "sampai")})
    peserta = [p for p in (a.peserta.split(",") if a.peserta else pilih_peserta(a.pertanyaan or a.topik, ix)) if p in AGEN]
    k = max(1, min(len(peserta), 3 if a.mode == "tanya" else max(1, a.maks - 3)))
    peserta = peserta[:k]
    label_sim = "🧪 [SIMULASI – bukan kejadian nyata] " if sim else ""
    konteks_sim = (f"MODE SIMULASI AKTIF: skenario '{sim.get('nama')}'. Data adalah skenario uji, bukan kejadian nyata. "
                   f"Harapan uji: {'; '.join(sim.get('harapan') or [])}. ") if sim else ""
    nama = lambda aid: f"{AGEN[aid][1]} ({AGEN[aid][2]})"  # noqa: E731
    transkrip: list[str] = []
    terkirim = []

    def ucap(aid: str | None, prompt: str):
        mulai_t = time.time()
        if aid is None:
            ikon, bidang, nm = AANG
            teks = tanya(PROFIL_KOOR, prompt)
            tok = tok_koor
            kepala = f"{ikon} {bidang} ({nm}):"
        else:
            ikon, bidang, nm, _ = AGEN[aid]
            pa = profil_agen(aid)
            if pa:
                teks, tok = tanya(pa[0], prompt), pa[1]["TELEGRAM_BOT_TOKEN"]
            else:  # agent belum punya bot: Koordinator menjawab atas nama agent
                teks, tok = tanya(PROFIL_KOOR, f"Jawab SEBAGAI {bidang} ({nm}) memakai tool bidang itu. " + prompt), tok_koor
            kepala = f"{ikon} {bidang} ({nm}):"
        isi = re.sub(r"^\s*(\[SIMULASI[^\]]*\]\s*)?" + re.escape(kepala) + r"\s*", "", teks).strip()
        pesan = f"{label_sim}{kepala}\n{isi}"
        ok = kirim(tok, chat, pesan)
        transkrip.append(f"{kepala} {isi}")
        terkirim.append({"oleh": aid or "aang", "ok": ok, "panjang": len(pesan), **({"lewat_aang": ALASAN[aid]} if aid in ALASAN else {})})
        aktivitas.catat("jawab", agen=aid or "aang", home=HOME, mode=a.mode, durasi=round(time.time() - mulai_t, 1),
                        gagal=teks.startswith(("(tidak ada jawaban", "(gagal menjawab")) or None,
                        lewat_aang=(aid in ALASAN) or None, terkirim=ok, sim=bool(sim) or None)
        hasil_akhir[0] = isi

    hasil_akhir = [""]

    def selesai(judul: str) -> None:
        aktivitas.catat("rapat", agen="aang", home=HOME, mode=a.mode, sumber=a.sumber, judul=judul[:160],
                        peserta=peserta, kesimpulan=hasil_akhir[0][:500], sim=bool(sim) or None)
        try:  # kirim rangkuman terbaru ke website (diam bila belum diatur)
            subprocess.run([sys.executable, str(HOME / "scripts" / "kirim_aktivitas.py")], capture_output=True, timeout=60)
        except Exception:  # noqa: BLE001
            pass

    if a.mode == "tanya":  # Aang meneruskan pertanyaan → tiap agent menjawab → Aang merangkum
        q = a.pertanyaan or a.topik
        dasar_t = (f"Obrolan tim AI Agent Smart Environment Kabupaten Bekasi di grup Telegram petugas. {konteks_sim}"
                   f"Petugas bertanya ke Aang (Koordinator): \"{q}\". Aang meneruskannya ke {', '.join(nama(p) for p in peserta)}. "
                   "Data hanya dari tool/website pusat data.")
        for i, p in enumerate(peserta):  # putaran 1: tiap agent menjawab, agent berikutnya bisa menyambung rekan sebelumnya
            sambung = ("\nYang sudah dikatakan rekan:\n" + "\n".join(transkrip) +
                       "\nBila terkait, sambungkan atau tanggapi rekan dengan menyebut namanya (mis. 'Nyambung dengan Banyu, …').") if transkrip else ""
            ucap(p, f"{dasar_t}{sambung}\nKamu {nama(p)} ({AGEN[p][3]}). Jawab bagian bidangmu memakai tool, gaya obrolan rekan kerja, "
                    "1–3 kalimat (maks 300 karakter), sebut angka dan kecamatan terpenting saja. Tanpa salam pembuka.")
        if len(peserta) >= 2:  # putaran 2: agent pertama menanggapi rekan → terasa seperti diskusi
            p = peserta[0]
            ucap(p, f"{dasar_t}\nObrolan sejauh ini:\n" + "\n".join(transkrip) +
                    f"\nKamu {nama(p)}. Tanggapi singkat rekan setim (sebut namanya): kaitkan temuan mereka dengan bidangmu atau beri satu saran praktis. "
                    "1–2 kalimat, maks 220 karakter, gaya obrolan, jangan mengulang angkamu sendiri.")
        ucap(None, f"{dasar_t}\nJawaban tim:\n" + "\n".join(transkrip) +
             "\nKamu Aang (Koordinator). Rangkum untuk petugas: kesimpulan 1–2 kalimat lintas bidang, lalu tindak lanjut/prioritas bila perlu "
             "(sebut dinas bila relevan). Maks 450 karakter, gaya obrolan, jangan mengulang angka satu per satu."
             + (" Tambahkan 'Cek uji:' singkat bila relevan." if sim else ""))
        selesai(q)
        print(json.dumps({"ok": True, "mode": "tanya", "pertanyaan": q, "peserta": peserta, "pesan": terkirim}, ensure_ascii=False))
        return

    dasar = (f"Rapat singkat tim AI Agent Smart Environment Kabupaten Bekasi di grup Telegram petugas. Topik: {a.topik}. {konteks_sim}"
             f"Peserta: {', '.join(nama(p) for p in peserta)}. Data hanya dari tool/website pusat data.")
    if a.tanpa_pembuka:
        transkrip.append(f"🧭 Koordinator (Aang): Baik, tim — kita bahas {a.topik}. Silakan laporkan kondisi bidang masing-masing.")
    else:
        ucap(None, f"{dasar}\nKamu Aang (Koordinator) memimpin rapat. Buka 1–2 kalimat: sebut topik, lalu minta {', '.join(nama(p) for p in peserta)} "
                   "melaporkan kondisi bidangnya. Maks 280 karakter, gaya obrolan, tanpa daftar, jangan menjelaskan urutan giliran atau proses.")
    for i, p in enumerate(peserta):  # laporan bergiliran; yang belakangan boleh menyambung rekan
        sambung = ("\nLaporan rekan sebelumnya:\n" + "\n".join(transkrip[1:]) +
                   "\nBila terkait, sambungkan dengan menyebut nama rekan (mis. 'Nyambung dengan Banyu, …').") if i else ""
        ucap(p, f"{dasar}{sambung}\nKamu {nama(p)} ({AGEN[p][3]}). Laporkan kondisi bidangmu SAAT INI dari tool: status, kecamatan terdampak, "
                "dan prakiraan singkat. 1–3 kalimat (maks 320 karakter), gaya obrolan, tanpa salam. Bila aman, katakan aman dengan satu angka pendukung.")
    if len(peserta) >= 2:  # satu tanggapan silang agar terasa diskusi
        p = peserta[0]
        ucap(p, f"{dasar}\nObrolan sejauh ini:\n" + "\n".join(transkrip) +
                f"\nKamu {nama(p)}. Tanggapi singkat laporan rekan (sebut namanya): kaitkan dengan bidangmu atau beri satu saran praktis. "
                "1–2 kalimat, maks 220 karakter, jangan mengulang angkamu.")
    ucap(None, f"{dasar}\nTranskrip lengkap:\n" + "\n".join(transkrip) +
         "\nKamu Aang. Tutup rapat: terima kasih singkat ke tim, kesimpulan 1–2 kalimat, lalu maksimal 3 tindakan prioritas (satu baris pendek masing-masing, "
         "dengan dinas penanggung jawab: BPBD, DLH, Dinkes, Damkar, Dishub, Camat). Bila semua aman, cukup kesimpulan + satu hal yang dipantau. "
         + ("Tambahkan satu baris 'Cek uji:' yang membandingkan hasil rapat dengan harapan uji. " if sim else "")
         + "Maks 650 karakter. Jangan kirim siaran publik.")
    selesai(a.topik)
    print(json.dumps({"ok": True, "topik": a.topik, "sumber": a.sumber, "peserta": peserta, "pesan": terkirim}, ensure_ascii=False))


if __name__ == "__main__":
    main()
