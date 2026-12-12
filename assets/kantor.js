/* Kantor Tim Agent — kantor virtual top-down (canvas) untuk Aang dan 5 agent.
   Agent bergerak sesuai kejadian: di meja saat memantau, ke Pusat Pantau saat bidangnya ≥ Waspada,
   ke Ruang Rapat saat ada rapat; pengunjung bisa berjalan (WASD/panah, klik/ketuk lantai) dan menyapa (E).
   Data: /api/indeks, /api/gempa, /api/sim-agent (+ /api/aktivitas-agent lewat event "aktivitas" dari tim-laporan.js). */
(function () {
  "use strict";
  const { AGEN, LABEL, info, detail } = window.TimAgent;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const qs = new URLSearchParams(location.search);
  const SIM = qs.get("sim") ? `?sim=${encodeURIComponent(qs.get("sim"))}&simid=${encodeURIComponent(qs.get("simid") || "")}` : "";
  const RANK = { normal: 0, waspada: 1, siaga: 2, awas: 3 };
  const WARNA_ST = { normal: "#22c55e", waspada: "#eab308", siaga: "#f97316", awas: "#dc2626" };

  // ------------------------------------------------------------------ peta (satuan: petak)
  const C = 36, R = 20, T = 32, W = C * T, H = R * T;
  const blok = Array.from({ length: R }, () => new Array(C).fill(false));
  const tandai = (x, y, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) blok[j][i] = true; };
  for (let i = 0; i < C; i++) { blok[0][i] = blok[R - 1][i] = true; }
  for (let j = 0; j < R; j++) { blok[j][0] = blok[j][C - 1] = true; }
  for (let j = 1; j <= 8; j++) { blok[j][12] = blok[j][23] = true; }
  const PINTU = [5, 6, 17, 18, 28, 29];
  for (let i = 0; i < C; i++) if (!PINTU.includes(i)) blok[9][i] = true;

  const PERABOT = [
    { t: "mejaRapat", x: 3, y: 4, w: 6, h: 2 }, { t: "tanaman", x: 1, y: 1 }, { t: "tanaman", x: 10, y: 7 },
    { t: "rak", x: 13, y: 1, w: 3, h: 1 }, { t: "mejaAang", x: 16, y: 4, w: 4, h: 1 }, { t: "tanaman", x: 21, y: 1 }, { t: "tanaman", x: 13, y: 7 },
    { t: "konsol", x: 24, y: 2, w: 10, h: 1 },
    { t: "dapur", x: 30, y: 11, w: 5, h: 1 }, { t: "galon", x: 29, y: 11 }, { t: "mejaKopi", x: 31, y: 15, w: 2, h: 1 }, { t: "tanaman", x: 34, y: 18 },
    { t: "sofa", x: 1, y: 14, w: 1, h: 3 }, { t: "tanaman", x: 1, y: 11 }, { t: "tanaman", x: 27, y: 18 },
  ];
  const URUT_MEJA = ["banyu", "semilir", "geni", "sinar", "lindu"];
  const MEJA = {};
  URUT_MEJA.forEach((id, i) => { const x = 4 + 5 * i; MEJA[id] = { x, y: 12, w: 2, h: 1 }; PERABOT.push({ t: "meja", id, x, y: 12, w: 2, h: 1 }); });
  PERABOT.forEach((p) => tandai(p.x, p.y, p.w || 1, p.h || 1));

  const KUNCI = { banyu: "banjir", semilir: "udara", geni: "titikApi", sinar: "cuacaEkstrem", lindu: "gempa" };
  const LAYAR = {};   // layar Pusat Pantau per agent (di atas konsol)
  URUT_MEJA.forEach((id, i) => { LAYAR[id] = { x: 24 + 2 * i, y: 1, w: 2, h: 1 }; });
  const TEMPAT = {
    duduk: { koordinator: [18, 3.55], banyu: [5, 13.45], semilir: [10, 13.45], geni: [15, 13.45], sinar: [20, 13.45], lindu: [25, 13.45] },
    pantau: { koordinator: [29, 4.4], banyu: [25, 3.55], semilir: [27, 3.55], geni: [29, 3.55], sinar: [31, 3.55], lindu: [33, 3.55] },
    rapat: { koordinator: [2.45, 5], banyu: [4.5, 3.45], semilir: [7.5, 3.45], geni: [4.5, 6.55], sinar: [7.5, 6.55], lindu: [9.55, 5] },
    dapur: [[30.5, 12.5], [32.5, 12.6], [33.6, 14.6], [30.4, 15.5]],
  };
  const RUANG = [
    { id: "rapat", nama: "RUANG RAPAT", x: 1, y: 1, w: 11, h: 8, lantai: "#e8dcc7" },
    { id: "aang", nama: "RUANG KOORDINATOR", x: 13, y: 1, w: 10, h: 8, lantai: "#dfe7ef" },
    { id: "pantau", nama: "PUSAT PANTAU", x: 24, y: 1, w: 11, h: 8, lantai: "#d4dde8" },
    { id: "kerja", nama: "RUANG KERJA TIM", x: 1, y: 10, w: 27, h: 9, lantai: "#eef0f3" },
    { id: "dapur", nama: "PANTRY", x: 28, y: 10, w: 7, h: 9, lantai: "#f3e9dc" },
  ];

  // ------------------------------------------------------------------ jalur (BFS 8 arah tanpa memotong sudut)
  const bebas = (x, y) => x >= 0 && y >= 0 && x < C && y < R && !blok[y][x];
  function petakTerdekat(x, y) {
    if (bebas(x, y)) return [x, y];
    for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (bebas(x + dx, y + dy)) return [x + dx, y + dy];
    return [x, y];
  }
  function jalur(dari, ke) {
    const [sx, sy] = petakTerdekat(Math.floor(dari[0]), Math.floor(dari[1]));
    const [gx, gy] = petakTerdekat(Math.floor(ke[0]), Math.floor(ke[1]));
    const asal = new Map([[sy * C + sx, -1]]), antri = [[sx, sy]];
    const arah = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (antri.length) {
      const [x, y] = antri.shift();
      if (x === gx && y === gy) break;
      for (const [dx, dy] of arah) {
        const nx = x + dx, ny = y + dy, k = ny * C + nx;
        if (!bebas(nx, ny) || asal.has(k)) continue;
        if (dx && dy && (!bebas(x + dx, y) || !bebas(x, y + dy))) continue;
        asal.set(k, y * C + x); antri.push([nx, ny]);
      }
    }
    if (!asal.has(gy * C + gx)) return [ke];
    const titik = [];
    for (let k = gy * C + gx; k !== -1; k = asal.get(k)) titik.unshift([(k % C) + 0.5, Math.floor(k / C) + 0.5]);
    titik.shift();
    titik.push(ke);
    return titik;
  }

  // ------------------------------------------------------------------ tokoh
  const GAYA = {
    koordinator: { badan: "#1e3a8a", aksen: "#22c55e", rambut: "#1f2937", topi: null, ikon: "🧭", headset: true },
    banyu: { badan: "#2563eb", aksen: "#facc15", rambut: "#1e3a8a", topi: "#1d4ed8", ikon: "🌊" },
    semilir: { badan: "#0d9488", aksen: "#f8fafc", rambut: "#713f12", topi: null, ikon: "🌫️", masker: true },
    geni: { badan: "#ea580c", aksen: "#facc15", rambut: "#111827", topi: "#dc2626", ikon: "🔥" },
    sinar: { badan: "#ca8a04", aksen: "#fef08a", rambut: "#78350f", topi: "#a16207", ikon: "⛈️", topiLebar: true },
    lindu: { badan: "#65a30d", aksen: "#facc15", rambut: "#292524", topi: "#f59e0b", ikon: "🌐" },
  };
  const NAMA = Object.fromEntries(AGEN.map((a) => [a.id, a.nama]));
  const BIDANG = Object.fromEntries(AGEN.map((a) => [a.id, a.bidang]));
  const tokoh = AGEN.map((a, i) => {
    const [x, y] = TEMPAT.duduk[a.id];
    return { id: a.id, x, y, tuju: null, jalan: [], tunggu: 2 + i * 0.7, mode: "duduk", hadap: -1, langkah: 0, balon: null, sapa: 0 };
  });
  const pengunjung = { x: 2.5, y: 17.5, jalan: [], hadap: 1, langkah: 0, target: null };

  // ------------------------------------------------------------------ status dunia
  let INFO = Object.fromEntries(AGEN.map((a) => [a.id, { s: "normal", teks: "Memuat data…", rows: [] }]));
  let BOT = null, BOTS = {}, SA = {}, AKT = null, INDEKS = {};
  let rapat = null;              // { topik, peserta[], sampai, naskah[], mulai }
  let pilihan = null, sorot = null, waktu = 0;

  const dekat = (a, b, r) => Math.hypot(a.x - b[0], a.y - b[1]) < r;
  function pergi(tk, ke, mode) {
    tk.jalan = jalur([tk.x, tk.y], ke); tk.tuju = ke; tk.mode = mode;
  }
  function bicara(tk, teks, detik = 5) { tk.balon = { teks, sampai: waktu + detik }; }

  function putuskan(tk) {
    const id = tk.id, st = INFO[id]?.s || "normal";
    if (rapat && rapat.peserta.includes(id)) { if (!dekat(tk, TEMPAT.rapat[id], 0.15)) pergi(tk, TEMPAT.rapat[id], "rapat"); tk.tunggu = 2; return; }
    if (id === "koordinator") {
      const ramai = URUT_MEJA.filter((a) => RANK[INFO[a]?.s] > 0);
      const r = Math.random();
      if (ramai.length && r < 0.45) { pergi(tk, TEMPAT.pantau.koordinator, "pantau"); tk.tunggu = 7; return; }
      if (r < 0.7) {                      // keliling cek tim
        const a = ramai.length ? ramai[Math.floor(Math.random() * ramai.length)] : URUT_MEJA[Math.floor(Math.random() * 5)];
        const [x, y] = TEMPAT.duduk[a]; pergi(tk, [x + 1.1, y + 0.2], "cek:" + a); tk.tunggu = 5; return;
      }
      pergi(tk, TEMPAT.duduk.koordinator, "duduk"); tk.tunggu = 10 + Math.random() * 8; return;
    }
    if (RANK[st] > 0) {
      if (tk.mode !== "pantau" || Math.random() < 0.3) { pergi(tk, tk.mode === "pantau" ? TEMPAT.duduk[id] : TEMPAT.pantau[id], tk.mode === "pantau" ? "duduk" : "pantau"); }
      tk.tunggu = tk.mode === "pantau" ? 7 + Math.random() * 4 : 9 + Math.random() * 6; return;
    }
    const r = Math.random();
    if (r < 0.15) { pergi(tk, TEMPAT.dapur[Math.floor(Math.random() * TEMPAT.dapur.length)], "dapur"); tk.tunggu = 6 + Math.random() * 4; return; }
    if (r < 0.25) {
      const lain = URUT_MEJA.filter((a) => a !== id)[Math.floor(Math.random() * 4)];
      const [x, y] = TEMPAT.duduk[lain]; pergi(tk, [x - 1.1, y + 0.3], "ngobrol:" + lain); tk.tunggu = 5; return;
    }
    pergi(tk, TEMPAT.duduk[id], "duduk"); tk.tunggu = 12 + Math.random() * 12;
  }

  function sampai(tk) {
    const id = tk.id, st = INFO[id];
    if (tk.mode === "pantau" && id !== "koordinator") bicara(tk, `${LABEL[st.s]}: ${st.teks}`, 6);
    else if (tk.mode === "pantau") {
      const ramai = URUT_MEJA.filter((a) => RANK[INFO[a]?.s] > 0).map((a) => NAMA[a]);
      bicara(tk, ramai.length ? `Pantau terus, ${ramai.join(" & ")}.` : "Semua layar hijau.", 5);
    } else if (tk.mode === "dapur") bicara(tk, ["☕ Ngopi sebentar…", "🍵 Isi tenaga dulu", "☕ Tetap siaga ya"][Math.floor(Math.random() * 3)], 4);
    else if (tk.mode.startsWith("cek:")) {
      const a = tk.mode.slice(4), s = INFO[a]?.s;
      bicara(tk, RANK[s] > 0 ? `${NAMA[a]}, update ${LABEL[s].toLowerCase()} terbaru?` : `Aman, ${NAMA[a]}?`, 4);
      const t2 = tokoh.find((x) => x.id === a);
      if (t2 && dekat(t2, TEMPAT.duduk[a], 0.3)) setTimeout(() => bicara(t2, RANK[s] > 0 ? INFO[a].teks : "Aman terkendali 👍", 5), 1500);
    } else if (tk.mode.startsWith("ngobrol:")) bicara(tk, ["Gimana datamu?", "Sudah cek sensor?", "Kopi?"][Math.floor(Math.random() * 3)], 3.5);
  }

  // ------------------------------------------------------------------ rapat
  function mulaiRapat(topik, peserta, naskah, detik) {
    const ikut = ["koordinator", ...peserta.filter((p) => p !== "koordinator" && TEMPAT.rapat[p])];
    rapat = { topik, peserta: ikut, sampai: waktu + detik, naskah: naskah || [], mulai: waktu, langkah: 0 };
    tokoh.filter((t) => ikut.includes(t.id)).forEach((t) => { pergi(t, TEMPAT.rapat[t.id], "rapat"); t.tunggu = 2; });
    tandaRapat();
  }
  function selesaiRapat() {
    rapat = null; tandaRapat();
    tokoh.forEach((t) => { if (t.mode === "rapat") { t.tunggu = 0.5 + Math.random() * 2; t.mode = "bebas"; } });
  }
  function tandaRapat() {
    const b = $("kRapat");
    if (!b) return;
    b.hidden = !rapat;
    if (rapat) b.innerHTML = `🗣️ Rapat: <b>${esc(rapat.topik)}</b>`;
  }
  function putarUlang(k) {
    const peserta = (k.peserta || []).filter((p) => TEMPAT.rapat[p]);
    const naskah = [{ id: "koordinator", teks: `Baik, tim — kita bahas ${k.judul}.` }];
    peserta.forEach((p) => naskah.push({ id: p, teks: INFO[p]?.teks || "Melaporkan kondisi bidang saya." }));
    if (k.kesimpulan) naskah.push({ id: "koordinator", teks: k.kesimpulan.length > 180 ? k.kesimpulan.slice(0, 177) + "…" : k.kesimpulan, lama: 9 });
    mulaiRapat(k.judul, peserta, naskah, 12 + naskah.length * 6);
    tutupPanel();
  }
  function jalankanNaskah() {
    if (!rapat || !rapat.naskah.length) return;
    const duduk = rapat.peserta.every((id) => { const t = tokoh.find((x) => x.id === id); return !t.jalan.length; });
    if (!duduk && waktu - rapat.mulai < 14) return;
    if (rapat.jeda && waktu < rapat.jeda) return;
    const n = rapat.naskah[rapat.langkah];
    if (!n) { if (!rapat.akhir) rapat.akhir = waktu + 4; if (waktu > rapat.akhir) selesaiRapat(); return; }
    const t = tokoh.find((x) => x.id === n.id);
    const lama = n.lama || Math.min(7, 3 + n.teks.length / 40);
    bicara(t, n.teks, lama);
    rapat.jeda = waktu + lama + 0.4; rapat.langkah++;
  }

  // ------------------------------------------------------------------ gambar
  const kanvas = $("kKanvas"), ctx = kanvas.getContext("2d");
  const latar = document.createElement("canvas");
  let skala = 1, dpr = 1;

  function bulat(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function gambarLatar() {
    const f = 2; latar.width = W * f; latar.height = H * f;
    const c = latar.getContext("2d"); c.scale(f, f);
    c.fillStyle = "#334155"; c.fillRect(0, 0, W, H);
    for (const r of RUANG) {             // lantai + motif
      c.fillStyle = r.lantai; c.fillRect(r.x * T, r.y * T, r.w * T, r.h * T);
      c.strokeStyle = "rgba(15,23,42,.05)"; c.lineWidth = 1;
      for (let i = r.x; i <= r.x + r.w; i++) { c.beginPath(); c.moveTo(i * T, r.y * T); c.lineTo(i * T, (r.y + r.h) * T); c.stroke(); }
      for (let j = r.y; j <= r.y + r.h; j++) { c.beginPath(); c.moveTo(r.x * T, j * T); c.lineTo((r.x + r.w) * T, j * T); c.stroke(); }
    }
    PINTU.forEach((i) => { c.fillStyle = "#e2e8f0"; c.fillRect(i * T, 9 * T, T, T); });
    c.fillStyle = "#cbd5e1"; c.fillRect(2 * T, (R - 1) * T, 2 * T, T);                  // pintu masuk
    c.fillStyle = "rgba(37,99,235,.10)"; bulat(c, 3 * T, 15 * T, 22 * T, 3 * T, 18); c.fill();   // karpet
    c.fillStyle = "rgba(180,83,9,.10)"; bulat(c, 1.5 * T, 2.5 * T, 9 * T, 5 * T, 16); c.fill();
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {            // dinding
      if (!blok[j][i] || PERABOT.some((p) => i >= p.x && i < p.x + (p.w || 1) && j >= p.y && j < p.y + (p.h || 1))) continue;
      c.fillStyle = "#475569"; c.fillRect(i * T, j * T, T, T);
      c.fillStyle = "#64748b"; c.fillRect(i * T, j * T, T, 6);
    }
    c.fillStyle = "#bae6fd"; [14, 15, 19, 20].forEach((i) => c.fillRect(i * T + 4, 2, T - 8, 8));   // jendela
    [2, 3, 7, 8].forEach((i) => c.fillRect(i * T + 4, 2, T - 8, 8));
    for (const p of PERABOT) {
      const x = p.x * T, y = p.y * T, w = (p.w || 1) * T, h = (p.h || 1) * T;
      if (p.t === "mejaRapat") {
        c.fillStyle = "#92400e"; bulat(c, x + 2, y + 2, w - 4, h - 4, 14); c.fill();
        c.fillStyle = "#b45309"; bulat(c, x + 6, y + 6, w - 12, h - 12, 10); c.fill();
        c.fillStyle = "#fef3c7"; [1, 3, 5].forEach((k) => c.fillRect(x + k * T - 6, y + 12, 12, 9));
      } else if (p.t === "tanaman") {
        c.fillStyle = "#a16207"; bulat(c, x + 9, y + 18, 14, 12, 3); c.fill();
        c.fillStyle = "#15803d"; [[16, 12, 10], [10, 16, 7], [22, 16, 7]].forEach(([a, b, r]) => { c.beginPath(); c.arc(x + a, y + b, r, 0, 7); c.fill(); });
      } else if (p.t === "rak") {
        c.fillStyle = "#78350f"; c.fillRect(x, y + 2, w, h - 4);
        ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#a855f7", "#f97316", "#0ea5e9", "#84cc16"].forEach((k, i) => { c.fillStyle = k; c.fillRect(x + 5 + i * 11, y + 6, 8, h - 14); });
      } else if (p.t === "mejaAang" || p.t === "meja") {
        c.fillStyle = "#a8a29e"; bulat(c, x + 2, y + 4, w - 4, h - 6, 5); c.fill();
        c.fillStyle = "#d6d3d1"; bulat(c, x + 4, y + 5, w - 8, h - 10, 4); c.fill();
        c.fillStyle = "#57534e"; c.fillRect(x + w / 2 - 14, y + 20, 28, 5);                // keyboard
      } else if (p.t === "konsol") {
        c.fillStyle = "#1e293b"; bulat(c, x, y + 4, w, h - 6, 6); c.fill();
        c.fillStyle = "#334155"; for (let k = 0; k < 10; k++) c.fillRect(x + 6 + k * T, y + 14, T - 12, 6);
      } else if (p.t === "dapur") {
        c.fillStyle = "#e7e5e4"; c.fillRect(x, y, w, h); c.fillStyle = "#a8a29e"; c.fillRect(x, y + h - 6, w, 6);
        c.fillStyle = "#1f2937"; bulat(c, x + 8, y + 4, 18, 20, 3); c.fill(); c.fillStyle = "#ef4444"; c.fillRect(x + 12, y + 8, 4, 4);
        c.fillStyle = "#94a3b8"; c.beginPath(); c.arc(x + 70, y + 16, 9, 0, 7); c.fill();
      } else if (p.t === "galon") {
        c.fillStyle = "#e2e8f0"; c.fillRect(x + 8, y + 12, 16, 18); c.fillStyle = "#38bdf8"; c.beginPath(); c.arc(x + 16, y + 10, 8, 0, 7); c.fill();
      } else if (p.t === "mejaKopi") {
        c.fillStyle = "#b45309"; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2 - 4, h / 2 - 2, 0, 0, 7); c.fill();
      } else if (p.t === "sofa") {
        c.fillStyle = "#7c3aed"; bulat(c, x + 4, y + 2, w - 6, h - 4, 8); c.fill(); c.fillStyle = "#8b5cf6"; bulat(c, x + 10, y + 6, w - 14, h - 12, 6); c.fill();
      }
    }
    c.fillStyle = "#0f172a"; bulat(c, 3 * T + 6, 2, 6 * T - 12, 22, 4); c.fill();          // layar presentasi rapat
    c.font = "700 11px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    for (const r of RUANG) { c.fillStyle = "rgba(15,23,42,.30)"; c.fillText(r.nama, (r.x + r.w / 2) * T, (r.y + r.h - 0.45) * T); }
    c.fillStyle = "rgba(15,23,42,.30)"; c.fillText("LOBI ⇣ MASUK", 3 * T, (R - 1.5) * T);
  }

  function ukur() {
    const kotak = kanvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    kanvas.width = Math.round(kotak.width * dpr); kanvas.height = Math.round(kotak.height * dpr);
    skala = kotak.width / W;
  }

  function gambarOrang(x, y, id, langkah, hadap, sorotan) {
    const g = GAYA[id] || { badan: "#475569", aksen: "#e2e8f0", rambut: "#1f2937" };
    const ayun = Math.sin(langkah * 9) * 3;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = "rgba(15,23,42,.22)"; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4.5, 0, 0, 7); ctx.fill();
    if (sorotan) { ctx.strokeStyle = "#0ea5e9"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(0, 13, 15, 6, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = "#1f2937"; ctx.fillRect(-6, 5 + ayun * 0.5, 4, 8); ctx.fillRect(2, 5 - ayun * 0.5, 4, 8);   // kaki
    if (id === "banyu") { ctx.fillStyle = "#facc15"; ctx.fillRect(-7, 11 + ayun * 0.5, 6, 3); ctx.fillRect(1, 11 - ayun * 0.5, 6, 3); }
    ctx.fillStyle = g.badan; bulat(ctx, -9, -8, 18, 16, 6); ctx.fill();                // badan
    ctx.fillStyle = g.aksen; ctx.fillRect(-9, -1, 18, 2.5);
    ctx.fillStyle = g.badan; ctx.fillRect(-12, -6 - ayun * 0.4, 4, 10); ctx.fillRect(8, -6 + ayun * 0.4, 4, 10);   // lengan
    ctx.fillStyle = "#f1c27d"; ctx.beginPath(); ctx.arc(0, -15, 8, 0, 7); ctx.fill();    // kepala
    ctx.fillStyle = g.rambut; ctx.beginPath(); ctx.arc(0, -17, 8, Math.PI, 0); ctx.fill();
    if (g.topi) {
      ctx.fillStyle = g.topi;
      if (g.topiLebar) { ctx.beginPath(); ctx.ellipse(0, -19, 13, 4, 0, 0, 7); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, -19, 8.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-9, -20, 18, 3);
    }
    if (g.masker) { ctx.fillStyle = "#f8fafc"; bulat(ctx, -5, -14, 10, 5, 2); ctx.fill(); }
    if (g.headset) { ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -17, 9, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); ctx.fillStyle = "#0f172a"; ctx.fillRect(-10, -17, 3, 5); ctx.fillRect(7, -17, 3, 5); }
    if (hadap >= 0) { ctx.fillStyle = "#1f2937"; ctx.fillRect(-4, -15, 2, 2); ctx.fillRect(2, -15, 2, 2); }   // mata (menghadap bawah)
    ctx.restore();
  }

  function balon(x, y, teks, warna) {
    ctx.font = "600 11px system-ui, sans-serif";
    const maks = 190, kata = teks.split(" "), baris = [];
    let b = "";
    for (const k of kata) { const coba = b ? b + " " + k : k; if (ctx.measureText(coba).width > maks && b) { baris.push(b); b = k; } else b = coba; }
    if (b) baris.push(b);
    const tampil = baris.slice(0, 4); if (baris.length > 4) tampil[3] = tampil[3].replace(/.{0,2}$/, "…");
    const w = Math.min(maks, Math.max(...tampil.map((s) => ctx.measureText(s).width))) + 16, h = tampil.length * 14 + 10;
    let bx = Math.max(4, Math.min(W - w - 4, x - w / 2)), by = Math.max(4, y - h - 30);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = warna || "#cbd5e1"; ctx.lineWidth = 1.5;
    bulat(ctx, bx, by, w, h, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 5, by + h); ctx.lineTo(x, by + h + 7); ctx.lineTo(x + 5, by + h); ctx.fill();
    ctx.fillStyle = "#0f172a"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    tampil.forEach((s, i) => ctx.fillText(s, bx + 8, by + 6 + i * 14));
  }

  function gambar() {
    ctx.setTransform(dpr * skala, 0, 0, dpr * skala, 0, 0);
    ctx.drawImage(latar, 0, 0, W, H);
    const kedip = (Math.sin(waktu * 5) + 1) / 2;
    // layar Pusat Pantau + monitor meja
    URUT_MEJA.forEach((id) => {
      const s = INFO[id]?.s || "normal", L = LAYAR[id], M = MEJA[id], warna = WARNA_ST[s];
      ctx.fillStyle = "#0f172a"; bulat(ctx, L.x * T + 3, L.y * T + 2, L.w * T - 6, L.h * T - 4, 4); ctx.fill();
      ctx.globalAlpha = RANK[s] > 1 ? 0.55 + 0.45 * kedip : 0.9; ctx.fillStyle = warna;
      bulat(ctx, L.x * T + 6, L.y * T + 5, L.w * T - 12, L.h * T - 10, 3); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = "#0f172a"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const teksLayar = `${GAYA[id].ikon} ${LABEL[s].toUpperCase()}`;
      let fs = 9; ctx.font = `700 ${fs}px system-ui, sans-serif`;
      while (fs > 6 && ctx.measureText(teksLayar).width > L.w * T - 14) { fs -= 0.5; ctx.font = `700 ${fs}px system-ui, sans-serif`; }
      ctx.fillText(teksLayar, (L.x + L.w / 2) * T, (L.y + 0.5) * T);
      ctx.fillStyle = "#0f172a"; bulat(ctx, M.x * T + 20, M.y * T + 2, 24, 15, 2); ctx.fill();
      ctx.fillStyle = warna; ctx.globalAlpha = RANK[s] > 1 ? 0.5 + 0.5 * kedip : 1; ctx.fillRect(M.x * T + 22, M.y * T + 4, 20, 11); ctx.globalAlpha = 1;
      ctx.font = "600 9px system-ui, sans-serif"; ctx.fillStyle = "#475569"; ctx.fillText(NAMA[id], (M.x + 1) * T, (M.y + 1) * T + 26);
    });
    // layar rapat
    ctx.font = "600 10px system-ui, sans-serif"; ctx.fillStyle = rapat ? "#fde68a" : "#64748b"; ctx.textAlign = "center";
    ctx.fillText(rapat ? `● ${rapat.topik}`.slice(0, 44) : "ruang rapat · klik untuk riwayat", 6 * T, 13);
    // sorotan objek
    if (sorot && sorot.kotak) { const k = sorot.kotak; ctx.strokeStyle = "#0ea5e9"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); bulat(ctx, k[0] * T, k[1] * T, k[2] * T, k[3] * T, 6); ctx.stroke(); ctx.setLineDash([]); }
    // tokoh (urut y supaya tumpukan benar)
    const semua = [...tokoh.map((t) => ({ ...t, agen: true })), { ...pengunjung, id: "kamu" }].sort((a, b) => a.y - b.y);
    for (const t of semua) {
      const x = t.x * T, y = t.y * T;
      if (t.id === "kamu") {
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = "rgba(15,23,42,.22)"; ctx.beginPath(); ctx.ellipse(0, 13, 11, 4.5, 0, 0, 7); ctx.fill();
        const ay = Math.sin(t.langkah * 9) * 3;
        ctx.fillStyle = "#334155"; ctx.fillRect(-6, 5 + ay * 0.5, 4, 8); ctx.fillRect(2, 5 - ay * 0.5, 4, 8);
        ctx.fillStyle = "#e11d48"; bulat(ctx, -9, -8, 18, 16, 6); ctx.fill();
        ctx.fillStyle = "#c68642"; ctx.beginPath(); ctx.arc(0, -15, 8, 0, 7); ctx.fill();
        ctx.fillStyle = "#111827"; ctx.beginPath(); ctx.arc(0, -17, 8, Math.PI, 0); ctx.fill();
        ctx.restore();
        ctx.font = "700 10px system-ui, sans-serif"; ctx.fillStyle = "#e11d48"; ctx.textAlign = "center"; ctx.fillText("Kamu", x, y + 26);
        continue;
      }
      const st = INFO[t.id]?.s || "normal";
      gambarOrang(x, y, t.id, t.langkah, t.hadap, (sorot && sorot.id === t.id) || pilihan === t.id);
      ctx.font = "700 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const label = NAMA[t.id], lw = ctx.measureText(label).width + 16;
      ctx.fillStyle = "rgba(255,255,255,.92)"; bulat(ctx, x - lw / 2, y + 18, lw, 14, 7); ctx.fill();
      ctx.fillStyle = WARNA_ST[st]; ctx.beginPath(); ctx.arc(x - lw / 2 + 7, y + 25, 3, 0, 7); ctx.fill();
      ctx.fillStyle = "#0f172a"; ctx.fillText(label, x + 3, y + 25.5);
    }
    for (const t of tokoh) if (t.balon && t.balon.sampai > waktu) balon(t.x * T, t.y * T, t.balon.teks, WARNA_ST[INFO[t.id]?.s]);
    // ajakan menyapa
    const dekatKu = tokohDekat();
    if (dekatKu) balon(pengunjung.x * T, pengunjung.y * T - 8, `Tekan E / ketuk ${NAMA[dekatKu.id]} untuk menyapa`, "#e11d48");
    if (sorot && sorot.label && !dekatKu) {
      ctx.font = "600 11px system-ui, sans-serif";
      const w = ctx.measureText(sorot.label).width + 14, [mx, my] = sorot.di;
      const bx = Math.min(W - w - 4, mx + 12), by = Math.max(4, my - 26);
      ctx.fillStyle = "rgba(15,23,42,.88)"; bulat(ctx, bx, by, w, 20, 6); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(sorot.label, bx + 7, by + 10);
    }
  }

  // ------------------------------------------------------------------ gerak
  function gerak(obj, dt, laju) {
    if (!obj.jalan.length) return true;
    const [tx, ty] = obj.jalan[0], dx = tx - obj.x, dy = ty - obj.y, d = Math.hypot(dx, dy), s = laju * dt;
    if (Math.abs(dx) > 0.01) obj.hadap = dx > 0 ? 1 : -1;
    obj.langkah += dt;
    if (d <= s) { obj.x = tx; obj.y = ty; obj.jalan.shift(); return !obj.jalan.length; }
    obj.x += (dx / d) * s; obj.y += (dy / d) * s; return false;
  }
  const tombol = new Set();
  function gerakPengunjung(dt) {
    let vx = 0, vy = 0;
    if (tombol.has("arrowleft") || tombol.has("a")) vx -= 1;
    if (tombol.has("arrowright") || tombol.has("d")) vx += 1;
    if (tombol.has("arrowup") || tombol.has("w")) vy -= 1;
    if (tombol.has("arrowdown") || tombol.has("s")) vy += 1;
    if (vx || vy) {
      pengunjung.jalan = []; pengunjung.target = null;
      const n = Math.hypot(vx, vy), s = 4.2 * dt, r = 0.28;
      const coba = (x, y) => bebas(Math.floor(x - r), Math.floor(y)) && bebas(Math.floor(x + r), Math.floor(y)) && bebas(Math.floor(x), Math.floor(y + r)) && bebas(Math.floor(x), Math.floor(y - r));
      const nx = pengunjung.x + (vx / n) * s, ny = pengunjung.y + (vy / n) * s;
      if (coba(nx, pengunjung.y)) pengunjung.x = nx;
      if (coba(pengunjung.x, ny)) pengunjung.y = ny;
      pengunjung.langkah += dt;
      return;
    }
    if (gerak(pengunjung, dt, 4.2) && pengunjung.target) { const t = pengunjung.target; pengunjung.target = null; t(); }
  }
  function tokohDekat() {
    let best = null, jarak = 1.35;
    for (const t of tokoh) { const d = Math.hypot(t.x - pengunjung.x, t.y - pengunjung.y); if (d < jarak) { jarak = d; best = t; } }
    return best;
  }

  let lalu = performance.now();
  function putar(now) {
    const dt = Math.min(0.05, (now - lalu) / 1000); lalu = now; waktu += dt;
    for (const t of tokoh) {
      if (t.sapa > waktu) continue;                 // berhenti sebentar saat disapa
      const tiba = gerak(t, dt, 2.6);
      if (tiba && t.tuju) { t.tuju = null; sampai(t); }
      if (tiba) { t.tunggu -= dt; if (t.tunggu <= 0) putuskan(t); }
    }
    if (rapat && !rapat.naskah.length && waktu > rapat.sampai) selesaiRapat();
    if (rapat && rapat.naskah.length) jalankanNaskah();
    gerakPengunjung(dt);
    gambar();
    if (!document.hidden) requestAnimationFrame(putar);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { lalu = performance.now(); requestAnimationFrame(putar); } });

  // ------------------------------------------------------------------ interaksi
  function titikPeta(ev) {
    const k = kanvas.getBoundingClientRect();
    return [(ev.clientX - k.left) / k.width * C, (ev.clientY - k.top) / k.height * R];
  }
  function apaDi(x, y) {
    for (const t of tokoh) if (Math.hypot(t.x - x, (t.y - 0.4) - y) < 0.7) return { id: t.id, jenis: "tokoh", label: `${NAMA[t.id]} · ${BIDANG[t.id]} — klik untuk detail` };
    for (const id of URUT_MEJA) {
      const M = MEJA[id], L = LAYAR[id];
      if (x >= M.x && x < M.x + 2 && y >= M.y - 0.2 && y < M.y + 1.2) return { id, jenis: "meja", kotak: [M.x, M.y, 2, 1], label: `Meja ${NAMA[id]} — status & tanya di Telegram` };
      if (x >= L.x && x < L.x + 2 && y >= 0.6 && y < 3) return { id, jenis: "layar", kotak: [L.x, 1, 2, 2], label: `Layar ${BIDANG[id]}: ${LABEL[INFO[id].s]}` };
    }
    if (x >= 16 && x < 20 && y >= 3.6 && y < 5) return { id: "koordinator", jenis: "meja", kotak: [16, 4, 4, 1], label: "Meja Aang — status terpadu" };
    if (x >= 1 && x < 12 && y >= 0.4 && y < 9) return { id: "rapat", jenis: "rapat", kotak: [1, 1, 11, 8], label: "Ruang Rapat — riwayat rapat & putar ulang" };
    return null;
  }
  function menuju(ke, lalu) {
    pengunjung.jalan = jalur([pengunjung.x, pengunjung.y], ke);
    pengunjung.target = lalu || null;
  }
  function sapa(t) {
    t.sapa = waktu + 4; t.jalan = t.jalan.length ? t.jalan : []; t.hadap = pengunjung.x > t.x ? 1 : -1;
    const st = INFO[t.id];
    bicara(t, t.id === "koordinator" ? `Halo! Saya Aang, koordinator. ${st.s === "normal" ? "Semua aman hari ini." : st.teks}` :
      `Halo! Saya ${NAMA[t.id]}, ${BIDANG[t.id].toLowerCase()}. ${st.s === "normal" ? "Kondisi aman." : LABEL[st.s] + " — " + st.teks}`, 6);
    bukaAgen(t.id);
  }
  kanvas.addEventListener("pointermove", (ev) => {
    const [x, y] = titikPeta(ev), s = apaDi(x, y);
    sorot = s ? { ...s, di: [x * T, y * T] } : null;
    kanvas.style.cursor = s ? "pointer" : "crosshair";
  });
  kanvas.addEventListener("pointerleave", () => { sorot = null; });
  kanvas.addEventListener("click", (ev) => {
    kanvas.focus({ preventScroll: true });
    const [x, y] = titikPeta(ev), s = apaDi(x, y);
    if (!s) { menuju([x, y]); return; }
    if (s.jenis === "tokoh") { const t = tokoh.find((k) => k.id === s.id); menuju([t.x + (pengunjung.x < t.x ? -0.9 : 0.9), t.y + 0.2], () => sapa(t)); bukaAgen(s.id); return; }
    if (s.jenis === "rapat") { menuju([6, 8.2]); bukaRapat(); return; }
    if (s.jenis === "layar") { menuju([LAYAR[s.id].x + 1, 4.3]); bukaAgen(s.id); return; }
    const M = s.id === "koordinator" ? { x: 16, y: 4, w: 4 } : MEJA[s.id];
    menuju([M.x + (M.w || 2) / 2, M.y + 1.6]); bukaAgen(s.id);
  });
  kanvas.addEventListener("keydown", (ev) => {
    const k = ev.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", "w", "a", "s", "d"].includes(k)) { tombol.add(k); ev.preventDefault(); }
    if (k === "e" || k === "enter") { const t = tokohDekat(); if (t) sapa(t); }
    if (k === "escape") tutupPanel();
  });
  kanvas.addEventListener("keyup", (ev) => tombol.delete(ev.key.toLowerCase()));
  kanvas.addEventListener("blur", () => tombol.clear());

  // ------------------------------------------------------------------ panel
  const panel = $("dDetail");
  function pasangTutup() {
    if (!panel.querySelector(".d-tutup")) panel.insertAdjacentHTML("afterbegin", `<button type="button" class="d-tutup" aria-label="Tutup">×</button>`);
    panel.querySelector(".d-tutup").onclick = tutupPanel;
  }
  function tutupPanel() { panel.hidden = true; pilihan = null; }
  function idAkt(id) { return id === "koordinator" ? "aang" : id; }
  function bukaAgen(id) {
    pilihan = id;
    detail(panel, id, INFO[id], BOT, NAMA[id], id !== "koordinator" ? BOTS[id] : null);
    const a = AKT?.agen?.find((x) => x.id === idAkt(id));
    if (a) {
      const p = a.peringatanTerakhir;
      panel.insertAdjacentHTML("beforeend", `<div class="k-akt"><h4>📊 Aktivitas 7 hari</h4>
        <div class="k-akt-angka"><span><b>${a.laporan}</b> laporan</span><span><b>${a.peringatan}</b> peringatan</span><span><b>${a.telat.total}</b> terlambat</span></div>
        <p class="muted">${esc(a.keadaan)}${p ? ` · peringatan terakhir: ${esc(p.judul)}` : ""}</p></div>`);
    }
    pasangTutup();
  }
  function bukaRapat() {
    pilihan = "rapat";
    const daftar = (AKT?.kejadian || []).filter((k) => k.jenis === "rapat" || k.jenis === "tanya").slice(0, 6);
    const bot = BOT;
    const linkRapat = bot ? `https://t.me/${encodeURIComponent(bot)}?text=${encodeURIComponent("/rapat kondisi hari ini")}` : null;
    panel.innerHTML = `<div class="tim-d-h"><span class="tim-d-ikon">🗣️</span><div><h3>Ruang Rapat</h3><span class="st ${rapat ? "siaga" : "normal"}">${rapat ? "Sedang rapat" : "Kosong"}</span></div></div>
      <p class="tim-d-teks">Rapat dipimpin Aang: tiap agent melapor dari bot Telegram masing-masing, lalu Aang menutup dengan kesimpulan.</p>
      ${linkRapat ? `<a class="tim-tg utama" href="${esc(linkRapat)}" target="_blank" rel="noopener">Minta Aang rapatkan kondisi hari ini</a>` : ""}
      <h4>Riwayat rapat & tanya-tim</h4>
      ${daftar.length ? `<ol class="k-rapat">${daftar.map((k, i) => `<li><div><b>${k.jenis === "rapat" ? "Rapat" : "Tanya-tim"}:</b> ${esc(k.judul)}${k.sim ? ' <span class="ll-tag">uji</span>' : ""}</div>
        <div class="muted">${new Date(k.t).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} WIB · ${(k.peserta || []).map((p) => NAMA[p] || p).join(", ")}</div>
        ${k.kesimpulan ? `<div class="k-kes">🧭 ${esc(k.kesimpulan)}</div>` : ""}
        <button type="button" class="k-putar" data-i="${i}">▶ Putar ulang di kantor</button></li>`).join("")}</ol>`
        : `<p class="muted">Belum ada rapat tercatat. Riwayat muncul setelah Aang mengirim laporan aktivitas dari VPS.</p>
           <button type="button" class="k-putar" data-demo="1">▶ Lihat contoh rapat</button>`}`;
    panel.hidden = false;
    panel.querySelectorAll(".k-putar").forEach((b) => b.onclick = () => {
      if (b.dataset.demo) putarUlang({ judul: "kondisi hari ini", peserta: URUT_MEJA, kesimpulan: "Terima kasih, tim. Pantau terus bidang yang berstatus Waspada; laporkan ke grup bila naik ke Siaga." });
      else putarUlang(daftar[+b.dataset.i]);
    });
    pasangTutup();
  }

  // ------------------------------------------------------------------ data
  async function ambil(path) {
    try { const r = await fetch(path, { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; }
    catch (e) { return { _error: String(e.message || e) }; }
  }
  async function muat() {
    const [indeks, gempa, sa] = await Promise.all([ambil("api/indeks" + SIM), ambil("api/gempa" + SIM), ambil("api/sim-agent")]);
    INDEKS = indeks; SA = sa || {};
    BOT = sa?.bot || null; BOTS = sa?.bots || {};
    INFO = info({ indeks, gempa });
    const sk = indeks.statusKabupaten || "normal";
    $("dStatus").textContent = indeks._error ? "data belum tersedia" : `Status kabupaten: ${LABEL[sk]}`;
    $("dStatus").className = `d-chip st ${indeks._error ? "" : sk}`;
    $("dWaktu").textContent = indeks.diperbarui ? `data ${new Date(indeks.diperbarui).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB` : "";
    const pita = $("dPita");
    if (sa?.aktif) { pita.hidden = false; pita.className = "d-pita uji"; pita.innerHTML = `🤖 Agent sedang diuji: <b>${esc(sa.nama)}</b> — pesan [SIMULASI] dikirim ke grup Telegram. Bukan kejadian nyata.`; }
    else if (SIM) { pita.hidden = false; pita.className = "d-pita sim"; pita.innerHTML = `🧪 Tampilan simulasi: <b>${esc(indeks.simulasi?.nama || qs.get("sim"))}</b> — data buatan, bukan kejadian nyata.`; }
    else pita.hidden = true;
    cekRapatOtomatis();
    $("kChips").innerHTML = AGEN.map((a) => `<button type="button" data-id="${a.id}"><i style="background:${WARNA_ST[INFO[a.id].s]}"></i>${a.ikon} ${esc(a.nama)}</button>`).join("")
      + `<button type="button" data-id="rapat">🗣️ Ruang rapat</button>`;
    $("kChips").querySelectorAll("button").forEach((b) => b.onclick = () => {
      if (b.dataset.id === "rapat") { menuju([6, 8.2]); bukaRapat(); return; }
      const t = tokoh.find((k) => k.id === b.dataset.id); menuju([t.x + 0.9, t.y + 0.2], () => sapa(t)); bukaAgen(t.id);
    });
    if (pilihan && pilihan !== "rapat") bukaAgen(pilihan);
  }
  function cekRapatOtomatis() {
    if (rapat && rapat.naskah.length) return;        // putar ulang sedang berjalan
    const terakhir = (AKT?.kejadian || []).find((k) => k.jenis === "rapat" || k.jenis === "tanya");
    const baru = terakhir && Date.now() - new Date(terakhir.t).getTime() < 15 * 60e3;
    if (SA?.aktif) {
      const peserta = URUT_MEJA.filter((a) => RANK[INFO[a]?.s] > 0);
      if (!rapat) mulaiRapat(`[SIMULASI] ${SA.nama || "uji agent"}`, peserta.length ? peserta : URUT_MEJA, null, 600);
      rapat.sampai = waktu + 600;
    } else if (baru) {
      if (!rapat) mulaiRapat(terakhir.judul, terakhir.peserta || URUT_MEJA, null, 120);
    } else if (rapat && !rapat.naskah.length) selesaiRapat();
  }
  window.addEventListener("aktivitas", (e) => { AKT = e.detail; cekRapatOtomatis(); });

  // ------------------------------------------------------------------ mulai
  gambarLatar(); ukur();
  new ResizeObserver(ukur).observe(kanvas);
  $("dMuat").addEventListener("click", muat);
  muat();
  setInterval(muat, 120e3);
  requestAnimationFrame(putar);
  window.KantorTim = { mulaiRapat, putarUlang, tokoh, pengunjung, INFO: () => INFO };   // untuk uji
})();
