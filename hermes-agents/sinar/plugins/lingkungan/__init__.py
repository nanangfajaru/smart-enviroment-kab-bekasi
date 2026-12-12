"""Plugin Hermes: Lingkungan – tim agent Smart Environment Kabupaten Bekasi.

Toolset per agent (dipakai cron untuk membatasi peran tiap agent spesialis):
  lingkungan_koordinator · lingkungan_udara · lingkungan_titik_api · lingkungan_cuaca · lingkungan_gempa
Hook pre_llm_call menyisipkan ringkasan Indeks Lingkungan Terpadu (hanya saat berubah).
Slash command /lingkungan [kecamatan] menampilkan status tanpa memanggil model.
Slash command /simulasi [daftar | <skenario> [menit] | stop] menyalakan mode uji: semua agent & watchdog
membaca data skenario dari website (?sim=), memakai alarm terpisah, dan menandai pesan [SIMULASI].
"""

from __future__ import annotations

import logging
import re
import time

from . import core, tools

logger = logging.getLogger(__name__)
_terakhir: dict[str, str] = {}
_SISIP = True  # sisipkan konteks indeks (config inject_status)
_snap: tuple[float, str, str] | None = None


def _teks() -> str | None:
    global _snap
    sim = core.sim_aktif()
    kunci = sim["simid"] if sim else ""
    if _snap and _snap[2] == kunci and time.time() - _snap[0] < (60 if sim else 600):
        return _snap[1]
    ix = core.ambil("indeks")
    if ix.get("_error"):
        return None
    t = core.teks_indeks(ix)
    if sim:
        t = (f"⚠️ MODE SIMULASI AKTIF: {sim['nama']} (sampai {sim['sampai'][11:16]} WIB). Data di bawah adalah skenario uji, "
             "BUKAN kejadian nyata. Awali setiap pesan dengan [SIMULASI – bukan kejadian nyata] dan jangan kirim siaran publik.\n" + t)
    _snap = (time.time(), t, kunci)
    return t


_NIAT_RAPAT = re.compile(r"(?i)(\b(rapatkan|rapatin|diskusikan|diskusiin|musyawarahkan)\b|\b(ajak|kumpulkan|panggil)\s+(tim|semua|agent)\b"
                         r"|\b(ayo|yuk|mulai|adakan|bikin|buat|tolong|minta|coba|gelar)\s+(rapat|meeting|diskusi)\b|^\W*(aang\W+)?(rapat|meeting|diskusi)\b)")
_SISA = re.compile(r"(?i)\b(aang|koordinator|tolong|dong|ya|yuk|ayo|coba|mulai|adakan|bikin|buat|rapat(kan|in)?|meeting|diskusi(kan|in)?|"
                   r"musyawarah(kan)?|ajak|kumpulkan|tim|soal|tentang|mengenai|bahas)\b[,.!?]*")


def _rapat_langsung(pesan: str) -> dict | None:
    """'Aang, rapatkan kondisi hari ini' → rapat dimulai deterministik (tanpa bergantung model memanggil tool)."""
    if not pesan or pesan.lstrip().startswith("/") or not _NIAT_RAPAT.search(pesan):
        return None
    topik = re.sub(r"\s+", " ", _SISA.sub(" ", pesan)).strip(" ,.!?-") or "kondisi lingkungan hari ini"
    if not core.mulai_rapat(topik[:120], None, "manual", pembuka=False):
        return None
    # balasan ini sekaligus pembuka rapat: natural, tanpa menjelaskan proses
    return {"action": "block", "message": f"🧭 Koordinator (Aang):\nBaik, tim — kita bahas {topik}. Silakan laporkan kondisi bidang masing-masing."}


def _on_pre_llm_call(session_id: str = "", user_message: str = "", **kwargs):
    if core.peran() == "koordinator":
        try:
            r = _rapat_langsung(user_message or "")
            if r:
                return r
        except Exception as e:  # noqa: BLE001
            logger.warning("lingkungan: rapat langsung gagal: %s", e)
    if not _SISIP:
        return None
    try:
        t = _teks()
    except Exception as e:
        logger.debug("lingkungan: konteks gagal: %s", e)
        return None
    if not t or _terakhir.get(session_id) == t:
        return None
    _terakhir[session_id] = t
    if len(_terakhir) > 500:
        _terakhir.pop(next(iter(_terakhir)))
    return {"context": "[Konteks otomatis – Indeks Lingkungan Terpadu dari website pusat data; bukan status resmi]\n" + t}


