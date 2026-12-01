#!/usr/bin/env python3
"""Atur perilaku bot di grup Telegram untuk semua profil tim (Aang + 5 agent).

Setiap bot hanya menjawab di grup bila DIPANGGIL: namanya disebut ("Banyu, ..."), di-@mention,
pesannya dibalas, atau /perintah@namabot. Chat pribadi ke bot tetap dijawab seperti biasa.

    python3 hermes-agents/atur_grup.py          # terapkan ke semua profil yang terpasang
    hermes gateway restart

Blok yang ditulis ditandai komentar "atur_grup" sehingga aman dijalankan ulang (diperbarui, tidak dobel).
"""
import re
from pathlib import Path

PROFIL = Path.home() / ".hermes" / "profiles"
POLA = {  # pola nama pemanggil (regex, tidak peka huruf besar/kecil)
    "aang": [r"\b(aang|koordinator)\b", r"^\s*/(rapat|simulasi|lingkungan|siaga|aang|banyu|semilir|geni|sinar|lindu)\b"],
    "banyu": [r"\bbanyu\b"],
    "semilir": [r"\bsemilir\b"],
    "geni": [r"\bgeni\b"],
    "sinar": [r"\bsinar\b"],
    "lindu": [r"\blindu\b"],
}
AWAL, AKHIR = "# >>> atur_grup (dibuat hermes-agents/atur_grup.py)", "# <<< atur_grup"


def blok(nama: str) -> str:
    pola = "\n".join(f"    - '(?i){p}'" for p in POLA[nama])
    return (f"{AWAL}\ntelegram:\n  require_mention: true        # di grup hanya menjawab bila dipanggil\n"
            f"  exclusive_bot_mentions: true  # '@botA ...' hanya diproses botA\n  mention_patterns:\n{pola}\n{AKHIR}\n")


for nama in POLA:
    cfg = PROFIL / f"smartenv-{nama}" / "config.yaml"
    if not cfg.exists():
        print(f"- smartenv-{nama}: belum terpasang, dilewati")
        continue
    s = cfg.read_text(encoding="utf-8")
    if AWAL in s:
        s = re.sub(re.escape(AWAL) + r".*?" + re.escape(AKHIR) + r"\n?", lambda _m: blok(nama), s, flags=re.S)
    elif re.search(r"(?m)^telegram:", s) and re.search(r"(?m)^  require_mention: true", s):
        print(f"✓ smartenv-{nama}: sudah diatur dari paket profil")
        continue
    elif re.search(r"(?m)^telegram:", s):
        print(f"! smartenv-{nama}: config.yaml sudah punya bagian 'telegram:' buatan lain — tambahkan manual:\n{blok(nama)}")
        continue
    else:
        s = s.rstrip("\n") + "\n\n" + blok(nama)
    cfg.write_text(s, encoding="utf-8")
    print(f"✓ smartenv-{nama}: hanya menjawab di grup bila dipanggil ({', '.join(POLA[nama])})")
print("\nLanjutkan: hermes gateway restart")
