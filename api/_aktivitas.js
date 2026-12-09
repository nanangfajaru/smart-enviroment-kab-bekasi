// Laporan Tim Agent: rangkuman aktivitas 7 hari yang dikirim Aang (VPS) lewat POST, disajikan ke halaman Dunia Tim Agent.
// Disimpan di Vercel Blob (agent/aktivitas.json). POST wajib header Authorization: Bearer <AKTIVITAS_TOKEN>.
import crypto from "node:crypto";

const PATH = "agent/aktivitas.json";
const adaBlob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
let akses = process.env.SIM_BLOB_ACCESS || null;
const urutan = () => (akses ? [akses, akses === "public" ? "private" : "public"] : ["public", "private"]);
const salahAkses = (e) => /access|private|public/i.test(String(e?.message || e)) || e?.name === "BlobAccessError";

let blobUji = null; // hanya untuk tes
export function _pakaiBlobUji(b) { blobUji = b; }
const sdk = async () => blobUji || (await import("@vercel/blob"));

export function tersedia() {
  return { blob: adaBlob(), token: !!process.env.AKTIVITAS_TOKEN };
}

export async function baca() {
  if (!adaBlob()) return { kosong: true, tersedia: tersedia(), catatan: "Penyimpanan (Vercel Blob) belum dipasang." };
  try {
    const { get } = await sdk();
    let r = null, galat = null;
    for (const access of urutan()) {
      try { r = await get(PATH, { access, useCache: false }); akses = access; galat = null; break; }
      catch (e) { galat = e; if (!salahAkses(e)) break; }
    }
    if (galat) throw galat;
    if (!r || r.statusCode !== 200) return { kosong: true, tersedia: tersedia() };
    const d = await new Response(r.stream).json();
    return { ...d, tersedia: tersedia(), umurMenit: d.dibuat ? Math.round((Date.now() - new Date(d.dibuat).getTime()) / 60000) : null };
  } catch (e) {
    if (e?.name === "BlobNotFoundError") return { kosong: true, tersedia: tersedia() };
    return { kosong: true, tersedia: tersedia(), error: String(e.message || e).slice(0, 200) };
  }
}

function tokenCocok(h) {
  const a = Buffer.from(String(h || "").replace(/^Bearer\s+/i, "")), b = Buffer.from(String(process.env.AKTIVITAS_TOKEN || ""));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function simpan(body, authHeader) {
  if (!process.env.AKTIVITAS_TOKEN) return { kode: 503, isi: { error: "AKTIVITAS_TOKEN belum diatur di Vercel." } };
  if (!tokenCocok(authHeader)) return { kode: 401, isi: { error: "Token salah." } };
  if (!adaBlob()) return { kode: 503, isi: { error: "Vercel Blob belum dipasang." } };
  const d = typeof body === "string" ? JSON.parse(body || "{}") : body || {};
  if (!Array.isArray(d.agen) || !d.harian || typeof d.dibuat !== "string") return { kode: 400, isi: { error: "Format rangkuman tidak dikenal." } };
  const isi = JSON.stringify(d);
  if (isi.length > 600_000) return { kode: 413, isi: { error: "Rangkuman terlalu besar." } };
  const { put } = await sdk();
  let galat = null;
  for (const access of urutan()) {
    try {
      await put(PATH, isi, { access, addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });
      akses = access; return { kode: 200, isi: { ok: true, agen: d.agen.length } };
    } catch (e) { galat = e; if (!salahAkses(e)) break; }
  }
  throw galat;
}
