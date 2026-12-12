"""Inti plugin Lingkungan (Smart Environment Kabupaten Bekasi) untuk Hermes Agent.

Agent TIDAK memanggil API luar. Semua data dibaca dari website pusat data:
  /api/indeks  /api/udara  /api/titik-api  /api/cuaca-ekstrem  /api/gempa  /api/sumber
Status dan skor sudah dihitung di server, sehingga angka agent = angka dashboard.

Modul ini juga menyimpan riwayat status (SQLite) dan mendeteksi eskalasi untuk watchdog cron.
Hanya pustaka standar Python, sehingga bisa diimpor plugin maupun skrip watchdog.
"""

from __future__ import annotations

import json
import sys
import subprocess
import os
import re
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

WIB = timezone(timedelta(hours=7))
STATUS = ["normal", "waspada", "siaga", "awas"]
LABEL = {"normal": "Normal", "waspada": "Waspada", "siaga": "Siaga", "awas": "Awas"}
MODUL = {  # nama modul → (endpoint, ttl cache detik)
    "skenario": ("/api/skenario", 3600),
    "indeks": ("/api/indeks", 300),
    "udara": ("/api/udara", 600),
    "titik-api": ("/api/titik-api", 300),
    "cuaca-ekstrem": ("/api/cuaca-ekstrem", 600),
    "gempa": ("/api/gempa", 60),
    "sumber": ("/api/sumber", 86400),
}
NAMA_BAHAYA = {"banjir": "Banjir", "titikApi": "Titik api", "udara": "Kualitas udara", "cuacaEkstrem": "Cuaca ekstrem", "gempa": "Gempa"}
# Ambang alarm watchdog per modul (bisa diubah lewat env LINGKUNGAN_MIN_<MODUL>, mis. LINGKUNGAN_MIN_UDARA=siaga)
# Semua agent melapor mulai Waspada; rapat otomatis Aang (bahaya ganda / dini banjir) tetap mulai Siaga agar hemat.
MIN_DEFAULT = {"udara": "waspada", "titik-api": "waspada", "cuaca-ekstrem": "waspada", "multi": "siaga", "dini-banjir": "siaga"}


def rank(s: str | None) -> int:
    return STATUS.index(s) if s in STATUS else 0


def norm(s: str) -> str:
    return re.sub(r"[^A-Z]", "", str(s or "").upper())


def sekarang() -> datetime:
    return datetime.now(WIB)


# --------------------------------------------------------------------------- data dari website

def base_url() -> str:
    return (os.environ.get("SMARTENV_BASE_URL") or os.environ.get("SIAGA_BASE_URL") or "https://smart-enviroment-kab-bekasi.vercel.app").rstrip("/")


_CACHE: dict[str, tuple[float, dict]] = {}


