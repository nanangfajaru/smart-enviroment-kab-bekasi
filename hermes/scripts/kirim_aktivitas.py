#!/usr/bin/env python3
"""Rangkum aktivitas tim agent (7 hari) dan kirim ke website → halaman "Dunia Tim Agent" bagian Laporan Tim.

Tanpa LLM. Dijalankan cron `aktivitas-sinkron` (Aang, tiap 10 menit) dan otomatis setelah setiap rapat.
Membaca <profil>/plugin-data/aktivitas/aktivitas.jsonl milik Aang dan semua profil smartenv-<agent>.

Keterlambatan dihitung dari:
  • watchdog: jeda antar-cek > 1,5 × jadwalnya (mis. Banyu tiap 15 menit → telat bila > 22,5 menit)
  • rapat/tanya-tim: jawaban > 2 menit, tidak menjawab, atau harus dijawab Aang (bot belum ada)

    python3 kirim_aktivitas.py            # kirim (butuh AKTIVITAS_TOKEN & SMARTENV_BASE_URL di .env Aang)
    python3 kirim_aktivitas.py --cetak    # tampilkan rangkuman saja
Baris terakhir stdout = JSON gerbang Hermes ({"wakeAgent": false}) — cron ini tidak pernah membangunkan model.
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path(__file__).resolve().parents[1]
PROFIL = HOME.parent
HARI = 7
BATAS_JAWAB_DTK = 120
FAKTOR_TELAT = 1.5
WIB = timezone(timedelta(hours=7))

AGEN = {  # id → (nama, bidang, emoji, profil, nama job watchdog)
    "aang": ("Aang", "Koordinator", "🧭", HOME, "koordinator-watchdog"),
    "banyu": ("Banyu", "Agent Banjir", "🌊", PROFIL / "smartenv-banyu", "banjir-watchdog"),
    "semilir": ("Semilir", "Agent Kualitas Udara", "🌫️", PROFIL / "smartenv-semilir", "udara-watchdog"),
    "geni": ("Geni", "Agent Titik Api", "🔥", PROFIL / "smartenv-geni", "titik-api-watchdog"),
    "sinar": ("Sinar", "Agent Cuaca Ekstrem", "⛈️", PROFIL / "smartenv-sinar", "cuaca-watchdog"),
    "lindu": ("Lindu", "Agent Gempa", "🌐", PROFIL / "smartenv-lindu", "gempa-watchdog"),
}


def baca_env(p: Path) -> dict:
    out = {}
    try:
        for b in p.read_text(encoding="utf-8").splitlines():
            b = b.strip()
            if b and not b.startswith("#") and "=" in b:
                k, v = b.split("=", 1)
                out[k.strip().removeprefix("export ").strip()] = v.split(" #")[0].strip().strip('"').strip("'")
    except OSError:
        pass
    return out


def model_profil(prof: Path) -> str | None:
    """Model dari config.yaml profil: `model: x` atau blok `model:` → `default:` (tanpa provider). Tidak pernah raise."""
    try:
        baris = (prof / "config.yaml").read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    dalam = False
    for b in baris:
        m = re.match(r"^model:\s*(\S.*)$", b)
        if m and not m.group(1).startswith("#"):
            return m.group(1).strip().strip("'\"") or None
        if re.match(r"^model:\s*(#.*)?$", b):
            dalam = True
            continue
        if dalam:
            if b and not b[0].isspace() and not b.lstrip().startswith("#"):
                break
            m = re.match(r"^\s+default:\s*(\S.*)$", b)
            if m:
                return m.group(1).split(" #")[0].strip().strip("'\"") or None
    return None


def waktu(s: str) -> datetime | None:
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None


def menit_jadwal(s) -> float | None:
    """Interval jadwal dalam menit. Hermes menyimpan jadwal dalam beberapa bentuk: "every 15m", ekspresi cron
    ("*/15 * * * *", "0 * * * *"), atau objek ({"every": "15m"}, {"minutes": 15}, {"kind": "interval", "seconds": 900})."""
    if isinstance(s, dict):
        for k, kali in (("minutes", 1), ("menit", 1), ("seconds", 1 / 60), ("hours", 60), ("interval_minutes", 1)):
            if isinstance(s.get(k), (int, float)) and s[k] > 0:
                return s[k] * kali
        for k in ("every", "interval", "expr", "expression", "cron", "schedule", "value", "display"):
            if s.get(k):
                v = menit_jadwal(s[k])
                if v:
                    return v
        return None
    t = str(s or "").strip().lower()
    m = re.match(r"(?:every\s+)?(\d+)\s*(m|min|mins|minute|minutes|h|hr|hour|hours|d|day|days)\b", t)
    if m:
        return int(m.group(1)) * (1 if m.group(2).startswith("m") else 60 if m.group(2).startswith("h") else 1440)
    f = t.split()
    if len(f) == 5:
        mi, jam = f[0], f[1]
        if mi.startswith("*/") and mi[2:].isdigit() and jam == "*":
            return int(mi[2:])
        if mi == "*" and jam == "*":
            return 1
        if mi.isdigit() and jam == "*":
            return 60
        if mi.isdigit() and jam.startswith("*/") and jam[2:].isdigit():
            return int(jam[2:]) * 60
    return None


def info_jadwal(profil: Path, nama_job: str) -> dict:
    """Interval & status aktif job watchdog dari cron/jobs.json profil (bentuk field Hermes bisa berbeda antarversi)."""
    try:
        jobs = json.loads((profil / "cron" / "jobs.json").read_text(encoding="utf-8")).get("jobs", [])
    except (OSError, ValueError):
        return {"ada": False}
    j = next((x for x in jobs if x.get("name") == nama_job), None)
    if not j:
        return {"ada": False}
    aktif = None
    for k, mati in (("enabled", False), ("paused", True), ("active", False)):
        if k in j:
            aktif = j[k] != mati
    if str(j.get("state", "")).lower() in ("paused", "disabled"):
        aktif = False
    return {"ada": True, "nama": nama_job, "menit": menit_jadwal(j.get("schedule")), "aktif": aktif}


def muat(mulai: datetime) -> list[dict]:
    ev, dilihat = [], set()
    for aid, (*_, prof, _job) in AGEN.items():
        f = prof / "plugin-data" / "aktivitas" / "aktivitas.jsonl"
        if f in dilihat or not f.exists():
            continue
        dilihat.add(f)
        for b in f.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                e = json.loads(b)
            except ValueError:
                continue
            t = waktu(e.get("t"))
            if t and t >= mulai - timedelta(days=1):   # +1 hari untuk menghitung jeda pertama
                e["_t"] = t
                ev.append(e)
    return sorted(ev, key=lambda e: e["_t"])


def rangkum(sekarang: datetime | None = None) -> dict:
    now = sekarang or datetime.now(timezone.utc)
    mulai = now - timedelta(days=HARI)
    ev = muat(mulai)
    hari = [(now.astimezone(WIB) - timedelta(days=HARI - 1 - i)).date() for i in range(HARI)]
    idx = {d: i for i, d in enumerate(hari)}
    harian = {"tanggal": [d.isoformat() for d in hari], "laporan": {}, "telat": {}}
    agen_out, kejadian = [], []

    for aid, (nama, bidang, emoji, prof, job) in AGEN.items():
        mine = [e for e in ev if e.get("agen") == aid]
        jad = info_jadwal(prof, job)
        lap, tel = [0] * HARI, [0] * HARI
        cek = [e for e in mine if e.get("jenis") == "cek"]
        telat_cek, maks_gap, tepat = 0, 0.0, 0
        iv = jad.get("menit")
        for a, b in zip(cek, cek[1:]):
            if b["_t"] < mulai:
                continue
            gap = (b["_t"] - a["_t"]).total_seconds() / 60
            if iv and gap > iv * FAKTOR_TELAT:
                telat_cek += 1
                maks_gap = max(maks_gap, gap)
                i = idx.get(b["_t"].astimezone(WIB).date())
                if i is not None:
                    tel[i] += 1
                kejadian.append({"t": b["_t"].isoformat(), "agen": aid, "jenis": "telat",
                                 "judul": f"terlambat cek {round(gap)} menit (jadwal tiap {iv:g} menit)"})
            else:
                tepat += 1
        cek_7 = [e for e in cek if e["_t"] >= mulai]
        terakhir_cek = cek[-1]["_t"] if cek else None
        telat_sekarang = bool(iv and terakhir_cek and jad.get("aktif") is not False and (now - terakhir_cek).total_seconds() / 60 > iv * FAKTOR_TELAT)

        per = [e for e in mine if e.get("jenis") == "peringatan" and e["_t"] >= mulai]
        jaw = [e for e in mine if e.get("jenis") == "jawab" and e["_t"] >= mulai]
        jaw_telat = [e for e in jaw if (e.get("durasi") or 0) > BATAS_JAWAB_DTK]
        gagal = [e for e in jaw if e.get("gagal")]
        lewat = [e for e in jaw if e.get("lewat_aang")]
        for e in per + jaw:
            i = idx.get(e["_t"].astimezone(WIB).date())
            if i is not None:
                lap[i] += 1
        for e in jaw_telat + gagal + lewat:
            i = idx.get(e["_t"].astimezone(WIB).date())
            if i is not None:
                tel[i] += 1
        for e in per:
            kejadian.append({"t": e["_t"].isoformat(), "agen": aid, "jenis": "peringatan", "judul": e.get("judul", ""),
                             "status": e.get("status"), "sim": bool(e.get("sim"))})
        for e in gagal:
            kejadian.append({"t": e["_t"].isoformat(), "agen": aid, "jenis": "telat", "judul": f"tidak menjawab di {('rapat' if e.get('mode') == 'rapat' else 'tanya-tim')}"})
        for e in jaw_telat:
            if not e.get("gagal"):
                kejadian.append({"t": e["_t"].isoformat(), "agen": aid, "jenis": "telat", "judul": f"menjawab lambat ({round(e['durasi'])} detik)"})
        harian["laporan"][aid], harian["telat"][aid] = lap, tel

        dur = [e["durasi"] for e in jaw if isinstance(e.get("durasi"), (int, float)) and not e.get("gagal")]
        if not jad.get("ada"):
            keadaan = "tanpa jadwal"
        elif jad.get("aktif") is False:
            keadaan = "jadwal dijeda"
        elif not cek:
            keadaan = "belum melapor"
        elif telat_sekarang:
            keadaan = "terlambat"
        else:
            keadaan = "tepat waktu"
        akhir = per[-1] if per else None
        total_telat = telat_cek + len(jaw_telat) + len(gagal) + len(lewat)
        agen_out.append({
            "id": aid, "nama": nama, "bidang": bidang, "emoji": emoji, "keadaan": keadaan, "model": model_profil(prof),
            "jadwal": {"nama": job, "menit": iv, "aktif": jad.get("aktif")} if jad.get("ada") else None,
            "cek": len(cek_7), "tepatWaktuPersen": round(100 * tepat / (tepat + telat_cek)) if tepat + telat_cek else None,
            "terakhirCek": terakhir_cek.isoformat() if terakhir_cek else None,
            "peringatan": len(per), "jawaban": len(jaw), "laporan": len(per) + len(jaw),
            "telat": {"total": total_telat, "cek": telat_cek, "jawabLambat": len(jaw_telat), "tidakMenjawab": len(gagal), "dijawabAang": len(lewat),
                      "maksJedaMenit": round(maks_gap) if maks_gap else None},
            "rataResponsDetik": round(sum(dur) / len(dur)) if dur else None,
            "peringatanTerakhir": {"t": akhir["_t"].isoformat(), "judul": akhir.get("judul"), "status": akhir.get("status"), "sim": bool(akhir.get("sim"))} if akhir else None,
        })

    rapat = [e for e in ev if e.get("jenis") == "rapat" and e["_t"] >= mulai]
    for e in rapat:
        kejadian.append({"t": e["_t"].isoformat(), "agen": "aang", "jenis": "rapat" if e.get("mode") == "rapat" else "tanya",
                         "judul": e.get("judul", ""), "peserta": e.get("peserta", []), "kesimpulan": e.get("kesimpulan", ""),
                         "sim": bool(e.get("sim")), "sumber": e.get("sumber")})
    kejadian.sort(key=lambda k: k["t"], reverse=True)
    telat_ev = [k for k in kejadian if k["jenis"] == "telat"][:8]        # linimasa: semua peringatan & rapat, 8 keterlambatan terbaru
    kejadian = [k for k in kejadian if k["jenis"] != "telat" or k in telat_ev]

    total = {"peringatan": sum(a["peringatan"] for a in agen_out), "rapat": sum(1 for e in rapat if e.get("mode") == "rapat"),
             "tanya": sum(1 for e in rapat if e.get("mode") != "rapat"), "telat": sum(a["telat"]["total"] for a in agen_out),
             "simulasi": sum(1 for k in kejadian if k.get("sim")), "laporan": sum(a["laporan"] for a in agen_out)}
    return {"dibuat": now.isoformat(timespec="seconds"), "periodeHari": HARI, "batas": {"faktorJadwal": FAKTOR_TELAT, "jawabDetik": BATAS_JAWAB_DTK},
            "agen": agen_out, "harian": harian, "total": total, "ringkasan": ringkasan(agen_out, total, kejadian, now),
            "kejadian": kejadian[:40]}


def relatif(t: str, now: datetime) -> str:
    d = now - (waktu(t) or now)
    m = int(d.total_seconds() // 60)
    return "baru saja" if m < 2 else f"{m} menit lalu" if m < 60 else f"{m // 60} jam lalu" if m < 1440 else f"{m // 1440} hari lalu"


def ringkasan(agen: list[dict], total: dict, kejadian: list[dict], now: datetime) -> str:
    if not total["laporan"] and not any(a["cek"] for a in agen):
        return "Belum ada aktivitas tercatat 7 hari terakhir. Aktifkan jadwal watchdog agent agar laporan mulai terkumpul."
    k = [f"7 hari terakhir: {total['peringatan']} peringatan, {total['rapat']} rapat, dan {total['tanya']} tanya-tim"
         + (f" (termasuk {total['simulasi']} kejadian uji simulasi)" if total["simulasi"] else "") + "."]
    aktif = max(agen, key=lambda a: a["laporan"])
    if aktif["laporan"]:
        k.append(f"Paling aktif: {aktif['nama']} ({aktif['laporan']} laporan).")
    telat = sorted([a for a in agen if a["telat"]["total"]], key=lambda a: -a["telat"]["total"])
    k.append("Keterlambatan: " + ", ".join(f"{a['nama']} {a['telat']['total']}×" for a in telat) + "." if telat else "Semua agent melapor tepat waktu.")
    skrg = [a["nama"] for a in agen if a["keadaan"] == "terlambat"]
    if skrg:
        k.append(f"Saat ini terlambat: {', '.join(skrg)}.")
    per = next((x for x in kejadian if x["jenis"] == "peringatan"), None)
    if per:
        nm = next(a["nama"] for a in agen if a["id"] == per["agen"])
        k.append(f"Peringatan terakhir: {per['judul']} ({nm}, {relatif(per['t'], now)}).")
    rp = next((x for x in kejadian if x["jenis"] in ("rapat", "tanya")), None)
    if rp and rp.get("kesimpulan"):
        k.append(f"Kesimpulan {'rapat' if rp['jenis'] == 'rapat' else 'tanya-tim'} terakhir: {rp['kesimpulan'][:220].rstrip()}")
    return " ".join(k)


def kirim(data: dict) -> str:
    env = {**baca_env(HOME / ".env"), **{k: v for k, v in os.environ.items() if k in ("AKTIVITAS_TOKEN", "SMARTENV_BASE_URL")}}
    tok, base = env.get("AKTIVITAS_TOKEN"), (env.get("SMARTENV_BASE_URL") or "https://smart-enviroment-kab-bekasi.vercel.app").rstrip("/")
    if not tok:
        return "AKTIVITAS_TOKEN belum diisi di .env Aang"
    req = urllib.request.Request(base + "/api/aktivitas-agent", data=json.dumps(data, ensure_ascii=False).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return "terkirim" if r.status == 200 else f"HTTP {r.status}"
    except Exception as e:  # noqa: BLE001
        return f"gagal kirim: {str(e)[:150]}"


if __name__ == "__main__":
    data = rangkum()
    if "--cetak" in sys.argv:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    else:
        print(json.dumps({"wakeAgent": False, "reason": kirim(data)}, ensure_ascii=False))
