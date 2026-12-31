// Titik CCTV publik di wilayah Bekasi (Kabupaten, Kota, dan perbatasannya).
// Sumber: Ditjen Bina Marga Kementerian PU — binamarga.pu.go.id/cctv-ai (jalan nasional, ITS)
// dan binamarga.pu.go.id/contents/cctv_tol (ruas tol; stream dioperasikan Badan Usaha Jalan Tol).
// Koordinat adalah PERKIRAAN: sumber tidak memberi koordinat, jadi diletakkan menurut nama ruas / KM / STA.

// Garis bantu (KM → koordinat) untuk menaruh kamera tol menurut KM/STA.
const JALUR = {
  japek: [[10, -6.2560, 106.9560], [11, -6.2575, 106.9640], [14, -6.2490, 106.9905], [18, -6.2560, 107.0240], [22, -6.2700, 107.0540],
    [26, -6.2790, 107.0830], [31, -6.2830, 107.1290], [35, -6.2880, 107.1610], [38, -6.2990, 107.1870], [42, -6.3110, 107.2230]],
  // Cibitung–Cilincing: STA 0 di Simpang Susun Cibitung → STA 34 di Cilincing (Jakarta Utara).
  ctp: [[0, -6.2850, 107.0980], [5, -6.2400, 107.0900], [10, -6.1950, 107.0800], [15, -6.1600, 107.0550],
    [20, -6.1300, 107.0200], [26, -6.1150, 106.9750], [34, -6.1050, 106.9400]],
  // Cimanggis–Cibitung: KM ~50 sisi Cimanggis → Jatikarya (Kota Bekasi) → Setu → KM ~73 Cibitung.
  cimci: [[50, -6.3900, 106.9200], [56, -6.3920, 106.9650], [61, -6.3850, 107.0000], [65, -6.3700, 107.0300],
    [70, -6.3400, 107.0650], [73.4, -6.3100, 107.0850]],
};
function titik(jalur, km, geser = 0) {
  const J = JALUR[jalur];
  for (let i = 1; i < J.length; i++) {
    const [k0, a0, o0] = J[i - 1], [k1, a1, o1] = J[i];
    if (km <= k1 || i === J.length - 1) {
      const t = Math.min(1, Math.max(0, (km - k0) / (k1 - k0)));
      return [+(a0 + (a1 - a0) * t + geser).toFixed(5), +(o0 + (o1 - o0) * t).toFixed(5)];
    }
  }
}
const kmTeks = (km) => `KM ${Math.floor(km)}${km % 1 ? "+" + String(Math.round((km % 1) * 1000)).padStart(3, "0") : ""}`;
const id8 = (s) => s.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase();

const ITS = "https://its.binamarga.pu.go.id:8989/play/hls";
const JM = "https://jmlive.jasamarga.com/hls";
const BM_TOL = "https://binamarga.pu.go.id/contents/cctv_tol/?id_ruas=";

// ---------------------------------------------------------------- jalan nasional (ITS Bina Marga)
const nasional = [
  ["CT-01", 33, "Tambun Selatan", "Tambun Selatan", -6.2622, 107.0566],
  ["CT-02", 34, "Cikarang Barat · Jl. Sultan Hasanudin", "Cikarang Barat", -6.2585, 107.0880],
  ["CT-03", 35, "Cikarang Utara", "Cikarang Utara", -6.2618, 107.1530],
  ["CT-04", 36, "Cikarang Barat · Jl. Raya Teuku Umar", "Cikarang Barat", -6.2560, 107.1105],
  ["CT-05", 37, "Cakung Timur 1", "perbatasan (Jakarta Timur)", -6.1965, 106.9585],
  ["CT-06", 38, "Cakung Timur 2", "perbatasan (Jakarta Timur)", -6.1952, 106.9640],
  ["CT-07", 39, "Kedungwaringin", "Kedungwaringin", -6.2405, 107.2440],
].map(([kode, id, nama, kecamatan, lat, lon]) => ({
  id: kode.toLowerCase(), nama, jenis: "jalan", ruas: "Jalan nasional", kecamatan, lat, lon,
  hls: `${ITS}/${kode}/index.m3u8`, halaman: `https://binamarga.pu.go.id/play-hls/${id}/its`, pengelola: "Ditjen Bina Marga",
}));

