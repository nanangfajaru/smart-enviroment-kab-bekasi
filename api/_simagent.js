// Simulasi untuk AI Agent yang diaktifkan dari website.
// Status disimpan di Vercel Blob (sim/agent.json) agar bisa dibaca agent Hermes di VPS lewat GET /api/sim-agent.
// Menulis (POST) wajib PIN = env SIM_PIN supaya pengunjung umum tidak bisa memicu peringatan.
import crypto from "node:crypto";
import { SKENARIO } from "./_skenario.js";

const PATH = "sim/agent.json";
const MATI = { aktif: false };

const token = () => process.env.BLOB_READ_WRITE_TOKEN || "";
// Token berformat vercel_blob_rw_<storeId>_<rahasia>; URL publik blob mengikuti storeId.
function urlBlob() {
  const m = token().match(/^vercel_blob_rw_([A-Za-z0-9]+)_/);
  return m ? `https://${m[1].toLowerCase()}.public.blob.vercel-storage.com/${PATH}` : null;
}

export function tersedia() {
  return { blob: !!token(), pin: !!process.env.SIM_PIN };
}

export async function baca() {
  const u = urlBlob();
  if (!u) return { ...MATI, tersedia: tersedia(), catatan: "Penyimpanan simulasi (Vercel Blob) belum dipasang." };
  try {
    const r = await fetch(`${u}?t=${Math.floor(Date.now() / 15000)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return { ...MATI, tersedia: tersedia() };
    if (!r.ok) throw new Error(`blob ${r.status}`);
    const s = await r.json();
    if (!s.aktif || new Date(s.sampai) <= new Date()) return { ...MATI, tersedia: tersedia(), terakhir: s.id ? { id: s.id, simid: s.simid } : null };
    return { ...s, tersedia: tersedia() };
  } catch (e) {
    return { ...MATI, tersedia: tersedia(), error: String(e.message || e) };
  }
}

let putUji = null; // hanya untuk tes
export function _pakaiPutUji(fn) { putUji = fn; }

async function tulis(isi) {
  const put = putUji || (await import("@vercel/blob")).put;
  await put(PATH, JSON.stringify(isi), {
    access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60,
  });
}

function pinCocok(pin) {
  const a = Buffer.from(String(pin || "")), b = Buffer.from(String(process.env.SIM_PIN || ""));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

// POST {aksi:"mulai", id, menit, pin} | {aksi:"stop", pin}
export async function ubah(body) {
  const t = tersedia();
  if (!t.blob) return { kode: 503, isi: { error: "Penyimpanan simulasi belum dipasang (Vercel Blob).", tersedia: t } };
  if (!t.pin) return { kode: 503, isi: { error: "SIM_PIN belum diatur di Vercel.", tersedia: t } };
  if (!pinCocok(body?.pin)) return { kode: 403, isi: { error: "PIN salah." } };
  if (body?.aksi === "stop") {
    const lama = await baca();
    await tulis({ aktif: false, id: lama.id || lama.terakhir?.id || null, simid: lama.simid || lama.terakhir?.simid || null, dihentikan: new Date().toISOString() });
    return { kode: 200, isi: { ok: true, aktif: false } };
  }
  const sk = SKENARIO[body?.id];
  if (!sk) return { kode: 400, isi: { error: `Skenario tidak dikenal: ${body?.id}` } };
  const menit = Math.max(5, Math.min(Number(body?.menit) || 30, 180));
  const now = new Date();
  const isi = {
    aktif: true, id: body.id, nama: sk.nama, ket: sk.ket, harapan: sk.harapan || [], banjir: sk.banjir || null,
    simid: String(Math.floor(now.getTime() / 1000)), mulai: now.toISOString(), sampai: new Date(now.getTime() + menit * 60e3).toISOString(),
    sumber: "website",
  };
  await tulis(isi);
  return { kode: 200, isi: { ok: true, ...isi } };
}