def _cmd(raw_args: str) -> str:
    q = (raw_args or "").strip()
    ix = core.ambil("indeks")
    return core.teks_kecamatan(ix, q) if q else core.teks_indeks(ix) + "\n\nDetail: /lingkungan <kecamatan> · banjir: /siaga"


def _cmd_simulasi(raw_args: str) -> str:
    a = (raw_args or "").split()
    if not a or a[0] in ("status", "?"):
        s = core.sim_aktif()
        if not s:
            return "Mode simulasi: mati (data live).\nDaftar skenario: /simulasi daftar · mulai: /simulasi <id> [menit]"
        return (f"Mode simulasi AKTIF: {s['nama']} ({s['id']}) sampai {s['sampai'][11:16]} WIB.\n"
                "Yang seharusnya terjadi:\n" + "\n".join(f"• {h}" for h in s.get("harapan", [])) + "\nHentikan: /simulasi stop")
    if a[0] in ("stop", "berhenti", "off"):
        ada = core.sim_stop()
        return "Simulasi dihentikan. Agent kembali memakai data live; alarm simulasi dihapus." if ada else "Simulasi memang tidak aktif."
    if a[0] in ("daftar", "list"):
        kat = core.ambil("skenario")
        if kat.get("_error"):
            return "Daftar skenario tidak bisa dibaca: " + kat["_error"]
        return "Skenario simulasi:\n" + "\n".join(f"• {k['id']} – {k['nama']}" for k in kat.get("skenario", [])) + "\n\nMulai: /simulasi <id> [menit, default 30]"
    menit = int(a[1]) if len(a) > 1 and a[1].isdigit() else core.SIM_MENIT_DEFAULT
    s = core.sim_mulai(a[0], menit)
    if s.get("error"):
        return s["error"]
    global _snap
    _snap = None
    return (f"🧪 Simulasi AKTIF: {s['nama']} – berlaku {menit} menit (sampai {s['sampai'][11:16]} WIB).\n{s.get('ket') or ''}\n\n"
            "Watchdog akan bangun pada jadwal berikutnya; untuk langsung menguji jalankan di VPS:\n"
            "  smartenv-aang cron run <nama-job>\n\nYang seharusnya terjadi:\n" + "\n".join(f"• {h}" for h in s.get("harapan", []))
            + "\n\nAlarm simulasi terpisah dari alarm nyata dan riwayat tidak dicatat. Hentikan: /simulasi stop")


def _cmd_rapat(raw_args: str) -> str:
    topik = (raw_args or "").strip()
    if not topik:
        return ("Pakai: /rapat <topik>, mis. /rapat banjir Pebayuran atau /rapat kondisi hari ini.\n"
                "Aang memimpin diskusi singkat dengan agent terkait di grup petugas (maks 10 pesan).")
    if not core.mulai_rapat(topik, None, "manual", pembuka=False):
        return "Rapat tidak bisa dimulai (skrip rapat tidak ditemukan)."
    return f"🧭 Koordinator (Aang):\nBaik, tim — kita bahas {topik}. Silakan laporkan kondisi bidang masing-masing."


def register(ctx):
    boleh = core.TOOLSET_PERAN[core.peran()]  # profil agent terpisah hanya memegang tool bidangnya
    for toolset, name, handler, desc, props, req in tools.TOOLS:
        if boleh is not None and toolset not in boleh and name not in ("lingkungan_sumber", "lingkungan_prakiraan"):
            continue
        schema = {"name": name, "description": desc, "parameters": {"type": "object", "properties": props, "required": req}}
        ctx.register_tool(name=name, toolset=toolset, schema=schema, handler=handler)
    if core.peran() == "koordinator":
        global _SISIP
        _SISIP = bool(ctx.get_config("inject_status", default=True))
        ctx.register_hook("pre_llm_call", _on_pre_llm_call)
    ctx.register_command("lingkungan", handler=_cmd, description="Indeks lingkungan terpadu Kab. Bekasi (tanpa AI)", args_hint="[kecamatan]")
    if core.peran() == "koordinator":
        ctx.register_command("rapat", handler=_cmd_rapat, description="Aang memimpin rapat agent di grup petugas", args_hint="<topik>")
    ctx.register_command("simulasi", handler=_cmd_simulasi, description="Mode uji pemicu agent dengan skenario bahaya buatan",
                         args_hint="[daftar | <skenario> [menit] | stop]")
