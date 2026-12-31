// Titik CCTV publik di wilayah Kabupaten Bekasi (dan perbatasannya).
// Sumber: Ditjen Bina Marga Kementerian PU — binamarga.pu.go.id/cctv-ai (jalan nasional, ITS)
// dan binamarga.pu.go.id/contents/cctv_tol (Tol Jakarta–Cikampek, dioperasikan Jasa Marga).
// Koordinat adalah PERKIRAAN: sumber tidak memberi koordinat, jadi diletakkan menurut nama ruas / KM tol.

// Jalur Tol Jakarta–Cikampek (KM → koordinat), dipakai untuk menaruh kamera tol menurut KM.
const JAPEK = [
  [11, -6.2575, 106.9640], [14, -6.2490, 106.9905], [18, -6.2560, 107.0240], [22, -6.2700, 107.0540],
  [26, -6.2790, 107.0830], [31, -6.2830, 107.1290], [35, -6.2880, 107.1610], [38, -6.2990, 107.1870],
  [42, -6.3110, 107.2230], [47, -6.3270, 107.2650],
];
function titikKm(km) {
  for (let i = 1; i < JAPEK.length; i++) {
    const [k0, a0, o0] = JAPEK[i - 1], [k1, a1, o1] = JAPEK[i];
    if (km <= k1) {
      const t = Math.max(0, (km - k0) / (k1 - k0));
      return [+(a0 + (a1 - a0) * t).toFixed(5), +(o0 + (o1 - o0) * t).toFixed(5)];
    }
  }
  return JAPEK.at(-1).slice(1);
}

const ITS = "https://its.binamarga.pu.go.id:8989/play/hls";
const JM = "https://jmlive.jasamarga.com/hls/5";

const nasional = [
  ["CT-01", 33, "Tambun Selatan", "Tambun Selatan", -6.2622, 107.0566],
  ["CT-02", 34, "Cikarang Barat · Jl. Sultan Hasanudin", "Cikarang Barat", -6.2585, 107.0880],
  ["CT-03", 35, "Cikarang Utara", "Cikarang Utara", -6.2618, 107.1530],
  ["CT-04", 36, "Cikarang Barat · Jl. Raya Teuku Umar", "Cikarang Barat", -6.2560, 107.1105],
  ["CT-05", 37, "Cakung Timur 1", "perbatasan (Jakarta Timur)", -6.1965, 106.9585],
  ["CT-06", 38, "Cakung Timur 2", "perbatasan (Jakarta Timur)", -6.1952, 106.9640],
  ["CT-07", 39, "Kedungwaringin", "Kedungwaringin", -6.2405, 107.2440],
].map(([kode, id, nama, kecamatan, lat, lon]) => ({
  id: kode.toLowerCase(), nama, jenis: "jalan", ruas: "Jalan nasional (ITS Bina Marga)", kecamatan, lat, lon,
  hls: `${ITS}/${kode}/index.m3u8`, halaman: `https://binamarga.pu.go.id/play-hls/${id}/its`, pengelola: "Ditjen Bina Marga",
}));

const tol = [
  [18, "Bekasi Timur → Tambun", "e8d86355-8a49-4de6-9fdd-1b4d21e92669", "Tambun Selatan"],
  [20, "Bekasi Timur → Tambun", "dafad606-2b05-4130-96dd-bed2110df111", "Tambun Selatan"],
  [22, "Bekasi Timur → Tambun", "bfc7766f-80dc-438e-bb44-2d37d9d0ce5d", "Tambun Selatan"],
  [22.4, "Tambun → Cibitung", "84b1db57-253f-48c5-84e4-33dd6cb1e825", "Tambun Selatan"],
  [26, "Cibitung → Cikarang Utama", "e4cba902-285e-4b4e-9853-6b7952fba9b9", "Cikarang Barat"],
  [28, "Cibitung → Cikarang Utama", "bf881e4a-f788-4e55-88f8-32fc4941d296", "Cikarang Barat"],
  [28.4, "Cikarang Utama → Cikarang Barat", "823bfe13-8562-49df-a120-7a89bf976c78", "Cikarang Barat"],
  [31, "Cikarang Barat → Cibatu", "bb5b6745-6719-4949-826f-2b9148eadfd4", "Cikarang Barat"],
  [35, "Cikarang Barat → Cibatu", "d63d21c5-8e77-4a97-b667-27725540eea7", "Cikarang Selatan"],
  [35.4, "Cibatu → Cikarang Pusat", "b9a7e29f-7876-4cdf-a363-e5feede10ac1", "Cikarang Selatan"],
  [38, "Cibatu → Cikarang Pusat", "a61c12e1-797a-4cd5-af47-b2a11df7c342", "Cikarang Pusat"],
  [38.4, "Cikarang Pusat → TIP KM 39A", "992bc6d3-b83e-4c28-aa00-ff3ce210c3c1", "Cikarang Pusat"],
  [40.5, "Cikarang Pusat → TIP KM 39A", "3f601755-e04f-47ab-8ddc-d877f275bd9f", "Cikarang Timur"],
  [40.9, "TIP KM 42B → Cikarang Pusat", "8e21bab4-059d-48a3-ab6f-bbe54fdb6ca1", "Cikarang Timur"],
  [42, "TIP KM 42B → Cikarang Pusat", "dddc3a19-15cd-4e93-88a5-fad1c00bf34d", "Cikarang Timur"],
].map(([km, arah, uuid, kecamatan]) => {
  const [lat, lon] = titikKm(km);
  const kmTeks = `KM ${Math.floor(km)}${km % 1 ? "+" + Math.round((km % 1) * 1000) : ""}`;
  return {
    id: "japek-" + uuid.slice(0, 8), nama: `Tol Japek ${kmTeks} · ${arah}`, jenis: "tol", ruas: "Tol Jakarta–Cikampek", kecamatan, lat, lon,
    hls: `${JM}/${uuid}/index.m3u8`, halaman: "https://binamarga.pu.go.id/contents/cctv_tol/?id_ruas=jakarta-cikampek", pengelola: "Jasa Marga",
  };
});

export const CCTV = [...nasional, ...tol];
