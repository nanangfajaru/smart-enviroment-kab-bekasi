// Modul data Smart Environment Kabupaten Bekasi (di luar banjir):
// kualitas udara, titik api, cuaca ekstrem, gempa, kekeringan, dan indeks terpadu.
// Semua API luar diambil DI SERVER; agent Hermes dan dashboard hanya membaca endpoint web ini.
// Kunci opsional (Environment Variables Vercel): WAQI_TOKEN (stasiun udara), FIRMS_MAP_KEY (titik api).
import { KECAMATAN, getJSON, getText, jarakKm } from "./_lib.js";
import { sumberData } from "./_data.js";
import { nilaiSemua } from "./_risiko.js";
import { bacaSim, infoSim, katalog } from "./_skenario.js";

export const STATUS = ["normal", "waspada", "siaga", "awas"];
const rank = (s) => Math.max(0, STATUS.indexOf(s));
const naik = (s, n = 1) => STATUS[Math.min(3, rank(s) + n)];
const maxStatus = (...s) => STATUS[Math.max(0, ...s.map(rank))];
const r1 = (x, d = 1) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const LAT = KECAMATAN.map((k) => k.lat).join(",");
const LON = KECAMATAN.map((k) => k.lon).join(",");
const PUSAT = { lat: -6.25, lon: 107.13 }; // kira-kira tengah Kabupaten Bekasi
export const jamWib = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 13); // YYYY-MM-DDTHH
const tglWib = (offsetHari = 0) => new Date(Date.now() + 7 * 3600e3 + offsetHari * 864e5).toISOString().slice(0, 10);
const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);

// Cache per instance fungsi (CDN Vercel menambah cache di depannya).
const memo = new Map();
async function cache(key, ttlMs, fn) {
  const h = memo.get(key);
  if (h && Date.now() - h.t < ttlMs) return h.v;
  const v = await fn();
  memo.set(key, { t: Date.now(), v });
  return v;
}

