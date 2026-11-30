// Panel "04 / OTOMASI": tab Pengumuman, Anggota tim, dan Folder masuk.
// Dimuat setelah app.js, sehingga bisa memakai fungsi toast() dan loadState() dari app.js.
//
// ATURAN: email hanya dikirim saat tombol "Kirim email" diklik.
// Tombol "Umumkan" hanya meminta DRAF dari server.

(function () {
  const wadah = document.getElementById('otomasi');
  if (!wadah) {
    return;
  }

  const TAB_TERSIMPAN = 'jejak-otomasi-tab';

  let anggota = [];        // daftar anggota tim
  let perubahan = [];      // perubahan siap diumumkan
  let notifikasi = [];     // riwayat notifikasi
  let pratinjau = null;    // {perubahan, draf, sudah_terkirim} untuk draf yang sedang dibuka
  let sedangMenyusun = false;
  let pengukurWaktu = null;

  // ---------- Bantuan kecil ----------

  // Ubah karakter khusus HTML supaya teks dari pengguna aman ditampilkan
  function escapeHtml(teks) {
    return String(teks ?? '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Tampilkan pesan memakai toast dari app.js (kalau ada)
  function pesan(teks, error) {
    if (typeof toast === 'function') {
      toast(teks, error);
    }
  }

  // '2026-11-24' -> '24 Nov 2026'
  function formatTanggal(nilai) {
    if (!nilai) {
      return 'Tanggal tidak dicantumkan';
    }
    const opsi = { day: 'numeric', month: 'short', year: 'numeric' };
    return new Intl.DateTimeFormat('id-ID', opsi).format(new Date(nilai + 'T12:00:00'));
  }

  // Waktu dari SQLite (UTC, 'YYYY-MM-DD HH:MM:SS') -> waktu lokal
  function formatWaktu(nilai) {
    if (!nilai) {
      return '';
    }
    const opsi = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
    return new Date(nilai.replace(' ', 'T') + 'Z').toLocaleString('id-ID', opsi);
  }

  // Panggil API backend. Melempar Error berisi pesan dari server kalau gagal.
  async function panggilApi(url, data) {
    const opsi = data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {};
    const res = await fetch(url, opsi);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Permintaan gagal.');
    }
    return json;
  }

  // ---------- Kerangka panel ----------

  wadah.innerHTML = `
    <section class="panel oto-panel">
      <div class="panel-heading">
        <div>
          <span class="section-index">04 / OTOMASI</span>
          <h2>Otomasi tim</h2>
        </div>
      </div>

      <div class="oto-tabs" role="tablist">
        <button type="button" class="oto-tab" data-tab="pengumuman">Pengumuman</button>
        <button type="button" class="oto-tab" data-tab="anggota">Anggota tim</button>
        <button type="button" class="oto-tab" data-tab="folder">Folder masuk</button>
      </div>

      <div class="oto-tab-isi" data-isi="pengumuman">
        <div class="oto-subjudul">
          <h3>Perubahan siap diumumkan</h3>
          <button type="button" class="oto-tombol-kecil" id="oto-muat-perubahan">Muat ulang</button>
        </div>
        <div id="oto-daftar-perubahan"></div>
        <div id="oto-pratinjau" class="hidden"></div>

        <div class="oto-subjudul">
          <h3>Riwayat notifikasi</h3>
        </div>
        <div class="oto-tabel-wadah">
          <table class="oto-tabel">
            <thead>
              <tr><th>Waktu</th><th>Topik</th><th>Kanal</th><th>Penerima</th><th>Subjek</th><th>Status</th><th>Keterangan</th></tr>
            </thead>
            <tbody id="oto-riwayat"></tbody>
          </table>
        </div>
      </div>

      <div class="oto-tab-isi" data-isi="anggota">
        <form class="oto-form" id="oto-form-anggota">
          <label>Nama<input name="name" placeholder="Mis. Andi" required></label>
          <label>Email<input name="email" type="email" placeholder="nama+andi@gmail.com" required></label>
          <label>Peran<input name="role" placeholder="Mis. Bendahara"></label>
          <button type="submit" class="oto-tombol-utama">Tambah anggota</button>
        </form>
        <div class="oto-tabel-wadah">
          <table class="oto-tabel">
            <thead>
              <tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th>Aksi</th></tr>
            </thead>
            <tbody id="oto-daftar-anggota"></tbody>
          </table>
        </div>
      </div>

      <div class="oto-tab-isi" data-isi="folder">
        <p class="oto-kosong">Pemantau folder catatan_masuk akan tampil di sini. Akan tersedia di tahap berikutnya.</p>
      </div>
    </section>
  `;

  // ---------- Tab ----------

  function pilihTab(nama) {
    wadah.querySelectorAll('.oto-tab').forEach(function (tombol) {
      tombol.classList.toggle('aktif', tombol.dataset.tab === nama);
    });
    wadah.querySelectorAll('.oto-tab-isi').forEach(function (isi) {
      isi.classList.toggle('hidden', isi.dataset.isi !== nama);
    });
    // Ingat tab terakhir (bisa gagal di mode privat, jadi dibungkus try)
    try {
      localStorage.setItem(TAB_TERSIMPAN, nama);
    } catch (e) {
      // abaikan
    }
  }

  wadah.querySelectorAll('.oto-tab').forEach(function (tombol) {
    tombol.addEventListener('click', function () {
      pilihTab(tombol.dataset.tab);
    });
  });

  let tabAwal = 'pengumuman';
  try {
    tabAwal = localStorage.getItem(TAB_TERSIMPAN) || 'pengumuman';
  } catch (e) {
    // abaikan
  }
  pilihTab(tabAwal);

  // =====================================================================
  // TAB PENGUMUMAN
  // =====================================================================

  // ---------- Daftar perubahan ----------

  function gambarPerubahan() {
    const kotak = document.getElementById('oto-daftar-perubahan');

    if (perubahan.length === 0) {
      kotak.innerHTML = '<p class="oto-kosong">Belum ada perubahan. Selesaikan peringatan atau konfirmasi di panel 03 terlebih dahulu.</p>';
      return;
    }

    kotak.innerHTML = perubahan.map(function (p) {
      const lencana = p.sudah_diumumkan
        ? `<span class="oto-lencana hijau">Sudah diumumkan · ${escapeHtml(formatWaktu(p.terakhir_diumumkan))}</span>`
        : '<span class="oto-lencana">Belum diumumkan</span>';
      const sumber = p.sumber === 'peringatan' ? 'Peringatan' : 'Konfirmasi';
      const dipilih = pratinjau && pratinjau.perubahan.new_decision_id === p.new_decision_id;

      return `
        <article class="oto-kartu ${dipilih ? 'dipilih' : ''}">
          <div class="oto-kartu-kepala">
            <strong>${escapeHtml(p.topic)}</strong>
            <span class="oto-sumber">${sumber}</span>
            ${lencana}
          </div>
          <div class="oto-dari-ke">
            <div><span class="oto-label">Dari</span>${escapeHtml(p.old_text)}
              <small>${escapeHtml(p.old_title)} · ${escapeHtml(formatTanggal(p.old_date))}</small></div>
            <div class="oto-panah">→</div>
            <div><span class="oto-label">Menjadi</span>${escapeHtml(p.new_text)}
              <small>${escapeHtml(p.new_title)} · ${escapeHtml(formatTanggal(p.new_date))}</small></div>
          </div>
          <button type="button" class="oto-tombol-utama" data-oto-umumkan="${escapeHtml(p.new_decision_id)}"
            ${sedangMenyusun ? 'disabled' : ''}>Umumkan</button>
        </article>
      `;
    }).join('');
  }

  // ---------- Riwayat notifikasi ----------

  function gambarRiwayat() {
    const tbody = document.getElementById('oto-riwayat');

    if (notifikasi.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="oto-kosong">Belum ada notifikasi yang dikirim.</td></tr>';
      return;
    }

    tbody.innerHTML = notifikasi.map(function (n) {
      const warna = n.status === 'Terkirim' ? 'hijau' : 'merah';
      return `
        <tr>
          <td>${escapeHtml(formatWaktu(n.created_at))}</td>
          <td>${escapeHtml(n.topic || '-')}</td>
          <td>${escapeHtml(n.channel)}</td>
          <td>${escapeHtml(n.recipient)}</td>
          <td>${escapeHtml(n.subject)}</td>
          <td><span class="oto-lencana ${warna}">${escapeHtml(n.status)}</span></td>
          <td class="oto-keterangan">${escapeHtml(n.error || '')}</td>
        </tr>
      `;
    }).join('');
  }

  async function muatPengumuman() {
    try {
      const hasilPerubahan = await panggilApi('/api/changes');
      const hasilRiwayat = await panggilApi('/api/notifications');
      perubahan = hasilPerubahan.changes;
      notifikasi = hasilRiwayat.notifications;
      gambarPerubahan();
      gambarRiwayat();
    } catch (err) {
      pesan(err.message, true);
    }
  }

  document.getElementById('oto-muat-perubahan').addEventListener('click', muatPengumuman);

  // ---------- Klik "Umumkan": minta draf (TIDAK mengirim) ----------

  document.getElementById('oto-daftar-perubahan').addEventListener('click', async function (e) {
    const tombol = e.target.closest('[data-oto-umumkan]');
    if (!tombol || sedangMenyusun) {
      return;
    }

    const decisionId = tombol.dataset.otoUmumkan;
    sedangMenyusun = true;
    pratinjau = null;
    gambarPerubahan();
    tampilkanMenunggu();

    try {
      const hasil = await panggilApi('/api/announce/draft', { decision_id: decisionId });
      pratinjau = {
        perubahan: hasil.perubahan,
        draf: hasil.draf,
        sudah_terkirim: hasil.sudah_terkirim,
      };
    } catch (err) {
      pesan(err.message, true);
    } finally {
      sedangMenyusun = false;
      clearInterval(pengukurWaktu);
      gambarPerubahan();
      gambarPratinjau();
    }
  });

  // Status menunggu dengan penghitung detik (LLM di CPU bisa lambat)
  function tampilkanMenunggu() {
    const kotak = document.getElementById('oto-pratinjau');
    kotak.classList.remove('hidden');
    kotak.innerHTML = `
      <div class="oto-menunggu">
        <span class="oto-putar"></span>
        LLM sedang menyusun draf… <span id="oto-detik">0</span> detik
        <small>(biasanya 1–3 menit di CPU)</small>
      </div>
    `;
    const mulai = Date.now();
    clearInterval(pengukurWaktu);
    pengukurWaktu = setInterval(function () {
      const el = document.getElementById('oto-detik');
      if (el) {
        el.textContent = Math.round((Date.now() - mulai) / 1000);
      }
    }, 1000);
  }

  // ---------- Pratinjau yang bisa diedit ----------

  function gambarPratinjau() {
    const kotak = document.getElementById('oto-pratinjau');

    if (!pratinjau) {
      kotak.classList.add('hidden');
      kotak.innerHTML = '';
      return;
    }

    const p = pratinjau.perubahan;
    const d = pratinjau.draf;
    const acara = d.acara;
    const anggotaAktif = anggota.filter(function (a) {
      return a.active;
    });

    const sumberDraf = d.sumber === 'llm'
      ? '<span class="oto-lencana hijau">Draf dari LLM</span>'
      : '<span class="oto-lencana kuning">Draf dari template</span>';
    const catatan = d.catatan.map(function (c) {
      return `<li>${escapeHtml(c)}</li>`;
    }).join('');

    const daftarCentang = anggotaAktif.length === 0
      ? '<p class="oto-kosong">Belum ada anggota aktif. Tambahkan di tab Anggota tim.</p>'
      : anggotaAktif.map(function (a) {
        const tanda = a.di_luar_mode_uji
          ? '<span class="oto-tanda" title="Akan ditolak saat mode uji aktif">di luar mode uji</span>'
          : '';
        return `
          <label class="oto-centang">
            <input type="checkbox" name="oto-p-anggota" value="${escapeHtml(a.id)}" data-email="${escapeHtml(a.email)}" checked>
            ${escapeHtml(a.name)} <small>${escapeHtml(a.email)}</small> ${tanda}
          </label>
        `;
      }).join('');

    kotak.classList.remove('hidden');
    kotak.innerHTML = `
      <div class="oto-pratinjau-kepala">
        <h3>Pratinjau pengumuman · ${escapeHtml(p.topic)}</h3>
        ${sumberDraf}
        <button type="button" class="oto-tombol-kecil" id="oto-p-tutup">Tutup</button>
      </div>
      ${catatan ? `<ul class="oto-catatan">${catatan}</ul>` : ''}

      <div class="oto-pratinjau-isi">
        <div class="oto-kolom">
          <h4>Penerima</h4>
          <div class="oto-daftar-centang">${daftarCentang}</div>
          <label class="oto-isian">Email tambahan (pisahkan dengan koma)
            <input id="oto-p-tambahan" placeholder="nama+tamu@gmail.com">
          </label>

          <h4>Data acara <small>(dipakai untuk kalender di tahap berikutnya)</small></h4>
          <label class="oto-centang"><input type="checkbox" id="oto-p-ada-acara" ${acara.ada_acara ? 'checked' : ''}> Ada acara</label>
          <label class="oto-isian">Judul<input id="oto-p-judul" value="${escapeHtml(acara.judul)}"></label>
          <div class="oto-baris">
            <label class="oto-isian">Tanggal<input id="oto-p-tanggal" type="date" value="${escapeHtml(acara.tanggal)}"></label>
            <label class="oto-isian">Mulai<input id="oto-p-jam-mulai" type="time" value="${escapeHtml(acara.jam_mulai)}"></label>
            <label class="oto-isian">Selesai<input id="oto-p-jam-selesai" type="time" value="${escapeHtml(acara.jam_selesai)}"></label>
          </div>
          <label class="oto-isian">Lokasi<input id="oto-p-lokasi" value="${escapeHtml(acara.lokasi)}"></label>
        </div>

        <div class="oto-kolom">
          <label class="oto-isian">Subjek<input id="oto-p-subjek" value="${escapeHtml(d.subjek)}"></label>
          <label class="oto-isian">Isi email<textarea id="oto-p-isi" rows="11">${escapeHtml(d.isi)}</textarea></label>

          <div id="oto-p-peringatan" class="oto-peringatan hidden"></div>
          <button type="button" class="oto-tombol-utama" id="oto-p-kirim">Kirim email</button>
          <div id="oto-p-hasil"></div>
        </div>
      </div>
    `;

    perbaruiPeringatan();
  }

  // Alamat yang sedang dipilih (anggota tercentang + email tambahan)
  function alamatTerpilih() {
    const alamat = [];
    document.querySelectorAll('input[name="oto-p-anggota"]:checked').forEach(function (kotak) {
      alamat.push(kotak.dataset.email.toLowerCase());
    });
    const tambahan = document.getElementById('oto-p-tambahan').value;
    tambahan.split(/[,;\n]+/).forEach(function (a) {
      const bersih = a.trim().toLowerCase();
      if (bersih) {
        alamat.push(bersih);
      }
    });
    return alamat;
  }

  // Tampilkan peringatan "sudah pernah dikirim" + centang "Kirim ulang"
  function perbaruiPeringatan() {
    const kotak = document.getElementById('oto-p-peringatan');
    const tombolKirim = document.getElementById('oto-p-kirim');
    if (!kotak || !tombolKirim) {
      return;
    }

    const terpilih = alamatTerpilih();
    const pernah = terpilih.filter(function (a) {
      return pratinjau.sudah_terkirim.includes(a);
    });

    // Simpan status centang "Kirim ulang" sebelum kotak digambar ulang
    const centangLama = document.getElementById('oto-p-kirim-ulang');
    const kirimUlang = centangLama ? centangLama.checked : false;

    if (pernah.length > 0) {
      kotak.classList.remove('hidden');
      kotak.innerHTML = `
        <strong>Sudah pernah dikirim ke:</strong> ${escapeHtml(pernah.join(', '))}
        <label class="oto-centang"><input type="checkbox" id="oto-p-kirim-ulang" ${kirimUlang ? 'checked' : ''}> Kirim ulang</label>
      `;
    } else {
      kotak.classList.add('hidden');
      kotak.innerHTML = '';
    }

    const perluCentang = pernah.length > 0 && !kirimUlang;
    tombolKirim.disabled = terpilih.length === 0 || perluCentang;
  }

  // Setiap isian berubah, periksa ulang peringatan
  document.getElementById('oto-pratinjau').addEventListener('change', function (e) {
    if (e.target.id !== 'oto-p-kirim-ulang') {
      perbaruiPeringatan();
      return;
    }
    const tombolKirim = document.getElementById('oto-p-kirim');
    tombolKirim.disabled = alamatTerpilih().length === 0 || !e.target.checked;
  });
  document.getElementById('oto-pratinjau').addEventListener('input', function (e) {
    if (e.target.id === 'oto-p-tambahan') {
      perbaruiPeringatan();
    }
  });

  // ---------- Klik "Tutup" atau "Kirim email" ----------

  document.getElementById('oto-pratinjau').addEventListener('click', async function (e) {
    if (e.target.id === 'oto-p-tutup') {
      pratinjau = null;
      gambarPratinjau();
      gambarPerubahan();
      return;
    }

    if (e.target.id !== 'oto-p-kirim') {
      return;
    }

    // ===== SATU-SATUNYA TEMPAT EMAIL DIKIRIM =====
    const tombol = e.target;
    const centangKirimUlang = document.getElementById('oto-p-kirim-ulang');
    const anggotaIds = [];
    document.querySelectorAll('input[name="oto-p-anggota"]:checked').forEach(function (kotak) {
      anggotaIds.push(kotak.value);
    });

    const data = {
      decision_id: pratinjau.perubahan.new_decision_id,
      anggota_ids: anggotaIds,
      email_tambahan: document.getElementById('oto-p-tambahan').value,
      subjek: document.getElementById('oto-p-subjek').value,
      isi: document.getElementById('oto-p-isi').value,
      kirim_ulang: centangKirimUlang ? centangKirimUlang.checked : false,
    };

    tombol.disabled = true;
    tombol.textContent = 'Mengirim…';
    const kotakHasil = document.getElementById('oto-p-hasil');
    kotakHasil.innerHTML = '';

    try {
      const hasil = await panggilApi('/api/announce/email', data);
      kotakHasil.innerHTML = gambarHasilKirim(hasil);

      // Alamat yang baru terkirim sekarang termasuk "sudah pernah dikirim"
      hasil.terkirim.forEach(function (alamat) {
        if (!pratinjau.sudah_terkirim.includes(alamat)) {
          pratinjau.sudah_terkirim.push(alamat);
        }
      });
      if (centangKirimUlang) {
        centangKirimUlang.checked = false;
      }

      if (hasil.gagal.length === 0) {
        pesan(`${hasil.terkirim.length} email terkirim.`);
      } else {
        pesan(`${hasil.terkirim.length} terkirim, ${hasil.gagal.length} gagal.`, true);
      }
      await muatPengumuman();
    } catch (err) {
      kotakHasil.innerHTML = `<div class="oto-hasil gagal">${escapeHtml(err.message)}</div>`;
      pesan(err.message, true);
    } finally {
      tombol.textContent = 'Kirim email';
      perbaruiPeringatan();
    }
  });

  function gambarHasilKirim(hasil) {
    const baris = [];
    hasil.terkirim.forEach(function (alamat) {
      baris.push(`<li class="ok">✓ ${escapeHtml(alamat)}</li>`);
    });
    hasil.gagal.forEach(function (g) {
      baris.push(`<li class="gagal">✕ ${escapeHtml(g.email)} · ${escapeHtml(g.pesan)}</li>`);
    });
    return `
      <div class="oto-hasil">
        <strong>Hasil kirim:</strong> ${hasil.terkirim.length} terkirim, ${hasil.gagal.length} gagal
        <ul>${baris.join('')}</ul>
      </div>
    `;
  }

  // ---------- Ikut memuat ulang saat panel lama diperbarui ----------
  // loadState() dari app.js dipanggil setelah peringatan/konfirmasi diselesaikan.
  // Kita bungkus: fungsi aslinya tetap jalan, lalu daftar perubahan ikut dimuat ulang.
  // app.js sendiri tidak diubah.
  if (typeof loadState === 'function') {
    const loadStateAsli = loadState;
    loadState = async function () {
      await loadStateAsli();
      await muatPengumuman();
    };
  }
  const tombolRefreshLama = document.getElementById('refresh');
  if (tombolRefreshLama) {
    tombolRefreshLama.addEventListener('click', muatPengumuman);
  }

  // =====================================================================
  // TAB ANGGOTA TIM
  // =====================================================================

  function gambarAnggota() {
    const tbody = document.getElementById('oto-daftar-anggota');

    if (anggota.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="oto-kosong">Belum ada anggota. Tambahkan lewat form di atas.</td></tr>';
      return;
    }

    tbody.innerHTML = anggota.map(function (a) {
      const status = a.active
        ? '<span class="oto-status aktif">Aktif</span>'
        : '<span class="oto-status">Nonaktif</span>';
      const tanda = a.di_luar_mode_uji
        ? '<span class="oto-tanda" title="Alamat ini akan ditolak saat mode uji aktif">di luar mode uji</span>'
        : '';
      const labelToggle = a.active ? 'Nonaktifkan' : 'Aktifkan';

      return `
        <tr class="${a.active ? '' : 'oto-nonaktif'}">
          <td>${escapeHtml(a.name)}</td>
          <td>${escapeHtml(a.email)} ${tanda}</td>
          <td>${escapeHtml(a.role) || '-'}</td>
          <td>${status}</td>
          <td class="oto-aksi">
            <button type="button" data-oto-toggle="${escapeHtml(a.id)}" data-aktif="${a.active ? 0 : 1}">${labelToggle}</button>
            <button type="button" class="oto-hapus" data-oto-hapus="${escapeHtml(a.id)}" data-nama="${escapeHtml(a.name)}">Hapus</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Simpan daftar anggota baru lalu gambar ulang tabel
  function setelAnggota(daftarBaru) {
    anggota = daftarBaru;
    gambarAnggota();
  }

  async function muatAnggota() {
    try {
      const hasil = await panggilApi('/api/members');
      setelAnggota(hasil.members);
    } catch (err) {
      pesan(err.message, true);
    }
  }

  // Form tambah anggota
  const form = document.getElementById('oto-form-anggota');
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const tombol = form.querySelector('button[type="submit"]');
    tombol.disabled = true;

    const data = {
      name: form.elements.name.value,
      email: form.elements.email.value,
      role: form.elements.role.value,
    };

    try {
      const hasil = await panggilApi('/api/members', data);
      setelAnggota(hasil.members);
      form.reset();
      pesan('Anggota ditambahkan.');
    } catch (err) {
      pesan(err.message, true);
    } finally {
      tombol.disabled = false;
    }
  });

  // Tombol aktif/nonaktif dan hapus (satu pendengar untuk seluruh tabel)
  document.getElementById('oto-daftar-anggota').addEventListener('click', async function (e) {
    const tombolToggle = e.target.closest('[data-oto-toggle]');
    const tombolHapus = e.target.closest('[data-oto-hapus]');

    try {
      if (tombolToggle) {
        tombolToggle.disabled = true;
        const hasil = await panggilApi('/api/members/toggle', {
          id: tombolToggle.dataset.otoToggle,
          active: tombolToggle.dataset.aktif === '1',
        });
        setelAnggota(hasil.members);
        pesan('Status anggota diperbarui.');
      }

      if (tombolHapus) {
        const yakin = confirm('Hapus anggota ' + tombolHapus.dataset.nama + '?');
        if (!yakin) {
          return;
        }
        tombolHapus.disabled = true;
        const hasil = await panggilApi('/api/members/delete', { id: tombolHapus.dataset.otoHapus });
        setelAnggota(hasil.members);
        pesan('Anggota dihapus.');
      }
    } catch (err) {
      pesan(err.message, true);
      muatAnggota();
    }
  });

  // ---------- Muat data awal ----------
  muatAnggota();
  muatPengumuman();
})();
