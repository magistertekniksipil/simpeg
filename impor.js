/*
 * impor.js — membaca file biodata pegawai (format "BIODATA PEGAWAI UNIVERSITAS JANABADRA")
 * menjadi baris data SIMPEG. Kolom dikenali dari judulnya, jadi urutan kolom boleh berubah.
 * Dipakai di browser (window.Impor) dan Node (module.exports).
 */
(function (root) {
  'use strict';

  var BULAN = { januari: 1, februari: 2, pebruari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9,
    oktober: 10, november: 11, nopember: 11, desember: 12, january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, august: 8, october: 10, december: 12,
    jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, jun: 6, jul: 7, agu: 8, agt: 8, ags: 8, aug: 8, sep: 9, sept: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };

  // [field, fungsi pencocok judul kolom (sudah dinormalisasi: huruf kecil tanpa spasi/tanda)]
  var PETA = [
    ['nidn', function (h) { return h === 'nidn' || h === 'nidnnidk'; }],
    ['nuptk', function (h) { return h === 'nuptk'; }],
    ['npp', function (h) { return /^npp|^nip$|^nik$|nppnip/.test(h); }],
    ['nama', function (h) { return h === 'nama' || h === 'namalengkap' || h === 'namapegawai'; }],
    ['unit', function (h) { return /^unitkerja|^fakultas$|^unit$/.test(h); }],
    ['prodi', function (h) { return /^prodi|^programstudi/.test(h); }],
    ['jk', function (h) { return /^jeniskelamin|^jk$|^lp$/.test(h); }],
    ['pendidikan_lulus', function (h) { return /^pendidikanlulus/.test(h); }],
    ['pendidikan', function (h) { return /^pddkn|^pendidikanterakhir$|^jenjangpendidikan|^pendidikanreal/.test(h); }],
    ['tmt_pegawai', function (h) { return /^diangkat|^tmtpegawai|^tmtkerja|^tmtmasuk|^tanggalmasuk/.test(h); }],
    ['status_kepegawaian', function (h) { return h === 'status' || /^statuskepegawaian|^statuspegawai/.test(h); }],
    ['tgl_pensiun', function (h) { return /^tanggalpensiun|^tglpensiun|^pensiun/.test(h); }],
    ['ttl', function (h) { return /^tempattgllahir|^tempattanggallahir|^ttl$/.test(h); }],
    ['tgl_lahir', function (h) { return /^tanggallahir|^tgllahir/.test(h); }],
    ['pangkat', function (h) { return /^pangkatgolruang|^pangkat$/.test(h); }],
    ['golongan', function (h) { return /^golpkt|^golongan$|^golruang$/.test(h); }],
    ['jafung', function (h) { return /^jabatanfungsi|^jafung$|^jabatanakademik|^jad$/.test(h); }],
    ['ak', function (h) { return /^angkakredit|^ak$|^kum$/.test(h); }],
    ['tmt_jafung', function (h) { return /^tmtjafung|^tmtjabatanfungsional|^tmtjad|^tmtjabatanakademik/.test(h); }],
    ['ak_terkini', function (h) { return /^akterkini|^akkumulatif/.test(h); }],
    ['alamat', function (h) { return /^alamat/.test(h); }],
    ['kodepos', function (h) { return /^kodepos/.test(h); }],
    ['serdos_no', function (h) { return /^nomorserdos|^noserdos|^serdos$/.test(h); }],
    ['serdos_thn', function (h) { return /^thnsds|^tahunserdos|^thnserdos/.test(h); }],
    ['jabatan_tugas', function (h) { return /^jabatantugas|^jabatanstruktural|^tugastambahan|^jabatan$/.test(h); }],
    ['bagian', function (h) { return h === 'bagian' || h === 'subunit'; }],
    ['kelompok_tugas', function (h) { return h === 'tugas' || /^kelompoktugas|^jenistugas/.test(h); }],
    ['tahun_lulus', function (h) { return h === 'lulus' || /^tahunlulus|^thnlulus/.test(h); }],
    ['alumni_pt', function (h) { return /^alumnipt|^alumni$|^asalpt|^perguruantinggi$/.test(h); }],
    ['gol_alt', function (h) { return h === 'pktgol'; }],
    ['email', function (h) { return /^email|^surel/.test(h); }],
    ['hp', function (h) { return /^hp$|^nohp|^nomorhp|^telepon|^telp|^wa$/.test(h); }],
    ['sinta_id', function (h) { return /^sintaid|^idsinta|^sinta$/.test(h); }],
    ['scopus_id', function (h) { return /^scopusid|^idscopus|^scopus$/.test(h); }],
    ['gs_id', function (h) { return /^googlescholar|^gsid|^idgs|^scholar/.test(h); }],
    ['jenis', function (h) { return /^jenispegawai|^jenis$|^kategori/.test(h); }]
  ];

  function normHead(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function keTanggal(v) {
    if (v === '' || v == null) return '';
    if (v instanceof Date) {
      if (isNaN(v)) return '';
      // SheetJS memberi tanggal pada tengah malam waktu lokal/UTC; ambil komponen UTC bila jam bukan 0 lokal
      var d = v.getHours() === 0 ? v : new Date(v.getTime() + 12 * 3600000);
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    if (typeof v === 'number' && v > 1000 && v < 80000) { // serial Excel
      var ms = Math.round((v - 25569) * 86400000);
      var u = new Date(ms);
      return u.getUTCFullYear() + '-' + pad(u.getUTCMonth() + 1) + '-' + pad(u.getUTCDate());
    }
    var s = String(v).trim();
    if (!s || s === '-') return '';
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    m = s.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (m && BULAN[m[2].toLowerCase()]) return m[3] + '-' + pad(BULAN[m[2].toLowerCase()]) + '-' + pad(+m[1]);
    return '';
  }

  function normPendidikan(v) {
    var t = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var m = { S1: 'S1', S2: 'S2', S3: 'S3', SM: 'D3', D3: 'D3', DIII: 'D3', D4: 'D4', DIV: 'D4', D2: 'D2', DII: 'D2', D1: 'D1', DI: 'D1',
      SMA: 'SMA', SLTA: 'SMA', SMU: 'SMA', MA: 'SMA', SMK: 'SMK', STM: 'SMK', SMEA: 'SMK', SMP: 'SMP', SLTP: 'SMP', MTS: 'SMP', SD: 'SD', SR: 'SD' };
    return m[t] || String(v).trim();
  }
  function normGolongan(v) {
    var t = String(v || '').trim();
    var m = t.match(/^(IV|I{1,3}|[1-4])\s*[\/.\-]?\s*([a-eA-E])$/);
    if (!m) return t === '-' ? '' : t;
    var g = /\d/.test(m[1]) ? ['', 'I', 'II', 'III', 'IV'][Number(m[1])] : m[1].toUpperCase();
    return g + '/' + m[2].toLowerCase();
  }

  function teks(v) {
    if (v == null) return '';
    if (typeof v === 'number') return String(Math.round(v) === v ? v : v);
    return String(v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * aoa: array baris (array sel) dari sheet. Mengembalikan
   * {rows, kolom: {field: judul}, tidakDikenal: [judul], judul, peringatan: []}
   */
  function bacaBiodata(aoa) {
    var res = { rows: [], kolom: {}, tidakDikenal: [], judul: '', peringatan: [] };
    var hi = -1;
    for (var i = 0; i < Math.min(aoa.length, 30); i++) {
      var hs = (aoa[i] || []).map(normHead);
      if (hs.indexOf('nama') >= 0 || hs.some(function (h) { return h === 'namalengkap' || h === 'namapegawai'; })) {
        if (hs.some(function (h) { return /^npp|^nidn|^nuptk|^nip/.test(h); })) { hi = i; break; }
      }
    }
    if (hi < 0) { res.peringatan.push('Baris judul kolom (berisi "NAMA" dan "NPP/NIDN/NUPTK") tidak ditemukan.'); return res; }
    res.judul = aoa.slice(0, hi).map(function (r) { return (r || []).filter(function (x) { return x !== '' && x != null; }).join(' '); }).filter(Boolean).join(' · ');
    // jenis pegawai dari judul file: "( DOSEN / TENDI / NON TENDIK )" → Dosen; "( TENDIK / KARYAWAN )" → Tendik
    res.jenisTerdeteksi = /DOSEN/i.test(res.judul) ? 'Dosen' : (/TENDIK|KARYAWAN|KEPENDIDIKAN/i.test(res.judul) ? 'Tendik' : '');
    var head = aoa[hi];
    var map = {};
    head.forEach(function (h, j) {
      var nh = normHead(h);
      if (!nh) return;
      var f = null;
      for (var k = 0; k < PETA.length; k++) { if (!map[PETA[k][0]] && map[PETA[k][0]] !== 0 && PETA[k][1](nh)) { f = PETA[k][0]; break; } }
      if (f) { map[f] = j; res.kolom[f] = teks(h); }
      else if (!/^no$|^n$|^nomor$/.test(nh)) res.tidakDikenal.push(teks(h));
    });
    if (map.nama == null) { res.peringatan.push('Kolom NAMA tidak ditemukan.'); return res; }

    for (var r = hi + 1; r < aoa.length; r++) {
      var row = aoa[r] || [];
      var nama = teks(row[map.nama]);
      if (!nama) continue;
      var o = {};
      Object.keys(map).forEach(function (f) {
        var v = row[map[f]];
        if (/^(tmt_|tgl_)/.test(f)) o[f] = keTanggal(v);
        else o[f] = teks(v);
        if (o[f] === '-') o[f] = '';
      });
      if (o.ttl != null) {
        var parts = String(o.ttl).split(',');
        if (!o.tempat_lahir) o.tempat_lahir = parts[0].trim();
        if (!o.tgl_lahir && parts[1]) o.tgl_lahir = keTanggal(parts.slice(1).join(',').trim());
        delete o.ttl;
      }
      if (o.pendidikan) o.pendidikan = normPendidikan(o.pendidikan);
      // golongan: kolom "Gol / Pkt", lalu "Pkt / Gol" (mis. "3 d"), lalu dari teks pangkat ("Penata, III/c")
      if (!o.golongan && o.gol_alt) o.golongan = normGolongan(o.gol_alt);
      if (!o.golongan && o.pangkat) { var gm = String(o.pangkat).match(/\b(IV|I{1,3})\s*\/\s*([a-eA-E])\b/); if (gm) o.golongan = gm[1] + '/' + gm[2].toLowerCase(); }
      if (o.golongan) o.golongan = normGolongan(o.golongan);
      delete o.gol_alt;
      if (o.tahun_lulus) o.tahun_lulus = (String(o.tahun_lulus).match(/(19|20)\d{2}/) || [''])[0];
      if (o.pendidikan === 'S3' && o.pendidikan_lulus) {
        var y = String(o.pendidikan_lulus).match(/(19|20)\d{2}/);
        if (y && /doktor|doctor|ph\.?d|s-?3/i.test(o.pendidikan_lulus)) o.tahun_doktor = y[0];
      }
      if (o.ak) { var a = Number(String(o.ak).replace(',', '.')); o.ak = isNaN(a) ? '' : String(a); }
      if (o.kodepos) o.kodepos = String(o.kodepos).replace(/\D/g, '');
      if (o.serdos_thn) o.serdos_thn = String(o.serdos_thn).replace(/\D/g, '');
      o._baris = r + 1;
      res.rows.push(o);
    }
    return res;
  }

  var api = { bacaBiodata: bacaBiodata, keTanggal: keTanggal, normHead: normHead, normPendidikan: normPendidikan, normGolongan: normGolongan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Impor = api;
})(this);