export function arahDerajat(a, b, c, d) {
  const r = Math.PI / 180;
  const y = Math.sin((d - b) * r) * Math.cos(c * r);
  const x = Math.cos(a * r) * Math.sin(c * r) - Math.sin(a * r) * Math.cos(c * r) * Math.cos((d - b) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const MATA_ANGIN = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];
export const mataAngin = (deg) => (deg == null ? null : MATA_ANGIN[Math.round(deg / 45) % 8]);

function kecTerdekat(lat, lon) {
  let best = null;
  for (const k of KECAMATAN) {
    const d = jarakKm(lat, lon, k.lat, k.lon);
    if (!best || d < best.d) best = { k, d };
  }
  return best;
}

// ======================================================================= KUALITAS UDARA
// ISPU (Permen LHK P.14/2020) dihitung dari rata-rata 24 jam PM2.5 dan PM10 model CAMS.
const BP = {
  pm25: [[0, 0], [15.5, 50], [55.4, 100], [150.4, 200], [250.4, 300], [500, 500]],
  pm10: [[0, 0], [50, 50], [150, 100], [350, 200], [420, 300], [500, 500]],
};
export function subIndeks(bp, x) {
  if (x == null) return null;
  for (let i = 1; i < bp.length; i++) {
    if (x <= bp[i][0]) {
      const [xb, ib] = bp[i - 1], [xa, ia] = bp[i];
      return Math.round(((ia - ib) / (xa - xb)) * (x - xb) + ib);
    }
  }
  return 500;
}
export const kategoriIspu = (i) => (i == null ? null : i <= 50 ? "Baik" : i <= 100 ? "Sedang" : i <= 200 ? "Tidak Sehat" : i <= 300 ? "Sangat Tidak Sehat" : "Berbahaya");
const statusIspu = (i) => (i == null ? "normal" : i <= 100 ? "normal" : i <= 200 ? "waspada" : i <= 300 ? "siaga" : "awas");
// AQI US-EPA (WAQI): ≤150 setara ISPU Baik/Sedang, 151–200 Tidak Sehat, 201–300 Sangat Tidak Sehat, >300 Berbahaya.
const statusAqiUs = (a) => (a == null ? "normal" : a <= 150 ? "normal" : a <= 200 ? "waspada" : a <= 300 ? "siaga" : "awas");
const kategoriAqiUs = (a) => (a == null ? null : a <= 50 ? "Baik" : a <= 100 ? "Sedang" : a <= 150 ? "Tidak sehat bagi kelompok sensitif" : a <= 200 ? "Tidak sehat" : a <= 300 ? "Sangat tidak sehat" : "Berbahaya");

const rata = (v, a, b) => {
  const x = v.slice(Math.max(0, a), b).filter((n) => n != null);
  return x.length ? x.reduce((s, n) => s + n, 0) / x.length : null;
};

async function stasiunWaqi() {
  const token = process.env.WAQI_TOKEN;
  if (!token) return { aktif: false, perluKunci: "WAQI_TOKEN", stasiun: [] };
  try {
    const j = await getJSON(`https://api.waqi.info/v2/map/bounds?latlng=-6.60,106.90,-5.90,107.35&networks=all&token=${encodeURIComponent(token)}`);
    if (j.status !== "ok") throw new Error(j.data || "WAQI error");
    const stasiun = j.data
      .map((s) => {
        const aqi = Number(s.aqi);
        const dekat = kecTerdekat(s.lat, s.lon);
        const waktu = s.station?.time || null;
        const umurJam = waktu ? (Date.now() - new Date(waktu).getTime()) / 3600e3 : null;
        return {
          uid: s.uid, nama: s.station?.name, lat: s.lat, lon: s.lon, aqiUs: Number.isFinite(aqi) ? aqi : null,
          kategori: kategoriAqiUs(Number.isFinite(aqi) ? aqi : null), waktu, segar: umurJam != null && umurJam <= 6,
          kecamatanTerdekat: dekat.k.nama, jarakKm: r1(dekat.d),
        };
      })
      .filter((s) => s.aqiUs != null);
    return { aktif: true, stasiun };
  } catch (e) {
    return { aktif: false, error: String(e.message || e), stasiun: [] };
  }
}

export function udara(sim = null) {
  return cache(sim?.udara ? `udara:${sim.id}` : "udara", 20 * 60e3, async () => {
    const vars = "pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide,us_aqi";
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&hourly=${vars}&past_days=1&forecast_days=3&timezone=Asia%2FJakarta`;
    let [om, st] = await cache("udara-mentah", 20 * 60e3, () => Promise.all([getJSON(url, 20000).then(arr).catch((e) => ({ error: String(e.message || e) })), stasiunWaqi()]));
    if (sim?.udara) [om, st] = simUdara(om, st, sim.udara);
    const now = jamWib();
    const kecamatan = KECAMATAN.map((k, i) => {
      const o = Array.isArray(om) ? om[i] : null;
      const h = o?.hourly;
      let model = null;
      if (h) {
        const idx = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === now));
        const pm25_24 = rata(h.pm2_5, idx - 23, idx + 1), pm10_24 = rata(h.pm10, idx - 23, idx + 1);
        const ispu = Math.max(subIndeks(BP.pm25, pm25_24) ?? 0, subIndeks(BP.pm10, pm10_24) ?? 0);
        // Prakiraan: ISPU rata-rata 24 jam bergulir tertinggi dalam 48 jam ke depan.
        let maks = { ispu: ispu, waktu: h.time[idx] };
        for (let j = idx + 1; j <= Math.min(h.time.length - 1, idx + 48); j++) {
          const v = Math.max(subIndeks(BP.pm25, rata(h.pm2_5, j - 23, j + 1)) ?? 0, subIndeks(BP.pm10, rata(h.pm10, j - 23, j + 1)) ?? 0);
          if (v > maks.ispu) maks = { ispu: v, waktu: h.time[j] };
        }
        let puncakPm25 = null;
        for (let j = idx; j <= Math.min(h.time.length - 1, idx + 24); j++) if (h.pm2_5[j] != null && (!puncakPm25 || h.pm2_5[j] > puncakPm25.nilai)) puncakPm25 = { waktu: h.time[j], nilai: r1(h.pm2_5[j]) };
        model = {
          waktu: h.time[idx], ispu, kategori: kategoriIspu(ispu), dominan: (subIndeks(BP.pm25, pm25_24) ?? 0) >= (subIndeks(BP.pm10, pm10_24) ?? 0) ? "PM2.5" : "PM10",
          pm25Rata24: r1(pm25_24), pm10Rata24: r1(pm10_24), pm25Sekarang: r1(h.pm2_5[idx]), ozonSekarang: r1(h.ozone[idx]), no2Sekarang: r1(h.nitrogen_dioxide[idx]),
          coSekarang: r1(h.carbon_monoxide[idx], 0), aqiUsSekarang: h.us_aqi?.[idx] ?? null,
          prakiraan48Jam: { ispuMaks: maks.ispu, kategori: kategoriIspu(maks.ispu), waktu: maks.waktu }, puncakPm25_24Jam: puncakPm25,
        };
      }
      // Stasiun terukur terdekat (≤12 km, data ≤6 jam) mengalahkan model bila lebih buruk.
      const dekat = st.stasiun.filter((s) => s.segar).map((s) => ({ s, d: jarakKm(k.lat, k.lon, s.lat, s.lon) })).filter((x) => x.d <= 12).sort((a, b) => a.d - b.d)[0];
      const stModel = model ? statusIspu(model.ispu) : "normal";
      const stStasiun = dekat ? statusAqiUs(dekat.s.aqiUs) : "normal";
      // Pengukuran mengalahkan model: bila ada stasiun segar ≤12 km, status mengikuti stasiun.
      const status = dekat ? stStasiun : stModel;
      const faktor = [];
      if (dekat) faktor.push(`terukur stasiun ${dekat.s.nama} (${r1(dekat.d)} km): AQI ${dekat.s.aqiUs} – ${dekat.s.kategori}`);
      else if (model && rank(stModel)) faktor.push(`ISPU model ${model.ispu} (${model.kategori}), belum dikonfirmasi stasiun`);
      if (model && rank(statusIspu(model.prakiraan48Jam.ispuMaks)) > rank(status)) faktor.push(`prakiraan memburuk: ISPU ${model.prakiraan48Jam.ispuMaks} sekitar ${model.prakiraan48Jam.waktu.slice(5).replace("T", " ")}`);
      return {
        id: k.id, nama: k.nama, lat: k.lat, lon: k.lon, status, faktor, model,
        stasiunTerdekat: dekat ? { nama: dekat.s.nama, jarakKm: r1(dekat.d), aqiUs: dekat.s.aqiUs, kategori: dekat.s.kategori, waktu: dekat.s.waktu } : null,
      };
    });
    return {
      modul: "udara", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: Array.isArray(om),
      error: Array.isArray(om) ? null : om.error,
      sumber: {
        model: "Open-Meteo Air Quality (CAMS global, resolusi ±45 km, prakiraan 5 hari, diperbarui 2×/hari)",
        stasiun: st.aktif ? "World Air Quality Index (aqicn.org), pengukuran sensor" : `Stasiun terukur belum aktif${st.perluKunci ? ` (isi ${st.perluKunci} di Vercel)` : st.error ? `: ${st.error}` : ""}`,
      },
      catatan: "Status kecamatan mengikuti pengukuran stasiun terdekat (≤12 km, data ≤6 jam) bila ada; selain itu memakai ISPU model CAMS (rata-rata 24 jam PM2.5 & PM10). Model global beresolusi kasar dan bisa jauh berbeda dari pengukuran, jadi angka model hanya perkiraan.",
      stasiun: st, kecamatan,
    };
  });
}

// ======================================================================= CUACA EKSTREM
export function cuacaEkstrem(sim = null) {
  return cache(sim?.cuaca ? `cuaca:${sim.id}` : "cuaca", 15 * 60e3, async () => {
    const hv = "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index";
    const cv = "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m";
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&hourly=${hv}&current=${cv}&forecast_days=3&timezone=Asia%2FJakarta`;
    let om = await cache("cuaca-mentah", 15 * 60e3, async () => arr(await getJSON(url, 20000)));
    if (sim?.cuaca) om = simCuaca(om, sim.cuaca);
    const now = jamWib();
    const kecamatan = KECAMATAN.map((k, i) => {
      const h = om[i]?.hourly, c = om[i]?.current || {};
      const idx = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === now));
      const jendela = (n) => [...Array(n).keys()].map((j) => idx + j).filter((j) => j < h.time.length);
      const puncak = (key, n = 24) => jendela(n).reduce((b, j) => (h[key][j] != null && (!b || h[key][j] > b.nilai) ? { nilai: h[key][j], waktu: h.time[j] } : b), null);
      const jumlah = (key, n) => r1(jendela(n).reduce((s, j) => s + (h[key][j] || 0), 0));
      const terasa = puncak("apparent_temperature"), gust = puncak("wind_gusts_10m"), hujanJam = puncak("precipitation"), uv = puncak("uv_index"), suhu = puncak("temperature_2m");
      const petirJ = jendela(24).find((j) => h.weather_code[j] >= 95);
      const hujan6 = jumlah("precipitation", 6), hujan24 = jumlah("precipitation", 24);
      const faktor = [];
      let skor = 0;
      const tambah = (p, ket) => { skor += p; faktor.push({ poin: p, ket }); };
      const jam = (w) => w?.slice(11, 16);
      if (terasa?.nilai >= 46) tambah(2, `panas berbahaya: suhu terasa ${r1(terasa.nilai)}°C pukul ${jam(terasa.waktu)}`);
      else if (terasa?.nilai >= 42) tambah(1, `panas ekstrem: suhu terasa ${r1(terasa.nilai)}°C pukul ${jam(terasa.waktu)}`);
      if (gust?.nilai >= 60) tambah(2, `angin sangat kencang: hembusan ${r1(gust.nilai, 0)} km/jam pukul ${jam(gust.waktu)}`);
      else if (gust?.nilai >= 45) tambah(1, `angin kencang: hembusan ${r1(gust.nilai, 0)} km/jam pukul ${jam(gust.waktu)}`);
      if (hujanJam?.nilai >= 20) tambah(2, `hujan sangat lebat ${r1(hujanJam.nilai)} mm/jam pukul ${jam(hujanJam.waktu)}`);
      else if (hujanJam?.nilai >= 10) tambah(1, `hujan lebat ${r1(hujanJam.nilai)} mm/jam pukul ${jam(hujanJam.waktu)}`);
      // Badai petir sore lazim di musim hujan: hanya menambah poin bila ada faktor ekstrem lain.
      if (petirJ != null && skor > 0) tambah(1, `potensi badai petir mulai pukul ${jam(h.time[petirJ])}`);
      const status = skor >= 5 ? "awas" : skor >= 3 ? "siaga" : skor >= 1 ? "waspada" : "normal";
      return {
        id: k.id, nama: k.nama, lat: k.lat, lon: k.lon, status, skor, faktor: faktor.map((f) => f.ket),
        sekarang: { suhu: c.temperature_2m, terasa: c.apparent_temperature, lembap: c.relative_humidity_2m, hujan: c.precipitation, kodeCuaca: c.weather_code,
          angin: c.wind_speed_10m, hembusan: c.wind_gusts_10m, arahAnginDari: c.wind_direction_10m, arahAnginDariTeks: mataAngin(c.wind_direction_10m) },
        puncak24Jam: { suhu: suhu && { ...suhu, nilai: r1(suhu.nilai) }, terasa: terasa && { ...terasa, nilai: r1(terasa.nilai) }, uv: uv && { ...uv, nilai: r1(uv.nilai) },
          hembusan: gust && { ...gust, nilai: r1(gust.nilai, 0) }, hujanPerJam: hujanJam && { ...hujanJam, nilai: r1(hujanJam.nilai) } },
        hujan6Jam: hujan6, hujan24Jam: hujan24, badaiPetir: petirJ != null ? h.time[petirJ] : null,
        uvEkstrem: uv?.nilai >= 11,
      };
    });
    return {
      modul: "cuaca-ekstrem", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: true,
      sumber: "Open-Meteo Forecast (model cuaca terbaik untuk lokasi, per jam)",
      ambang: "Suhu terasa ≥42°C +1, ≥46°C +2 · hembusan angin ≥45 km/jam +1, ≥60 +2 · hujan ≥10 mm/jam +1, ≥20 +2 (kategori BMKG lebat/sangat lebat) · badai petir +1 bila ada faktor lain. Status: 1–2 Waspada, 3–4 Siaga, ≥5 Awas. UV ≥11 ditampilkan sebagai informasi.",
      kecamatan,
    };
  });
}

