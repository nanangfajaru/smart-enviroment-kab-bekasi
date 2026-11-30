// Katalog skenario SIMULASI untuk menguji dashboard dan pemicu AI Agent.
// Skenario TIDAK menyimpan apa pun di server: dipakai lewat parameter ?sim=<id> pada endpoint /api/*.
// Data live tetap menjadi dasar; skenario hanya mengubah data mentah (hujan, angin, titik api, gempa, ...)
// lalu status dihitung dengan rumus yang sama seperti data nyata. Semua hasil diberi penanda `simulasi`.

const UTARA = ["Pebayuran", "Cabangbungin", "Sukakarya", "Muaragembong", "Sukawangi"];
const INDUSTRI = ["Cikarang Barat", "Cikarang Utara", "Cikarang Selatan", "Cikarang Pusat", "Cibitung"];

export const SKENARIO = {
  "banjir-siaga": {
    nama: "Banjir Siaga", tab: ["banjir"],
    ket: "Hujan +60 mm/24 jam dan debit sungai naik 50% di seluruh kabupaten.",
    banjir: { hujan: 60, sungai: 1.5, laut: 0 },
    harapan: ["banjir-watchdog bangun: beberapa kecamatan naik ke Siaga/Awas", "koordinator-watchdog bisa bangun bila ada bahaya ganda"],
  },
  "banjir-awas": {
    nama: "Banjir Awas", tab: ["banjir"],
    ket: "Hujan ekstrem +130 mm/24 jam, debit sungai 2,5× normal, pasang laut +0,15 m.",
    banjir: { hujan: 130, sungai: 2.5, laut: 0.15 },
    harapan: ["banjir-watchdog bangun: banyak kecamatan Awas", "pesan berisi tindakan evakuasi & posko"],
  },
  "rob-pesisir": {
    nama: "Rob pesisir utara", tab: ["banjir"],
    ket: "Pasang laut +0,30 m di atas prakiraan untuk Muaragembong, Tarumajaya, Babelan.",
    banjir: { hujan: 0, sungai: 1, laut: 0.3 },
    harapan: ["banjir-watchdog bangun untuk kecamatan pesisir", "pesan menyebut jam pasang tertinggi"],
  },
  "udara-tidak-sehat": {
    nama: "Udara Tidak Sehat", tab: ["udara"],
    ket: "Stasiun terukur AQI 175 dan ISPU model 150 (Tidak Sehat) di seluruh kabupaten.",
    udara: { aqi: 175, ispu: 150, kecamatan: "semua" },
    harapan: ["udara-watchdog bangun: kecamatan naik ke Waspada", "pesan berisi imbauan masker & kelompok sensitif"],
  },
  "udara-sangat-tidak-sehat": {
    nama: "Udara Sangat Tidak Sehat", tab: ["udara"],
    ket: "ISPU model 240 di kawasan industri Cikarang–Cibitung, stasiun terukur AQI 240.",
    udara: { aqi: 240, ispu: 240, kecamatan: INDUSTRI },
    harapan: ["udara-watchdog bangun: kawasan industri Siaga", "imbauan hindari aktivitas luar ruang"],
  },
  "titik-api": {
    nama: "Kebakaran lahan Setu", tab: ["titik-api"],
    ket: "4 titik api satelit (FRP ±9 MW) di Setu, 1–3 jam lalu; asap mengikuti angin live.",
    api: [{ kecamatan: "Setu", jumlah: 4, frp: 9 }],
    harapan: ["titik-api-watchdog bangun: Setu Siaga, kecamatan searah angin Waspada (asap)", "pesan berisi koordinat & arah asap"],
  },
  "cuaca-badai": {
    nama: "Badai & hujan sangat lebat", tab: ["cuaca"],
    ket: "Wilayah utara: hujan 30 mm/jam dalam 2–4 jam ke depan, hembusan 65 km/jam, badai petir.",
    cuaca: { kecamatan: UTARA, hujanJam: 30, jamHujan: [2, 3, 4], hembusan: 65, petir: true },
    harapan: ["cuaca-watchdog bangun: utara Awas", "koordinator-watchdog bangun: peringatan dini banjir (hujan ≥50 mm/6 jam)"],
  },
  "panas-ekstrem": {
    nama: "Panas ekstrem", tab: ["cuaca"],
    ket: "Suhu terasa 47 °C siang hari disertai hembusan angin 50 km/jam di kawasan industri Cikarang–Cibitung.",
    cuaca: { kecamatan: INDUSTRI, terasa: 47, hembusan: 50 },
    harapan: ["cuaca-watchdog bangun: kawasan industri Siaga (panas berbahaya + angin kencang)", "imbauan pekerja luar ruang & sekolah"],
  },
  "gempa-dirasakan": {
    nama: "Gempa dirasakan (Siaga)", tab: ["gempa"],
    ket: "Gempa M5,4 kedalaman 10 km, ±140 km barat daya, dirasakan III MMI di Bekasi.",
    gempa: { magnitudo: 5.4, lat: -7.18, lon: 106.38, kedalaman: "10 km", wilayah: "SIMULASI – 35 km BaratDaya Kab. Sukabumi", dirasakan: "III Kab. Bekasi, III Bogor, II Jakarta" },
    harapan: ["gempa-watchdog bangun sekali (tidak mengulang)", "pesan berisi jarak & intensitas di Bekasi"],
  },
  "gempa-kuat": {
    nama: "Gempa kuat (Awas)", tab: ["gempa"],
    ket: "Gempa M6,2 kedalaman 15 km, ±85 km selatan, dirasakan V MMI di Bekasi.",
    gempa: { magnitudo: 6.2, lat: -6.98, lon: 106.95, kedalaman: "15 km", wilayah: "SIMULASI – 20 km BaratLaut Kab. Cianjur", dirasakan: "V Kab. Bekasi, V Bogor, IV Jakarta" },
    harapan: ["gempa-watchdog bangun: status Awas", "pesan berisi pemeriksaan bangunan publik"],
  },
  "kekeringan": {
    nama: "Kemarau panjang", tab: ["kekeringan"],
    ket: "45 hari tanpa hujan di kecamatan pertanian utara.",
    kering: { kecamatan: UTARA, hari: 45 },
    harapan: ["kekeringan-watchdog bangun: utara Siaga", "buletin untuk pertanian & air bersih"],
  },
  "kemarau-api": {
    nama: "Kemarau + kebakaran + asap", tab: ["terpadu", "titik-api", "kekeringan", "udara"],
    ket: "Utara 45 hari tanpa hujan, 2 titik api di Cabangbungin, udara Tidak Sehat. Menguji aturan lintas agent: kekeringan mempertajam titik api.",
    kering: { kecamatan: UTARA, hari: 45 },
    api: [{ kecamatan: "Cabangbungin", jumlah: 2, frp: 6 }],
    udara: { aqi: 170, ispu: 140, kecamatan: UTARA },
    harapan: ["indeks: titik api Cabangbungin naik satu tingkat karena kering", "koordinator-watchdog bangun: bahaya ganda", "titik-api, kekeringan, udara watchdog bangun"],
  },
  "hujan-ekstrem": {
    nama: "Hujan ekstrem + banjir", tab: ["terpadu", "banjir", "cuaca"],
    ket: "Badai di utara (30 mm/jam) ditambah banjir Siaga. Menguji peringatan dini banjir dan bahaya ganda.",
    cuaca: { kecamatan: UTARA, hujanJam: 30, jamHujan: [2, 3, 4], hembusan: 65, petir: true },
    banjir: { hujan: 60, sungai: 1.5, laut: 0 },
    harapan: ["koordinator-watchdog bangun: peringatan dini banjir + bahaya ganda", "banjir & cuaca watchdog bangun"],
  },
  "darurat-ganda": {
    nama: "Darurat ganda (semua bahaya)", tab: ["terpadu"],
    ket: "Gabungan banjir Awas, badai, gempa dirasakan, dan udara Tidak Sehat. Menguji Koordinator saat banyak peringatan sekaligus.",
    banjir: { hujan: 130, sungai: 2.5, laut: 0.15 },
    cuaca: { kecamatan: UTARA, hujanJam: 30, jamHujan: [2, 3, 4], hembusan: 65, petir: true },
    gempa: { magnitudo: 5.4, lat: -7.18, lon: 106.38, kedalaman: "10 km", wilayah: "SIMULASI – 35 km BaratDaya Kab. Sukabumi", dirasakan: "III Kab. Bekasi, III Bogor" },
    udara: { aqi: 175, ispu: 150, kecamatan: "semua" },
    harapan: ["semua watchdog terkait bangun", "Koordinator menyusun prioritas lintas dinas tanpa mengulang pesan"],
  },
};

// Baca ?sim=<id>&simid=<penanda aktivasi> → objek skenario atau null.
export function bacaSim(req) {
  const id = String(req?.query?.sim || "").trim();
  if (!id) return null;
  const s = SKENARIO[id];
  if (!s) return { id, tidakDikenal: true };
  const simid = String(req?.query?.simid || "").replace(/[^0-9A-Za-z_-]/g, "").slice(0, 32) || new Date().toISOString().slice(0, 13).replace(/\D/g, "");
  return { id, simid, ...s };
}

export const infoSim = (sim) => (sim && !sim.tidakDikenal ? { aktif: true, id: sim.id, nama: sim.nama, ket: sim.ket, simid: sim.simid, catatan: "SIMULASI – data bahaya buatan di atas data live, bukan kejadian nyata." } : null);

export const katalog = () => ({
  modul: "skenario",
  cara: "Tambahkan ?sim=<id> pada endpoint mana pun (mis. /api/indeks?sim=banjir-awas). Dashboard: tombol Simulasi. Agent Hermes: perintah /simulasi <id>.",
  skenario: Object.entries(SKENARIO).map(([id, s]) => ({ id, nama: s.nama, tab: s.tab, ket: s.ket, banjir: s.banjir || null, harapan: s.harapan })),
});
