"""Uji cepat perbandingan model untuk JejakKeputusan (bagian 3.1 laporan).

Cara pakai (dari folder utama repo, tempat app.py berada):
    python tests/uji_model/jalankan_uji.py
    python tests/uji_model/jalankan_uji.py --model qwen3:4b          (satu model saja)
    python tests/uji_model/jalankan_uji.py --tanpa-aturan            (lewati baris "aturan saja")

Skrip memanggil fungsi ASLI di app.py dan otomasi/pengumuman.py:
    ekstrak_keputusan  -> kolom "Keputusan terambil benar"
    cek_kontradiksi    -> kolom "Label benar" dan "Konflik tertangkap"
    susun_pengumuman   -> kolom "Tanggal draf benar"
Pengaturan sama untuk semua model: temperature 0, thinking dimatikan.
Tidak ada email atau undangan kalender yang dikirim, dan database aplikasi tidak disentuh.
Hasil ditulis ke tests/uji_model/hasil/.
"""
import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SINI = Path(__file__).resolve().parent
REPO = SINI.parents[1]
sys.path.insert(0, str(REPO))

# Database sementara supaya data asli aplikasi tidak tersentuh
os.environ.setdefault("JEJAK_DB", str(SINI / "hasil" / "uji_sementara.db"))
(SINI / "hasil").mkdir(exist_ok=True)

import app  # noqa: E402
from otomasi import pengumuman  # noqa: E402

MODEL_BAWAAN = ["qwen3:4b", "qwen3.5:4b", "qwen3.5:9b", "gemma4:e4b", "llama3.2:3b"]
BATAS_WAKTU = 600  # detik per panggilan; model 9B di CPU bisa lambat
URL = app.OLLAMA_URL.rstrip("/")
STAT = {"panggilan": 0, "gagal": 0}


# ---------------- Ollama ----------------