// ======================================================================= TITIK API
const FIRMS_SUMBER = ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "MODIS_NRT"];
const FIRMS_BBOX = "106.85,-6.60,107.40,-5.90"; // Kabupaten Bekasi + penyangga ±10 km

export function parseCsv(teks) {
  const baris = teks.trim().split(/\r?\n/);
  if (baris.length < 2 || !baris[0].includes("latitude")) return [];
  const kol = baris[0].split(",");
  return baris.slice(1).map((b) => Object.fromEntries(b.split(",").map((v, i) => [kol[i], v])));
}

export function titikApi(sim = null) {
  return cache(sim?.api ? `api:${sim.id}:${Math.floor(Date.now() / 600e3)}` : "api", 10 * 60e3, async () => {
    const key = process.env.FIRMS_MAP_KEY;
    if (!key && !sim?.api) {
      return {
        modul: "titik-api", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: false, perluKunci: "FIRMS_MAP_KEY",
        sumber: "NASA FIRMS (MODIS & VIIRS, near real-time ±3 jam)", catatan: "Data titik api belum aktif: isi FIRMS_MAP_KEY di Environment Variables Vercel.",
        titik: [], kecamatan: KECAMATAN.map((k) => ({ id: k.id, nama: k.nama, lat: k.lat, lon: k.lon, status: "normal", jumlah24Jam: 0, faktor: [] })),
      };
    }
    let hasil = key ? await cache("api-mentah", 10 * 60e3, () => Promise.all(FIRMS_SUMBER.map((s) =>
      getText(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(key)}/${s}/${FIRMS_BBOX}/2`, 20000)
        .then((t) => ({ s, rows: parseCsv(t) })).catch((e) => ({ s, rows: [], error: String(e.message || e) }))))) : [];
    if (sim?.api) hasil = [...hasil, { s: "SIMULASI", rows: simApiRows(sim.api) }];
    const angin = await cuacaEkstrem(sim).catch(() => null);
    const anginKec = Object.fromEntries((angin?.kecamatan || []).map((k) => [k.id, k.sekarang]));
    const titik = [];
    for (const { s, rows } of hasil) {
      for (const r of rows) {
        const lat = +r.latitude, lon = +r.longitude;
        const t = String(r.acq_time || "").padStart(4, "0");
        const utc = new Date(`${r.acq_date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
        const conf = r.confidence;
        const yakin = s === "SIMULASI" ? true : s.startsWith("MODIS") ? +conf >= 30 : conf === "n" || conf === "h" || conf === "nominal" || conf === "high";
        const dk = kecTerdekat(lat, lon);
        titik.push({
          lat, lon, sumber: s, waktu: new Date(utc.getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " WIB", waktuUtc: utc.toISOString(),
          umurJam: r1((Date.now() - utc.getTime()) / 3600e3), keyakinan: conf, yakin, frp: r1(+r.frp), siangMalam: r.daynight === "D" ? "siang" : "malam",
          kecamatan: dk.d <= 7 ? dk.k.nama : null, kecamatanId: dk.d <= 7 ? dk.k.id : null, terdekat: dk.k.nama, jarakKm: r1(dk.d),
        });
      }
    }
    titik.sort((a, b) => b.waktuUtc.localeCompare(a.waktuUtc));
    const baru = titik.filter((p) => p.yakin && p.umurJam <= 24);
    // Arah asap = berlawanan arah datangnya angin; kecamatan ≤25 km di sektor ±35° terkena asap.
    const asap = {};
    for (const p of baru) {
      const sumberKec = KECAMATAN.find((k) => k.nama === p.terdekat);
      const w = anginKec[sumberKec?.id];
      if (!w || w.arahAnginDari == null) continue;
      const arahAsap = (w.arahAnginDari + 180) % 360;
      p.arahAsap = mataAngin(arahAsap);
      for (const k of KECAMATAN) {
        if (k.id === p.kecamatanId) continue;
        const d = jarakKm(p.lat, p.lon, k.lat, k.lon);
        const selisih = Math.abs(((arahDerajat(p.lat, p.lon, k.lat, k.lon) - arahAsap + 540) % 360) - 180);
        if (d <= 25 && selisih <= 35) (asap[k.id] ||= new Set()).add(p.kecamatan || `dekat ${p.terdekat}`);
      }
    }
    const kecamatan = KECAMATAN.map((k) => {
      const di = baru.filter((p) => p.kecamatanId === k.id);
      const frp = r1(di.reduce((s, p) => s + (p.frp || 0), 0));
      let status = di.length >= 8 ? "awas" : di.length >= 3 || frp >= 20 ? "siaga" : di.length >= 1 ? "waspada" : "normal";
      const faktor = [];
      if (di.length) faktor.push(`${di.length} titik api 24 jam (FRP ${frp} MW)`);
      if (asap[k.id]) { status = maxStatus(status, "waspada"); faktor.push(`berpotensi terkena asap dari ${[...asap[k.id]].join(", ")}`); }
      return { id: k.id, nama: k.nama, lat: k.lat, lon: k.lon, status, jumlah24Jam: di.length, frp24Jam: frp, faktor };
    });
    return {
      modul: "titik-api", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: true,
      sumber: "NASA FIRMS (MODIS & VIIRS S-NPP/NOAA-20/NOAA-21, near real-time ±3 jam setelah satelit melintas) + arah angin Open-Meteo",
      catatan: (key ? "" : "FIRMS belum aktif: hanya titik simulasi. ") + "Satelit melintas beberapa kali sehari, jadi titik api tidak terpantau terus-menerus. Penentuan kecamatan memakai titik pantau terdekat (≤7 km), bukan batas wilayah resmi.",
      galatSumber: hasil.filter((h) => h.error).map((h) => `${h.s}: ${h.error}`),
      jumlah48Jam: titik.length, jumlahYakin24Jam: baru.length, titik: titik.slice(0, 200), kecamatan,
    };
  });
}

// ======================================================================= GEMPA
const ROMAWI = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
export function mmiBekasi(teks) {
  if (!teks) return null;
  const m = String(teks).match(/\b((?:X|IX|VI{0,3}|IV|I{1,3}))(?:\s*-\s*((?:X|IX|VI{0,3}|IV|I{1,3})))?\s+(?:Kab(?:upaten)?\.?\s*|Kota\s*)?Bekasi/i);
  if (!m) return null;
  return Math.max(ROMAWI[m[1].toUpperCase()] || 0, ROMAWI[(m[2] || "").toUpperCase()] || 0) || null;
}
export function levelGempa(M, d, mmi) {
  if ((mmi && mmi >= 5) || (M >= 6 && d <= 100)) return "awas";
  if ((mmi && mmi >= 3) || (M >= 5 && d <= 150) || (M >= 6 && d <= 300)) return "siaga";
  if (mmi || (M >= 4 && d <= 150) || (M >= 5 && d <= 300)) return "waspada";
  return "normal";
}
export function gempa(sim = null) {
  return cache(sim?.gempa ? `gempa:${sim.id}:${sim.simid}` : "gempa", 90e3, async () => {
    const base = "https://data.bmkg.go.id/DataMKG/TEWS/";
    let [auto, terkini, dirasakan] = await cache("gempa-mentah", 90e3, () => Promise.all(["autogempa.json", "gempaterkini.json", "gempadirasakan.json"].map((f) =>
      getJSON(base + f, 15000).then((j) => arr(j?.Infogempa?.gempa)).catch(() => []))));
    if (sim?.gempa) auto = [simGempaRaw(sim.gempa, sim), ...auto];
    const unik = new Map();
    for (const g of [...auto, ...dirasakan, ...terkini]) {
      const id = `${String(g.DateTime).slice(0, 16)}|${g.Coordinates}`; // gabung catatan yang sama dari beberapa daftar
      if (unik.has(id)) { if (g.Dirasakan && !unik.get(id).dirasakan) unik.get(id).dirasakan = g.Dirasakan; continue; }
      const [lat, lon] = String(g.Coordinates || "").split(",").map(Number);
      if (!Number.isFinite(lat)) continue;
      const M = +g.Magnitude, d = r1(jarakKm(PUSAT.lat, PUSAT.lon, lat, lon), 0);
      unik.set(id, { id, waktu: g.DateTime, tanggal: g.Tanggal, jam: g.Jam, magnitudo: M, kedalaman: g.Kedalaman, lat, lon, wilayah: g.Wilayah,
        potensi: g.Potensi || null, dirasakan: g.Dirasakan || null, jarakKeBekasiKm: d, shakemap: g.Shakemap ? `${base}${g.Shakemap}` : null, simulasi: !!g.simulasi });
    }
    const daftar = [...unik.values()].map((g) => {
      const mmi = mmiBekasi(g.dirasakan);
      return { ...g, mmiBekasi: mmi, dirasakanDiBekasi: !!mmi, level: levelGempa(g.magnitudo, g.jarakKeBekasiKm, mmi), umurJam: r1((Date.now() - new Date(g.waktu).getTime()) / 3600e3) };
    }).sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
    const baru = daftar.filter((g) => g.umurJam != null && g.umurJam <= 24);
    const status = maxStatus(...baru.map((g) => g.level), "normal");
    const relevan = baru.filter((g) => g.level !== "normal");
    return {
      modul: "gempa", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: daftar.length > 0,
      sumber: "BMKG data terbuka (autogempa, 15 gempa M5+, 15 gempa dirasakan)",
      aturan: "Awas: dirasakan ≥V MMI di Bekasi atau M≥6 ≤100 km. Siaga: dirasakan ≥III MMI, M≥5 ≤150 km, atau M≥6 ≤300 km. Waspada: dirasakan di Bekasi, M≥4 ≤150 km, atau M≥5 ≤300 km. Berlaku 24 jam sejak gempa.",
      statusKabupaten: status, terbaru: daftar[0] || null, relevan24Jam: relevan, daftar: daftar.slice(0, 20),
    };
  });
}

// ======================================================================= KEKERINGAN
// Hari Tanpa Hujan (HTH, hujan harian <1 mm) mengikuti kategori BMKG: 21–30 panjang, 31–60 sangat panjang, >60 kekeringan ekstrem.
export const FOKUS_PERTANIAN = ["03", "04", "12", "13", "14", "15", "16", "17", "23"];
export function levelKering(hth, neraca30, p30) {
  let lv = hth > 60 ? 3 : hth > 30 ? 2 : hth >= 21 ? 1 : 0;
  if (neraca30 != null && neraca30 < -100 && p30 != null && p30 < 50) lv = Math.max(lv, 1);
  return STATUS[lv];
}
export function kekeringan(sim = null) {
  return cache(sim?.kering ? `kering:${sim.id}` : "kering", 3 * 3600e3, async () => {
    const urlD = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&daily=precipitation_sum,et0_fao_evapotranspiration&past_days=92&forecast_days=7&timezone=Asia%2FJakarta`;
    const urlS = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&hourly=soil_moisture_3_to_9cm&past_days=1&forecast_days=1&timezone=Asia%2FJakarta`;
    let [dd, ss] = await cache("kering-mentah", 3 * 3600e3, () => Promise.all([getJSON(urlD, 25000).then(arr), getJSON(urlS, 20000).then(arr).catch(() => [])]));
    if (sim?.kering) dd = simKering(dd, sim.kering);
    const hariIni = tglWib(), now = jamWib();
    const kecamatan = KECAMATAN.map((k, i) => {
      const d = dd[i].daily;
      const it = Math.max(0, d.time.indexOf(hariIni));
      const p = d.precipitation_sum, et = d.et0_fao_evapotranspiration;
      let hth = 0;
      if ((p[it] || 0) < 1) for (let j = it - 1; j >= 0 && (p[j] ?? 0) < 1; j--) hth++;
      const sum = (v, a, b) => r1(v.slice(Math.max(0, a), b).reduce((s, x) => s + (x || 0), 0));
      const p30 = sum(p, it - 30, it), p60 = sum(p, it - 60, it), p90 = sum(p, it - 90, it), et30 = sum(et, it - 30, it);
      const neraca30 = r1(p30 - et30), depan7 = sum(p, it, it + 7);
      const sh = ss[i]?.hourly;
      const si = sh ? sh.time.findIndex((t) => t.slice(0, 13) === now) : -1;
      const tanah = si >= 0 ? r1(sh.soil_moisture_3_to_9cm[si], 3) : null;
      const status = levelKering(hth, neraca30, p30);
      const faktor = [];
      if (hth >= 21) faktor.push(`${hth} hari tanpa hujan`);
      if (neraca30 < -100) faktor.push(`neraca air 30 hari ${neraca30} mm`);
      if (rank(status) && depan7 >= 50) faktor.push(`prakiraan hujan 7 hari ${depan7} mm (berpotensi mereda)`);
      return { id: k.id, nama: k.nama, lat: k.lat, lon: k.lon, status, faktor, fokusPertanian: FOKUS_PERTANIAN.includes(k.id),
        hariTanpaHujan: hth, hujan30: p30, hujan60: p60, hujan90: p90, evapotranspirasi30: et30, neraca30, prakiraanHujan7Hari: depan7, kelembapanTanah: tanah };
    });
    return {
      modul: "kekeringan", simulasi: infoSim(sim), diperbarui: new Date().toISOString(), ok: true,
      sumber: "Open-Meteo (curah hujan & evapotranspirasi FAO harian 92 hari terakhir, kelembapan tanah 3–9 cm, prakiraan 7 hari)",
      aturan: "Hari Tanpa Hujan (hujan <1 mm/hari) kategori BMKG: 21–30 hari Waspada, 31–60 Siaga, >60 Awas. Neraca air 30 hari (hujan − evapotranspirasi) < −100 mm dengan hujan 30 hari < 50 mm minimal Waspada.",
      kecamatan,
    };
  });
}

// ======================================================================= BANJIR (ringkas, dari endpoint dashboard)
async function banjir(req, sim = null) {
  const d = await sumberData(req).semua();
  if (d.cuaca?._error) throw new Error(`data cuaca: ${d.cuaca._error}`);
  return nilaiSemua(d, sim?.banjir || {}).map((k) => ({ id: k.id, nama: k.nama, status: k.status, skor: k.skor, faktor: k.faktor.map((f) => f.ket) }));
}

// ======================================================================= INDEKS TERPADU (Koordinator)
export const BAHAYA = ["banjir", "titikApi", "udara", "cuacaEkstrem", "kekeringan", "gempa"];
export const LABEL_BAHAYA = { banjir: "Banjir", titikApi: "Titik api", udara: "Kualitas udara", cuacaEkstrem: "Cuaca ekstrem", kekeringan: "Kekeringan", gempa: "Gempa" };

export function gabung({ banjir: b, udara: u, titikApi: a, cuacaEkstrem: c, kekeringan: k, gempa: g }) {
  const per = (x) => Object.fromEntries((x?.kecamatan || x || []).map((r) => [r.id, r]));
  const B = per(b), U = per(u), A = per(a), C = per(c), K = per(k);
  const gStatus = g?.statusKabupaten || "normal";
  const kec = KECAMATAN.map((kc) => {
    const catatan = [];
    let api = A[kc.id]?.status || "normal";
    // Aturan lintas agent 1: kering (HTH ≥21) mempertajam kepekaan titik api.
    if (rank(api) && (K[kc.id]?.hariTanpaHujan ?? 0) >= 21) { api = naik(api); catatan.push("titik api dipertajam karena kekeringan"); }
    // Aturan lintas agent 2: hujan lebat 6 jam ke depan = peringatan dini banjir.
    const h6 = C[kc.id]?.hujan6Jam;
    if (h6 != null && h6 >= 50) catatan.push(`hujan ${h6} mm dalam 6 jam ke depan: risiko banjir akan naik`);
    const bahaya = { banjir: B[kc.id]?.status || "normal", titikApi: api, udara: U[kc.id]?.status || "normal", cuacaEkstrem: C[kc.id]?.status || "normal", kekeringan: K[kc.id]?.status || "normal", gempa: gStatus };
    const faktor = {
      banjir: B[kc.id]?.faktor || [], titikApi: A[kc.id]?.faktor || [], udara: U[kc.id]?.faktor || [], cuacaEkstrem: C[kc.id]?.faktor || [],
      kekeringan: K[kc.id]?.faktor || [], gempa: (g?.relevan24Jam || []).slice(0, 1).map((e) => `M${e.magnitudo} ${e.wilayah} (${e.jarakKeBekasiKm} km)`),
    };
    const aktif = BAHAYA.filter((x) => rank(bahaya[x]) > 0);
    // Gempa berlaku se-kabupaten, jadi tidak dihitung sebagai bahaya lokal (bahaya ganda) sebuah kecamatan.
    const lokal = aktif.filter((x) => x !== "gempa");
    const status = maxStatus(...Object.values(bahaya));
    const dominan = aktif.length ? (lokal.length ? lokal : aktif).reduce((best, x) => (rank(bahaya[x]) > rank(bahaya[best]) ? x : best), aktif[0]) : null;
    return {
      id: kc.id, nama: kc.nama, lat: kc.lat, lon: kc.lon, status, skorTerpadu: BAHAYA.reduce((s, x) => s + rank(bahaya[x]), 0),
      jumlahBahayaAktif: lokal.length, dominan, bahaya, faktor, catatan,
    };
  }).sort((x, y) => rank(y.status) - rank(x.status) || y.skorTerpadu - x.skorTerpadu || x.nama.localeCompare(y.nama));
  const rekap = Object.fromEntries(BAHAYA.map((x) => [x, Object.fromEntries(STATUS.map((s) => [s, kec.filter((r) => r.bahaya[x] === s).length]))]));
  return {
    statusKabupaten: kec[0]?.status || "normal",
    rekapPerBahaya: rekap,
    multiBahaya: kec.filter((r) => r.jumlahBahayaAktif >= 2).map((r) => ({ nama: r.nama, status: r.status, bahaya: BAHAYA.filter((x) => x !== "gempa" && rank(r.bahaya[x])).map((x) => `${LABEL_BAHAYA[x]} (${r.bahaya[x]})`) })),
    top5: kec.slice(0, 5).map((r) => ({ nama: r.nama, status: r.status, skorTerpadu: r.skorTerpadu, dominan: r.dominan && LABEL_BAHAYA[r.dominan], bahayaAktif: BAHAYA.filter((x) => rank(r.bahaya[x])).map((x) => LABEL_BAHAYA[x]) })),
    kecamatan: kec,
  };
}

export async function indeks(req, sim = null) {
  const ambil = (p) => p.then((v) => ({ v })).catch((e) => ({ e: String(e.message || e) }));
  const [b, u, a, c, k, g] = await Promise.all([ambil(banjir(req, sim)), ambil(udara(sim)), ambil(titikApi(sim)), ambil(cuacaEkstrem(sim)), ambil(kekeringan(sim)), ambil(gempa(sim))]);
  const modul = { banjir: b, udara: u, titikApi: a, cuacaEkstrem: c, kekeringan: k, gempa: g };
  const hasil = gabung(Object.fromEntries(Object.entries(modul).map(([n, x]) => [n, x.v])));
  return {
    modul: "indeks", simulasi: infoSim(sim), diperbarui: new Date().toISOString(),
    sumberTidakAktif: Object.entries(modul).filter(([, x]) => x.e || x.v?.ok === false).map(([n, x]) => `${LABEL_BAHAYA[n]}: ${x.e || x.v?.catatan || x.v?.error || "tidak tersedia"}`),
    cara: "Status terpadu = status terburuk dari enam bahaya. Bahaya ganda = ≥2 bahaya lokal aktif (gempa tidak dihitung karena berlaku se-kabupaten). Skor terpadu = jumlah tingkat (Normal 0, Waspada 1, Siaga 2, Awas 3) untuk peringkat. Aturan lintas agent: kekeringan ≥21 hari tanpa hujan menaikkan status titik api satu tingkat; prakiraan hujan ≥50 mm/6 jam ditandai sebagai peringatan dini banjir.",
    ...hasil,
  };
}

export const MODUL = {
  udara: { fn: (req, sim) => udara(sim), maxAge: 1200 },
  "titik-api": { fn: (req, sim) => titikApi(sim), maxAge: 600 },
  "cuaca-ekstrem": { fn: (req, sim) => cuacaEkstrem(sim), maxAge: 900 },
  gempa: { fn: (req, sim) => gempa(sim), maxAge: 90 },
  kekeringan: { fn: (req, sim) => kekeringan(sim), maxAge: 10800 },
  indeks: { fn: (req, sim) => indeks(req, sim), maxAge: 600 },
  skenario: { fn: () => katalog(), maxAge: 3600 },
};
export { bacaSim };

// ======================================================================= SIMULASI (mengubah salinan data mentah)
const salin = (x) => structuredClone(x);
const idKec = (daftar) => new Set(daftar === "semua" ? KECAMATAN.map((k) => k.id) : KECAMATAN.filter((k) => daftar.includes(k.nama)).map((k) => k.id));

// Konsentrasi yang menghasilkan sub-indeks ISPU tertentu (kebalikan subIndeks).
export function konsentrasi(bp, I) {
  for (let i = 1; i < bp.length; i++) {
    if (I <= bp[i][1]) { const [xb, ib] = bp[i - 1], [xa, ia] = bp[i]; return xb + ((I - ib) * (xa - xb)) / (ia - ib); }
  }
  return bp.at(-1)[0];
}

function simUdara(om, st, u) {
  om = Array.isArray(om) ? salin(om) : om;
  st = salin(st);
  const ids = idKec(u.kecamatan);
  if (Array.isArray(om) && u.ispu != null) {
    const c = konsentrasi(BP.pm25, u.ispu);
    KECAMATAN.forEach((k, i) => {
      const h = om[i]?.hourly;
      if (!ids.has(k.id) || !h) return;
      h.pm2_5 = h.pm2_5.map(() => c);
      h.pm10 = h.pm10.map((v) => Math.min(v ?? 0, 40));
    });
  }
  if (u.aqi != null) {
    const target = KECAMATAN.filter((k) => ids.has(k.id));
    const kena = (s) => u.kecamatan === "semua" || target.some((k) => jarakKm(k.lat, k.lon, s.lat, s.lon) <= 12);
    const ubah = (s) => ({ ...s, aqiUs: u.aqi, kategori: kategoriAqiUs(u.aqi), waktu: new Date().toISOString(), segar: true, simulasi: true });
    if (st.stasiun?.length) st.stasiun = st.stasiun.map((s) => (kena(s) ? ubah(s) : s));
    if (!st.stasiun?.some((s) => s.simulasi)) {
      const k = target[0] || KECAMATAN[8];
      st = { ...st, aktif: true, stasiun: [...(st.stasiun || []), ubah({ uid: "sim", nama: "Stasiun simulasi " + k.nama, lat: k.lat + 0.01, lon: k.lon + 0.01, kecamatanTerdekat: k.nama, jarakKm: 1.5 })] };
    }
  }
  return [om, st];
}

function simCuaca(om, c) {
  om = salin(om);
  const ids = idKec(c.kecamatan), now = jamWib();
  KECAMATAN.forEach((k, i) => {
    const h = om[i]?.hourly;
    if (!ids.has(k.id) || !h) return;
    const idx = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === now));
    const set = (key, j, v) => { if (j < h.time.length) h[key][j] = v; };
    if (c.hujanJam) for (const j of c.jamHujan || [2]) { set("precipitation", idx + j, c.hujanJam); if (c.petir) set("weather_code", idx + j, 95); }
    if (c.hembusan) set("wind_gusts_10m", idx + 3, c.hembusan);
    if (c.terasa) {
      const j = h.time.findIndex((t, n) => n >= idx && n < idx + 24 && t.slice(11, 13) === "13");
      if (j >= 0) set("apparent_temperature", j, c.terasa);
    }
  });
  return om;
}

function simApiRows(daftar) {
  const rows = [];
  for (const a of daftar) {
    const k = KECAMATAN.find((x) => x.nama === a.kecamatan);
    if (!k) continue;
    for (let n = 0; n < a.jumlah; n++) {
      const t = new Date(Date.now() - (1 + n * 0.5) * 3600e3).toISOString();
      rows.push({ latitude: (k.lat + 0.006 * Math.cos(n * 2)).toFixed(4), longitude: (k.lon + 0.006 * Math.sin(n * 2)).toFixed(4),
        acq_date: t.slice(0, 10), acq_time: t.slice(11, 13) + t.slice(14, 16), confidence: "h", frp: String(a.frp), daynight: "D" });
    }
  }
  return rows;
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function simGempaRaw(g, sim) {
  // Waktu gempa = waktu aktivasi simulasi (simid), agar watchdog tidak menganggapnya gempa baru setiap menit.
  const n = Number(sim.simid);
  const t = new Date(Number.isFinite(n) && n > 1e9 ? (n > 1e12 ? n : n * 1000) : Date.now() - 600e3);
  const w = new Date(t.getTime() + 7 * 3600e3);
  const dua = (x) => String(x).padStart(2, "0");
  return {
    Tanggal: `${dua(w.getUTCDate())} ${BULAN[w.getUTCMonth()]} ${w.getUTCFullYear()}`, Jam: `${dua(w.getUTCHours())}:${dua(w.getUTCMinutes())}:${dua(w.getUTCSeconds())} WIB`,
    DateTime: t.toISOString(), Coordinates: `${g.lat},${g.lon}`, Magnitude: String(g.magnitudo), Kedalaman: g.kedalaman, Wilayah: g.wilayah,
    Potensi: "Tidak berpotensi tsunami (SIMULASI)", Dirasakan: g.dirasakan, simulasi: true,
  };
}

function simKering(dd, kr) {
  dd = salin(dd);
  const ids = idKec(kr.kecamatan), hariIni = tglWib();
  KECAMATAN.forEach((k, i) => {
    const d = dd[i]?.daily;
    if (!ids.has(k.id) || !d) return;
    const it = Math.max(0, d.time.indexOf(hariIni));
    for (let j = Math.max(0, it - kr.hari); j < d.time.length; j++) d.precipitation_sum[j] = 0;
  });
  return dd;
}
