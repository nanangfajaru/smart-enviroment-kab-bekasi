// Simulasi untuk AI Agent yang diaktifkan dari website.
// Status disimpan di Vercel Blob (sim/agent.json) agar bisa dibaca agent Hermes di VPS lewat GET /api/sim-agent.
// Menulis (POST) wajib PIN = env SIM_PIN supaya pengunjung umum tidak bisa memicu peringatan.
import crypto from "node:crypto";
import { SKENARIO } from "./_skenario.js";

const PATH = "sim/agent.json";
const MATI = { aktif: false };

// Kredensial Blob: BLOB_READ_WRITE_TOKEN (cara lama) atau BLOB_STORE_ID + OIDC Vercel (cara baru saat store di-connect).
const adaBlob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export function tersedia() {
  return { blob: adaBlob(), pin: !!process.env.SIM_PIN };
}

// Store bisa dibuat public atau private; coba sesuai SIM_BLOB_ACCESS, lalu jenis lainnya bila ditolak.
let aksesTerpakai = process.env.SIM_BLOB_ACCESS || null;
const urutanAkses = () => (aksesTerpakai ? [aksesTerpakai, aksesTerpakai === "public" ? "private" : "public"] : ["public", "private"]);
const salahAkses = (e) => /access|private|public/i.test(String(e?.message || e)) || e?.name === "BlobAccessError";

let blobUji = null; // hanya untuk tes: { get, put }
export function _pakaiBlobUji(b) { blobUji = b; }
const sdk = async () => blobUji || (await import("@vercel/blob"));

export async function baca() {
  if (!adaBlob()) return { ...MATI, tersedia: tersedia(), catatan: "Penyimpanan simulasi (Vercel Blob) belum dipasang." };
  try {
    const { get } = await sdk();
    let r = null, galat = null;
    for (const access of urutanAkses()) {
      try { r = await get(PATH, { access, useCache: false }); aksesTerpakai = access; galat = null; break; }
      catch (e) { galat = e; if (!salahAkses(e)) break; }
    }
    if (galat) throw galat;
    if (!r || r.statusCode !== 200) return { ...MATI, tersedia: tersedia() };
    const s = await new Response(r.stream).json();
    if (!s.aktif || new Date(s.sampai) <= new Date()) return { ...MATI, tersedia: tersedia(), terakhir: s.id ? { id: s.id, simid: s.simid } : null };
    return { ...s, tersedia: tersedia() };
  } catch (e) {
    if (e?.name === "BlobNotFoundError") return { ...MATI, tersedia: tersedia() };
    return { ...MATI, tersedia: tersedia(), error: String(e.message || e).slice(0, 200) };
  }
}

async function tulis(isi) {
  const { put } = await sdk();
  let galat = null;
  for (const access of urutanAkses()) {
    try {
      await put(PATH, JSON.stringify(isi), { access, addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });
      aksesTerpakai = access; return;
    } catch (e) { galat = e; if (!salahAkses(e)) break; }
  }
  throw galat;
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
