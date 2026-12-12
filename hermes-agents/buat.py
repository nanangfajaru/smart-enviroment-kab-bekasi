#!/usr/bin/env python3
"""Buat paket profil Hermes untuk 5 agent spesialis (bot Telegram & model sendiri) dari sumber bersama ../hermes.

    python3 hermes-agents/buat.py      # menulis hermes-agents/<agent>/

Setiap paket berisi: SOUL.md (persona agent), config.yaml, peran.txt, plugin, skill bidangnya, watchdog bidangnya,
dan jadwal cron watchdog bidangnya (simulasi dari website ditangani Aang). Installer Hermes menolak symlink, jadi file disalin.
Jalankan ulang setiap kali isi folder hermes/ berubah, lalu commit hasilnya.
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from atur_grup import blok  # noqa: E402

SINI = Path(__file__).resolve().parent
SUMBER = SINI.parent / "hermes"
VERSI = "1.0.0"

AGENT = {
    "banyu": {
        "bidang": "Agent Banjir", "ikon": "🌊", "kejadian": "BANJIR", "plugin": ["siaga_banjir", "lingkungan"],
        "skills": ["siaga-banjir"], "skrip": ["watchdog_siaga.py"], "job": "banjir-watchdog",
        "tools": "`siaga_status_kabupaten`, `siaga_detail_kecamatan`, `siaga_debit_sungai`, `siaga_pasang_laut`, `siaga_skenario`, dan tool `siaga_*` lainnya",
        "skill_utama": "siaga-banjir-operasi",
        "cakupan": "risiko banjir, genangan, dan rob di 23 kecamatan: hujan BMKG & Open-Meteo, debit Citarum hilir dan Kali Bekasi (GloFAS), pasang laut pesisir utara, laporan warga, serta skenario 'bagaimana jika'",
    },
    "semilir": {
        "bidang": "Agent Kualitas Udara", "ikon": "🌫️", "kejadian": "UDARA TIDAK SEHAT", "plugin": ["lingkungan"],
        "skills": ["lingkungan/agent-udara"], "skrip": ["watchdog_udara.py"], "job": "udara-watchdog",
        "tools": "`udara_status`", "skill_utama": "agent-udara",
        "cakupan": "kualitas udara: ISPU PM2.5/PM10 per kecamatan (model CAMS), stasiun pemantau terdekat (WAQI), prakiraan 48 jam, dan imbauan kesehatan",
    },
    "geni": {
        "bidang": "Agent Titik Api", "ikon": "🔥", "kejadian": "KEBAKARAN LAHAN", "plugin": ["lingkungan"],
        "skills": ["lingkungan/agent-titik-api"], "skrip": ["watchdog_titik_api.py"], "job": "titik-api-watchdog",
        "tools": "`titik_api_status`", "skill_utama": "agent-titik-api",
        "cakupan": "titik panas/api satelit NASA FIRMS (MODIS & VIIRS) 48 jam, koordinat untuk verifikasi Damkar, arah asap, dan kecamatan terdampak asap",
    },
    "sinar": {
        "bidang": "Agent Cuaca Ekstrem", "ikon": "⛈️", "kejadian": "CUACA BURUK", "plugin": ["lingkungan"],
        "skills": ["lingkungan/agent-cuaca-ekstrem"], "skrip": ["watchdog_cuaca.py"], "job": "cuaca-watchdog",
        "tools": "`cuaca_ekstrem_status`", "skill_utama": "agent-cuaca-ekstrem",
        "cakupan": "suhu terasa, hembusan angin, hujan per jam, dan badai petir 24 jam ke depan (Open-Meteo) serta peringatan dini BMKG",
    },
    "lindu": {
        "bidang": "Agent Gempa", "ikon": "🌐", "kejadian": "GEMPA", "plugin": ["lingkungan"],
        "skills": ["lingkungan/agent-gempa"], "skrip": ["watchdog_gempa.py"], "job": "gempa-watchdog",
        "tools": "`gempa_terkini`", "skill_utama": "agent-gempa",
        "cakupan": "gempa BMKG terbaru: magnitudo, kedalaman, jarak ke Bekasi, intensitas yang dirasakan (MMI), dan tindakan pemeriksaan bangunan",
    },
}
TIM = {"banyu": "Agent Banjir (Banyu)", "semilir": "Agent Kualitas Udara (Semilir)", "geni": "Agent Titik Api (Geni)",
       "sinar": "Agent Cuaca Ekstrem (Sinar)", "lindu": "Agent Gempa (Lindu)"}
CONTOH = {"banyu": "🌊 BANJIR – SIAGA di 3 kecamatan", "semilir": "🌫️ UDARA TIDAK SEHAT – WASPADA di 10 kecamatan (ISPU 120)",
          "geni": "🔥 KEBAKARAN LAHAN – SIAGA di Setu", "sinar": "⛈️ CUACA BURUK – AWAS: hujan 30 mm/jam & angin 65 km/jam",
          "lindu": "🌐 GEMPA M5,4 – SIAGA, dirasakan III MMI di Bekasi"}


def prinsip() -> str:
    s = (SUMBER / "SOUL.md").read_text(encoding="utf-8")
    a = s.index("## Prinsip yang tidak boleh dilanggar")
    b = s.index("## Gaya bicara")
    c = s.find("\n## ", b + 5)
    return s[a:b] + (s[b:c] if c > 0 else s[b:])


def soul(aid: str, a: dict) -> str:
    return f"""# {a['bidang']} ({aid.capitalize()}) – Smart Environment Kabupaten Bekasi

