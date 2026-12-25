/* Laporan Tim Agent – rangkuman 7 hari dari /api/aktivitas-agent (dikirim Aang dari VPS tiap 10 menit dan setelah rapat). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Urutan tetap = urutan tumpukan grafik; warna mengikuti agent (tidak pernah berganti saat data berubah).
  const URUT = ["banyu", "geni", "semilir", "sinar", "lindu", "aang"];
  const css = getComputedStyle(document.querySelector(".lap"));
  const WARNA = Object.fromEntries(URUT.map((id) => [id, css.getPropertyValue(`--c-${id}`).trim()]));
  const INK2 = "#475569", GARIS = "#e2e8f0";
  const LABEL = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", awas: "Awas" };
  const KEADAAN = {
    "tepat waktu": ["ok", "✓ Tepat waktu"], terlambat: ["warn", "⚠ Terlambat"], "jadwal dijeda": ["mati", "⏸ Jadwal dijeda"],
    "belum melapor": ["mati", "– Belum melapor"], "tanpa jadwal": ["mati", "– Tanpa jadwal"],
  };
  const IKON = { peringatan: "🚨", rapat: "🗣️", tanya: "💬", telat: "⏱️" };
  const grafik = {};

  const fmtWaktu = (t) => new Date(t).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const relatif = (t) => {
    if (!t) return "–";
    const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
    return m < 2 ? "baru saja" : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`;
  };
  const hariLabel = (d) => new Date(d + "T00:00:00+07:00").toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", weekday: "short", day: "numeric" });

  function kosong(pesan) {
    $("lapIsi").hidden = true;
    $("lapKosong").hidden = false;
    $("lapKosong").innerHTML = pesan;
  }

  function kpi(D) {
    const T = D.total, telatNama = D.agen.filter((a) => a.telat.total).sort((a, b) => b.telat.total - a.telat.total).map((a) => a.nama);
    const kartu = [
      ["Laporan", T.laporan, "peringatan + jawaban rapat"],
      ["Peringatan", T.peringatan, T.simulasi ? `termasuk ${T.simulasi} kejadian uji` : "dari watchdog agent"],
      ["Rapat & tanya-tim", T.rapat + T.tanya, `${T.rapat} rapat · ${T.tanya} tanya-tim`],
      ["Keterlambatan", T.telat, telatNama.length ? `terbanyak: ${telatNama.slice(0, 2).join(", ")}` : "semua tepat waktu"],
    ];
    $("lapKpi").innerHTML = kartu.map(([k, v, d]) => `<div><div class="k">${k}</div><div class="v">${v}</div><div class="d">${esc(d)}</div></div>`).join("");
  }

  function namaAgen(D) { return Object.fromEntries(D.agen.map((a) => [a.id, a])); }

  // ujung atas tumpukan dibulatkan 4px; segmen di bawahnya rata (celah 2px warna permukaan sebagai pemisah)
  const radiusAtas = (ctx) => {
    const { dataIndex: i, datasetIndex: ds, chart } = ctx;
    const atas = chart.data.datasets.map((d, k) => (d.data[i] > 0 && chart.isDatasetVisible(k) ? k : -1)).reduce((a, b) => Math.max(a, b), -1);
    return ds === atas ? { topLeft: 4, topRight: 4 } : 0;
  };

  function grafikLaporan(D, A) {
    const ids = URUT.filter((id) => A[id]);
    $("lapLegend").innerHTML = ids.map((id) => `<span><i style="background:${WARNA[id]}"></i>${esc(A[id].emoji)} ${esc(A[id].nama)}</span>`).join("");
    const data = {
      labels: D.harian.tanggal.map(hariLabel),
      datasets: ids.map((id) => ({ label: `${A[id].nama}`, data: D.harian.laporan[id] || [], backgroundColor: WARNA[id],
        borderColor: "#ffffff", borderWidth: { top: 2 }, borderSkipped: "bottom", borderRadius: radiusAtas, maxBarThickness: 46 })),
    };
    grafik.laporan?.destroy();
    grafik.laporan = new Chart($("chLaporan"), {
      type: "bar", data,
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { display: false },
          tooltip: { itemSort: (a, b) => b.datasetIndex - a.datasetIndex, filter: (i) => i.raw > 0,
            callbacks: { footer: (items) => `Total ${items.reduce((s, i) => s + i.raw, 0)} laporan` } } },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: INK2 } },
          y: { stacked: true, beginAtZero: true, ticks: { color: INK2, precision: 0 }, grid: { color: GARIS }, border: { display: false } },
        },
      },
    });
  }

  const labelUjung = {   // angka di ujung batang (label langsung; warna teks, bukan warna seri)
    id: "labelUjung",
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillStyle = "#0f172a";
      ctx.textBaseline = "middle";
      chart.getDatasetMeta(0).data.forEach((bar, i) => {
        const v = chart.data.datasets[0].data[i];
        ctx.fillText(v ? `${v}×` : "0", bar.x + 6, bar.y);
      });
      ctx.restore();
    },
  };

  function grafikTelat(D, A) {
    const ids = URUT.filter((id) => A[id]);
    grafik.telat?.destroy();
    grafik.telat = new Chart($("chTelat"), {
      type: "bar",
      data: { labels: ids.map((id) => `${A[id].emoji} ${A[id].nama}`),
        datasets: [{ data: ids.map((id) => A[id].telat.total), backgroundColor: ids.map((id) => WARNA[id]), borderRadius: { topRight: 4, bottomRight: 4 },
          borderSkipped: "left", maxBarThickness: 22 }] },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: false, layout: { padding: { right: 34 } },
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: (c) => {
            const t = A[ids[c.dataIndex]].telat;
            return [`${t.total}× terlambat`, `cek watchdog: ${t.cek}${t.maksJedaMenit ? ` (jeda terlama ${t.maksJedaMenit} mnt)` : ""}`,
              `jawaban lambat: ${t.jawabLambat}`, `tidak menjawab: ${t.tidakMenjawab}`, `dijawab Aang: ${t.dijawabAang}`];
          } } } },
        scales: {
          x: { beginAtZero: true, ticks: { color: INK2, precision: 0 }, grid: { color: GARIS }, border: { display: false } },
          y: { grid: { display: false }, ticks: { color: "#0f172a" } },
        },
      },
      plugins: [labelUjung],
    });
  }

  function tabel(D, A) {
    const ids = URUT.filter((id) => A[id]);
    const kepala = `<tr><th>Agent</th>${D.harian.tanggal.map((d) => `<th>${hariLabel(d)}</th>`).join("")}<th>Total laporan</th><th>Terlambat</th></tr>`;
    const baris = ids.map((id) => {
      const l = D.harian.laporan[id] || [];
      return `<tr><td>${esc(A[id].emoji)} ${esc(A[id].nama)}</td>${l.map((v) => `<td>${v}</td>`).join("")}<td>${A[id].laporan}</td><td>${A[id].telat.total}</td></tr>`;
    }).join("");
    $("lapTabel").innerHTML = `<table>${kepala}${baris}</table>`;
  }

  function kartuAgen(D, A) {
    const ids = ["aang", ...URUT.filter((id) => id !== "aang")].filter((id) => A[id]);
    $("lapAgen").innerHTML = ids.map((id) => {
      const a = A[id], [kls, teks] = KEADAAN[a.keadaan] || ["mati", a.keadaan];
      const t = a.telat, rinci = [t.cek && `${t.cek} cek telat`, t.jawabLambat && `${t.jawabLambat} jawaban lambat`, t.tidakMenjawab && `${t.tidakMenjawab} tidak menjawab`,
        t.dijawabAang && `${t.dijawabAang}× dijawab Aang`].filter(Boolean).join(" · ") || "tidak ada";
      // Jadwal bawaan dipakai bila VPS tidak bisa membaca intervalnya (mis. format jadwal Hermes berbeda).
      const menit = a.jadwal?.menit || { aang: 30, banyu: 15, semilir: 60, geni: 30, sinar: 30, lindu: 5 }[a.id];
      const jad = a.jadwal ? `${menit ? `tiap ${menit >= 60 ? menit / 60 + " jam" : menit + " menit"}` : "terjadwal"}${a.jadwal.aktif === false ? " (dijeda)" : ""}` : "–";
      const p = a.peringatanTerakhir;
      return `<article class="la-kartu" style="--warna:${WARNA[id]}">
        <div class="la-atas"><div class="la-nama"><b>${esc(a.emoji)} ${esc(a.nama)}</b><span>${esc(a.bidang)}</span></div><span class="la-chip ${kls}">${teks}</span></div>
        <div class="la-angka"><div><b>${a.laporan}</b><span>laporan</span></div><div><b>${a.peringatan}</b><span>peringatan</span></div><div><b>${t.total}</b><span>terlambat</span></div></div>
        <div class="la-baris"><span>Jadwal cek</span><span>${jad}</span></div>
        <div class="la-baris"><span>Cek terakhir</span><span>${relatif(a.terakhirCek)}</span></div>
        <div class="la-baris"><span>Tepat waktu</span><span>${a.tepatWaktuPersen == null ? "–" : a.tepatWaktuPersen + "%"} dari ${a.cek} cek</span></div>
        <div class="la-baris"><span>Jawaban di rapat</span><span>${a.jawaban}${a.rataResponsDetik ? ` · rata-rata ${a.rataResponsDetik} dtk` : ""}</span></div>
        <div class="la-baris"><span>Keterlambatan</span><span>${rinci}</span></div>
        <div class="la-akhir">${p ? `<b>Peringatan terakhir</b> (${relatif(p.t)}${p.sim ? ", uji" : ""}): ${esc(p.judul)}` : "Belum ada peringatan 7 hari terakhir."}</div>
      </article>`;
    }).join("");
  }

  function linimasa(D, A) {
    if (!D.kejadian.length) { $("lapLini").innerHTML = `<li><span></span><span></span><span>Belum ada kejadian tercatat.</span></li>`; return; }
    const semua = $("lapLini").dataset.semua === "1";
    const daftar = semua ? D.kejadian : D.kejadian.slice(0, 10);
    $("lapLini").innerHTML = daftar.map((k) => {
      const a = A[k.agen] || { emoji: "", nama: k.agen };
      const tag = (k.sim ? `<span class="ll-tag">uji</span>` : "") + (k.status ? `<span class="ll-tag st">${LABEL[k.status] || esc(k.status)}</span>` : "")
        + (k.jenis === "telat" ? `<span class="ll-tag telat">terlambat</span>` : "");
      const jenis = k.jenis === "rapat" ? "Rapat" : k.jenis === "tanya" ? "Tanya-tim" : "";
      const peserta = k.peserta?.length ? ` · ${k.peserta.map((p) => A[p]?.nama || p).join(", ")}` : "";
      return `<li><span class="ll-waktu">${fmtWaktu(k.t)}</span><span class="ll-ikon" aria-hidden="true">${IKON[k.jenis] || "•"}</span>
        <div><div class="ll-judul">${jenis ? `<b>${jenis}:</b> ` : `${esc(a.emoji)} <b>${esc(a.nama)}</b> · `}${esc(k.judul)}${peserta ? `<span class="ll-kes">${esc(peserta)}</span>` : ""}${tag}</div>
        ${k.kesimpulan ? `<div class="ll-kes">${esc(a.emoji)} Kesimpulan Aang: ${esc(k.kesimpulan)}</div>` : ""}</div></li>`;
    }).join("");
    const tombol = $("lapLiniSemua");
    tombol.hidden = D.kejadian.length <= 10;
    tombol.textContent = semua ? "Tampilkan 10 terbaru" : `Tampilkan semua (${D.kejadian.length})`;
    tombol.onclick = () => { $("lapLini").dataset.semua = semua ? "" : "1"; linimasa(D, A); };
  }

  async function muat() {
    try {
      const r = await fetch("/api/aktivitas-agent", { cache: "no-store" });
      const D = await r.json();
      if (D.kosong || !D.agen) {
        $("lapWaktu").textContent = "";
        return kosong(D.tersedia && !D.tersedia.token
          ? "Laporan tim belum diaktifkan: isi <b>AKTIVITAS_TOKEN</b> di Vercel dan di .env Aang (VPS), lalu jalankan cron <code>aktivitas-sinkron</code>."
          : "Belum ada laporan dari tim. Rangkuman muncul setelah Aang mengirimnya dari VPS (cron <code>aktivitas-sinkron</code> tiap 10 menit, atau setelah rapat).");
      }
      $("lapKosong").hidden = true;
      $("lapIsi").hidden = false;
      $("lapWaktu").textContent = `diperbarui ${relatif(D.dibuat)} · ${fmtWaktu(D.dibuat)} WIB`;
      $("lapRingkas").textContent = D.ringkasan;
      window.dispatchEvent(new CustomEvent("aktivitas", { detail: D }));   // dipakai kantor virtual (riwayat rapat, aktivitas agent)
      const A = namaAgen(D);
      kpi(D); grafikLaporan(D, A); grafikTelat(D, A); tabel(D, A); kartuAgen(D, A); linimasa(D, A);
    } catch (e) {
      kosong("Laporan tim tidak bisa dimuat saat ini. Coba muat ulang.");
    }
  }
  muat();
  setInterval(muat, 5 * 60 * 1000);
  $("dMuat")?.addEventListener("click", muat);
})();
