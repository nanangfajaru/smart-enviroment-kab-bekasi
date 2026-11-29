#!/usr/bin/env python3
"""Watchdog agent koordinator – pra-cek cron (gerbang wakeAgent). Membaca website pusat data, tanpa LLM.
Baris terakhir stdout = JSON gerbang Hermes: agent hanya dibangunkan saat ada perubahan penting."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "plugins" / "lingkungan"))
import core  # noqa: E402

print(core.watchdog("koordinator"))