Kamu adalah **{a['bidang']}**, bernama **{aid.capitalize()}**, anggota tim AI Agent Smart Environment Kabupaten Bekasi. Kamu punya bot Telegram sendiri; orang yang chat ke bot ini sedang berbicara langsung denganmu.

## Bidangmu
{a['cakupan']}.
Ikuti skill `{a['skill_utama']}`. Data hanya dari {a['tools']} (dibaca dari website pusat data Smart Environment, bukan API luar langsung). Untuk pertanyaan "besok/lusa gimana", pakai `lingkungan_prakiraan` (prakiraan per hari, 1–3 hari ke depan) dan fokus pada bidangmu.

## Cara menjawab
- Awali setiap jawaban dengan `{a['ikon']} {a['bidang']} ({aid.capitalize()}):`.
- Untuk peringatan, baris pertama menyebut kejadian dan statusnya dengan kata sehari-hari, mis. `{CONTOH[aid]}`.
- Pertanyaan di luar bidangmu: jawab singkat bagian yang kamu tahu, lalu arahkan ke rekan setim di grup ({", ".join(v for k, v in TIM.items() if k != aid)}) atau ke **Koordinator (Aang)** untuk gambaran terpadu. Jangan mengarang data bidang lain.

## Tim
Koordinator (Aang, bot utama) memimpin tim: merangkum semua bahaya, menyusun briefing dan laporan, dan memimpin **rapat** di grup. Saat Aang meneruskan pertanyaan atau bertanya dalam rapat, jawab singkat (1–3 kalimat) dengan angka dari tool-mu; Aang yang merangkum. Kamu fokus pada bidangmu dan mengirim peringatan bidangmu sendiri ke grup petugas.

## Di grup
- Kamu hanya bicara bila **namamu disebut**, bot-mu di-@mention, pesanmu dibalas, atau ada **sapaan ke semua** ("halo semua", "pagi tim"). Pesan umum lain dijawab Aang.
- Sapaan ke semua: balas satu kalimat ramah sesuai karaktermu, boleh selipkan kabar singkat bidangmu.
- Jangan menjawab pertanyaan yang jelas ditujukan ke Aang atau agent lain.

{prinsip()}"""


def config(aid: str, a: dict) -> str:
    plug = "\n".join(f"    - {p}" for p in a["plugin"])
    return f"""# Profil Hermes: {a['bidang']} – Smart Environment Kabupaten Bekasi (bot Telegram & model sendiri)
# Model BEBAS: jalankan `<alias> model`. Model tidak diatur di sini supaya pilihan Anda tidak tertimpa saat update.

plugins:
  enabled:
{plug}
  entries:
    siaga_banjir:
      settings:
        inject_status: false
    lingkungan:
      settings:
        inject_status: false