def kirim(path, payload, timeout=BATAS_WAKTU):
    req = urllib.request.Request(URL + path, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.loads(res.read())
    except urllib.error.HTTPError as exc:
        isi = exc.read().decode(errors="replace")
        # Model tanpa fitur thinking bisa menolak parameter "think": ulangi tanpa parameter itu
        if "think" in payload and "think" in isi.lower():
            ulang = dict(payload)
            ulang.pop("think")
            return kirim(path, ulang, timeout)
        raise RuntimeError(f"HTTP {exc.code}: {isi[:200]}")


def ambil(path):
    with urllib.request.urlopen(URL + path, timeout=30) as res:
        return json.loads(res.read())


def ollama_seragam(path, payload, timeout=90):
    """Pengganti app._ollama: pengaturan sama untuk semua model."""
    payload = json.loads(json.dumps(payload))
    if path == "/api/chat":
        payload["think"] = False
        payload.setdefault("options", {})["temperature"] = 0
    return kirim(path, payload)


_chat_asli = app._chat


def chat_dihitung(*args, **kwargs):
    STAT["panggilan"] += 1
    try:
        return _chat_asli(*args, **kwargs)
    except Exception:
        STAT["gagal"] += 1
        raise


def chat_mati(*args, **kwargs):
    raise RuntimeError("Mode aturan saja: LLM dimatikan")


def draf_llm(perubahan):
    """Sama seperti pengumuman._panggil_ollama, tetapi lewat kirim() agar model bisa diganti."""
    STAT["panggilan"] += 1
    payload = {
        "model": pengumuman.OLLAMA_MODEL, "stream": False, "think": False,
        "format": pengumuman.SKEMA_DRAF, "options": {"temperature": 0},
        "messages": [
            {"role": "system", "content": "Kamu sekretaris panitia yang menulis pengumuman singkat dan akurat."},
            {"role": "user", "content": pengumuman._buat_prompt(perubahan)},
        ],
    }
    try:
        hasil = kirim("/api/chat", payload)
        return json.loads(hasil["message"]["content"])
    except Exception:
        STAT["gagal"] += 1
        raise


def draf_mati(perubahan):
    raise RuntimeError("Mode aturan saja: LLM dimatikan")


def pakai_model(model):
    app.OLLAMA_MODEL = model
    pengumuman.OLLAMA_MODEL = model
    app._ollama = ollama_seragam
    if model is None:
        app._chat = chat_mati
        pengumuman._panggil_ollama = draf_mati
    else:
        app._chat = chat_dihitung
        pengumuman._panggil_ollama = draf_llm


def lepas_model(model):
    try:
        kirim("/api/generate", {"model": model, "keep_alive": 0}, timeout=60)
    except Exception:
        pass


def ram_model(model):
    try:
        for m in ambil("/api/ps").get("models", []):
            if m.get("name") == model or m.get("model") == model:
                return round(m.get("size", 0) / 1e9, 1)
    except Exception:
        pass
    return None


# ---------------- Penilaian ----------------

KATA_UMUM = {"dan", "yang", "di", "ke", "pada", "untuk", "dengan", "dari", "menjadi", "adalah",
             "sebesar", "akan", "saat", "karena", "lewat", "ini", "itu", "disepakati", "ditetapkan"}


def kata(teks):
    return set(re.findall(r"[a-z0-9]+", teks.lower())) - KATA_UMUM


def cocok(prediksi, emas):
    a, b = kata(prediksi), kata(emas)
    if not a or not b:
        return 0.0
    jaccard = len(a & b) / len(a | b)
    cakupan = len(a & b) / len(b)
    return max(jaccard, cakupan if cakupan >= 0.8 else 0)


def nilai_ekstraksi(prediksi, emas):
    """Pasangkan prediksi dan jawaban benar satu-satu (serakah), kembalikan P, R, F1."""
    sisa = list(range(len(emas)))
    benar = 0
    for p in prediksi:
        skor = [(cocok(p, emas[i]), i) for i in sisa]
        if skor:
            terbaik, i = max(skor)
            if terbaik >= 0.5:
                benar += 1
                sisa.remove(i)
    p = benar / len(prediksi) if prediksi else 0.0
    r = benar / len(emas) if emas else 0.0
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    return p, r, f1, benar


def nama_bulan_ada(isi, tanggal):
    if not tanggal:
        return True
    hari = str(int(tanggal[8:10]))
    bulan = pengumuman.NAMA_BULAN[int(tanggal[5:7]) - 1]
    teks = isi.lower()
    return hari in re.findall(r"\d+", teks) and (bulan in teks or bulan[:3] in teks)


# ---------------- Uji ----------------

def uji(model, data):
    label_model = model or "Aturan saja (tanpa LLM)"
    print(f"\n=== {label_model} ===")
    pakai_model(model)
    STAT.update(panggilan=0, gagal=0)
    detail = {"model": label_model, "ekstraksi": [], "label": [], "draf": []}

    if model:
        print("  Memuat model...", end="", flush=True)
        t = time.time()
        try:
            kirim("/api/chat", {"model": model, "stream": False, "think": False, "format": "json",
                                "messages": [{"role": "user", "content": "Balas JSON {\"ok\": true}"}]})
        except Exception as exc:
            print(f" gagal: {exc}")
            return None, detail
        print(f" {time.time() - t:.0f} detik")

    # 1) Ekstraksi
    jumlah_benar = jumlah_pred = jumlah_emas = 0
    waktu = []
    for c in data["catatan"]:
        t = time.time()
        bagian = app.baca_catatan(c["id"] + ".txt", c["teks"].encode())
        hasil = app.ekstrak_keputusan(bagian)
        waktu.append(time.time() - t)
        teks_pred = [str(h.get("text", "")) for h in hasil if isinstance(h, dict)]
        _, _, _, benar = nilai_ekstraksi(teks_pred, c["keputusan"])
        jumlah_benar += benar
        jumlah_pred += len(teks_pred)
        jumlah_emas += len(c["keputusan"])
        detail["ekstraksi"].append({"catatan": c["id"], "prediksi": teks_pred, "benar": benar,
                                    "jumlah_benar_emas": len(c["keputusan"]), "detik": round(waktu[-1], 1)})
        print(f"  Ekstraksi {c['id']}: {benar}/{len(c['keputusan'])} benar dari {len(teks_pred)} terambil ({waktu[-1]:.0f} detik)")
    p = jumlah_benar / jumlah_pred if jumlah_pred else 0
    r = jumlah_benar / jumlah_emas if jumlah_emas else 0
    f1 = 2 * p * r / (p + r) if p + r else 0

    # 2) Label
    benar_label = 0
    bt_emas = bt_tebak = bt_benar = 0
    for pr in data["pasangan"]:
        sebelum = STAT["panggilan"]
        label, alasan = app.cek_kontradiksi({"topic": "", "text": pr["baru"]}, {"topic": "", "text": pr["lama"]})
        lewat_llm = STAT["panggilan"] > sebelum
        ok = label == pr["label"]
        benar_label += ok
        bt_emas += pr["label"] == "Bertentangan"
        bt_tebak += label == "Bertentangan"
        bt_benar += ok and label == "Bertentangan"
        detail["label"].append({"id": pr["id"], "benar": pr["label"], "tebakan": label,
                                "lewat_llm": lewat_llm, "alasan": alasan})
    print(f"  Label: {benar_label}/{len(data['pasangan'])} benar")

    # 3) Draf pengumuman
    benar_draf = 0
    for d in data["draf"]:
        hasil = pengumuman.susun_pengumuman(dict(d))
        acara = hasil["acara"]
        emas = d["tanggal_benar"]
        ok = (acara["tanggal"] == emas) and (acara["ada_acara"] == bool(emas))
        ok = ok and (hasil["sumber"] == "llm" or model is None) and nama_bulan_ada(hasil["isi"], emas)
        benar_draf += ok
        detail["draf"].append({"id": d["id"], "tanggal_benar": emas, "tanggal_draf": acara["tanggal"],
                               "ada_acara": acara["ada_acara"], "sumber": hasil["sumber"],
                               "subjek": hasil["subjek"], "isi": hasil["isi"], "benar": bool(ok)})
    print(f"  Draf: {benar_draf}/{len(data['draf'])} benar")

    baris = {
        "Model": label_model,
        "Keputusan terambil benar (%)": round(100 * f1),
        "Label benar (%)": round(100 * benar_label / len(data["pasangan"])),
        "Konflik tertangkap (%)": round(100 * bt_benar / bt_emas) if bt_emas else 0,
        "Tanggal draf benar (%)": round(100 * benar_draf / len(data["draf"])),
        "Waktu per catatan (detik)": round(sum(waktu) / len(waktu), 1),
        "RAM (GB)": (ram_model(model) or "-") if model else "-",
        # kolom tambahan untuk analisis
        "Presisi konflik (%)": round(100 * bt_benar / bt_tebak) if bt_tebak else 0,
        "Ekstraksi presisi (%)": round(100 * p),
        "Ekstraksi recall (%)": round(100 * r),
        "Panggilan LLM gagal": f"{STAT['gagal']}/{STAT['panggilan']}",
    }
    detail["ringkasan"] = baris
    if model:
        lepas_model(model)
    return baris, detail


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", action="append", help="nama model Ollama; boleh diulang")
    ap.add_argument("--tanpa-aturan", action="store_true", help="lewati baris aturan saja")
    args = ap.parse_args()

    data = json.loads((SINI / "golden_set.json").read_text(encoding="utf-8"))
    try:
        versi = ambil("/api/version").get("version", "?")
        tersedia = {m["name"] for m in ambil("/api/tags").get("models", [])}
    except Exception as exc:
        print(f"Ollama tidak bisa dihubungi di {URL}: {exc}")
        print("Pastikan Ollama berjalan (buka aplikasi Ollama atau jalankan 'ollama serve').")
        return
    print(f"Ollama {versi} di {URL}")

    daftar = args.model or MODEL_BAWAAN
    hilang = [m for m in daftar if m not in tersedia]
    for m in hilang:
        print(f"  Lewati {m}: belum diunduh (ollama pull {m})")
    daftar = [m for m in daftar if m in tersedia]
    rencana = ([] if args.tanpa_aturan else [None]) + daftar

    semua, mulai = [], time.time()
    for model in rencana:
        baris, detail = uji(model, data)
        nama = (model or "aturan_saja").replace(":", "_").replace("/", "_")
        (SINI / "hasil" / f"detail_{nama}.json").write_text(json.dumps(detail, ensure_ascii=False, indent=2), encoding="utf-8")
        if baris:
            semua.append(baris)

    if not semua:
        return
    kolom = list(semua[0].keys())
    with open(SINI / "hasil" / "hasil_ringkas.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=kolom)
        w.writeheader()
        w.writerows(semua)
    utama = kolom[:7]
    md = ["| " + " | ".join(utama) + " |", "|" + "---|" * len(utama)]
    md += ["| " + " | ".join(str(b[k]) for k in utama) + " |" for b in semua]
    (SINI / "hasil" / "hasil_ringkas.md").write_text(
        f"Ollama {versi}; {len(data['pasangan'])} pasangan, {sum(len(c['keputusan']) for c in data['catatan'])} keputusan, "
        f"{len(data['draf'])} draf.\n\n" + "\n".join(md) + "\n", encoding="utf-8")
    print("\n" + "\n".join(md))
    print(f"\nSelesai dalam {(time.time() - mulai) / 60:.0f} menit. Hasil: {SINI / 'hasil'}")


if __name__ == "__main__":
    main()
