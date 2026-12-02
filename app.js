/* SIMPEG — Sistem Informasi Pegawai · aplikasi web (GitHub Pages) */
(function () {
  'use strict';
  var CFG = window.SIMPEG_CONFIG || {};
  var K = window.Karier;
  var XLSX_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

  // ============================== STATE ==============================
  var S = {
    token: null, user: null, info: null,
    data: null,        // {pegawai:[], publikasi:[], server}
    rows: [],          // [{p, a, pubs}]
    // filter terpisah untuk dosen dan tendik; S.filters menunjuk ke mode aktif
    filtersBy: {
      Dosen: { jenis: 'Dosen', unit: '', prodi: '', jafung: '', pendidikan: '', status: '', jk: '', serdos: '', kesiapan: '', aktif: 'Aktif', q: '' },
      Tendik: { jenis: 'Tendik', unit: '', bagian: '', tugas: '', pendidikan: '', status: '', golongan: '', jk: '', aktif: 'Aktif', q: '' }
    },
    mode: 'Dosen',
    today: new Date()
  };
  S.filters = S.filtersBy.Dosen;
  try {
    S.token = localStorage.getItem('simpeg_token');
    S.user = JSON.parse(localStorage.getItem('simpeg_user') || 'null');
    var fsaved = JSON.parse(localStorage.getItem('simpeg_filters2') || 'null');
    if (fsaved) ['Dosen', 'Tendik'].forEach(function (j) { if (fsaved[j]) Object.assign(S.filtersBy[j], fsaved[j], { jenis: j, q: '' }); });
  } catch (e) { }

  var LABEL = {
    jenis: 'Jenis pegawai', status_aktif: 'Status keaktifan', nidn: 'NIDN', nuptk: 'NUPTK', npp: 'NPP/NIP', nama: 'Nama lengkap & gelar',
    unit: 'Unit kerja / Fakultas', prodi: 'Program studi', jk: 'Jenis kelamin', pendidikan: 'Pendidikan terakhir',
    pendidikan_lulus: 'Pendidikan & tahun lulus', tahun_doktor: 'Tahun lulus doktor', tmt_pegawai: 'TMT pegawai (diangkat)',
    status_kepegawaian: 'Status kepegawaian', tgl_pensiun: 'Tanggal pensiun', tempat_lahir: 'Tempat lahir', tgl_lahir: 'Tanggal lahir',
    pangkat: 'Pangkat, golongan/ruang', golongan: 'Golongan', jafung: 'Jabatan akademik (JAD)', ak: 'Angka kredit (SK JAD)',
    tmt_jafung: 'TMT JAD terakhir', ak_terkini: 'AK kumulatif terkini', tgl_pak: 'Tanggal PAK terkini', serdos_no: 'Nomor sertifikat pendidik',
    ttl: 'Tempat, tanggal lahir', serdos_thn: 'Tahun serdos', jabatan_tugas: 'Jabatan / tugas tambahan', alamat: 'Alamat (KTP)', kodepos: 'Kode pos', email: 'Email', hp: 'Nomor HP/WA',
    sinta_id: 'SINTA ID', scopus_id: 'Scopus Author ID', gs_id: 'Google Scholar ID', wos_id: 'WoS ResearcherID', orcid: 'ORCID',
    bkd_ok: 'BKD 4 semester terpenuhi', skp_ok: 'SKP "Baik" 2 tahun', syarat_tambahan: 'Syarat tambahan Profesor', catatan: 'Catatan admin',
    bagian: 'Bagian', kelompok_tugas: 'Kelompok tugas', tahun_lulus: 'Tahun lulus', alumni_pt: 'Perguruan tinggi/sekolah asal', sertifikasi: 'Sertifikat & pelatihan'
  };
  // istilah yang berbeda untuk dosen dan tendik
  var LABEL_JENIS = {
    Dosen: { unit: 'Fakultas', jabatan_tugas: 'Tugas tambahan (struktural)', pangkat: 'Pangkat, golongan/ruang (inpassing)' },
    Tendik: { unit: 'Unit kerja', jabatan_tugas: 'Jabatan', pangkat: 'Pangkat, golongan/ruang' }
  };
  function lbl(k, jenis) { var j = LABEL_JENIS[jenis || 'Dosen'] || {}; return j[k] || LABEL[k] || k; }
  function isTendik(p) { return (p && p.jenis) === 'Tendik'; }
  function namaJenis(j, panjang) { return j === 'Tendik' ? (panjang ? 'tenaga kependidikan (tendik)' : 'tendik') : 'dosen'; }
  function setMode(j) {
    if (j !== 'Dosen' && j !== 'Tendik') j = 'Dosen';
    S.mode = j; S.filters = S.filtersBy[j];
  }
  function simpanFilter() { try { localStorage.setItem('simpeg_filters2', JSON.stringify(S.filtersBy)); } catch (e) { } }
  function modeAda(j) {
    if (S.user && /^Jenis:/.test(S.user.lingkup || '')) return S.user.lingkup.indexOf(j) >= 0;
    if (!S.rows.length) return j === 'Dosen' || !S.data;
    return S.rows.some(function (r) { return (r.p.jenis || 'Dosen') === j; });
  }
  function link(j, page) { return '#/' + (j === 'Tendik' ? 'tendik' : 'dosen') + (page && page !== 'dashboard' ? '/' + page : ''); }
  function linkList(p) { return link(p && p.jenis === 'Tendik' ? 'Tendik' : 'Dosen', 'data'); }
  var F_TGL = ['tmt_pegawai', 'tgl_pensiun', 'tgl_lahir', 'tmt_jafung', 'tgl_pak'];
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var JAB_KEYS = [
    { key: 'TP', label: 'Tenaga Pengajar', color: 'var(--j-tp)' }, { key: 'AA', label: 'Asisten Ahli', color: 'var(--j-aa)' },
    { key: 'L', label: 'Lektor', color: 'var(--j-l)' }, { key: 'LK', label: 'Lektor Kepala', color: 'var(--j-lk)' }, { key: 'GB', label: 'Profesor', color: 'var(--j-gb)' }
  ];

  // ============================== UTIL ==============================
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtTgl(s) {
    var d = s instanceof Date ? s : K.tgl(s);
    if (!d) return '–';
    return d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function fmtWaktu(s) { if (!s) return '–'; var d = K.tgl(s); return d ? fmtTgl(d) + (String(s).length > 10 ? ' ' + String(s).slice(11, 16) : '') : esc(s); }
  function fmtNum(n, dig) { if (n == null || n === '' || isNaN(n)) return '–'; return Number(n).toLocaleString('id-ID', { maximumFractionDigits: dig == null ? 0 : dig }); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function inisial(n) { return String(n || '?').split(',')[0].trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase(); }
  // "S U P R I Y A N T O" (penulisan berspasi di biodata) ditampilkan "SUPRIYANTO"
  function rapat(n) { return String(n || '').replace(/(^|\s)((?:[A-Za-z] ){2,}[A-Za-z])(?=\s|,|$)/g, function (m, a, b) { return a + b.replace(/ /g, ''); }); }
  function namaPendek(n) { return rapat(String(n || '').split(',')[0].trim()); }
  function bool(v) { return v === true || v === 'TRUE' || v === 1 || v === '1'; }
  function sortBy(arr, fn, desc) { return arr.slice().sort(function (a, b) { var x = fn(a), y = fn(b); if (x == null) x = desc ? -Infinity : Infinity; if (y == null) y = desc ? -Infinity : Infinity; return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1); }); }
  function median(arr) { var a = arr.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); if (!a.length) return null; var m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function sisaTeks(a) {
    if (!a.pensiun) return a.pensiunSumber === 'kontrak' ? '<span class="muted">mengikuti kontrak</span>' : '–';
    if (a.sudahPensiun) return '<span class="warnline">sudah lewat</span>';
    var s = a.sisaKerja; var cls = s.totalBulan < 12 ? 'warnline' : (s.totalBulan < 36 ? 'soon' : '');
    return '<span class="' + cls + '">' + K.fmtMasa(s) + '</span>';
  }
  function jabBadge(j) { var s = K.SINGKAT[j] || 'TP'; return '<span class="badge jab jab-' + s + '" title="' + esc(j || 'Tenaga Pengajar') + '">' + s + '</span>'; }
  function jabBadgeLong(j) { var s = K.SINGKAT[j] || 'TP'; return '<span class="badge jab jab-' + s + '">' + esc(j || 'Tenaga Pengajar') + '</span>'; }
  function kesiapanBadge(a) {
    switch (a.kesiapan) {
      case 'Memenuhi': return '<span class="st st-ok">✓ Memenuhi syarat</span>';
      case 'Perlu verifikasi': return '<span class="st st-cek">! Perlu verifikasi</span>';
      case 'Belum': return '<span class="st st-kurang" title="' + esc((a.kurang || []).join('\n')) + '">○ Belum (' + (a.kurang || []).length + ')</span>';
      case 'Puncak': return '<span class="st st-top">★ Profesor</span>';
      case 'Belum JAD': return '<span class="st st-bad">Belum ber-JAD</span>';
      default: return '';
    }
  }
  function ico(st, title) {
    var m = { ok: '✓', cek: '!', kurang: '✕', na: '–' }[st] || '–';
    return '<span class="ico ' + (st || 'na') + '" data-tip="' + esc(title || '') + '">' + m + '</span>';
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }

  function toast(msg, err) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = 'toast' + (err ? ' err' : ''); }, err ? 5000 : 2800);
  }

  function modal(html, opts) {
    opts = opts || {};
    var root = $('#modal-root');
    var bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
    root.appendChild(bg);
    var close = function () { bg.remove(); document.removeEventListener('keydown', onKey); if (opts.onClose) opts.onClose(); };
    var onKey = function (e) { if (e.key === 'Escape' && !opts.sticky) close(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', function (e) { if (e.target === bg && !opts.sticky) close(); });
    $$('[data-close]', bg).forEach(function (b) { b.addEventListener('click', close); });
    var m = $('.modal', bg);
    var f = $('input,select,textarea', m); if (f && !opts.noFocus) setTimeout(function () { f.focus(); }, 30);
    return { el: m, close: close };
  }
  function konfirmasi(judul, pesan, label, danger) {
    return new Promise(function (res) {
      var m = modal('<h2>' + esc(judul) + '</h2><p>' + pesan + '</p><div class="actions"><button class="btn" data-close>Batal</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" id="ya">' + esc(label || 'Ya') + '</button></div>');
      $('#ya', m.el).onclick = function () { m.close(); res(true); };
      $$('[data-close]', m.el).forEach(function (b) { b.addEventListener('click', function () { res(false); }); });
    });
  }

  // ============================== API ==============================
  function api(action, data) {
    if (!CFG.API_URL || /GANTI_DENGAN/.test(CFG.API_URL)) return Promise.reject(new Error('URL API belum diatur di config.js.'));
    return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, data: data || {}, token: S.token }) })
      .then(function (r) { if (!r.ok) throw new Error('Server merespons ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j.ok) {
          if (/Sesi/.test(j.error || '') && S.token) { logout(true); }
          throw new Error(j.error || 'Terjadi kesalahan.');
        }
        return j.data;
      });
  }
  function busy(btn, p) {
    if (!btn) return p;
    var old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '⏳ ' + old;
    return p.then(function (x) { btn.disabled = false; btn.innerHTML = old; return x; }, function (e) { btn.disabled = false; btn.innerHTML = old; throw e; });
  }
  function gagal(e) { toast(e.message || String(e), true); }

  function simpanSesi() {
    try { localStorage.setItem('simpeg_token', S.token || ''); localStorage.setItem('simpeg_user', JSON.stringify(S.user)); } catch (e) { }
  }
  function logout(expired) {
    S.token = null; S.user = null; S.data = null; S.rows = []; S.saya = null;
    try { localStorage.removeItem('simpeg_token'); localStorage.removeItem('simpeg_user'); } catch (e) { }
    if (expired) toast('Sesi berakhir. Silakan masuk kembali.', true);
    location.hash = '#/login';
    render();
  }
  function isAdmin() { return S.user && S.user.peran === 'admin'; }
  function isPimpinan() { return S.user && (S.user.peran === 'pimpinan' || S.user.peran === 'admin'); }

  // ============================== DATA ==============================
  function loadData(force) {
    if (S.data && !force) return Promise.resolve(S.data);
    return api('dataPegawai').then(function (d) {
      S.data = d;
      var byPeg = {};
      d.publikasi.forEach(function (x) { (byPeg[x.pegawai_id] = byPeg[x.pegawai_id] || []).push(x); });
      S.today = d.server ? (K.tgl(d.server) || new Date()) : new Date();
      S.rows = d.pegawai.map(function (p) {
        var pubs = byPeg[p.id] || [];
        return { p: p, pubs: pubs, a: K.analisa(p, pubs, S.today, S.info) };
      });
      updateNav();
      return d;
    });
  }
  function opsiUnik(field, rows) {
    var m = {}; (rows || S.rows).forEach(function (r) { var v = r.p[field]; if (v !== '' && v != null) m[v] = (m[v] || 0) + 1; });
    return Object.keys(m).sort();
  }
  function filtered(ignore) {
    var f = S.filters, q = f.q.trim().toLowerCase();
    return S.rows.filter(function (r) {
      var p = r.p, a = r.a;
      if (f.jenis && p.jenis !== f.jenis && ignore !== 'jenis') return false;
      if (f.aktif && (p.status_aktif || 'Aktif') !== f.aktif) return false;
      if (f.unit && p.unit !== f.unit) return false;
      if (f.prodi && p.prodi !== f.prodi) return false;
      if (f.bagian && p.bagian !== f.bagian) return false;
      if (f.tugas && a.tugasKel !== f.tugas) return false;
      if (f.golongan && (f.golongan === '-' ? !!p.golongan : String(p.golongan || '').split('/')[0] !== f.golongan)) return false;
      if (f.jafung && (p.jafung || 'Tenaga Pengajar') !== f.jafung) return false;
      if (f.pendidikan && p.pendidikan !== f.pendidikan) return false;
      if (f.status && p.status_kepegawaian !== f.status) return false;
      if (f.jk && p.jk !== f.jk) return false;
      if (f.serdos === 'ya' && !p.serdos_no) return false;
      if (f.serdos === 'tidak' && p.serdos_no) return false;
      if (f.kesiapan && a.kesiapan !== f.kesiapan) return false;
      if (q && (String(p.nama) + ' ' + p.npp + ' ' + p.nidn + ' ' + p.nuptk + ' ' + p.jabatan_tugas + ' ' + (p.bagian || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function filterBar(onChange, opts) {
    opts = opts || {};
    var f = S.filters, tendik = S.mode === 'Tendik';
    var mine = S.rows.filter(function (r) { return (r.p.jenis || 'Dosen') === S.mode; });
    var rowsU = f.unit ? mine.filter(function (r) { return r.p.unit === f.unit; }) : mine;
    var sel = function (key, label, values, labels) {
      return '<select data-f="' + key + '" title="' + esc(label) + '"><option value="">' + esc(label) + ': semua</option>' +
        values.map(function (v, i) { return '<option value="' + esc(v) + '"' + (String(f[key]) === String(v) ? ' selected' : '') + '>' + esc(labels ? labels[i] : v) + '</option>'; }).join('') + '</select>';
    };
    var urutPend = function (arr) { return arr.sort(function (a, b) { return K.PEND_URUT.indexOf(a) - K.PEND_URUT.indexOf(b); }); };
    var html = '<div class="filters" id="filters">';
    if (!tendik) {
      html += sel('unit', 'Fakultas', opsiUnik('unit', mine)) + sel('prodi', 'Prodi', opsiUnik('prodi', rowsU)) +
        sel('jafung', 'JAD', K.JENJANG) + sel('pendidikan', 'Pendidikan', urutPend(opsiUnik('pendidikan', mine))) +
        sel('status', 'Status', opsiUnik('status_kepegawaian', mine)) + sel('jk', 'JK', ['Laki-laki', 'Perempuan']) +
        sel('serdos', 'Serdos', ['ya', 'tidak'], ['Sudah serdos', 'Belum serdos']) +
        (!opts.noKesiapan ? sel('kesiapan', 'Kesiapan naik JAD', ['Memenuhi', 'Perlu verifikasi', 'Belum', 'Belum JAD', 'Puncak'], ['Memenuhi syarat', 'Perlu verifikasi', 'Belum memenuhi', 'Belum ber-JAD', 'Profesor']) : '');
    } else {
      var tugas = {}; mine.forEach(function (r) { tugas[r.a.tugasKel] = 1; });
      html += sel('unit', 'Unit kerja', opsiUnik('unit', mine)) + sel('bagian', 'Bagian', opsiUnik('bagian', rowsU)) +
        sel('tugas', 'Kelompok tugas', Object.keys(tugas).sort()) + sel('pendidikan', 'Pendidikan', urutPend(opsiUnik('pendidikan', mine))) +
        sel('status', 'Status', opsiUnik('status_kepegawaian', mine)) +
        sel('golongan', 'Golongan', ['II', 'III', 'IV', '-'], ['Gol. II', 'Gol. III', 'Gol. IV', 'Tanpa golongan']) + sel('jk', 'JK', ['Laki-laki', 'Perempuan']);
    }
    html += sel('aktif', 'Keaktifan', ['Aktif', 'Tugas Belajar', 'Pensiun', 'Keluar']) +
      '<input type="search" data-f="q" placeholder="' + (tendik ? 'Cari nama / NPP / jabatan…' : 'Cari nama / NPP / NIDN…') + '" value="' + esc(f.q) + '">' +
      '<button class="btn sm ghost" id="fReset" title="Hapus semua filter">Reset</button>' +
      '<span class="count" id="fCount"></span></div>';
    var bind = function (root) {
      $$('[data-f]', root).forEach(function (el) {
        var h = function () {
          var k = el.getAttribute('data-f'); f[k] = el.value;
          if (k === 'unit') { f.prodi = ''; if ('bagian' in f) f.bagian = ''; }
          simpanFilter();
          if (k === 'unit') { var fb = $('#filters', root); fb.outerHTML = filterBar(onChange, opts).html; bind(root); }
          onChange();
        };
        el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', el.tagName === 'INPUT' ? debounce(h, 200) : h);
      });
      $('#fReset', root).onclick = function () {
        Object.keys(f).forEach(function (k) { if (k !== 'jenis') f[k] = ''; }); f.aktif = 'Aktif';
        simpanFilter();
        var fb = $('#filters', root); fb.outerHTML = filterBar(onChange, opts).html; bind(root); onChange();
      };
    };
    return { html: html, bind: bind };
  }
  function totalMode() { return S.rows.filter(function (r) { return (r.p.jenis || 'Dosen') === S.mode; }).length; }
  function setCount(n) { var c = $('#fCount'); if (c) c.textContent = n + ' dari ' + totalMode() + ' ' + namaJenis(S.mode); }

  // ============================== CHARTS ==============================
  // Batang horizontal bertumpuk (komposisi). rows: [{label, parts:{key:n}}]
  function chartStack(rows, keys, opts) {
    opts = opts || {};
    var W = 640, lw = opts.labelW || 70, bh = 22, gap = 10, top = 4;
    var max = Math.max.apply(null, rows.map(function (r) { return keys.reduce(function (s, k) { return s + (r.parts[k.key] || 0); }, 0); }).concat([1]));
    var plotW = W - lw - 44;
    var H = top + rows.length * (bh + gap);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.aria || 'Grafik') + '">';
    rows.forEach(function (r, i) {
      var y = top + i * (bh + gap), x = lw, tot = 0;
      svg += '<text class="lbl" x="' + (lw - 8) + '" y="' + (y + bh / 2 + 4) + '" text-anchor="end">' + esc(r.label) + '</text>';
      keys.forEach(function (k) {
        var v = r.parts[k.key] || 0; if (!v) return;
        var w = v / max * plotW;
        svg += '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + Math.max(1, w - 2).toFixed(1) + '" height="' + bh + '" rx="3" fill="' + k.color + '" data-tip="' + esc(r.label + '|' + k.label + ': ' + v) + '"/>';
        x += w; tot += v;
      });
      svg += '<text class="val" x="' + (x + 6).toFixed(1) + '" y="' + (y + bh / 2 + 4) + '">' + tot + '</text>';
    });
    svg += '</svg>';
    var legend = '<div class="legend">' + keys.map(function (k) { return '<span><i style="background:' + k.color + '"></i>' + esc(k.label) + '</span>'; }).join('') + '</div>';
    return '<div class="chart">' + legend + svg + '</div>';
  }
  // Batang vertikal. items: [{label, value, tip}]
  function chartBars(items, opts) {
    opts = opts || {};
    var W = 640, H = opts.h || 200, pb = 26, pt = 18, pl = 30;
    var max = Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
    var stp = max > 10 ? 10 : 2, nice = Math.max(2, Math.ceil(max / stp) * stp);
    var plotH = H - pb - pt, plotW = W - pl - 4;
    var bw = plotW / items.length;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.aria || 'Grafik') + '">';
    [0, 0.5, 1].forEach(function (t) {
      var y = pt + plotH * (1 - t);
      svg += '<line class="grid" x1="' + pl + '" x2="' + W + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(nice * t) + '</text>';
    });
    items.forEach(function (d, i) {
      var h = d.value / nice * plotH, x = pl + i * bw + Math.min(bw * 0.18, 14), w = bw - 2 * Math.min(bw * 0.18, 14);
      var y = pt + plotH - h;
      svg += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(2, w).toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="3" fill="' + (d.color || opts.color || 'var(--bar)') + '" data-tip="' + esc(d.tip || (d.label + '|' + d.value)) + '"/>';
      if (d.value && items.length <= 16) svg += '<text class="val" x="' + (x + w / 2).toFixed(1) + '" y="' + (y - 5).toFixed(1) + '" text-anchor="middle">' + d.value + '</text>';
      svg += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(d.label) + '</text>';
    });
    return '<div class="chart">' + svg + '</svg></div>';
  }
  // Batang vertikal bertumpuk per kategori (mis. pensiun per tahun per JAD)
  function chartStackCols(cols, keys, opts) {
    opts = opts || {};
    var W = opts.w || 640, H = opts.h || 220, pb = 26, pt = 18, pl = 30;
    var tot = cols.map(function (c) { return keys.reduce(function (s, k) { return s + (c.parts[k.key] || 0); }, 0); });
    var max = Math.max.apply(null, tot.concat([1]));
    var nice = Math.max(2, Math.ceil(max / 2) * 2);
    var plotH = H - pb - pt, plotW = W - pl - 4, bw = plotW / cols.length, pad = Math.min(bw * 0.2, 12);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.aria || 'Grafik') + '">';
    [0, 0.5, 1].forEach(function (t) { var y = pt + plotH * (1 - t); svg += '<line class="grid" x1="' + pl + '" x2="' + W + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(nice * t) + '</text>'; });
    cols.forEach(function (c, i) {
      var x = pl + i * bw + pad, w = bw - 2 * pad, y = pt + plotH;
      keys.forEach(function (k) {
        var v = c.parts[k.key] || 0; if (!v) return;
        var h = v / nice * plotH; y -= h;
        svg += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(1, h - 2).toFixed(1) + '" rx="2" fill="' + k.color + '" data-tip="' + esc(c.label + '|' + k.label + ': ' + v + (c.names && c.names[k.key] ? '|' + c.names[k.key].slice(0, 8).join(', ') + (c.names[k.key].length > 8 ? ', …' : '') : '')) + '"/>';
      });
      if (tot[i]) svg += '<text class="val" x="' + (x + w / 2).toFixed(1) + '" y="' + (y - 5).toFixed(1) + '" text-anchor="middle">' + tot[i] + '</text>';
      svg += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(c.label) + '</text>';
    });
    var legend = '<div class="legend">' + keys.map(function (k) { return '<span><i style="background:' + k.color + '"></i>' + esc(k.label) + '</span>'; }).join('') + '</div>';
    return '<div class="chart">' + legend + svg + '</svg></div>';
  }
  // Batang horizontal berperingkat. items: [{label, value, tip}]
  function chartRank(items, opts) {
    opts = opts || {};
    var W = 640, lw = opts.labelW || 190, bh = 16, gap = 8;
    var max = Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
    var H = items.length * (bh + gap) + 4, plotW = W - lw - 40;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.aria || 'Peringkat') + '">';
    items.forEach(function (d, i) {
      var y = 2 + i * (bh + gap), w = d.value / max * plotW;
      svg += '<text class="lbl" x="' + (lw - 8) + '" y="' + (y + bh / 2 + 4) + '" text-anchor="end">' + esc(d.label.length > 30 ? d.label.slice(0, 29) + '…' : d.label) + '</text>';
      svg += '<rect x="' + lw + '" y="' + y + '" width="' + Math.max(2, w).toFixed(1) + '" height="' + bh + '" rx="3" fill="' + (opts.color || 'var(--bar)') + '" data-tip="' + esc(d.tip || (d.label + '|' + d.value)) + '"/>';
      svg += '<text class="val" x="' + (lw + w + 6).toFixed(1) + '" y="' + (y + bh / 2 + 4) + '">' + fmtNum(d.value, 1) + '</text>';
    });
    return '<div class="chart">' + svg + '</svg></div>';
  }
  function spark(pts) {
    var v = pts.map(function (x) { return x[1]; }).filter(function (x) { return x != null; });
    if (v.length < 2) return '';
    var W = 60, H = 18, mn = Math.min.apply(null, v), mx = Math.max.apply(null, v), rg = mx - mn || 1;
    var d = v.map(function (y, i) { return (i ? 'L' : 'M') + (i / (v.length - 1) * (W - 4) + 2).toFixed(1) + ',' + (H - 3 - (y - mn) / rg * (H - 6)).toFixed(1); }).join('');
    return '<svg class="spark" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" data-tip="' + esc('Tren H-index Scopus|' + pts.map(function (x) { return x[0] + ': ' + (x[1] == null ? '–' : x[1]); }).slice(-6).join('|')) + '"><path d="' + d + '" fill="none" stroke="var(--bar)" stroke-width="2" stroke-linecap="round"/></svg>';
  }
  function chartLine(series, opts) {
    // series: [{name, color, pts:[[label, value]]}]
    opts = opts || {};
    var labels = series[0].pts.map(function (p) { return p[0]; });
    var W = 640, H = 200, pl = 30, pb = 26, pt = 14;
    var all = []; series.forEach(function (s) { s.pts.forEach(function (p) { if (p[1] != null) all.push(p[1]); }); });
    var max = Math.max.apply(null, all.concat([1])), nice = Math.max(2, Math.ceil(max / (max > 10 ? 10 : 2)) * (max > 10 ? 10 : 2));
    var plotW = W - pl - 10, plotH = H - pb - pt;
    var X = function (i) { return pl + (labels.length === 1 ? plotW / 2 : i / (labels.length - 1) * plotW); };
    var Y = function (v) { return pt + plotH * (1 - v / nice); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.aria || 'Tren') + '">';
    [0, 0.5, 1].forEach(function (t) { var y = pt + plotH * (1 - t); svg += '<line class="grid" x1="' + pl + '" x2="' + W + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(nice * t) + '</text>'; });
    var step = Math.max(1, Math.ceil(labels.length / 8));
    labels.forEach(function (l, i) { if (i % step === 0 || i === labels.length - 1) svg += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(l) + '</text>'; });
    series.forEach(function (s) {
      var d = '', started = false;
      s.pts.forEach(function (p, i) { if (p[1] == null) return; d += (started ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(p[1]).toFixed(1); started = true; });
      svg += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linejoin="round"/>';
      s.pts.forEach(function (p, i) { if (p[1] == null) return; svg += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="4" fill="' + s.color + '" stroke="#fff" stroke-width="2" data-tip="' + esc(p[0] + '|' + s.name + ': ' + p[1]) + '"/>'; });
    });
    var legend = '<div class="legend">' + series.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>';
    return '<div class="chart">' + legend + svg + '</svg></div>';
  }
  // Tooltip global
  document.addEventListener('mousemove', function (e) {
    var t = e.target.closest && e.target.closest('[data-tip]');
    var tip = $('#tip');
    if (!t || !t.getAttribute('data-tip')) { tip.hidden = true; return; }
    var parts = t.getAttribute('data-tip').split('|');
    tip.innerHTML = '<b>' + esc(parts[0]) + '</b>' + parts.slice(1).map(function (x) { return '<br>' + esc(x); }).join('');
    tip.hidden = false;
    var x = e.clientX + 14, y = e.clientY + 14;
    if (x + 290 > window.innerWidth) x = e.clientX - 290;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });

  // ============================== EXCEL ==============================
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = XLSX_CDN;
      s.onload = function () { res(window.XLSX); }; s.onerror = function () { rej(new Error('Gagal memuat pustaka Excel (SheetJS). Periksa koneksi internet.')); };
      document.head.appendChild(s);
    });
  }
  function unduhExcel(nama, sheets) {
    // sheets: [{name, rows: [[...]]}]
    return loadXlsx().then(function (X) {
      var wb = X.utils.book_new();
      sheets.forEach(function (s) {
        var ws = X.utils.aoa_to_sheet(s.rows);
        ws['!cols'] = (s.rows[0] || []).map(function (h, i) { var w = Math.max.apply(null, s.rows.slice(0, 200).map(function (r) { return String(r[i] == null ? '' : r[i]).length; })); return { wch: Math.min(50, Math.max(6, w + 2)) }; });
        X.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
      });
      X.writeFile(wb, nama);
    }).catch(gagal);
  }

  // ============================== NAV & ROUTER ==============================
  function updateNav() {
    var nav = $('#nav'), um = $('#usermenu');
    if (!S.user) { $('#topbar').hidden = true; return; }
    $('#topbar').hidden = false;
    if (S.info) $('#brandSub').textContent = S.info.instansi;
    var items = [];
    if (S.user.pegawai_id) items.push(['#/saya', 'Profil Saya']);
    var switcher = '';
    if (isPimpinan()) {
      var dAda = modeAda('Dosen'), tAda = modeAda('Tendik');
      if (S.mode === 'Dosen' && !dAda && tAda) setMode('Tendik');
      if (dAda && tAda) switcher = '<span class="modesw" role="tablist" aria-label="Kelompok pegawai">' +
        '<a href="' + link('Dosen', 'dashboard') + '" data-mode="Dosen"' + (S.mode === 'Dosen' ? ' class="on"' : '') + '>Dosen</a>' +
        '<a href="' + link('Tendik', 'dashboard') + '" data-mode="Tendik"' + (S.mode === 'Tendik' ? ' class="on"' : '') + '>Tendik</a></span>';
      if (S.mode === 'Tendik') items.push([link('Tendik'), 'Dashboard Tendik'], [link('Tendik', 'data'), 'Data Tendik'], [link('Tendik', 'pensiun'), 'Pensiun']);
      else items.push([link('Dosen'), 'Dashboard Dosen'], [link('Dosen', 'data'), 'Data Dosen'], [link('Dosen', 'jabatan'), 'Jabatan Akademik'], [link('Dosen', 'publikasi'), 'Publikasi & H-index'], [link('Dosen', 'pensiun'), 'Pensiun']);
    }
    if (isAdmin()) {
      var n = S.data && S.data.usulanMenunggu;
      items.push(['#/usulan', 'Usulan' + (n ? '<span class="dot">' + n + '</span>' : '')], ['#/impor', 'Impor'], ['#/akun', 'Akun'], ['#/log', 'Log']);
    }
    var h = location.hash.replace(/\/$/, '');
    var cur = /^#\/(dosen|tendik)/.test(h) ? h.split('/').slice(0, 3).join('/') : h.split('/').slice(0, 2).join('/');
    nav.innerHTML = switcher + items.map(function (it) { return '<a href="' + it[0] + '"' + (cur === it[0] ? ' class="on"' : '') + '>' + it[1] + '</a>'; }).join('');
    $$('[data-mode]', nav).forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var pg = (location.hash.match(/^#\/(?:dosen|tendik)\/(\w+)/) || [])[1] || 'dashboard';
        var j = a.getAttribute('data-mode');
        if (j === 'Tendik' && (pg === 'jabatan' || pg === 'publikasi')) pg = 'dashboard';
        location.hash = link(j, pg);
      };
    });
    var roleLbl = { admin: 'Admin', pimpinan: 'Pimpinan', pegawai: 'Pegawai' }[S.user.peran];
    um.innerHTML = '<button class="userbtn" id="ubtn"><span>' + esc(namaPendek(S.user.nama)) + '</span><span class="role">' + roleLbl + '</span></button>' +
      '<div class="dropdown" id="udrop" hidden><div class="tiny muted" style="padding:6px 12px">' + esc(S.user.username) + (S.user.lingkup ? ' · ' + esc(S.user.lingkup) : '') + '</div>' +
      '<button id="uPass">Ganti password</button><button id="uOut">Keluar</button></div>';
    $('#ubtn').onclick = function (e) { e.stopPropagation(); $('#udrop').hidden = !$('#udrop').hidden; };
    $('#uPass').onclick = function () { $('#udrop').hidden = true; formGantiPassword(false); };
    $('#uOut').onclick = function () { logout(); };
    $('#navtoggle').onclick = function () { nav.classList.toggle('open'); };
  }
  document.addEventListener('click', function () { var d = $('#udrop'); if (d) d.hidden = true; var n = $('#nav'); if (n) n.classList.remove('open'); });

  var ROUTES = {
    login: pgLogin, reset: pgReset, saya: pgSaya, pegawai: pgDetailRoute, usulan: pgUsulan, impor: pgImpor, akun: pgAkun, log: pgLog
  };
  // halaman per kelompok: #/dosen/<hal> dan #/tendik/<hal>
  var HAL = {
    Dosen: { dashboard: pgDashboard, data: pgPegawai, jabatan: pgJabatan, publikasi: pgPublikasi, pensiun: pgPensiun },
    Tendik: { dashboard: pgDashboard, data: pgPegawai, pensiun: pgPensiun }
  };
  // alamat lama (versi 1.0–1.1) tetap berfungsi
  var LAMA = { dashboard: '#/dosen', jabatan: '#/dosen/jabatan', publikasi: '#/dosen/publikasi', pensiun: '#/dosen/pensiun' };
  function beranda() { return isPimpinan() ? link(modeAda('Dosen') ? 'Dosen' : 'Tendik') : '#/saya'; }
  function pgDetailRoute(parts) { if (!parts[1]) { location.hash = link('Dosen', 'data'); return; } pgDetail(parts[1]); }
  function render() {
    var parts = location.hash.replace(/^#\/?/, '').replace(/\/$/, '').split('/');
    var r = parts[0];
    if (r === 'reset') return pgReset(parts);
    if (!S.token || !S.user) { if (r !== 'login') { location.hash = '#/login'; return; } return pgLogin(); }
    if (!r || r === 'login') { location.hash = beranda(); return; }
    if (LAMA[r]) { location.hash = LAMA[r]; return; }
    var key = r;
    if (r === 'dosen' || r === 'tendik') {
      if (!isPimpinan()) { location.hash = '#/saya'; return; }
      var j = r === 'dosen' ? 'Dosen' : 'Tendik', hal = parts[1] || 'dashboard';
      if (!HAL[j][hal]) { location.hash = link(j); return; }
      setMode(j); key = r + '/' + hal;
      if (render._last && render._last !== key) S.filters.q = '';
      render._last = key;
      updateNav(); window.scrollTo(0, 0);
      return HAL[j][hal](parts);
    }
    if (!ROUTES[r]) { location.hash = '#/'; return; }
    if (r === 'pegawai' && !isPimpinan()) { location.hash = '#/saya'; return; }
    if (['usulan', 'impor', 'akun', 'log'].indexOf(r) >= 0 && !isAdmin()) { location.hash = '#/'; return; }
    render._last = key;
    updateNav();
    window.scrollTo(0, 0);
    ROUTES[r](parts);
  }
  window.addEventListener('hashchange', render);

  function setApp(html) { $('#app').innerHTML = html; }
  function loading(msg) { setApp('<div class="boot">' + esc(msg || 'Memuat data…') + '</div>'); }
  function withData(fn) {
    if (S.data) return fn();
    loading();
    loadData().then(fn).catch(function (e) { setApp('<div class="card empty">Gagal memuat data: ' + esc(e.message) + '<br><br><button class="btn" onclick="location.reload()">Muat ulang</button></div>'); });
  }

  // ============================== LOGIN ==============================
  function pgLogin() {
    $('#topbar').hidden = true;
    var inst = (S.info && S.info.instansi) || 'Universitas Janabadra';
    setApp('<div class="login-wrap" style="margin:-22px -20px -60px"><div class="login-side"><div>' +
      '<svg viewBox="0 0 32 32" width="46" height="46"><rect width="32" height="32" rx="8" fill="#274a75"/><circle cx="16" cy="11" r="5" fill="#e9a23b"/><path d="M7 26c0-5 4-8 9-8s9 3 9 8z" fill="#fff"/></svg>' +
      '<h1>SIMPEG</h1><p>Sistem Informasi Pegawai ' + esc(inst) + ' — data dosen dan tenaga kependidikan dalam satu tempat.</p>' +
      '<ul><li>Ringkasan jabatan akademik, angka kredit, masa kerja, dan pensiun</li><li>Pemantauan H-index serta publikasi SINTA &amp; Scopus</li><li>Identifikasi syarat khusus kenaikan jabatan akademik</li><li>Setiap dosen dapat memperbarui datanya sendiri</li></ul></div>' +
      '<div class="foot">Acuan syarat JAD: Permendiktisaintek 52/2025 &amp; Kepmendiktisaintek 39/M/KEP/2026</div></div>' +
      '<div class="login-main"><div class="login-box"><h2>Masuk</h2><div class="muted">Gunakan NPP/username atau email.</div>' +
      '<form id="fLogin"><label class="f">Username / NPP / email<input name="username" autocomplete="username" required></label>' +
      '<label class="f">Password<input name="password" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn primary" style="justify-content:center;padding:11px">Masuk</button>' +
      '<a href="#" id="lupa" class="small">Lupa password?</a></form></div></div></div>');
    $('#fLogin').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      busy($('button', e.target), api('login', { username: fd.get('username'), password: fd.get('password') })).then(function (r) {
        S.token = r.token; S.user = r.user; simpanSesi();
        location.hash = beranda();
        render();
        if (r.user.harus_ganti) setTimeout(function () { formGantiPassword(true); }, 200);
      }).catch(gagal);
    };
    $('#lupa').onclick = function (e) {
      e.preventDefault();
      var m = modal('<h2>Lupa password</h2><p class="muted">Masukkan username/NPP atau email. Bila akun memiliki email, tautan reset akan dikirim. Bila tidak, hubungi admin SIMPEG.</p><label class="f">Username / email<input id="lpU"></label><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="lpGo">Kirim</button></div>');
      $('#lpGo', m.el).onclick = function () { busy(this, api('lupaPassword', { username: $('#lpU', m.el).value })).then(function (r) { m.close(); toast(r.pesan); }).catch(gagal); };
    };
  }
  function pgReset(parts) {
    $('#topbar').hidden = true;
    var u = decodeURIComponent(parts[1] || ''), k = parts[2] || '';
    setApp('<div class="login-main" style="min-height:80vh"><div class="login-box card"><h2>Atur ulang password</h2><div class="muted">Akun: <b>' + esc(u) + '</b></div>' +
      '<form id="fR"><label class="f">Password baru<input name="p1" type="password" required minlength="8"><span class="hint">Min. 8 karakter, kombinasi huruf dan angka</span></label>' +
      '<label class="f">Ulangi password<input name="p2" type="password" required></label><button class="btn primary">Simpan</button></form></div></div>');
    $('#fR').onsubmit = function (e) {
      e.preventDefault(); var fd = new FormData(e.target);
      if (fd.get('p1') !== fd.get('p2')) return toast('Password tidak sama.', true);
      busy($('button', e.target), api('resetPassword', { username: u, kode: k, password: fd.get('p1') })).then(function (r) { toast(r.pesan); location.hash = '#/login'; }).catch(gagal);
    };
  }
  function formGantiPassword(wajib) {
    var m = modal('<h2>' + (wajib ? 'Ganti password awal' : 'Ganti password') + '</h2>' + (wajib ? '<p class="callout">Demi keamanan, ganti password awal sebelum melanjutkan.</p>' : '') +
      '<div class="form" style="grid-template-columns:1fr"><label class="f">Password lama<input id="gpL" type="password"></label><label class="f">Password baru<input id="gpB" type="password"><span class="hint">Min. 8 karakter, kombinasi huruf dan angka</span></label><label class="f">Ulangi password baru<input id="gpU" type="password"></label></div>' +
      '<div class="actions">' + (wajib ? '' : '<button class="btn" data-close>Batal</button>') + '<button class="btn primary" id="gpGo">Simpan</button></div>', { sticky: wajib });
    $('#gpGo', m.el).onclick = function () {
      if ($('#gpB', m.el).value !== $('#gpU', m.el).value) return toast('Password baru tidak sama.', true);
      busy(this, api('gantiPassword', { lama: $('#gpL', m.el).value, baru: $('#gpB', m.el).value })).then(function (r) {
        S.token = r.token; S.user = r.user; simpanSesi(); m.close(); toast('Password berhasil diganti.');
      }).catch(gagal);
    };
  }

  // ============================== DASHBOARD ==============================
  function pgDashboard() {
    withData(function () {
      var fb = filterBar(draw, { noKesiapan: false });
      var judul = S.mode === 'Tendik' ? 'Dashboard Tenaga Kependidikan (Tendik)' : 'Dashboard Dosen';
      setApp('<div class="pagehead"><div><h1>' + judul + '</h1><p>Ringkasan per ' + fmtTgl(S.today) + (S.user.lingkup ? ' · lingkup ' + esc(S.user.lingkup) : '') + (S.mode === 'Tendik' ? ' · analisis terpisah dari dosen' : '') + '</p></div>' +
        '<button class="btn" id="reload">↻ Muat ulang data</button></div>' + fb.html + '<div id="pg"></div>');
      fb.bind($('#app'));
      $('#reload').onclick = function () { busy(this, loadData(true)).then(draw).catch(gagal); };
      draw();
    });
    function draw() {
      var rows = filtered(), pg = $('#pg');
      setCount(rows.length);
      if (!rows.length) { pg.innerHTML = '<div class="card empty">' + (totalMode() ? 'Tidak ada data yang cocok dengan filter.' : 'Belum ada data ' + namaJenis(S.mode, true) + '.' + (isAdmin() ? ' <a href="#/impor">Impor data →</a>' : '')) + '</div>'; return; }
      if (S.mode === 'Tendik') { pg.innerHTML = dashTendik(rows); bindDaftar(pg); return; }
      var n = rows.length;
      var cnt = function (fn) { return rows.filter(fn).length; };
      var jab = {}; JAB_KEYS.forEach(function (k) { jab[k.key] = 0; }); rows.forEach(function (r) { jab[r.a.jabSingkat || 'TP']++; });
      var s3 = cnt(function (r) { return r.p.pendidikan === 'S3'; }), serdos = cnt(function (r) { return !!r.p.serdos_no; });
      var withM = rows.filter(function (r) { return r.p.metrik && r.p.metrik.scopus_h !== '' && r.p.metrik.scopus_h != null; });
      var hS = withM.map(function (r) { return Number(r.p.metrik.scopus_h); });
      var sumM = function (k) { return withM.reduce(function (s, r) { return s + (Number(r.p.metrik[k]) || 0); }, 0); };
      var pens2 = cnt(function (r) { return r.a.sisaKerja && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan < 24; });
      var siap = cnt(function (r) { return r.a.kesiapan === 'Memenuhi'; }), cek = cnt(function (r) { return r.a.kesiapan === 'Perlu verifikasi'; });
      var usiaRata = rows.filter(function (r) { return r.a.usia; }).reduce(function (s, r, i, arr) { return s + r.a.usia.tahun / arr.length; }, 0);
      var tiles = '<div class="tiles">' +
        tile(n, 'Dosen', 'L ' + cnt(function (r) { return r.p.jk === 'Laki-laki'; }) + ' · P ' + cnt(function (r) { return r.p.jk === 'Perempuan'; }), true) +
        tile(jab.GB + jab.LK, 'Profesor + Lektor Kepala', pct(jab.GB + jab.LK, n) + '% · GB ' + jab.GB + ' · LK ' + jab.LK) +
        tile(jab.TP, 'Belum ber-JAD', pct(jab.TP, n) + '% dari dosen') +
        tile(s3, 'Berpendidikan S3', pct(s3, n) + '% dari dosen') +
        tile(serdos, 'Tersertifikasi (serdos)', pct(serdos, n) + '% dari dosen') +
        tile(siap + cek, 'Kandidat naik JAD', siap + ' memenuhi · ' + cek + ' perlu verifikasi') +
        tile(withM.length ? fmtNum(median(hS), 1) : '–', 'Median H-index Scopus', withM.length + ' dosen dengan data SINTA') +
        tile(withM.length ? fmtNum(sumM('scopus_artikel')) : '–', 'Artikel Scopus', 'Q1–Q2: ' + fmtNum(sumM('q1') + sumM('q2'))) +
        tile(pens2, 'Pensiun ≤ 2 tahun', 'rata-rata usia ' + fmtNum(usiaRata, 1) + ' th') +
        '</div>';

      // komposisi JAD per unit (atau per prodi bila unit dipilih)
      var by = S.filters.unit ? 'prodi' : 'unit';
      var groups = {}; rows.forEach(function (r) { var g = r.p[by] || '(kosong)'; groups[g] = groups[g] || {}; var k = r.a.jabSingkat || 'TP'; groups[g][k] = (groups[g][k] || 0) + 1; });
      var stackRows = Object.keys(groups).sort().map(function (g) { return { label: g, parts: groups[g] }; });
      // pendidikan per unit
      var pend = {}; rows.forEach(function (r) { var g = r.p[by] || '(kosong)'; pend[g] = pend[g] || {}; var k = r.p.pendidikan || '?'; pend[g][k] = (pend[g][k] || 0) + 1; });
      var pendKeys = [{ key: 'S1', label: 'S1', color: 'var(--j-tp)' }, { key: 'S2', label: 'S2', color: 'var(--j-l)' }, { key: 'S3', label: 'S3', color: 'var(--j-gb)' }];
      // lama di JAD
      var buckets = [['< 2 th', 0, 2], ['2–4 th', 2, 4], ['4–6 th', 4, 6], ['6–10 th', 6, 10], ['10–15 th', 10, 15], ['≥ 15 th', 15, 999]];
      var lamaItems = buckets.map(function (b) {
        var nm = rows.filter(function (r) { return r.a.lamaJad && r.a.jab !== 'Profesor' && r.a.lamaJad.tahun >= b[1] && r.a.lamaJad.tahun < b[2]; });
        return { label: b[0], value: nm.length, tip: 'Lama di JAD ' + b[0] + '|' + nm.length + ' dosen (non-profesor)' };
      });
      // proyeksi pensiun 10 tahun
      var y0 = S.today.getFullYear();
      var pensCols = []; for (var y = y0; y < y0 + 10; y++) pensCols.push({ label: String(y), parts: {}, names: {} });
      rows.forEach(function (r) { var ty = r.a.tahunPensiun; if (ty == null || ty < y0 || ty >= y0 + 10 || r.a.sudahPensiun) return; var c = pensCols[ty - y0], k = r.a.jabSingkat || 'TP'; c.parts[k] = (c.parts[k] || 0) + 1; (c.names[k] = c.names[k] || []).push(namaPendek(r.p.nama)); });

      pg.innerHTML = tiles +
        '<div class="grid g2" style="margin-top:16px">' +
        '<div class="card"><h2>Jabatan akademik per ' + (by === 'unit' ? 'fakultas/unit' : 'prodi') + '</h2><div class="sub">Jumlah dosen menurut jenjang JAD</div>' + chartStack(stackRows, JAB_KEYS, { aria: 'Komposisi JAD' }) + '</div>' +
        '<div class="card"><h2>Pendidikan terakhir per ' + (by === 'unit' ? 'fakultas/unit' : 'prodi') + '</h2><div class="sub">S3 = doktor</div>' + chartStack(Object.keys(pend).sort().map(function (g) { return { label: g, parts: pend[g] }; }), pendKeys, { aria: 'Pendidikan' }) + '</div>' +
        '<div class="card"><h2>Lama di jabatan akademik sekarang</h2><div class="sub">Dosen ber-JAD selain profesor; ≥ 2 th sudah memenuhi syarat masa jabatan</div>' + chartBars(lamaItems, { aria: 'Lama di JAD' }) + '</div>' +
        '<div class="card"><h2>Proyeksi pensiun ' + y0 + '–' + (y0 + 9) + '</h2><div class="sub">Jumlah dosen per tahun pensiun, menurut JAD</div>' + chartStackCols(pensCols, JAB_KEYS, { aria: 'Proyeksi pensiun' }) + '</div>' +
        '</div>' + perhatian(rows) + kesiapanRingkas(rows);
      bindDaftar(pg);
    }
  }
  function bindDaftar(pg) {
    $$('[data-more]', pg).forEach(function (b) { b.onclick = function () { $$('.more-' + b.getAttribute('data-more'), pg).forEach(function (x) { x.hidden = false; }); b.remove(); }; });
    $$('[data-pid]', pg).forEach(function (a) { a.onclick = function () { location.hash = '#/pegawai/' + a.getAttribute('data-pid'); }; });
  }
  function tile(v, l, d, accent) { return '<div class="tile' + (accent ? ' accent' : '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>'; }

  function daftarNama(id, list, fmt) {
    if (!list.length) return '<div class="muted small">Tidak ada.</div>';
    return '<table class="t"><tbody>' + list.map(function (r, i) {
      return '<tr class="click' + (i >= 6 ? ' more-' + id : '') + '"' + (i >= 6 ? ' hidden' : '') + ' data-pid="' + r.p.id + '"><td><div class="name">' + esc(namaPendek(r.p.nama)) + '</div><div class="tiny">' + esc((isTendik(r.p) ? [r.p.unit, r.p.bagian, r.a.tugasKel] : [r.p.unit, r.p.prodi, r.a.jabSingkat]).filter(Boolean).join(' · ')) + '</div></td><td class="r small">' + fmt(r) + '</td></tr>';
    }).join('') + '</tbody></table>' + (list.length > 6 ? '<button class="btn sm ghost" data-more="' + id + '">Tampilkan semua (' + list.length + ')</button>' : '');
  }
  function perhatian(rows) {
    var t = S.today;
    var batasSegera = sortBy(rows.filter(function (r) { return r.a.batasUsul && r.a.jab !== 'Profesor' && r.a.batasUsul >= t && K.selisih(t, r.a.batasUsul).totalBulan < 12; }), function (r) { return r.a.batasUsul; });
    var stagnan = sortBy(rows.filter(function (r) { return r.a.lamaJad && r.a.jab !== 'Profesor' && r.a.lamaJad.tahun >= 8 && !(r.a.batasUsul && r.a.batasUsul < t); }), function (r) { return r.a.lamaJad.totalBulan; }, true);
    var tpLama = sortBy(rows.filter(function (r) { return r.a.jab === 'Tenaga Pengajar' && r.a.masaKerja && r.a.masaKerja.totalBulan >= 12; }), function (r) { return r.a.masaKerja.totalBulan; }, true);
    var pens = sortBy(rows.filter(function (r) { return r.a.pensiun && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan < 12; }), function (r) { return r.a.pensiun; });
    return '<div class="grid g2" style="margin-top:16px">' +
      '<div class="card"><h2>Batas pengusulan JAD &lt; 12 bulan lagi</h2><div class="sub">Usulan kenaikan JAD paling lambat 1 tahun sebelum pensiun</div>' + daftarNama('bu', batasSegera, function (r) { return jabBadge(r.a.jab) + ' paling lambat <b>' + fmtTgl(r.a.batasUsul) + '</b>'; }) + '</div>' +
      '<div class="card"><h2>Belum ber-JAD lebih dari 1 tahun</h2><div class="sub">Tenaga pengajar yang perlu segera diusulkan jabatan pertama</div>' + daftarNama('tp', tpLama, function (r) { return 'masa kerja ' + K.fmtMasa(r.a.masaKerja) + ' · ' + esc(r.p.pendidikan || ''); }) + '</div>' +
      '<div class="card"><h2>Lama di JAD ≥ 8 tahun</h2><div class="sub">Perlu pendampingan kenaikan jabatan</div>' + daftarNama('st', stagnan, function (r) { return jabBadge(r.a.jab) + ' ' + K.fmtMasa(r.a.lamaJad); }) + '</div>' +
      '<div class="card"><h2>Pensiun dalam 12 bulan</h2><div class="sub">Perencanaan pengganti dosen</div>' + daftarNama('pn', pens, function (r) { return fmtTgl(r.a.pensiun) + ' · ' + K.fmtMasa(r.a.sisaKerja); }) + '</div>' +
      '</div>';
  }
  function kesiapanRingkas(rows) {
    var trans = [['Tenaga Pengajar', 'TP → AA/L'], ['Asisten Ahli', 'AA → L'], ['Lektor', 'L → LK'], ['Lektor Kepala', 'LK → GB']];
    var html = '<div class="card"><h2>Kesiapan kenaikan jabatan akademik <a class="btn sm" href="#/dosen/jabatan">Rincian →</a></h2><div class="sub">Indikatif, berdasarkan data SIMPEG; syarat yang belum terisi ditandai "perlu verifikasi"</div><div class="tablewrap"><table class="t"><thead><tr><th>Kenaikan</th><th class="r">Dosen</th><th class="r">Memenuhi</th><th class="r">Perlu verifikasi</th><th class="r">Belum memenuhi</th><th>Kekurangan paling umum</th></tr></thead><tbody>';
    trans.forEach(function (t) {
      var rs = rows.filter(function (r) { return r.a.jab === t[0]; });
      var kur = {}; rs.forEach(function (r) { (r.a.kurang || []).forEach(function (k) { kur[k] = (kur[k] || 0) + 1; }); });
      var top = Object.keys(kur).sort(function (a, b) { return kur[b] - kur[a]; }).slice(0, 2).map(function (k) { return esc(k) + ' (' + kur[k] + ')'; }).join('; ');
      var ks = function (r) { return r.a.statusUsul || r.a.kesiapan; };
      html += '<tr><td><b>' + t[1] + '</b></td><td class="r">' + rs.length + '</td><td class="r">' + rs.filter(function (r) { return ks(r) === 'Memenuhi'; }).length + '</td><td class="r">' + rs.filter(function (r) { return ks(r) === 'Perlu verifikasi'; }).length + '</td><td class="r">' + rs.filter(function (r) { return ks(r) === 'Belum'; }).length + '</td><td class="small">' + (top || '–') + '</td></tr>';
    });
    return html + '</tbody></table></div></div>';
  }
  var STATUS_KEYS = [{ key: 'tetap', label: 'Tetap', color: 'var(--j-lk)' }, { key: 'kontrak', label: 'Kontrak', color: 'var(--j-aa)' }];
  var PEND_KEYS = [{ key: '≤ SMP', label: '≤ SMP', color: 'var(--j-tp)' }, { key: 'SMA/SMK', label: 'SMA/SMK', color: 'var(--j-aa)' }, { key: 'Diploma', label: 'Diploma', color: 'var(--j-l)' },
    { key: 'S1/D4', label: 'S1/D4', color: 'var(--j-lk)' }, { key: 'S2/S3', label: 'S2/S3', color: 'var(--j-gb)' }];
  function rata(rows, fn) { var v = rows.map(fn).filter(function (x) { return x != null; }); return v.length ? v.reduce(function (s, x) { return s + x; }, 0) / v.length : null; }
  function dashTendik(rows) {
    var n = rows.length, cnt = function (fn) { return rows.filter(fn).length; };
    var tetap = cnt(function (r) { return !r.a.kontrak; }), kontrak = n - tetap;
    var s1 = cnt(function (r) { return r.a.pendKel === 'S1/D4' || r.a.pendKel === 'S2/S3'; }), s23 = cnt(function (r) { return r.a.pendKel === 'S2/S3'; });
    var dip = cnt(function (r) { return r.a.pendKel === 'Diploma'; }), sma = cnt(function (r) { return r.a.pendKel === 'SMA/SMK'; }), smp = cnt(function (r) { return r.a.pendKel === '≤ SMP'; });
    var pens = function (bl) { return cnt(function (r) { return r.a.sisaKerja && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan < bl; }); };
    var sert = cnt(function (r) { return r.a.sert.jumlah > 0; }), sertSegera = cnt(function (r) { return r.a.sert.segera + r.a.sert.habis > 0; });
    var tiles = '<div class="tiles">' +
      tile(n, 'Tenaga kependidikan', 'L ' + cnt(function (r) { return r.p.jk === 'Laki-laki'; }) + ' · P ' + cnt(function (r) { return r.p.jk === 'Perempuan'; }), true) +
      tile(tetap, 'Pegawai tetap', 'kontrak ' + kontrak + ' (' + pct(kontrak, n) + '%)') +
      tile(s1, 'Berpendidikan S1 ke atas', pct(s1, n) + '% · S2/S3: ' + s23) +
      tile(dip, 'Diploma', 'SMA/SMK ' + sma + ' · ≤ SMP ' + smp) +
      tile(fmtNum(rata(rows, function (r) { return r.a.masaKerja ? r.a.masaKerja.tahun : null; }), 1) + '<small>th</small>', 'Rata-rata masa kerja', 'rata-rata usia ' + fmtNum(rata(rows, function (r) { return r.a.usia ? r.a.usia.tahun : null; }), 1) + ' th') +
      tile(pens(24), 'Pensiun ≤ 2 tahun', '≤ 5 tahun: ' + pens(60) + ' · usia pensiun ' + ((S.info && S.info.usiaPensiun && S.info.usiaPensiun.TENDIK) || 58) + ' th') +
      tile(sert, 'Memiliki sertifikat', sertSegera ? sertSegera + ' sertifikat habis/≤ 6 bln' : 'kompetensi/pelatihan tercatat') + '</div>';
    var by = S.filters.unit ? 'bagian' : 'unit', byLbl = S.filters.unit ? 'bagian' : 'unit kerja';
    var gStat = {}, gPend = {};
    rows.forEach(function (r) {
      var g = r.p[by] || '(kosong)';
      gStat[g] = gStat[g] || {}; var k = r.a.kontrak ? 'kontrak' : 'tetap'; gStat[g][k] = (gStat[g][k] || 0) + 1;
      gPend[g] = gPend[g] || {}; gPend[g][r.a.pendKel] = (gPend[g][r.a.pendKel] || 0) + 1;
    });
    var urutG = Object.keys(gStat).sort(function (a, b) { var ta = (gStat[a].tetap || 0) + (gStat[a].kontrak || 0), tb = (gStat[b].tetap || 0) + (gStat[b].kontrak || 0); return tb - ta || (a < b ? -1 : 1); });
    var tugas = {}; rows.forEach(function (r) { tugas[r.a.tugasKel] = (tugas[r.a.tugasKel] || 0) + 1; });
    var gol = {}; rows.forEach(function (r) { var g = r.p.golongan || 'Tanpa gol.'; gol[g] = (gol[g] || 0) + 1; });
    var golItems = Object.keys(gol).sort(function (a, b) { return (K.golRank(a) || 999) - (K.golRank(b) || 999); }).map(function (g) { return { label: g, value: gol[g], tip: 'Golongan ' + g + '|' + gol[g] + ' tendik' }; });
    var mkB = [['< 5 th', 0, 5], ['5–10', 5, 10], ['10–20', 10, 20], ['20–30', 20, 30], ['≥ 30 th', 30, 99]];
    var mkItems = mkB.map(function (b) { var v = cnt(function (r) { return r.a.masaKerja && r.a.masaKerja.tahun >= b[1] && r.a.masaKerja.tahun < b[2]; }); return { label: b[0], value: v, tip: 'Masa kerja ' + b[0] + '|' + v + ' tendik' }; });
    var y0 = S.today.getFullYear(), pCols = [];
    for (var y = y0; y < y0 + 10; y++) pCols.push({ label: String(y), parts: {}, names: {} });
    rows.forEach(function (r) { var ty = r.a.tahunPensiun; if (ty == null || ty < y0 || ty >= y0 + 10 || r.a.sudahPensiun) return; var c = pCols[ty - y0], k = r.a.kontrak ? 'kontrak' : 'tetap'; c.parts[k] = (c.parts[k] || 0) + 1; (c.names[k] = c.names[k] || []).push(namaPendek(r.p.nama)); });
    var html = tiles + '<div class="grid g2" style="margin-top:16px">' +
      '<div class="card"><h2>Tendik per ' + byLbl + '</h2><div class="sub">Menurut status kepegawaian</div>' + chartStack(urutG.map(function (g) { return { label: g, parts: gStat[g] }; }), STATUS_KEYS, { labelW: 110 }) + '</div>' +
      '<div class="card"><h2>Pendidikan terakhir per ' + byLbl + '</h2><div class="sub">Diploma = D1–D3 (termasuk Sarjana Muda/Ahli Madya)</div>' + chartStack(urutG.map(function (g) { return { label: g, parts: gPend[g] }; }), PEND_KEYS, { labelW: 110 }) + '</div>' +
      '<div class="card"><h2>Kelompok tugas</h2><div class="sub">Dari kolom "Tugas" pada biodata</div>' + chartRank(Object.keys(tugas).sort(function (a, b) { return tugas[b] - tugas[a]; }).map(function (k) { return { label: k, value: tugas[k], tip: k + '|' + tugas[k] + ' tendik' }; }), { labelW: 210 }) + '</div>' +
      '<div class="card"><h2>Golongan/ruang</h2><div class="sub">Pangkat yayasan; pegawai kontrak umumnya tanpa golongan</div>' + chartBars(golItems, { aria: 'Golongan' }) + '</div>' +
      '<div class="card"><h2>Masa kerja</h2><div class="sub">Sejak diangkat pegawai/kontrak</div>' + chartBars(mkItems, { aria: 'Masa kerja' }) + '</div>' +
      '<div class="card"><h2>Proyeksi pensiun ' + y0 + '–' + (y0 + 9) + '</h2><div class="sub">Usia pensiun tendik ' + ((S.info && S.info.usiaPensiun && S.info.usiaPensiun.TENDIK) || 58) + ' tahun; kontrak pasca-pensiun tidak dihitung</div>' + chartStackCols(pCols, STATUS_KEYS, { aria: 'Proyeksi pensiun tendik' }) + '</div>' +
      '</div>';
    // ringkasan per unit
    var unitRows = urutG.map(function (g) {
      var rs = rows.filter(function (r) { return (r.p[by] || '(kosong)') === g; });
      var c = function (fn) { return rs.filter(fn).length; };
      return '<tr><td><b>' + esc(g) + '</b></td><td class="r">' + rs.length + '</td><td class="r">' + c(function (r) { return !r.a.kontrak; }) + '</td><td class="r">' + c(function (r) { return r.a.kontrak; }) + '</td>' +
        '<td class="r">' + pct(c(function (r) { return r.a.pendKel === 'S1/D4' || r.a.pendKel === 'S2/S3'; }), rs.length) + '%</td><td class="r">' + fmtNum(rata(rs, function (r) { return r.a.usia ? r.a.usia.tahun : null; }), 1) + '</td>' +
        '<td class="r">' + fmtNum(rata(rs, function (r) { return r.a.masaKerja ? r.a.masaKerja.tahun : null; }), 1) + '</td><td class="r">' + c(function (r) { return r.a.sisaKerja && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan < 60; }) + '</td></tr>';
    }).join('');
    html += '<div class="card"><h2>Ringkasan per ' + byLbl + '</h2><div class="tablewrap"><table class="t"><thead><tr><th>' + (by === 'unit' ? 'Unit kerja' : 'Bagian') + '</th><th class="r">Tendik</th><th class="r">Tetap</th><th class="r">Kontrak</th><th class="r">≥ S1</th><th class="r">Usia rata-rata</th><th class="r">Masa kerja rata-rata</th><th class="r">Pensiun ≤ 5 th</th></tr></thead><tbody>' + unitRows + '</tbody></table></div></div>';
    // perhatian
    var t = S.today;
    var p12 = sortBy(rows.filter(function (r) { return r.a.pensiun && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan < 12; }), function (r) { return r.a.pensiun; });
    var p5 = sortBy(rows.filter(function (r) { return r.a.pensiun && !r.a.sudahPensiun && r.a.sisaKerja.totalBulan >= 12 && r.a.sisaKerja.totalBulan < 60; }), function (r) { return r.a.pensiun; });
    var ktr = sortBy(rows.filter(function (r) { return r.a.kontrak; }), function (r) { return r.a.masaKerja ? r.a.masaKerja.totalBulan : 0; }, true);
    var srt = rows.filter(function (r) { return r.a.sert.habis + r.a.sert.segera > 0; });
    html += '<div class="grid g2" style="margin-top:16px">' +
      '<div class="card"><h2>Pensiun dalam 12 bulan</h2><div class="sub">Perlu disiapkan pengganti/serah terima tugas</div>' + daftarNama('tp12', p12, function (r) { return '<b>' + fmtTgl(r.a.pensiun) + '</b> · ' + K.fmtMasa(r.a.sisaKerja); }) + '</div>' +
      '<div class="card"><h2>Pensiun 1–5 tahun lagi</h2><div class="sub">Perencanaan regenerasi per unit</div>' + daftarNama('tp5', p5, function (r) { return fmtTgl(r.a.pensiun); }) + '</div>' +
      '<div class="card"><h2>Pegawai kontrak</h2><div class="sub">Urut masa kerja terlama; termasuk yang dipekerjakan kembali setelah pensiun</div>' + daftarNama('tkt', ktr, function (r) { return 'masa kerja ' + K.fmtMasa(r.a.masaKerja) + (r.a.pensiunSumber === 'kontrak' ? ' · pasca-pensiun' : ''); }) + '</div>' +
      '<div class="card"><h2>Sertifikat habis / akan habis</h2><div class="sub">Masa berlaku ≤ 6 bulan atau sudah lewat</div>' + daftarNama('tsr', srt, function (r) { return (r.a.sert.habis ? r.a.sert.habis + ' habis' : '') + (r.a.sert.habis && r.a.sert.segera ? ' · ' : '') + (r.a.sert.segera ? r.a.sert.segera + ' ≤ 6 bln' : ''); }) + '</div>' +
      '</div>';
    return html;
  }

  // ============================== DATA PEGAWAI ==============================
  var tblState = { sort: 'nama', desc: false, page: 0 };
  function pgPegawai() {
    withData(function () {
      var fb = filterBar(function () { tblState.page = 0; draw(); });
      var td = S.mode === 'Tendik';
      setApp('<div class="pagehead"><div><h1>' + (td ? 'Data Tenaga Kependidikan (Tendik)' : 'Data Dosen') + '</h1><p>Klik baris untuk melihat profil ' + (td ? 'kepegawaian' : 'karier') + ' lengkap.</p></div><div class="row">' +
        (isAdmin() ? '<button class="btn primary" id="add">+ Tambah ' + namaJenis(S.mode) + '</button>' : '') +
        '<button class="btn" id="xls">⬇ Unduh Excel</button></div></div>' + fb.html + '<div class="card" style="padding:0"><div id="pg"></div></div>');
      fb.bind($('#app'));
      $('#xls').onclick = function () { eksporPegawai(filtered()); };
      if ($('#add')) $('#add').onclick = function () { formPegawai(null); };
      draw();
    });
    function draw() {
      var rows = filtered(), tendik = S.mode === 'Tendik';
      setCount(rows.length);
      var cols = [
        ['nama', 'Nama', function (r) { return namaPendek(r.p.nama).toLowerCase(); }],
        ['unit', tendik ? 'Unit · Bagian' : 'Fakultas · Prodi', function (r) { return (r.p.unit || '') + (tendik ? (r.p.bagian || '') : (r.p.prodi || '')); }]
      ];
      if (!tendik) cols.push(['jab', 'JAD', function (r) { return r.a.jabIdx; }], ['ak', 'AK', function (r) { return r.a.akAcuan; }], ['lamajad', 'Lama di JAD', function (r) { return r.a.lamaJad ? r.a.lamaJad.totalBulan : null; }]);
      else cols.push(['jt', 'Jabatan · Tugas', function (r) { return r.a.tugasKel + (r.p.jabatan_tugas || ''); }], ['st', 'Status', function (r) { return r.a.kontrak ? 1 : 0; }], ['gol', 'Gol.', function (r) { return r.a.golRank; }]);
      cols.push(['mk', 'Masa kerja', function (r) { return r.a.masaKerja ? r.a.masaKerja.totalBulan : null; }],
        ['usia', 'Usia', function (r) { return r.a.usia ? r.a.usia.totalBulan : null; }],
        ['pensiun', 'Pensiun', function (r) { return r.a.pensiun ? r.a.pensiun.getTime() : null; }],
        ['pend', 'Pend.', function (r) { return r.p.pendidikan || ''; }]);
      if (tendik) cols.push(['sert', 'Sertifikat', function (r) { return r.a.sert.jumlah; }]);
      if (!tendik) cols.push(['h', 'H-index S/G', function (r) { return r.p.metrik ? Number(r.p.metrik.scopus_h) : null; }], ['kes', 'Kesiapan naik JAD', function (r) { return ['Memenuhi', 'Perlu verifikasi', 'Belum', 'Belum JAD', 'Puncak', '-'].indexOf(r.a.kesiapan); }]);
      var col = cols.find(function (c) { return c[0] === tblState.sort; }) || cols[0];
      rows = sortBy(rows, col[2], tblState.desc);
      var per = 50, pages = Math.max(1, Math.ceil(rows.length / per)); if (tblState.page >= pages) tblState.page = 0;
      var slice = rows.slice(tblState.page * per, tblState.page * per + per);
      var html = '<div class="tablewrap" style="border:0"><table class="t"><thead><tr>' + cols.map(function (c) {
        return '<th class="sort" data-s="' + c[0] + '">' + c[1] + (tblState.sort === c[0] ? '<span class="arr">' + (tblState.desc ? '▼' : '▲') + '</span>' : '') + '</th>';
      }).join('') + '</tr></thead><tbody>';
      if (!slice.length) html += '<tr><td colspan="' + cols.length + '" class="empty">Tidak ada data.</td></tr>';
      slice.forEach(function (r) {
        var p = r.p, a = r.a, m = p.metrik;
        html += '<tr class="click" data-id="' + p.id + '"><td><div class="name">' + esc(namaPendek(p.nama)) + '</div><div class="tiny">' + esc(p.npp || '') + (p.nidn ? ' · NIDN ' + esc(p.nidn) : '') + '</div></td>' +
          '<td>' + esc(p.unit || '') + '<div class="tiny">' + esc((tendik ? p.bagian : p.prodi) || '') + '</div></td>';
        if (!tendik) html += '<td>' + jabBadge(a.jab) + '</td><td class="r num">' + (a.akAcuan != null ? fmtNum(a.akAcuan) : '–') + (a.target ? '<div class="tiny">→ ' + a.target.ak + '</div>' : '') + '</td><td class="num">' + (a.lamaJad ? K.fmtMasa(a.lamaJad) : '–') + '</td>';
        else html += '<td class="small" style="max-width:320px">' + esc(p.jabatan_tugas || '–') + '<div class="tiny muted">' + esc(a.tugasKel) + '</div></td><td>' + (a.kontrak ? '<span class="badge">Kontrak</span>' : '<span class="badge" style="background:#e6edf7;color:var(--navy)">Tetap</span>') + '</td><td class="num">' + esc(p.golongan || '–') + '</td>';
        html += '<td class="num">' + K.fmtMasa(a.masaKerja) + '</td><td class="num">' + (a.usia ? a.usia.th : '–') + '</td>' +
          '<td class="num">' + fmtTgl(a.pensiun) + '<div class="tiny">' + sisaTeks(a) + '</div></td><td>' + esc(p.pendidikan || '–') + '</td>';
        if (!tendik) html += '<td class="num">' + (m ? (m.scopus_h === '' ? '–' : m.scopus_h) + ' / ' + (m.gs_h === '' ? '–' : m.gs_h) : '<span class="muted">–</span>') + '</td><td>' + kesiapanBadge(a) + '</td>';
        else html += '<td class="num c">' + (a.sert.jumlah || '–') + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table></div>';
      if (pages > 1) html += '<div class="pager" style="padding:0 12px 12px">Hal. ' + (tblState.page + 1) + '/' + pages + ' <button class="btn sm" id="pv"' + (tblState.page ? '' : ' disabled') + '>‹</button><button class="btn sm" id="nx"' + (tblState.page < pages - 1 ? '' : ' disabled') + '>›</button></div>';
      var pg = $('#pg'); pg.innerHTML = html;
      $$('th[data-s]', pg).forEach(function (th) { th.onclick = function () { var s = th.getAttribute('data-s'); if (tblState.sort === s) tblState.desc = !tblState.desc; else { tblState.sort = s; tblState.desc = false; } draw(); }; });
      $$('tr[data-id]', pg).forEach(function (tr) { tr.onclick = function () { location.hash = '#/pegawai/' + tr.getAttribute('data-id'); }; });
      if ($('#pv')) { $('#pv').onclick = function () { tblState.page--; draw(); }; $('#nx').onclick = function () { tblState.page++; draw(); }; }
    }
  }
  function eksporPegawai(rows) {
    if (S.mode === 'Tendik') return eksporTendik(rows);
    var head = ['NPP', 'NIDN', 'NUPTK', 'Nama', 'Jenis', 'Unit', 'Prodi', 'JK', 'Pendidikan', 'Status', 'JAD', 'AK (SK)', 'AK terkini', 'TMT JAD', 'Lama di JAD', 'TMT pegawai', 'Masa kerja',
      'Tanggal lahir', 'Usia (th)', 'Tanggal pensiun', 'Sisa masa kerja', 'Batas usul JAD', 'Golongan', 'Serdos', 'Jabatan/tugas', 'Target JAD', 'Kekurangan AK', 'Kesiapan', 'Syarat belum terpenuhi', 'Syarat khusus',
      'SINTA ID', 'SINTA score', 'Scopus artikel', 'H-index Scopus', 'H-index GS', 'Q1', 'Q2', 'Q3', 'Q4', 'Sinta 1-2', 'Sinta 3-4', 'Sinta 5-6', 'Email', 'HP'];
    var data = rows.map(function (r) {
      var p = r.p, a = r.a, m = p.metrik || {}, pr = a.pubRekap;
      return [p.npp, p.nidn, p.nuptk, p.nama, p.jenis, p.unit, p.prodi, p.jk, p.pendidikan, p.status_kepegawaian, a.jab || '', p.ak, p.ak_terkini, p.tmt_jafung, a.lamaJad ? K.fmtMasa(a.lamaJad) : '',
        p.tmt_pegawai, K.fmtMasa(a.masaKerja), p.tgl_lahir, a.usia ? a.usia.th : '', a.pensiun ? K.iso(a.pensiun) : '', a.sisaKerja && !a.sudahPensiun ? K.fmtMasa(a.sisaKerja) : '',
        a.batasUsul ? K.iso(a.batasUsul) : '', p.golongan, p.serdos_no, p.jabatan_tugas, a.target ? a.target.ke : '', a.akKurang == null ? '' : a.akKurang, a.kesiapan, (a.kurang || []).join('; '),
        a.syaratKhusus ? a.syaratKhusus.status + (a.syaratKhusus.ket ? ': ' + a.syaratKhusus.ket : '') : '',
        p.sinta_id, m.sinta_score, m.scopus_artikel, m.scopus_h, m.gs_h, m.q1, m.q2, m.q3, m.q4, pr.S1 + pr.S2, pr.S3 + pr.S4, pr.S5 + pr.S6, p.email, p.hp];
    });
    unduhExcel('SIMPEG_Dosen_' + K.iso(S.today) + '.xlsx', [{ name: 'Dosen', rows: [head].concat(data) }]);
  }
  function eksporTendik(rows) {
    var head = ['NPP', 'Nama', 'Unit kerja', 'Bagian', 'Jabatan', 'Kelompok tugas', 'JK', 'Status', 'Pangkat', 'Golongan', 'Pendidikan', 'Kelompok pendidikan', 'Pendidikan & tahun lulus', 'Perguruan tinggi/sekolah asal',
      'TMT pegawai', 'Masa kerja', 'Tanggal lahir', 'Usia (th)', 'Tanggal pensiun', 'Sisa masa kerja', 'Jumlah sertifikat', 'Sertifikat habis/≤6 bln', 'Email', 'HP'];
    var data = rows.map(function (r) {
      var p = r.p, a = r.a;
      return [p.npp, p.nama, p.unit, p.bagian, p.jabatan_tugas, a.tugasKel, p.jk, p.status_kepegawaian, p.pangkat, p.golongan, p.pendidikan, a.pendKel, p.pendidikan_lulus, p.alumni_pt,
        p.tmt_pegawai, K.fmtMasa(a.masaKerja), p.tgl_lahir, a.usia ? a.usia.th : '', a.pensiun ? K.iso(a.pensiun) : (a.pensiunSumber === 'kontrak' ? 'mengikuti kontrak' : ''),
        a.sisaKerja && !a.sudahPensiun ? K.fmtMasa(a.sisaKerja) : '', a.sert.jumlah, a.sert.habis + a.sert.segera, p.email, p.hp];
    });
    var sh = [['Nama', 'Unit kerja', 'Sertifikat', 'Jenis', 'Penerbit', 'Nomor', 'Tahun', 'Berlaku sampai', 'Bukti']];
    rows.forEach(function (r) { r.a.sert.list.forEach(function (x) { sh.push([r.p.nama, r.p.unit, x.nama, x.jenis, x.penerbit, x.nomor, x.tahun, x.berlaku, x.bukti]); }); });
    unduhExcel('SIMPEG_Tendik_' + K.iso(S.today) + '.xlsx', [{ name: 'Tendik', rows: [head].concat(data) }, { name: 'Sertifikat', rows: sh }]);
  }

  // ============================== JABATAN AKADEMIK ==============================
  var jabState = { trans: 'Lektor', kes: '' };
  function pgJabatan() {
    withData(function () {
      var fb = filterBar(draw, { noKesiapan: true });
      setApp('<div class="pagehead"><div><h1>Jabatan Akademik &amp; Syarat Kenaikan</h1><p>Identifikasi syarat kenaikan JAD per dosen — acuan Permendiktisaintek 52/2025 &amp; Kepmendiktisaintek 39/M/KEP/2026.</p></div>' +
        '<button class="btn" id="info">ⓘ Ringkasan aturan</button></div>' + fb.html + '<div id="pg"></div>');
      fb.bind($('#app'));
      $('#info').onclick = infoAturan;
      draw();
    });
    function draw() {
      var all = filtered();
      setCount(all.length);
      var trans = [['Tenaga Pengajar', 'TP → AA/Lektor'], ['Asisten Ahli', 'AA → Lektor'], ['Lektor', 'Lektor → LK'], ['Lektor Kepala', 'LK → Profesor'], ['Profesor', 'Profesor']];
      var chips = trans.map(function (t) { var c = all.filter(function (r) { return r.a.jab === t[0]; }).length; return '<button class="chip' + (jabState.trans === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + ' · ' + c + '</button>'; }).join('');
      var rows = all.filter(function (r) { return r.a.jab === jabState.trans; });
      var kesOps = [['', 'Semua'], ['Memenuhi', '✓ Memenuhi'], ['Perlu verifikasi', '! Perlu verifikasi'], ['Belum', '○ Belum memenuhi']];
      var kOf = function (r) { return r.a.statusUsul || r.a.kesiapan; };
      var kc = kesOps.map(function (k) { var c = k[0] ? rows.filter(function (r) { return kOf(r) === k[0]; }).length : rows.length; return '<button class="chip' + (jabState.kes === k[0] ? ' on' : '') + '" data-k="' + k[0] + '">' + k[1] + ' · ' + c + '</button>'; }).join('');
      if (jabState.kes) rows = rows.filter(function (r) { return kOf(r) === jabState.kes; });
      rows = sortBy(rows, function (r) { return ['Memenuhi', 'Perlu verifikasi', 'Belum', 'Belum JAD', 'Puncak'].indexOf(kOf(r)) * 100000 - (r.a.lamaJad ? r.a.lamaJad.totalBulan : (r.a.masaKerja ? r.a.masaKerja.totalBulan : 0)); });
      var kodeCols = jabState.trans === 'Lektor Kepala' ? ['ak', 'masa_kerja', 's3', 'serdos', 'khusus', 'tambahan', 'bkd', 'skp', 'usul'] :
        jabState.trans === 'Tenaga Pengajar' ? ['pendidikan', 'masa', 'usul'] : jabState.trans === 'Profesor' ? [] : ['ak', 'masa_jab', 'khusus', 'bkd', 'skp', 'usul'];
      var kodeLbl = { ak: 'AK', masa_jab: 'Masa jab.', masa_kerja: '10 th', s3: 'S3', serdos: 'Serdos', khusus: 'Publikasi', tambahan: 'Tambahan', bkd: 'BKD', skp: 'SKP', usul: 'Batas usia', pendidikan: 'Pend.', masa: 'Pengalaman' };
      var html = '<div class="card"><div class="chipset">' + chips + '</div>' + (jabState.trans !== 'Profesor' ? '<div class="chipset" style="margin-top:8px">' + kc + '</div>' : '') + '</div>';
      html += '<div class="card" style="padding:0"><div class="tablewrap" style="border:0"><table class="t"><thead><tr><th>Nama</th><th>JAD</th>' + (jabState.trans === 'Profesor' ? '<th>TMT</th><th>Pensiun</th><th class="r">H-index S</th><th class="r">Q1–Q2</th>' :
        '<th class="r">AK</th><th>Lama di JAD</th>' + kodeCols.map(function (k) { return '<th class="c">' + kodeLbl[k] + '</th>'; }).join('') + '<th>Kesiapan</th><th>Loncat</th>') + '</tr></thead><tbody>';
      if (!rows.length) html += '<tr><td colspan="14" class="empty">Tidak ada dosen pada kelompok ini.</td></tr>';
      rows.forEach(function (r) {
        var a = r.a, p = r.p;
        html += '<tr class="click" data-id="' + p.id + '"><td><div class="name">' + esc(namaPendek(p.nama)) + '</div><div class="tiny">' + esc([p.unit, p.prodi, p.pendidikan].filter(Boolean).join(' · ')) + '</div></td><td>' + jabBadge(a.jab) + (a.target ? ' → ' + jabBadge(a.target.ke) : '') + '</td>';
        if (jabState.trans === 'Profesor') {
          html += '<td>' + fmtTgl(p.tmt_jafung) + '</td><td>' + fmtTgl(a.pensiun) + '</td><td class="r">' + (p.metrik ? esc(p.metrik.scopus_h) : '–') + '</td><td class="r">' + (p.metrik ? (Number(p.metrik.q1 || 0) + Number(p.metrik.q2 || 0)) : '–') + '</td>';
        } else {
          html += '<td class="r num">' + (a.akAcuan != null ? fmtNum(a.akAcuan) : '–') + (a.akKurang ? '<div class="tiny">kurang ' + a.akKurang + '</div>' : '') + '</td><td class="num">' + (a.lamaJad ? K.fmtMasa(a.lamaJad) : (a.masaKerja ? '<span class="muted">kerja ' + K.fmtMasa(a.masaKerja) + '</span>' : '–')) + '</td>';
          kodeCols.forEach(function (k) { var s = (a.syarat || []).find(function (x) { return x.kode === k; }); html += '<td class="c">' + (s ? ico(s.status, s.label + '|' + s.ket) : ico('na', 'Tidak berlaku')) + '</td>'; });
          html += '<td>' + kesiapanBadge(a) + (a.statusUsul ? '<div class="tiny">' + (a.statusUsul === 'Memenuhi' ? '<span class="st st-ok">✓ siap diusulkan</span>' : a.statusUsul === 'Perlu verifikasi' ? 'perlu verifikasi' : 'belum memenuhi') + '</div>' : '') + '</td><td>' + (a.loncat ? (a.loncat.memenuhi ? '<span class="st st-ok" data-tip="' + esc('Potensi loncat ke ' + a.loncat.ke + '|' + a.loncat.ket) + '">→ ' + K.SINGKAT[a.loncat.ke] + '</span>' : '<span class="tiny muted" data-tip="' + esc('Loncat ke ' + a.loncat.ke + '|' + a.loncat.ket) + '">–</span>') : '') + '</td>';
        }
        html += '</tr>';
      });
      html += '</tbody></table></div></div>';
      html += '<p class="small muted">✓ terpenuhi · ! perlu verifikasi/data belum lengkap · ✕ belum terpenuhi. Arahkan kursor ke ikon untuk keterangan. Uji kompetensi dinilai saat pengusulan dan tidak dipantau di sini.</p>';
      var pg = $('#pg'); pg.innerHTML = html;
      $$('[data-t]', pg).forEach(function (b) { b.onclick = function () { jabState.trans = b.getAttribute('data-t'); jabState.kes = ''; draw(); }; });
      $$('[data-k]', pg).forEach(function (b) { b.onclick = function () { jabState.kes = b.getAttribute('data-k'); draw(); }; });
      $$('tr[data-id]', pg).forEach(function (tr) { tr.onclick = function () { location.hash = '#/pegawai/' + tr.getAttribute('data-id'); }; });
    }
  }
  function infoAturan() {
    modal('<h2>Ringkasan syarat kenaikan jabatan akademik</h2><div class="small">' +
      '<p class="callout info">Acuan: Permendiktisaintek No. 52 Tahun 2025 dan Juknis Kepmendiktisaintek No. 39/M/KEP/2026. Penilaian di SIMPEG bersifat indikatif untuk pemantauan; keputusan mengikuti penilaian resmi (SISTER/PAK).</p>' +
      '<table class="t"><thead><tr><th>Kenaikan</th><th>Syarat utama</th><th>Syarat khusus publikasi</th></tr></thead><tbody>' +
      '<tr><td><b>AA → Lektor</b></td><td>AK 200 (min. 35% penelitian dari kekurangan); min. 2 th sebagai AA; BKD 4 semester; SKP "Baik" 2 th; lulus uji kompetensi; PNS min. III/b</td><td>1 artikel penulis pertama di jurnal nasional terakreditasi min. Sinta 4, atau jurnal internasional bereputasi min. Q4 (SJR &gt; 0,1)</td></tr>' +
      '<tr><td><b>Lektor → LK</b></td><td>AK 400 (min. 40% penelitian); min. 2 th sebagai Lektor; BKD; SKP; uji kompetensi; PNS min. III/d</td><td>1 artikel penulis pertama <i>sekaligus</i> korespondensi di jurnal internasional bereputasi min. Q3 (SJR &gt; 0,2), atau jurnal nasional terakreditasi min. Sinta 2</td></tr>' +
      '<tr><td><b>LK → Profesor</b></td><td>AK 850 (min. 45% penelitian); Doktor; 10 th sebagai dosen tetap; sertifikat pendidik; BKD; SKP; uji kompetensi; PNS min. IV/a; <b>1 syarat khusus tambahan</b> (hibah eksternal sebagai ketua, promotor/kopromotor, penguji doktor, mitra bestari jurnal Q3, atau PIC kolaborasi profesor asing)</td><td>2 artikel: (1) penulis pertama &amp; korespondensi, internasional bereputasi min. Q2 (SJR &gt; 0,25); (2) penulis pertama atau korespondensi, min. Q3 (SJR &gt; 0,2) atau jurnal nasional Sinta 1</td></tr>' +
      '<tr><td><b>Loncat jabatan</b></td><td>AA → LK atau Lektor → Profesor: Doktor, min. 2 th di jabatan, SKP "Sangat Baik"</td><td>AA → LK: 4 artikel internasional min. Q2 (2 sebagai penulis pertama &amp; korespondensi). L → GB: 2 artikel Q1 penulis pertama &amp; korespondensi + 2 artikel min. Q2 penulis pertama</td></tr>' +
      '</tbody></table><p><b>Ketentuan umum artikel syarat khusus:</b> bukan penulis tunggal, bukan dari tesis/disertasi pengusul atau mahasiswanya, tidak diterbitkan institusi sendiri, bukan prosiding/terbitan khusus seminar; status jurnal tidak <i>discontinued</i>. Batas pengusulan: paling lambat 1 tahun sebelum pensiun.</p>' +
      '<p><b>Jenjang AK:</b> AA 150 · Lektor 200/300 · LK 400/550/700 · Profesor 850/1050.</p></div><div class="actions"><button class="btn primary" data-close>Tutup</button></div>', { wide: true });
  }

  // ============================== PUBLIKASI & H-INDEX ==============================
  var pubState = { sort: 'h', desc: true };
  function pgPublikasi() {
    withData(function () {
      var fb = filterBar(draw);
      setApp('<div class="pagehead"><div><h1>Publikasi &amp; H-index</h1><p>Data metrik dari SINTA (Scopus, Google Scholar, WoS) dan daftar publikasi dosen.</p></div><div class="row">' +
        (isAdmin() ? '<button class="btn amber" id="syncB">🌐 Sinkron lewat browser</button><button class="btn" id="sync" title="Diambil oleh server Google; bisa ditolak SINTA (403)">⟳ Sinkron lewat server</button>' : '') + '<button class="btn" id="xls">⬇ Unduh Excel</button></div></div>' + fb.html + '<div id="pg"></div>');
      fb.bind($('#app'));
      $('#xls').onclick = function () { eksporPublikasi(filtered()); };
      if ($('#syncB')) $('#syncB').onclick = function () { sinkronBrowser(filtered(), function () { loadData(true).then(draw).catch(gagal); }); };
      if ($('#sync')) $('#sync').onclick = function () {
        var btn = this;
        busy(btn, api('sinkronSintaMassal', { ids: filtered().map(function (r) { return r.p.id; }) })).then(function (h) {
          toast('Sinkron: ' + h.berhasil + ' berhasil' + (h.gagal.length ? ', ' + h.gagal.length + ' gagal' : '') + (h.sisa ? ', ' + h.sisa + ' tersisa (klik lagi)' : ''), !!h.gagal.length);
          if (h.gagal.length) modal('<h2>Sinkron SINTA: sebagian gagal</h2><ul class="small">' + h.gagal.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul><div class="actions"><button class="btn primary" data-close>Tutup</button></div>');
          return loadData(true).then(draw);
        }).catch(gagal);
      };
      draw();
    });
    function draw() {
      var rows = filtered();
      setCount(rows.length);
      var withM = rows.filter(function (r) { return r.p.metrik; });
      var sum = function (k) { return withM.reduce(function (s, r) { return s + (Number(r.p.metrik[k]) || 0); }, 0); };
      var punyaSinta = rows.filter(function (r) { return r.p.sinta_id; }).length;
      var pubs = []; rows.forEach(function (r) { pubs = pubs.concat(r.pubs); });
      var rk = K.rekapPublikasi(pubs);
      var hS = withM.map(function (r) { return r.p.metrik.scopus_h === '' ? null : Number(r.p.metrik.scopus_h); });
      var hG = withM.map(function (r) { return r.p.metrik.gs_h === '' ? null : Number(r.p.metrik.gs_h); });
      var html = '<div class="tiles">' + tile(punyaSinta + '<small>/ ' + rows.length + '</small>', 'Dosen dengan SINTA ID', withM.length + ' sudah punya data metrik', true) +
        tile(fmtNum(sum('scopus_artikel')), 'Artikel Scopus (SINTA)', 'sitasi ' + fmtNum(sum('scopus_sitasi'))) +
        tile(fmtNum(sum('q1') + sum('q2')), 'Artikel Scopus Q1–Q2', 'Q3–Q4: ' + fmtNum(sum('q3') + sum('q4'))) +
        tile(fmtNum(median(hS), 1), 'Median H-index Scopus', 'tertinggi ' + fmtNum(Math.max.apply(null, hS.filter(function (x) { return x != null; }).concat([0])))) +
        tile(fmtNum(median(hG), 1), 'Median H-index Google Scholar', 'tertinggi ' + fmtNum(Math.max.apply(null, hG.filter(function (x) { return x != null; }).concat([0])))) +
        tile(fmtNum(rk.S1 + rk.S2), 'Artikel Sinta 1–2 tercatat', 'Sinta 3–6: ' + (rk.S3 + rk.S4 + rk.S5 + rk.S6)) + '</div>';
      if (!withM.length) html += '<div class="callout info" style="margin-top:16px">Belum ada data metrik. Isi <b>SINTA ID</b> dosen (oleh dosen sendiri atau admin), lalu jalankan <b>Sinkron SINTA</b>. Sinkron otomatis dapat dijadwalkan setiap malam (lihat README).</div>';
      var top = sortBy(withM.filter(function (r) { return r.p.metrik.scopus_h !== ''; }), function (r) { return Number(r.p.metrik.scopus_h) * 1000 + Number(r.p.metrik.scopus_artikel || 0); }, true).slice(0, 12);
      var byUnit = {}; withM.forEach(function (r) { var g = r.p[S.filters.unit ? 'prodi' : 'unit'] || '(kosong)'; byUnit[g] = byUnit[g] || { q1: 0, q2: 0, q3: 0, q4: 0, noq: 0 }; ['q1', 'q2', 'q3', 'q4', 'noq'].forEach(function (k) { byUnit[g][k] += Number(r.p.metrik[k]) || 0; }); });
      var qKeys = [{ key: 'q1', label: 'Q1', color: 'var(--j-gb)' }, { key: 'q2', label: 'Q2', color: 'var(--j-lk)' }, { key: 'q3', label: 'Q3', color: 'var(--j-l)' }, { key: 'q4', label: 'Q4', color: 'var(--j-aa)' }, { key: 'noq', label: 'Tanpa Q', color: 'var(--j-tp)' }];
      html += '<div class="grid g2" style="margin-top:16px">' +
        '<div class="card"><h2>Artikel Scopus per kuartil</h2><div class="sub">Per ' + (S.filters.unit ? 'prodi' : 'fakultas/unit') + ', dari profil SINTA</div>' + (withM.length ? chartStack(Object.keys(byUnit).sort().map(function (g) { return { label: g, parts: byUnit[g] }; }), qKeys) : '<div class="empty">Belum ada data</div>') + '</div>' +
        '<div class="card"><h2>Publikasi tercatat menurut peringkat Sinta</h2><div class="sub">Dari daftar publikasi SIMPEG (impor SINTA–Garuda dan isian dosen)</div>' + chartBars(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(function (k) { return { label: 'Sinta ' + k.slice(1), value: rk[k] }; }), { h: 180 }) + '</div>' +
        '<div class="card"><h2>H-index Scopus tertinggi</h2>' + (top.length ? chartRank(top.map(function (r) { return { label: namaPendek(r.p.nama), value: Number(r.p.metrik.scopus_h), tip: namaPendek(r.p.nama) + '|H-index Scopus ' + r.p.metrik.scopus_h + '|' + r.p.metrik.scopus_artikel + ' artikel, ' + r.p.metrik.scopus_sitasi + ' sitasi' }; })) : '<div class="empty">Belum ada data</div>') + '</div>' +
        '<div class="card"><h2>Tren median H-index</h2><div class="sub">Dari riwayat sinkron (dicatat setiap kali data berubah/diambil)</div>' + trenH(rows) + '</div></div>';
      // tabel
      var cols = [['nama', 'Nama', function (r) { return namaPendek(r.p.nama).toLowerCase(); }], ['sinta', 'SINTA score', function (r) { return r.p.metrik ? Number(r.p.metrik.sinta_score) : null; }],
        ['art', 'Artikel Scopus', function (r) { return r.p.metrik ? Number(r.p.metrik.scopus_artikel) : null; }], ['h', 'H Scopus', function (r) { return r.p.metrik && r.p.metrik.scopus_h !== '' ? Number(r.p.metrik.scopus_h) : null; }],
        ['hg', 'H GS', function (r) { return r.p.metrik && r.p.metrik.gs_h !== '' ? Number(r.p.metrik.gs_h) : null; }], ['q', 'Q1·Q2·Q3·Q4', function (r) { return r.p.metrik ? Number(r.p.metrik.q1 || 0) * 4 + Number(r.p.metrik.q2 || 0) * 3 + Number(r.p.metrik.q3 || 0) * 2 + Number(r.p.metrik.q4 || 0) : null; }],
        ['s', 'Sinta 1–2 · 3–4 · 5–6', function (r) { return r.a.pubRekap.S1 + r.a.pubRekap.S2; }], ['upd', 'Data per', function (r) { return r.p.metrik ? r.p.metrik.tanggal : null; }]];
      var col = cols.find(function (c) { return c[0] === pubState.sort; }) || cols[3];
      var srt = sortBy(rows, col[2], pubState.desc);
      html += '<div class="card" style="padding:0;margin-top:16px"><div class="tablewrap" style="border:0"><table class="t"><thead><tr>' + cols.map(function (c) { return '<th class="sort' + (c[0] !== 'nama' ? ' r' : '') + '" data-s="' + c[0] + '">' + c[1] + (pubState.sort === c[0] ? '<span class="arr">' + (pubState.desc ? '▼' : '▲') + '</span>' : '') + '</th>'; }).join('') + '<th></th></tr></thead><tbody>';
      srt.forEach(function (r) {
        var m = r.p.metrik, pr = r.a.pubRekap;
        html += '<tr class="click" data-id="' + r.p.id + '"><td><div class="name">' + esc(namaPendek(r.p.nama)) + '</div><div class="tiny">' + esc([r.p.unit, r.p.prodi].join(' · ')) + (r.p.sinta_id ? ' · SINTA ' + esc(r.p.sinta_id) : ' · <span class="soon">SINTA ID kosong</span>') + '</div></td>' +
          '<td class="r num">' + (m ? fmtNum(m.sinta_score) : '–') + '</td><td class="r num">' + (m ? fmtNum(m.scopus_artikel) : '–') + '</td><td class="r num">' + (m && m.scopus_h !== '' ? m.scopus_h : '–') + ' ' + spark(r.p.hist || []) + '</td><td class="r num">' + (m && m.gs_h !== '' ? m.gs_h : '–') + '</td>' +
          '<td class="r num">' + (m ? [m.q1, m.q2, m.q3, m.q4].map(function (x) { return x === '' || x == null ? 0 : x; }).join(' · ') : '–') + '</td><td class="r num">' + (pr.S1 + pr.S2) + ' · ' + (pr.S3 + pr.S4) + ' · ' + (pr.S5 + pr.S6) + '</td><td class="r small">' + (m ? fmtTgl(m.tanggal) : '–') + '</td>' +
          '<td>' + (isAdmin() && r.p.sinta_id ? '<button class="btn sm" data-sync="' + r.p.id + '">⟳</button>' : '') + '</td></tr>';
      });
      html += '</tbody></table></div></div>';
      var pg = $('#pg'); pg.innerHTML = html;
      $$('th[data-s]', pg).forEach(function (th) { th.onclick = function () { var s = th.getAttribute('data-s'); if (pubState.sort === s) pubState.desc = !pubState.desc; else { pubState.sort = s; pubState.desc = s !== 'nama'; } draw(); }; });
      $$('tr[data-id]', pg).forEach(function (tr) { tr.onclick = function (e) { if (e.target.closest('[data-sync]')) return; location.hash = '#/pegawai/' + tr.getAttribute('data-id'); }; });
      $$('[data-sync]', pg).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); busy(b, api('sinkronSinta', { id: b.getAttribute('data-sync') })).then(function (h) { toast('Tersinkron: H-index Scopus ' + h.metrik.scopus_h + ', +' + h.tambah + ' publikasi'); return loadData(true).then(draw); }).catch(gagal); }; });
    }
  }
  // ---------- Sinkron SINTA lewat browser ----------
  var SINTA_ORIGIN = 'https://sinta.kemdiktisaintek.go.id';
  var BOOKMARKLET = "(function(){var o=window.opener;var b=document.createElement('div');" +
    "b.style.cssText='position:fixed;z-index:2147483647;top:12px;right:12px;background:#1d3557;color:#fff;padding:12px 16px;border-radius:10px;font:14px/1.4 sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.3);max-width:380px';" +
    "document.body.appendChild(b);" +
    "if(location.hostname!=='sinta.kemdiktisaintek.go.id'){b.textContent='SIMPEG: jalankan bookmark ini di halaman SINTA.';return;}" +
    "if(!o){b.textContent='SIMPEG: buka SINTA lewat tombol \"Buka SINTA\" di SIMPEG, lalu klik bookmark ini lagi.';return;}" +
    "b.textContent='SIMPEG: menunggu daftar dosen dari SIMPEG...';" +
    "window.addEventListener('message',async function(e){var d=e.data;if(e.source!==o||!d||d.t!=='simpeg-ids')return;var org=e.origin,n=0,ids=d.ids.filter(function(x){return /^[0-9]{3,10}$/.test(x)});" +
    "var g=function(u){return fetch(u).then(function(r){return r.ok?r.text():''})};" +
    "for(var i=0;i<ids.length;i++){var id=ids[i];b.textContent='SIMPEG: mengambil '+(i+1)+' dari '+ids.length+' (SINTA ID '+id+')...';" +
    "try{var P='/authors/profile/'+id;var a=await g(P),s=await g(P+'/?view=scopus'),q=await g(P+'/?view=garuda');o.postMessage({t:'simpeg-html',id:id,profil:a,scopus:s,garuda:q},org);n++;}" +
    "catch(x){o.postMessage({t:'simpeg-html',id:id,err:String(x)},org);}" +
    "await new Promise(function(r){setTimeout(r,300)});}" +
    "o.postMessage({t:'simpeg-done'},org);b.textContent='SIMPEG: '+n+' profil terkirim. Kembali ke tab SIMPEG; tab ini boleh ditutup.';});" +
    "o.postMessage({t:'simpeg-ready'},'*');})();";
  function rampingkan(h) {
    return String(h || '').replace(/<head[\s\S]*?<\/head>/i, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, function (a, b) { return /quartile|'Q1'/.test(b) ? a : ''; });
  }
  function sinkronBrowser(rows, selesai) {
    var semua = rows.filter(function (r) { return r.p.sinta_id; });
    var m = modal('<h2>Sinkron SINTA lewat browser</h2>' +
      '<p class="small">SINTA menolak permintaan dari server Google, jadi data diambil oleh browser Anda sendiri lalu dikirim ke SIMPEG. Cukup tiga langkah:</p>' +
      '<ol class="small" style="line-height:1.8"><li><b>Sekali saja:</b> seret tombol ini ke bilah bookmark Chrome → <a class="btn sm amber" id="bm" href="#">SIMPEG ← SINTA</a> <span class="muted">(bila bilah bookmark tidak tampak, tekan Ctrl+Shift+B)</span></li>' +
      '<li>Klik <b>Buka SINTA</b> di bawah. SINTA terbuka di tab baru.</li><li>Di tab SINTA itu, klik bookmark <b>SIMPEG ← SINTA</b>. Biarkan kedua tab terbuka sampai selesai.</li></ol>' +
      '<label class="check"><input type="checkbox" id="lama" checked> Hanya dosen yang belum pernah disinkron atau datanya lebih dari 7 hari</label>' +
      '<p class="small" id="jml"></p><div class="progress" style="height:10px"><i id="bar" style="width:0"></i></div><p class="small" id="stat">Menunggu bookmark dijalankan di tab SINTA…</p>' +
      '<div id="logS" class="small" style="max-height:160px;overflow:auto"></div>' +
      '<div class="actions"><button class="btn" data-close>Tutup</button><button class="btn primary" id="buka">Buka SINTA</button></div>',
      { wide: true, noFocus: true, onClose: function () { window.removeEventListener('message', onMsg); if (diproses && selesai) selesai(); } });
    var bm = $('#bm', m.el);
    bm.setAttribute('href', 'javascript:' + encodeURIComponent(BOOKMARKLET));
    bm.onclick = function (e) { e.preventDefault(); toast('Seret tombol ini ke bilah bookmark, jangan diklik di sini.'); };
    var map = {}, total = 0, diproses = 0, gagalN = 0, antre = [], jalan = false, ambilSelesai = false;
    var target = function () {
      var batas = S.today.getTime() - 7 * 86400000;
      return semua.filter(function (r) { if (!$('#lama', m.el).checked) return true; var t = r.p.sinta_sinkron ? (K.tgl(r.p.sinta_sinkron) || 0) : 0; return !t || t.getTime() < batas; });
    };
    var hitung = function () { var t = target(); map = {}; t.forEach(function (r) { map[String(r.p.sinta_id)] = r; }); total = Object.keys(map).length; $('#jml', m.el).innerHTML = '<b>' + total + '</b> dosen akan disinkron (dari ' + semua.length + ' dosen yang memiliki SINTA ID pada filter saat ini).'; };
    $('#lama', m.el).onchange = hitung; hitung();
    var tulis = function (html) { var l = $('#logS', m.el); if (l) { l.insertAdjacentHTML('afterbegin', '<div>' + html + '</div>'); } };
    var status = function () {
      var st = $('#stat', m.el); if (!st) return;
      $('#bar', m.el).style.width = (total ? Math.round(diproses / total * 100) : 0) + '%';
      st.textContent = diproses + ' dari ' + total + ' tersimpan' + (gagalN ? ' · ' + gagalN + ' gagal' : '') + (ambilSelesai && !antre.length && !jalan ? ' — selesai.' : '…');
    };
    var proses = function () {
      if (jalan || !antre.length) { status(); return; }
      jalan = true;
      var d = antre.shift(), r = map[d.id];
      var done = function () { jalan = false; diproses++; status(); proses(); };
      if (!r) { jalan = false; proses(); return; }
      if (d.err || !d.profil) { gagalN++; tulis('✕ ' + esc(namaPendek(r.p.nama)) + ': ' + esc(d.err || 'halaman tidak terbaca')); done(); return; }
      api('simpanSintaHtml', { id: r.p.id, profil: rampingkan(d.profil), scopus: rampingkan(d.scopus), garuda: rampingkan(d.garuda) }).then(function (h) {
        tulis('✓ ' + esc(namaPendek(r.p.nama)) + ': H-index Scopus ' + esc(h.metrik.scopus_h) + ' · GS ' + esc(h.metrik.gs_h) + (h.tambah ? ' · +' + h.tambah + ' publikasi' : ''));
        done();
      }).catch(function (e) { gagalN++; tulis('✕ ' + esc(namaPendek(r.p.nama)) + ': ' + esc(e.message)); done(); });
    };
    var onMsg = function (e) {
      if (e.origin !== SINTA_ORIGIN || !e.data || typeof e.data !== 'object') return;
      if (e.data.t === 'simpeg-ready') {
        hitung();
        if (!total) { $('#stat', m.el).textContent = 'Tidak ada dosen yang perlu disinkron.'; return; }
        diproses = 0; gagalN = 0; antre = []; ambilSelesai = false;
        e.source.postMessage({ t: 'simpeg-ids', ids: Object.keys(map) }, SINTA_ORIGIN);
        $('#stat', m.el).textContent = 'Bookmark terhubung. Mengambil data…';
      } else if (e.data.t === 'simpeg-html') { antre.push(e.data); proses(); }
      else if (e.data.t === 'simpeg-done') { ambilSelesai = true; status(); if (!antre.length && !jalan) toast('Sinkron SINTA selesai: ' + (diproses - gagalN) + ' berhasil' + (gagalN ? ', ' + gagalN + ' gagal' : '') + '.', !!gagalN); }
    };
    window.addEventListener('message', onMsg);
    $('#buka', m.el).onclick = function () { window.open(SINTA_ORIGIN + '/', 'simpeg_sinta'); $('#stat', m.el).textContent = 'SINTA dibuka di tab baru. Klik bookmark "SIMPEG ← SINTA" di tab tersebut.'; };
  }
  window.__SIMPEG_BOOKMARKLET = BOOKMARKLET;

  function trenH(rows) {
    var months = {};
    rows.forEach(function (r) {
      var last = {};
      (r.p.hist || []).forEach(function (h) { last[h[0].slice(0, 7)] = h; });
      Object.keys(last).forEach(function (mo) { months[mo] = months[mo] || {}; months[mo][r.p.id] = last[mo]; });
    });
    var ks = Object.keys(months).sort();
    if (!ks.length) return '<div class="empty">Belum ada riwayat. Tren terbentuk setelah beberapa kali sinkron SINTA.</div>';
    // carry-forward nilai terakhir tiap dosen
    var cur = {}, ptsS = [], ptsG = [];
    ks.forEach(function (mo) {
      Object.keys(months[mo]).forEach(function (id) { cur[id] = months[mo][id]; });
      var vS = [], vG = []; Object.keys(cur).forEach(function (id) { if (cur[id][1] != null) vS.push(cur[id][1]); if (cur[id][2] != null) vG.push(cur[id][2]); });
      var lbl = BLN[Number(mo.slice(5, 7)) - 1] + ' ' + mo.slice(2, 4);
      ptsS.push([lbl, median(vS)]); ptsG.push([lbl, median(vG)]);
    });
    return chartLine([{ name: 'Median H-index Scopus', color: 'var(--j-lk)', pts: ptsS }, { name: 'Median H-index Google Scholar', color: '#e07a24', pts: ptsG }]);
  }
  function eksporPublikasi(rows) {
    var head = ['NPP', 'Nama', 'Unit', 'Prodi', 'JAD', 'SINTA ID', 'SINTA score', 'SINTA score 3th', 'Artikel Scopus', 'Sitasi Scopus', 'H-index Scopus', 'Artikel GS', 'Sitasi GS', 'H-index GS', 'H-index WoS', 'Q1', 'Q2', 'Q3', 'Q4', 'Tanpa Q', 'Sinta 1', 'Sinta 2', 'Sinta 3', 'Sinta 4', 'Sinta 5', 'Sinta 6', 'Data per'];
    var data = rows.map(function (r) { var m = r.p.metrik || {}, pr = r.a.pubRekap; return [r.p.npp, r.p.nama, r.p.unit, r.p.prodi, r.a.jab || '', r.p.sinta_id, m.sinta_score, m.sinta_score_3y, m.scopus_artikel, m.scopus_sitasi, m.scopus_h, m.gs_artikel, m.gs_sitasi, m.gs_h, m.wos_h, m.q1, m.q2, m.q3, m.q4, m.noq, pr.S1, pr.S2, pr.S3, pr.S4, pr.S5, pr.S6, m.tanggal]; });
    var ids = {}; rows.forEach(function (r) { ids[r.p.id] = r.p; });
    var ph = ['Nama dosen', 'Judul', 'Tahun', 'Jurnal', 'Kategori', 'Kuartil', 'Sinta', 'SJR', 'Urutan', 'Jml penulis', 'Korespondensi', 'Sumber', 'Terverifikasi'];
    var pd = [];
    rows.forEach(function (r) { r.pubs.forEach(function (x) { pd.push([r.p.nama, '', x.tahun, '', x.kategori, x.kuartil, x.sinta, x.sjr, x.urutan, x.jml_penulis, x.korespondensi ? 'ya' : '', x.sumber, x.diverifikasi ? 'ya' : '']); }); });
    unduhExcel('SIMPEG_Publikasi_' + K.iso(S.today) + '.xlsx', [{ name: 'Metrik SINTA', rows: [head].concat(data) }, { name: 'Rekap publikasi', rows: [ph].concat(pd) }]);
  }

  // ============================== PENSIUN ==============================
  var pensState = { win: 5 };
  function pgPensiun() {
    withData(function () {
      var fb = filterBar(draw, { noKesiapan: true });
      var up = (S.info && S.info.usiaPensiun) || K.USIA_DEFAULT;
      setApp('<div class="pagehead"><div><h1>Proyeksi Pensiun ' + (S.mode === 'Tendik' ? 'Tenaga Kependidikan' : 'Dosen') + '</h1><p>Tanggal pensiun memakai data kepegawaian; bila kosong dihitung dari tanggal lahir (' +
        (S.mode === 'Tendik' ? 'tendik ' + up.TENDIK + ' th; pegawai kontrak tanpa tanggal pensiun mengikuti masa kontrak' : 'dosen ' + up.DOSEN + ' th, profesor ' + up.PROFESOR + ' th') + ').</p></div><button class="btn" id="xls">⬇ Unduh Excel</button></div>' + fb.html + '<div id="pg"></div>');
      fb.bind($('#app'));
      $('#xls').onclick = function () { eksporPegawai(rowsWin()); };
      draw();
    });
    function rowsWin() { return sortBy(filtered().filter(function (r) { return r.a.pensiun && (pensState.win === 0 || (r.a.sisaKerja && (r.a.sudahPensiun || r.a.sisaKerja.totalBulan < pensState.win * 12))); }), function (r) { return r.a.pensiun; }); }
    function draw() {
      var all = filtered();
      setCount(all.length);
      var y0 = S.today.getFullYear(), cols = [];
      for (var y = y0; y < y0 + 15; y++) cols.push({ label: String(y).slice(2), parts: {}, names: {} });
      var tendik = S.mode === 'Tendik';
      all.forEach(function (r) { var ty = r.a.tahunPensiun; if (ty == null || ty < y0 || ty >= y0 + 15 || r.a.sudahPensiun) return; var c = cols[ty - y0], k = tendik ? (r.a.kontrak ? 'kontrak' : 'tetap') : (r.a.jabSingkat || 'TP'); c.parts[k] = (c.parts[k] || 0) + 1; (c.names[k] = c.names[k] || []).push(namaPendek(r.p.nama)); });
      cols.forEach(function (c) { c.label = "'" + c.label; });
      var keys = tendik ? STATUS_KEYS : JAB_KEYS;
      var rows = rowsWin();
      var wins = [[1, '≤ 1 th'], [2, '≤ 2 th'], [5, '≤ 5 th'], [10, '≤ 10 th'], [0, 'Semua']];
      var html = '<div class="card"><h2>Jumlah pensiun per tahun (' + y0 + '–' + (y0 + 14) + ')</h2>' + chartStackCols(cols, keys, { h: 260, w: 1240 }) + '</div>' +
        '<div class="card"><div class="row"><h2 style="margin:0">Daftar pensiun</h2><span class="spacer"></span><div class="chipset">' + wins.map(function (w) { return '<button class="chip' + (pensState.win === w[0] ? ' on' : '') + '" data-w="' + w[0] + '">' + w[1] + '</button>'; }).join('') + '</div></div>' +
        '<div class="tablewrap" style="margin-top:12px"><table class="t"><thead><tr><th>Nama</th><th>' + (tendik ? 'Unit · Bagian' : 'Fakultas · Prodi') + '</th>' + (tendik ? '<th>Jabatan</th>' : '<th>JAD</th>') + '<th>Tanggal lahir</th><th>Tanggal pensiun</th><th>Sisa</th><th>Masa kerja</th>' + (tendik ? '' : '<th>Batas usul JAD</th>') + '</tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) {
          return '<tr class="click" data-id="' + r.p.id + '"><td><div class="name">' + esc(namaPendek(r.p.nama)) + '</div></td><td>' + esc(r.p.unit || '') + '<div class="tiny">' + esc((tendik ? r.p.bagian : r.p.prodi) || '') + '</div></td><td' + (tendik ? ' class="small" style="max-width:300px"' : '') + '>' + (tendik ? esc(r.p.jabatan_tugas || '') : jabBadge(r.a.jab)) + '</td><td>' + fmtTgl(r.p.tgl_lahir) + '</td><td><b>' + fmtTgl(r.a.pensiun) + '</b>' + (r.a.pensiunSumber !== 'data' ? '<div class="tiny">' + esc(r.a.pensiunSumber) + '</div>' : '') + '</td><td>' + sisaTeks(r.a) + '</td><td>' + K.fmtMasa(r.a.masaKerja) + '</td>' + (tendik ? '' : '<td class="small">' + (r.a.jab === 'Profesor' ? '–' : (r.a.batasUsul ? (r.a.batasUsul < S.today ? '<span class="warnline">lewat (' + fmtTgl(r.a.batasUsul) + ')</span>' : fmtTgl(r.a.batasUsul)) : '–')) + '</td>') + '</tr>';
        }).join('') : '<tr><td colspan="8" class="empty">Tidak ada ' + namaJenis(S.mode) + ' yang pensiun dalam rentang ini.</td></tr>') + '</tbody></table></div>' +
        (function () { var k = all.filter(function (r) { return !r.a.pensiun && r.a.pensiunSumber === 'kontrak'; }); return k.length ? '<p class="small muted" style="margin-top:10px">' + k.length + ' pegawai kontrak tanpa tanggal pensiun (mengikuti masa kontrak) tidak dimasukkan: ' + k.map(function (r) { return esc(namaPendek(r.p.nama)); }).join(', ') + '.</p>' : ''; })() + '</div>';
      var pg = $('#pg'); pg.innerHTML = html;
      $$('[data-w]', pg).forEach(function (b) { b.onclick = function () { pensState.win = Number(b.getAttribute('data-w')); draw(); }; });
      $$('tr[data-id]', pg).forEach(function (tr) { tr.onclick = function () { location.hash = '#/pegawai/' + tr.getAttribute('data-id'); }; });
    }
  }

  // ============================== PROFIL (saya / detail) ==============================
  function pgSaya() {
    if (!S.user.pegawai_id) { setApp('<div class="card empty">Akun ini tidak terhubung ke data pegawai.' + (isPimpinan() ? ' <a href="' + beranda() + '">Buka dashboard</a>' : '') + '</div>'); return; }
    loading('Memuat profil…');
    api('saya').then(function (d) {
      if (!d.pegawai) { setApp('<div class="card empty">Data pegawai Anda tidak ditemukan. Hubungi admin.</div>'); return; }
      S.saya = d;
      renderProfil({ pegawai: d.pegawai, publikasi: d.publikasi, metrik: d.metrik, usulan: d.usulan, mode: 'self' }, pgSaya);
    }).catch(function (e) { setApp('<div class="card empty">' + esc(e.message) + '</div>'); });
  }
  function pgDetail(id) {
    loading('Memuat profil…');
    var go = function () {
      return api('detailPegawai', { id: id }).then(function (d) {
        renderProfil({ pegawai: d.pegawai, publikasi: d.publikasi, metrik: d.metrik, usulan: d.usulan, akun: d.akun, mode: isAdmin() ? 'admin' : 'pimpinan' }, function () { loadData(true).catch(function () { }); pgDetail(id); });
      });
    };
    (S.info ? go() : api('info').then(function (i) { S.info = i; return go(); })).catch(function (e) { setApp('<div class="card empty">' + esc(e.message) + '<br><br><a href="#/pegawai">← Kembali</a></div>'); });
  }

  var profTab = 'karier';
  function renderProfil(ctx, reload) {
    var p = ctx.pegawai, pubs = ctx.publikasi || [], mode = ctx.mode;
    var a = K.analisa(p, pubs, S.today, S.info);
    var dosen = (p.jenis || 'Dosen') === 'Dosen';
    var mets = sortBy(ctx.metrik || [], function (m) { return m.tanggal; });
    var m = mets[mets.length - 1];
    var canEditSelf = mode === 'self' || mode === 'admin';
    var pend = (ctx.usulan || []).filter(function (u) { return u.status === 'Menunggu'; }).length;
    if (mode !== 'self') { setMode(dosen ? 'Dosen' : 'Tendik'); updateNav(); }
    var head = '<div class="pagehead" style="margin-bottom:8px">' + (mode !== 'self' ? '<a href="' + linkList(p) + '" class="small">← Data ' + (dosen ? 'dosen' : 'tendik') + '</a>' : '<span></span>') + '<div class="row">' +
      (mode === 'admin' ? '<button class="btn" id="edAll">✎ Ubah data</button><button class="btn danger" id="del">Hapus</button>' : '') +
      '<button class="btn" onclick="window.print()">⎙ Cetak</button></div></div>';
    var akPct = a.target && a.akAcuan != null ? Math.min(100, Math.round(a.akAcuan / a.target.ak * 100)) : null;
    var card = '<div class="card"><div class="profile-head"><div class="avatar">' + esc(inisial(p.nama)) + '</div><div class="info"><h1>' + esc(rapat(p.nama)) + '</h1>' +
      '<div class="idline">' + (p.npp ? '<span>NPP <b>' + esc(p.npp) + '</b></span>' : '') + (p.nidn ? '<span>NIDN <b>' + esc(p.nidn) + '</b></span>' : '') + (p.nuptk ? '<span>NUPTK <b>' + esc(p.nuptk) + '</b></span>' : '') +
      '<span>' + esc([p.unit, dosen ? p.prodi : p.bagian].filter(Boolean).join(' · ')) + '</span><span>' + esc(p.status_kepegawaian || '') + '</span>' + (p.status_aktif && p.status_aktif !== 'Aktif' ? '<span class="st st-bad">' + esc(p.status_aktif) + '</span>' : '') + '</div>' +
      '<div class="row" style="margin-top:8px">' + (dosen ? jabBadgeLong(a.jab) + ' ' + kesiapanBadge(a) : '<span class="badge">Tenaga kependidikan · ' + esc(a.tugasKel) + '</span>') + (p.jabatan_tugas ? '<span class="small muted">' + (dosen ? 'Tugas tambahan: ' : '') + esc(p.jabatan_tugas) + '</span>' : '') + '</div></div></div>' +
      '<div class="stats">' +
      stat('Masa kerja', K.fmtMasa(a.masaKerja), 'sejak ' + fmtTgl(p.tmt_pegawai)) +
      (dosen ? stat('Lama di JAD', a.lamaJad ? K.fmtMasa(a.lamaJad) : '–', a.lamaJad ? 'TMT ' + fmtTgl(p.tmt_jafung) : 'belum ber-JAD') : '') +
      (dosen ? '<div class="stat"><div class="k">Angka kredit</div><div class="v">' + (a.akAcuan != null ? fmtNum(a.akAcuan) : '–') + (a.target ? '<small class="small muted"> / ' + a.target.ak + '</small>' : '') + '</div>' + (akPct != null ? '<div class="progress"><i style="width:' + akPct + '%"></i></div>' : '') + '<div class="d">' + (a.akTerkini != null ? 'AK terkini' + (p.tgl_pak ? ' (PAK ' + fmtTgl(p.tgl_pak) + ')' : '') : 'AK pada SK JAD') + (a.target ? ' · target ' + esc(a.target.ke) : '') + '</div></div>' : '') +
      stat('Usia', a.usia ? a.usia.th + ' th' : '–', fmtTgl(p.tgl_lahir)) +
      (!dosen ? stat('Status · golongan', esc(a.kontrak ? 'Kontrak' : 'Tetap') + (p.golongan ? ' · ' + esc(p.golongan) : ''), esc(p.pangkat || (a.kontrak ? 'tanpa pangkat yayasan' : ''))) : '') +
      (!dosen ? stat('Pendidikan', esc(p.pendidikan || '–'), esc([p.tahun_lulus, p.alumni_pt].filter(Boolean).join(' · '))) : '') +
      stat('Pensiun', a.pensiun ? fmtTgl(a.pensiun) : (a.pensiunSumber === 'kontrak' ? 'Kontrak' : '–'), a.sudahPensiun ? 'sudah lewat' : (a.sisaKerja ? 'sisa ' + K.fmtMasa(a.sisaKerja) : (a.pensiunSumber === 'kontrak' ? 'mengikuti masa kontrak' : ''))) +
      (!dosen ? stat('Sertifikat', String(a.sert.jumlah), a.sert.habis + a.sert.segera ? (a.sert.habis + a.sert.segera) + ' habis/≤ 6 bln' : 'kompetensi & pelatihan') : '') +
      (dosen ? stat('H-index Scopus / GS', m ? (m.scopus_h === '' ? '–' : m.scopus_h) + ' / ' + (m.gs_h === '' ? '–' : m.gs_h) : '–', m ? 'SINTA ' + fmtTgl(m.tanggal) : (p.sinta_id ? 'belum disinkron' : 'SINTA ID belum diisi')) : '') +
      '</div></div>';
    var tabs = dosen ? [['karier', 'Karier & syarat JAD'], ['data', 'Data kepegawaian'], ['pub', 'Publikasi (' + pubs.length + ')'], ['sinta', 'SINTA & H-index'], ['sert', 'Sertifikat & pelatihan (' + a.sert.jumlah + ')']] :
      [['data', 'Data kepegawaian'], ['sert', 'Sertifikat & pelatihan (' + a.sert.jumlah + ')']];
    if (mode !== 'pimpinan') tabs.push(['usulan', 'Usulan perubahan' + (pend ? ' (' + pend + ')' : '')]);
    if (mode === 'admin') tabs.push(['akun', 'Akun']);
    if (!tabs.some(function (t) { return t[0] === profTab; })) profTab = tabs[0][0];
    setApp(head + card + '<div class="tabs" id="ptabs">' + tabs.map(function (t) { return '<button data-tab="' + t[0] + '"' + (profTab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div><div id="pbody"></div>');
    $$('#ptabs button').forEach(function (b) { b.onclick = function () { profTab = b.getAttribute('data-tab'); $$('#ptabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); body(); }; });
    if ($('#edAll')) $('#edAll').onclick = function () { formPegawai(p, reload); };
    if ($('#del')) $('#del').onclick = function () {
      konfirmasi('Hapus pegawai?', 'Data <b>' + esc(p.nama) + '</b> beserta publikasi, metrik, usulan, dan akunnya akan dihapus permanen. Untuk pegawai yang pensiun/keluar, sebaiknya ubah <i>status keaktifan</i> saja.', 'Hapus permanen', true).then(function (y) {
        if (y) api('hapusPegawai', { id: p.id }).then(function () { toast('Data dihapus.'); S.data = null; location.hash = linkList(p); }).catch(gagal);
      });
    };
    body();

    function body() {
      var el = $('#pbody');
      if (profTab === 'karier') el.innerHTML = tabKarier();
      else if (profTab === 'data') el.innerHTML = tabData();
      else if (profTab === 'pub') el.innerHTML = tabPub();
      else if (profTab === 'sinta') el.innerHTML = tabSinta();
      else if (profTab === 'usulan') el.innerHTML = tabUsulan();
      else if (profTab === 'sert') el.innerHTML = tabSert();
      else if (profTab === 'akun') el.innerHTML = tabAkun();
      bindBody(el);
    }
    function tabKarier() {
      var h = '';
      if (a.kesiapan === 'Puncak') {
        h += '<div class="card"><h2>Jenjang Profesor</h2><p>Jenjang jabatan akademik tertinggi telah dicapai sejak ' + fmtTgl(p.tmt_jafung) + '. Pensiun ' + fmtTgl(a.pensiun) + '.</p><p class="small muted">Profesor yang tidak memenuhi BKD/indikator kinerja dapat dihentikan sementara tunjangan profesi dan kehormatannya.</p></div>';
        return h;
      }
      h += '<div class="grid g-wide"><div class="card"><h2>Syarat kenaikan ke ' + esc(a.target ? a.target.ke : '') + '</h2><div class="sub">Indikatif — ✓ terpenuhi · ! perlu verifikasi · ✕ belum terpenuhi</div><ul class="syarat">' +
        (a.syarat || []).map(function (s) { return '<li>' + ico(s.status, '') + '<div><div class="lbl">' + esc(s.label) + '</div><div class="ket">' + esc(s.ket) + '</div></div></li>'; }).join('') +
        '<li>' + ico('na') + '<div><div class="lbl">Lulus uji kompetensi</div><div class="ket">Dinilai saat pengusulan (penilaian usulan disetarakan dengan uji kompetensi)</div></div></li></ul></div>';
      h += '<div class="card"><h2>Ringkasan</h2><dl class="kv" style="grid-template-columns:130px 1fr">' +
        '<dt>JAD sekarang</dt><dd>' + esc(a.jab) + (p.ak !== '' ? ' (AK ' + esc(p.ak) + ')' : '') + '</dd>' +
        (a.target ? '<dt>Target</dt><dd>' + esc(a.target.ke) + ' (AK ' + a.target.ak + ')</dd>' : '') +
        (a.akKurang != null ? '<dt>Kekurangan AK</dt><dd>' + a.akKurang + (a.akPenelitianMin ? ' · min. ' + a.akPenelitianMin + ' dari penelitian' : '') + '</dd>' : '') +
        (a.tingkat && a.tingkat.berikut ? '<dt>Jenjang AK berikutnya</dt><dd>' + a.tingkat.berikut.ak + ' (' + esc(a.tingkat.berikut.jab) + ', ' + a.tingkat.berikut.gol + ')</dd>' : '') +
        (a.batasUsul ? '<dt>Batas usul JAD</dt><dd>' + (a.batasUsul < S.today ? '<span class="warnline">' + fmtTgl(a.batasUsul) + ' (sudah lewat)</span>' : fmtTgl(a.batasUsul)) + '</dd>' : '') +
        (a.loncat ? '<dt>Loncat ke ' + esc(K.SINGKAT[a.loncat.ke]) + '</dt><dd>' + (a.loncat.memenuhi ? '<span class="st st-ok">berpotensi</span> ' : '') + '<span class="small">' + esc(a.loncat.ket) + '</span></dd>' : '') +
        '</dl>' + (mode === 'self' ? '<hr><p class="small muted">AK, TMT, atau pendidikan tidak sesuai? Ajukan lewat tab <b>Usulan perubahan</b> dengan melampirkan tautan SK/PAK.</p>' : '') + '</div></div>';
      if (a.syaratKhusus && a.syaratKhusus.opsi && a.syaratKhusus.opsi.length) {
        var used = a.syaratKhusus.artikel || [];
        h += '<div class="card"><h2>Syarat khusus publikasi</h2><div class="sub">Pilihan yang diterima untuk kenaikan ke ' + esc(a.target.ke) + '</div><ul class="small">' + a.syaratKhusus.opsi.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ul>' +
          '<p class="small muted">Ketentuan umum: bukan penulis tunggal, bukan dari tesis/disertasi, bukan terbitan institusi sendiri, bukan prosiding.</p>' +
          (used.length ? '<h3>Artikel yang terdeteksi memenuhi</h3>' + pubs.filter(function (x) { return used.indexOf(x.id) >= 0; }).map(function (x) { return pubItem(x, true, false); }).join('') :
            '<div class="callout">Belum ada artikel yang memenuhi. ' + (canEditSelf ? 'Tambahkan publikasi di tab <b>Publikasi</b> lengkap dengan kuartil/peringkat Sinta, SJR, urutan penulis, dan status korespondensi.' : '') + '</div>') + '</div>';
      }
      if (a.target && a.target.ke === 'Profesor' || a.jab === 'Lektor Kepala') {
        var st = {}; try { st = typeof p.syarat_tambahan === 'string' ? JSON.parse(p.syarat_tambahan || '{}') : (p.syarat_tambahan || {}); } catch (e) { }
        h += '<div class="card"><h2>Syarat khusus tambahan Profesor</h2><div class="sub">Pilih yang sudah dimiliki (cukup salah satu). Simpan bukti untuk pengusulan.</div>' +
          K.SYARAT_TAMBAHAN_GB.map(function (x) { return '<label class="check"><input type="checkbox" data-st="' + x.k + '"' + (st[x.k] ? ' checked' : '') + (canEditSelf ? '' : ' disabled') + '> ' + esc(x.label) + '</label>'; }).join('') +
          (canEditSelf ? '<div class="row" style="margin-top:8px"><button class="btn primary sm" id="saveST">Simpan</button></div>' : '') + '</div>';
      }
      if (canEditSelf && a.jab !== 'Tenaga Pengajar') {
        h += '<div class="card"><h2>Konfirmasi kinerja</h2><div class="sub">Dinyatakan sendiri oleh dosen; diverifikasi saat pengusulan</div>' +
          '<label class="check"><input type="checkbox" id="cBkd"' + (bool(p.bkd_ok) ? ' checked' : '') + '> BKD terpenuhi 4 semester berturut-turut di perguruan tinggi ini</label>' +
          '<label class="check"><input type="checkbox" id="cSkp"' + (bool(p.skp_ok) ? ' checked' : '') + '> SKP dengan predikat minimal "Baik" 2 tahun berturut-turut</label>' +
          '<div class="row" style="margin-top:8px"><button class="btn primary sm" id="saveKin">Simpan</button></div></div>';
      }
      return h;
    }
    function tabData() {
      var grp = dosen ? [
        ['Identitas', ['nama', 'npp', 'nidn', 'nuptk', 'jk', 'tempat_lahir', 'tgl_lahir', 'jenis', 'status_aktif']],
        ['Kepegawaian', ['unit', 'prodi', 'status_kepegawaian', 'tmt_pegawai', 'tgl_pensiun', 'pangkat', 'golongan', 'jabatan_tugas']],
        ['Pendidikan & jabatan akademik', ['pendidikan', 'pendidikan_lulus', 'tahun_doktor', 'jafung', 'ak', 'tmt_jafung', 'ak_terkini', 'tgl_pak', 'serdos_no', 'serdos_thn']],
        ['Kontak & profil riset', ['email', 'hp', 'alamat', 'kodepos', 'sinta_id', 'scopus_id', 'gs_id', 'wos_id', 'orcid']]
      ] : [
        ['Identitas', ['nama', 'npp', 'jk', 'tempat_lahir', 'tgl_lahir', 'jenis', 'status_aktif']],
        ['Kepegawaian', ['unit', 'bagian', 'jabatan_tugas', 'kelompok_tugas', 'status_kepegawaian', 'tmt_pegawai', 'tgl_pensiun', 'pangkat', 'golongan']],
        ['Pendidikan', ['pendidikan', 'pendidikan_lulus', 'tahun_lulus', 'alumni_pt']],
        ['Kontak', ['email', 'hp', 'alamat', 'kodepos']]
      ];
      var h = '<div class="grid g2">' + grp.map(function (g) {
        return '<div class="card"><h2>' + g[0] + '</h2><dl class="kv">' + g[1].filter(function (k) { return k in p || mode !== 'pimpinan'; }).map(function (k) {
          var v = p[k]; if (F_TGL.indexOf(k) >= 0) v = fmtTgl(v); else v = esc(v === '' || v == null ? '–' : v);
          if (k === 'sinta_id' && p[k]) v = '<a href="https://sinta.kemdiktisaintek.go.id/authors/profile/' + encodeURIComponent(p[k]) + '" target="_blank" rel="noopener">' + v + ' ↗</a>';
          if (k === 'scopus_id' && p[k]) v = '<a href="https://www.scopus.com/authid/detail.uri?authorId=' + encodeURIComponent(p[k]) + '" target="_blank" rel="noopener">' + v + ' ↗</a>';
          if (k === 'gs_id' && p[k]) v = '<a href="https://scholar.google.com/citations?user=' + encodeURIComponent(p[k]) + '" target="_blank" rel="noopener">' + v + ' ↗</a>';
          if (k === 'tgl_pensiun' && !p[k] && a.pensiun) v = fmtTgl(a.pensiun) + ' <span class="tiny muted">(' + esc(a.pensiunSumber) + ')</span>';
          if (k === 'tgl_pensiun' && !p[k] && a.pensiunSumber === 'kontrak') v = '<span class="muted">mengikuti masa kontrak</span>';
          if (k === 'kelompok_tugas') v = esc(a.tugasKel) + (p[k] ? ' <span class="tiny muted">(' + esc(p[k]) + ')</span>' : '');
          return '<dt>' + esc(lbl(k, p.jenis)) + '</dt><dd>' + v + '</dd>';
        }).join('') + '</dl></div>';
      }).join('') + '</div>';
      if (mode === 'admin' && p.catatan) h += '<div class="card"><h2>Catatan admin</h2><p>' + esc(p.catatan) + '</p></div>';
      h += '<p class="small muted">Terakhir diperbarui ' + fmtWaktu(p.diperbarui) + (p.diperbarui_oleh ? ' oleh ' + esc(p.diperbarui_oleh) : '') + '</p>';
      if (mode === 'self') h += '<div class="row"><button class="btn primary" id="edMandiri">✎ Ubah kontak' + (dosen ? ' &amp; ID riset' : '') + '</button><button class="btn" id="usul">Usulkan perubahan data kepegawaian</button></div>';
      return h;
    }
    function tabSert() {
      var L = a.sert.list;
      var h = '<div class="card"><h2>Sertifikat &amp; pelatihan' + (canEditSelf ? '<button class="btn sm primary" id="addSert">+ Tambah</button>' : '') + '</h2>' +
        '<div class="sub">' + (dosen ? 'Sertifikat profesi/kompetensi (mis. Insinyur, SKK, auditor mutu) dan pelatihan. Sertifikat pendidik (serdos) ada di Data kepegawaian.' :
          'Sertifikat kompetensi (BNSP/LSP), sertifikat profesi, dan pelatihan yang relevan dengan tugas.') + '</div>';
      if (!L.length) h += '<div class="empty">Belum ada sertifikat tercatat.' + (mode === 'self' ? ' Tambahkan sertifikat Anda beserta tautan buktinya.' : '') + '</div>';
      L.forEach(function (x, i) {
        var b = K.tgl(x.berlaku), st = !b ? '<span class="st st-ok">berlaku</span>' : (b < S.today ? '<span class="st st-bad">habis ' + fmtTgl(b) + '</span>' : (K.selisih(S.today, b).totalBulan < 6 ? '<span class="st st-cek">habis ' + fmtTgl(b) + '</span>' : '<span class="st st-ok">berlaku s.d. ' + fmtTgl(b) + '</span>'));
        h += '<div class="pubitem"><div class="row"><div style="flex:1"><div class="ttl">' + esc(x.nama) + '</div><div class="meta">' + [x.jenis, x.penerbit, x.nomor ? 'No. ' + x.nomor : '', x.tahun].filter(Boolean).map(esc).join(' · ') +
          ' ' + st + (x.bukti ? ' · <a href="' + esc(x.bukti) + '" target="_blank" rel="noopener">bukti ↗</a>' : '') + '</div></div>' +
          (canEditSelf ? '<div class="row"><button class="btn sm" data-es="' + i + '">Ubah</button><button class="btn sm danger" data-ds="' + i + '">Hapus</button></div>' : '') + '</div></div>';
      });
      return h + '</div>';
    }
    function pubItem(x, hl, actions) {
      var meta = [];
      if (x.kuartil) meta.push('<span class="q">' + esc(x.kuartil) + '</span>');
      if (x.sinta) meta.push('<span class="q">Sinta ' + esc(x.sinta) + '</span>');
      meta.push(esc(x.kategori || ''));
      if (x.tahun) meta.push(esc(x.tahun));
      if (x.sjr !== '' && x.sjr != null) meta.push('SJR ' + esc(x.sjr));
      if (x.urutan) meta.push('penulis ke-' + esc(x.urutan) + (x.jml_penulis ? ' dari ' + esc(x.jml_penulis) : ''));
      if (bool(x.korespondensi)) meta.push('korespondensi');
      if (bool(x.dari_tesis)) meta.push('<span class="soon">dari tesis/disertasi</span>');
      if (bool(x.terbitan_sendiri)) meta.push('<span class="soon">terbitan institusi sendiri</span>');
      meta.push('<span class="tiny">' + esc(x.sumber || '') + '</span>');
      meta.push(bool(x.diverifikasi) ? '<span class="st st-ok">terverifikasi</span>' : '<span class="st st-kurang">belum diverifikasi</span>');
      var link = x.doi ? 'https://doi.org/' + x.doi : x.url;
      return '<div class="pubitem' + (hl ? ' hl' : '') + '"><div class="row"><div style="flex:1"><div class="ttl">' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(x.judul) + '</a>' : esc(x.judul)) + '</div>' +
        '<div class="small muted">' + esc(x.jurnal || '') + '</div><div class="meta">' + meta.join(' · ') + '</div></div>' +
        (actions ? '<div class="row">' + (mode === 'admin' && !bool(x.diverifikasi) ? '<button class="btn sm" data-ver="' + x.id + '">✓ Verifikasi</button>' : '') + '<button class="btn sm" data-ep="' + x.id + '">Ubah</button><button class="btn sm danger" data-dp="' + x.id + '">Hapus</button></div>' : '') + '</div></div>';
    }
    function tabPub() {
      var rk = a.pubRekap, used = (a.syaratKhusus && a.syaratKhusus.artikel) || [];
      var list = sortBy(pubs, function (x) { return Number(x.tahun) || 0; }, true);
      var h = '<div class="card"><h2>Daftar publikasi' + (canEditSelf ? '<span class="row"><button class="btn sm" id="addPub">+ Tambah publikasi</button>' + (p.sinta_id ? '<button class="btn sm amber" id="syncPub">⟳ Ambil dari SINTA</button>' : '') + '</span>' : '') + '</h2>' +
        '<div class="sub">' + rk.total + ' publikasi · Q1 ' + rk.Q1 + ' · Q2 ' + rk.Q2 + ' · Q3 ' + rk.Q3 + ' · Q4 ' + rk.Q4 + ' · Sinta 1–2 ' + (rk.S1 + rk.S2) + ' · Sinta 3–4 ' + (rk.S3 + rk.S4) + ' · Sinta 5–6 ' + (rk.S5 + rk.S6) + (rk.belumVerif ? ' · ' + rk.belumVerif + ' belum diverifikasi' : '') + '</div>';
      if (canEditSelf && pubs.some(function (x) { return /^SINTA/.test(x.sumber || '') && !bool(x.korespondensi) && Number(x.urutan) === 1; }))
        h += '<div class="callout" style="margin-bottom:10px">Data dari SINTA belum memuat status <b>penulis korespondensi</b> dan nilai <b>SJR</b>. Lengkapi lewat tombol <i>Ubah</i> agar syarat khusus dapat dinilai.</div>';
      if (!p.sinta_id && canEditSelf) h += '<div class="callout info" style="margin-bottom:10px">Isi <b>SINTA ID</b> di tab Data kepegawaian agar publikasi dan H-index dapat diambil otomatis.</div>';
      h += list.length ? list.map(function (x) { return pubItem(x, used.indexOf(x.id) >= 0, canEditSelf); }).join('') : '<div class="empty">Belum ada publikasi.</div>';
      h += '<p class="tiny muted">Ambil dari SINTA mengimpor hingga 10 artikel Scopus dan 10 artikel Garuda terbaru per sinkron; publikasi lain dapat ditambahkan manual. Latar hijau = dipakai untuk syarat khusus.</p></div>';
      return h;
    }
    function tabSinta() {
      if (!p.sinta_id && !m) return '<div class="card empty">SINTA ID belum diisi.' + (canEditSelf ? ' Isi di tab <b>Data kepegawaian</b>.' : '') + '</div>';
      var h = '<div class="card"><h2>Metrik terbaru' + '<span class="row">' + (canEditSelf && p.sinta_id ? '<button class="btn sm amber" id="syncM">⟳ Sinkron SINTA</button>' : '') + (mode === 'admin' ? '<button class="btn sm" id="manM">Isi manual</button>' : '') + '</span></h2>' +
        (m ? '<div class="sub">Per ' + fmtTgl(m.tanggal) + ' · sumber ' + esc(m.sumber) + (m.nama_sinta ? ' · profil SINTA: ' + esc(m.nama_sinta) : '') + (p.sinta_id ? ' · <a href="https://sinta.kemdiktisaintek.go.id/authors/profile/' + encodeURIComponent(p.sinta_id) + '" target="_blank" rel="noopener">buka SINTA ↗</a>' : '') + '</div>' +
          '<div class="tablewrap"><table class="t"><thead><tr><th></th><th class="r">Scopus</th><th class="r">Google Scholar</th><th class="r">WoS</th></tr></thead><tbody>' +
          '<tr><td>Artikel</td><td class="r">' + fmtNum(m.scopus_artikel) + '</td><td class="r">' + fmtNum(m.gs_artikel) + '</td><td class="r">' + fmtNum(m.wos_artikel) + '</td></tr>' +
          '<tr><td>Sitasi</td><td class="r">' + fmtNum(m.scopus_sitasi) + '</td><td class="r">' + fmtNum(m.gs_sitasi) + '</td><td class="r">–</td></tr>' +
          '<tr><td><b>H-index</b></td><td class="r"><b>' + fmtNum(m.scopus_h) + '</b></td><td class="r"><b>' + fmtNum(m.gs_h) + '</b></td><td class="r"><b>' + fmtNum(m.wos_h) + '</b></td></tr></tbody></table></div>' +
          '<div class="stats">' + stat('SINTA score', fmtNum(m.sinta_score), '3 tahun: ' + fmtNum(m.sinta_score_3y)) + stat('Scopus Q1 · Q2', fmtNum(m.q1) + ' · ' + fmtNum(m.q2), '') + stat('Scopus Q3 · Q4', fmtNum(m.q3) + ' · ' + fmtNum(m.q4), 'tanpa Q: ' + fmtNum(m.noq)) + '</div>'
          : '<div class="empty">Belum disinkron.</div>') + '</div>';
      if (mets.length > 1) {
        h += '<div class="card"><h2>Riwayat H-index</h2>' + chartLine([
          { name: 'H-index Scopus', color: 'var(--j-lk)', pts: mets.map(function (x) { return [fmtTgl(x.tanggal), x.scopus_h === '' ? null : Number(x.scopus_h)]; }) },
          { name: 'H-index Google Scholar', color: '#e07a24', pts: mets.map(function (x) { return [fmtTgl(x.tanggal), x.gs_h === '' ? null : Number(x.gs_h)]; }) }]) + '</div>';
      }
      return h;
    }
    function tabUsulan() {
      var us = ctx.usulan || [];
      var h = '<div class="card"><h2>Usulan perubahan data' + (mode === 'self' ? '<button class="btn sm primary" id="usul2">+ Usulan baru</button>' : '') + '</h2><div class="sub">Perubahan JAD, AK, TMT, pendidikan, pangkat, serdos, dan identitas resmi diverifikasi admin sebelum berlaku.</div>';
      if (!us.length) h += '<div class="empty">Belum ada usulan.</div>';
      us.forEach(function (u) {
        var ch = {}; try { ch = JSON.parse(u.perubahan); } catch (e) { }
        var cls = { Menunggu: 'st-cek', Disetujui: 'st-ok', Ditolak: 'st-bad', Dibatalkan: 'st-kurang' }[u.status] || '';
        h += '<div class="pubitem"><div class="row"><b>' + fmtWaktu(u.tanggal) + '</b><span class="st ' + cls + '">' + esc(u.status) + '</span><span class="spacer"></span>' + (mode === 'self' && u.status === 'Menunggu' ? '<button class="btn sm" data-batal="' + u.id + '">Batalkan</button>' : '') + '</div>' +
          '<div class="small">' + Object.keys(ch).map(function (k) { return esc(lbl(k, p.jenis)) + ': <b>' + esc(F_TGL.indexOf(k) >= 0 ? fmtTgl(ch[k]) : ch[k]) + '</b>'; }).join(' · ') + '</div>' +
          (u.alasan ? '<div class="small muted">Alasan: ' + esc(u.alasan) + '</div>' : '') + (u.bukti ? '<div class="small"><a href="' + esc(u.bukti) + '" target="_blank" rel="noopener">Bukti ↗</a></div>' : '') +
          (u.catatan_admin ? '<div class="small">Catatan admin: ' + esc(u.catatan_admin) + '</div>' : '') + '</div>';
      });
      return h + '</div>';
    }
    function tabAkun() {
      var ak = ctx.akun;
      if (!ak) return '<div class="card"><h2>Akun</h2><p>Pegawai ini belum memiliki akun SIMPEG.</p><button class="btn primary" id="mkAkun">Buat akun</button></div>';
      return '<div class="card"><h2>Akun</h2><dl class="kv"><dt>Username</dt><dd>' + esc(ak.username) + '</dd><dt>Email</dt><dd>' + esc(ak.email || '–') + '</dd><dt>Status</dt><dd>' + (ak.aktif ? 'Aktif' : 'Nonaktif') + (ak.harus_ganti ? ' · belum mengganti password awal' : '') + '</dd><dt>Login terakhir</dt><dd>' + fmtWaktu(ak.login_terakhir) + '</dd></dl>' +
        '<div class="row" style="margin-top:12px"><button class="btn" id="rsAkun">Reset password</button></div></div>';
    }
    function bindBody(el) {
      var on = function (sel, fn) { var x = $(sel, el); if (x) x.onclick = fn; };
      var pidArg = mode === 'admin' ? { pegawai_id: p.id } : {};
      on('#saveST', function () {
        var st = {}; $$('[data-st]', el).forEach(function (c) { if (c.checked) st[c.getAttribute('data-st')] = true; });
        busy(this, api('simpanMandiri', Object.assign({ data: { syarat_tambahan: JSON.stringify(st) } }, pidArg))).then(function () { toast('Tersimpan.'); reload(); }).catch(gagal);
      });
      on('#saveKin', function () {
        busy(this, api('simpanMandiri', Object.assign({ data: { bkd_ok: $('#cBkd', el).checked, skp_ok: $('#cSkp', el).checked } }, pidArg))).then(function () { toast('Tersimpan.'); reload(); }).catch(gagal);
      });
      on('#edMandiri', function () { formMandiri(p, reload); });
      on('#usul', function () { formUsulan(p, reload); });
      on('#usul2', function () { formUsulan(p, reload); });
      on('#addPub', function () { formPub(null, p, mode, reload); });
      var sync = function () { busy(this, api(mode === 'admin' ? 'sinkronSinta' : 'sinkronSintaSaya', { id: p.id })).then(function (h) { toast('SINTA tersinkron: H-index Scopus ' + h.metrik.scopus_h + ', ' + h.tambah + ' publikasi baru'); reload(); }).catch(gagal); };
      on('#syncPub', sync); on('#syncM', sync);
      on('#manM', function () { formMetrik(p, m, reload); });
      var simpanSert = function (list, btn) { return busy(btn, api('simpanMandiri', Object.assign({ data: { sertifikasi: JSON.stringify(list) } }, pidArg))).then(function () { toast('Sertifikat tersimpan.'); reload(); }).catch(gagal); };
      on('#addSert', function () { formSert(null, function (x, btn) { return simpanSert(a.sert.list.concat([x]), btn); }); });
      $$('[data-es]', el).forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-es')); formSert(a.sert.list[i], function (x, btn) { var l = a.sert.list.slice(); l[i] = x; return simpanSert(l, btn); }); }; });
      $$('[data-ds]', el).forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-ds')); konfirmasi('Hapus sertifikat?', esc(a.sert.list[i].nama) + ' akan dihapus.', 'Hapus', true).then(function (y) { if (y) { var l = a.sert.list.slice(); l.splice(i, 1); simpanSert(l, b); } }); }; });
      $$('[data-ep]', el).forEach(function (b) { b.onclick = function () { formPub(pubs.find(function (x) { return x.id === b.getAttribute('data-ep'); }), p, mode, reload); }; });
      $$('[data-dp]', el).forEach(function (b) { b.onclick = function () { konfirmasi('Hapus publikasi?', 'Publikasi ini akan dihapus dari SIMPEG.', 'Hapus', true).then(function (y) { if (y) api('hapusPublikasi', Object.assign({ id: b.getAttribute('data-dp') }, pidArg)).then(function () { toast('Dihapus.'); reload(); }).catch(gagal); }); }; });
      $$('[data-ver]', el).forEach(function (b) { b.onclick = function () { busy(b, api('verifikasiPublikasi', { ids: [b.getAttribute('data-ver')] })).then(function () { toast('Terverifikasi.'); reload(); }).catch(gagal); }; });
      $$('[data-batal]', el).forEach(function (b) { b.onclick = function () { busy(b, api('batalUsulan', { id: b.getAttribute('data-batal') })).then(function () { toast('Usulan dibatalkan.'); reload(); }).catch(gagal); }; });
      on('#mkAkun', function () { busy(this, api('buatAkunPegawai', { ids: [p.id] })).then(function (r) { tampilKredensial(r.akun); reload(); }).catch(gagal); });
      on('#rsAkun', function () { var b = this; konfirmasi('Reset password?', 'Password baru akan dibuat dan pengguna wajib menggantinya saat masuk.', 'Reset').then(function (y) { if (y) busy(b, api('resetPasswordAkun', { id: ctx.akun.id })).then(function (r) { tampilKredensial([{ nama: p.nama, username: r.username, password: r.password }]); }).catch(gagal); }); });
    }
  }
  function stat(k, v, d) { return '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>'; }

  // ---------- form ----------
  function inp(k, v, opt) {
    opt = opt || {};
    var lbl = opt.label || LABEL[k] || k, val = v == null ? '' : v;
    var field;
    if (opt.options) field = '<select name="' + k + '">' + (opt.blank !== false ? '<option value=""></option>' : '') + opt.options.map(function (o) { var ov = Array.isArray(o) ? o[0] : o, ol = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(ov) + '"' + (String(val) === String(ov) ? ' selected' : '') + '>' + esc(ol) + '</option>'; }).join('') + '</select>';
    else if (opt.area) field = '<textarea name="' + k + '" rows="2">' + esc(val) + '</textarea>';
    else field = '<input name="' + k + '" type="' + (F_TGL.indexOf(k) >= 0 ? 'date' : (opt.type || 'text')) + '" value="' + esc(val) + '"' + (opt.step ? ' step="' + opt.step + '"' : '') + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : '') + '>';
    return '<label class="f' + (opt.full ? ' full' : '') + '">' + esc(lbl) + field + (opt.hint ? '<span class="hint">' + esc(opt.hint) + '</span>' : '') + '</label>';
  }
  function formVals(root) {
    var o = {};
    $$('[name]', root).forEach(function (el) { o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    return o;
  }
  var OPS = {
    jenis: ['Dosen', 'Tendik'], status_aktif: ['Aktif', 'Tugas Belajar', 'Pensiun', 'Keluar'], jk: ['Laki-laki', 'Perempuan'],
    pendidikan: ['SD', 'SMP', 'SMA', 'SMK', 'D1', 'D2', 'D3', 'D4', 'S1', 'S2', 'S3'], jafung: ['Tenaga Pengajar', 'Asisten Ahli', 'Lektor', 'Lektor Kepala', 'Profesor'],
    status_kepegawaian: ['TETAP YYS', 'DOSEN DPK', 'KONTRAK', 'TIDAK TETAP']
  };
  function formPegawai(p, reload) {
    p = p || { jenis: S.mode, status_aktif: 'Aktif' };
    var J = p.jenis || 'Dosen', dosen = J === 'Dosen';
    var mine = S.rows.filter(function (r) { return (r.p.jenis || 'Dosen') === J; });
    var units = opsiUnik('unit', mine), sub = opsiUnik(dosen ? 'prodi' : 'bagian', mine);
    var L = function (k, o) { o = o || {}; o.label = o.label || lbl(k, J); return inp(k, p[k], o); };
    var html = '<h2>' + (p.id ? 'Ubah data ' : 'Tambah ') + namaJenis(J, true) + '</h2><form id="fp">' +
      '<fieldset><legend>Identitas</legend><div class="form">' + L('nama', { full: true }) + L('jenis', { options: [['Dosen', 'Dosen'], ['Tendik', 'Tenaga kependidikan (tendik)']], blank: false }) + L('status_aktif', { options: OPS.status_aktif, blank: false }) +
      L('npp') + (dosen ? L('nidn') + L('nuptk') : '') + L('jk', { options: OPS.jk }) + L('tempat_lahir') + L('tgl_lahir') + '</div></fieldset>' +
      '<fieldset><legend>Kepegawaian</legend><div class="form">' +
      (dosen ? L('unit', { hint: 'mis. FT, FE, FH, FP' }) + L('prodi') : L('unit', { hint: 'mis. BAAK, BAKU, FT, PUST' }) + L('bagian') + L('kelompok_tugas', { hint: 'mis. ADMINIST, AD-LABOR, SATPAM' })) +
      L('status_kepegawaian', { hint: dosen ? 'mis. TETAP YYS, DOSEN DPK, KONTRAK' : 'mis. TETAP YYS, KONTRAK' }) +
      L('tmt_pegawai') + L('tgl_pensiun', { hint: dosen ? 'kosongkan agar dihitung dari tanggal lahir' : 'kosongkan: dihitung dari tanggal lahir (kontrak: mengikuti masa kontrak)' }) + L('pangkat') + L('golongan', { ph: 'III/c' }) + L('jabatan_tugas', { full: true }) + '</div></fieldset>' +
      (dosen ? '<fieldset><legend>Pendidikan &amp; jabatan akademik</legend><div class="form">' + L('pendidikan', { options: OPS.pendidikan }) + L('pendidikan_lulus', { ph: 'Doktor, 2020' }) + L('tahun_doktor', { type: 'number' }) +
        L('jafung', { options: OPS.jafung }) + L('ak', { type: 'number', step: 'any' }) + L('tmt_jafung') + L('ak_terkini', { type: 'number', step: 'any', hint: 'dari PAK/SISTER terbaru' }) + L('tgl_pak') +
        L('serdos_no') + L('serdos_thn', { type: 'number' }) + '</div></fieldset>' :
        '<fieldset><legend>Pendidikan</legend><div class="form">' + L('pendidikan', { options: OPS.pendidikan }) + L('pendidikan_lulus', { ph: 'Sarjana Ekonomi, 2009' }) + L('tahun_lulus', { type: 'number' }) + L('alumni_pt') + '</div></fieldset>') +
      '<fieldset><legend>Kontak' + (dosen ? ' &amp; profil riset' : '') + '</legend><div class="form">' + L('email', { type: 'email' }) + L('hp') + L('alamat', { full: true }) + L('kodepos') +
      (dosen ? L('sinta_id') + L('scopus_id') + L('gs_id') + L('wos_id') + L('orcid') : '') + L('catatan', { area: true, full: true }) + '</div></fieldset>' +
      '</form><datalist id="dlU">' + units.map(function (u) { return '<option value="' + esc(u) + '">'; }).join('') + '</datalist><datalist id="dlP">' + sub.map(function (u) { return '<option value="' + esc(u) + '">'; }).join('') + '</datalist>' +
      '<div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>';
    var m = modal(html, { wide: true });
    $('[name=unit]', m.el).setAttribute('list', 'dlU'); $('[name=' + (dosen ? 'prodi' : 'bagian') + ']', m.el).setAttribute('list', 'dlP');
    $('[name=jenis]', m.el).onchange = function () {
      // ganti susunan isian sesuai jenis, isian yang sudah diketik tetap dibawa
      var v = formVals($('#fp', m.el)); m.close(); formPegawai(Object.assign({}, p, v), reload);
    };
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fp', m.el)); if (p.id) v.id = p.id;
      if (p.id && v.jenis !== (p.jenis || 'Dosen') && !confirmJenis) { confirmJenis = true; return toast('Jenis pegawai akan diubah menjadi ' + v.jenis + '. Klik Simpan sekali lagi untuk memastikan.', true); }
      busy(this, api('simpanPegawai', { pegawai: v })).then(function (r) {
        m.close(); toast('Data tersimpan.'); S.data = null;
        if (reload) reload(); else location.hash = '#/pegawai/' + r.id;
      }).catch(gagal);
    };
    var confirmJenis = false;
  }
  function formMandiri(p, reload) {
    var dosen = (p.jenis || 'Dosen') === 'Dosen';
    var m = modal('<h2>Ubah kontak' + (dosen ? ' &amp; ID riset' : '') + '</h2><form id="fm"><div class="form">' + inp('email', p.email, { type: 'email' }) + inp('hp', p.hp) + inp('alamat', p.alamat, { full: true }) + inp('kodepos', p.kodepos) +
      (dosen ? inp('sinta_id', p.sinta_id, { hint: 'angka pada alamat profil SINTA, mis. sinta.kemdiktisaintek.go.id/authors/profile/6012345' }) + inp('scopus_id', p.scopus_id) + inp('gs_id', p.gs_id, { hint: 'kode setelah user= pada alamat Google Scholar' }) + inp('wos_id', p.wos_id) + inp('orcid', p.orcid) : '') +
      '</div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>');
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fm', m.el));
      var mt = String(v.sinta_id || '').match(/profile\/(\d+)/); if (mt) v.sinta_id = mt[1];
      var gm = String(v.gs_id || '').match(/user=([\w-]+)/); if (gm) v.gs_id = gm[1];
      busy(this, api('simpanMandiri', { data: v })).then(function () { m.close(); toast('Tersimpan.'); reload(); }).catch(gagal);
    };
  }
  function formUsulan(p, reload) {
    var dosen = (p.jenis || 'Dosen') === 'Dosen';
    var keys = dosen ? ['jafung', 'ak', 'tmt_jafung', 'ak_terkini', 'tgl_pak', 'pendidikan', 'pendidikan_lulus', 'tahun_doktor', 'pangkat', 'golongan', 'serdos_no', 'serdos_thn', 'jabatan_tugas', 'nidn', 'nuptk', 'tempat_lahir', 'tgl_lahir'] :
      ['pendidikan', 'pendidikan_lulus', 'tahun_lulus', 'alumni_pt', 'pangkat', 'golongan', 'jabatan_tugas', 'tempat_lahir', 'tgl_lahir'];
    var m = modal('<h2>Usulkan perubahan data</h2><p class="small muted">Ubah hanya isian yang perlu diperbarui. Usulan diverifikasi admin sebelum berlaku. Lampirkan tautan bukti (' + (dosen ? 'SK JAD, PAK, ijazah, serdos' : 'SK pangkat, SK jabatan, ijazah') + ') misalnya dari Google Drive.</p><form id="fu"><div class="form">' +
      keys.map(function (k) { return inp(k, p[k], { options: OPS[k], label: lbl(k, p.jenis) }); }).join('') + inp('bukti', '', { label: 'Tautan bukti (URL)', full: true, ph: 'https://drive.google.com/…' }) + inp('alasan', '', { label: 'Keterangan', area: true, full: true }) +
      '</div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Kirim usulan</button></div>', { wide: true });
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fu', m.el)), ch = {};
      keys.forEach(function (k) { if (String(v[k] || '') !== String(p[k] == null ? '' : p[k])) ch[k] = v[k]; });
      if (!Object.keys(ch).length) return toast('Belum ada isian yang diubah.', true);
      if (v.bukti && !/^https?:\/\//.test(v.bukti)) return toast('Tautan bukti harus diawali http:// atau https://', true);
      busy(this, api('usulPerubahan', { perubahan: ch, bukti: v.bukti, alasan: v.alasan })).then(function () { m.close(); toast('Usulan terkirim. Menunggu verifikasi admin.'); profTab = 'usulan'; reload(); }).catch(gagal);
    };
  }
  function formPub(x, p, mode, reload) {
    x = x || { kategori: 'Jurnal internasional bereputasi' };
    var kat = (S.info && S.info.kategoriPub) || ['Jurnal internasional bereputasi', 'Jurnal internasional', 'Jurnal nasional terakreditasi', 'Jurnal nasional', 'Prosiding internasional terindeks', 'Prosiding', 'Buku', 'HKI/Paten', 'Lainnya'];
    var m = modal('<h2>' + (x.id ? 'Ubah publikasi' : 'Tambah publikasi') + '</h2><form id="fpub"><div class="form">' +
      inp('judul', x.judul, { label: 'Judul', full: true, area: true }) + inp('jurnal', x.jurnal, { label: 'Nama jurnal / penerbit', full: true }) +
      inp('tahun', x.tahun, { label: 'Tahun', type: 'number' }) + inp('kategori', x.kategori, { label: 'Kategori', options: kat, blank: false }) +
      inp('kuartil', x.kuartil, { label: 'Kuartil (Scopus/SJR)', options: ['Q1', 'Q2', 'Q3', 'Q4'] }) + inp('sjr', x.sjr, { label: 'SJR (atau IF WoS)', type: 'number', step: 'any', hint: 'nilai saat artikel terbit' }) +
      inp('sinta', x.sinta, { label: 'Peringkat Sinta (jurnal nasional)', options: [['1', 'Sinta 1'], ['2', 'Sinta 2'], ['3', 'Sinta 3'], ['4', 'Sinta 4'], ['5', 'Sinta 5'], ['6', 'Sinta 6']] }) +
      inp('urutan', x.urutan, { label: 'Urutan penulis', type: 'number' }) + inp('jml_penulis', x.jml_penulis, { label: 'Jumlah penulis', type: 'number' }) +
      inp('doi', x.doi, { label: 'DOI', ph: '10.xxxx/…' }) + inp('url', x.url, { label: 'URL artikel', full: true }) +
      '<div class="full"><label class="check"><input type="checkbox" name="korespondensi"' + (bool(x.korespondensi) ? ' checked' : '') + '> Saya penulis korespondensi</label>' +
      '<label class="check"><input type="checkbox" name="dari_tesis"' + (bool(x.dari_tesis) ? ' checked' : '') + '> Artikel berasal dari tesis/disertasi saya atau mahasiswa bimbingan</label>' +
      '<label class="check"><input type="checkbox" name="terbitan_sendiri"' + (bool(x.terbitan_sendiri) ? ' checked' : '') + '> Jurnal diterbitkan institusi sendiri</label></div>' +
      '</div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>', { wide: true });
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fpub', m.el)); if (x.id) v.id = x.id;
      var d = { pub: v }; if (mode === 'admin') d.pegawai_id = p.id;
      busy(this, api('simpanPublikasi', d)).then(function () { m.close(); toast('Publikasi tersimpan.'); reload(); }).catch(gagal);
    };
  }
  function formSert(x, simpan) {
    x = x || {};
    var m = modal('<h2>' + (x.nama ? 'Ubah sertifikat' : 'Tambah sertifikat') + '</h2><form id="fs"><div class="form">' +
      inp('nama', x.nama, { label: 'Nama sertifikat / pelatihan', full: true, ph: 'mis. Sertifikat Kompetensi Administrasi Perkantoran' }) +
      inp('jenis', x.jenis, { label: 'Jenis', options: ['Sertifikat kompetensi (BNSP/LSP)', 'Sertifikat profesi', 'Pelatihan/kursus', 'Lainnya'] }) +
      inp('penerbit', x.penerbit, { label: 'Lembaga penerbit' }) + inp('nomor', x.nomor, { label: 'Nomor sertifikat' }) +
      inp('tahun', x.tahun, { label: 'Tahun terbit', type: 'number' }) + inp('berlaku', x.berlaku, { label: 'Berlaku sampai', type: 'date', hint: 'kosongkan bila tidak ada masa berlaku' }) +
      inp('bukti', x.bukti, { label: 'Tautan bukti (URL)', full: true, ph: 'https://drive.google.com/…' }) +
      '</div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>', { wide: true });
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fs', m.el));
      if (!v.nama) return toast('Nama sertifikat wajib diisi.', true);
      if (v.bukti && !/^https?:\/\//.test(v.bukti)) return toast('Tautan bukti harus diawali http:// atau https://', true);
      simpan(v, this).then(function () { m.close(); });
    };
  }
  function formMetrik(p, m, reload) {
    m = m || {};
    var ks = [['scopus_artikel', 'Artikel Scopus'], ['scopus_sitasi', 'Sitasi Scopus'], ['scopus_h', 'H-index Scopus'], ['gs_artikel', 'Artikel GS'], ['gs_sitasi', 'Sitasi GS'], ['gs_h', 'H-index GS'], ['wos_h', 'H-index WoS'],
      ['q1', 'Scopus Q1'], ['q2', 'Scopus Q2'], ['q3', 'Scopus Q3'], ['q4', 'Scopus Q4'], ['noq', 'Scopus tanpa Q'], ['sinta_score', 'SINTA score'], ['sinta_score_3y', 'SINTA score 3 th']];
    var md = modal('<h2>Isi metrik manual</h2><p class="small muted">Gunakan bila sinkron SINTA tidak berhasil. Tercatat dengan tanggal hari ini.</p><form id="fmt"><div class="form">' + ks.map(function (k) { return inp(k[0], m[k[0]], { label: k[1], type: 'number' }); }).join('') + '</div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>', { wide: true });
    $('#sv', md.el).onclick = function () { busy(this, api('simpanMetrikManual', { id: p.id, metrik: formVals($('#fmt', md.el)) })).then(function () { md.close(); toast('Tersimpan.'); reload(); }).catch(gagal); };
  }
  function tampilKredensial(list) {
    if (!list.length) { toast('Semua pegawai aktif sudah memiliki akun.'); return; }
    var m = modal('<h2>Akun dibuat (' + list.length + ')</h2><p class="callout">Simpan atau unduh daftar ini sekarang. Password tidak dapat ditampilkan lagi; bila hilang, lakukan reset password.</p>' +
      '<div class="tablewrap" style="max-height:50vh;overflow:auto"><table class="t"><thead><tr><th>Nama</th><th>Username</th><th>Password awal</th></tr></thead><tbody>' +
      list.map(function (a) { return '<tr><td>' + esc(a.nama) + '</td><td><code>' + esc(a.username) + '</code></td><td><code>' + esc(a.password) + '</code></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="actions"><button class="btn" id="dl">⬇ Unduh Excel</button><button class="btn primary" data-close>Tutup</button></div>', { wide: true, sticky: true });
    $('#dl', m.el).onclick = function () {
      unduhExcel('SIMPEG_akun_' + K.iso(new Date()) + '.xlsx', [{ name: 'Akun', rows: [['Nama', 'Jenis', 'Unit', 'Prodi/Bagian', 'Username', 'Password awal', 'Email']].concat(list.map(function (a) { return [a.nama, a.jenis || '', a.unit || '', a.prodi || a.bagian || '', a.username, a.password, a.email || '']; })) }]);
    };
  }

  // ============================== ADMIN: USULAN ==============================
  var usulState = 'Menunggu';
  function pgUsulan() {
    loading();
    api('daftarUsulan', { status: usulState }).then(function (list) {
      var html = '<div class="pagehead"><div><h1>Usulan Perubahan Data</h1><p>Periksa bukti sebelum menyetujui. Perubahan langsung berlaku pada data pegawai.</p></div><div class="chipset">' +
        ['Menunggu', 'Disetujui', 'Ditolak', ''].map(function (s) { return '<button class="chip' + (usulState === s ? ' on' : '') + '" data-s="' + s + '">' + (s || 'Semua') + '</button>'; }).join('') + '</div></div>';
      if (!list.length) html += '<div class="card empty">Tidak ada usulan' + (usulState ? ' berstatus ' + usulState.toLowerCase() : '') + '.</div>';
      list.forEach(function (u) {
        var ch = {}; try { ch = JSON.parse(u.perubahan); } catch (e) { }
        html += '<div class="card"><div class="row"><div><a href="#/pegawai/' + u.pegawai_id + '" class="name">' + esc(u.nama) + '</a> <span class="badge">' + (u.jenis === 'Tendik' ? 'Tendik' : 'Dosen') + '</span><div class="tiny muted">' + esc([u.unit, u.jenis === 'Tendik' ? u.bagian : u.prodi].filter(Boolean).join(' · ')) + ' · diajukan ' + fmtWaktu(u.tanggal) + '</div></div><span class="spacer"></span><span class="st ' + ({ Menunggu: 'st-cek', Disetujui: 'st-ok', Ditolak: 'st-bad' }[u.status] || 'st-kurang') + '">' + esc(u.status) + '</span></div>' +
          '<div class="tablewrap" style="margin-top:10px"><table class="t"><thead><tr><th>Isian</th><th>Data sekarang</th><th>Diusulkan</th></tr></thead><tbody>' +
          Object.keys(ch).map(function (k) { var f = F_TGL.indexOf(k) >= 0 ? fmtTgl : esc; return '<tr><td>' + esc(lbl(k, u.jenis)) + '</td><td class="muted">' + (u.sekarang && u.sekarang[k] ? f(u.sekarang[k]) : '–') + '</td><td><b>' + f(ch[k]) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' +
          (u.alasan ? '<p class="small">Keterangan: ' + esc(u.alasan) + '</p>' : '') + (u.bukti ? '<p class="small"><a href="' + esc(u.bukti) + '" target="_blank" rel="noopener">Lihat bukti ↗</a></p>' : '<p class="small soon">Tanpa tautan bukti</p>') +
          (u.status === 'Menunggu' ? '<div class="row"><input placeholder="Catatan untuk pengusul (opsional)" data-cat="' + u.id + '" style="flex:1;min-width:200px"><button class="btn danger" data-no="' + u.id + '">Tolak</button><button class="btn primary" data-ok="' + u.id + '">✓ Setujui</button></div>' :
            '<p class="tiny muted">Diproses ' + esc(u.diproses_oleh || '') + ' · ' + fmtWaktu(u.diproses_tgl) + (u.catatan_admin ? ' · ' + esc(u.catatan_admin) : '') + '</p>') + '</div>';
      });
      setApp(html);
      $$('[data-s]').forEach(function (b) { b.onclick = function () { usulState = b.getAttribute('data-s'); pgUsulan(); }; });
      var proses = function (id, setuju, btn) { busy(btn, api('prosesUsulan', { id: id, setuju: setuju, catatan: $('[data-cat="' + id + '"]').value })).then(function () { toast(setuju ? 'Usulan disetujui.' : 'Usulan ditolak.'); S.data = null; loadData(true).then(pgUsulan, pgUsulan); }).catch(gagal); };
      $$('[data-ok]').forEach(function (b) { b.onclick = function () { proses(b.getAttribute('data-ok'), true, b); }; });
      $$('[data-no]').forEach(function (b) { b.onclick = function () { proses(b.getAttribute('data-no'), false, b); }; });
    }).catch(function (e) { setApp('<div class="card empty">' + esc(e.message) + '</div>'); });
  }

  // ============================== ADMIN: IMPOR ==============================
  function pgImpor() {
    setApp('<div class="pagehead"><div><h1>Impor / Sinkron Data Pegawai</h1><p>Unggah file biodata bulanan (format "BIODATA PEGAWAI UNIVERSITAS JANABADRA"). File <b>dosen</b> dan file <b>tendik</b> diimpor terpisah; jenisnya dikenali dari judul file.</p></div><button class="btn" id="tpl">⬇ Template tendik</button></div>' +
      '<div class="card"><div class="form"><label class="f">File Excel/CSV<input type="file" id="file" accept=".xlsx,.xls,.csv"></label><label class="f">Lembar (sheet)<select id="sheet" disabled></select></label>' +
      '<label class="f">Jenis pegawai dalam file<select id="jenis"><option value="Dosen">Dosen</option><option value="Tendik">Tenaga kependidikan (tendik)</option><option value="">Ikuti kolom "Jenis" di file</option></select><span class="hint" id="jenisHint"></span></label></div>' +
      '<p class="small muted">Kolom dikenali dari judulnya (NPP_NIP, N A M A, Unit Kerja, Prodi/Bagian, Jabatan Fungsional, Angka Kredit, Tugas, Pangkat, Tanggal Pensiun, dll.). Pegawai dicocokkan berdasarkan NPP, lalu NUPTK, lalu nama <b>di dalam jenis yang sama</b>, sehingga data dosen tidak pernah tertimpa oleh file tendik (dan sebaliknya). Sel kosong di file tidak menghapus data yang sudah ada. Isian pegawai sendiri (email, SINTA ID, sertifikat, publikasi) tidak tertimpa. Kolom Agama dan Golongan darah tidak diimpor.</p></div><div id="imp"></div>');
    var wb = null;
    $('#tpl').onclick = function () {
      unduhExcel('Template_Biodata_Tendik.xlsx', [{ name: 'DATA TENDIK', rows: [['BIODATA PEGAWAI UNIVERSITAS JANABADRA'], ['( TENDIK )'], ['BULAN : '], ['Nº', 'NPP_NIP', 'N A M A', 'Unit Kerja', 'Jenis Kelamin', 'Pendidikan_Lulus', 'Pddkn (Real)', 'Diangkat Pegawai / Kontrak', 'Status', 'Tanggal Pensiun (Purna Tugas)', 'Tempat_Tgl_Lahir', 'Tanggal_Lahir', 'Pangkat, Gol / Ruang', 'Gol / Pkt', 'Alamat (KTP)', 'Kode Pos', 'JABATAN (TUGAS)', 'Email', 'HP']] }]);
    };
    $('#file').onchange = function () {
      var f = this.files[0]; if (!f) return;
      $('#imp').innerHTML = '<div class="card empty">Membaca file…</div>';
      loadXlsx().then(function (X) { return f.arrayBuffer().then(function (buf) { wb = X.read(buf, { type: 'array', cellDates: false }); }); }).then(function () {
        var sel = $('#sheet'); sel.disabled = false;
        sel.innerHTML = wb.SheetNames.map(function (n, i) { return '<option value="' + i + '">' + esc(n) + '</option>'; }).join('');
        sel.onchange = baca; baca();
      }).catch(function (e) { $('#imp').innerHTML = ''; gagal(e); });
    };
    function baca() {
      var ws = wb.Sheets[wb.SheetNames[Number($('#sheet').value) || 0]];
      var aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      var r = window.Impor.bacaBiodata(aoa);
      if (r.peringatan.length) { $('#imp').innerHTML = '<div class="card callout bad">' + r.peringatan.map(esc).join('<br>') + '</div>'; return; }
      if (r.jenisTerdeteksi) { $('#jenis').value = r.jenisTerdeteksi; $('#jenisHint').textContent = 'Terdeteksi dari judul file: ' + (r.jenisTerdeteksi === 'Tendik' ? 'tendik' : 'dosen') + '. Ubah bila keliru.'; }
      else $('#jenisHint').textContent = 'Jenis tidak terdeteksi dari judul file; pastikan pilihan ini benar.';
      var html = '<div class="card"><h2>Hasil pembacaan</h2><div class="sub">' + esc(r.judul) + '</div><p><b>' + r.rows.length + '</b> baris data. Kolom dikenali: ' + Object.keys(r.kolom).map(function (k) { return '<span class="badge" title="' + esc(r.kolom[k]) + '">' + esc(LABEL[k] || k) + '</span>'; }).join(' ') + '</p>' +
        (r.tidakDikenal.length ? '<p class="small soon">Kolom tidak dipakai: ' + r.tidakDikenal.map(esc).join(', ') + '</p>' : '') +
        (function () {
          var td = (r.jenisTerdeteksi || $('#jenis').value) === 'Tendik';
          var cols = td ? [['npp', 'NPP'], ['nama', 'Nama'], ['unit', 'Unit'], ['bagian', 'Bagian'], ['kelompok_tugas', 'Tugas'], ['status_kepegawaian', 'Status'], ['golongan', 'Gol.'], ['pendidikan', 'Pend.'], ['tgl_lahir', 'Lahir'], ['tgl_pensiun', 'Pensiun']] :
            [['npp', 'NPP'], ['nama', 'Nama'], ['unit', 'Fakultas'], ['prodi', 'Prodi'], ['jafung', 'JAD'], ['ak', 'AK'], ['tmt_jafung', 'TMT JAD'], ['pendidikan', 'Pend.'], ['tgl_lahir', 'Lahir'], ['tgl_pensiun', 'Pensiun']];
          return '<div class="tablewrap" style="max-height:300px;overflow:auto"><table class="t"><thead><tr><th>Baris</th>' + cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
            r.rows.slice(0, 200).map(function (x) { return '<tr><td>' + x._baris + '</td>' + cols.map(function (c) { return '<td>' + esc(x[c[0]] || '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
        })() +
        '<div class="row" style="margin-top:12px"><button class="btn primary" id="cek">Periksa perubahan</button></div></div><div id="hasil"></div>';
      $('#imp').innerHTML = html;
      var rows = r.rows.map(function (x) { var o = Object.assign({}, x); delete o._baris; return o; });
      $('#cek').onclick = function () {
        busy(this, api('imporPegawai', { rows: rows, jenis: $('#jenis').value, dryRun: true })).then(function (h) {
          $('#hasil').innerHTML = '<div class="card"><h2>Pratinjau perubahan</h2><div class="tiles">' + tile(h.baru, ($('#jenis').value === 'Tendik' ? 'Tendik' : 'Dosen') + ' baru') + tile(h.diperbarui, 'Diperbarui') + tile(h.sama, 'Tidak berubah') + tile(h.dilewati.length, 'Dilewati') + '</div>' +
            (h.detail.length ? '<div class="tablewrap" style="margin-top:12px;max-height:280px;overflow:auto"><table class="t"><thead><tr><th>Nama</th><th>Aksi</th><th>Kolom berubah</th></tr></thead><tbody>' + h.detail.map(function (d) { return '<tr><td>' + esc(d.nama) + '</td><td>' + (d.aksi === 'baru' ? '<span class="st st-ok">baru</span>' : 'ubah') + '</td><td class="small">' + esc((d.kolom || []).map(function (k) { return LABEL[k] || k; }).join(', ')) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
            (h.dilewati.length ? '<p class="small soon">' + h.dilewati.map(esc).join('<br>') + '</p>' : '') +
            (h.tidakAdaDiFile.length ? '<div class="callout" style="margin-top:12px"><b>' + h.tidakAdaDiFile.length + ' ' + ($('#jenis').value === 'Tendik' ? 'tendik' : 'dosen') + ' aktif tidak ada di file:</b> ' + h.tidakAdaDiFile.map(esc).join(', ') + '. Bila sudah pensiun/keluar, ubah status keaktifannya di profil masing-masing.</div>' : '') +
            '<div class="row" style="margin-top:12px"><button class="btn primary" id="go"' + (h.baru + h.diperbarui ? '' : ' disabled') + '>Simpan ke database</button></div></div>';
          if ($('#go')) $('#go').onclick = function () {
            busy(this, api('imporPegawai', { rows: rows, jenis: $('#jenis').value })).then(function (h2) {
              toast('Impor selesai: ' + h2.baru + ' baru, ' + h2.diperbarui + ' diperbarui.'); S.data = null;
              var jn = $('#jenis').value === 'Tendik' ? 'Tendik' : 'Dosen';
              $('#hasil').innerHTML = '<div class="card callout info">Impor selesai: <b>' + h2.baru + '</b> ' + jn.toLowerCase() + ' baru, <b>' + h2.diperbarui + '</b> diperbarui. <a href="' + link(jn, 'data') + '">Lihat data ' + jn.toLowerCase() + ' →</a> · <a href="#/akun">Buat akun untuk pegawai baru →</a></div>';
            }).catch(gagal);
          };
        }).catch(gagal);
      };
    }
  }

  // ============================== ADMIN: AKUN ==============================
  function pgAkun() {
    loading();
    Promise.all([api('daftarAkun'), loadData()]).then(function (res) {
      var list = res[0];
      var peg = {}; S.rows.forEach(function (r) { peg[r.p.id] = r.p; });
      var tanpaJ = function (j) { return S.rows.filter(function (r) { return (r.p.jenis || 'Dosen') === j && (r.p.status_aktif || 'Aktif') === 'Aktif' && !list.some(function (u) { return u.pegawai_id === r.p.id; }); }).length; };
      var tD = tanpaJ('Dosen'), tT = tanpaJ('Tendik'), tanpa = tD + tT;
      var html = '<div class="pagehead"><div><h1>Akun Pengguna</h1><p>' + list.length + ' akun · belum punya akun: ' + tD + ' dosen, ' + tT + ' tendik</p></div><div class="row"><button class="btn" id="add">+ Akun pimpinan/admin</button><button class="btn primary" id="mass"' + (tanpa ? '' : ' disabled') + '>Buat akun dosen &amp; tendik (' + tanpa + ')</button></div></div>' +
        '<div class="filters"><input type="search" id="q" placeholder="Cari username / nama…"><select id="fr"><option value="">Semua peran</option><option value="admin">Admin</option><option value="pimpinan">Pimpinan</option><option value="pegawai">Pegawai (dosen/tendik)</option></select></div>' +
        '<div class="card" style="padding:0"><div class="tablewrap" style="border:0"><table class="t"><thead><tr><th>Username</th><th>Nama</th><th>Peran</th><th>Lingkup / unit</th><th>Login terakhir</th><th>Status</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>';
      setApp(html);
      var draw = function () {
        var q = $('#q').value.toLowerCase(), fr = $('#fr').value;
        $('#tb').innerHTML = list.filter(function (u) { return (!fr || u.peran === fr) && (!q || (u.username + ' ' + u.nama).toLowerCase().indexOf(q) >= 0); }).slice(0, 500).map(function (u) {
          var p = peg[u.pegawai_id];
          return '<tr><td><code>' + esc(u.username) + '</code></td><td>' + esc(u.nama) + '</td><td>' + esc(u.peran === 'pegawai' ? (p && p.jenis === 'Tendik' ? 'pegawai · tendik' : 'pegawai · dosen') : u.peran) + '</td><td class="small">' + esc(u.peran === 'pimpinan' ? (u.lingkup || 'Seluruh universitas') : (p ? [p.unit, p.jenis === 'Tendik' ? p.bagian : p.prodi].filter(Boolean).join(' · ') : '')) + '</td><td class="small">' + fmtWaktu(u.login_terakhir) + (u.harus_ganti ? '<div class="tiny soon">belum ganti password awal</div>' : '') + '</td><td>' + (u.aktif ? '<span class="st st-ok">aktif</span>' : '<span class="st st-kurang">nonaktif</span>') + '</td>' +
            '<td class="r"><button class="btn sm" data-e="' + u.id + '">Ubah</button> <button class="btn sm" data-r="' + u.id + '">Reset</button>' + (u.id !== S.user.id ? ' <button class="btn sm danger" data-d="' + u.id + '">Hapus</button>' : '') + '</td></tr>';
        }).join('');
        $$('[data-e]').forEach(function (b) { b.onclick = function () { formAkun(list.find(function (u) { return u.id === b.getAttribute('data-e'); })); }; });
        $$('[data-r]').forEach(function (b) { b.onclick = function () { var u = list.find(function (x) { return x.id === b.getAttribute('data-r'); }); konfirmasi('Reset password?', 'Password baru untuk <b>' + esc(u.username) + '</b> akan dibuat.', 'Reset').then(function (y) { if (y) api('resetPasswordAkun', { id: u.id }).then(function (r) { tampilKredensial([{ nama: u.nama, username: r.username, password: r.password }]); }).catch(gagal); }); }; });
        $$('[data-d]').forEach(function (b) { b.onclick = function () { var u = list.find(function (x) { return x.id === b.getAttribute('data-d'); }); konfirmasi('Hapus akun?', 'Akun <b>' + esc(u.username) + '</b> akan dihapus. Data pegawainya tidak ikut terhapus.', 'Hapus', true).then(function (y) { if (y) api('hapusAkun', { id: u.id }).then(function () { toast('Akun dihapus.'); pgAkun(); }).catch(gagal); }); }; });
      };
      $('#q').oninput = debounce(draw, 150); $('#fr').onchange = draw; draw();
      $('#add').onclick = function () { formAkun(null); };
      $('#mass').onclick = function () {
        var m = modal('<h2>Buat akun dosen &amp; tendik</h2><p>Akun dibuat untuk pegawai aktif yang belum memiliki akun. Username = NPP (atau NUPTK), password awal acak, dan pengguna wajib menggantinya saat pertama masuk.</p>' +
          '<label class="f">Untuk<select id="mj"><option value="">Dosen dan tendik (' + tanpa + ')</option><option value="Dosen">Dosen saja (' + tD + ')</option><option value="Tendik">Tendik saja (' + tT + ')</option></select></label>' +
          '<label class="check" style="margin-top:10px"><input type="checkbox" id="em"> Kirim email berisi username &amp; password ke pegawai yang emailnya sudah tercatat</label><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="go">Buat akun</button></div>');
        $('#go', m.el).onclick = function () { busy(this, api('buatAkunPegawai', { kirimEmail: $('#em', m.el).checked, jenis: $('#mj', m.el).value })).then(function (r) { m.close(); tampilKredensial(r.akun); if (r.terkirim) toast(r.terkirim + ' email terkirim.'); pgAkun(); }).catch(gagal); };
      };
    }).catch(function (e) { setApp('<div class="card empty">' + esc(e.message) + '</div>'); });
  }
  function formAkun(u) {
    u = u || { peran: 'pimpinan', aktif: true };
    var units = opsiUnik('unit'), prodis = opsiUnik('prodi');
    var lingk = [['', 'Seluruh universitas (dosen & tendik)'], ['Jenis:Dosen', 'Semua dosen saja'], ['Jenis:Tendik', 'Semua tendik saja (mis. Kepala BSDM)']].concat(units.map(function (x) { return ['Fakultas:' + x, 'Fakultas/unit ' + x + ' (dosen & tendik di unit itu)']; }), prodis.map(function (x) { return ['Prodi:' + x, 'Prodi ' + x + ' (dosen)']; }));
    if (u.lingkup && !lingk.some(function (l) { return l[0] === u.lingkup; })) lingk.push([u.lingkup, u.lingkup]);
    var m = modal('<h2>' + (u.id ? 'Ubah akun' : 'Akun baru') + '</h2><form id="fa"><div class="form">' + inp('username', u.username, { label: 'Username' }) + inp('nama', u.nama, { label: 'Nama' }) + inp('email', u.email, { label: 'Email', type: 'email' }) +
      inp('peran', u.peran, { label: 'Peran', options: [['pimpinan', 'Pimpinan (lihat saja)'], ['admin', 'Admin (kelola data)'], ['pegawai', 'Pegawai']], blank: false }) +
      inp('lingkup', u.lingkup, { label: 'Lingkup data (pimpinan)', options: lingk, blank: false, hint: 'mis. Dekan FT → Fakultas FT; Kaprodi MTS → Prodi MTS' }) +
      inp('pegawai_id', u.pegawai_id, { label: 'Terhubung ke data pegawai', options: S.rows.map(function (r) { return [r.p.id, namaPendek(r.p.nama) + ' (' + (r.p.npp || '-') + ')']; }), hint: 'wajib untuk peran pegawai; opsional untuk pimpinan agar bisa melihat profil sendiri' }) +
      inp('password', '', { label: u.id ? 'Password baru (kosongkan bila tetap)' : 'Password awal', type: 'text' }) +
      '<label class="check full"><input type="checkbox" name="aktif"' + (u.aktif ? ' checked' : '') + '> Akun aktif</label></div></form><div class="actions"><button class="btn" data-close>Batal</button><button class="btn primary" id="sv">Simpan</button></div>', { wide: true });
    $('#sv', m.el).onclick = function () {
      var v = formVals($('#fa', m.el)); if (u.id) v.id = u.id;
      busy(this, api('simpanAkun', { akun: v })).then(function () { m.close(); toast('Akun tersimpan.'); pgAkun(); }).catch(gagal);
    };
  }

  // ============================== ADMIN: LOG ==============================
  function pgLog() {
    loading();
    api('lihatLog', { n: 500 }).then(function (rows) {
      setApp('<div class="pagehead"><div><h1>Log Aktivitas</h1><p>500 aktivitas terakhir</p></div></div><div class="card" style="padding:0"><div class="tablewrap" style="border:0"><table class="t"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Detail</th></tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td class="small num">' + esc(r.waktu) + '</td><td>' + esc(r.user) + '</td><td>' + esc(r.aksi) + '</td><td class="small">' + esc(r.detail) + '</td></tr>'; }).join('') + '</tbody></table></div></div>');
    }).catch(function (e) { setApp('<div class="card empty">' + esc(e.message) + '</div>'); });
  }

  // ============================== START ==============================
  function start() {
    api('info').then(function (i) { S.info = i; }).catch(function (e) {
      if (/URL API/.test(e.message)) { setApp('<div class="card empty" style="max-width:560px;margin:60px auto"><h2>SIMPEG belum dikonfigurasi</h2><p>Isi <code>API_URL</code> di <code>config.js</code> dengan URL Web App Apps Script (berakhiran <code>/exec</code>). Lihat README.</p></div>'); throw e; }
    }).then(function () { render(); if (S.user && S.user.harus_ganti) formGantiPassword(true); }).catch(function () { });
  }
  start();
})();
