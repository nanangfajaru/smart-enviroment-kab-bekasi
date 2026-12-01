#!/usr/bin/env python3
"""Atur perilaku bot di grup Telegram untuk semua profil tim (Aang + 5 agent).

- Sapaan ke semua ("halo semua", "pagi tim", "makasih teman-teman") → semua bot membalas singkat.
- Nama agent disebut ("Banyu, ..."), @mention, atau pesannya dibalas → agent itu menjawab.
- Aang (Koordinator) menjawab SEMUA pesan yang tidak menyebut agent lain, jadi selalu ada yang menanggapi.
Chat pribadi ke bot tetap dijawab seperti biasa.

    python3 hermes-agents/atur_grup.py && hermes gateway restart

Blok ditandai komentar "atur_grup" sehingga aman dijalankan ulang (diperbarui, tidak dobel).
"""
from __future__ import annotations

import re
from pathlib import Path

AGEN = ["banyu", "semilir", "geni", "sinar", "lindu"]
_SAPA = r"(halo|hallo|hai|hi|hello|hey|pagi|siang|sore|malam|met\s+\w+|selamat\s+\w+|assalamu\w*|permisi|terima\s*kasih|makasih|thanks|thx)"
_SEMUA = r"(semua(nya)?|kalian|guys|teman[- ]?teman|kawan[- ]?kawan|rekan[- ]?rekan|tim|team|all|para\s+agent|agent[- ]?agent)"
SAPAAN_SEMUA = [
    rf"(?i)^\W*{_SAPA}\b[^?\n]{{0,40}}\b{_SEMUA}\b",   # "halo semua", "selamat pagi tim", "makasih ya teman-teman"
    rf"(?i)^\W*{_SEMUA}\W+{_SAPA}\b",                 # "tim, selamat pagi"
]
POLA = {
    # Aang: semua pesan yang TIDAK menyebut agent lain, atau yang menyebut Aang/koordinator
    "aang": [r"(?is)^(?!.*\b(" + "|".join(AGEN) + r")\b).", r"(?i)\b(aang|koordinator)\b"] + SAPAAN_SEMUA,
    **{a: [rf"(?i)\b{a}\b"] + SAPAAN_SEMUA for a in AGEN},
}
AWAL, AKHIR = "# >>> atur_grup (hermes-agents/atur_grup.py)", "# <<< atur_grup"


def blok(nama: str) -> str:
    pola = "\n".join(f"    - '{p}'" for p in POLA[nama])
    return (f"{AWAL}\n# Grup Telegram: Aang menjawab pesan umum; agent menjawab bila namanya disebut; sapaan ke semua dibalas semua.\n"
            f"telegram:\n  require_mention: true\n  exclusive_bot_mentions: true  # '@botX ...' hanya diproses botX\n"
            f"  mention_patterns:\n{pola}\n{AKHIR}\n")


def terapkan(s: str, nama: str) -> tuple[str, str]:
    """Kembalikan (isi baru, keterangan)."""
    lama = re.compile(r"(?ms)^# >>> atur_grup.*?^# <<< atur_grup\n?|^# Grup Telegram: jawab hanya.*?\n(?=\S|\Z)(?:telegram:\n(?:[ ]+.*\n?)*)?")
    if lama.search(s):
        return lama.sub(lambda _m: blok(nama), s, count=1), "diperbarui"
    if re.search(r"(?m)^telegram:", s):
        return s, "LEWATI"
    return s.rstrip("\n") + "\n\n" + blok(nama), "ditambahkan"


def main() -> None:
    profil = Path.home() / ".hermes" / "profiles"
    for nama in POLA:
        cfg = profil / f"smartenv-{nama}" / "config.yaml"
        if not cfg.exists():
            print(f"- smartenv-{nama}: belum terpasang, dilewati")
            continue
        baru, ket = terapkan(cfg.read_text(encoding="utf-8"), nama)
        if ket == "LEWATI":
            print(f"! smartenv-{nama}: config.yaml punya bagian 'telegram:' buatan lain — ganti manual dengan:\n{blok(nama)}")
            continue
        cfg.write_text(baru, encoding="utf-8")
        print(f"✓ smartenv-{nama}: aturan grup {ket}")
    print("\nLanjutkan: hermes gateway restart")


if __name__ == "__main__":
    main()
