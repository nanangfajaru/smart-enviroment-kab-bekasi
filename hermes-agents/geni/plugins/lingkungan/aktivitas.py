"""Catatan aktivitas tim agent (tanpa LLM) untuk halaman "Laporan Tim" di website.

Setiap profil menulis ke <profil>/plugin-data/aktivitas/aktivitas.jsonl:
  cek         satu tick watchdog (detak jantung: dipakai menghitung keterlambatan)
  peringatan  watchdog membangunkan agent karena ada perubahan (eskalasi / pemulihan / gempa baru)
  jawab       giliran agent dalam rapat / tanya-tim (durasi, gagal, dijawab Aang)
  rapat       ringkasan satu rapat / tanya-tim (topik, peserta, kesimpulan Aang)
scripts/kirim_aktivitas.py (profil Aang) merangkum semua file ini dan mengirimkannya ke website.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

MAKS_BARIS = 6000
NAMA_PERAN = {"koordinator": "aang"}
MODUL_JUDUL = {"banjir": "Banjir", "udara": "Kualitas udara", "titik-api": "Titik api", "cuaca-ekstrem": "Cuaca ekstrem",
               "gempa": "Gempa", "koordinator": "Terpadu"}
LABEL = {"normal": "Normal", "waspada": "Waspada", "siaga": "Siaga", "awas": "Awas"}


def _home() -> Path:
    return Path(__file__).resolve().parents[2]


def _berkas(home: Path | None = None) -> Path:
    return (home or _home()) / "plugin-data" / "aktivitas" / "aktivitas.jsonl"


def agen_profil(home: Path | None = None) -> str:
    try:
        p = ((home or _home()) / "peran.txt").read_text(encoding="utf-8").strip().lower()
    except OSError:
        p = "koordinator"
    return NAMA_PERAN.get(p, p or "aang")


def catat(jenis: str, agen: str | None = None, home: Path | None = None, **data) -> None:
    """Tambah satu baris; tidak pernah melempar galat (watchdog tidak boleh gagal karena log)."""
    if os.environ.get("AKTIVITAS_MATI") == "1":
        return
    try:
        f = _berkas(home)
        f.parent.mkdir(parents=True, exist_ok=True)
        baris = {"t": datetime.now(timezone.utc).isoformat(timespec="seconds"), "agen": agen or agen_profil(home), "jenis": jenis,
                 **{k: v for k, v in data.items() if v is not None}}
        with open(f, "a", encoding="utf-8") as out:
            out.write(json.dumps(baris, ensure_ascii=False) + "\n")
        if f.stat().st_size > 3_000_000:  # pangkas: simpan baris terbaru saja
            sisa = f.read_text(encoding="utf-8").splitlines()[-MAKS_BARIS:]
            f.write_text("\n".join(sisa) + "\n", encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass


def _judul(ctx: dict) -> tuple[str, str | None]:
    """Judul singkat + status tertinggi dari konteks gerbang watchdog."""
    modul = MODUL_JUDUL.get(str(ctx.get("modul", "")).replace("sim:", ""), "Banjir" if "eskalasi" in ctx else "Peringatan")
    esk, pulih = ctx.get("eskalasi") or [], ctx.get("pulih") or []
    if ctx.get("gempaBaru"):
        g = ctx["gempaBaru"][0]
        sk = ctx.get("statusKabupaten")
        return f"Gempa M{g.get('magnitudo', '?')} {g.get('wilayah', '')}".strip(), g.get("level") or (sk if isinstance(sk, str) else None)
    if ctx.get("bahayaGanda") or ctx.get("peringatanDiniBanjir"):
        n = len(ctx.get("bahayaGanda") or []) + len(ctx.get("peringatanDiniBanjir") or [])
        return f"Terpadu: {n} kecamatan bahaya ganda / dini banjir", None
    urut = ["normal", "waspada", "siaga", "awas"]
    top = max((e.get("ke", "normal") for e in esk), key=lambda s: urut.index(s) if s in urut else 0, default=None)
    bagian = []
    if esk:
        nama = ", ".join(e.get("kecamatan", "?") for e in esk[:3]) + (f" +{len(esk) - 3}" if len(esk) > 3 else "")
        bagian.append(f"{LABEL.get(top, top)} di {nama}")
    if pulih:
        bagian.append(f"{len(pulih)} kecamatan pulih")
    return f"{modul}: " + ("; ".join(bagian) or "perubahan status"), top


def catat_gerbang(baris_json: str, home: Path | None = None) -> None:
    """Dipanggil watchdog sesaat sebelum mencetak baris gerbang."""
    try:
        g = json.loads(baris_json)
    except ValueError:
        return
    ctx = g.get("context") or {}
    sim = bool(isinstance(ctx, dict) and ctx.get("SIMULASI"))
    catat("cek", home=home, wake=bool(g.get("wakeAgent")), alasan=(g.get("reason") or None), sim=sim or None)
    if g.get("wakeAgent") and isinstance(ctx, dict):
        judul, status = _judul(ctx)
        catat("peringatan", home=home, judul=judul, status=status, sim=sim or None)
