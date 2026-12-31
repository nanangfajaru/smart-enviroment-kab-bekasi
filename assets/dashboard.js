/* Smart Environment Kabupaten Bekasi – tab Terpadu + Udara, Titik Api, Cuaca Ekstrem, Gempa.
   Tab Banjir dijalankan assets/app.js. Dibungkus IIFE agar nama tidak bentrok dengan app.js. */
(() => {
  const $ = (id) => document.getElementById(id);
  const fmt = (n, d = 1) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const STATUS = ["normal", "waspada", "siaga", "awas"];
  const LABEL = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", awas: "Awas" };
  const ICON = { normal: "✓", waspada: "!", siaga: "!!", awas: "!!!" };
  const badge = (s) => `<span class="st ${s}"><i aria-hidden="true">${ICON[s]}</i>${LABEL[s]}</span>`;
  const rank = (s) => Math.max(0, STATUS.indexOf(s));
  const terburuk = (arr) => arr.reduce((a, s) => (rank(s) > rank(a) ? s : a), "normal");
  const jam = (w) => (w ? String(w).slice(11, 16) : "");

  // bahaya di indeks → tab
  const BAHAYA = [["banjir", "Banjir", "banjir"], ["titikApi", "Titik api", "titik-api"], ["udara", "Kualitas udara", "udara"],
    ["cuacaEkstrem", "Cuaca ekstrem", "cuaca"], ["gempa", "Gempa", "gempa"]];
  const NAMA = Object.fromEntries(BAHAYA.map(([k, n]) => [k, n]));
  const TAB_BAHAYA = Object.fromEntries(BAHAYA.map(([k, , t]) => [t, k]));
  const TABS = ["terpadu", "banjir", "udara", "titik-api", "cuaca", "gempa", "lalu-lintas"];

  let D = {}, aktif = "terpadu", lapisan = "terpadu";
  const maps = {}, layers = {};

  // ------------------------------------------------------------------ tab
  function tampil(tab, dorong = true) {
    if (!TABS.includes(tab)) tab = "terpadu";
    aktif = tab;
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.dataset.tab !== tab));
    document.querySelectorAll(".tabbar .tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === tab)));
    if (dorong && location.hash !== "#" + tab) history.replaceState(null, "", location.pathname + location.search + "#" + tab);
    sxPerbarui();
    monJudul();
    document.title = `${tab === "terpadu" ? "Indeks Terpadu" : document.getElementById("t-" + tab).textContent} · Smart Environment Kabupaten Bekasi`;
    // Peta & grafik yang dibuat saat tersembunyi perlu ukuran ulang.
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
      if (tab !== "banjir") renderTab(tab);
      window.dispatchEvent(new CustomEvent("tab-tampil", { detail: tab }));   // dipakai assets/lalu-lintas.js
      Object.values(maps).forEach((m) => m.invalidateSize());
    });
  }
  document.querySelectorAll(".tabbar .tab[data-tab]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); tampil(a.dataset.tab); window.scrollTo({ top: 0, behavior: "smooth" }); }));
  // Tab terakhir membuka dunia animasi Tim Agent di jendela baru (ikut membawa simulasi tampilan bila aktif).
  $("t-dunia")?.addEventListener("click", (e) => {
    e.preventDefault();
    const q = SX.id ? `?sim=${encodeURIComponent(SX.id)}&simid=${SX.simid}` : "";
    const w = window.open("tim.html" + q, "_blank"); // tab baru di browser
    if (w) w.opener = null; else location.href = "tim.html" + q;
  });
  window.addEventListener("hashchange", () => tampil(location.hash.slice(1), false));

  // ------------------------------------------------------------------ data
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
    const nama = ["indeks", "udara", "titik-api", "cuaca-ekstrem", "gempa"];
    const q = SX.id ? `?sim=${encodeURIComponent(SX.id)}&simid=${SX.simid}` : PR.hari ? `?prakiraan=${PR.hari}` : "";
    const hasil = await Promise.all(nama.map((m) => ambil(`api/${m}${q}`)));
    D = { indeks: hasil[0], udara: hasil[1], api: hasil[2], cuaca: hasil[3], gempa: hasil[4] };
    renderDots();
    if (aktif !== "banjir") renderTab(aktif);
  }

  function renderDots() {
    const I = D.indeks;
    document.querySelectorAll("[data-dot]").forEach((el) => {
      const t = el.dataset.dot;
      let s = null;
      if (I && !I._error) {
        if (t === "terpadu" || t === "tim") s = I.statusKabupaten;
        else if (TAB_BAHAYA[t]) s = terburuk(I.kecamatan.map((k) => k.bahaya[TAB_BAHAYA[t]]));
      }
      el.className = "tdot" + (s ? " " + s : "");
      el.title = s ? LABEL[s] : "";
    });
  }

  function renderTab(tab) {
    ({ terpadu: rTerpadu, udara: rUdara, "titik-api": rApi, cuaca: rCuaca, gempa: rGempa })[tab]?.();
  }

  // ------------------------------------------------------------------ peta bersama
  function peta(key, opsi = {}) {
    if (!window.L) { $(`${key}-map`).innerHTML = `<div class="empty">Peta tidak dapat dimuat.</div>`; return null; }
    if (!maps[key]) {
      maps[key] = L.map(`${key}-map`, { scrollWheelZoom: false, zoomSnap: 0.25 }).setView(opsi.pusat || [-6.22, 107.12], opsi.zoom || 10);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 16, attribution: "&copy; OpenStreetMap" }).addTo(maps[key]);
    }
    if (layers[key]) layers[key].remove();
    layers[key] = L.layerGroup().addTo(maps[key]);
    return layers[key];
  }
  const titikKec = (lyr, rows, statusOf, popup, besar = (s) => 9 + rank(s) * 3) => {
    for (const k of rows) {
      const s = statusOf(k);
      L.circleMarker([k.lat, k.lon], { radius: besar(s, k), color: "#fff", weight: 2, fillColor: css("--" + s), fillOpacity: 0.95 })
        .bindTooltip(`${k.nama}: ${LABEL[s]}`).bindPopup(popup(k), { maxWidth: 360 }).addTo(lyr);
    }
  };
  const aqiWarna = (a) => (a <= 50 ? "#0ca30c" : a <= 100 ? "#d9b300" : a <= 150 ? "#ec835a" : a <= 200 ? "#d03b3b" : a <= 300 ? "#8f3f97" : "#7e0023");
  const pinStasiun = (lyr) => {
    for (const s of D.udara?.stasiun?.stasiun || []) {
      const icon = L.divIcon({ className: "", html: `<div class="aq-pin" style="background:${aqiWarna(s.aqiUs)}">${s.aqiUs}</div>`, iconSize: [30, 20], iconAnchor: [15, 10] });
      L.marker([s.lat, s.lon], { icon }).bindPopup(`<h3>${esc(s.nama)}</h3>AQI (US EPA): <b>${s.aqiUs}</b> – ${esc(s.kategori)}<br>${s.waktu ? new Date(s.waktu).toLocaleString("id-ID") : ""}${s.segar ? "" : "<br><i>data lebih dari 6 jam</i>"}`).addTo(lyr);
    }
  };
  const pinApi = (lyr) => {
    for (const p of D.api?.titik || []) {
      L.circleMarker([p.lat, p.lon], { radius: 5, color: "#7a0d0d", weight: 1, fillColor: "#e0301e", fillOpacity: p.yakin ? 0.95 : 0.35, opacity: p.yakin ? 1 : 0.4 })
        .bindPopup(`<h3>Titik api</h3>${esc(p.waktu)} · ${esc(p.sumber)}<br>${p.kecamatan ? `Kecamatan ${esc(p.kecamatan)}` : `Luar wilayah, ${fmt(p.jarakKm)} km dari ${esc(p.terdekat)}`}<br>Keyakinan: ${esc(p.keyakinan)} · FRP ${fmt(p.frp)} MW${p.arahAsap ? `<br>Asap bergerak ke ${esc(p.arahAsap)}` : ""}`).addTo(lyr);
    }
  };
  const kpi = (judul, nilai, ket, main) => main
    ? `<div class="kpi main" style="background:${css("--" + main)};${main === "waspada" ? "color:#111" : ""}"><div class="k">${judul}</div><div class="v">${nilai}</div><div class="d">${ket}</div></div>`
    : `<div class="kpi"><div class="k">${judul}</div><div class="v">${nilai}</div><div class="d">${ket}</div></div>`;
  const gagal = (key, x) => {
    $(`${key}-kpis`).innerHTML = `<div class="kpi" style="grid-column:1/-1">Data belum tersedia${x?._error ? ` (${esc(x._error)})` : ""}. Coba muat ulang.</div>`;
  };
  // Catatan cara hitung + daftar situs sumber data (dari field sumberData setiap endpoint).
  const DATA_TAB = { terpadu: "indeks", udara: "udara", "titik-api": "api", cuaca: "cuaca", gempa: "gempa" };
  const host = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/^www\./, "").replace(/\/$/, ""); } catch { return u; } };
  const daftarSumber = (src) => !src?.length ? "" : `<h3 class="src-h">Sumber data</h3><ul class="src">${src.map((x) =>
    `<li><b>${esc(x.penyedia)}</b> – ${esc(x.nama)}: <a href="${esc(x.situs)}" target="_blank" rel="noopener">${esc(host(x.situs))}</a>` +
    `<span class="muted"> · ${esc(x.untuk)} · API <code>${esc(host(x.api))}</code></span></li>`).join("")}</ul>`;
  const about = (key, items) => ($(`${key}-about`).innerHTML = `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` + daftarSumber(D[DATA_TAB[key]]?.sumberData));

  // ------------------------------------------------------------------ TERPADU
  function popupKec(k) {
    const baris = BAHAYA.map(([key, nama]) => {
      const f = (k.faktor?.[key] || []).slice(0, 2).map(esc).join("; ");
      return `<tr><td class="l">${nama}</td><td class="l">${badge(k.bahaya[key])}</td><td class="l why">${f}</td></tr>`;
    }).join("");
    return `<h3>${esc(k.nama)}</h3>${badge(k.status)} · skor terpadu ${k.skorTerpadu}
      <table class="pop-tbl">${baris}</table>${k.catatan?.length ? `<div class="pop-c">${k.catatan.map(esc).join("<br>")}</div>` : ""}`;
  }
  function rTerpadu() {
    const I = D.indeks;
    if (!I || I._error) return gagal("terpadu", I);
    const st = I.statusKabupaten, top = I.kecamatan[0];
    $("terpadu-kpis").innerHTML = kpi("Status lingkungan kabupaten", LABEL[st], st === "normal" ? "semua bahaya normal" : `tertinggi: ${esc(top.nama)} (${esc(NAMA[top.dominan] || "")})`, st) +
      BAHAYA.map(([key, nama, tab]) => {
        const r = I.rekapPerBahaya[key];
        const n = r.waspada + r.siaga + r.awas;
        const s = STATUS.slice().reverse().find((x) => r[x] > 0) || "normal";
        const ket = key === "gempa" && I.prakiraan ? "tidak dapat diprakirakan" : key === "gempa" ? (D.gempa?.terbaru ? `terbaru M${fmt(D.gempa.terbaru.magnitudo)} · ${fmt(D.gempa.terbaru.jarakKeBekasiKm, 0)} km` : "–") : n ? `${n} kecamatan ≥ waspada` : "semua normal";
        return `<a class="kpi kpi-link" href="#${tab}"><div class="k">${nama} ›</div><div class="v">${badge(s)}</div><div class="d">${ket}</div></a>`;
      }).join("");
    const off = I.sumberTidakAktif || [];
    $("terpadu-notice").innerHTML = (I.prakiraan ? `<div class="card lk-notice lk-prak"><b>🔭 Prakiraan ${esc(I.prakiraan.label)}.</b> ${esc(I.cara)}</div>` : "") +
      (off.length ? `<div class="card lk-notice"><b>Sebagian sumber belum aktif.</b> ${off.map(esc).join(" · ")}</div>` : "");
    // lapisan peta
    const opsi = [["terpadu", "Terpadu"], ...BAHAYA.filter(([k]) => k !== "gempa").map(([k, n]) => [k, n.replace("Kualitas udara", "Udara")])];
    $("terpadu-lyr").innerHTML = opsi.map(([k, n]) => `<button type="button" data-l="${k}" aria-pressed="${k === lapisan}">${n}</button>`).join("");
    $("terpadu-lyr").querySelectorAll("button").forEach((b) => (b.onclick = () => { lapisan = b.dataset.l; rTerpadu(); }));
    const lyr = peta("terpadu");
    if (lyr) {
      titikKec(lyr, I.kecamatan, (k) => (lapisan === "terpadu" ? k.status : k.bahaya[lapisan]), popupKec);
      if (lapisan === "terpadu" || lapisan === "titikApi") pinApi(lyr);
      if (lapisan === "terpadu" || lapisan === "udara") pinStasiun(lyr);
    }
    const side = I.kecamatan.filter((k) => k.jumlahBahayaAktif >= 2 || k.catatan.length || rank(k.status) >= 2).slice(0, 12).map((k) => `
      <div class="item ${rank(k.status) >= 2 ? "hit" : ""}"><h4>${esc(k.nama)} ${badge(k.status)}</h4>
        <div class="hz">${BAHAYA.filter(([b]) => rank(k.bahaya[b])).map(([b, n, t]) => `<a class="hz-c ${k.bahaya[b]}" href="#${t}">${n}</a>`).join("")}</div>
        ${k.catatan.length ? `<div class="meta">${k.catatan.map(esc).join(" · ")}</div>` : ""}</div>`).join("");
    const aktifW = I.kecamatan.filter((k) => rank(k.status) === 1);
    $("terpadu-side").innerHTML = side || (aktifW.length
      ? `<div class="empty"><b>Tidak ada bahaya ganda</b>${aktifW.length} kecamatan berstatus Waspada karena satu bahaya: ${aktifW.map((k) => `${esc(k.nama)} (${esc(NAMA[k.dominan])})`).join(", ")}.</div>`
      : `<div class="empty"><b>Semua aman</b>Tidak ada kecamatan dengan bahaya aktif.</div>`);
    $("terpadu-tbl").innerHTML = `<thead><tr><th>#</th><th class="l">Kecamatan</th><th class="l">Status</th><th>Skor</th><th class="l">Dominan</th>${BAHAYA.map(([, n]) => `<th class="c">${n}</th>`).join("")}</tr></thead><tbody>${
      I.kecamatan.map((k, i) => `<tr data-k="${k.id}"><td class="n">${i + 1}</td><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td><td>${k.skorTerpadu}</td><td class="l">${esc(NAMA[k.dominan] || "–")}</td>${
        BAHAYA.map(([b]) => `<td class="c"><span class="dot-s ${k.bahaya[b]}" title="${NAMA[b]}: ${LABEL[k.bahaya[b]]}"></span></td>`).join("")}</tr>`).join("")}</tbody>`;
    $("terpadu-tbl").querySelectorAll("tbody tr").forEach((tr) => (tr.onclick = () => {
      const k = I.kecamatan.find((x) => x.id === tr.dataset.k);
      if (maps.terpadu && k) { maps.terpadu.setView([k.lat, k.lon], 11); L.popup({ maxWidth: 360 }).setLatLng([k.lat, k.lon]).setContent(popupKec(k)).openOn(maps.terpadu); $("terpadu-map").scrollIntoView({ behavior: "smooth", block: "center" }); }
    }));
    about("terpadu", [
      "<b>Status terpadu</b> = status terburuk dari lima bahaya. <b>Skor terpadu</b> = jumlah tingkat (Normal 0, Waspada 1, Siaga 2, Awas 3) untuk peringkat.",
      "<b>Bahaya ganda</b> = dua atau lebih bahaya lokal aktif di satu kecamatan (gempa tidak dihitung karena berlaku se-kabupaten).",
      "<b>Aturan lintas agent</b>: prakiraan hujan ≥50 mm dalam 6 jam ditandai sebagai peringatan dini banjir.",
      "Detail cara hitung tiap bahaya ada di tab masing-masing.",
    ]);
    $("terpadu-key").innerHTML = STATUS.map(badge).join(" ");
  }

  // ------------------------------------------------------------------ UDARA
  function rUdara() {
    const U = D.udara;
    if (!U || U._error) return gagal("udara", U);
    const rows = U.kecamatan;
    const st = terburuk(rows.map((k) => k.status));
    const stas = U.stasiun?.stasiun || [];
    const ispu = rows.map((k) => k.model?.ispu).filter((x) => x != null);
    const maks48 = rows.reduce((b, k) => ((k.model?.prakiraan48Jam?.ispuMaks ?? 0) > (b?.model?.prakiraan48Jam?.ispuMaks ?? -1) ? k : b), null);
    $("udara-kpis").innerHTML =
      kpi("Status kualitas udara", LABEL[st], `${rows.filter((k) => rank(k.status)).length} kecamatan ≥ waspada`, st) +
      (U.prakiraan ? kpi("Stasiun terukur", "–", "tidak dipakai untuk prakiraan") : kpi("Stasiun terukur", U.stasiun?.aktif ? `${stas.length}` : "–", U.stasiun?.aktif ? (stas.length ? `AQI ${Math.min(...stas.map((s) => s.aqiUs))}–${Math.max(...stas.map((s) => s.aqiUs))} (US-EPA)` : "tidak ada di sekitar Bekasi") : "token WAQI belum aktif")) +
      kpi("ISPU model rata-rata", ispu.length ? Math.round(ispu.reduce((a, b) => a + b, 0) / ispu.length) : "–", "rata-rata 24 jam, model CAMS") +
      kpi(U.prakiraan ? "ISPU tertinggi hari itu" : "Prakiraan terburuk 48 jam", maks48 ? `${maks48.model.prakiraan48Jam.ispuMaks}` : "–", maks48 ? `${esc(maks48.model.prakiraan48Jam.kategori)} · ${esc(maks48.nama)} · model` : "");
    const lyr = peta("udara");
    if (lyr) {
      titikKec(lyr, rows, (k) => k.status, (k) => `<h3>${esc(k.nama)}</h3>${badge(k.status)}<br>${k.stasiunTerdekat ? `Terukur: <b>AQI ${k.stasiunTerdekat.aqiUs}</b> (${esc(k.stasiunTerdekat.kategori)}) di ${esc(k.stasiunTerdekat.nama)}, ${fmt(k.stasiunTerdekat.jarakKm)} km<br>` : ""}${k.model ? `Model: ISPU ${k.model.ispu} (${esc(k.model.kategori)}), PM2.5 24 jam ${fmt(k.model.pm25Rata24)} µg/m³<br>Prakiraan 48 jam: ISPU ${k.model.prakiraan48Jam.ispuMaks}` : ""}`);
      pinStasiun(lyr);
    }
    $("udara-mapnote").textContent = "Lingkaran = status kecamatan (mengikuti stasiun terdekat bila ada). Kotak berangka = stasiun terukur (AQI US-EPA).";
    $("udara-side").innerHTML = U.stasiun?.aktif
      ? (stas.length ? stas.map((s) => `<div class="item"><h4><span class="aq-dot" style="background:${aqiWarna(s.aqiUs)}"></span>${esc(s.nama)} · AQI ${s.aqiUs}</h4><div class="meta">${esc(s.kategori)} · ${s.waktu ? new Date(s.waktu).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : ""}${s.segar ? "" : " (lama)"} · dekat ${esc(s.kecamatanTerdekat)} (${fmt(s.jarakKm)} km)</div></div>`).join("") : `<div class="empty">Tidak ada stasiun terukur di sekitar Bekasi.</div>`)
      : `<div class="lk-off">${esc(U.sumber?.stasiun || "Stasiun terukur belum aktif.")}</div>`;
    $("udara-tbl").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th class="l">Dasar status</th><th>ISPU model</th><th class="l">Kategori model</th><th>PM2.5 24j µg/m³</th><th>ISPU maks 48j</th></tr></thead><tbody>${
      rows.slice().sort((a, b) => rank(b.status) - rank(a.status) || (b.model?.ispu ?? 0) - (a.model?.ispu ?? 0)).map((k) => `<tr><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td>
        <td class="l">${k.stasiunTerdekat ? `stasiun · AQI ${k.stasiunTerdekat.aqiUs} (${fmt(k.stasiunTerdekat.jarakKm)} km)` : "model"}</td><td>${k.model?.ispu ?? "–"}</td><td class="l">${esc(k.model?.kategori || "–")}</td><td>${fmt(k.model?.pm25Rata24)}</td><td>${k.model?.prakiraan48Jam?.ispuMaks ?? "–"}</td></tr>`).join("")}</tbody>`;
    $("udara-note").textContent = U.catatan || "";
    about("udara", [
      "<b>ISPU</b> (Permen LHK P.14/2020) dihitung dari rata-rata 24 jam PM2.5 &amp; PM10: 0–50 Baik, 51–100 Sedang, 101–200 Tidak Sehat, 201–300 Sangat Tidak Sehat, &gt;300 Berbahaya.",
      "<b>Status</b>: Tidak Sehat = Waspada, Sangat Tidak Sehat = Siaga, Berbahaya = Awas. Bila ada stasiun terukur ≤12 km (data ≤6 jam), status mengikuti pengukuran stasiun (AQI US-EPA: 151–200 Waspada, 201–300 Siaga, &gt;300 Awas).",
      `<b>Sumber</b>: ${esc(U.sumber?.model || "")}; ${esc(U.sumber?.stasiun || "")}.`,
    ]);
  }

  // ------------------------------------------------------------------ TITIK API
  function rApi() {
    const A = D.api;
    if (!A || A._error) return gagal("titik-api", A);
    const rows = A.kecamatan;
    const st = terburuk(rows.map((k) => k.status));
    const terdampak = rows.filter((k) => rank(k.status));
    if (A.risiko) return rApiRisiko(A, rows, st, terdampak);
    $("titik-api-kpis").innerHTML = A.ok === false
      ? kpi("Status titik api", "–", "data belum aktif") + `<div class="kpi" style="grid-column:span 3"><div class="k">Sumber</div><div class="d">${esc(A.catatan)}</div></div>`
      : kpi("Status titik api", LABEL[st], terdampak.length ? `${terdampak.length} kecamatan terdampak` : "tidak ada titik api", st) +
        kpi("Titik api yakin 24 jam", A.jumlahYakin24Jam, "keyakinan sedang/tinggi") +
        kpi("Deteksi 48 jam", A.jumlah48Jam, "semua tingkat keyakinan, termasuk luar wilayah") +
        kpi("Kecamatan terkena asap", rows.filter((k) => k.faktor.some((f) => f.includes("asap"))).length, "searah angin ≤25 km");
    const lyr = peta("titik-api");
    if (lyr) {
      titikKec(lyr, rows, (k) => k.status, (k) => `<h3>${esc(k.nama)}</h3>${badge(k.status)}<br>${k.faktor.length ? k.faktor.map(esc).join("<br>") : "Tidak ada titik api atau asap"}`, (s) => 7 + rank(s) * 3);
      pinApi(lyr);
    }
    $("titik-api-mapnote").textContent = "Titik merah = deteksi satelit 48 jam (pudar = keyakinan rendah). Lingkaran = status kecamatan.";
    $("titik-api-side").innerHTML = A.ok === false ? `<div class="lk-off">${esc(A.catatan)}</div>`
      : A.titik.length ? A.titik.slice(0, 20).map((p) => `<div class="item ${p.yakin && p.kecamatan ? "hit" : ""}"><h4>${p.kecamatan ? esc(p.kecamatan) : `Luar wilayah (dekat ${esc(p.terdekat)})`}</h4>
          <div class="meta">${esc(p.waktu)} · ${esc(p.sumber.replace(/_/g, " "))} · keyakinan ${esc(p.keyakinan)} · FRP ${fmt(p.frp)} MW${p.arahAsap ? ` · asap ke ${esc(p.arahAsap)}` : ""}</div>
          <div class="meta"><a href="https://maps.google.com/?q=${p.lat},${p.lon}" target="_blank" rel="noopener">${fmt(p.lat, 4)}, ${fmt(p.lon, 4)}</a></div></div>`).join("")
      : `<div class="empty"><b>Tidak ada titik api</b>Satelit tidak mendeteksi titik api dalam 48 jam terakhir.</div>`;
    $("titik-api-tbl").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th>Titik 24 jam</th><th>FRP 24 jam MW</th><th class="l">Keterangan</th></tr></thead><tbody>${
      rows.slice().sort((a, b) => rank(b.status) - rank(a.status) || b.jumlah24Jam - a.jumlah24Jam).map((k) => `<tr><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td><td>${k.jumlah24Jam}</td><td>${fmt(k.frp24Jam)}</td><td class="l why">${k.faktor.map(esc).join("; ") || "–"}</td></tr>`).join("")}</tbody>`;
    $("titik-api-note").textContent = A.catatan || "";
    about("titik-api", [
      "<b>Deteksi</b>: satelit MODIS &amp; VIIRS (NASA FIRMS), tersedia ±3 jam setelah satelit melintas, beberapa kali sehari. Hanya keyakinan sedang/tinggi yang dihitung.",
      "<b>Status</b>: 1 titik dalam 24 jam = Waspada; ≥3 titik atau kekuatan api (FRP) ≥20 MW = Siaga; ≥8 titik = Awas. Kecamatan searah angin dalam 25 km dari titik api minimal Waspada (asap).",
      "<b>Kecamatan</b> ditentukan dari titik pantau terdekat (≤7 km), bukan batas wilayah resmi. Arah asap dari angin Open-Meteo.",
      `<b>Sumber</b>: ${esc(A.sumber || "")}.`,
    ]);
  }

  // Prakiraan titik api = risiko kebakaran lahan dari cuaca (titik api sendiri tidak bisa diprakirakan).
  function rApiRisiko(A, rows, st, terdampak) {
    const rh = rows.reduce((b, k) => (k.risiko.kelembapanMin < (b?.risiko.kelembapanMin ?? 999) ? k : b), null);
    const kering = rows.filter((k) => k.risiko.hujanHari < 1 && k.risiko.hujan3Hari < 5);
    $("titik-api-kpis").innerHTML =
      kpi("Risiko kebakaran lahan", LABEL[st], terdampak.length ? `${terdampak.length} kecamatan berisiko` : "risiko rendah di semua kecamatan", st) +
      kpi("Kecamatan kering", kering.length, "hujan <1 mm & <5 mm 3 hari sebelumnya") +
      kpi("Kelembapan terendah", rh ? `${rh.risiko.kelembapanMin}%` : "–", rh ? esc(rh.nama) : "") +
      kpi("Suhu tertinggi", `${fmt(Math.max(...rows.map((k) => k.risiko.suhuMaks)))}°C`, "pada tanggal itu");
    const lyr = peta("titik-api");
    if (lyr) titikKec(lyr, rows, (k) => k.status, (k) => `<h3>${esc(k.nama)}</h3>${badge(k.status)}<br>${k.faktor.length ? k.faktor.map(esc).join("<br>") : "Risiko rendah"}<br><small>Kelembapan min ${k.risiko.kelembapanMin}% · suhu maks ${fmt(k.risiko.suhuMaks)}°C · hujan ${fmt(k.risiko.hujanHari)} mm</small>`, (s) => 7 + rank(s) * 3);
    $("titik-api-mapnote").textContent = "Prakiraan: lingkaran = RISIKO kebakaran lahan dari cuaca (bukan titik api terdeteksi).";
    $("titik-api-side").innerHTML = terdampak.length ? terdampak.slice().sort((a, b) => b.risiko.skor - a.risiko.skor).map((k) => `<div class="item ${rank(k.status) >= 2 ? "hit" : ""}"><h4>${esc(k.nama)} ${badge(k.status)}</h4><div class="meta">${k.faktor.map(esc).join("<br>")}</div></div>`).join("")
      : `<div class="empty"><b>Risiko rendah</b>Cuaca pada tanggal itu tidak mendukung kebakaran lahan.</div>`;
    $("titik-api-tbl").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Risiko</th><th>Hujan mm</th><th>Hujan 3 hari sebelumnya</th><th>Kelembapan min %</th><th>Suhu maks °C</th><th>Hembusan km/j</th><th class="l">Keterangan</th></tr></thead><tbody>${
      rows.slice().sort((a, b) => b.risiko.skor - a.risiko.skor).map((k) => `<tr><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td><td>${fmt(k.risiko.hujanHari)}</td><td>${fmt(k.risiko.hujan3Hari)}</td><td>${k.risiko.kelembapanMin}</td><td>${fmt(k.risiko.suhuMaks)}</td><td>${k.risiko.hembusanMaks}</td><td class="l why">${k.faktor.map(esc).join("; ") || "–"}</td></tr>`).join("")}</tbody>`;
    $("titik-api-note").textContent = A.catatan || "";
    about("titik-api", [`<b>Prakiraan risiko</b>: ${esc(A.catatan || "")}`, `<b>Sumber</b>: ${esc(A.sumber || "")}.`]);
  }

  // ------------------------------------------------------------------ CUACA EKSTREM
  function rCuaca() {
    const C = D.cuaca;
    if (!C || C._error) return gagal("cuaca", C);
    const rows = C.kecamatan;
    const st = terburuk(rows.map((k) => k.status));
    const maxBy = (f) => rows.reduce((b, k) => ((f(k) ?? -1) > (f(b) ?? -1) ? k : b), rows[0]);
    const t = maxBy((k) => k.puncak24Jam.terasa?.nilai), g = maxBy((k) => k.puncak24Jam.hembusan?.nilai), h = maxBy((k) => k.puncak24Jam.hujanPerJam?.nilai);
    $("cuaca-kpis").innerHTML =
      kpi("Status cuaca ekstrem", LABEL[st], `${rows.filter((k) => rank(k.status)).length} kecamatan ≥ waspada`, st) +
      kpi("Suhu terasa tertinggi", `${fmt(t.puncak24Jam.terasa?.nilai)}°C`, `${esc(t.nama)} · pukul ${jam(t.puncak24Jam.terasa?.waktu)}`) +
      kpi("Hembusan angin terkuat", `${fmt(g.puncak24Jam.hembusan?.nilai, 0)} km/j`, `${esc(g.nama)} · pukul ${jam(g.puncak24Jam.hembusan?.waktu)}`) +
      kpi("Hujan per jam tertinggi", `${fmt(h.puncak24Jam.hujanPerJam?.nilai)} mm`, `${esc(h.nama)} · pukul ${jam(h.puncak24Jam.hujanPerJam?.waktu)}`);
    const lyr = peta("cuaca");
    if (lyr) {
      titikKec(lyr, rows, (k) => k.status, (k) => `<h3>${esc(k.nama)}</h3>${badge(k.status)}<br>${k.faktor.length ? k.faktor.map(esc).join("<br>") + "<br>" : ""}${C.prakiraan ? "Pukul 13.00" : "Sekarang"}: ${fmt(k.sekarang.suhu)}°C (terasa ${fmt(k.sekarang.terasa)}°C), angin ${fmt(k.sekarang.angin, 0)} km/j dari ${esc(k.sekarang.arahAnginDariTeks || "–")}<br>${C.prakiraan ? "Hujan 6 jam terbasah" : "Hujan 6 jam ke depan"}: ${fmt(k.hujan6Jam)} mm`);
    }
    $("cuaca-mapnote").textContent = C.prakiraan ? `Prakiraan ${C.prakiraan.label}: lingkaran = status cuaca ekstrem pada tanggal itu (00.00–24.00 WIB).` : "Lingkaran = status cuaca ekstrem 24 jam ke depan per kecamatan. Klik untuk kondisi sekarang.";
    const kritis = rows.filter((k) => k.faktor.length).sort((a, b) => b.skor - a.skor).slice(0, 10);
    const petir = rows.filter((k) => k.badaiPetir && !k.faktor.length);
    $("cuaca-side").innerHTML = (kritis.length ? kritis.map((k) => `<div class="item ${rank(k.status) >= 2 ? "hit" : ""}"><h4>${esc(k.nama)} ${badge(k.status)}</h4><div class="meta">${k.faktor.map(esc).join("<br>")}</div></div>`).join("")
      : `<div class="empty"><b>Tidak ada cuaca ekstrem</b>Tidak ada panas, angin, atau hujan ekstrem ${C.prakiraan ? "pada tanggal itu" : "dalam 24 jam ke depan"}.</div>`) +
      (petir.length ? `<div class="item"><h4>Potensi petir (informasi)</h4><div class="meta">${petir.map((k) => `${esc(k.nama)} ${jam(k.badaiPetir)}`).join(" · ")}</div></div>` : "");
    $("cuaca-tbl").innerHTML = `<thead><tr><th class="l">Kecamatan</th><th class="l">Status</th><th>Suhu terasa maks</th><th>Hembusan km/j</th><th>Hujan mm/jam</th><th>Hujan 6 jam</th><th>Hujan 24 jam</th><th>UV maks</th><th class="c">Petir</th></tr></thead><tbody>${
      rows.slice().sort((a, b) => b.skor - a.skor || (b.puncak24Jam.terasa?.nilai ?? 0) - (a.puncak24Jam.terasa?.nilai ?? 0)).map((k) => `<tr><td class="l nm">${esc(k.nama)}</td><td class="l">${badge(k.status)}</td>
        <td>${fmt(k.puncak24Jam.terasa?.nilai)}° <small>${jam(k.puncak24Jam.terasa?.waktu)}</small></td><td>${fmt(k.puncak24Jam.hembusan?.nilai, 0)} <small>${jam(k.puncak24Jam.hembusan?.waktu)}</small></td>
        <td>${fmt(k.puncak24Jam.hujanPerJam?.nilai)} <small>${jam(k.puncak24Jam.hujanPerJam?.waktu)}</small></td><td>${fmt(k.hujan6Jam)}</td><td>${fmt(k.hujan24Jam)}</td><td>${fmt(k.puncak24Jam.uv?.nilai)}</td><td class="c">${k.badaiPetir ? "⚡ " + jam(k.badaiPetir) : "–"}</td></tr>`).join("")}</tbody>`;
    $("cuaca-note").textContent = "Jam = perkiraan waktu puncak (WIB). Hujan 6 jam ≥50 mm otomatis menjadi peringatan dini banjir di indeks terpadu.";
    about("cuaca", [`<b>Skor</b>: ${esc(C.ambang || "")}`, `<b>Sumber</b>: ${esc(C.sumber || "")}. Peringatan dini resmi tetap dari BMKG (lihat tab Banjir).`]);
  }

  // ------------------------------------------------------------------ GEMPA
  function rGempa() {
    const G = D.gempa;
    if (!G || G._error) return gagal("gempa", G);
    const list = G.daftar || [], t = G.terbaru;
    const dirasakan = list.find((g) => g.dirasakanDiBekasi);
    $("gempa-kpis").innerHTML = G.tidakDapatDiprakirakan
      ? kpi("Prakiraan gempa", "–", "gempa bumi tidak dapat diprakirakan") + kpi("Gempa terbaru (sudah terjadi)", t ? `M${fmt(t.magnitudo)}` : "–", t ? `${esc(t.tanggal)} ${esc(t.jam)} · ${fmt(t.jarakKeBekasiKm, 0)} km dari Bekasi` : "") +
        `<div class="kpi" style="grid-column:span 2"><div class="k">Yang bisa dilakukan</div><div class="d">Siapkan rencana evakuasi, cek bangunan rawan, dan pantau info resmi BMKG. Kembali ke <b>Live</b> untuk status gempa terkini.</div></div>`
      : kpi("Status gempa kabupaten", LABEL[G.statusKabupaten], G.relevan24Jam.length ? `${G.relevan24Jam.length} gempa relevan 24 jam` : "tidak ada gempa relevan 24 jam", G.statusKabupaten) +
      kpi("Gempa terbaru", t ? `M${fmt(t.magnitudo)}` : "–", t ? `${esc(t.tanggal)} ${esc(t.jam)} · ${fmt(t.jarakKeBekasiKm, 0)} km dari Bekasi` : "") +
      kpi("Terdekat dalam daftar", list.length ? `${fmt(Math.min(...list.map((g) => g.jarakKeBekasiKm)), 0)} km` : "–", list.length ? esc(list.reduce((a, b) => (b.jarakKeBekasiKm < a.jarakKeBekasiKm ? b : a)).wilayah).slice(0, 60) : "") +
      kpi("Terakhir dirasakan di Bekasi", dirasakan ? `${dirasakan.mmiBekasi} MMI` : "–", dirasakan ? `${esc(dirasakan.tanggal)} · M${fmt(dirasakan.magnitudo)}` : "tidak ada dalam daftar terbaru");
    const lyr = peta("gempa", { pusat: [-6.25, 107.13], zoom: 8 });
    if (lyr) {
      L.circleMarker([-6.25, 107.13], { radius: 7, color: "#0b3d66", weight: 3, fillColor: "#fff", fillOpacity: 1 }).bindTooltip("Kabupaten Bekasi", { permanent: true, direction: "right" }).addTo(lyr);
      for (const g of list) {
        L.circle([g.lat, g.lon], { radius: 2000 * Math.pow(2, g.magnitudo - 3), color: css("--" + (g.umurJam <= 24 ? g.level : "normal")) || "#888", weight: 1, fillOpacity: g.umurJam <= 24 ? 0.45 : 0.15 })
          .bindPopup(`<h3>M${fmt(g.magnitudo)} · ${esc(g.tanggal)} ${esc(g.jam)}</h3>${esc(g.wilayah)}<br>Kedalaman ${esc(g.kedalaman)} · ${fmt(g.jarakKeBekasiKm, 0)} km dari Bekasi${g.dirasakan ? `<br>Dirasakan: ${esc(g.dirasakan)}` : ""}${g.potensi ? `<br>${esc(g.potensi)}` : ""}`).addTo(lyr);
      }
      // fokus Jawa bagian barat: gempa ≤250 km dari Bekasi; tanpa gempa dekat tetap di sekitar Bekasi
      const dekat = list.filter((g) => g.jarakKeBekasiKm <= 250);
      if (dekat.length) {
        maps.gempa.fitBounds(L.latLngBounds([[-6.25, 107.13], ...dekat.map((g) => [g.lat, g.lon])]).pad(0.15), { maxZoom: 9 });
        if (maps.gempa.getZoom() < 7) maps.gempa.setZoom(7);
      } else maps.gempa.setView([-6.25, 107.13], 8);
    }
    $("gempa-mapnote").textContent = "Lingkaran = pusat gempa (ukuran = magnitudo; warna = status bila dalam 24 jam). Titik biru = Kabupaten Bekasi. Peta difokuskan pada gempa ≤250 km; geser/zoom keluar untuk melihat gempa yang lebih jauh.";
    $("gempa-side").innerHTML = list.slice(0, 6).map((g) => `<div class="item ${rank(g.level) && g.umurJam <= 24 ? "hit" : ""}">
      <h4>M${fmt(g.magnitudo)} · ${fmt(g.jarakKeBekasiKm, 0)} km ${g.umurJam <= 24 && rank(g.level) ? badge(g.level) : ""}</h4>
      <div class="meta">${esc(g.tanggal)} ${esc(g.jam)} · ${esc(g.wilayah)}</div>${g.dirasakan ? `<div class="meta">Dirasakan: ${esc(g.dirasakan)}${g.mmiBekasi ? ` · <b>Bekasi ${g.mmiBekasi} MMI</b>` : ""}</div>` : ""}</div>`).join("") || `<div class="empty">Data gempa belum tersedia.</div>`;
    $("gempa-tbl").innerHTML = `<thead><tr><th class="l">Waktu</th><th>M</th><th class="l">Kedalaman</th><th>Jarak km</th><th class="l">Wilayah</th><th class="l">Dirasakan</th><th class="l">Potensi</th></tr></thead><tbody>${
      list.map((g) => `<tr><td class="l">${esc(g.tanggal)} ${esc(g.jam)}</td><td>${fmt(g.magnitudo)}</td><td class="l">${esc(g.kedalaman)}</td><td>${fmt(g.jarakKeBekasiKm, 0)}</td><td class="l why">${esc(g.wilayah)}</td><td class="l why">${esc(g.dirasakan || "–")}</td><td class="l why">${esc(g.potensi || "–")}</td></tr>`).join("")}</tbody>`;
    $("gempa-note").textContent = "Magnitudo dan lokasi dapat diperbarui BMKG. Informasi resmi: BMKG.";
    about("gempa", [`<b>Status</b>: ${esc(G.aturan || "")}`, "Gempa berlaku untuk seluruh kabupaten (tidak per kecamatan).", `<b>Sumber</b>: ${esc(G.sumber || "")}.`]);
  }

  // ------------------------------------------------------------------ simulasi skenario
  // Simulasi hanya mengubah tampilan di browser ini (lewat ?sim= pada URL). Server menghitung skenario
  // dengan rumus yang sama seperti data live. AI Agent diuji dengan perintah /simulasi di bot.
  const NAMA_TAB = { terpadu: "Terpadu", banjir: "Banjir", udara: "Udara", "titik-api": "Titik Api", cuaca: "Cuaca Ekstrem", gempa: "Gempa", "lalu-lintas": "Lalu Lintas" };
  const TAB_SKEN = { cuaca: "cuaca-ekstrem" }; // nama tab di katalog skenario
  const qs0 = new URLSearchParams(location.search);
  const SX = { id: qs0.get("sim") || null, simid: qs0.get("simid") || null, katalog: [], pilihan: false, banjirKita: false };
  if (SX.id && !SX.simid) SX.simid = String(Math.floor(Date.now() / 1000));
  SX.pilihan = !!SX.id;
  const sken = (id) => SX.katalog.find((k) => k.id === id);
  // Prakiraan per hari (H+1..H+3): dihitung server dengan ambang yang sama (?prakiraan=N). Simulasi menang bila keduanya aktif.
  const PR = { hari: [1, 2, 3].includes(+qs0.get("prakiraan")) ? +qs0.get("prakiraan") : 0, pilihan: false, banjirKita: false };
  if (SX.id) PR.hari = 0;
  PR.pilihan = !!PR.hari;
  const tglWib = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const prLabel = (n) => {
    const d = new Date(tglWib(n) + "T00:00:00Z");
    return { nama: n === 1 ? "Besok" : n === 2 ? "Lusa" : "3 hari lagi", tgl: d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }),
      akurasi: n === 1 ? "tinggi" : n === 2 ? "sedang" : "cukup (makin jauh makin kurang pasti)" };
  };

  function sxUrl() {
    const u = new URL(location.href);
    if (SX.id) { u.searchParams.set("sim", SX.id); u.searchParams.set("simid", SX.simid); }
    else { u.searchParams.delete("sim"); u.searchParams.delete("simid"); }
    if (PR.hari) u.searchParams.set("prakiraan", PR.hari); else u.searchParams.delete("prakiraan");
    history.replaceState(null, "", u);
  }

  function sxIsiPilihan() {
    const sel = $("sxSel"), t = TAB_SKEN[aktif] || aktif;
    const cocok = SX.katalog.filter((k) => aktif === "terpadu" || k.tab.includes(t));
    const lain = SX.katalog.filter((k) => !cocok.includes(k));
    const opt = (k) => `<option value="${esc(k.id)}"${k.id === SX.id ? " selected" : ""}>${esc(k.nama)}</option>`;
    sel.innerHTML = `<option value=""${SX.id ? "" : " selected"}>— pilih skenario —</option>` +
      (cocok.length ? `<optgroup label="Untuk tab ${esc(NAMA_TAB[aktif])}">${cocok.map(opt).join("")}</optgroup>` : "") +
      (lain.length ? `<optgroup label="Skenario lain">${lain.map(opt).join("")}</optgroup>` : "");
  }

  function sxPerbarui() {
    if (!$("sxbar")) return;
    const k = SX.id ? sken(SX.id) : null;
    const modus = SX.pilihan ? "sim" : PR.pilihan ? "prak" : "live";
    document.querySelectorAll("[data-sx]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sx === modus)));
    $("sxSel").hidden = !SX.pilihan;
    $("sxbar").classList.toggle("on", !!SX.id);
    $("sxbar").classList.toggle("prak", !!PR.hari);
    document.body.classList.toggle("prakiraan", !!PR.hari);
    $("prHari").hidden = !PR.pilihan;
    if (PR.pilihan) {
      $("prHari").innerHTML = [1, 2, 3].map((n) => { const l = prLabel(n); return `<button type="button" data-pr="${n}" aria-pressed="${PR.hari === n}">${l.nama}<small>${esc(l.tgl)}</small></button>`; }).join("");
      $("prHari").querySelectorAll("button").forEach((b) => (b.onclick = () => prPakai(+b.dataset.pr)));
    }
    $("prBanner").hidden = !PR.hari;
    if (PR.hari) { const l = prLabel(PR.hari); $("prNama").textContent = `${l.nama} · ${l.tgl}`; $("prAkurasi").textContent = l.akurasi; }
    document.body.classList.toggle("simulasi", !!SX.id);
    if (SX.pilihan) sxIsiPilihan();
    $("sxHint").textContent = PR.pilihan ? "Kondisi yang diperkirakan per hari (00.00–24.00 WIB) dengan ambang yang sama. Gempa tidak dapat diprakirakan; titik api berupa risiko dari cuaca." : !SX.pilihan ? "Data realtime dari sumber resmi." : !SX.katalog.length ? "Memuat daftar skenario…" : SX.id ? "" : "Pilih skenario untuk melihat dashboard dalam kondisi bahaya buatan.";
    $("sxBanner").hidden = !SX.id;
    $("sxNama").textContent = k ? k.nama : SX.id || "";
    const det = $("sxDetail");
    det.hidden = !k;
    if (k) {
      const cmd = `/simulasi ${k.id}`;
      det.innerHTML = `<div class="sx-ket"><p>${esc(k.ket)}</p>${k.banjir ? `<p class="muted">Parameter banjir: hujan +${k.banjir.hujan || 0} mm/hari · debit sungai ×${k.banjir.sungai || 1} · muka laut +${k.banjir.laut || 0} m</p>` : ""}</div>
        <div class="sx-harap"><b>Yang seharusnya dilakukan AI Agent</b><ul>${k.harapan.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>
        <div class="sx-cmd"><b>🤖 Picu AI Agent (Telegram)</b>
          <div id="saBox">${saHtml(k)}</div>
          <details class="sx-alt"><summary>atau lewat bot</summary><div class="sx-code"><code id="sxCmd">${esc(cmd)}</code><button type="button" id="sxCopy">Salin</button></div></details></div>`;
      $("sxCopy").onclick = () => navigator.clipboard?.writeText(cmd).then(() => ($("sxCopy").textContent = "Tersalin ✓"), () => {});
      saPasang(k);
    }
  }

  // ---- simulasi untuk AI Agent (global, disimpan server, wajib PIN) ----
  const SA = { st: { aktif: false }, pin: "", pesan: "" };
  const jamWib = (t) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  function saHtml(k) {
    const st = SA.st;
    if (st.tersedia && !(st.tersedia.blob && st.tersedia.pin)) return `<p class="muted">Belum dipasang: ${!st.tersedia.blob ? "penyimpanan Vercel Blob" : ""}${!st.tersedia.blob && !st.tersedia.pin ? " dan " : ""}${!st.tersedia.pin ? "SIM_PIN" : ""} di Vercel.</p>`;
    if (st.aktif) return `<p><span class="sa-on">● Aktif untuk agent</span> ${esc(st.nama)} sampai ${jamWib(st.sampai)} WIB.</p>
      <p class="muted">${st.id === k.id ? "Agent mengecek tiap menit; peringatan [SIMULASI] masuk ke grup Telegram ±1–3 menit setelah diaktifkan." : "Skenario yang aktif untuk agent berbeda dari yang Anda lihat."}</p>
      <div class="sa-row"><input id="saPin" type="password" inputmode="numeric" placeholder="PIN" value="${esc(SA.pin)}" aria-label="PIN simulasi"><button type="button" id="saStop">Hentikan untuk agent</button>${st.id !== k.id ? `<button type="button" id="saGo">Ganti ke skenario ini</button>` : ""}</div>
      <p class="sa-msg" id="saMsg">${esc(SA.pesan)}</p>`;
    return `<p class="muted">Kirim skenario ini ke agent: watchdog bangun dan mengirim peringatan bertanda [SIMULASI] ke grup Telegram (±1–3 menit).</p>
      <div class="sa-row"><input id="saPin" type="password" inputmode="numeric" placeholder="PIN" value="${esc(SA.pin)}" aria-label="PIN simulasi">
      <select id="saMenit" aria-label="Durasi"><option value="15">15 menit</option><option value="30" selected>30 menit</option><option value="60">60 menit</option></select>
      <button type="button" id="saGo">Kirim ke AI Agent</button></div><p class="sa-msg" id="saMsg">${esc(SA.pesan)}</p>`;
  }
  function saPasang(k) {
    $("saPin")?.addEventListener("input", (e) => (SA.pin = e.target.value));
    $("saGo")?.addEventListener("click", () => saKirim({ aksi: "mulai", id: k.id, menit: Number($("saMenit")?.value || 30) }));
    $("saStop")?.addEventListener("click", () => saKirim({ aksi: "stop" }));
  }
  async function saKirim(body) {
    if (!SA.pin) { SA.pesan = "Masukkan PIN dulu."; return sxPerbarui(); }
    SA.pesan = "Mengirim…"; sxPerbarui();
    try {
      const r = await fetch("api/sim-agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, pin: SA.pin }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) SA.pesan = j.error || `Gagal (${r.status})`;
      else { SA.pesan = body.aksi === "stop" ? "Simulasi agent dihentikan." : "Terkirim ✓ Pantau grup Telegram."; SA.st = j.aktif ? j : { aktif: false, tersedia: SA.st.tersedia }; }
    } catch (e) { SA.pesan = "Gagal terhubung: " + e.message; }
    sxPerbarui(); saBanner();
  }
  async function saMuat() {
    try { const r = await fetch("api/sim-agent", { cache: "no-store" }); if (r.ok) SA.st = await r.json(); } catch {}
    saBanner();
    if ($("saBox") && !document.activeElement?.closest?.("#saBox")) sxPerbarui();
  }
  function saBanner() {
    const b = $("saBanner"); if (!b) return;
    b.hidden = !SA.st.aktif;
    if (SA.st.aktif) $("saTeks").textContent = `${SA.st.nama} · sampai ${jamWib(SA.st.sampai)} WIB. Peringatan bertanda [SIMULASI] di Telegram bukan kejadian nyata${SX.id ? "" : "; data dashboard ini tetap live"}.`;
  }

  // Tab Banjir dihitung di browser oleh app.js: parameter banjir skenario dipasang ke slider simulasi manual.
  function sxBanjir() {
    const b = SX.id ? sken(SX.id)?.banjir : null;
    window.__simBanjir = !!b;
    if (typeof window.setMode !== "function") return;
    if (b) {
      const set = (id, v) => { const el = $(id); if (el) { el.value = v; el.dispatchEvent(new Event("input")); } };
      window.setMode("manual");
      set("simRain", b.hujan || 0); set("simRiver", b.sungai || 1); set("simLaut", b.laut || 0);
      SX.banjirKita = true;
    } else if (SX.banjirKita) {
      ["simRain", "simLaut"].forEach((id) => { const el = $(id); if (el) { el.value = 0; el.dispatchEvent(new Event("input")); } });
      const r = $("simRiver"); if (r) { r.value = 1; r.dispatchEvent(new Event("input")); }
      window.setMode("live");
      SX.banjirKita = false;
    }
  }

  // Tab Banjir (app.js): prakiraan = mode "Simulasi tanggal" untuk tanggal H+N (bar simulasi lama tetap tersembunyi).
  function prBanjir() {
    if (typeof window.setMode !== "function" || SX.id) return;
    if (PR.hari) { const d = $("simDate"); if (d) d.value = tglWib(PR.hari); window.setMode("tanggal"); PR.banjirKita = true; }
    else if (PR.banjirKita) { window.setMode("live"); PR.banjirKita = false; }
  }
  function prPakai(n) {
    PR.hari = n || 0;
    PR.pilihan = !!n;
    sxUrl(); sxPerbarui(); prBanjir(); load();
  }
  $("prStop")?.addEventListener("click", () => prPakai(0));

  function sxPakai(id) {
    SX.id = id || null;
    SX.simid = id ? String(Math.floor(Date.now() / 1000)) : null;
    sxUrl(); sxPerbarui(); sxBanjir(); load();
  }
  document.querySelectorAll("[data-sx]").forEach((b) => b.addEventListener("click", () => {
    const keluarPrak = () => { if (!PR.hari && !PR.pilihan) return false; PR.hari = 0; PR.pilihan = false; sxUrl(); prBanjir(); return true; };
    if (b.dataset.sx === "live") { SX.pilihan = false; const p = keluarPrak(); if (SX.id) sxPakai(null); else { sxPerbarui(); if (p) load(); } }
    else if (b.dataset.sx === "prak") { SX.pilihan = false; if (SX.id) { SX.id = null; SX.simid = null; sxBanjir(); } prPakai(PR.hari || 1); }
    else { const p = keluarPrak(); SX.pilihan = true; sxPerbarui(); if (p) load(); $("sxSel").focus(); }
  }));
  $("sxSel")?.addEventListener("change", (e) => sxPakai(e.target.value));
  $("sxStop")?.addEventListener("click", () => { SX.pilihan = false; sxPakai(null); });

  async function sxKatalog() {
    const k = await ambil("api/skenario");
    SX.katalog = k.skenario || [];
    if (SX.id && !sken(SX.id)) { SX.id = null; sxUrl(); }
    sxPerbarui(); sxBanjir(); prBanjir();
  }

  // ------------------------------------------------------------------ mode monitor (semua tab)
  // Layar penuh, tombol & jam ada di assets/app.js (setMonitor). Di sini: judul per tab, putar tab, muat ulang.
  const ROT = { on: false, t: null };
  function monJudul() {
    const j = $("monJudul");
    if (j) j.textContent = `Smart Environment · ${NAMA_TAB[aktif] || ""}${SX.id ? " · SIMULASI" : PR.hari ? ` · PRAKIRAAN ${prLabel(PR.hari).nama.toUpperCase()}` : ""}`;
  }
  function geser(n) { tampil(TABS[(TABS.indexOf(aktif) + n + TABS.length) % TABS.length]); }
  function putar(on) {
    ROT.on = on; clearInterval(ROT.t);
    if (on) ROT.t = setInterval(() => geser(1), 30e3);
    const b = $("monRot"); if (b) { b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "⟳ Putar tab: aktif" : "⟳ Putar tab"; }
  }
  $("monRot")?.addEventListener("click", () => putar(!ROT.on));
  document.addEventListener("keydown", (e) => {
    if (!document.body.classList.contains("monitor") || e.target.closest?.("input,select,textarea")) return;
    if (e.key === "ArrowRight") geser(1);
    if (e.key === "ArrowLeft") geser(-1);
  });
  document.addEventListener("monitor", (e) => {
    if (!e.detail) putar(false);
    else if (SX.id) sxBanjir(); // app.js memaksa live saat monitor dinyalakan
    monJudul();
    setTimeout(() => { Object.values(maps).forEach((m) => m.invalidateSize()); window.dispatchEvent(new Event("resize")); }, 400);
  });
  document.addEventListener("monitor-muat", () => load());

  // ------------------------------------------------------------------ mulai
  $("refresh")?.addEventListener("click", load);
  const awal = location.hash.slice(1) || (new URLSearchParams(location.search).has("monitor") ? "banjir" : "terpadu");
  tampil(awal, !!location.hash);
  sxPerbarui();
  sxKatalog();
  load();
  saMuat();
  setInterval(saMuat, 30e3);
  setInterval(load, 10 * 60e3);
})();
