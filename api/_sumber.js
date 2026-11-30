// Daftar sumber data yang dipakai website (dan dibaca ulang oleh AI Agent).
// Setiap entri: nama, penyedia, situs (halaman yang bisa dibuka manusia), api (alamat yang diambil server), dipakai untuk apa.
const S = {
  bmkgPrakiraan: { nama: "Prakiraan cuaca per desa", penyedia: "BMKG", situs: "https://data.bmkg.go.id/prakiraan-cuaca/", api: "https://api.bmkg.go.id/publik/prakiraan-cuaca", untuk: "curah hujan & cuaca 3 harian per desa" },
  bmkgNowcast: { nama: "Peringatan dini cuaca (nowcast)", penyedia: "BMKG", situs: "https://www.bmkg.go.id/alerts/nowcast/id", api: "https://www.bmkg.go.id/alerts/nowcast/id", untuk: "peringatan dini hujan lebat/angin kencang resmi" },
  bmkgGempa: { nama: "Data gempa terbuka (TEWS)", penyedia: "BMKG", situs: "https://data.bmkg.go.id/gempabumi/", api: "https://data.bmkg.go.id/DataMKG/TEWS/", untuk: "gempa terkini, M5+, dan gempa dirasakan" },
  omForecast: { nama: "Open-Meteo Forecast API", penyedia: "Open-Meteo", situs: "https://open-meteo.com/en/docs", api: "https://api.open-meteo.com/v1/forecast", untuk: "hujan per jam, suhu terasa, angin & hembusan, petir, elevasi" },
  omFlood: { nama: "Open-Meteo Flood API (GloFAS)", penyedia: "Open-Meteo / Copernicus GloFAS", situs: "https://open-meteo.com/en/docs/flood-api", api: "https://flood-api.open-meteo.com/v1/flood", untuk: "debit sungai model" },
  omMarine: { nama: "Open-Meteo Marine API (SMOC)", penyedia: "Open-Meteo / Copernicus Marine", situs: "https://open-meteo.com/en/docs/marine-weather-api", api: "https://marine-api.open-meteo.com/v1/marine", untuk: "tinggi muka laut & pasang surut" },
  omUdara: { nama: "Open-Meteo Air Quality API (CAMS)", penyedia: "Open-Meteo / Copernicus CAMS", situs: "https://open-meteo.com/en/docs/air-quality-api", api: "https://air-quality-api.open-meteo.com/v1/air-quality", untuk: "PM2.5, PM10, O₃, NO₂, CO model per kecamatan" },
  waqi: { nama: "World Air Quality Index (stasiun terukur)", penyedia: "WAQI / aqicn.org", situs: "https://aqicn.org/", api: "https://api.waqi.info/v2/map/bounds", untuk: "AQI stasiun pemantau terdekat" },
  firms: { nama: "NASA FIRMS (MODIS & VIIRS)", penyedia: "NASA", situs: "https://firms.modaps.eosdis.nasa.gov/map/", api: "https://firms.modaps.eosdis.nasa.gov/api/area/", untuk: "titik panas/api dari satelit" },
  petabencana: { nama: "PetaBencana.id", penyedia: "Yayasan Peta Bencana", situs: "https://petabencana.id/", api: "https://api.petabencana.id/reports", untuk: "laporan banjir warga (pelengkap)" },
};

export const SUMBER = {
  banjir: [S.bmkgPrakiraan, S.bmkgNowcast, S.omForecast, S.omFlood, S.omMarine, S.petabencana],
  udara: [S.omUdara, S.waqi],
  "titik-api": [S.firms, S.omForecast],
  "cuaca-ekstrem": [S.omForecast, S.bmkgNowcast],
  gempa: [S.bmkgGempa],
};
SUMBER.indeks = [...new Set(Object.values(SUMBER).flat())];
