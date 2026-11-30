# JejakKeputusan

A local-first meeting decision tracker. It reads `.txt`, `.md`, and `.docx` notes, extracts decisions, searches earlier decisions, compares each one, and records active decisions, affirmations, replacement proposals, or conflicts in SQLite. The web interface runs on `127.0.0.1`; meeting content is sent only to the Ollama service configured on your machine.

## Run locally

1. Install [Ollama](https://ollama.com/download) and start it.
2. Download a model, for example:

   ```sh
   ollama pull qwen2.5:7b
   ```

3. Start JejakKeputusan with Python 3.10 or newer:

   ```sh
   python3 app.py
   ```

4. Open <http://127.0.0.1:7860>.

The first launch creates `data/jejakkeputusan.db` and loads the three sample committee meetings. To use another Ollama model or service address, set `OLLAMA_MODEL` or `OLLAMA_URL` before starting the app. `PORT` changes the local web port, and `JEJAK_DB` changes the SQLite file path.

## Agent tools

`app.py` exposes the six backend functions `baca_catatan`, `ekstrak_keputusan`, `cari_keputusan_lama`, `cek_kontradiksi`, `simpan_keputusan`, and `buat_laporan`. The processing loop searches and compares each extracted decision before saving it. Semantic retrieval uses Ollama embeddings when available and falls back to topical/token matching if embedding requests are unavailable. Extraction and comparison likewise have conservative local fallback logic if Ollama cannot be reached.

The agent never deletes or replaces a decision. Explicit updates remain pending until a person confirms them. Conflict cards let a person select the new decision, retain the old one, or mark the pair as not a conflict.

## Note format

Plain text and Markdown work best when agenda headings start with `#`, `##`, or `Agenda 1:`. Word `.docx` files are read from their document body. The extractor asks Ollama for concrete, agreed decisions; speaker remarks and unresolved suggestions should be clearly distinguished in the notes.

## Local data

SQLite data is stored in `data/jejakkeputusan.db`. The first run seeds the example meetings from 3, 10, and 24 November 2026. To reset the demonstration workspace, stop the app and remove that database file; it will be recreated on the next launch.
