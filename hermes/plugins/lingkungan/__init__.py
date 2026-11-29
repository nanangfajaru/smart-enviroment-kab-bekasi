"""Plugin Hermes: Lingkungan – tim agent Smart Environment Kabupaten Bekasi.

Toolset per agent (dipakai cron untuk membatasi peran tiap agent spesialis):
  lingkungan_koordinator · lingkungan_udara · lingkungan_titik_api · lingkungan_cuaca · lingkungan_gempa · lingkungan_kekeringan
Hook pre_llm_call menyisipkan ringkasan Indeks Lingkungan Terpadu (hanya saat berubah).
Slash command /lingkungan [kecamatan] menampilkan status tanpa memanggil model.
"""

from __future__ import annotations

import logging
import time

from . import core, tools

logger = logging.getLogger(__name__)
_terakhir: dict[str, str] = {}
_snap: tuple[float, str] | None = None


def _teks() -> str | None:
    global _snap
    if _snap and time.time() - _snap[0] < 600:
        return _snap[1]
    ix = core.ambil("indeks")
    if ix.get("_error"):
        return None
    _snap = (time.time(), core.teks_indeks(ix))
    return _snap[1]


def _on_pre_llm_call(session_id: str = "", **kwargs):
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


def register(ctx):
    for toolset, name, handler, desc, props, req in tools.TOOLS:
        schema = {"name": name, "description": desc, "parameters": {"type": "object", "properties": props, "required": req}}
        ctx.register_tool(name=name, toolset=toolset, schema=schema, handler=handler)
    if ctx.get_config("inject_status", default=True):
        ctx.register_hook("pre_llm_call", _on_pre_llm_call)
    ctx.register_command("lingkungan", handler=_cmd, description="Indeks lingkungan terpadu Kab. Bekasi (tanpa AI)", args_hint="[kecamatan]")
