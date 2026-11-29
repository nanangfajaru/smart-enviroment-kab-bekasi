/* Indeks Lingkungan Terpadu – Smart Environment Kabupaten Bekasi */
const $ = (id) => document.getElementById(id);
const fmt = (n, d = 1) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }));
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const STATUS = ["normal", "waspada", "siaga", "awas"];
const LABEL = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", awas: "Awas" };
const ICON = { normal: "✓", waspada: "!", siaga: "!!", awas: "!!!" };
const badge = (s) => `<span class="st ${s}"><i aria-hidden="true">${ICON[s]}</i>${LABEL[s]}</span>`;
const rank = (s) => Math.max(0, STATUS.indexOf(s));
const BAHAYA = [
  ["terpadu", "Terpadu"], ["banjir", "Banjir"], ["titikApi", "Titik api"], ["udara", "Udara"],
  ["cuacaEkstrem", "Cuaca ekstrem"], ["kekeringan", "Kekeringan"], ["gempa", "Gempa"],
];
const NAMA = Object.fromEntries(BAHAYA);
const SINGKAT = { banjir: "BJR", titikApi: "API", udara: "UDR", cuacaEkstrem: "CCA", kekeringan: "KRG", gempa: "GMP" };

let D = {}, map, layer, lapisan = "terpadu";

