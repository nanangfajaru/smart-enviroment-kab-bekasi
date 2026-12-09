// Satu fungsi serverless untuk semua modul lingkungan (hemat kuota 12 fungsi Vercel Hobby).
// URL publik (lihat rewrites di vercel.json):
//   /api/udara  /api/titik-api  /api/cuaca-ekstrem  /api/gempa  /api/indeks  /api/skenario  /api/sumber  /api/sim-agent  /api/aktivitas-agent
// atau langsung /api/lingkungan?modul=<nama>
// Simulasi: tambahkan ?sim=<id skenario>[&simid=<penanda aktivasi>] (lihat /api/skenario).
import { send, fail } from "./_lib.js";
import { MODUL, bacaSim } from "./_lingkungan.js";
import { SKENARIO } from "./_skenario.js";
import * as SimAgent from "./_simagent.js";
import * as Aktivitas from "./_aktivitas.js";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  const nama = String(req.query?.modul || "indeks");
  const m = MODUL[nama];
  const tolak = (kode, isi) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(kode).send(JSON.stringify(isi));
  };
  // Simulasi untuk AI Agent (dipicu dari website, dibaca agent Hermes). GET status, POST ubah (wajib PIN).
  if (nama === "sim-agent") {
    try {
      if (req.method === "POST") {
        res.setHeader("Cache-Control", "no-store");
        const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
        const r = await SimAgent.ubah(body);
        return tolak(r.kode, r.isi);
      }
      const st = await SimAgent.baca();
      res.setHeader("Cache-Control", "s-maxage=10");
      res.setHeader("Access-Control-Allow-Origin", "*");
      const u = (k) => (process.env[k] || "").replace(/^@/, "").trim() || null;
      const bots = { koordinator: u("TELEGRAM_BOT_USERNAME"), banyu: u("TELEGRAM_BOT_BANYU"), semilir: u("TELEGRAM_BOT_SEMILIR"),
        geni: u("TELEGRAM_BOT_GENI"), sinar: u("TELEGRAM_BOT_SINAR"), lindu: u("TELEGRAM_BOT_LINDU") };
      return tolak(200, { modul: "sim-agent", ...st, bot: bots.koordinator, bots });
    } catch (e) {
      return fail(res, e);
    }
  }
  // Laporan Tim Agent: GET rangkuman aktivitas 7 hari, POST dari VPS (Authorization: Bearer AKTIVITAS_TOKEN).
  if (nama === "aktivitas-agent") {
    try {
      if (req.method === "POST") {
        res.setHeader("Cache-Control", "no-store");
        const r = await Aktivitas.simpan(req.body, req.headers?.authorization);
        return tolak(r.kode, r.isi);
      }
      res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=120");
      res.setHeader("Access-Control-Allow-Origin", "*");
      return tolak(200, { modul: "aktivitas-agent", ...(await Aktivitas.baca()) });
    } catch (e) {
      return fail(res, e);
    }
  }
  if (!m) return tolak(404, { error: `Modul tidak dikenal: ${nama}`, modul: Object.keys(MODUL) });
  const sim = bacaSim(req);
  if (sim?.tidakDikenal) return tolak(400, { error: `Skenario simulasi tidak dikenal: ${sim.id}`, skenario: Object.keys(SKENARIO) });
  try {
    send(res, await m.fn(req, sim), sim ? 30 : m.maxAge);
  } catch (e) {
    fail(res, e);
  }
}
