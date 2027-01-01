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
        rows.append(dict(line=int(r[0]), wbs=str(r[2] or ""), val=float(r[6]), doc=r[7], date=str(r[3])[:10], ce=r[4]))
    bs_total = None; afe = ""
    if "BS19-SKK MIGAS" in wb.sheetnames:
        t = 0.0; n = 0
        for i, r in enumerate(wb["BS19-SKK MIGAS"].iter_rows(min_row=1, max_row=110, values_only=True), 1):
            if len(r) > 19 and r[1] and re.search(r"TOTAL (TANGIBLE|INTANGIBLE)", str(r[1]).upper()) and isinstance(r[19], (int, float)):
                t += r[19]; n += 1
            if i == 9 and len(r) > 24 and r[24]: afe = str(r[24]).strip()
        if n == 2: bs_total = t
    wb.close(); return rows, bs_total, afe

def read_sap(path):
    """Baca ekspor SAP: kolom WBS, tanggal posting, cost element, nilai, DocTyp."""
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True); out = []
    for i, r in enumerate(wb.worksheets[0].iter_rows(values_only=True)):
        if i == 0 or not r or r[0] is None or len(r) < 6: continue
        try: out.append(dict(wbs=str(r[0]).strip(), date=str(r[1])[:10], ce=int(r[2]), val=round(float(r[4]), 2), doc=str(r[5])))
        except (TypeError, ValueError): pass
    wb.close(); return out

def wbs_class(w):
    m = re.search(r"\.(0[12])\.\d\d$", w or ""); return m.group(1) if m else ""

def sap_wbs_diff(rows, sap):
    """Bandingkan WBS di SAP dengan WBS ledger. Baris non-SP dicocokkan by (tanggal, cost element, nilai, DocTyp).
    Baris SAP yang belum punya pasangan dicocokkan ke SP ledger by (cost element, nilai) dan hanya dibandingkan
    kelasnya (.01 tangible / .02 intangible), karena tanggal request SP beda dengan tanggal posting."""
    import collections
    idx = collections.defaultdict(list)
    for i, s in enumerate(sap): idx[(s["date"], s["ce"], s["val"], s["doc"])].append(i)
    used = set(); diff = []; left = []
    for r in rows:
        if r["doc"] == "SP": left.append(r); continue
        c = [i for i in idx.get((r["date"], r["ce"], round(r["val"], 2), r["doc"]), []) if i not in used]
        if not c: continue
        same = [i for i in c if sap[i]["wbs"] == r["wbs"]]; j = (same or c)[0]; used.add(j)
        if not same: diff.append((r["line"], r["wbs"], sap[j]["wbs"], sap[j]["val"]))
    sp = collections.defaultdict(list)
    for r in left:
        if abs(r["val"]) >= 100: sp[(r["ce"], round(r["val"], 2))].append(r)
    for i, s in enumerate(sap):
        if i in used or abs(s["val"]) < 100 or s["doc"] == "SP": continue
        c = sp.get((s["ce"], s["val"]))
        if not c: continue
        r = c.pop(0)
        if wbs_class(r["wbs"]) and wbs_class(s["wbs"]) and wbs_class(r["wbs"]) != wbs_class(s["wbs"]):
            diff.append((r["line"], r["wbs"], s["wbs"], s["val"]))
    return diff

def chk(id_, label, ok, detail, na=False, warn=False):
    return dict(id=id_, label=label, status="na" if na else ("perhatian" if warn and not ok else ("ok" if ok else "gagal")), detail=detail)

def build(w, rows, bs_total, afe_bs, sap=None):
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
    if sap is None: c.append(chk("wbs_sap", "WBS SAP = ledger", True, "File SAP belum ada.", na=True))
    else:
        df = sap_wbs_diff(rows, sap)
        c.append(chk("wbs_sap", "WBS SAP = ledger", not df,
                     "WBS di SAP sama dengan ledger." if not df else "%d posting di SAP memakai WBS berbeda dari ledger (total %s). Contoh: Line %d, SAP %s, seharusnya %s. Minta finance recoding WBS." % (
                         len(df), fmt(sum(x[3] for x in df)), df[0][0], df[0][2], df[0][1])))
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
    ap.add_argument("--ledger", default="input/ledger"); ap.add_argument("--sap", default="input/sap"); ap.add_argument("--data", default="js/data.js")
    a = ap.parse_args()
    t = open(a.data, encoding="utf-8").read(); D = json.loads(t[t.index("{"):t.rindex("}") + 1])
    for w in D["wells"]:
        cand = [f for f in glob.glob(os.path.join(a.ledger, "*.xlsx")) if re.search(r"_" + re.escape(w["well"]) + r"\.xlsx$", f)]
        if not cand: print("Ledger tidak ditemukan:", w["well"]); rows, bs, afe = [], None, ""
        else: print("Mengecek", w["well"], flush=True); rows, bs, afe = read_book(cand[0])
        sf = [f for f in glob.glob(os.path.join(a.sap, "*.[xX][lL][sS][xX]")) if re.search(r"(^|[-_])" + re.escape(w["well"]) + r"\.xlsx$", os.path.basename(f), re.I)]
        w["qc"] = build(w, rows, bs, afe, read_sap(sf[0]) if sf else None)
    D["qc_fail"] = sum(w["qc"]["fail"] for w in D["wells"]); D["qc_warn"] = sum(w["qc"]["warn"] for w in D["wells"])
    with open(a.data, "w", encoding="utf-8") as fh:
        fh.write("window.COR_DATA = " + json.dumps(D, ensure_ascii=False, indent=1) + ";\n")
    print("Selesai. Cek gagal:", D["qc_fail"], "perhatian:", D["qc_warn"])
if __name__ == "__main__": main()