async function ambil(path) {
  try {
    const r = await fetch(path, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    return j;
  } catch (e) {
    return { _error: String(e.message || e) };
  }
}

async function load() {
  $("liveDot").classList.remove("err");
  const [indeks, udara, api, cuaca, gempa, kering] = await Promise.all(
    ["indeks", "udara", "titik-api", "cuaca-ekstrem", "gempa", "kekeringan"].map((m) => ambil(`api/${m}`)));
  D = { indeks, udara, api, cuaca, gempa, kering };
  if (indeks._error) $("liveDot").classList.add("err");
  $("updated").textContent = indeks.diperbarui ? new Date(indeks.diperbarui).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "gagal memuat";
  render();
}

function render() {
  renderKPI();
  renderNotice();
  renderLayers();
  renderMap();
  renderMulti();
  renderIndeks();
  renderUdara();
  renderApi();
  renderCuaca();
  renderGempa();
  renderKering();
  renderSumber();
  $("statusKey").innerHTML = STATUS.map(badge).join(" ");
  if (map) requestAnimationFrame(() => map.invalidateSize());
}

const kecIdx = () => D.indeks?.kecamatan || [];
const statusLapisan = (k) => (lapisan === "terpadu" ? k.status : k.bahaya?.[lapisan] || "normal");

function renderKPI() {
  const I = D.indeks;
  if (!I || I._error) { $("kpis").innerHTML = `<div class="kpi" style="grid-column:1/-1">Data indeks belum tersedia (${esc(I?._error || "")}). Coba muat ulang.</div>`; return; }
  const st = I.statusKabupaten;
  const top = I.kecamatan[0];
  const kartu = BAHAYA.slice(1).map(([key, nama]) => {
    const r = I.rekapPerBahaya[key];
    const aktif = r.waspada + r.siaga + r.awas;
    const terburuk = STATUS.slice().reverse().find((s) => r[s] > 0) || "normal";
    const ket = key === "gempa" ? (D.gempa?.terbaru ? `terbaru M${fmt(D.gempa.terbaru.magnitudo)} · ${fmt(D.gempa.terbaru.jarakKeBekasiKm, 0)} km` : "data belum tersedia")
      : aktif ? `${aktif} kecamatan ≥ waspada` : "semua normal";
    return `<div class="kpi"><div class="k">${nama}</div><div class="v">${badge(terburuk)}</div><div class="d">${ket}</div></div>`;
  }).join("");
  $("kpis").innerHTML = `
    <div class="kpi main" style="background:${css("--" + st)};${st === "waspada" ? "color:#111" : ""}">
      <div class="k">Status lingkungan kabupaten</div><div class="v">${LABEL[st]}</div>
      <div class="d">${st === "normal" ? "semua bahaya normal" : `tertinggi: ${esc(top.nama)} (${esc(NAMA[top.dominan] || "")})`}</div></div>${kartu}`;
}

function renderNotice() {
  const off = D.indeks?.sumberTidakAktif || [];
  $("notice").innerHTML = off.length ? `<div class="card lk-notice"><b>Sebagian sumber belum aktif.</b> ${off.map(esc).join(" · ")}</div>` : "";
}

function renderLayers() {
  $("lyr").innerHTML = BAHAYA.filter(([k]) => k !== "gempa").map(([k, n]) => `<button type="button" data-l="${k}" aria-pressed="${k === lapisan}">${n}</button>`).join("");
  $("lyr").querySelectorAll("button").forEach((b) => (b.onclick = () => { lapisan = b.dataset.l; renderLayers(); renderMap(); }));
}

function popupKec(k) {
  const baris = BAHAYA.slice(1).map(([key, nama]) => {
    const f = (k.faktor?.[key] || []).slice(0, 2).map(esc).join("; ");
    return `<tr><td class="l">${nama}</td><td class="l">${badge(k.bahaya[key])}</td><td class="l why">${f}</td></tr>`;
  }).join("");
  return `<h3>${esc(k.nama)}</h3>${badge(k.status)} · skor terpadu ${k.skorTerpadu}
    <table class="pop-tbl">${baris}</table>${k.catatan?.length ? `<div class="pop-c">${k.catatan.map(esc).join("<br>")}</div>` : ""}`;
}

function renderMap() {
  if (!window.L) { $("map").innerHTML = `<div class="empty">Peta tidak dapat dimuat.</div>`; return; }
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false, zoomSnap: 0.25 }).setView([-6.22, 107.12], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 16, attribution: "&copy; OpenStreetMap" }).addTo(map);
  }
  if (layer) layer.remove();
  layer = L.layerGroup().addTo(map);
  for (const k of kecIdx()) {
    const s = statusLapisan(k);
    L.circleMarker([k.lat, k.lon], { radius: 9 + rank(s) * 3, color: "#fff", weight: 2, fillColor: css("--" + s), fillOpacity: 0.95 })
      .bindTooltip(`${k.nama}: ${LABEL[s]}`).bindPopup(popupKec(k), { maxWidth: 360 }).addTo(layer);
  }
  if (lapisan === "terpadu" || lapisan === "titikApi") {
    for (const p of D.api?.titik || []) {
      L.circleMarker([p.lat, p.lon], { radius: 5, color: "#7a0d0d", weight: 1, fillColor: "#e0301e", fillOpacity: p.yakin ? 0.95 : 0.35, opacity: p.yakin ? 1 : 0.4 })
        .bindPopup(`<h3>Titik api</h3>${esc(p.waktu)} · ${esc(p.sumber)}<br>${p.kecamatan ? `Kecamatan ${esc(p.kecamatan)}` : `Luar wilayah, ${fmt(p.jarakKm)} km dari ${esc(p.terdekat)}`}<br>Keyakinan: ${esc(p.keyakinan)} · FRP ${fmt(p.frp)} MW${p.arahAsap ? `<br>Asap bergerak ke ${esc(p.arahAsap)}` : ""}`).addTo(layer);
    }
  }
  if (lapisan === "terpadu" || lapisan === "udara") {
    for (const s of D.udara?.stasiun?.stasiun || []) {
      const icon = L.divIcon({ className: "", html: `<div class="aq-pin" style="background:${aqiWarna(s.aqiUs)}">${s.aqiUs}</div>`, iconSize: [30, 20], iconAnchor: [15, 10] });
      L.marker([s.lat, s.lon], { icon }).bindPopup(`<h3>${esc(s.nama)}</h3>AQI (US EPA): <b>${s.aqiUs}</b> – ${esc(s.kategori)}<br>${s.waktu ? new Date(s.waktu).toLocaleString("id-ID") : ""}${s.segar ? "" : "<br><i>data lebih dari 6 jam</i>"}`).addTo(layer);
    }
  }
}
const aqiWarna = (a) => (a <= 50 ? "#0ca30c" : a <= 100 ? "#d9b300" : a <= 150 ? "#ec835a" : a <= 200 ? "#d03b3b" : a <= 300 ? "#8f3f97" : "#7e0023");

function renderMulti() {
  const I = D.indeks;
  if (!I || I._error) { $("multi").innerHTML = `<div class="empty">Data belum tersedia.</div>`; return; }
  const item = I.kecamatan.filter((k) => k.jumlahBahayaAktif >= 2 || k.catatan.length).slice(0, 12).map((k) => `
    <div class="item ${rank(k.status) >= 2 ? "hit" : ""}"><h4>${esc(k.nama)} ${badge(k.status)}</h4>
      <div class="hz">${BAHAYA.slice(1).filter(([b]) => rank(k.bahaya[b])).map(([b, n]) => `<span class="hz-c ${k.bahaya[b]}">${n}</span>`).join("")}</div>
      ${k.catatan.length ? `<div class="meta">${k.catatan.map(esc).join(" · ")}</div>` : ""}</div>`).join("");
  $("multi").innerHTML = item || `<div class="empty"><b>Tidak ada bahaya ganda</b>Belum ada kecamatan dengan dua bahaya atau lebih sekaligus.</div>`;
}

