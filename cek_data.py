# -*- coding: utf-8 -*-
"""Cek kualitas data tiap sumur: ledger, KKE, BS-19, WBS, AFE, pembulatan SP, SAP.
Dijalankan setelah update_data.py.  Pakai:  python cek_data.py --ledger input/ledger [--data js/data.js]
Menambahkan field 'qc' ke tiap sumur di data.js."""
import argparse, glob, json, os, re
import openpyxl

TOL = 0.005
def fmt(v):
    s = "{:,.2f}".format(abs(v)); return "(%s)" % s if v < 0 else s

def read_book(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = []
    for r in wb["ledger"].iter_rows(min_row=6, values_only=True):
        if len(r) < 12 or not isinstance(r[0], (int, float)) or r[6] is None: continue
        rows.append(dict(line=int(r[0]), wbs=str(r[2] or ""), val=float(r[6]), doc=r[7]))
    bs_total = None; afe = ""
    if "BS19-SKK MIGAS" in wb.sheetnames:
        t = 0.0; n = 0
        for i, r in enumerate(wb["BS19-SKK MIGAS"].iter_rows(min_row=1, max_row=110, values_only=True), 1):
            if len(r) > 19 and r[1] and re.search(r"TOTAL (TANGIBLE|INTANGIBLE)", str(r[1]).upper()) and isinstance(r[19], (int, float)):
                t += r[19]; n += 1
            if i == 9 and len(r) > 24 and r[24]: afe = str(r[24]).strip()
        if n == 2: bs_total = t
    wb.close(); return rows, bs_total, afe

def chk(id_, label, ok, detail, na=False, warn=False):
    return dict(id=id_, label=label, status="na" if na else ("perhatian" if warn and not ok else ("ok" if ok else "gagal")), detail=detail)

def build(w, rows, bs_total, afe_bs):
    c = []
    d = w["actual"] - w["kke_actual"]
    c.append(chk("kke_total", "Total ledger = KKE", abs(d) <= TOL,
                 "Ledger %s, KKE %s, selisih %s." % (fmt(w["actual"]), fmt(w["kke_actual"]), fmt(d))))
    bad = [l for l in w["lines"] if abs(l["actual"] - l["kke"]) > TOL]
    c.append(chk("kke_line", "Per Line ledger = KKE", not bad,
                 "Semua Line sama." if not bad else "Line berbeda: " + "; ".join("Line %d (ledger %s, KKE %s)" % (l["line"], fmt(l["actual"]), fmt(l["kke"])) for l in bad[:8])))
    if bs_total is None:
        c.append(chk("bs19", "Total BS-19 = ledger", True, "Sheet BS19-SKK MIGAS tidak terbaca.", na=True))
    else:
        d2 = bs_total - w["actual"]
        small = 0.01 < abs(d2) <= 0.05
        c.append(chk("bs19", "Total BS-19 = ledger", abs(d2) <= 0.01,
                     "BS-19 %s, ledger %s, selisih %s.%s" % (fmt(bs_total), fmt(w["actual"]), fmt(d2),
                         " Selisih sekecil ini biasanya karena nilai tersimpan di file belum dihitung ulang (setelah pembulatan SP). Buka di Excel, biarkan menghitung ulang, lalu cek lagi." if small else ""),
                     warn=small))
    tail = lambda a: "-".join(a.split("-")[-2:]) if a else ""
    if not afe_bs: c.append(chk("afe", "No. AFE sesuai", True, "AFE di BS-19 tidak terbaca.", na=True))
    else: c.append(chk("afe", "No. AFE sesuai", tail(afe_bs) == tail(w["afe"]),
                       "BS-19 menulis %s, data %s. (Beda 23-200 vs 23-190 itu normal.)" % (afe_bs, w["afe"])))
    viol = []
    for r in rows:
        ws = r["wbs"]
        if not ws: continue
        if 2 <= r["line"] <= 6: ok = ".01." in ws
        elif r["line"] == 13: ok = ws.endswith(".02.01") or ws.endswith(".02.04")
        else: ok = ".02." in ws
        if not ok: viol.append(r)
    pref = {r["wbs"].split(".")[0] for r in rows if r["wbs"]}
    msg = []
    if viol: msg.append("%d baris WBS tidak sesuai aturan, contoh: Line %d WBS %s" % (len(viol), viol[0]["line"], viol[0]["wbs"]))
    if len(pref) > 1: msg.append("Ada %d kode WBS sumur berbeda: %s" % (len(pref), ", ".join(sorted(pref))))
    c.append(chk("wbs", "WBS sesuai aturan", not msg, "Semua WBS sesuai dan satu kode sumur." if not msg else ". ".join(msg) + "."))
    longs = [r for r in rows if r["doc"] == "SP" and abs(round(r["val"], 2) - r["val"]) > 1e-6]
    c.append(chk("round", "SP dibulatkan 2 desimal", not longs,
                 "Semua baris SP 2 desimal." if not longs else "%d baris SP masih punya desimal panjang, contoh %r." % (len(longs), longs[0]["val"])))
    rc = w["recon"]
    if not rc.get("has_sap"): c.append(chk("sap", "Selisih SAP = 0 setelah rekon", True, "File SAP belum ada.", na=True))
    else: c.append(chk("sap", "Selisih SAP = 0 setelah rekon", abs(rc["resid"]) <= TOL,
                       "Sisa selisih setelah memperhitungkan recoding dan posting: %s." % fmt(rc["resid"])))
    miss = [k for k in ("ledger", "kke", "bs19", "submit") if not w["docs"].get(k)]
    c.append(chk("docs", "Dokumen lengkap", not miss, "Lengkap." if not miss else "Belum ada: " + ", ".join(miss) + "."))
    return dict(checks=c, fail=len([x for x in c if x["status"] == "gagal"]), warn=len([x for x in c if x["status"] == "perhatian"]))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ledger", default="input/ledger"); ap.add_argument("--data", default="js/data.js")
    a = ap.parse_args()
    t = open(a.data, encoding="utf-8").read(); D = json.loads(t[t.index("{"):t.rindex("}") + 1])
    for w in D["wells"]:
        cand = [f for f in glob.glob(os.path.join(a.ledger, "*.xlsx")) if re.search(r"_" + re.escape(w["well"]) + r"\.xlsx$", f)]
        if not cand: print("Ledger tidak ditemukan:", w["well"]); rows, bs, afe = [], None, ""
        else: print("Mengecek", w["well"], flush=True); rows, bs, afe = read_book(cand[0])
        w["qc"] = build(w, rows, bs, afe)
    D["qc_fail"] = sum(w["qc"]["fail"] for w in D["wells"]); D["qc_warn"] = sum(w["qc"]["warn"] for w in D["wells"])
    with open(a.data, "w", encoding="utf-8") as fh:
        fh.write("window.COR_DATA = " + json.dumps(D, ensure_ascii=False, indent=1) + ";\n")
    print("Selesai. Cek gagal:", D["qc_fail"], "perhatian:", D["qc_warn"])
if __name__ == "__main__": main()
