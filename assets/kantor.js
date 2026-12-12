/* Kantor Tim Agent — kantor virtual isometrik 2.5D (canvas) untuk Aang dan 5 agent.
   Agent bergerak sesuai kejadian: di meja saat memantau, ke Pusat Pantau saat bidangnya ≥ Waspada,
   ke Ruang Rapat saat ada rapat; pengunjung bisa berjalan (WASD/panah, klik/ketuk lantai) dan menyapa (E).
   Data: /api/indeks, /api/gempa, /api/sim-agent (+ /api/aktivitas-agent lewat event "aktivitas" dari tim-laporan.js). */
(function () {
  "use strict";
  const { AGEN, LABEL, info, detail, MODEL, setModel } = window.TimAgent;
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

  // ------------------------------------------------------------------ gambar (isometrik 2.5D)
  const kanvas = $("kKanvas"), ctx = kanvas.getContext("2d");
  const TW = 44, TH = 22, OX = R * TW / 2 + 24, OY = 96;
  const LW = (C + R) * TW / 2 + 48, LH = (C + R) * TH / 2 + OY + 28;   // ukuran logis kanvas
  kanvas.parentElement.style.aspectRatio = `${LW} / ${LH}`;
  const latar = document.createElement("canvas");
  let skala = 1, dpr = 1;
  const P = (x, y, z = 0) => [OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - z];
  const balik = (sx, sy) => { const a = (sx - OX) / (TW / 2), b = (sy - OY) / (TH / 2); return [(a + b) / 2, (b - a) / 2]; };

  function bulat(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function poli(c, pts, isi, garis) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); if (isi) { c.fillStyle = isi; c.fill(); } if (garis) { c.strokeStyle = garis; c.lineWidth = 1; c.stroke(); } }
  const gelap = (hex, f) => { const n = parseInt(hex.slice(1), 16); const k = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${k(n >> 16)},${k((n >> 8) & 255)},${k(n & 255)})`; };
  // balok isometrik menempati petak [x,x+w]×[y,y+h], dari ketinggian z0 setinggi t
  function balok(c, x, y, w, h, z0, t, warna) {
    const a = P(x, y, z0 + t), b = P(x + w, y, z0 + t), cc = P(x + w, y + h, z0 + t), d = P(x, y + h, z0 + t);
    const b0 = P(x + w, y, z0), c0 = P(x + w, y + h, z0), d0 = P(x, y + h, z0);
    poli(c, [d0, c0, cc, d], gelap(warna, 0.78));      // sisi selatan (kiri-bawah)
    poli(c, [b0, c0, cc, b], gelap(warna, 0.62));      // sisi timur (kanan-bawah)
    poli(c, [a, b, cc, d], warna);                     // atas
  }

  // ---- lantai (sekali gambar) ----
  function gambarLatar() {
    const f = 2; latar.width = LW * f; latar.height = LH * f;
    const c = latar.getContext("2d"); c.scale(f, f);
    const lantaiDi = (i, j) => (RUANG.find((r) => i >= r.x && i < r.x + r.w && j >= r.y && j < r.y + r.h) || {}).lantai;
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      const warna = lantaiDi(i, j) || (PINTU.includes(i) && j === 9 ? "#e2e8f0" : null);
      if (!warna) continue;
      poli(c, [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], (i + j) % 2 ? warna : gelap(warna, 0.97), "rgba(15,23,42,.06)");
    }
    const karpet = (x, y, w, h, warna) => poli(c, [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)], warna);
    karpet(3, 15, 22, 3, "rgba(37,99,235,.13)"); karpet(1.6, 2.6, 8.8, 4.8, "rgba(180,83,9,.13)"); karpet(24.5, 3, 10, 2.2, "rgba(14,165,233,.10)");
    poli(c, [P(2, R - 1), P(4, R - 1), P(4, R), P(2, R)], "#cbd5e1");          // keset pintu masuk
    c.font = "800 12px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "rgba(15,23,42,.28)";
    for (const r of RUANG) { const [x, y] = P(r.x + r.w / 2, r.y + 1.3); c.fillText(r.nama, x, y); }
    const [lx, ly] = P(3, R - 1.6); c.fillText("LOBI · MASUK", lx, ly);
  }

  // ---- benda bervolume: dinding & perabot dipecah per petak agar urutan kedalaman benar ----
  const BENDA = [];
  (function susun() {
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      if (!blok[j][i] || PERABOT.some((p) => i >= p.x && i < p.x + (p.w || 1) && j >= p.y && j < p.y + (p.h || 1))) continue;
      const belakang = j === 0 || i === 0, depan = j === R - 1 || i === C - 1;
      BENDA.push({ k: i + j + 1, i, j, jenis: "dinding", t: belakang ? 64 : depan ? 10 : 16 });   // dinding dalam rendah (cutaway)
    }
    for (const p of PERABOT) for (let j = p.y; j < p.y + (p.h || 1); j++) for (let i = p.x; i < p.x + (p.w || 1); i++)
      BENDA.push({ k: i + j + 1, i, j, jenis: p.t, p, ujung: i === p.x + (p.w || 1) - 1 && j === p.y + (p.h || 1) - 1 });
  })();
  const LAYAR_KOTAK = {};   // kotak layar Pusat Pantau di layar (untuk klik)

  function gambarBenda(b, kedip) {
    const { i, j } = b;
    if (b.jenis === "dinding") {
      balok(ctx, i, j, 1, 1, 0, b.t, b.t > 40 ? "#64748b" : "#94a3b8");
      if (b.t > 40 && j === 0 && [2, 3, 7, 8, 14, 15, 19, 20].includes(i)) {        // jendela di dinding belakang
        const a = P(i + 0.15, 1, 52), d = P(i + 0.85, 1, 52), e = P(i + 0.85, 1, 24), f = P(i + 0.15, 1, 24);
        poli(ctx, [a, d, e, f], "#bae6fd");
      }
      if (b.t > 40 && j === 0 && i === 7) {                                 // layar presentasi ruang rapat
        if (i === 7) { const a = P(4, 1, 58), d = P(8, 1, 58), e = P(8, 1, 30), f = P(4, 1, 30); poli(ctx, [a, d, e, f], "#0f172a");
          const [tx, ty] = P(6, 1, 44); ctx.font = "700 10px system-ui, sans-serif"; ctx.fillStyle = rapat ? "#fde68a" : "#64748b"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(rapat ? `● ${rapat.topik}`.slice(0, 30) : "RUANG RAPAT", tx, ty + 6); }
      }
      return;
    }
    const p = b.p;
    switch (b.jenis) {
      case "mejaRapat": balok(ctx, i, j, 1, 1, 0, 14, "#b45309");
        if ((i - p.x) % 2 === 0 && j === p.y) { const [x, y] = P(i + 0.5, j + 0.5, 15); ctx.fillStyle = "#fef3c7"; ctx.fillRect(x - 5, y - 3, 10, 6); }
        break;
      case "tanaman": { balok(ctx, i + 0.3, j + 0.3, 0.4, 0.4, 0, 12, "#a16207"); const [x, y] = P(i + 0.5, j + 0.5, 26);
        ctx.fillStyle = "#15803d"; [[0, 0, 11], [-7, 4, 7], [7, 4, 7], [0, -8, 7]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, 7); ctx.fill(); });
        ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(x - 3, y - 3, 4, 0, 7); ctx.fill(); break; }
      case "rak": balok(ctx, i, j, 1, 0.6, 0, 46, "#78350f");
        ["#ef4444", "#3b82f6", "#22c55e", "#eab308"].forEach((w, k) => { const a = P(i + 0.12 + k * 0.2, j + 0.6, 40), d = P(i + 0.28 + k * 0.2, j + 0.6, 40), e = P(i + 0.28 + k * 0.2, j + 0.6, 26), f = P(i + 0.12 + k * 0.2, j + 0.6, 26); poli(ctx, [a, d, e, f], w); });
        break;
      case "mejaAang": case "meja": {
        balok(ctx, i + 0.05, j + 0.1, 0.9, 0.8, 0, 16, "#d6d3d1");
        if (b.ujung) {                                                                // monitor & papan nama di ujung meja
          const id = p.id || "koordinator", s = INFO[id]?.s || "normal", w = WARNA_ST[s];
          const cx = p.x + (p.w || 1) / 2, a = P(cx - 0.45, j + 0.35, 38), d = P(cx + 0.45, j + 0.35, 38), e = P(cx + 0.45, j + 0.35, 17), f = P(cx - 0.45, j + 0.35, 17);
          poli(ctx, [a, d, e, f], "#0f172a");
          ctx.globalAlpha = RANK[s] > 1 ? 0.5 + 0.5 * kedip : 1;
          poli(ctx, [P(cx - 0.37, j + 0.35, 35), P(cx + 0.37, j + 0.35, 35), P(cx + 0.37, j + 0.35, 20), P(cx - 0.37, j + 0.35, 20)], p.t === "meja" ? w : "#38bdf8");
          ctx.globalAlpha = 1;
          const [nx, ny] = P(cx, j + 1.05, 0); ctx.font = "700 9px system-ui, sans-serif"; ctx.fillStyle = "#475569"; ctx.textAlign = "center"; ctx.textBaseline = "top";
          ctx.fillText(p.t === "meja" ? NAMA[id] : "Aang", nx, ny + 2);
        }
        break; }
      case "konsol": {
        balok(ctx, i, j + 0.2, 1, 0.8, 0, 14, "#1e293b");
        const k = i - p.x;
        if (k % 2 === 0) {                                                            // layar status per agent (2 petak)
          const id = URUT_MEJA[k / 2], s = INFO[id]?.s || "normal";
          const a = P(i + 0.1, j + 0.2, 62), d = P(i + 1.9, j + 0.2, 62), e = P(i + 1.9, j + 0.2, 20), f = P(i + 0.1, j + 0.2, 20);
          poli(ctx, [a, d, e, f], "#0f172a");
          ctx.globalAlpha = RANK[s] > 1 ? 0.55 + 0.45 * kedip : 0.95;
          poli(ctx, [P(i + 0.2, j + 0.2, 58), P(i + 1.8, j + 0.2, 58), P(i + 1.8, j + 0.2, 24), P(i + 0.2, j + 0.2, 24)], WARNA_ST[s]);
          ctx.globalAlpha = 1;
          const [tx, ty] = P(i + 1, j + 0.2, 41);
          ctx.fillStyle = "#0f172a"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 8px system-ui, sans-serif";
          ctx.fillText(GAYA[id].ikon + " " + NAMA[id], tx, ty - 7); ctx.fillText(LABEL[s].toUpperCase(), tx, ty + 6);
          LAYAR_KOTAK[id] = [Math.min(a[0], f[0]), Math.min(a[1], d[1]), Math.abs(d[0] - a[0]), Math.abs(e[1] - a[1]) + 12];
        }
        break; }
      case "dapur": balok(ctx, i, j, 1, 1, 0, 20, "#e7e5e4");
        if (i === p.x) { balok(ctx, i + 0.25, j + 0.3, 0.4, 0.4, 20, 16, "#1f2937"); const [x, y] = P(i + 0.45, j + 0.5, 30); ctx.fillStyle = "#ef4444"; ctx.fillRect(x - 2, y - 2, 4, 4); }
        if (i === p.x + 3) { const [x, y] = P(i + 0.5, j + 0.5, 23); ctx.fillStyle = "#94a3b8"; ctx.beginPath(); ctx.ellipse(x, y, 7, 4, 0, 0, 7); ctx.fill(); }
        break;
      case "galon": balok(ctx, i + 0.25, j + 0.25, 0.5, 0.5, 0, 18, "#e2e8f0"); { const [x, y] = P(i + 0.5, j + 0.5, 26); ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.ellipse(x, y, 7, 9, 0, 0, 7); ctx.fill(); } break;
      case "mejaKopi": balok(ctx, i + 0.1, j + 0.1, 0.8, 0.8, 0, 12, "#b45309"); break;
      case "sofa": balok(ctx, i, j, 1, 1, 0, 10, "#7c3aed"); balok(ctx, i, j, 0.3, 1, 10, 10, "#8b5cf6"); break;
    }
  }

  function ukur() {
    const kotak = kanvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    kanvas.width = Math.round(kotak.width * dpr); kanvas.height = Math.round(kotak.height * dpr);
    skala = kotak.width / LW;
  }

  function gambarOrang(x, y, id, langkah, hadap, sorotan) {
    const g = GAYA[id] || { badan: "#475569", aksen: "#e2e8f0", rambut: "#1f2937" };
    const ayun = Math.sin(langkah * 9) * 3;
    ctx.save(); ctx.translate(x, y); ctx.scale(hadap < 0 ? -1 : 1, 1);
    ctx.fillStyle = "rgba(15,23,42,.25)"; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, 7); ctx.fill();
    if (sorotan) { ctx.strokeStyle = "#0ea5e9"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(0, 0, 15, 7, 0, 0, 7); ctx.stroke(); }
    ctx.translate(0, -13);
    ctx.fillStyle = "#1f2937"; ctx.fillRect(-6, 5 + ayun * 0.5, 4, 8); ctx.fillRect(2, 5 - ayun * 0.5, 4, 8);
    if (id === "banyu") { ctx.fillStyle = "#facc15"; ctx.fillRect(-7, 11 + ayun * 0.5, 6, 3); ctx.fillRect(1, 11 - ayun * 0.5, 6, 3); }
    ctx.fillStyle = g.badan; bulat(ctx, -9, -8, 18, 16, 6); ctx.fill();
    ctx.fillStyle = g.aksen; ctx.fillRect(-9, -1, 18, 2.5);
    ctx.fillStyle = g.badan; ctx.fillRect(-12, -6 - ayun * 0.4, 4, 10); ctx.fillRect(8, -6 + ayun * 0.4, 4, 10);
    if (id === "koordinator") { ctx.fillStyle = "#0ea5e9"; ctx.fillRect(9, -2, 6, 8); }                 // tablet Aang
    ctx.fillStyle = "#f1c27d"; ctx.beginPath(); ctx.arc(0, -15, 8, 0, 7); ctx.fill();
    ctx.fillStyle = g.rambut; ctx.beginPath(); ctx.arc(0, -17, 8, Math.PI, 0); ctx.fill();
    if (g.topi) {
      ctx.fillStyle = g.topi;
      if (g.topiLebar) { ctx.beginPath(); ctx.ellipse(0, -19, 13, 4, 0, 0, 7); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, -19, 8.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-9, -20, 18, 3);
    }
    if (g.masker) { ctx.fillStyle = "#f8fafc"; bulat(ctx, -5, -14, 10, 5, 2); ctx.fill(); }
    if (g.headset) { ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -17, 9, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); ctx.fillStyle = "#0f172a"; ctx.fillRect(-10, -17, 3, 5); ctx.fillRect(7, -17, 3, 5); }
    ctx.fillStyle = "#1f2937"; ctx.fillRect(1, -16, 2, 2); ctx.fillRect(5, -16, 2, 2);                 // mata menghadap arah jalan
    ctx.restore();
  }
  function gambarKamu(x, y, langkah, hadap) {
    const ay = Math.sin(langkah * 9) * 3;
    ctx.save(); ctx.translate(x, y); ctx.scale(hadap < 0 ? -1 : 1, 1);
    ctx.fillStyle = "rgba(15,23,42,.25)"; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#e11d48"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 14, 6.5, 0, 0, 7); ctx.stroke();
    ctx.translate(0, -13);
    ctx.fillStyle = "#334155"; ctx.fillRect(-6, 5 + ay * 0.5, 4, 8); ctx.fillRect(2, 5 - ay * 0.5, 4, 8);
    ctx.fillStyle = "#e11d48"; bulat(ctx, -9, -8, 18, 16, 6); ctx.fill();
    ctx.fillStyle = "#c68642"; ctx.beginPath(); ctx.arc(0, -15, 8, 0, 7); ctx.fill();
    ctx.fillStyle = "#111827"; ctx.beginPath(); ctx.arc(0, -17, 8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#1f2937"; ctx.fillRect(1, -16, 2, 2); ctx.fillRect(5, -16, 2, 2);
    ctx.restore();
  }

  function balon(x, y, teks, warna) {
    ctx.font = "600 11px system-ui, sans-serif";
    const maks = 200, kata = teks.split(" "), baris = [];
    let b = "";
    for (const k of kata) { const coba = b ? b + " " + k : k; if (ctx.measureText(coba).width > maks && b) { baris.push(b); b = k; } else b = coba; }
    if (b) baris.push(b);
    const tampil = baris.slice(0, 4); if (baris.length > 4) tampil[3] = tampil[3].replace(/.{0,2}$/, "…");
    const w = Math.min(maks, Math.max(...tampil.map((s) => ctx.measureText(s).width))) + 16, h = tampil.length * 14 + 10;
    const bx = Math.max(4, Math.min(LW - w - 4, x - w / 2)), by = Math.max(4, y - h - 52);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = warna || "#cbd5e1"; ctx.lineWidth = 1.5;
    bulat(ctx, bx, by, w, h, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 5, by + h); ctx.lineTo(x, by + h + 7); ctx.lineTo(x + 5, by + h); ctx.fill();
    ctx.fillStyle = "#0f172a"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    tampil.forEach((s, i) => ctx.fillText(s, bx + 8, by + 6 + i * 14));
  }

  function gambar() {
    ctx.setTransform(dpr * skala, 0, 0, dpr * skala, 0, 0);
    ctx.fillStyle = "#1e293b"; ctx.fillRect(0, 0, LW, LH);
    ctx.drawImage(latar, 0, 0, LW, LH);
    const kedip = (Math.sin(waktu * 5) + 1) / 2;
    if (sorot && sorot.petak) { const [x, y, w, h] = sorot.petak; ctx.setLineDash([5, 4]); poli(ctx, [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)], "rgba(14,165,233,.12)", "#0ea5e9"); ctx.setLineDash([]); }
    // semua benda + orang diurutkan menurut kedalaman (x + y)
    const daftar = BENDA.map((b) => ({ k: b.k, b }));
    for (const t of tokoh) daftar.push({ k: t.x + t.y + 0.001, t });
    daftar.push({ k: pengunjung.x + pengunjung.y + 0.001, kamu: true });
    daftar.sort((a, b) => a.k - b.k);
    const label = [];
    for (const d of daftar) {
      if (d.b) { gambarBenda(d.b, kedip); continue; }
      if (d.kamu) { const [x, y] = P(pengunjung.x, pengunjung.y); gambarKamu(x, y, pengunjung.langkah, pengunjung.hadap); label.push([x, y, "Kamu", "#e11d48", null]); continue; }
      const t = d.t, [x, y] = P(t.x, t.y);
      gambarOrang(x, y, t.id, t.langkah, t.hadap, (sorot && sorot.id === t.id) || pilihan === t.id);
      label.push([x, y, NAMA[t.id], "#0f172a", WARNA_ST[INFO[t.id]?.s || "normal"]]);
    }
    ctx.font = "700 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const [x, y, teks, warna, titik] of label) {
      const lw = ctx.measureText(teks).width + (titik ? 16 : 10);
      ctx.fillStyle = "rgba(255,255,255,.93)"; bulat(ctx, x - lw / 2, y + 6, lw, 14, 7); ctx.fill();
      if (titik) { ctx.fillStyle = titik; ctx.beginPath(); ctx.arc(x - lw / 2 + 7, y + 13, 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = warna; ctx.fillText(teks, x + (titik ? 3 : 0), y + 13.5);
    }
    for (const t of tokoh) if (t.balon && t.balon.sampai > waktu) { const [x, y] = P(t.x, t.y); balon(x, y, t.balon.teks, WARNA_ST[INFO[t.id]?.s]); }
    const dekatKu = tokohDekat();
    if (dekatKu && !(dekatKu.balon && dekatKu.balon.sampai > waktu)) { const [x, y] = P(pengunjung.x, pengunjung.y); balon(x, y - 6, `Tekan E / ketuk ${NAMA[dekatKu.id]} untuk menyapa`, "#e11d48"); }
    if (sorot && sorot.label && !dekatKu) {
      ctx.font = "600 11px system-ui, sans-serif";
      const w = ctx.measureText(sorot.label).width + 14, [mx, my] = sorot.di;
      const bx = Math.min(LW - w - 4, mx + 12), by = Math.max(4, my - 26);
      ctx.fillStyle = "rgba(15,23,42,.88)"; bulat(ctx, bx, by, w, 20, 6); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(sorot.label, bx + 7, by + 10);
    }
  }

  // ------------------------------------------------------------------ gerak
  function gerak(obj, dt, laju) {
    if (!obj.jalan.length) return true;
    const [tx, ty] = obj.jalan[0], dx = tx - obj.x, dy = ty - obj.y, d = Math.hypot(dx, dy), s = laju * dt;
    if (Math.abs(dx - dy) > 0.01) obj.hadap = dx - dy > 0 ? 1 : -1;
    obj.langkah += dt;
    if (d <= s) { obj.x = tx; obj.y = ty; obj.jalan.shift(); return !obj.jalan.length; }
    obj.x += (dx / d) * s; obj.y += (dy / d) * s; return false;
  }
  const tombol = new Set();
  function gerakPengunjung(dt) {
    let vx = 0, vy = 0;
    // arah sesuai layar: atas = utara-barat peta, kanan = utara-timur, dst. (peta isometrik)
    if (tombol.has("arrowleft") || tombol.has("a")) { vx -= 1; vy += 1; }
    if (tombol.has("arrowright") || tombol.has("d")) { vx += 1; vy -= 1; }
    if (tombol.has("arrowup") || tombol.has("w")) { vx -= 1; vy -= 1; }
    if (tombol.has("arrowdown") || tombol.has("s")) { vx += 1; vy += 1; }
    if (vx || vy) {
      pengunjung.jalan = []; pengunjung.target = null;
      const n = Math.hypot(vx, vy), s = 4.2 * dt, r = 0.28;
      const coba = (x, y) => bebas(Math.floor(x - r), Math.floor(y)) && bebas(Math.floor(x + r), Math.floor(y)) && bebas(Math.floor(x), Math.floor(y + r)) && bebas(Math.floor(x), Math.floor(y - r));
      const nx = pengunjung.x + (vx / n) * s, ny = pengunjung.y + (vy / n) * s;
      if (coba(nx, pengunjung.y)) pengunjung.x = nx;
      if (coba(pengunjung.x, ny)) pengunjung.y = ny;
      pengunjung.langkah += dt; pengunjung.hadap = vx - vy >= 0 ? 1 : -1;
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
  function titikLayar(ev) {
    const k = kanvas.getBoundingClientRect();
    return [(ev.clientX - k.left) / k.width * LW, (ev.clientY - k.top) / k.height * LH];
  }
  function apaDi(mx, my) {
    let best = null, jarak = 22;
    for (const t of tokoh) { const [x, y] = P(t.x, t.y); const d = Math.hypot(mx - x, my - (y - 20)); if (d < jarak) { jarak = d; best = t; } }
    if (best) return { id: best.id, jenis: "tokoh", label: `${NAMA[best.id]} · ${BIDANG[best.id]} — klik untuk detail` };
    for (const id of URUT_MEJA) { const k = LAYAR_KOTAK[id]; if (k && mx >= k[0] && mx <= k[0] + k[2] && my >= k[1] && my <= k[1] + k[3]) return { id, jenis: "layar", petak: [LAYAR[id].x, 2, 2, 1], label: `Layar ${BIDANG[id]}: ${LABEL[INFO[id].s]}` }; }
    const [x, y] = balik(mx, my + 8);
    for (const id of URUT_MEJA) { const M = MEJA[id]; if (x >= M.x - 0.2 && x < M.x + 2.2 && y >= M.y - 0.3 && y < M.y + 1.3) return { id, jenis: "meja", petak: [M.x, M.y, 2, 1], label: `Meja ${NAMA[id]} — status & tanya di Telegram` }; }
    if (x >= 15.8 && x < 20.2 && y >= 3.7 && y < 5.3) return { id: "koordinator", jenis: "meja", petak: [16, 4, 4, 1], label: "Meja Aang — status terpadu" };
    if (x >= 1 && x < 12 && y >= 1 && y < 9) return { id: "rapat", jenis: "rapat", petak: [1, 1, 11, 8], label: "Ruang Rapat — riwayat rapat & putar ulang" };
    return { lantai: [x, y] };
  }
  function menuju(ke, lalu) {
    pengunjung.jalan = jalur([pengunjung.x, pengunjung.y], ke);
    pengunjung.target = lalu || null;
  }
  function sapa(t) {
    t.sapa = waktu + 4; t.hadap = (pengunjung.x - t.x) - (pengunjung.y - t.y) >= 0 ? 1 : -1;
    const st = INFO[t.id];
    bicara(t, t.id === "koordinator" ? `Halo! Saya Aang, koordinator. ${st.s === "normal" ? "Semua aman hari ini." : st.teks}` :
      `Halo! Saya ${NAMA[t.id]}, ${BIDANG[t.id].toLowerCase()}. ${st.s === "normal" ? "Kondisi aman." : LABEL[st.s] + " — " + st.teks}`, 6);
    bukaAgen(t.id);
  }
  kanvas.addEventListener("pointermove", (ev) => {
    const [mx, my] = titikLayar(ev), s = apaDi(mx, my);
    sorot = s.jenis ? { ...s, di: [mx, my] } : null;
    kanvas.style.cursor = s.jenis ? "pointer" : "crosshair";
  });
  kanvas.addEventListener("pointerleave", () => { sorot = null; });
  kanvas.addEventListener("click", (ev) => {
    kanvas.focus({ preventScroll: true });
    const [mx, my] = titikLayar(ev), s = apaDi(mx, my);
    if (s.lantai) { const [x, y] = balik(mx, my); if (x > 0 && y > 0 && x < C && y < R) menuju([x, y]); return; }
    if (s.jenis === "tokoh") { const t = tokoh.find((k) => k.id === s.id); menuju([t.x + 0.9, t.y + 0.5], () => sapa(t)); bukaAgen(s.id); return; }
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
      const t = tokoh.find((k) => k.id === b.dataset.id); menuju([t.x + 0.9, t.y + 0.5], () => sapa(t)); bukaAgen(t.id);
    });
    renderTim();
    if (pilihan && pilihan !== "rapat") bukaAgen(pilihan);
  }
  // Panel kanan: daftar agent + model AI + status bidang. Klik = sama dengan chip (jalan ke agent & buka detail).
  function renderTim() {
    const ul = $("kTimList");
    if (!ul) return;
    ul.innerHTML = AGEN.map((a) => `<li><button type="button" data-id="${a.id}">
      <span class="k-tim-ikon">${a.ikon}</span>
      <span class="k-tim-teks"><b>${esc(a.nama)}</b> <small>${esc(a.bidang.replace(/^Agent /, ""))}</small><span class="k-tim-model">${esc(MODEL[a.id] || "–")}</span></span>
      <i title="${LABEL[INFO[a.id].s]}" style="background:${WARNA_ST[INFO[a.id].s]}"></i></button></li>`).join("");
    ul.querySelectorAll("button").forEach((b) => (b.onclick = () => {
      const t = tokoh.find((k) => k.id === b.dataset.id); menuju([t.x + 0.9, t.y + 0.5], () => sapa(t)); bukaAgen(t.id);
    }));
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
  window.addEventListener("aktivitas", (e) => { AKT = e.detail; setModel(AKT); renderTim(); cekRapatOtomatis(); });

  // ------------------------------------------------------------------ mulai
  gambarLatar(); ukur();
  new ResizeObserver(ukur).observe(kanvas);
  $("dMuat").addEventListener("click", muat);
  muat();
  setInterval(muat, 120e3);
  requestAnimationFrame(putar);
  window.KantorTim = { mulaiRapat, putarUlang, tokoh, pengunjung, INFO: () => INFO };   // untuk uji
})();
