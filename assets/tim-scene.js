/* Dunia Tim Agent – karakter manusia di satu dunia (air, udara, tanah, matahari, api).
   Lingkungan dan gerak tiap karakter mengikuti status data website (live, atau simulasi lewat ?sim=). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const { LABEL, info, detail } = window.TimAgent;
  const qs = new URLSearchParams(location.search);
  const SIM = qs.get("sim") ? `?sim=${encodeURIComponent(qs.get("sim"))}&simid=${encodeURIComponent(qs.get("simid") || Math.floor(Date.now() / 1000))}` : "";

  // Nama tampilan khusus dunia animasi.
  const NAMA = { koordinator: "Aang", banyu: "Banyu", semilir: "Semilir", geni: "Geni", srengenge: "Srengenge", lindu: "Lindu" };
  const PERAN = { koordinator: "Koordinator", banyu: "Agent Banjir", semilir: "Agent Kualitas Udara", geni: "Agent Titik Api", srengenge: "Agent Cuaca Ekstrem", lindu: "Agent Gempa" };
  // Posisi (% lebar, % tinggi dunia) dan arah bubble.
  const POS = { banyu: [13, 72], geni: [26, 54], semilir: [40, 47], koordinator: [64, 75], lindu: [76, 58], srengenge: [91, 66] };
  // Penampilan (orisinal): warna baju, celana, kulit, rambut, aksesori.
  const GAYA = {
    koordinator: { baju: "#1e3a8a", celana: "#1f2937", kulit: "#e0ac69", rambut: "#1f2937", aks: "headset" },
    banyu: { baju: "#2563eb", celana: "#1e3a8a", kulit: "#c68642", rambut: "#111827", aks: "jas-hujan" },
    semilir: { baju: "#14b8a6", celana: "#334155", kulit: "#f1c27d", rambut: "#4b2e1a", aks: "masker" },
    geni: { baju: "#ea580c", celana: "#7c2d12", kulit: "#d6a16b", rambut: "#111827", aks: "helm-damkar" },
    srengenge: { baju: "#eab308", celana: "#3f3f46", kulit: "#e8b98a", rambut: "#3b2414", aks: "topi" },
    lindu: { baju: "#65a30d", celana: "#44403c", kulit: "#b97a4f", rambut: "#111827", aks: "helm-proyek" },
  };

  function orang(id) {
    const g = GAYA[id];
    const aks = {
      "headset": `<path d="M34 34 Q50 14 66 34" stroke="#111827" stroke-width="4" fill="none"/><rect x="30" y="34" width="7" height="12" rx="3" fill="#111827"/><path d="M33 46 Q36 56 46 56" stroke="#111827" stroke-width="2.5" fill="none"/>
        <rect class="o-tablet" x="60" y="80" width="18" height="24" rx="3" fill="#0f172a"/><rect x="62" y="83" width="14" height="17" fill="#38bdf8"/>`,
      "jas-hujan": `<path d="M30 40 Q50 8 70 40 L70 46 Q50 34 30 46Z" fill="#1d4ed8"/><rect x="34" y="138" width="13" height="14" fill="#facc15"/><rect x="53" y="138" width="13" height="14" fill="#facc15"/>`,
      "masker": `<rect x="40" y="46" width="20" height="10" rx="4" fill="#f8fafc" stroke="#94a3b8"/><path d="M30 70 Q50 82 70 70 L70 76 Q50 88 30 76Z" fill="#0f766e"/>`,
      "helm-damkar": `<path d="M30 36 Q50 10 70 36 L76 38 L24 38Z" fill="#dc2626"/><rect x="45" y="20" width="10" height="9" rx="2" fill="#fde047"/>
        <rect class="o-alat" x="66" y="92" width="12" height="26" rx="5" fill="#dc2626"/><rect x="68" y="88" width="8" height="6" fill="#111827"/>`,
      "topi": `<ellipse cx="50" cy="30" rx="30" ry="7" fill="#a16207"/><path d="M36 30 Q50 12 64 30Z" fill="#ca8a04"/>`,
      "helm-proyek": `<path d="M31 36 Q50 12 69 36Z" fill="#f59e0b"/><rect x="27" y="34" width="46" height="5" rx="2" fill="#d97706"/>
        <path d="M34 68 L34 108 M66 68 L66 108" stroke="#fde047" stroke-width="5"/>`,
    }[g.aks];
    return `<svg class="o-svg" viewBox="0 0 100 160" aria-hidden="true">
      <ellipse cx="50" cy="154" rx="26" ry="5" fill="rgba(0,0,0,.22)"/>
      <g class="o-kaki-k"><rect x="36" y="112" width="11" height="38" rx="5" fill="${g.celana}"/></g>
      <g class="o-kaki-n"><rect x="53" y="112" width="11" height="38" rx="5" fill="${g.celana}"/></g>
      <rect class="o-badan" x="30" y="62" width="40" height="56" rx="14" fill="${g.baju}"/>
      <g class="o-lengan-k"><rect x="20" y="64" width="11" height="40" rx="5.5" fill="${g.baju}"/><circle cx="25.5" cy="104" r="5.5" fill="${g.kulit}"/></g>
      <g class="o-lengan-n"><rect x="69" y="64" width="11" height="40" rx="5.5" fill="${g.baju}"/><circle cx="74.5" cy="104" r="5.5" fill="${g.kulit}"/></g>
      <g class="o-kepala">
        <rect x="45" y="52" width="10" height="12" fill="${g.kulit}"/>
        <circle cx="50" cy="40" r="19" fill="${g.kulit}"/>
        <path d="M31 38 Q33 18 50 19 Q67 18 69 38 Q60 28 50 30 Q40 28 31 38Z" fill="${g.rambut}"/>
        <g class="o-mata"><circle cx="43" cy="41" r="2.6" fill="#111827"/><circle cx="57" cy="41" r="2.6" fill="#111827"/></g>
        <path class="o-mulut o-senyum" d="M44 49 Q50 54 56 49" stroke="#7f1d1d" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <path class="o-mulut o-cemas" d="M44 52 Q50 47 56 52" stroke="#7f1d1d" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <ellipse class="o-mulut o-teriak" cx="50" cy="51" rx="3.5" ry="4" fill="#7f1d1d"/>
      </g>
      ${aks}
    </svg>`;
  }

  function bangunTokoh() {
    $("dTokoh").innerHTML = Object.keys(POS).map((id) => {
      const [x, y] = POS[id];
      return `<button type="button" class="tokoh st-normal" id="tk-${id}" data-id="${id}" style="left:${x}%;top:${y}%" aria-label="${esc(PERAN[id])} (${esc(NAMA[id])})">
        <div class="tk-bubble"><span class="tk-seru">!</span><span class="tk-teks"></span></div>
        ${orang(id)}
        <div class="tk-nama"><b>${esc(NAMA[id])}</b><span>${esc(PERAN[id])}</span><i class="tk-st"></i></div>
      </button>`;
    }).join("");
    document.querySelectorAll(".tokoh").forEach((b) => b.addEventListener("click", () => buka(b.dataset.id)));
  }

  // Hujan: garis-garis acak.
  $("lHujan").innerHTML = Array.from({ length: 90 }, () => {
    const x = Math.random() * 1700, y = Math.random() * 900;
    return `<line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y + 36}" style="animation-delay:${(Math.random() * 0.8).toFixed(2)}s"/>`;
  }).join("");

  let D = {}, INFO = {}, BOT = null, BOTS = {}, PILIH = null;
  const HAZ = { banyu: "banjir", semilir: "udara", geni: "api", srengenge: "cuaca", lindu: "gempa", koordinator: "terpadu" };

  async function ambil(path) {
    try { const r = await fetch(path, { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; }
    catch (e) { return { _error: String(e.message || e) }; }
  }
  async function muat() {
    const [indeks, gempa, sa] = await Promise.all([ambil("api/indeks" + SIM), ambil("api/gempa" + SIM), ambil("api/sim-agent")]);
    D = { indeks, gempa };
    BOT = sa?.bot || null;
    BOTS = sa?.bots || {};
    INFO = info(D);
    const dunia = $("dDunia");
    for (const [id, h] of Object.entries(HAZ)) {
      const st = INFO[id];
      dunia.dataset[h] = st.s;
      const el = $("tk-" + id);
      el.className = `tokoh st-${st.s}${PILIH === id ? " dipilih" : ""}`;
      el.querySelector(".tk-teks").textContent = st.teks;
      el.querySelector(".tk-st").textContent = LABEL[st.s];
      el.querySelector(".tk-st").className = `tk-st st ${st.s}`;
    }
    const sk = indeks.statusKabupaten || "normal";
    $("dStatus").textContent = indeks._error ? "data belum tersedia" : `Status kabupaten: ${LABEL[sk]}`;
    $("dStatus").className = `d-chip st ${indeks._error ? "" : sk}`;
    $("dWaktu").textContent = indeks.diperbarui ? `data ${new Date(indeks.diperbarui).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB` : "";
    const pita = $("dPita");
    if (sa?.aktif) { pita.hidden = false; pita.className = "d-pita uji"; pita.innerHTML = `🤖 Agent sedang diuji: <b>${esc(sa.nama)}</b> — pesan [SIMULASI] dikirim ke grup Telegram. Bukan kejadian nyata.`; }
    else if (SIM) { pita.hidden = false; pita.className = "d-pita sim"; pita.innerHTML = `🧪 Tampilan simulasi: <b>${esc(indeks.simulasi?.nama || qs.get("sim"))}</b> — data buatan, bukan kejadian nyata.`; }
    else pita.hidden = true;
    if (PILIH) buka(PILIH);
  }

  function buka(id) {
    PILIH = id;
    document.querySelectorAll(".tokoh").forEach((t) => t.classList.toggle("dipilih", t.dataset.id === id));
    const el = $("dDetail");
    detail(el, id, INFO[id], BOT, NAMA[id], id !== "koordinator" ? BOTS[id] : null);
    if (!el.querySelector(".d-tutup")) el.insertAdjacentHTML("afterbegin", `<button type="button" class="d-tutup" aria-label="Tutup">×</button>`);
    el.querySelector(".d-tutup").onclick = () => { el.hidden = true; PILIH = null; document.querySelectorAll(".tokoh").forEach((t) => t.classList.remove("dipilih")); };
  }

  bangunTokoh();
  $("dMuat").addEventListener("click", muat);
  muat();
  setInterval(muat, 120e3);
})();
