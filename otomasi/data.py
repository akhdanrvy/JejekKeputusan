"""Tabel baru untuk otomasi dan fungsi baca/tulis data anggota tim.

Semua fungsi menerima koneksi database (db) dari app.py sebagai parameter.
Modul ini tidak meng-import app.py supaya tidak terjadi import melingkar.
Kesalahan input dilempar sebagai ValueError dengan pesan Bahasa Indonesia;
Handler di app.py otomatis mengubahnya menjadi respons 400.
"""
import uuid

from otomasi.pengaturan import cek_mode_uji, email_valid


def buat_tabel(db):
    """Buat 4 tabel otomasi kalau belum ada.

    CREATE TABLE IF NOT EXISTS membuat database lama tetap bisa dipakai
    tanpa dihapus: tabel lama tidak disentuh, hanya tabel baru yang ditambah.
    """
    db.executescript("""
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL REFERENCES decisions(id),
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL REFERENCES decisions(id),
      google_event_id TEXT NOT NULL,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '',
      end_time TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      attendees TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inbox_files (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      meeting_id TEXT REFERENCES meetings(id),
      meeting_date TEXT,
      status TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    """)


# ---------- Anggota tim ----------

def daftar_anggota(db):
    """Daftar semua anggota: yang aktif dulu, lalu urut nama."""
    rows = db.execute(
        "SELECT * FROM members ORDER BY active DESC, name COLLATE NOCASE"
    ).fetchall()

    anggota = []
    for row in rows:
        item = dict(row)
        # Tanda untuk tampilan: alamat ini akan ditolak saat mode uji aktif
        boleh, _ = cek_mode_uji(item["email"])
        item["di_luar_mode_uji"] = not boleh
        anggota.append(item)
    return anggota


def tambah_anggota(db, nama, email, peran=""):
    """Tambah anggota baru. Email disimpan huruf kecil dan harus unik."""
    nama = (nama or "").strip()
    email = (email or "").strip().lower()
    peran = (peran or "").strip()

    if not nama:
        raise ValueError("Nama anggota wajib diisi.")
    if not email:
        raise ValueError("Email anggota wajib diisi.")
    if not email_valid(email):
        raise ValueError(f"Format email tidak valid: {email}")

    sudah_ada = db.execute("SELECT 1 FROM members WHERE email = ?", (email,)).fetchone()
    if sudah_ada:
        raise ValueError("Email ini sudah terdaftar.")

    anggota_id = uuid.uuid4().hex
    db.execute(
        "INSERT INTO members (id, name, email, role, active) VALUES (?, ?, ?, ?, 1)",
        (anggota_id, nama[:100], email, peran[:100]),
    )
    return anggota_id


def ubah_aktif_anggota(db, anggota_id, aktif):
    """Set status aktif (True/False) secara eksplisit, bukan dibalik."""
    nilai = 1 if aktif else 0
    hasil = db.execute("UPDATE members SET active = ? WHERE id = ?", (nilai, anggota_id))
    if hasil.rowcount == 0:
        raise ValueError("Anggota tidak ditemukan.")


def hapus_anggota(db, anggota_id):
    """Hapus anggota. Riwayat notifikasi tetap utuh karena menyimpan alamat email."""
    hasil = db.execute("DELETE FROM members WHERE id = ?", (anggota_id,))
    if hasil.rowcount == 0:
        raise ValueError("Anggota tidak ditemukan.")
