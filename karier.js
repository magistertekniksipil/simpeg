/*
 * karier.js — perhitungan karier dosen/tendik untuk SIMPEG.
 * Acuan: Permendiktisaintek 52/2025 dan Juknis Kepmendiktisaintek 39/M/KEP/2026.
 * Hasil bersifat INDIKATIF untuk pemantauan; keputusan tetap mengikuti penilaian resmi.
 * Bisa dipakai di browser (window.Karier) maupun Node (module.exports).
 */
(function (root) {
  'use strict';

  var JENJANG = ['Tenaga Pengajar', 'Asisten Ahli', 'Lektor', 'Lektor Kepala', 'Profesor'];
  var SINGKAT = { 'Tenaga Pengajar': 'TP', 'Asisten Ahli': 'AA', 'Lektor': 'L', 'Lektor Kepala': 'LK', 'Profesor': 'GB' };
  // Jenjang AK & pangkat/golongan setara
  var TINGKAT_AK = [
    { jab: 'Asisten Ahli', ak: 150, gol: 'III/b' },
    { jab: 'Lektor', ak: 200, gol: 'III/c' }, { jab: 'Lektor', ak: 300, gol: 'III/d' },
    { jab: 'Lektor Kepala', ak: 400, gol: 'IV/a' }, { jab: 'Lektor Kepala', ak: 550, gol: 'IV/b' }, { jab: 'Lektor Kepala', ak: 700, gol: 'IV/c' },
    { jab: 'Profesor', ak: 850, gol: 'IV/d' }, { jab: 'Profesor', ak: 1050, gol: 'IV/e' }
  ];
  // Kenaikan reguler satu jenjang
  var TARGET = {
    'Tenaga Pengajar': { ke: 'Asisten Ahli', ak: 150, penelitian: 0 },
    'Asisten Ahli': { ke: 'Lektor', ak: 200, penelitian: 0.35, minTahunJabatan: 2, golPns: 'III/b' },
    'Lektor': { ke: 'Lektor Kepala', ak: 400, penelitian: 0.40, minTahunJabatan: 2, golPns: 'III/d' },
    'Lektor Kepala': { ke: 'Profesor', ak: 850, penelitian: 0.45, minMasaKerja: 10, s3: true, serdos: true, tambahan: true, golPns: 'IV/a' }
  };
  var SYARAT_TAMBAHAN_GB = [
    { k: 'hibah', label: 'Ketua hibah penelitian/PkM eksternal (bukan dari institusi sendiri)' },
    { k: 'promotor', label: 'Promotor 1 mahasiswa doktor asing, atau promotor 2 / kopromotor 3 mahasiswa doktor' },
    { k: 'penguji', label: 'Penguji doktor minimal 3 mahasiswa (1 dari luar institusi)' },
    { k: 'mitra_bestari', label: 'Mitra bestari minimal 2 jurnal internasional bereputasi Q3 di luar institusi' },
    { k: 'kolaborasi', label: 'PIC kolaborasi riset dengan profesor luar negeri (dengan pendanaan)' }
  ];
  var USIA_DEFAULT = { DOSEN: 65, PROFESOR: 70, TENDIK: 58 };

  // ---------------- tanggal ----------------
  function tgl(s) {
    if (!s) return null;
    if (s instanceof Date) return isNaN(s) ? null : new Date(s.getFullYear(), s.getMonth(), s.getDate());
    var m = String(s).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function iso(d) {
    if (!d) return '';
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function selisih(a, b) { // dari a ke b, a <= b
    if (!a || !b) return null;
    var neg = b < a; if (neg) { var t = a; a = b; b = t; }
    var bl = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) bl--;
    return { th: Math.floor(bl / 12), bl: bl % 12, totalBulan: bl, tahun: bl / 12, hari: Math.round((b - a) / 86400000), negatif: neg };
  }
  function fmtMasa(x) {
    if (!x) return '–';
    if (x.totalBulan <= 0) return x.hari > 0 ? x.hari + ' hari' : '0 bln';
    return (x.th ? x.th + ' th ' : '') + (x.bl ? x.bl + ' bl' : (x.th ? '' : '0 bl'));
  }
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function tglId(d) { return d ? d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear() : ''; }
  function tambahTahun(d, n) { return new Date(d.getFullYear() + n, d.getMonth(), d.getDate()); }

  function jenjangIdx(j) { var i = JENJANG.indexOf(j); return i < 0 ? -1 : i; }

  function tanggalPensiun(p, cfg) {
    var u = (cfg && cfg.usiaPensiun) || USIA_DEFAULT;
    if (p.tgl_pensiun) return { tgl: tgl(p.tgl_pensiun), sumber: 'data' };
    // pegawai kontrak tanpa tanggal pensiun (mis. dipekerjakan kembali setelah pensiun) mengikuti masa kontrak
    if (/KONTRAK/i.test(p.status_kepegawaian || '')) return { tgl: null, sumber: 'kontrak' };
    var lahir = tgl(p.tgl_lahir);
    if (!lahir) return { tgl: null, sumber: '' };
    var usia = p.jenis === 'Tendik' ? u.TENDIK : (p.jafung === 'Profesor' ? u.PROFESOR : u.DOSEN);
    // pensiun pada tanggal 1 bulan berikutnya setelah mencapai batas usia
    return { tgl: new Date(lahir.getFullYear() + usia, lahir.getMonth() + 1, 1), sumber: 'hitung (' + usia + ' th)' };
  }

  function tingkatAk(ak) {
    var cur = null, next = null;
    for (var i = 0; i < TINGKAT_AK.length; i++) {
      if (ak >= TINGKAT_AK[i].ak) cur = TINGKAT_AK[i]; else if (!next) next = TINGKAT_AK[i];
    }
    return { sekarang: cur, berikut: next };
  }

  // ---------------- publikasi ----------------
  var QN = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
  function b(v) { return v === true || v === 'TRUE' || v === 1 || v === '1'; }
  function n(v) { return v === '' || v == null || isNaN(Number(v)) ? null : Number(v); }
  function isJurnal(p) { return /^Jurnal/.test(p.kategori || '') || (!p.kategori && (p.kuartil || p.sinta)); }

  /** Kelayakan umum artikel sebagai syarat khusus. Mengembalikan {ok, cek[], gagal[]} */
  function kelayakanUmum(p) {
    var g = [], c = [];
    if (!isJurnal(p)) g.push('bukan artikel jurnal');
    if (b(p.dari_tesis)) g.push('berasal dari tesis/disertasi');
    if (b(p.terbitan_sendiri)) g.push('jurnal terbitan institusi sendiri');
    var jp = n(p.jml_penulis);
    if (jp === 1) g.push('penulis tunggal');
    else if (jp == null) c.push('jumlah penulis belum diisi');
    return { gagal: g, cek: c };
  }

  function nilaiSjr(p, batas) {
    var s = n(p.sjr);
    if (s == null) return 'cek';
    return s > batas ? 'ok' : 'gagal';
  }
  function isPertama(p) { return n(p.urutan) === 1; }
  function korKonfirmasi(p) { return b(p.korespondensi); }
  // korespondensi belum dipastikan (data dari SINTA belum diverifikasi)
  function korMungkin(p) { return !b(p.korespondensi) && /^SINTA/.test(p.sumber || '') && !b(p.diverifikasi); }

  /**
   * Evaluasi satu artikel terhadap satu opsi syarat.
   * opsi: {q: maks kuartil, sjr: batas, sinta: maks peringkat, peran: 'pertama'|'pertama+kor'|'pertama/kor'}
   * hasil: 'ok' | 'cek' | null (tidak memenuhi)
   */
  function cocok(p, o) {
    var um = kelayakanUmum(p);
    if (um.gagal.length) return null;
    var cek = um.cek.slice();
    if (o.q) {
      var q = QN[p.kuartil];
      if (!q || q > o.q) return null;
      var s = nilaiSjr(p, o.sjr);
      if (s === 'gagal') return null;
      if (s === 'cek') cek.push('SJR/IF belum diisi (syarat > ' + o.sjr + ')');
    } else if (o.sinta) {
      var si = n(p.sinta);
      if (!si || si > o.sinta) return null;
    } else return null;
    var pertama = isPertama(p), kor = korKonfirmasi(p), korM = korMungkin(p);
    if (o.peran === 'pertama') { if (!pertama) return null; }
    else if (o.peran === 'pertama+kor') {
      if (!pertama) return null;
      if (!kor) { if (korM) cek.push('status penulis korespondensi belum dipastikan'); else return null; }
    } else if (o.peran === 'pertama/kor') {
      if (!pertama && !kor) { if (korM) cek.push('status penulis korespondensi belum dipastikan'); else return null; }
    }
    return { status: cek.length ? 'cek' : 'ok', cek: cek };
  }

  var OPSI = {
    'Lektor': [
      { nama: 'Jurnal nasional terakreditasi min. Sinta 4, penulis pertama', sinta: 4, peran: 'pertama' },
      { nama: 'Jurnal internasional bereputasi min. Q4 (SJR > 0,1), penulis pertama', q: 4, sjr: 0.1, peran: 'pertama' }
    ],
    'Lektor Kepala': [
      { nama: 'Jurnal internasional bereputasi min. Q3 (SJR > 0,2), penulis pertama & korespondensi', q: 3, sjr: 0.2, peran: 'pertama+kor' },
      { nama: 'Jurnal nasional terakreditasi min. Sinta 2, penulis pertama & korespondensi', sinta: 2, peran: 'pertama+kor' }
    ],
    'Profesor-1': [
      { nama: 'Artikel 1: jurnal internasional bereputasi min. Q2 (SJR > 0,25), penulis pertama & korespondensi', q: 2, sjr: 0.25, peran: 'pertama+kor' }
    ],
    'Profesor-2': [
      { nama: 'Artikel 2: jurnal internasional bereputasi min. Q3 (SJR > 0,2), penulis pertama atau korespondensi', q: 3, sjr: 0.2, peran: 'pertama/kor' },
      { nama: 'Artikel 2: jurnal nasional terakreditasi Sinta 1, penulis pertama atau korespondensi', sinta: 1, peran: 'pertama/kor' }
    ]
  };

  function cariArtikel(pubs, opsiList, kecuali) {
    var best = null;
    pubs.forEach(function (p) {
      if (kecuali && kecuali.indexOf(p.id) >= 0) return;
      opsiList.forEach(function (o) {
        var r = cocok(p, o);
        if (!r) return;
        var skor = r.status === 'ok' ? 2 : 1;
        if (!best || skor > best.skor) best = { skor: skor, pub: p, opsi: o, status: r.status, cek: r.cek };
      });
    });
    return best;
  }

  /** Syarat khusus (publikasi) untuk jenjang tujuan. */
  function syaratKhusus(ke, pubs) {
    pubs = pubs || [];
    if (ke === 'Lektor' || ke === 'Lektor Kepala') {
      var m = cariArtikel(pubs, OPSI[ke]);
      if (!m) return { status: 'kurang', ket: 'Belum ada artikel yang memenuhi', opsi: OPSI[ke].map(function (o) { return o.nama; }), artikel: [] };
      return { status: m.status, ket: m.opsi.nama + (m.cek.length ? ' — perlu dicek: ' + m.cek.join('; ') : ''), artikel: [m.pub.id], opsi: OPSI[ke].map(function (o) { return o.nama; }) };
    }
    if (ke === 'Profesor') {
      var a1 = cariArtikel(pubs, OPSI['Profesor-1']);
      var a2 = cariArtikel(pubs, OPSI['Profesor-2'], a1 ? [a1.pub.id] : []);
      // coba kombinasi lain bila artikel 2 hanya bisa dipenuhi artikel yang sama
      var opsi = OPSI['Profesor-1'].concat(OPSI['Profesor-2']).map(function (o) { return o.nama; });
      var ket = [], st = 'ok', art = [];
      [a1, a2].forEach(function (a, i) {
        if (!a) { st = 'kurang'; ket.push('Artikel ' + (i + 1) + ' belum ada'); return; }
        art.push(a.pub.id);
        if (a.status === 'cek' && st === 'ok') st = 'cek';
        ket.push('Artikel ' + (i + 1) + ' ✓' + (a.cek.length ? ' (cek: ' + a.cek.join('; ') + ')' : ''));
      });
      return { status: st, ket: ket.join(' · '), artikel: art, opsi: opsi };
    }
    return { status: 'na', ket: '', artikel: [], opsi: [] };
  }

  /** Potensi loncat jabatan (AA → LK, L → GB). */
  function potensiLoncat(jab, pubs, p) {
    pubs = (pubs || []).filter(function (x) { return !kelayakanUmum(x).gagal.length; });
    var s3 = String(p.pendidikan || '').toUpperCase() === 'S3';
    function hitung(opsi) { return pubs.filter(function (x) { return cocok(x, opsi); }); }
    if (jab === 'Asisten Ahli') {
      var fk = hitung({ q: 2, sjr: 0.25, peran: 'pertama+kor' });
      var f = hitung({ q: 2, sjr: 0.25, peran: 'pertama' });
      var ok = s3 && fk.length >= 2 && f.length >= 4;
      return { ke: 'Lektor Kepala', memenuhi: ok, ket: 'S3: ' + (s3 ? 'ya' : 'belum') + ' · Q1–Q2 penulis pertama & korespondensi: ' + fk.length + '/2 · Q1–Q2 penulis pertama: ' + f.length + '/4' };
    }
    if (jab === 'Lektor') {
      var q1 = hitung({ q: 1, sjr: 0, peran: 'pertama+kor' });
      var q2 = hitung({ q: 2, sjr: 0.25, peran: 'pertama' });
      var ok2 = s3 && q1.length >= 2 && q2.length >= 4;
      return { ke: 'Profesor', memenuhi: ok2, ket: 'S3: ' + (s3 ? 'ya' : 'belum') + ' · Q1 penulis pertama & korespondensi: ' + q1.length + '/2 · Q1–Q2 penulis pertama: ' + q2.length + '/4' };
    }
    return null;
  }

  function rekapPublikasi(pubs) {
    var r = { total: 0, Q1: 0, Q2: 0, Q3: 0, Q4: 0, intl: 0, S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0, nasAkr: 0, prosiding: 0, lain: 0, pertama: 0, belumVerif: 0 };
    (pubs || []).forEach(function (p) {
      r.total++;
      if (QN[p.kuartil]) r[p.kuartil]++;
      var si = n(p.sinta); if (si >= 1 && si <= 6) { r['S' + si]++; }
      if (/^Jurnal internasional/.test(p.kategori || '')) r.intl++;
      else if (p.kategori === 'Jurnal nasional terakreditasi') r.nasAkr++;
      else if (/Prosiding/.test(p.kategori || '')) r.prosiding++;
      else r.lain++;
      if (isPertama(p)) r.pertama++;
      if (!b(p.diverifikasi)) r.belumVerif++;
    });
    return r;
  }

  /**
   * Analisis lengkap satu pegawai.
   * p: data pegawai; pubs: publikasi milik p; today: Date; cfg: {usiaPensiun}
   */
  function analisa(p, pubs, today, cfg) {
    today = today || new Date();
    today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var a = { id: p.id };
    var lahir = tgl(p.tgl_lahir), tmt = tgl(p.tmt_pegawai), tmtJ = tgl(p.tmt_jafung);
    a.usia = lahir ? selisih(lahir, today) : null;
    a.masaKerja = tmt ? selisih(tmt, today) : null;
    var pens = tanggalPensiun(p, cfg);
    a.pensiun = pens.tgl; a.pensiunSumber = pens.sumber;
    a.sisaKerja = pens.tgl ? selisih(today, pens.tgl) : null;
    a.sudahPensiun = !!(pens.tgl && pens.tgl <= today);
    a.tahunPensiun = pens.tgl ? pens.tgl.getFullYear() : null;
    a.jenis = p.jenis || 'Dosen';
    a.pubRekap = rekapPublikasi(pubs);
    a.sert = sertifikat(p, today);
    a.pendKel = kelompokPendidikan(p.pendidikan);
    if (a.jenis !== 'Dosen') {
      a.kesiapan = '-';
      a.tugasKel = kelompokTugas(p.kelompok_tugas);
      a.golRank = golRank(p.golongan);
      a.kontrak = /KONTRAK/i.test(p.status_kepegawaian || '');
      return a;
    }

    var jab = p.jafung || 'Tenaga Pengajar';
    if (jenjangIdx(jab) < 0) jab = 'Tenaga Pengajar';
    a.jab = jab; a.jabSingkat = SINGKAT[jab]; a.jabIdx = jenjangIdx(jab);
    a.lamaJad = (jab !== 'Tenaga Pengajar' && tmtJ) ? selisih(tmtJ, today) : null;
    a.ak = n(p.ak); a.akTerkini = n(p.ak_terkini);
    a.akAcuan = a.akTerkini != null ? a.akTerkini : a.ak;
    a.tingkat = a.akAcuan != null ? tingkatAk(a.akAcuan) : { sekarang: null, berikut: TINGKAT_AK[0] };
    a.batasUsul = pens.tgl ? tambahTahun(pens.tgl, -1) : null;

    if (jab === 'Profesor') {
      a.kesiapan = 'Puncak';
      a.syarat = [];
      a.syaratKhusus = { status: 'na', ket: 'Jenjang tertinggi', artikel: [], opsi: [] };
      return a;
    }
    var T = TARGET[jab];
    a.target = { ke: T.ke, ak: T.ak };
    var S = [];
    var add = function (kode, label, status, ket, wajib) { S.push({ kode: kode, label: label, status: status, ket: ket || '', wajib: wajib !== false }); };
    var pend = String(p.pendidikan || '').toUpperCase();

    if (jab === 'Tenaga Pengajar') {
      a.target.ke = pend === 'S3' ? 'Lektor' : 'Asisten Ahli';
      a.target.ak = pend === 'S3' ? 200 : 150;
      add('pendidikan', 'Kualifikasi min. Magister', pend === 'S2' || pend === 'S3' ? 'ok' : 'kurang', p.pendidikan || 'belum diisi');
      add('masa', 'Pengalaman sebagai dosen', a.masaKerja && a.masaKerja.totalBulan >= 12 ? 'ok' : 'cek', a.masaKerja ? fmtMasa(a.masaKerja) : 'TMT belum diisi');
      add('usul', 'Batas pengusulan (≥ 1 th sebelum pensiun)', a.batasUsul && today > a.batasUsul ? 'kurang' : 'ok', a.batasUsul ? 'paling lambat ' + tglId(a.batasUsul) : '');
      a.syarat = S;
      a.syaratKhusus = { status: 'na', ket: 'Pengangkatan pertama tidak memerlukan syarat khusus publikasi', artikel: [], opsi: [] };
      a.kesiapan = 'Belum JAD';
      a.kurang = S.filter(function (x) { return x.status === 'kurang'; }).map(function (x) { return x.label; });
      a.cek = S.filter(function (x) { return x.status === 'cek'; }).map(function (x) { return x.label; });
      a.statusUsul = a.kurang.length ? 'Belum' : (a.cek.length ? 'Perlu verifikasi' : 'Memenuhi');
      a.akKurang = null;
      return a;
    }

    // AK
    var kurangAk = a.akAcuan != null ? Math.max(0, T.ak - a.akAcuan) : null;
    a.akKurang = kurangAk;
    a.akPenelitianMin = kurangAk != null ? Math.ceil(kurangAk * T.penelitian) : null;
    if (a.akTerkini != null) {
      add('ak', 'Angka kredit kumulatif ' + T.ak, kurangAk === 0 ? 'ok' : 'kurang',
        kurangAk === 0 ? 'AK terkini ' + a.akTerkini : 'kurang ' + kurangAk + ' (min. ' + a.akPenelitianMin + ' dari penelitian, ' + Math.round(T.penelitian * 100) + '%)');
    } else {
      add('ak', 'Angka kredit kumulatif ' + T.ak, 'cek', 'AK pada SK ' + (a.ak != null ? a.ak : '–') + '; isi AK kumulatif terkini (PAK/SISTER). Selisih ' + (kurangAk != null ? kurangAk : '–') + ', min. ' + Math.round(T.penelitian * 100) + '% penelitian');
    }
    if (T.minTahunJabatan) {
      var lj = a.lamaJad;
      add('masa_jab', 'Min. ' + T.minTahunJabatan + ' th dalam jabatan ' + jab, !lj ? 'cek' : (lj.totalBulan >= T.minTahunJabatan * 12 ? 'ok' : 'kurang'),
        lj ? fmtMasa(lj) + ' sejak ' + tglId(tmtJ) : 'TMT jabatan belum diisi');
    }
    if (T.minMasaKerja) {
      var mk = a.masaKerja;
      add('masa_kerja', 'Min. ' + T.minMasaKerja + ' th sebagai dosen tetap', !mk ? 'cek' : (mk.totalBulan >= T.minMasaKerja * 12 ? 'ok' : 'kurang'), mk ? fmtMasa(mk) : 'TMT belum diisi');
    }
    if (T.s3) add('s3', 'Berkualifikasi Doktor (S3)', pend === 'S3' ? 'ok' : 'kurang', p.pendidikan || 'belum diisi');
    if (T.serdos) add('serdos', 'Memiliki sertifikat pendidik', p.serdos_no ? 'ok' : 'kurang', p.serdos_no ? 'Serdos ' + (p.serdos_thn || '') : 'belum ada nomor serdos');
    var sk = syaratKhusus(T.ke, pubs);
    a.syaratKhusus = sk;
    add('khusus', 'Syarat khusus publikasi', sk.status, sk.ket);
    if (T.tambahan) {
      var st = {};
      try { st = typeof p.syarat_tambahan === 'string' ? JSON.parse(p.syarat_tambahan || '{}') : (p.syarat_tambahan || {}); } catch (e) { st = {}; }
      var adaT = SYARAT_TAMBAHAN_GB.filter(function (x) { return st[x.k]; });
      add('tambahan', 'Syarat khusus tambahan Profesor (salah satu)', adaT.length ? 'ok' : 'kurang', adaT.length ? adaT.map(function (x) { return x.label.split(' (')[0]; }).join('; ') : 'belum ada yang ditandai');
    }
    add('bkd', 'BKD terpenuhi 4 semester berturut-turut', b(p.bkd_ok) ? 'ok' : 'cek', b(p.bkd_ok) ? 'dinyatakan terpenuhi' : 'belum dikonfirmasi');
    add('skp', 'SKP min. "Baik" 2 tahun berturut-turut', b(p.skp_ok) ? 'ok' : 'cek', b(p.skp_ok) ? 'dinyatakan terpenuhi' : 'belum dikonfirmasi');
    if (/DPK|PNS/i.test(p.status_kepegawaian || '') && T.golPns) {
      add('gol', 'Pangkat PNS min. ' + T.golPns, golRank(p.golongan) >= golRank(T.golPns) ? 'ok' : 'kurang', p.golongan || 'belum diisi');
    }
    if (a.batasUsul) add('usul', 'Batas pengusulan (≥ 1 th sebelum pensiun)', today > a.batasUsul ? 'kurang' : 'ok', 'paling lambat ' + tglId(a.batasUsul));

    a.syarat = S;
    a.kurang = S.filter(function (x) { return x.status === 'kurang'; }).map(function (x) { return x.label; });
    a.cek = S.filter(function (x) { return x.status === 'cek'; }).map(function (x) { return x.label; });
    a.kesiapan = a.kurang.length ? 'Belum' : (a.cek.length ? 'Perlu verifikasi' : 'Memenuhi');
    a.loncat = potensiLoncat(jab, pubs, p);
    return a;
  }

  // ---------------- tendik ----------------
  var PEND_URUT = ['SD', 'SMP', 'SMA', 'SMK', 'D1', 'D2', 'D3', 'D4', 'S1', 'S2', 'S3'];
  /** Kelompok pendidikan untuk analisis: ≤SMP, SMA/SMK, Diploma, S1, S2/S3 */
  function kelompokPendidikan(v) {
    var p = String(v || '').toUpperCase();
    if (p === 'S2' || p === 'S3') return 'S2/S3';
    if (p === 'S1' || p === 'D4') return 'S1/D4';
    if (/^D[123]$/.test(p)) return 'Diploma';
    if (p === 'SMA' || p === 'SMK') return 'SMA/SMK';
    if (p === 'SD' || p === 'SMP') return '≤ SMP';
    return 'Belum diisi';
  }
  var TUGAS = { ADMINIST: 'Administrasi', 'AD-LABOR': 'Laboran', 'AD-PUSTK': 'Pustakawan', ADMPROG: 'Pemrogram/IT', TEKNISI: 'Teknisi',
    SATPAM: 'Satpam', PARKIR: 'Parkir', SOPIR: 'Sopir', MEDIS: 'Tenaga medis', PSIKOLOG: 'Psikolog' };
  function kelompokTugas(v) {
    var t = String(v || '').trim().toUpperCase();
    if (!t) return 'Belum diisi';
    if (TUGAS[t]) return TUGAS[t];
    if (/KEBUN|KEBERSIHAN|JAGA MALAM/.test(t)) return 'Kebersihan & kebun';
    return t.charAt(0) + t.slice(1).toLowerCase();
  }
  function golRank(g) { var m = String(g || '').match(/^(I{1,3}|IV)\/([a-e])/i); if (!m) return 0; return ({ I: 1, II: 2, III: 3, IV: 4 })[m[1].toUpperCase()] * 10 + 'abcde'.indexOf(m[2].toLowerCase()); }
  function sertifikat(p, today) {
    var list = [];
    try { list = typeof p.sertifikasi === 'string' ? JSON.parse(p.sertifikasi || '[]') : (p.sertifikasi || []); } catch (e) { list = []; }
    today = today || new Date();
    var r = { list: list, jumlah: list.length, aktif: 0, habis: 0, segera: 0 };
    list.forEach(function (x) {
      var b = tgl(x.berlaku);
      if (!b) { r.aktif++; return; }
      if (b < today) r.habis++; else { r.aktif++; if (selisih(today, b).totalBulan < 6) r.segera++; }
    });
    return r;
  }

  var api = {
    PEND_URUT: PEND_URUT, kelompokPendidikan: kelompokPendidikan, kelompokTugas: kelompokTugas, golRank: golRank, sertifikat: sertifikat,
    JENJANG: JENJANG, SINGKAT: SINGKAT, TINGKAT_AK: TINGKAT_AK, TARGET: TARGET, OPSI: OPSI,
    SYARAT_TAMBAHAN_GB: SYARAT_TAMBAHAN_GB, USIA_DEFAULT: USIA_DEFAULT,
    tgl: tgl, iso: iso, selisih: selisih, fmtMasa: fmtMasa, tanggalPensiun: tanggalPensiun, tingkatAk: tingkatAk,
    kelayakanUmum: kelayakanUmum, cocok: cocok, syaratKhusus: syaratKhusus, potensiLoncat: potensiLoncat,
    rekapPublikasi: rekapPublikasi, analisa: analisa
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Karier = api;
})(this);
