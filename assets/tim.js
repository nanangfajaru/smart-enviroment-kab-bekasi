/* Tim Agent – maskot animasi untuk Koordinator dan 5 agent spesialis.
   Karakter bereaksi terhadap status data (live atau simulasi). Klik karakter → kartu info + tanya di bot Telegram. */
(function () {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const RANK = { normal: 0, waspada: 1, siaga: 2, awas: 3 };
  const LABEL = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", awas: "Awas" };
  const terburuk = (arr) => arr.reduce((a, s) => (RANK[s] > RANK[a] ? s : a), "normal");

  const AGEN = [
    { id: "koordinator", nama: "Koordinator", bidang: "Koordinator", cmd: "/koordinator", ikon: "🧭", kejadian: "STATUS TERPADU",
      tanya: ["kondisi lingkungan Bekasi sekarang?", "kecamatan mana yang paling perlu perhatian?", "buatkan briefing singkat untuk camat"] },
    { id: "banyu", nama: "Banyu", bidang: "Agent Banjir", cmd: "/banyu", ikon: "🌊", key: "banjir", kejadian: "BANJIR",
      tanya: ["kecamatan mana yang paling berisiko banjir?", "bagaimana kalau hujan bertambah 100 mm?", "kapan pasang laut tertinggi?"] },
    { id: "semilir", nama: "Semilir", bidang: "Agent Kualitas Udara", cmd: "/semilir", ikon: "🌫️", key: "udara", kejadian: "UDARA TIDAK SEHAT",
      tanya: ["aman olahraga pagi besok di Cikarang?", "kecamatan dengan ISPU tertinggi?", "siapa saja yang perlu pakai masker?"] },
    { id: "geni", nama: "Geni", bidang: "Agent Titik Api", cmd: "/geni", ikon: "🔥", key: "titikApi", kejadian: "KEBAKARAN LAHAN",
      tanya: ["ada titik api hari ini?", "ke mana arah asapnya?", "koordinat titik api untuk Damkar?"] },
    { id: "srengenge", nama: "Srengenge", bidang: "Agent Cuaca Ekstrem", cmd: "/srengenge", ikon: "⛈️", key: "cuacaEkstrem", kejadian: "CUACA BURUK",
      tanya: ["kapan hujan lebat hari ini?", "ada angin kencang atau petir?", "seberapa panas siang ini?"] },
    { id: "lindu", nama: "Lindu", bidang: "Agent Gempa", cmd: "/lindu", ikon: "🌐", key: "gempa", kejadian: "GEMPA",
      tanya: ["gempa terbaru apa?", "apakah terasa di Bekasi?", "apa yang harus dicek setelah gempa?"] },
  ];

  // ---------------------------------------------------------------- maskot (SVG buatan sendiri)
  const wajah = (y = 62) => `
    <g class="m-face">
      <g class="m-eyes"><ellipse cx="48" cy="${y}" rx="7" ry="8" fill="#fff"/><ellipse cx="72" cy="${y}" rx="7" ry="8" fill="#fff"/>
        <circle class="m-pupil" cx="49" cy="${y + 1}" r="3.6" fill="#1e293b"/><circle class="m-pupil" cx="73" cy="${y + 1}" r="3.6" fill="#1e293b"/></g>
      <path class="m-mouth m-senyum" d="M50 ${y + 16} Q60 ${y + 25} 70 ${y + 16}" stroke="#1e293b" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path class="m-mouth m-cemas" d="M50 ${y + 22} Q60 ${y + 14} 70 ${y + 22}" stroke="#1e293b" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse class="m-mouth m-kaget" cx="60" cy="${y + 19}" rx="5" ry="6" fill="#1e293b"/>
    </g>`;
  const SVG = {
    koordinator: `
      <line x1="60" y1="22" x2="60" y2="8" stroke="#1e3a8a" stroke-width="3"/><circle class="m-lampu" cx="60" cy="7" r="5" fill="#22c55e"/>
      <rect class="m-body" x="22" y="22" width="76" height="82" rx="34" fill="#1e40af"/>
      <circle cx="60" cy="95" r="9" fill="#fbbf24"/><path d="M60 88 L63 95 L60 102 L57 95Z" fill="#1e40af"/>${wajah(56)}`,
    banyu: `
      <path class="m-ombak" d="M8 104 Q24 96 40 104 T72 104 T104 104 T120 104 V118 H8Z" fill="#60a5fa" opacity=".55"/>
      <path class="m-body" d="M60 10 C60 10 95 52 95 76 a35 35 0 0 1 -70 0 C25 52 60 10 60 10Z" fill="#3b82f6"/>
      <ellipse cx="44" cy="50" rx="6" ry="10" fill="#fff" opacity=".35"/>${wajah(70)}`,
    semilir: `
      <g class="m-body"><circle cx="40" cy="66" r="24" fill="var(--awan)"/><circle cx="64" cy="52" r="28" fill="var(--awan)"/><circle cx="86" cy="68" r="20" fill="var(--awan)"/>
        <rect x="24" y="66" width="80" height="26" rx="13" fill="var(--awan)"/></g>
      <g class="m-asap"><circle cx="24" cy="30" r="6" fill="#64748b"/><circle cx="98" cy="28" r="5" fill="#64748b"/><circle cx="104" cy="44" r="4" fill="#64748b"/></g>
      <path class="m-angin" d="M6 100 Q30 92 50 100 M70 104 Q90 96 114 104" stroke="#94a3b8" stroke-width="3" fill="none" stroke-linecap="round"/>${wajah(66)}`,
    geni: `
      <path class="m-body" d="M60 8 C72 34 96 44 92 76 a32 32 0 0 1 -64 0 C26 54 42 44 46 26 C52 40 58 42 60 8Z" fill="#f97316"/>
      <path class="m-inti" d="M60 50 C66 62 78 68 76 84 a16 16 0 0 1 -32 0 C44 72 54 66 60 50Z" fill="#fde047"/>
      <g class="m-percik"><circle cx="30" cy="30" r="3" fill="#fb923c"/><circle cx="94" cy="26" r="3.5" fill="#fb923c"/><circle cx="100" cy="50" r="2.5" fill="#fbbf24"/></g>${wajah(70)}`,
    srengenge: `
      <g class="m-sinar" stroke="#f59e0b" stroke-width="5" stroke-linecap="round">
        <line x1="60" y1="4" x2="60" y2="18"/><line x1="60" y1="102" x2="60" y2="116"/><line x1="4" y1="60" x2="18" y2="60"/><line x1="102" y1="60" x2="116" y2="60"/>
        <line x1="20" y1="20" x2="30" y2="30"/><line x1="90" y1="90" x2="100" y2="100"/><line x1="100" y1="20" x2="90" y2="30"/><line x1="30" y1="90" x2="20" y2="100"/></g>
      <circle class="m-body" cx="60" cy="60" r="36" fill="#facc15"/>${wajah(56)}
      <g class="m-badai"><circle cx="40" cy="34" r="16" fill="#475569"/><circle cx="62" cy="26" r="20" fill="#475569"/><circle cx="84" cy="36" r="15" fill="#475569"/>
        <rect x="26" y="34" width="72" height="16" rx="8" fill="#475569"/><path class="m-petir" d="M66 48 L56 66 L64 66 L54 86 L74 60 L65 60 L72 48Z" fill="#fde047"/></g>`,
    lindu: `
      <circle class="m-body" cx="60" cy="62" r="40" fill="#22c55e"/>
      <path d="M30 46 Q40 36 52 42 Q50 54 38 56Z M70 34 Q86 38 92 52 Q80 56 72 48Z M72 82 Q84 78 94 74 Q88 92 74 96Z" fill="#a16207" opacity=".75"/>
      <path class="m-retak" d="M18 112 L34 104 L42 112 L58 102 L66 112 L84 104 L102 112" stroke="#78350f" stroke-width="3" fill="none"/>${wajah(60)}`,
  };

  function statusAgen(a, D) {
    const I = D.indeks;
    if (!I || I._error) return { s: "normal", teks: "Menunggu data dari website…", rows: [] };
    if (a.id === "koordinator") {
      const ganda = I.multiBahaya || [];
      const s = I.statusKabupaten || "normal";
      const aktif = Object.entries(I.rekapPerBahaya || {}).filter(([, r]) => r.waspada + r.siaga + r.awas > 0).map(([b]) => NAMA_BAHAYA[b]);
      return {
        s,
        teks: s === "normal" ? "Semua aman. Tim terus memantau 23 kecamatan." :
          `Status kabupaten ${LABEL[s].toUpperCase()}. ${aktif.length ? "Aktif: " + aktif.join(", ") + "." : ""}${ganda.length ? ` Bahaya ganda di ${ganda.length} kecamatan.` : ""}`,
        rows: (I.top5 || []).map((k) => ({ nama: k.nama, s: k.status, faktor: (k.bahayaAktif || []).join(", ") })),
      };
    }
    if (a.key === "gempa") {
      const G = D.gempa, t = G?.terbaru;
      const s = terburuk((I.kecamatan || []).map((k) => k.bahaya.gempa));
      if (!t) return { s, teks: "Belum ada data gempa terbaru.", rows: [] };
      const dekat = `M${String(t.magnitudo).replace(".", ",")} · ${Math.round(t.jarakKeBekasiKm)} km dari Bekasi`;
      return { s, teks: s === "normal" ? `Tenang. Gempa terakhir ${dekat}, tidak berdampak ke Bekasi.` : `GEMPA ${dekat} – ${LABEL[s].toUpperCase()}${t.dirasakan ? ". Dirasakan: " + t.dirasakan : ""}`,
        rows: (G.relevan24Jam || []).slice(0, 5).map((g) => ({ nama: `M${g.magnitudo} ${g.wilayah}`, s, faktor: `${Math.round(g.jarakKeBekasiKm)} km · ${g.jam || ""}` })) };
    }
    const kec = (I.kecamatan || []).filter((k) => RANK[k.bahaya[a.key]] > 0).sort((x, y) => RANK[y.bahaya[a.key]] - RANK[x.bahaya[a.key]]);
    const s = terburuk(kec.map((k) => k.bahaya[a.key]));
    const puncak = kec.filter((k) => k.bahaya[a.key] === s);
    const nama = puncak.slice(0, 3).map((k) => k.nama).join(", ") + (puncak.length > 3 ? ` +${puncak.length - 3}` : "");
    const AMAN = { banjir: "Aman, tidak ada kecamatan berisiko banjir.", udara: "Udara masih baik di semua kecamatan.", titikApi: "Tidak ada titik api di Bekasi.", cuacaEkstrem: "Cuaca bersahabat, tidak ada cuaca ekstrem." };
    return {
      s,
      teks: s === "normal" ? AMAN[a.key] : `${a.kejadian} – ${LABEL[s].toUpperCase()} di ${puncak.length} kecamatan: ${nama}.`,
      rows: kec.slice(0, 6).map((k) => ({ nama: k.nama, s: k.bahaya[a.key], faktor: ((k.faktor || {})[a.key] || []).slice(0, 2).join("; ") })),
    };
  }
  const NAMA_BAHAYA = { banjir: "banjir", titikApi: "titik api", udara: "udara", cuacaEkstrem: "cuaca ekstrem", gempa: "gempa" };

  // ---------------------------------------------------------------- render
  let pilih = null;
  function render(D, opsi = {}) {
    const stage = document.getElementById("tim-stage");
    if (!stage) return;
    const info = Object.fromEntries(AGEN.map((a) => [a.id, statusAgen(a, D)]));
    const pita = opsi.simAgent?.aktif ? `<div class="tim-pita uji">🤖 Agent sedang diuji: <b>${esc(opsi.simAgent.nama)}</b> — pesan [SIMULASI] dikirim ke grup Telegram</div>`
      : opsi.sim ? `<div class="tim-pita sim">🧪 Tampilan simulasi: <b>${esc(opsi.sim)}</b> (hanya di layar ini)</div>` : "";
    stage.innerHTML = pita + `<div class="tim-grid">${AGEN.map((a) => {
      const st = info[a.id];
      return `<button type="button" class="tim-kartu st-${st.s} ${a.id === "koordinator" ? "pusat" : ""} ${pilih === a.id ? "dipilih" : ""}" data-agen="${a.id}" aria-label="${esc(a.bidang)} (${esc(a.nama)}): ${esc(st.teks)}">
        <div class="tim-gelembung">${esc(st.teks)}</div>
        <svg class="maskot m-${a.id}" viewBox="0 0 120 120" aria-hidden="true"><circle class="m-halo" cx="60" cy="62" r="54"/>${SVG[a.id]}</svg>
        <div class="tim-nama"><b>${esc(a.nama)}</b><span>${esc(a.bidang)}</span></div>
        <span class="tim-status">${a.ikon} ${LABEL[st.s]}</span>
      </button>`;
    }).join("")}<div class="tim-info"><b>Cara membaca</b>
      <p>Karakter tenang = aman. Makin gelisah dan merah = status naik: <span class="st waspada">Waspada</span> <span class="st siaga">Siaga</span> <span class="st awas">Awas</span>.</p>
      <p>Klik karakter untuk melihat kecamatan terdampak dan bertanya langsung ke agent itu di Telegram.</p>
      <p class="muted">Data sama dengan dashboard &amp; agent di Telegram, diperbarui tiap 10 menit.</p></div></div>`;
    stage.querySelectorAll("[data-agen]").forEach((b) => b.addEventListener("click", () => { pilih = b.dataset.agen; render(D, opsi); detail(D, opsi, info); }));
    if (pilih) detail(D, opsi, info);
  }

  function linkBot(bot, teks) {
    if (!bot) return null;
    return `https://t.me/${encodeURIComponent(bot)}?text=${encodeURIComponent(teks)}`;
  }
  function detail(D, opsi, info) {
    const el = document.getElementById("tim-detail");
    const a = AGEN.find((x) => x.id === pilih);
    if (!el || !a) return;
    const st = info[a.id], bot = opsi.bot;
    const tombol = (teks, label, utama) => {
      const u = linkBot(bot, teks);
      return u ? `<a class="tim-tg ${utama ? "utama" : ""}" href="${esc(u)}" target="_blank" rel="noopener" data-salin="${esc(teks)}">${label}</a>`
        : `<button type="button" class="tim-tg ${utama ? "utama" : ""}" data-salin="${esc(teks)}">${label}</button>`;
    };
    el.innerHTML = `<div class="tim-d-h"><span class="tim-d-ikon">${a.ikon}</span><div><h3>${esc(a.bidang)} (${esc(a.nama)})</h3><span class="st ${st.s}">${LABEL[st.s]}</span></div></div>
      <p class="tim-d-teks">${esc(st.teks)}</p>
      ${st.rows.length ? `<table class="tim-d-tbl">${st.rows.map((r) => `<tr><td>${esc(r.nama)}</td><td><span class="st ${r.s}">${LABEL[r.s]}</span></td><td class="muted">${esc(r.faktor)}</td></tr>`).join("")}</table>` : ""}
      <h4>💬 Tanya ${esc(a.nama)} di Telegram</h4>
      ${tombol(a.cmd + " ", `Buka chat ${esc(a.nama)} (${esc(a.cmd)})`, true)}
      <div class="tim-chips">${a.tanya.map((q) => tombol(`${a.cmd} ${q}`, esc(q))).join("")}</div>
      <p class="muted tim-d-cat">${bot ? "Pertanyaan disalin otomatis; bila belum terisi di Telegram, tempel (paste) lalu kirim." : "Username bot belum diatur (TELEGRAM_BOT_USERNAME di Vercel). Pertanyaan disalin — tempel di chat bot Telegram."} Jawaban di Telegram memakai data yang sama dengan halaman ini.</p>
      <p id="timSalin" class="tim-salin" aria-live="polite"></p>`;
    el.hidden = false;
    el.querySelectorAll("[data-salin]").forEach((b) => b.addEventListener("click", () => {
      navigator.clipboard?.writeText(b.dataset.salin).then(() => (document.getElementById("timSalin").textContent = `Tersalin: ${b.dataset.salin}`), () => {});
    }));
  }

  window.TimAgent = { render };
})();