const tolKam = (ruas, kode, pengelola, jalur, halaman) => ([km, arah, url, kecamatan, geser = 0]) => {
  const [lat, lon] = titik(jalur, km, geser);
  return { id: `${kode}-${id8(url.replace(/\/index\.m3u8$/, ""))}`, nama: `${ruas} ${arah.startsWith("STA") || arah.startsWith("GT") || arah.startsWith("On") || arah.startsWith("Traffic") ? arah : kmTeks(km) + (arah ? " · " + arah : "")}`,
    jenis: "tol", ruas, kecamatan, lat, lon, hls: url, halaman, pengelola };
};

// ---------------------------------------------------------------- Tol Jakarta–Cikampek (Jasa Marga)
const japek = [
  [11, "Bekasi Barat → SS Cikunir", "f1e4d40e-8ef3-40d1-887c-25b1da259b96", "Kota Bekasi (Bekasi Selatan)"],
  [11.2, "SS Cikunir → Bekasi Barat", "bc5d0ac4-4300-4103-91e7-2750ed2c58d2", "Kota Bekasi (Bekasi Selatan)"],
  [14, "Bekasi Barat → Bekasi Timur", "a458f084-f8ef-4b34-a2e3-58c51e27c429", "Kota Bekasi (Bekasi Timur)"],
  [18, "Bekasi Timur → Tambun", "e8d86355-8a49-4de6-9fdd-1b4d21e92669", "Tambun Selatan"],
  [20, "Bekasi Timur → Tambun", "dafad606-2b05-4130-96dd-bed2110df111", "Tambun Selatan"],
  [22, "Bekasi Timur → Tambun", "bfc7766f-80dc-438e-bb44-2d37d9d0ce5d", "Tambun Selatan"],
  [22.4, "Tambun → Cibitung", "84b1db57-253f-48c5-84e4-33dd6cb1e825", "Tambun Selatan"],
  [26, "Cibitung → Cikarang Utama", "e4cba902-285e-4b4e-9853-6b7952fba9b9", "Cikarang Barat"],
  [28, "Cibitung → Cikarang Utama", "bf881e4a-f788-4e55-88f8-32fc4941d296", "Cikarang Barat"],
  [28.4, "Cikarang Utama → Cikarang Barat", "823bfe13-8562-49df-a120-7a89bf976c78", "Cikarang Barat"],
  [31, "Cikarang Barat → Cibatu", "bb5b6745-6719-4949-826f-2b9148eadfd4", "Cikarang Barat"],
  [35, "Cikarang Barat → Cibatu", "d63d21c5-8e77-4a97-b667-27725540eea7", "Cikarang Selatan"],
  [35.2, "EWS Cikarang Barat → Cibatu", "ce57aab1-89b1-4917-a25c-b8b86c9c178d", "Cikarang Selatan"],
  [35.4, "Cibatu → Cikarang Pusat", "b9a7e29f-7876-4cdf-a363-e5feede10ac1", "Cikarang Selatan"],
  [38, "Cibatu → Cikarang Pusat", "a61c12e1-797a-4cd5-af47-b2a11df7c342", "Cikarang Pusat"],
  [38.4, "Cikarang Pusat → TIP KM 39A", "992bc6d3-b83e-4c28-aa00-ff3ce210c3c1", "Cikarang Pusat"],
  [38.6, "TIP KM 42B → Cikarang Pusat", "6a88272d-91b4-40f5-83d5-8ca5c4dbae88", "Cikarang Pusat"],
  [40.5, "Cikarang Pusat → TIP KM 39A", "3f601755-e04f-47ab-8ddc-d877f275bd9f", "Cikarang Timur"],
  [40.9, "TIP KM 42B → Cikarang Pusat", "8e21bab4-059d-48a3-ab6f-bbe54fdb6ca1", "Cikarang Timur"],
  [42, "TIP KM 42B → Cikarang Pusat", "dddc3a19-15cd-4e93-88a5-fad1c00bf34d", "Cikarang Timur"],
].map(([km, arah, uuid, kec]) => [km, arah, `${JM}/5/${uuid}/index.m3u8`, kec])
  .map(tolKam("Tol Japek", "japek", "Jasa Marga", "japek", BM_TOL + "jakarta-cikampek"));

