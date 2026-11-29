// Pengambil data banjir untuk modul server (AI Agent dashboard, briefing, indeks lingkungan).
// Handler endpoint (api/cuaca, api/sungai, ...) dipanggil LANGSUNG di dalam proses, bukan lewat HTTP,
// sehingga tidak terhalang Deployment Protection Vercel dan tidak bergantung pada nama domain.
// Set DATA_BASE_URL hanya jika ingin memaksa pengambilan lewat HTTP dari website lain.
import { getJSON } from "./_lib.js";
import cuaca from "./cuaca.js";
import sungai from "./sungai.js";
import laut from "./laut.js";
import peringatan from "./peringatan.js";
import laporan from "./laporan.js";
import simulasi from "./simulasi.js";

const HANDLER = { cuaca, sungai, laut, peringatan, laporan, simulasi };

// Jalankan handler dengan objek res tiruan dan kembalikan JSON-nya.
export async function panggilLokal(nama, query = {}) {
  let kode = 200, badan = "";
  const res = {
    setHeader() {}, getHeader() {}, end(b) { badan = b ?? badan; },
    status(c) { kode = c; return this; }, send(b) { badan = b; return this; }, json(o) { badan = JSON.stringify(o); return this; },
  };
  await HANDLER[nama]({ method: "GET", query, headers: {} }, res);
  const data = typeof badan === "string" ? JSON.parse(badan || "{}") : badan;
  if (kode >= 400) throw new Error(data?.error || `HTTP ${kode}`);
  return data;
}

export function baseUrl(req) {
  if (process.env.DATA_BASE_URL) return process.env.DATA_BASE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const host = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  return host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : null;
}

// Satu objek per request: tiap sumber diambil paling banyak sekali walau dipanggil beberapa tool.
export function sumberData(req) {
  const base = process.env.DATA_BASE_URL ? baseUrl(req) : null;
  const memo = {};
  const ambil = (nama, query = {}) => {
    const kunci = nama + JSON.stringify(query);
    const qs = new URLSearchParams(query).toString();
    return (memo[kunci] ??= (base ? getJSON(`${base}/api/${nama}${qs ? "?" + qs : ""}`, 30000) : panggilLokal(nama, query))
      .catch((e) => ({ _error: String(e.message || e) })));
  };
  return {
    base: base || "lokal",
    cuaca: () => ambil("cuaca"),
    sungai: () => ambil("sungai"),
    laut: () => ambil("laut"),
    peringatan: () => ambil("peringatan"),
    laporan: () => ambil("laporan"),
    simulasi: (tgl) => ambil("simulasi", { tanggal: tgl }),
    async semua() {
      const [cuaca, sungai, laut, peringatan, laporan] = await Promise.all([this.cuaca(), this.sungai(), this.laut(), this.peringatan(), this.laporan()]);
      const gagal = Object.entries({ cuaca, sungai, laut, peringatan, laporan }).filter(([, v]) => v?._error).map(([k]) => k);
      return { cuaca, sungai, laut, peringatan, laporan, gagal };
    },
  };
}
