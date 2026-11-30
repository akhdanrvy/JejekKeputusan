// Panel "04 / OTOMASI": tab Pengumuman, Anggota tim, dan Folder masuk.
// Dimuat setelah app.js, sehingga bisa memakai fungsi toast() dari app.js.

(function () {
  const wadah = document.getElementById('otomasi');
  if (!wadah) {
    return;
  }

  const TAB_TERSIMPAN = 'jejak-otomasi-tab';
  let anggota = [];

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
        <p class="oto-kosong">Perubahan siap diumumkan akan tampil di sini. Akan tersedia di tahap berikutnya.</p>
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

  // ---------- Anggota tim ----------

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

  async function muatAnggota() {
    try {
      const hasil = await panggilApi('/api/members');
      anggota = hasil.members;
      gambarAnggota();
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
      anggota = hasil.members;
      gambarAnggota();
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
        anggota = hasil.members;
        gambarAnggota();
        pesan('Status anggota diperbarui.');
      }

      if (tombolHapus) {
        const yakin = confirm('Hapus anggota ' + tombolHapus.dataset.nama + '?');
        if (!yakin) {
          return;
        }
        tombolHapus.disabled = true;
        const hasil = await panggilApi('/api/members/delete', { id: tombolHapus.dataset.otoHapus });
        anggota = hasil.members;
        gambarAnggota();
        pesan('Anggota dihapus.');
      }
    } catch (err) {
      pesan(err.message, true);
      muatAnggota();
    }
  });

  muatAnggota();
})();
