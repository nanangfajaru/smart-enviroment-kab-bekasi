#!/usr/bin/env python3
"""Watchdog simulasi dari website – cek tiap menit (gerbang wakeAgent, tanpa LLM).

Saat petugas menekan "Kirim ke AI Agent" di dashboard (GET /api/sim-agent → aktif dengan simid baru):
1. alarm simulasi di-reset dan diisi dari alarm nyata (yang memicu hanya perubahan dari skenario);
2. semua watchdog dijalankan seketika dengan data skenario;
3. Koordinator dibangunkan SEKALI dengan hasil gabungan → satu pesan [SIMULASI] ke grup Telegram.
Saat simulasi dihentikan/kedaluwarsa → alarm simulasi dibersihkan dan grup diberi tahu singkat.
Tidak ada perubahan → {"wakeAgent": false} (nol token).
"""
import json
import os
import subprocess
import sys
from pathlib import Path

HOME = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HOME / "plugins" / "lingkungan"))
import core  # noqa: E402

WATCHDOG = {  # skrip → nama agent untuk pesan gabungan
    "watchdog_siaga.py": "Agent Banjir (Banyu)",
    "watchdog_udara.py": "Agent Kualitas Udara (Semilir)",
    "watchdog_titik_api.py": "Agent Titik Api (Geni)",
    "watchdog_cuaca.py": "Agent Cuaca Ekstrem (Sinar)",
    "watchdog_gempa.py": "Agent Gempa (Lindu)",
    "watchdog_koordinator.py": "Koordinator (Aang)",
}


# Profil agent terpisah hanya menjalankan watchdog bidangnya; Koordinator menjalankan semua untuk ringkasan.
SKRIP_PERAN = {"banyu": "watchdog_siaga.py", "semilir": "watchdog_udara.py", "geni": "watchdog_titik_api.py",
               "sinar": "watchdog_cuaca.py", "lindu": "watchdog_gempa.py"}
if core.peran() in SKRIP_PERAN:
    WATCHDOG = {SKRIP_PERAN[core.peran()]: WATCHDOG[SKRIP_PERAN[core.peran()]]}


def state_path() -> Path:
    return core.sim_path().with_name("sim_web_terakhir.json")


def jalankan(skrip: str) -> dict:
    try:
        o = subprocess.run([sys.executable, str(HOME / "scripts" / skrip)], capture_output=True, text=True, timeout=120, env=os.environ)
        baris = [b for b in o.stdout.strip().splitlines() if b.strip()]
        return json.loads(baris[-1]) if baris else {"wakeAgent": False, "reason": o.stderr[-200:]}
    except Exception as e:  # noqa: BLE001
        return {"wakeAgent": False, "reason": str(e)[:200]}


def main() -> None:
    if core.sim_path().exists():  # /simulasi lokal sedang dipakai → jangan ganggu
        print(json.dumps({"wakeAgent": False, "reason": "simulasi lokal aktif"}))
        return
    st = core.sim_web(ttl=0)
    try:
        lama = json.loads(state_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        lama = {}

    if st.get("aktif") and st.get("simid") != lama.get("simid"):
        core.sim_bersihkan_alarm(salin_nyata=True)
        state_path().parent.mkdir(parents=True, exist_ok=True)
        state_path().write_text(json.dumps({"simid": st["simid"], "id": st["id"], "aktif": True}), encoding="utf-8")
        hasil = {}
        for skrip, nama in WATCHDOG.items():
            g = jalankan(skrip)
            if g.get("wakeAgent"):
                ctx = dict(g.get("context") or {})
                ctx.pop("SIMULASI", None)
                hasil[nama] = ctx
        if core.peran() == "koordinator":
            # Aang memimpin rapat dengan agent yang terdampak skenario (menggantikan pesan ringkasan tunggal).
            kode = {"Agent Banjir (Banyu)": "banyu", "Agent Kualitas Udara (Semilir)": "semilir", "Agent Titik Api (Geni)": "geni",
                    "Agent Cuaca Ekstrem (Sinar)": "sinar", "Agent Gempa (Lindu)": "lindu"}
            peserta = [kode[n] for n in hasil if n in kode]
            if peserta and core.mulai_rapat(f"simulasi {st.get('nama') or st['id']}", peserta, "simulasi"):
                print(json.dumps({"wakeAgent": False, "reason": "rapat simulasi dimulai", "peserta": peserta}))
                return
        if core.peran() != "koordinator" and not hasil:  # agent terpisah: diam bila bidangnya tidak berubah
            print(json.dumps({"wakeAgent": False, "reason": "bidang ini tidak terdampak skenario"}))
            return
        print(json.dumps({"wakeAgent": True, "context": {
            "SIMULASI": core.sim_info(core.sim_aktif()),
            "jenis": "mulai",
            "dipicuDari": "website (tombol Kirim ke AI Agent)",
            "skenario": {"id": st["id"], "nama": st.get("nama"), "ket": st.get("ket"), "sampai": st.get("sampai")},
            "hasilWatchdog": hasil,
            "agentTanpaPerubahan": [n for n in WATCHDOG.values() if n not in hasil],
        }}, ensure_ascii=False))
        return

    if not st.get("aktif") and lama.get("aktif") and not st.get("_error"):
        core.sim_bersihkan_alarm()
        state_path().write_text(json.dumps({**lama, "aktif": False}), encoding="utf-8")
        if core.peran() != "koordinator":  # pesan "selesai" cukup dari Koordinator
            print(json.dumps({"wakeAgent": False, "reason": "simulasi selesai"}))
            return
        print(json.dumps({"wakeAgent": True, "context": {
            "jenis": "selesai", "skenario": {"id": lama.get("id")},
            "catatan": "Simulasi dari website sudah dihentikan/kedaluwarsa. Agent kembali memakai data live; alarm uji dibersihkan.",
        }}, ensure_ascii=False))
        return

    print(json.dumps({"wakeAgent": False}))


if __name__ == "__main__":
    main()
