#!/usr/bin/env python3
"""Prakiraan harian Aang – gerbang cron sekali sehari.

Mengambil prakiraan 3 hari (besok, lusa, 3 hari lagi) dari website (/api/indeks?prakiraan=N), lalu
membangunkan Aang dengan ringkasan padat sebagai konteks. Aang menulis satu pesan outlook ke grup.
Bila website gagal untuk ketiga hari, agent tidak dibangunkan (tanpa biaya model).

Baris terakhir stdout WAJIB berupa JSON gerbang Hermes.
"""

import json
import sys
from pathlib import Path

HOME = Path(__file__).resolve().parents[1]          # <profil>/scripts/ → <profil>
sys.path.insert(0, str(HOME / "plugins" / "lingkungan"))

import core  # noqa: E402


def main() -> None:
    r = core.ringkas_prakiraan([1, 2, 3])
    ok = [h for h in r["prakiraan"] if not h.get("error")]
    if not ok:
        baris = json.dumps({"wakeAgent": False, "reason": "prakiraan gagal: " + "; ".join(h["error"][:120] for h in r["prakiraan"])})
    else:
        baris = json.dumps({"wakeAgent": True, "context": json.dumps(r, ensure_ascii=False)}, ensure_ascii=False)
    print(baris)


if __name__ == "__main__":
    main()