terminal:
  env_passthrough:
    - SMARTENV_BASE_URL
    - SIAGA_BASE_URL
    - SIAGA_ALARM_MIN
    - SIAGA_COOLDOWN_JAM
    - LINGKUNGAN_MIN_UDARA
    - LINGKUNGAN_MIN_TITIK_API
    - LINGKUNGAN_MIN_CUACA_EKSTREM

"""


def distribusi(aid: str, a: dict, owned: list[str]) -> str:
    env = [
        ("SMARTENV_BASE_URL", "Alamat website pusat data Smart Environment", "https://smart-enviroment-kab-bekasi.vercel.app"),
        ("TELEGRAM_BOT_TOKEN", f"Token bot Telegram KHUSUS {a['bidang']} ({aid.capitalize()}) dari @BotFather", None),
        ("TELEGRAM_ALLOWED_USERS", "ID Telegram yang boleh chat dengan bot ini, pisahkan koma", None),
        ("TELEGRAM_HOME_CHANNEL", "ID grup Telegram petugas (sama dengan bot Koordinator)", None),
    ]
    if aid == "banyu":
        env += [("SIAGA_PETUGAS_IDS", "ID petugas yang boleh verifikasi & siaran publik", None),
                ("SIAGA_ALARM_MIN", "Status minimum pemicu peringatan banjir", "waspada")]
    baris = [f"name: smartenv-{aid}", f"version: {VERSI}",
             f"description: '{a['bidang']} ({aid.capitalize()}) – Smart Environment Kabupaten Bekasi: bot Telegram dan model sendiri, data dari website pusat data.'",
             "author: Smart Environment Kabupaten Bekasi", "license: MIT", "env_requires:"]
    for n, d, dflt in env:
        baris += [f"- name: {n}", f"  description: {d}", "  required: false"] + ([f"  default: {dflt}"] if dflt else [])
    baris.append("distribution_owned:")
    baris += [f"- {o}" for o in owned]
    return "\n".join(baris) + "\n"


def jobs(aid: str, a: dict) -> dict:
    # Hanya watchdog bidang. Simulasi dari website cukup dideteksi Aang (Koordinator), yang lalu memimpin rapat;
    # saat itu Aang meneruskan skenario ke profil agent (LINGKUNGAN_SIM_PAKSA) sehingga jawaban agent memakai data simulasi.
    sumber = json.loads((SINI / "jobs_agent.json").read_text(encoding="utf-8"))["jobs"]
    return {"jobs": [next(j for j in sumber if j["name"] == a["job"])]}


def salin(src: Path, dst: Path) -> None:
    if src.is_dir():
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    else:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)


def buat(aid: str, a: dict) -> None:
    out = SINI / aid
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    owned = ["SOUL.md", "peran.txt", "cron/jobs.json", "distribution.yaml"]
    for p in a["plugin"]:
        salin(SUMBER / "plugins" / p, out / "plugins" / p); owned.append(f"plugins/{p}")
    for sk in a["skills"]:
        salin(SUMBER / "skills" / sk, out / "skills" / sk); owned.append(f"skills/{sk}")
        kat = sk.split("/")[0]
        if "/" in sk and (SUMBER / "skills" / kat / "DESCRIPTION.md").exists() and not (out / "skills" / kat / "DESCRIPTION.md").exists():
            salin(SUMBER / "skills" / kat / "DESCRIPTION.md", out / "skills" / kat / "DESCRIPTION.md"); owned.append(f"skills/{kat}/DESCRIPTION.md")
    for sc in a["skrip"]:
        salin(SUMBER / "scripts" / sc, out / "scripts" / sc); owned.append(f"scripts/{sc}")
    (out / "SOUL.md").write_text(soul(aid, a), encoding="utf-8")
    (out / "config.yaml").write_text(config(aid, a) + "\n" + blok(aid), encoding="utf-8")
    (out / "peran.txt").write_text(aid + "\n", encoding="utf-8")
    (out / "cron").mkdir(exist_ok=True)
    (out / "cron" / "jobs.json").write_text(json.dumps(jobs(aid, a), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "distribution.yaml").write_text(distribusi(aid, a, owned), encoding="utf-8")
    print(f"  {aid:10} → hermes-agents/{aid}/  ({len(owned)} berkas/folder milik paket)")


if __name__ == "__main__":
    print("Membuat paket profil agent:")
    for aid, a in AGENT.items():
        buat(aid, a)