// ---------------------------------------------------------------- Jalan Layang MBZ (di atas Tol Japek)
const kecJapek = (km) => (km < 16 ? "Kota Bekasi" : km < 24 ? "Tambun Selatan" : km < 32 ? "Cikarang Barat" : km < 37 ? "Cikarang Selatan" : "Cikarang Pusat");
const mbz = [
  [10, "095068e4-b9a1-492e-8fcf-d5fe53021fc9"], [10.5, "43d807e4-3d04-4f9d-a0d7-d835097ed533"], [11, "16959224-dc00-4b81-a7d5-4a6e48d82865"],
  [12, "88f74129-b2b4-476e-a4e6-c72e217aea2e"], [13, "67570ddc-ca9d-43e2-b3c2-5918261d5b8c"], [14, "0f7b6692-c7f6-4ff2-8cae-14fe869dcd0b"],
  [15, "190e7893-d88e-4faf-8554-0854ac4a617c"], [16, "c3fe5b96-4c99-4987-99d2-5fd281c51016"], [17, "c753c0b3-97d6-4766-9498-f3ff0056c689"],
  [18, "2ec1f895-26e2-4314-8569-a5c9bf3763a0"], [19, "282a7440-3252-44b7-a61b-7f22fec6ee1f"], [20, "bc7e0302-7afa-4d54-bf97-499563704f9f"],
  [21, "d8033612-2d2c-4beb-8d2b-bc2d687df243"], [22, "794d1998-b95a-4903-b15f-4025dab91124"], [23, "4e53703c-4ea0-4f73-bd86-93fe87118a37"],
  [24, "38f71b4b-f457-47f9-bf6b-732900684bdb"], [25, "fd67d1fa-01d9-4e7a-8a30-4d8c755f1bc1"], [26, "64783d53-cfd0-4c3d-bdda-7c0cd6dd4e47"],
  [27, "31097b0d-7c2d-4cac-84f8-732c61bf5761"], [28, "2959e840-8da7-4653-baa3-33e283d0ffb0"], [29, "bd101578-ed21-485a-9a7c-d4cc9a7e5245"],
  [30, "4079880e-09eb-4936-adec-a5e16ee38839"], [32, "a119c659-fc53-4b52-8a03-1de4d34e5ed6"], [33, "fe2ec06a-1ca1-4f87-81c1-763a2ac17f27"],
  [34, "0af0de2c-f585-437f-82ed-804bf4a500be"], [35, "d3daefdd-c434-4165-8519-6df4d96118f6"], [36, "a37cca80-92aa-4171-838d-1fe83380745d"],
  [37, "a2e06a20-2248-4bda-b423-bf92b3549dbd"], [38, "a7828b67-a910-4b8d-b2db-08c334520595"],
].map(([km, uuid]) => [km, "", `${JM}/29/${uuid}/index.m3u8`, kecJapek(km), 0.0012]) // sedikit digeser agar tidak menumpuk dengan Tol Japek
  .map(tolKam("Layang MBZ", "mbz", "Jasa Marga", "japek", BM_TOL + "jalan-layang-mbz"));

