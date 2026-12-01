#!/usr/bin/env python3
"""Atur perilaku bot di grup Telegram untuk semua profil tim (Aang + 5 agent).

- Sapaan ke semua ("halo semua", "pagi tim", "makasih teman-teman") → semua bot membalas singkat.
- Nama agent disebut ("Banyu, ..."), @mention, atau pesannya dibalas → agent itu menjawab.
- Aang (Koordinator) menjawab SEMUA pesan yang tidak menyebut agent lain, jadi selalu ada yang menanggapi.
Chat pribadi ke bot tetap dijawab seperti biasa.

    python3 hermes-agents/atur_grup.py && hermes gateway restart

Jalankan ulang setiap kali ada agent yang baru diberi / dicabut bot-nya.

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
def pola_aang(punya_bot: list[str]) -> list[str]:
    """Aang menjawab semua pesan yang tidak menyebut agent BERBOT. Agent tanpa bot (mis. Lindu) ikut 'dijawab' Aang."""
    umum = [r"(?is)^(?!.*\b(" + "|".join(punya_bot) + r")\b)."] if punya_bot else [r"(?s)."]
    return umum + [r"(?i)\b(aang|koordinator)\b"] + SAPAAN_SEMUA


POLA = {
    "aang": pola_aang(AGEN),
    **{a: [rf"(?i)\b{a}\b"] + SAPAAN_SEMUA for a in AGEN},
}


def punya_token(cfg_dir: Path) -> bool:
    try:
        return any(re.match(r"\s*(export\s+)?TELEGRAM_BOT_TOKEN\s*=\s*\S", b) for b in (cfg_dir / ".env").read_text(encoding="utf-8").splitlines())
    except OSError:
        return False
AWAL, AKHIR = "# >>> atur_grup (hermes-agents/atur_grup.py)", "# <<< atur_grup"


def blok(nama: str, pola_khusus: list[str] | None = None) -> str:
    pola = "\n".join(f"    - '{p}'" for p in (pola_khusus or POLA[nama]))
    return (f"{AWAL}\n# Grup Telegram: Aang menjawab pesan umum; agent menjawab bila namanya disebut; sapaan ke semua dibalas semua.\n"
            f"telegram:\n  require_mention: true\n  exclusive_bot_mentions: true  # '@botX ...' hanya diproses botX\n"
            f"  mention_patterns:\n{pola}\n{AKHIR}\n")


def terapkan(s: str, nama: str, pola_khusus: list[str] | None = None) -> tuple[str, str]:
    """Kembalikan (isi baru, keterangan)."""
    baru = blok(nama, pola_khusus)
    lama = re.compile(r"(?ms)^# >>> atur_grup.*?^# <<< atur_grup\n?|^# Grup Telegram: jawab hanya.*?\n(?=\S|\Z)(?:telegram:\n(?:[ ]+.*\n?)*)?")
    if lama.search(s):
        return lama.sub(lambda _m: baru, s, count=1), "diperbarui"
    if re.search(r"(?m)^telegram:", s):
        return s, "LEWATI"
    return s.rstrip("\n") + "\n\n" + baru, "ditambahkan"


def main() -> None:
    profil = Path.home() / ".hermes" / "profiles"
    berbot = [a for a in AGEN if punya_token(profil / f"smartenv-{a}")]
    tanpa = [a for a in AGEN if a not in berbot]
    if tanpa:
        print(f"• Agent tanpa bot ({', '.join(tanpa)}): pesan yang menyebut mereka dijawab Aang (Aang meneruskan lewat tim_tanya_agent).")
    for nama in POLA:
        cfg = profil / f"smartenv-{nama}" / "config.yaml"
        if not cfg.exists():
            print(f"- smartenv-{nama}: belum terpasang, dilewati")
            continue
        baru, ket = terapkan(cfg.read_text(encoding="utf-8"), nama, pola_aang(berbot) if nama == "aang" else None)
        if ket == "LEWATI":
            print(f"! smartenv-{nama}: config.yaml punya bagian 'telegram:' buatan lain — ganti manual dengan:\n{blok(nama, pola_aang(berbot) if nama == 'aang' else None)}")
            continue
        cfg.write_text(baru, encoding="utf-8")
        print(f"✓ smartenv-{nama}: aturan grup {ket}")
    print("\nLanjutkan: hermes gateway restart")


if __name__ == "__main__":
    main()
