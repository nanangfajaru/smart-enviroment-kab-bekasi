// Satu fungsi serverless untuk semua modul lingkungan (hemat kuota 12 fungsi Vercel Hobby).
// URL publik (lihat rewrites di vercel.json):
//   /api/udara  /api/titik-api  /api/cuaca-ekstrem  /api/gempa  /api/kekeringan  /api/indeks
// atau langsung /api/lingkungan?modul=<nama>
import { send, fail } from "./_lib.js";
import { MODUL } from "./_lingkungan.js";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  const nama = String(req.query?.modul || "indeks");
  const m = MODUL[nama];
  if (!m) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(404).send(JSON.stringify({ error: `Modul tidak dikenal: ${nama}`, modul: Object.keys(MODUL) }));
  }
  try {
    send(res, await m.fn(req), m.maxAge);
  } catch (e) {
    fail(res, e);
  }
}