function renderIndeks() {
  const rows = kecIdx().map((k, i) => `<tr><td class="n">${i + 1}</td><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td><td>${k.skorTerpadu}</td>
    <td class="l">${esc(NAMA[k.dominan] || "–")}</td>${BAHAYA.slice(1).map(([b]) => `<td class="c"><span class="dot-s ${k.bahaya[b]}" title="${NAMA[b]}: ${LABEL[k.bahaya[b]]}"></span></td>`).join("")}</tr>`).join("");
  $("tblIdx").innerHTML = `<thead><tr><th>#</th><th class="l">Kecamatan</th><th class="l">Status</th><th>Skor</th><th class="l">Dominan</th>${BAHAYA.slice(1).map(([b, n]) => `<th class="c" title="${n}">${n}</th>`).join("")}</tr></thead><tbody>${rows}</tbody>`;
}

function renderUdara() {
  const U = D.udara;
  if (!U || U._error) { $("tblUdara").innerHTML = ""; $("udaraNote").textContent = U?._error || ""; return; }
  $("udaraSub").textContent = U.stasiun?.aktif ? "model CAMS + stasiun terukur" : "model CAMS";
  const st = U.stasiun?.stasiun || [];
  $("stasiun").innerHTML = U.stasiun?.aktif
    ? `<div class="aq-st">${st.length ? st.map((s) => `<span class="aq-chip" style="border-color:${aqiWarna(s.aqiUs)}"><b>${s.aqiUs}</b> ${esc(s.nama)}${s.segar ? "" : " (lama)"}</span>`).join("") : "Tidak ada stasiun terukur di sekitar Bekasi."}</div>`
    : `<div class="lk-off">Stasiun terukur belum aktif. ${esc(U.sumber?.stasiun || "")}</div>`;
  const rows = U.kecamatan.slice().sort((a, b) => rank(b.status) - rank(a.status) || (b.model?.ispu ?? 0) - (a.model?.ispu ?? 0)).map((k) => `<tr>
    <td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td><td>${k.model?.ispu ?? "–"}</td><td class="l">${esc(k.model?.kategori || "–")}</td>
    <td>${fmt(k.model?.pm25Rata24)}</td><td>${k.model?.prakiraan48Jam?.ispuMaks ?? "–"}</td><td class="l">${k.stasiunTerdekat ? `${k.stasiunTerdekat.aqiUs} (${fmt(k.stasiunTerdekat.jarakKm)} km)` : "–"}</td></tr>`).join("");
  $("tblUdara").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th>ISPU</th><th class="l">Kategori</th><th>PM2.5 24j µg/m³</th><th>ISPU maks 48j</th><th class="l">Stasiun (AQI US)</th></tr></thead><tbody>${rows}</tbody>`;
  $("udaraNote").textContent = U.catatan || "";
}

function renderApi() {
  const A = D.api;
  if (!A || A._error) { $("api").innerHTML = `<div class="empty">${esc(A?._error || "Data belum tersedia")}</div>`; return; }
  if (A.ok === false) { $("api").innerHTML = `<div class="lk-off">${esc(A.catatan)}</div>`; $("apiNote").textContent = A.sumber; return; }
  const kec = A.kecamatan.filter((k) => rank(k.status)).sort((a, b) => rank(b.status) - rank(a.status));
  const ringkas = `<div class="item"><h4>${A.jumlahYakin24Jam} titik api yakin dalam 24 jam · ${A.jumlah48Jam} deteksi 48 jam</h4>
    <div class="meta">${kec.length ? kec.map((k) => `${esc(k.nama)} ${badge(k.status)}`).join(" ") : "Tidak ada kecamatan terdampak."}</div></div>`;
  const titik = A.titik.slice(0, 15).map((p) => `<div class="item ${p.yakin && p.kecamatan ? "hit" : ""}"><h4>${p.kecamatan ? esc(p.kecamatan) : `Luar wilayah (dekat ${esc(p.terdekat)})`}</h4>
    <div class="meta">${esc(p.waktu)} · ${esc(p.sumber.replace(/_/g, " "))} · keyakinan ${esc(p.keyakinan)} · FRP ${fmt(p.frp)} MW${p.arahAsap ? ` · asap ke ${esc(p.arahAsap)}` : ""}</div></div>`).join("");
  $("api").innerHTML = ringkas + (titik || `<div class="empty"><b>Tidak ada titik api</b>Satelit tidak mendeteksi titik api 48 jam terakhir.</div>`);
  $("apiNote").textContent = A.catatan;
}

function renderCuaca() {
  const C = D.cuaca;
  if (!C || C._error) { $("tblCuaca").innerHTML = ""; $("cuacaNote").textContent = C?._error || ""; return; }
  const jam = (x) => (x?.waktu ? x.waktu.slice(11, 16) : "");
  const rows = C.kecamatan.slice().sort((a, b) => b.skor - a.skor || (b.puncak24Jam.terasa?.nilai ?? 0) - (a.puncak24Jam.terasa?.nilai ?? 0)).map((k) => `<tr>
    <td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td>
    <td>${fmt(k.puncak24Jam.terasa?.nilai)}° <small>${jam(k.puncak24Jam.terasa)}</small></td><td>${fmt(k.puncak24Jam.hembusan?.nilai, 0)} <small>${jam(k.puncak24Jam.hembusan)}</small></td>
    <td>${fmt(k.puncak24Jam.hujanPerJam?.nilai)} <small>${jam(k.puncak24Jam.hujanPerJam)}</small></td><td>${fmt(k.hujan6Jam)}</td><td>${fmt(k.puncak24Jam.uv?.nilai)}</td><td class="c">${k.badaiPetir ? "⚡ " + k.badaiPetir.slice(11, 16) : "–"}</td></tr>`).join("");
  $("tblCuaca").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th>Suhu terasa maks</th><th>Hembusan km/j</th><th>Hujan mm/jam</th><th>Hujan 6 jam</th><th>UV</th><th class="c">Petir</th></tr></thead><tbody>${rows}</tbody>`;
  $("cuacaNote").textContent = C.ambang;
}

