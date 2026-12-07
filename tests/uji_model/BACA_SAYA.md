# Uji cepat perbandingan model (bagian 3.1)

1. Salin folder `uji_model` ke `tests/` di repo, sehingga menjadi
   `C:\Codingan\jejakeputusan\JejekKeputusan\tests\uji_model\`.
2. Pastikan Ollama berjalan dan model sudah diunduh (`ollama list`).
3. Dari folder utama repo (tempat `app.py`), jalankan:

   python tests\uji_model\jalankan_uji.py

   Satu model saja (misalnya untuk mencoba dulu):

   python tests\uji_model\jalankan_uji.py --model qwen3:4b

4. Hasil ada di `tests\uji_model\hasil\`:
   - `hasil_ringkas.md`  : tabel 7 kolom, tinggal disalin ke tabel 3.1
   - `hasil_ringkas.csv` : sama, ditambah kolom analisis (presisi konflik, presisi/recall ekstraksi, panggilan LLM gagal)
   - `detail_<model>.json`: jawaban model per butir, untuk melihat kasus yang salah

Catatan:
- Baris "Aturan saja (tanpa LLM)" adalah pembanding: hasil aplikasi saat Ollama mati.
- Tidak ada email atau undangan yang dikirim; database aplikasi tidak disentuh.
- Perkiraan waktu: 5 sampai 15 menit per model 3-4B, lebih lama untuk qwen3.5:9b.
- Label jawaban benar ada di `golden_set.json`. Periksa dulu; kalau ada yang tidak setuju, ubah sebelum menjalankan uji.
