// Daftar CCTV lalu lintas Kabupaten Bekasi + cek apakah stream-nya sedang tersedia.
// Cek dilakukan di server (playlist .m3u8 diminta dengan batas waktu singkat), hasil di-cache 2 menit.
import { CCTV, RUAS } from "./_cctv.js";
import { send } from "./_lib.js";

async function cek(url, timeout = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "smart-enviroment-kab-bekasi/1.0" } });
    if (!r.ok) return "offline";
    const isi = await r.text();
    return isi.includes("#EXTM3U") ? "online" : "offline";
  } catch {
    return "tidak-diketahui"; // timeout / diblokir dari server: belum tentu mati, coba putar di browser
  } finally {
    clearTimeout(t);
  }
}

export default async function handler(req, res) {
  const status = await Promise.all(CCTV.map((c) => cek(c.hls)));
  const kamera = CCTV.map((c, i) => ({ ...c, status: status[i] }));
  const hitung = (s) => kamera.filter((k) => k.status === s).length;
  send(res, {
    diperbarui: new Date().toISOString(),
    jumlah: kamera.length,
    online: hitung("online"), offline: hitung("offline"), tidakDiketahui: hitung("tidak-diketahui"),
    ruas: RUAS.map((r) => ({ nama: r, jumlah: kamera.filter((k) => k.ruas === r).length, online: kamera.filter((k) => k.ruas === r && k.status === "online").length })),
    sumber: [
      { nama: "Ditjen Bina Marga · CCTV jalan nasional (ITS)", url: "https://binamarga.pu.go.id/cctv-ai/" },
      { nama: "Ditjen Bina Marga · CCTV jalan tol (dioperasikan Badan Usaha Jalan Tol)", url: "https://binamarga.pu.go.id/contents/cctv_tol" },
    ],
    catatan: "Koordinat kamera adalah perkiraan (sumber tidak menyediakan koordinat). Video diputar langsung dari server pengelola.",
    kamera,
  }, 120);
}