function renderGempa() {
  const G = D.gempa;
  if (!G || G._error || !G.daftar?.length) { $("gempa").innerHTML = `<div class="empty">${esc(G?._error || "Data gempa belum tersedia")}</div>`; return; }
  $("gempa").innerHTML = G.daftar.slice(0, 10).map((g) => `<div class="item ${rank(g.level) && g.umurJam <= 24 ? "hit" : ""}">
    <h4>M${fmt(g.magnitudo)} · ${fmt(g.jarakKeBekasiKm, 0)} km dari Bekasi ${g.umurJam <= 24 && rank(g.level) ? badge(g.level) : ""}</h4>
    <div class="meta">${esc(g.tanggal)} ${esc(g.jam)} · kedalaman ${esc(g.kedalaman)} · ${esc(g.wilayah)}</div>
    ${g.dirasakan ? `<div class="meta">Dirasakan: ${esc(g.dirasakan)}${g.mmiBekasi ? ` · <b>Bekasi ${g.mmiBekasi} MMI</b>` : ""}</div>` : ""}
    ${g.potensi ? `<div class="meta">${esc(g.potensi)}</div>` : ""}</div>`).join("");
  $("gempaNote").textContent = G.aturan;
}

function renderKering() {
  const K = D.kering;
  if (!K || K._error) { $("tblKering").innerHTML = ""; $("keringNote").textContent = K?._error || ""; return; }
  const rows = K.kecamatan.slice().sort((a, b) => rank(b.status) - rank(a.status) || b.hariTanpaHujan - a.hariTanpaHujan || a.neraca30 - b.neraca30).map((k) => `<tr>
    <td class="l nm">${esc(k.nama)}${k.fokusPertanian ? " ★" : ""}</td><td class="l">${badge(k.status)}</td><td>${k.hariTanpaHujan}</td><td>${fmt(k.hujan30, 0)}</td><td>${fmt(k.hujan90, 0)}</td>
    <td>${fmt(k.neraca30, 0)}</td><td>${fmt(k.prakiraanHujan7Hari, 0)}</td><td>${k.kelembapanTanah == null ? "–" : fmt(k.kelembapanTanah * 100, 0) + "%"}</td></tr>`).join("");
  $("tblKering").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th>Hari tanpa hujan</th><th>Hujan 30 hr mm</th><th>Hujan 90 hr mm</th><th>Neraca 30 hr mm</th><th>Prakiraan 7 hr mm</th><th>Lengas tanah</th></tr></thead><tbody>${rows}</tbody>`;
  $("keringNote").textContent = K.aturan;
}

function renderSumber() {
  const s = [
    ["Banjir", "dashboard Siaga Banjir: BMKG, Open-Meteo, GloFAS, SMOC, PetaBencana.id"],
    ["Kualitas udara", `${D.udara?.sumber?.model || "Open-Meteo Air Quality (CAMS)"}; ${D.udara?.sumber?.stasiun || ""}`],
    ["Titik api", D.api?.sumber || "NASA FIRMS"],
    ["Cuaca ekstrem", D.cuaca?.sumber || "Open-Meteo Forecast"],
    ["Gempa", D.gempa?.sumber || "BMKG"],
    ["Kekeringan", D.kering?.sumber || "Open-Meteo"],
  ];
  $("src").innerHTML = s.map(([a, b]) => `<li><b>${a}</b> – ${esc(b)}</li>`).join("");
}

$("refresh").onclick = load;
load();
setInterval(load, 10 * 60e3);
