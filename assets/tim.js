/* Tim Agent – logika bersama: status tiap agent dari data website + kartu detail dengan tombol tanya di bot Telegram.
   Dipakai halaman dunia animasi tim.html. */
(function () {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const RANK = { normal: 0, waspada: 1, siaga: 2, awas: 3 };
  const LABEL = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", awas: "Awas" };
  const terburuk = (arr) => arr.reduce((a, s) => (RANK[s] > RANK[a] ? s : a), "normal");

  const AGEN = [
    { id: "koordinator", nama: "Aang", bidang: "Koordinator", cmd: "/aang", ikon: "🧭", kejadian: "STATUS TERPADU",
      tanya: ["kondisi lingkungan Bekasi sekarang?", "kecamatan mana yang paling perlu perhatian?", "buatkan briefing singkat untuk camat"] },
    { id: "banyu", nama: "Banyu", bidang: "Agent Banjir", cmd: "/banyu", ikon: "🌊", key: "banjir", kejadian: "BANJIR",
      tanya: ["kecamatan mana yang paling berisiko banjir?", "bagaimana kalau hujan bertambah 100 mm?", "kapan pasang laut tertinggi?"] },
    { id: "semilir", nama: "Semilir", bidang: "Agent Kualitas Udara", cmd: "/semilir", ikon: "🌫️", key: "udara", kejadian: "UDARA TIDAK SEHAT",
      tanya: ["aman olahraga pagi besok di Cikarang?", "kecamatan dengan ISPU tertinggi?", "siapa saja yang perlu pakai masker?"] },
    { id: "geni", nama: "Geni", bidang: "Agent Titik Api", cmd: "/geni", ikon: "🔥", key: "titikApi", kejadian: "KEBAKARAN LAHAN",
      tanya: ["ada titik api hari ini?", "ke mana arah asapnya?", "koordinat titik api untuk Damkar?"] },
    { id: "sinar", nama: "Sinar", bidang: "Agent Cuaca Ekstrem", cmd: "/sinar", ikon: "⛈️", key: "cuacaEkstrem", kejadian: "CUACA BURUK",
      tanya: ["kapan hujan lebat hari ini?", "ada angin kencang atau petir?", "seberapa panas siang ini?"] },
    { id: "lindu", nama: "Lindu", bidang: "Agent Gempa", cmd: "/lindu", ikon: "🌐", key: "gempa", kejadian: "GEMPA",
      tanya: ["gempa terbaru apa?", "apakah terasa di Bekasi?", "apa yang harus dicek setelah gempa?"] },
  ];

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

  function linkBot(bot, teks) {
    if (!bot) return null;
    return teks ? `https://t.me/${encodeURIComponent(bot)}?text=${encodeURIComponent(teks)}` : `https://t.me/${encodeURIComponent(bot)}`;
  }
  // Isi kartu detail agent (dipakai halaman tim.html).
  // bot: username bot Koordinator; botSendiri: username bot milik agent ini (bila agent punya bot Telegram sendiri).
  function detail(el, id, st, bot, namaTampil, botSendiri) {
    const asli = AGEN.find((x) => x.id === id);
    if (!el || !asli) return;
    const a0 = namaTampil ? { ...asli, nama: namaTampil } : asli;
    // Bot sendiri: pertanyaan dikirim langsung tanpa perintah; tanpa bot sendiri: lewat bot Koordinator dengan /perintah.
    const a = botSendiri ? { ...a0, cmd: "" } : a0;
    if (botSendiri) bot = botSendiri;
    const tombol = (teks, label, utama) => {
      const u = linkBot(bot, teks);
      if (u) return `<a class="tim-tg ${utama ? "utama" : ""}" href="${esc(u)}" target="_blank" rel="noopener" data-salin="${esc(teks)}">${label}</a>`;
      return utama ? `<span class="tim-tg utama mati" aria-disabled="true">Telegram belum terhubung</span>`
        : `<button type="button" class="tim-tg" data-salin="${esc(teks)}">${label}</button>`;
    };
    el.innerHTML = `<div class="tim-d-h"><span class="tim-d-ikon">${a.ikon}</span><div><h3>${esc(a.bidang)} (${esc(a.nama)})</h3><span class="st ${st.s}">${LABEL[st.s]}</span>${MODEL[id] ? ` <span class="tim-model">🧠 ${esc(MODEL[id])}</span>` : ""}</div></div>
      <p class="tim-d-teks">${esc(st.teks)}</p>
      ${st.rows.length ? `<table class="tim-d-tbl">${st.rows.map((r) => `<tr><td>${esc(r.nama)}</td><td><span class="st ${r.s}">${LABEL[r.s]}</span></td><td class="muted">${esc(r.faktor)}</td></tr>`).join("")}</table>` : ""}
      <h4>💬 Tanya ${esc(a.nama)} di Telegram</h4>
      ${tombol(a.cmd ? a.cmd + " " : "", botSendiri ? `Buka chat ${esc(a.nama)} (@${esc(botSendiri)})` : `Buka chat ${esc(a.nama)} (${esc(a.cmd)})`, true)}
      <div class="tim-chips">${a.tanya.map((q) => tombol(a.cmd ? `${a.cmd} ${q}` : q, esc(q))).join("")}</div>
      <p class="muted tim-d-cat">${bot ? "Pertanyaan disalin otomatis; bila belum terisi di Telegram, tempel (paste) lalu kirim." : "⚠️ Username bot belum diatur (TELEGRAM_BOT_USERNAME di Vercel), jadi tombol belum bisa membuka Telegram. Untuk sementara pertanyaan hanya disalin — tempel di chat bot."} Jawaban di Telegram memakai data yang sama dengan halaman ini.</p>
      <p id="timSalin" class="tim-salin" aria-live="polite"></p>`;
    el.hidden = false;
    el.querySelectorAll("[data-salin]").forEach((b) => b.addEventListener("click", () => {
      navigator.clipboard?.writeText(b.dataset.salin).then(() => (document.getElementById("timSalin").textContent = `Tersalin: ${b.dataset.salin}`), () => {});
    }));
  }

  const info = (D) => Object.fromEntries(AGEN.map((a) => [a.id, statusAgen(a, D)]));

  // Model AI tiap agent. Default = susunan di VPS; diperbarui otomatis dari config.yaml profil
  // bila Aang mengirim laporan aktivitas (field agen[].model dari kirim_aktivitas.py).
  const MODEL = { koordinator: "Claude Opus 5.5", banyu: "Claude Sonnet 5.5", semilir: "Claude Sonnet 5.5", geni: "Claude Sonnet 5.5", sinar: "Claude Sonnet 5.5", lindu: "Claude Sonnet 5.5" };
  const namaModel = (raw) => {
    const s = String(raw || "").trim().replace(/^anthropic\//i, "");
    const m = s.match(/^claude[-_ ]?(opus|sonnet|haiku|fable|mythos)[-_ ]?(\d+)(?:[-_.](\d+))?/i);
    if (m) return `Claude ${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? "." + m[3] : ""}`;
    return s;
  };
  const setModel = (akt) => {
    for (const g of akt?.agen || []) if (g.model) MODEL[g.id === "aang" ? "koordinator" : g.id] = namaModel(g.model);
  };
  window.TimAgent = { AGEN, LABEL, info, detail, MODEL, setModel };
})();