// ---------------------------------------------------------------- Tol Cibitung–Cilincing (CTP)
const kecCtp = (sta) => (sta < 6 ? "Cikarang Barat / Cibitung" : sta < 13 ? "Babelan / Cibitung" : sta < 26 ? "Tarumajaya" : "perbatasan (Jakarta Utara)");
const ctp = [[1, 18], [2, 29], [3, 34], [5, 44], [6, 39], [7, 40], [8, 41], [10, 32], [11, 33], [12, 22], [13, 23], [18, 21],
  [20, 13], [21, 16], [22, 31], [23, 24], [25, 6], [26, 36], [28, 38], [29, 17], [30, 14], [33, 37]]
  .map(([sta, cam]) => [sta, `STA ${sta}`, `https://cctv.ctptollways.com:2254/streams/cam_${cam}/index.m3u8`, kecCtp(sta)])
  .map(tolKam("Tol Cibitung–Cilincing", "ctp", "CTP Tollways", "ctp", BM_TOL + "cibitung-cilincing"));

// ---------------------------------------------------------------- Tol Cimanggis–Cibitung
const CCT = "https://streaming-cct.co.id/LiveApp/streams";
const kecCimci = (km) => (km < 58 ? "Kota Bekasi (Jatisampurna)" : km < 68 ? "perbatasan (Bantargebang / Kab. Bogor)" : "Setu");
const cimci = [
  [55.9, "GT Jatikarya 1", "222170400250068902122953"], [55.95, "GT Jatikarya 2", "692570761636324091874119"],
  [56.05, "On Ramp Jatikarya", "808428562383454739684500"], [56.1, "Traffic Light Jatikarya", "395563568012170999809057"],
  [50.1, "", "507909711721836488619938"], [51, "", "862319596737576314743177"], [53.4, "", "086623470392836343757862"],
  [54, "", "728033679170510237677933"], [54.4, "", "513568218162926065451774"], [55, "", "042926552556500254096382"],
  [55.4, "", "240320474473743062493512"], [55.65, "", "419578865556916403624234"], [56, "", "753814245775591052124656"],
  [59.4, "", "418964061815952674729554"], [61.6, "", "309234587115641908709722"], [64.4, "", "859389239238521120834932"],
  [65.8, "", "167013141883764986350307"], [70.4, "", "380686335677885377945037"], [72.6, "", "871311996681478545431857"],
  [73.4, "", "506841805129051037322084"],
].map(([km, nama, sid]) => [km, nama, `${CCT}/${sid}.m3u8`, kecCimci(km)])
  .map(tolKam("Tol Cimanggis–Cibitung", "cimci", "Cimanggis Cibitung Tollways", "cimci", BM_TOL + "cimanggis-cibitung"));

// ---------------------------------------------------------------- Tol Becakayu (ujung Bekasi)
const becakayu = [
  ["GT Marga Jaya 1", "1/3", -6.2468, 106.9935], ["KM 14 · arah Bekasi", "1/50", -6.2440, 106.9790], ["KM 15 · arah Bekasi", "1/47", -6.2455, 106.9870],
].map(([nama, p, lat, lon]) => ({
  id: "becakayu-" + p.replace("/", "-"), nama: `Tol Becakayu ${nama}`, jenis: "tol", ruas: "Tol Becakayu", kecamatan: "Kota Bekasi (Bekasi Selatan)",
  lat, lon, hls: `https://cctv.kkdm.co.id/api/cctv/${p}/index.m3u8`, halaman: BM_TOL + "bekasi-cawang-kampung-melayu", pengelola: "Kresna Kusuma Dyandra Marga",
}));

// Kamera yang memakai stream sama digabung (sumber kadang memberi URL sama untuk dua titik).
const semua = [...nasional, ...japek, ...mbz, ...ctp, ...cimci, ...becakayu];
const dilihat = new Set();
export const CCTV = semua.filter((k) => !dilihat.has(k.hls) && dilihat.add(k.hls));
export const RUAS = ["Jalan nasional", "Tol Japek", "Layang MBZ", "Tol Cibitung–Cilincing", "Tol Cimanggis–Cibitung", "Tol Becakayu"];
