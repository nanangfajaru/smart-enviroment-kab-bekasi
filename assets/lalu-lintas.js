/* Smart Environment Kabupaten Bekasi – tab Lalu Lintas.
   Peta titik CCTV (/api/cctv) + pemutar video live (HLS) + analisis kendaraan di browser
   (TensorFlow.js COCO-SSD: motor, mobil, bus, truk; kecepatan & kepadatan perkiraan). */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString("id-ID", { maximumFractionDigits: d }));
  const ST = {
    online: { label: "Online", warna: "--normal", ikon: "●" },
    offline: { label: "Offline", warna: "--muted", ikon: "○" },
    "tidak-diketahui": { label: "Belum dicek", warna: "--waspada", ikon: "◐" },
  };
  const IKON = { "Jalan nasional": "📷", "Tol Japek": "🛣️", "Layang MBZ": "🌉", "Tol Cibitung–Cilincing": "🛣️", "Tol Cimanggis–Cibitung": "🛣️", "Tol Becakayu": "🌉" };

  let D = null, map = null, lapisan = null, filter = "semua", pilihan = null, hls = null, siap = false, tunggu = null;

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
  const daftar = () => (D?.kamera || []).filter((k) => filter === "semua" || k.ruas === filter);

  function render() {
    if (!D || D._error) {
      $("ll-kpis").innerHTML = `<div class="kpi" style="grid-column:1/-1">Data CCTV belum tersedia${D?._error ? ` (${esc(D._error)})` : ""}. Coba muat ulang.</div>`;
      return;
    }
    const tol = D.kamera.filter((k) => k.jenis === "tol").length;
    $("ll-kpis").innerHTML =
      kpi("Titik CCTV", D.jumlah, `${D.jumlah - tol} jalan nasional · ${tol} jalan tol · ${D.ruas.length} ruas`) +
      kpi("Online", D.online, "stream merespons saat dicek") +
      kpi("Offline / belum dicek", `${D.offline} / ${D.tidakDiketahui}`, "belum dicek = server tidak bisa dihubungi dari pusat data") +
      kpi("Dicek", new Date(D.diperbarui).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB", "diperbarui tiap 2 menit");
    filterRender();
    petaRender();
    tabelRender();
    $("ll-about").innerHTML =
      `<p>Video diputar <b>langsung dari server pengelola</b> (tidak disimpan di sini). Lokasi titik di peta adalah <b>perkiraan</b> menurut nama ruas, KM atau STA tol, karena sumber tidak menyediakan koordinat.</p>` +
      `<ul>${D.sumber.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.nama)}</a></li>`).join("")}</ul>` +
      `<p>Status <b>Online</b> berarti playlist video merespons saat dicek. Sebagian server membatasi akses dari luar Indonesia, sehingga titik bisa tampil "Belum dicek" padahal videonya tetap bisa diputar dari browser Anda.</p>` +
      `<p><b>Analisis kendaraan</b> berjalan di browser Anda (TensorFlow.js, model COCO-SSD): mengenali motor, mobil, bus dan truk pada video, menghitung kendaraan yang berbeda, dan memperkirakan kecepatan dari perpindahan kendaraan dibanding ukurannya di gambar. Tanpa kalibrasi per kamera, kecepatan adalah <b>perkiraan kasar</b>. Akurasi turun saat malam, hujan, atau kamera beresolusi rendah. Tidak ada gambar yang dikirim ke server.</p>`;
  }

  function filterRender() {
    const pilih = [["semua", `Semua (${D.jumlah})`], ...D.ruas.filter((r) => r.jumlah).map((r) => [r.nama, `${IKON[r.nama] || ""} ${r.nama} (${r.jumlah})`])];
    $("ll-filter").innerHTML = pilih.map(([v, l]) => `<button type="button" data-f="${esc(v)}" aria-pressed="${filter === v}">${esc(l)}</button>`).join("");
    $("ll-filter").querySelectorAll("button").forEach((b) => (b.onclick = () => { filter = b.dataset.f; filterRender(); petaRender(true); tabelRender(); }));
  }

  function petaRender(fit = !map) {
    if (!window.L) { $("ll-map").innerHTML = `<div class="empty">Peta tidak dapat dimuat.</div>`; return; }
    if (!map) {
      map = L.map("ll-map", { scrollWheelZoom: false, zoomSnap: 0.25 }).setView([-6.26, 107.05], 11);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap · CCTV: Bina Marga & operator tol" }).addTo(map);
    }
    if (lapisan) lapisan.remove();
    lapisan = L.markerClusterGroup
      ? L.markerClusterGroup({ disableClusteringAtZoom: 14, maxClusterRadius: 40, showCoverageOnHover: false }).addTo(map)
      : L.layerGroup().addTo(map);
    const rows = daftar();
    for (const k of rows) {
      const warna = css((ST[k.status] || ST["tidak-diketahui"]).warna);
      L.marker([k.lat, k.lon], {
        icon: L.divIcon({
          className: "",
          html: `<span class="ll-pin${pilihan === k.id ? " on" : ""}" style="--c:${warna}" aria-hidden="true">${IKON[k.ruas] || "📷"}</span>`,
          iconSize: [30, 30], iconAnchor: [15, 15],
        }),
        title: k.nama, keyboard: true,
      }).bindTooltip(`${esc(k.nama)} · ${(ST[k.status] || ST["tidak-diketahui"]).label}`)
        .on("click", () => putar(k.id))
        .addTo(lapisan);
    }
    if (fit && rows.length) map.fitBounds(L.latLngBounds(rows.map((k) => [k.lat, k.lon])).pad(0.1), { maxZoom: 13 });
    $("ll-mapnote").textContent = `${rows.length} titik · 📷 jalan nasional · 🛣️ jalan tol · 🌉 tol layang · warna = status (hijau online, kuning belum dicek, abu-abu offline). Lokasi perkiraan. Lingkaran berangka = kumpulan titik, klik untuk memperbesar.`;
  }

  function tabelRender() {
    const rows = daftar();
    $("ll-tbl").innerHTML = `<thead><tr><th class="l">CCTV</th><th class="l">Ruas</th><th class="l">Kecamatan</th><th class="l">Pengelola</th><th class="l">Status</th><th></th></tr></thead><tbody>` +
      rows.map((k) => `<tr class="${pilihan === k.id ? "ll-aktif" : ""}"><td class="l"><b>${esc(k.nama)}</b></td><td class="l">${esc(k.ruas)}</td><td class="l">${esc(k.kecamatan)}</td><td class="l">${esc(k.pengelola)}</td><td class="l">${badge(k.status)}</td>` +
        `<td><button type="button" class="ll-play" data-id="${esc(k.id)}">▶ Putar</button></td></tr>`).join("") + `</tbody>`;
    $("ll-tbl").querySelectorAll(".ll-play").forEach((b) => (b.onclick = () => { putar(b.dataset.id); $("ll-video").scrollIntoView({ behavior: "smooth", block: "center" }); }));
    $("ll-note").textContent = D.catatan;
  }

  // ------------------------------------------------------------------ pemutar
  function overlay(teks) { const o = $("ll-overlay"); o.hidden = !teks; o.innerHTML = teks ? `<div>${teks}</div>` : ""; }
  function berhenti() {
    clearTimeout(tunggu);
    if (hls) { hls.destroy(); hls = null; }
    const v = $("ll-v"); v.removeAttribute("src"); v.load();
    AI.reset();
  }

  function putar(id) {
    const k = D?.kamera.find((x) => x.id === id);
    if (!k) return;
    pilihan = id;
    petaRender(false); tabelRender();
    $("ll-judul").textContent = k.nama;
    $("ll-sub").textContent = `${k.ruas} · ${k.kecamatan} · ${k.pengelola} · live`;
    $("ll-vnote").innerHTML = `Sumber: <a href="${esc(k.halaman)}" target="_blank" rel="noopener">halaman CCTV ${esc(k.pengelola)} ↗</a>`;
    const v = $("ll-v");
    berhenti();
    overlay("Menghubungkan ke CCTV…");
    const gagal = (alasan) => {
      clearTimeout(tunggu);
      overlay(`<b>Video tidak dapat diputar di sini.</b><br>${esc(alasan)}<br><a href="${esc(k.halaman)}" target="_blank" rel="noopener">Buka di situs ${esc(k.pengelola)} ↗</a>`);
      AI.status("Analisis menunggu video berjalan.");
    };
    tunggu = setTimeout(() => { if (v.readyState < 2) { gagal("Server CCTV tidak merespons (mungkin sedang offline)."); if (hls) { hls.destroy(); hls = null; } } }, 20000);
    v.onplaying = () => { clearTimeout(tunggu); overlay(""); AI.mulai(); };
    v.onerror = () => gagal("Kamera mungkin sedang offline.");
    // hls.js lebih dulu: video lewat MediaSource tidak "tercemar" lintas-situs, jadi frame-nya bisa dianalisis AI.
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
      v.src = k.hls; // iPhone lama: HLS bawaan (analisis bisa ditolak bila server tidak mengizinkan)
      v.play().catch(() => overlay("Tekan ▶ untuk memutar."));
    } else {
      gagal("Browser ini tidak mendukung video HLS.");
    }
  }

  // ------------------------------------------------------------------ analisis kendaraan (AI di browser)
  const AI = (() => {
    const KELAS = { motorcycle: "motor", car: "mobil", bus: "bus", truck: "truk" };
    const LABEL = { motor: "Motor", mobil: "Mobil", bus: "Bus", truk: "Truk" };
    const WARNA = { motor: "#ffb020", mobil: "#2fb6ff", bus: "#b07cff", truk: "#ff6b6b" };
    // Ukuran khas kendaraan (akar luas kotak di gambar, dalam meter) untuk mengubah piksel → meter.
    const UKURAN = { motor: 1.4, mobil: 2.7, bus: 5.2, truk: 4.6 };
    const CDN = [
      "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js",
      "https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js",
    ];
    let model = null, memuat = null, aktif = true, jalan = false, sesi = 0, nextId = 1;
    let tracks = [], hitung = {}, mulaiT = 0;

    const skrip = (src) => new Promise((ok, no) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const s = document.createElement("script"); s.src = src; s.async = true; s.onload = ok; s.onerror = () => no(new Error("gagal memuat " + src));
      document.head.appendChild(s);
    });
    async function muatModel() {
      if (model) return model;
      memuat ||= (async () => {
        status("Memuat model AI (sekali saja, ± 5 MB)…");
        for (const s of CDN) await skrip(s);
        model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
        return model;
      })().catch((e) => { memuat = null; throw e; });
      return memuat;
    }
    function status(t, cls = "") { const el = $("ll-ai-status"); el.textContent = t; el.className = "ll-ai-status " + cls; }
    function bersihkan() { const c = $("ll-box"); c.getContext("2d").clearRect(0, 0, c.width, c.height); }

    function reset() {
      sesi++; jalan = false; tracks = []; hitung = { motor: 0, mobil: 0, bus: 0, truk: 0 }; mulaiT = 0;
      bersihkan(); tampil(null, null);
    }

    const iou = (a, b) => {
      const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
      const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
      return i / (a[2] * a[3] + b[2] * b[3] - i || 1);
    };
    // Pelacak sederhana: cocokkan tiap deteksi dengan jejak terdekat (IoU / jarak titik tengah).
    function lacak(dets, t) {
      const pakai = new Set();
      for (const d of dets.sort((a, b) => b.score - a.score)) {
        const [x, y, w, h] = d.bbox, cx = x + w / 2, cy = y + h / 2, jangkau = Math.max(w, h) * 0.8;
        let best = null, nilai = 0;
        for (const tr of tracks) {
          if (pakai.has(tr) || tr.kelas !== d.kelas) continue;
          const b = tr.box, dist = Math.hypot(cx - (b[0] + b[2] / 2), cy - (b[1] + b[3] / 2));
          const skor = Math.max(iou(b, d.bbox), dist < jangkau ? 0.25 * (1 - dist / jangkau) + 0.05 : 0);
          if (skor > nilai) { nilai = skor; best = tr; }
        }
        if (best && nilai > 0.05) {
          best.box = d.bbox; best.last = t; best.hits++;
          best.hist.push([t, cx, cy, Math.sqrt(w * h)]); if (best.hist.length > 25) best.hist.shift();
          if (!best.dihitung && best.hits >= 3) { best.dihitung = true; hitung[d.kelas]++; }
          pakai.add(best);
        } else {
          const tr = { id: nextId++, kelas: d.kelas, box: d.bbox, last: t, hits: 1, hist: [[t, cx, cy, Math.sqrt(w * h)]], dihitung: false, kmj: null };
          tracks.push(tr); pakai.add(tr);
        }
      }
      tracks = tracks.filter((tr) => t - tr.last < 1.5);
      for (const tr of tracks) {
        const h = tr.hist.filter((p) => t - p[0] < 2.5);
        if (h.length < 3 || h.at(-1)[0] - h[0][0] < 0.7) continue;
        const dt = h.at(-1)[0] - h[0][0], px = Math.hypot(h.at(-1)[1] - h[0][1], h.at(-1)[2] - h[0][2]);
        const ukuran = h.reduce((s, p) => s + p[3], 0) / h.length;
        tr.kmj = Math.min(140, (px * (UKURAN[tr.kelas] / ukuran) / dt) * 3.6);
      }
    }

    function gambar(t) {
      const v = $("ll-v"), c = $("ll-box");
      const cw = v.clientWidth, ch = v.clientHeight;
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const s = Math.min(cw / v.videoWidth, ch / v.videoHeight), ox = (cw - v.videoWidth * s) / 2, oy = (ch - v.videoHeight * s) / 2;
      const g = c.getContext("2d");
      g.clearRect(0, 0, cw, ch);
      g.lineWidth = 2; g.font = "600 11px system-ui, sans-serif";
      for (const tr of tracks) {
        if (tr.last !== t) continue;
        const [x, y, w, h] = tr.box, X = ox + x * s, Y = oy + y * s;
        g.strokeStyle = WARNA[tr.kelas]; g.strokeRect(X, Y, w * s, h * s);
        const teks = `${LABEL[tr.kelas]}${tr.kmj != null && tr.kmj > 3 ? " · ~" + Math.round(tr.kmj) + " km/j" : ""}`;
        const tw = g.measureText(teks).width + 8;
        g.fillStyle = WARNA[tr.kelas]; g.fillRect(X, Math.max(0, Y - 16), tw, 16);
        g.fillStyle = "#0b1520"; g.fillText(teks, X + 4, Math.max(12, Y - 4));
      }
    }

    function kepadatan(n, kec) {
      if ((n >= 12 && (kec == null || kec < 15)) || (n >= 5 && kec != null && kec < 10)) return ["Macet", "--awas"];
      if (n >= 8 || (n >= 4 && kec != null && kec < 25)) return ["Padat", "--siaga"];
      if (n >= 3) return ["Ramai lancar", "--waspada"];
      return ["Lancar", "--normal"];
    }
    function tampil(layar, t) {
      for (const k of ["motor", "mobil", "bus", "truk"]) $("ll-n-" + k).textContent = layar ? `${fmt(hitung[k])} (${layar[k] || 0})` : "–";
      if (!layar) { $("ll-n-kec").textContent = "–"; $("ll-n-pdt").textContent = "–"; $("ll-n-pdt").style.color = ""; return; }
      const cepat = tracks.filter((tr) => tr.kmj != null && t - tr.last < 1).map((tr) => tr.kmj).sort((a, b) => a - b);
      const kec = cepat.length ? cepat[Math.floor(cepat.length / 2)] : null; // median
      const n = Object.values(layar).reduce((a, b) => a + b, 0);
      const [p, w] = kepadatan(n, kec);
      $("ll-n-kec").textContent = kec == null ? "–" : `~${fmt(kec)} km/jam`;
      $("ll-n-pdt").textContent = p; $("ll-n-pdt").style.color = css(w);
      const menit = Math.max(1 / 60, (t - mulaiT) / 60), total = Object.values(hitung).reduce((a, b) => a + b, 0);
      status(`Menganalisis · ${n} kendaraan di layar · ${fmt(total)} terhitung (${fmt(total / menit, 1)}/menit)`, "on");
    }

    async function loop(id) {
      const v = $("ll-v");
      while (id === sesi && aktif) {
        if (v.paused || v.readyState < 2 || document.hidden || $("p-lalu-lintas").hidden) { await new Promise((r) => setTimeout(r, 500)); continue; }
        const t = performance.now() / 1000;
        if (!mulaiT) mulaiT = t;
        let pred;
        try {
          pred = await model.detect(v, 40, 0.35);
        } catch (e) {
          if (id !== sesi) return;
          const lintas = /cross-origin|SecurityError|tainted/i.test(String(e?.message || e) + e?.name);
          status(lintas ? "Analisis tidak bisa dijalankan untuk kamera ini: server CCTV tidak mengizinkan gambarnya dibaca situs lain." : "Analisis berhenti: " + (e?.message || e), "err");
          jalan = false; return;
        }
        if (id !== sesi) return;
        const dets = pred.filter((p) => KELAS[p.class]).map((p) => ({ ...p, kelas: KELAS[p.class] }));
        lacak(dets, t);
        const layar = {}; for (const tr of tracks) if (tr.last === t) layar[tr.kelas] = (layar[tr.kelas] || 0) + 1;
        gambar(t);
        tampil(layar, t);
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    async function mulai() {
      if (!aktif || jalan) return;
      jalan = true;
      const id = sesi;
      try { await muatModel(); } catch (e) { status("Model AI tidak dapat dimuat (" + (e.message || e) + ").", "err"); jalan = false; return; }
      if (id !== sesi) return;
      status("Menganalisis…", "on");
      loop(id);
    }

    $("ll-ai-tgl").onclick = () => {
      aktif = !aktif;
      $("ll-ai-tgl").setAttribute("aria-pressed", String(aktif)); $("ll-ai-tgl").textContent = aktif ? "Aktif" : "Nonaktif";
      if (!aktif) { sesi++; jalan = false; bersihkan(); status("Analisis dimatikan."); }
      else if (!$("ll-v").paused && $("ll-v").readyState >= 2) { sesi++; mulai(); } else status("Putar salah satu CCTV untuk mulai menganalisis.");
    };
    reset();
    return { mulai, reset, status };
  })();

  // ------------------------------------------------------------------ init
  function aktifkan() {
    if (!siap) { siap = true; load(); setInterval(() => !$("p-lalu-lintas").hidden && load(), 120e3); }
    requestAnimationFrame(() => map?.invalidateSize());
  }
  window.addEventListener("tab-tampil", (e) => {
    if (e.detail === "lalu-lintas") aktifkan();
    else if (pilihan) { berhenti(); overlay("Klik salah satu titik di peta atau di daftar untuk memutar CCTV."); AI.status("Putar salah satu CCTV untuk mulai menganalisis."); }
  });
  if (location.hash === "#lalu-lintas") aktifkan();
})();