def ambil(modul: str, ttl: int | None = None, prakiraan: int | None = None) -> dict:
    """Ambil JSON satu modul dari website. Tidak pernah raise; kegagalan → {'_error': ...}.

    Saat simulasi aktif (/simulasi), parameter ?sim= ditambahkan: website menghitung skenario
    dengan rumus yang sama, sehingga seluruh alur agent ikut teruji."""
    path, ttl_def = MODUL[modul]
    ttl = ttl_def if ttl is None else ttl
    sim = sim_aktif() if modul != "skenario" and not prakiraan else None
    if prakiraan:  # prakiraan per hari H+1..H+3 (data nyata, bukan skenario)
        path += ("&" if "?" in path else "?") + f"prakiraan={int(prakiraan)}"
        ttl = max(ttl, 900)
    if sim:
        path += ("&" if "?" in path else "?") + urllib.parse.urlencode({"sim": sim["id"], "simid": sim["simid"]})
        ttl = min(ttl, 60)
    kunci = path
    hit = _CACHE.get(kunci)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    req = urllib.request.Request(base_url() + path, headers={"User-Agent": "hermes-smart-environment-bekasi/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            data = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        hint = " (endpoint belum ada: pastikan website sudah memuat modul lingkungan dan SMARTENV_BASE_URL benar)" if e.code == 404 else ""
        return {"_error": f"{path}: HTTP {e.code}{hint}"}
    except (urllib.error.URLError, TimeoutError, ValueError, OSError) as e:
        return {"_error": f"{path}: {e}"}
    if isinstance(data, dict) and data.get("error"):
        return {"_error": f"{path}: {data['error']}"}
    _CACHE[kunci] = (time.time(), data)
    return data


# --------------------------------------------------------------------------- prakiraan 3 hari
KUNCI_BAHAYA = ["banjir", "udara", "titikApi", "cuacaEkstrem"]  # gempa tidak dapat diprakirakan


def ringkas_prakiraan(hari: list[int] | None = None, kecamatan: str | None = None, maks_kec: int = 5) -> dict:
    """Ringkasan prakiraan per hari dari /api/indeks?prakiraan=N (dihitung website dengan ambang yang sama dengan live).
    Tidak pernah raise. Hasil ringkas agar hemat token."""
    out = []
    for n in hari or [1, 2, 3]:
        d = ambil("indeks", prakiraan=n)
        if d.get("_error"):
            out.append({"hari": n, "error": d["_error"]})
            continue
        pr = d.get("prakiraan") or {}
        rows = d.get("kecamatan") or []
        if kecamatan:
            q = kecamatan.strip().lower()
            rows = [k for k in rows if q in k.get("nama", "").lower()]
        per = {}
        for b in KUNCI_BAHAYA:
            kena = sorted((k for k in rows if STATUS.index(k["bahaya"].get(b, "normal")) > 0),
                          key=lambda k: -STATUS.index(k["bahaya"][b]))
            st = kena[0]["bahaya"][b] if kena else "normal"
            per[NAMA_BAHAYA[b]] = {"status": st, "jumlahKecamatan": len(kena),
                                    "kecamatan": [f"{k['nama']} ({k['bahaya'][b]})" for k in kena[:maks_kec]],
                                    "alasan": [f for k in kena[:2] for f in (k.get("faktor", {}).get(b) or [])[:1]]}
        out.append({"hari": n, "tanggal": pr.get("tanggal"), "label": pr.get("label"), "akurasi": pr.get("akurasi"),
                    "status": (max((k["status"] for k in rows), key=STATUS.index) if rows else "normal"),
                    "bahaya": per, "sumberTidakAktif": d.get("sumberTidakAktif") or []})
    return {"prakiraan": out, "catatan": "Gempa tidak dapat diprakirakan. Titik api = RISIKO kebakaran lahan dari cuaca, bukan titik api terdeteksi. "
            "Makin jauh harinya makin kurang pasti.", "dashboard": base_url() + "/?prakiraan=1"}


# --------------------------------------------------------------------------- simulasi (uji pemicu agent)
# Flag file dibagi dengan plugin siaga_banjir dan skrip watchdog (proses cron terpisah).
SIM_MENIT_DEFAULT = 30


def sim_path() -> Path:
    if os.environ.get("LINGKUNGAN_SIM_PATH"):
        return Path(os.environ["LINGKUNGAN_SIM_PATH"])
    return profil_home() / "plugin-data" / "lingkungan" / "simulasi.json"


_SIM_WEB: tuple[float, dict] | None = None


def _sim_web_disiapkan() -> str | None:
    try:
        return json.loads(sim_path().with_name("sim_web_terakhir.json").read_text(encoding="utf-8")).get("simid")
    except (OSError, ValueError):
        return None


def sim_web(ttl: int = 30) -> dict:
    """Status simulasi yang diaktifkan dari website (GET /api/sim-agent). Tidak pernah raise."""
    global _SIM_WEB
    if os.environ.get("LINGKUNGAN_SIM_WEB", "1") == "0":
        return {"aktif": False}
    if _SIM_WEB and time.time() - _SIM_WEB[0] < ttl:
        return _SIM_WEB[1]
    try:
        req = urllib.request.Request(base_url() + "/api/sim-agent", headers={"User-Agent": "hermes-smart-environment-bekasi/1.0", "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=15) as r:
            st = json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001 – jaringan/website gagal → anggap tidak aktif
        st = {"aktif": False, "_error": str(e)[:200]}
    if st.get("aktif"):
        try:
            if datetime.fromisoformat(st["sampai"].replace("Z", "+00:00")) <= sekarang():
                st = {"aktif": False}
        except (KeyError, ValueError):
            st = {"aktif": False}
    _SIM_WEB = (time.time(), st)
    return st


def sim_aktif() -> dict | None:
    """Skenario uji aktif: diteruskan Aang saat rapat (env LINGKUNGAN_SIM_PAKSA), dari /simulasi (file lokal),
    atau dari website (tombol "Kirim ke AI Agent")."""
    paksa = os.environ.get("LINGKUNGAN_SIM_PAKSA")
    if paksa:
        try:
            s = json.loads(paksa)
            if datetime.fromisoformat(s["sampai"].replace("Z", "+00:00")) > sekarang():
                return s
        except (ValueError, KeyError):
            pass
    p = sim_path()
    try:
        s = json.loads(p.read_text(encoding="utf-8"))
        if datetime.fromisoformat(s["sampai"]) > sekarang():
            return s
        sim_stop(alasan="kedaluwarsa")
    except (OSError, ValueError, KeyError):
        pass
    w = sim_web()
    # Hanya dianggap aktif setelah watchdog_simulasi menyiapkan alarm uji (mencegah pesan terpisah sebelum pesan gabungan).
    if w.get("aktif") and w.get("simid") == _sim_web_disiapkan():
        return {k: w.get(k) for k in ("id", "nama", "ket", "harapan", "banjir", "simid", "mulai", "sampai")} | {"sumber": "website"}
    return None


def sim_mulai(skenario_id: str, menit: int = SIM_MENIT_DEFAULT) -> dict:
    kat = ambil("skenario")
    if kat.get("_error"):
        return {"error": f"Daftar skenario tidak bisa dibaca: {kat['_error']}"}
    sk = next((k for k in kat.get("skenario", []) if k["id"] == skenario_id), None)
    if not sk:
        return {"error": f"Skenario tidak dikenal: {skenario_id}. Pilihan: {', '.join(k['id'] for k in kat.get('skenario', []))}"}
    menit = max(5, min(int(menit or SIM_MENIT_DEFAULT), 180))
    sim_stop(alasan="ganti")
    _salin_alarm_nyata()  # titik awal = kondisi nyata, jadi yang memicu hanya perubahan dari skenario
    now = sekarang()
    s = {"id": sk["id"], "nama": sk["nama"], "ket": sk.get("ket"), "harapan": sk.get("harapan", []), "banjir": sk.get("banjir"),
         "simid": str(int(time.time())), "mulai": now.isoformat(), "sampai": (now + timedelta(minutes=menit)).isoformat()}
    p = sim_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
    _CACHE.clear()
    return s


def _siaga_db() -> Path:
    return Path(os.environ["SIAGA_DB_PATH"]) if os.environ.get("SIAGA_DB_PATH") else profil_home() / "plugin-data" / "siaga_banjir" / "riwayat.db"


def _salin_alarm_nyata() -> None:
    with db() as c:
        c.execute("INSERT OR REPLACE INTO alarm SELECT 'sim:' || modul, kecamatan_id, status, waktu FROM alarm WHERE modul NOT LIKE 'sim:%'")
        c.execute("INSERT OR IGNORE INTO gempa_terkirim SELECT 'sim:' || id, waktu FROM gempa_terkirim WHERE id NOT LIKE 'sim:%'")
    try:
        sb = _siaga_db()
        if sb.exists():
            with sqlite3.connect(sb, timeout=15) as c:
                c.execute("CREATE TABLE IF NOT EXISTS alarm_sim (kecamatan_id TEXT PRIMARY KEY, status TEXT, waktu TEXT)")
                if c.execute("SELECT name FROM sqlite_master WHERE name='alarm'").fetchone():
                    c.execute("INSERT OR REPLACE INTO alarm_sim SELECT * FROM alarm")
    except sqlite3.Error:
        pass


def sim_stop(alasan: str = "dihentikan") -> bool:
    ada = sim_path().exists()
    sim_path().unlink(missing_ok=True)
    sim_bersihkan_alarm()
    return ada


def sim_bersihkan_alarm(salin_nyata: bool = False) -> None:
    """Hapus alarm simulasi; bila salin_nyata, isi ulang dari alarm nyata (titik awal uji)."""
    with db() as c:
        c.execute("DELETE FROM alarm WHERE modul LIKE 'sim:%'")
        c.execute("DELETE FROM gempa_terkirim WHERE id LIKE 'sim:%'")
    try:  # alarm simulasi plugin banjir (basis data terpisah)
        sb = _siaga_db()
        if sb.exists():
            with sqlite3.connect(sb, timeout=15) as c:
                c.execute("CREATE TABLE IF NOT EXISTS alarm_sim (kecamatan_id TEXT PRIMARY KEY, status TEXT, waktu TEXT)")
                c.execute("DELETE FROM alarm_sim")
    except sqlite3.Error:
        pass
    if salin_nyata:
        _salin_alarm_nyata()
    _CACHE.clear()


def sim_info(sim: dict | None) -> dict | None:
    if not sim:
        return None
    return {"id": sim["id"], "nama": sim["nama"], "sampai": sim["sampai"], "harapan": sim.get("harapan", []),
            "PERINGATAN": "INI SIMULASI UJI SISTEM, BUKAN KEJADIAN NYATA. Awali setiap pesan dengan [SIMULASI – bukan kejadian nyata]. "
                          "Jangan kirim siaran publik; kirim hanya ke petugas/grup uji."}


def cari_kecamatan(rows: list[dict], q: str) -> dict | None:
    n = norm(q)
    if not n:
        return None
    for r in rows:
        if norm(r.get("nama")) == n:
            return r
    for r in rows:
        if n in norm(r.get("nama")) or norm(r.get("nama")) in n:
            return r
    return None


# --------------------------------------------------------------------------- ringkasan teks (slash command / hook)

def teks_indeks(ix: dict, maks: int = 8) -> str:
    if ix.get("_error"):
        return f"Data indeks belum bisa dimuat: {ix['_error']}"
    rek = ix.get("rekapPerBahaya", {})
    def aktif(b):
        r = rek.get(b, {})
        return r.get("waspada", 0) + r.get("siaga", 0) + r.get("awas", 0)
    baris = [f"Status lingkungan Kab. Bekasi: {LABEL.get(ix.get('statusKabupaten'), '?').upper()}",
             "Kecamatan ≥ waspada per bahaya: " + " · ".join(f"{NAMA_BAHAYA[b]} {aktif(b)}" for b in NAMA_BAHAYA)]
    for k in ix.get("kecamatan", [])[:maks]:
        if k.get("status") == "normal":
            break
        bah = [f"{NAMA_BAHAYA[b]} {LABEL[s]}" for b, s in k.get("bahaya", {}).items() if rank(s)]
        baris.append(f"- {k['nama']}: {LABEL[k['status']]} (skor {k['skorTerpadu']}) – {', '.join(bah)}")
        for c in k.get("catatan", []):
            baris.append(f"  · {c}")
    if ix.get("sumberTidakAktif"):
        baris.append("Sumber belum aktif: " + "; ".join(ix["sumberTidakAktif"]))
    baris.append(f"Data: {ix.get('diperbarui', '-')}")
    return "\n".join(baris)


def teks_kecamatan(ix: dict, q: str) -> str:
    if ix.get("_error"):
        return f"Data indeks belum bisa dimuat: {ix['_error']}"
    k = cari_kecamatan(ix.get("kecamatan", []), q)
    if not k:
        return f'Kecamatan "{q}" tidak ditemukan.'
    baris = [f"{k['nama']}: {LABEL[k['status']]} · skor terpadu {k['skorTerpadu']}/18"]
    for b, s in k.get("bahaya", {}).items():
        f = "; ".join(k.get("faktor", {}).get(b, [])[:2])
        baris.append(f"- {NAMA_BAHAYA[b]}: {LABEL[s]}{' – ' + f if f else ''}")
    for c in k.get("catatan", []):
        baris.append(f"Catatan: {c}")
    baris.append("Informatif, bukan status resmi BPBD/DLH.")
    return "\n".join(baris)


# --------------------------------------------------------------------------- riwayat & deteksi eskalasi

def profil_home() -> Path:
    # <profil>/plugins/lingkungan/core.py → <profil> (dari lokasi file, sama untuk plugin dan watchdog)
    return Path(__file__).resolve().parents[2]


# Peran profil: "koordinator" (semua tool) atau satu agent spesialis bila profil dipasang sebagai bot terpisah.
TOOLSET_PERAN = {
    "koordinator": None,  # None = semua
    "banyu": set(),  # tool banjir ada di plugin siaga_banjir
    "semilir": {"lingkungan_udara"},
    "geni": {"lingkungan_titik_api"},
    "sinar": {"lingkungan_cuaca"},
    "lindu": {"lingkungan_gempa"},
}


def peran() -> str:
    """Isi file peran.txt di folder profil (dikirim paket profil agent); default koordinator."""
    try:
        p = (profil_home() / "peran.txt").read_text(encoding="utf-8").strip().lower()
        return p if p in TOOLSET_PERAN else "koordinator"
    except OSError:
        return "koordinator"


def db_path() -> Path:
    p = Path(os.environ["LINGKUNGAN_DB_PATH"]) if os.environ.get("LINGKUNGAN_DB_PATH") else profil_home() / "plugin-data" / "lingkungan" / "riwayat.db"
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def db() -> sqlite3.Connection:
    c = sqlite3.connect(db_path(), timeout=15)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript("""
        CREATE TABLE IF NOT EXISTS snapshot (modul TEXT, waktu TEXT, kecamatan_id TEXT, nama TEXT, status TEXT, faktor TEXT,
            PRIMARY KEY (modul, waktu, kecamatan_id));
        CREATE INDEX IF NOT EXISTS snap_kec ON snapshot (modul, kecamatan_id, waktu);
        CREATE TABLE IF NOT EXISTS alarm (modul TEXT, kecamatan_id TEXT, status TEXT, waktu TEXT, PRIMARY KEY (modul, kecamatan_id));
        CREATE TABLE IF NOT EXISTS gempa_terkirim (id TEXT PRIMARY KEY, waktu TEXT);
    """)
    return c


def simpan_snapshot(modul: str, rows: list[dict]) -> str:
    w = sekarang().replace(second=0, microsecond=0).isoformat()
    if sim_aktif():  # data simulasi tidak boleh mencemari riwayat & evaluasi
        return w
    with db() as c:
        c.executemany("INSERT OR REPLACE INTO snapshot VALUES (?,?,?,?,?,?)",
                      [(modul, w, r["id"], r.get("nama"), r.get("status", "normal"), json.dumps(r.get("faktor", []), ensure_ascii=False)) for r in rows])
        c.execute("DELETE FROM snapshot WHERE waktu < ?", ((sekarang() - timedelta(days=400)).isoformat(),))
    return w


def riwayat(modul: str, kecamatan: str | None = None, jam: int = 72) -> dict:
    if modul not in MODUL and modul != "multi":
        return {"error": f"Modul tidak dikenal. Pilihan: {', '.join(m for m in MODUL if m != 'gempa')}"}
    jam = max(1, min(int(jam or 72), 24 * 90))
    sejak = (sekarang() - timedelta(hours=jam)).isoformat()
    with db() as c:
        rows = c.execute("SELECT * FROM snapshot WHERE modul=? AND waktu>=? ORDER BY waktu", (modul, sejak)).fetchall()
    if not rows:
        return {"modul": modul, "jam": jam, "jumlahTitik": 0, "catatan": f"Belum ada riwayat. Riwayat diisi watchdog '{modul}'; pastikan job cron-nya aktif."}
    if kecamatan:
        n = norm(kecamatan)
        rows = [r for r in rows if norm(r["nama"]) == n or n in norm(r["nama"])]
        if not rows:
            return {"error": f'Tidak ada riwayat untuk "{kecamatan}".'}
        perubahan, prev = [], None
        for r in rows:
            if r["status"] != prev:
                perubahan.append({"waktu": r["waktu"], "status": r["status"], "faktor": json.loads(r["faktor"] or "[]")})
                prev = r["status"]
        return {"modul": modul, "kecamatan": rows[0]["nama"], "jam": jam, "jumlahTitik": len(rows), "statusSekarang": rows[-1]["status"],
                "puncak": max(rows, key=lambda r: rank(r["status"]))["status"], "perubahanStatus": perubahan[-30:]}
    per_waktu: dict[str, list] = {}
    for r in rows:
        per_waktu.setdefault(r["waktu"], []).append(r)
    ringkas, prev = [], None
    for w, rs in per_waktu.items():
        jml = {s: sum(1 for r in rs if r["status"] == s) for s in STATUS}
        terburuk = max(rs, key=lambda r: rank(r["status"]))["status"]
        sig = (terburuk, jml["siaga"] + jml["awas"])
        if sig != prev:
            ringkas.append({"waktu": w, "terburuk": terburuk, "jumlah": jml, "kecamatanSiagaAwas": [r["nama"] for r in rs if rank(r["status"]) >= 2]})
            prev = sig
    return {"modul": modul, "jam": jam, "jumlahTitik": len(per_waktu), "perubahan": ringkas[-30:]}


def deteksi_perubahan(modul: str, rows: list[dict], min_status: str | None = None, cooldown_jam: float = 3.0) -> dict:
    """Eskalasi: status naik ke ≥ min_status. Pemulihan: turun di bawah min_status setelah cooldown (cegah naik-turun)."""
    min_status = min_status or os.environ.get(f"LINGKUNGAN_MIN_{modul.upper().replace('-', '_')}") or MIN_DEFAULT.get(modul, "siaga")
    if min_status not in STATUS:
        min_status = "siaga"
    now = sekarang()
    eskalasi, pulih = [], []
    label, modul = modul, (("sim:" + modul) if sim_aktif() else modul)  # alarm simulasi terpisah dari alarm nyata
    with db() as c:
        lama = {r["kecamatan_id"]: r for r in c.execute("SELECT * FROM alarm WHERE modul=?", (modul,)).fetchall()}
        for r in rows:
            prev = lama.get(r["id"])
            pr, cr = (rank(prev["status"]) if prev else 0), rank(r.get("status"))
            if cr >= rank(min_status) and cr > pr:
                eskalasi.append({"kecamatan": r.get("nama"), "dari": prev["status"] if prev else "normal", "ke": r["status"], "faktor": r.get("faktor", [])})
                c.execute("INSERT OR REPLACE INTO alarm VALUES (?,?,?,?)", (modul, r["id"], r["status"], now.isoformat()))
            elif prev and pr >= rank(min_status) and cr < rank(min_status):
                if (now - datetime.fromisoformat(prev["waktu"])).total_seconds() / 3600 >= cooldown_jam:
                    pulih.append({"kecamatan": r.get("nama"), "dari": prev["status"], "ke": r.get("status")})
                    c.execute("DELETE FROM alarm WHERE modul=? AND kecamatan_id=?", (modul, r["id"]))
            elif prev and rank(min_status) <= cr < pr:
                c.execute("INSERT OR REPLACE INTO alarm VALUES (?,?,?,?)", (modul, r["id"], r["status"], prev["waktu"]))
    return {"modul": label, "ambang": min_status, "eskalasi": eskalasi, "pulih": pulih}


def gempa_baru(data: dict) -> list[dict]:
    """Gempa relevan (≥ waspada, 24 jam) yang belum pernah diumumkan."""
    baru = []
    pre = "sim:" if sim_aktif() else ""
    with db() as c:
        for g in data.get("relevan24Jam", []):
            gid = pre + g["id"]
            if c.execute("SELECT 1 FROM gempa_terkirim WHERE id=?", (gid,)).fetchone():
                continue
            c.execute("INSERT INTO gempa_terkirim VALUES (?,?)", (gid, sekarang().isoformat()))
            baru.append(g)
    return baru


# --------------------------------------------------------------------------- watchdog (dipanggil skrip cron)

def gerbang(wake: bool, konteks: dict | None = None, alasan: str | None = None) -> str:
    out = {"wakeAgent": wake}
    if wake and konteks is not None:
        sim = sim_info(sim_aktif())
        out["context"] = {"SIMULASI": sim, **konteks} if sim else konteks
    if alasan and not wake:
        out["reason"] = alasan[:200]
    baris = json.dumps(out, ensure_ascii=False)
    try:  # detak jantung & peringatan untuk halaman Laporan Tim (tak pernah menggagalkan watchdog)
        from aktivitas import catat_gerbang
    except ImportError:
        from .aktivitas import catat_gerbang  # type: ignore
    catat_gerbang(baris)
    return baris


# --------------------------------------------------------------------------- rapat agent (dipimpin Aang)
BAHAYA_AGEN = {"banjir": "banyu", "udara": "semilir", "titikApi": "geni", "cuacaEkstrem": "sinar", "gempa": "lindu"}


def mulai_rapat(topik: str, peserta: list[str] | None = None, sumber: str = "manual", jeda_menit: int = 0,
                mode: str = "rapat", pertanyaan: str = "", pembuka: bool = True) -> bool:
    """Jalankan scripts/rapat.py di latar (tidak menunggu). jeda_menit: cegah rapat otomatis berulang untuk topik sama.
    mode="tanya": Aang meneruskan satu pertanyaan ke agent, tiap agent menjawab dari botnya, lalu Aang merangkum."""
    if sumber != "manual" and os.environ.get("RAPAT_OTOMATIS", "1") == "0":
        return False
    skrip = profil_home() / "scripts" / "rapat.py"
    if not skrip.exists():
        return False
    if jeda_menit:
        cat = sim_path().with_name("rapat_terakhir.json")
        try:
            riw = json.loads(cat.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            riw = {}
        kunci = f"{sumber}:{topik}"
        if time.time() - riw.get(kunci, 0) < jeda_menit * 60:
            return False
        riw[kunci] = time.time()
        cat.parent.mkdir(parents=True, exist_ok=True)
        cat.write_text(json.dumps(riw), encoding="utf-8")
    cmd = [sys.executable, str(skrip), "--topik", topik, "--sumber", sumber, "--mode", mode] + (["--peserta", ",".join(peserta)] if peserta else []) \
        + (["--pertanyaan", pertanyaan] if pertanyaan else []) + ([] if pembuka else ["--tanpa-pembuka"])
    if os.environ.get("RAPAT_SINKRON") == "1":  # untuk uji
        subprocess.run(cmd, env=os.environ, timeout=600)
    else:
        subprocess.Popen(cmd, env=os.environ, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return True


def watchdog(modul: str) -> str:
    """Satu tick watchdog → baris JSON gerbang Hermes. Nol token bila tidak ada perubahan."""
    if modul == "gempa":
        d = ambil("gempa", ttl=0)
        if d.get("_error"):
            return gerbang(False, alasan=d["_error"])
        baru = gempa_baru(d)
        return gerbang(bool(baru), {"modul": "gempa", "gempaBaru": baru, "statusKabupaten": d.get("statusKabupaten")} if baru else None)

    if modul == "koordinator":
        ix = ambil("indeks", ttl=0)
        if ix.get("_error"):
            return gerbang(False, alasan=ix["_error"])
        kec = ix.get("kecamatan", [])
        multi = [{"id": k["id"], "nama": k["nama"], "status": k["status"] if k["jumlahBahayaAktif"] >= 2 else "normal",
                  "faktor": [f"{NAMA_BAHAYA[b]} {LABEL[s]}" for b, s in k["bahaya"].items() if rank(s)]} for k in kec]
        dini = [{"id": k["id"], "nama": k["nama"], "status": "siaga" if any("6 jam" in c for c in k.get("catatan", [])) else "normal",
                 "faktor": k.get("catatan", [])} for k in kec]
        simpan_snapshot("indeks", [{"id": k["id"], "nama": k["nama"], "status": k["status"], "faktor": [f"{b}:{s}" for b, s in k["bahaya"].items() if rank(s)]} for k in kec])
        u1, u2 = deteksi_perubahan("multi", multi), deteksi_perubahan("dini-banjir", dini)
        if not (u1["eskalasi"] or u2["eskalasi"]):
            return gerbang(False)
        if u1["eskalasi"] and not u2["eskalasi"]:
            # Bahaya ganda → Aang memimpin rapat dengan agent terkait (menggantikan pesan watchdog biasa).
            nama = {e["kecamatan"] for e in u1["eskalasi"]}
            terlibat = [k for k in kec if k["nama"] in nama]
            peserta = sorted({BAHAYA_AGEN[b] for k in terlibat for b, st in k["bahaya"].items() if rank(st) and b in BAHAYA_AGEN and b != "gempa"})
            topik = "bahaya ganda di " + ", ".join(k["nama"] for k in terlibat[:4]) + (f" +{len(terlibat) - 4}" if len(terlibat) > 4 else "")
            if peserta and mulai_rapat(topik, peserta, "ganda", jeda_menit=60):
                return gerbang(False, alasan="rapat bahaya ganda dimulai")
        return gerbang(True, {"modul": "koordinator", "statusKabupaten": ix.get("statusKabupaten"), "bahayaGanda": u1["eskalasi"],
                              "peringatanDiniBanjir": u2["eskalasi"], "top5": ix.get("top5", [])})

    d = ambil(modul, ttl=0)
    if d.get("_error"):
        return gerbang(False, alasan=d["_error"])
    if d.get("ok") is False:
        return gerbang(False, alasan=d.get("catatan") or "sumber belum aktif")
    rows = d.get("kecamatan", [])
    w = simpan_snapshot(modul, rows)
    u = deteksi_perubahan(modul, rows)
    if not u["eskalasi"] and not u["pulih"]:
        return gerbang(False)
    return gerbang(True, {"modul": modul, "waktuSnapshot": w, "waktuData": d.get("diperbarui"), **u,
                          "jumlahPerStatus": {s: sum(1 for r in rows if r.get("status") == s) for s in STATUS}})
