/* Smart Environment Kabupaten Bekasi – tab Lalu Lintas: peta titik CCTV + pemutar video live (HLS).
   Data dari /api/cctv. Analisis kendaraan (AI) menyusul di tahap berikutnya. */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const ST = {
    online: { label: "Online", warna: "--normal", ikon: "●" },
    offline: { label: "Offline", warna: "--muted", ikon: "○" },
    "tidak-diketahui": { label: "Belum dicek", warna: "--waspada", ikon: "◐" },
  };
  const JENIS = { jalan: "Jalan nasional", tol: "Tol" };

  let D = null, map = null, lapisan = null, filter = "semua", pilihan = null, hls = null, siap = false, tunggu = null;
  const marker = {};

  // ------------------------------------------------------------------ data
  async function load() {
    try {
      const r = await fetch("api/cctv", { cache: "no-store" });
      D = await r.json();
      if (!r.ok) throw new Error(D.error || r.status);
    } catch (e) {
      D = { _error: String(e.message || e) };
    }
    const dot = $("ll-dot");
    if (dot) dot.className = "tdot" + (D.online ? " normal" : "");
    render();
  }

  // ------------------------------------------------------------------ render
  const kpi = (k, v, d) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
  const badge = (s) => { const x = ST[s] || ST["tidak-diketahui"]; return `<span class="ll-st" style="color:${css(x.warna)}"><i aria-hidden="true">${x.ikon}</i>${x.label}</span>`; };
  const daftar = () => (D?.kamera || []).filter((k) => filter === "semua" || k.jenis === filter);

  function render() {
    if (!D || D._error) {
      $("ll-kpis").innerHTML = `<div class="kpi" style="grid-column:1/-1">Data CCTV belum tersedia${D?._error ? ` (${esc(D._error)})` : ""}. Coba muat ulang.</div>`;
      return;
    }
    const jalan = D.kamera.filter((k) => k.jenis === "jalan").length, tol = D.kamera.length - jalan;
    $("ll-kpis").innerHTML =
      kpi("Titik CCTV", D.jumlah, `${jalan} jalan nasional · ${tol} tol`) +
      kpi("Online", D.online, "stream merespons saat dicek") +
      kpi("Offline / belum dicek", `${D.offline} / ${D.tidakDiketahui}`, "belum dicek = server tidak bisa dihubungi dari pusat data") +
      kpi("Dicek", new Date(D.diperbarui).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB", "diperbarui tiap 2 menit");
    petaRender();
    tabelRender();
    $("ll-about").innerHTML =
      `<p>Video diputar <b>langsung dari server pengelola</b> (tidak disimpan di sini). Lokasi titik di peta adalah <b>perkiraan</b> menurut nama ruas atau KM tol, karena sumber tidak menyediakan koordinat.</p>` +
      `<ul>${D.sumber.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.nama)}</a></li>`).join("")}</ul>` +
      `<p>Status <b>Online</b> berarti playlist video merespons saat dicek. Sebagian server membatasi akses dari luar Indonesia, sehingga titik bisa tampil "Belum dicek" padahal videonya tetap bisa diputar dari browser Anda.</p>`;
  }

  function petaRender() {
    if (!window.L) { $("ll-map").innerHTML = `<div class="empty">Peta tidak dapat dimuat.</div>`; return; }
    if (!map) {
      map = L.map("ll-map", { scrollWheelZoom: false, zoomSnap: 0.25 }).setView([-6.26, 107.1], 11);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap · CCTV: Bina Marga, Jasa Marga" }).addTo(map);
    }
    if (lapisan) lapisan.remove();
    lapisan = L.layerGroup().addTo(map);
    const rows = daftar();
    for (const k of rows) {
      const warna = css((ST[k.status] || ST["tidak-diketahui"]).warna);
      const m = L.marker([k.lat, k.lon], {
        icon: L.divIcon({
          className: "",
          html: `<span class="ll-pin ${k.jenis}${pilihan === k.id ? " on" : ""}" style="--c:${warna}" aria-hidden="true">${k.jenis === "tol" ? "🛣️" : "📷"}</span>`,
          iconSize: [30, 30], iconAnchor: [15, 15],
        }),
        title: k.nama, keyboard: true,
      }).bindTooltip(`${esc(k.nama)} · ${(ST[k.status] || ST["tidak-diketahui"]).label}`)
        .on("click", () => putar(k.id))
        .addTo(lapisan);
      marker[k.id] = m;
    }
    if (rows.length) map.fitBounds(L.latLngBounds(rows.map((k) => [k.lat, k.lon])).pad(0.15), { maxZoom: 13 });
    $("ll-mapnote").textContent = `${rows.length} titik · 📷 jalan nasional · 🛣️ Tol Jakarta–Cikampek · warna = status (hijau online, kuning belum dicek, abu-abu offline). Lokasi perkiraan.`;
  }

  function tabelRender() {
    const rows = daftar();
    $("ll-tbl").innerHTML = `<thead><tr><th class="l">CCTV</th><th class="l">Jenis</th><th class="l">Kecamatan</th><th class="l">Pengelola</th><th class="l">Status</th><th></th></tr></thead><tbody>` +
      rows.map((k) => `<tr class="${pilihan === k.id ? "ll-aktif" : ""}"><td class="l"><b>${esc(k.nama)}</b></td><td class="l">${JENIS[k.jenis]}</td><td class="l">${esc(k.kecamatan)}</td><td class="l">${esc(k.pengelola)}</td><td class="l">${badge(k.status)}</td>` +
        `<td><button type="button" class="ll-play" data-id="${esc(k.id)}">▶ Putar</button></td></tr>`).join("") + `</tbody>`;
    $("ll-tbl").querySelectorAll(".ll-play").forEach((b) => (b.onclick = () => { putar(b.dataset.id); $("ll-video").scrollIntoView({ behavior: "smooth", block: "center" }); }));
    $("ll-note").textContent = D.catatan;
  }

  // ------------------------------------------------------------------ pemutar
  function overlay(teks) { const o = $("ll-overlay"); o.hidden = !teks; o.innerHTML = teks ? `<div>${teks}</div>` : ""; }

  function putar(id) {
    const k = D?.kamera.find((x) => x.id === id);
    if (!k) return;
    pilihan = id;
    petaRender(); tabelRender();
    $("ll-judul").textContent = k.nama;
    $("ll-sub").textContent = `${JENIS[k.jenis]} · ${k.kecamatan} · ${k.pengelola} · live`;
    $("ll-vnote").innerHTML = `Sumber: <a href="${esc(k.halaman)}" target="_blank" rel="noopener">halaman CCTV ${esc(k.pengelola)} ↗</a>`;
    const v = $("ll-v");
    if (hls) { hls.destroy(); hls = null; }
    v.removeAttribute("src"); v.load();
    overlay("Menghubungkan ke CCTV…");
    const gagal = (alasan) => overlay(
      `<b>Video tidak dapat diputar di sini.</b><br>${esc(alasan)}<br><a href="${esc(k.halaman)}" target="_blank" rel="noopener">Buka di situs ${esc(k.pengelola)} ↗</a>`);
    clearTimeout(tunggu);
    tunggu = setTimeout(() => { if (v.readyState < 2) { gagal("Server CCTV tidak merespons (mungkin sedang offline)."); if (hls) { hls.destroy(); hls = null; } } }, 20000);
    const jalan = () => { clearTimeout(tunggu); overlay(""); };
    v.onplaying = jalan;
    v.onerror = () => gagal("Kamera mungkin sedang offline.");
    if (window.Hls && Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: true, manifestLoadingTimeOut: 8000, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 2 });
      hls.on(Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        gagal(d.type === Hls.ErrorTypes.NETWORK_ERROR
          ? "Server CCTV tidak merespons atau tidak mengizinkan diputar dari situs lain."
          : "Format video tidak didukung browser ini.");
        hls?.destroy(); hls = null;
      });
      hls.loadSource(k.hls);
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, () => v.play().catch(() => overlay("Tekan ▶ untuk memutar.")));
    } else if (v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = k.hls; // Safari / iOS memutar HLS sendiri
      v.play().catch(() => overlay("Tekan ▶ untuk memutar."));
    } else {
      gagal("Browser ini tidak mendukung video HLS.");
    }
  }

  // ------------------------------------------------------------------ init
  document.querySelectorAll(".ll-filter button").forEach((b) => (b.onclick = () => {
    filter = b.dataset.f;
    document.querySelectorAll(".ll-filter button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    if (D && !D._error) { petaRender(); tabelRender(); }
  }));
  function aktifkan() {
    if (!siap) { siap = true; load(); setInterval(() => !$("p-lalu-lintas").hidden && load(), 120e3); }
    requestAnimationFrame(() => map?.invalidateSize());
  }
  window.addEventListener("tab-tampil", (e) => {
    if (e.detail === "lalu-lintas") aktifkan();
    else if (hls) { clearTimeout(tunggu); hls.destroy(); hls = null; $("ll-v").removeAttribute("src"); overlay("Klik salah satu titik di peta atau di daftar untuk memutar CCTV."); }
  });
  if (location.hash === "#lalu-lintas") aktifkan();
})();
