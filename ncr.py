# -*- coding: utf-8 -*-
"""Hitung Potential NCR per sumur per Line dan susun justifikasinya.
Dijalankan SETELAH update_data.py (membaca js/data.js, menambahkan field 'ncr' ke tiap sumur).
Pakai:  python ncr.py --ledger input/ledger [--data js/data.js] [--min 1000]
"""
import argparse, glob, json, os, re, statistics, collections
import openpyxl

MATERIAL_LINES = {2, 3, 4, 5, 6}
GC_LINES = {45, 46, 47, 48, 49, 52, 53}
# pasangan Line "keluarga" yang sama (fase pengeboran vs completion); under-run salah satunya bisa meredam over-run lainnya
FAMILY = {28: 38, 38: 28, 27: 37, 37: 27}
VERIFY = {
    19: "cek durasi operasi aktual vs AFE (DOR) dan dayrate/standby",
    21: "cek volume lumpur/bahan kimia dan durasi vs program",
    24: "cek durasi sewa peralatan vs rencana dan item yang tidak ada di AFE",
    25: "cek durasi layanan DD/survey dan jumlah run vs rencana",
    28: "cek pekerjaan cementing yang dibukukan di Line 28 vs 38",
    38: "cek apakah job cementing completion dianggarkan di Line 28 (kemungkinan salah line)",
    37: "cek durasi/jumlah job casing & tubing running vs rencana",
    40: "cek jumlah job wireline/coiled tubing vs program",
    48: "alokasi vessel (General Cost): cek durasi operasi dan alokasi finance",
    52: "alokasi fuel (General Cost): cek durasi operasi dan alokasi finance",
}

def fmt(v):
    s = "{:,.2f}".format(abs(v)); return "(%s)" % s if v < 0 else s

def fam(well):
    m = re.match(r"[A-Z]+-[A-Z]+", well); return m.group(0) if m else well

def key(r):
    return (r["mat"] or r["po"] or r["hdr"] or r["ced"] or "(tanpa deskripsi)").strip()[:90]

def read_ledger(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb["ledger"]; rows = []
    for r in ws.iter_rows(min_row=6, values_only=True):
        if len(r) < 12 or not isinstance(r[0], (int, float)) or r[6] is None: continue
        rows.append(dict(line=int(r[0]), val=float(r[6]), doc=r[7], qty=r[8] if isinstance(r[8], (int, float)) else 0,
                         mat=r[9], po=r[10], hdr=r[11], ced=r[5]))
    wb.close(); return rows

def drivers(rows, line):
    g = collections.OrderedDict()
    for r in rows:
        if r["line"] != line: continue
        k = key(r); d = g.setdefault(k, dict(val=0.0, qty=0.0))
        d["val"] += r["val"]
        if r["doc"] in ("WL", "WA"): d["qty"] += r["qty"]
    return sorted(g.items(), key=lambda x: -abs(x[1]["val"]))

def peer_qty(allrows, well, line, item):
    out = []
    for w, rows in allrows.items():
        if w == well or fam(w) != fam(well): continue
        q = sum(r["qty"] for r in rows if r["line"] == line and r["doc"] in ("WL", "WA") and key(r) == item)
        if q > 0: out.append(q)
    return out

def build(well, w, allrows, minv):
    rows = allrows.get(w["well"], []); items = []; byline = {l["line"]: l for l in w["lines"]}
    for l in w["lines"]:
        b, a = l["budget"], l["actual"]; over = round(a - b, 2)
        if over <= 0.005: continue
        pct = (over / b * 100) if b > 0 else None
        unb = b <= 0.005
        dr = drivers(rows, l["line"])
        tot = sum(abs(v["val"]) for _, v in dr) or 1
        top = [(k, v) for k, v in dr[:3] if v["val"] > 0]
        # kalimat pendorong
        parts = []
        for k, v in top:
            s = "%s (USD %s" % (k, fmt(v["val"]))
            if v["qty"] > 0:
                pq = peer_qty(allrows, w["well"], l["line"], k)
                s += ", %s unit" % ("{:,.0f}".format(v["qty"]))
                if pq: s += " vs median sumur sejenis %s unit" % "{:,.0f}".format(statistics.median(pq))
                else: s += ", item ini tidak ditemukan di sumur sejenis lainnya"
            parts.append(s + ")")
        if l["line"] in MATERIAL_LINES:
            lead = "jumlah/nilai material lebih tinggi dari yang direncanakan"
        elif l["line"] in GC_LINES:
            lead = "alokasi General Cost dari finance lebih tinggi dari yang dianggarkan"
        elif unb:
            lead = "pekerjaan ini tidak dianggarkan di AFE"
        else:
            lead = "biaya pekerjaan lebih tinggi dari yang dianggarkan"
        txt = "Potential NCR dikarenakan %s pada Line %d %s: actual USD %s vs budget USD %s%s." % (
            lead, l["line"], l["desc"].strip(), fmt(a), fmt(b), (" (over %.1f%%)" % pct) if pct is not None else "")
        if parts: txt += " Pendorong terbesar: " + "; ".join(parts) + "."
        txt += " Potential NCR USD %s." % fmt(over)
        mit = ""
        o = FAMILY.get(l["line"])
        if o and o in byline and byline[o]["actual"] - byline[o]["budget"] < -0.005:
            u = byline[o]["budget"] - byline[o]["actual"]
            mit = "Line %d (%s) under budget USD %s. Jika pekerjaan seharusnya masuk Line %d, potential NCR gabungan menjadi USD %s." % (
                o, byline[o]["desc"].strip(), fmt(u), o, fmt(max(over - u, 0)))
        items.append(dict(line=l["line"], desc=l["desc"].strip(), budget=b, actual=a, over=over, pct=pct,
                          unbudgeted=unb, counted=over >= minv, text=txt, verify=VERIFY.get(l["line"], "cek kesesuaian volume/durasi vs program AFE"),
                          mitigation=mit))
    items.sort(key=lambda x: -x["over"])
    return dict(min=minv, total=round(sum(i["over"] for i in items if i["counted"]), 2),
                minor=round(sum(i["over"] for i in items if not i["counted"]), 2), items=items)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ledger", default="input/ledger"); ap.add_argument("--data", default="js/data.js")
    ap.add_argument("--min", type=float, default=1000.0, help="over-run di bawah nilai ini dianggap minor dan tidak dihitung")
    a = ap.parse_args()
    t = open(a.data, encoding="utf-8").read(); D = json.loads(t[t.index("{"):t.rindex("}") + 1])
    allrows = {}
    for w in D["wells"]:
        cand = [f for f in glob.glob(os.path.join(a.ledger, "*.xlsx")) if re.search(r"_" + re.escape(w["well"]) + r"\.xlsx$", f)]
        if cand:
            print("Membaca", w["well"], flush=True); allrows[w["well"]] = read_ledger(cand[0])
        else: print("Ledger tidak ditemukan:", w["well"])
    for w in D["wells"]: w["ncr"] = build(w["well"], w, allrows, a.min)
    D["ncr_total"] = round(sum(w["ncr"]["total"] for w in D["wells"]), 2)
    with open(a.data, "w", encoding="utf-8") as fh:
        fh.write("window.COR_DATA = " + json.dumps(D, ensure_ascii=False, indent=1) + ";\n")
    print("Selesai. Total potential NCR USD", fmt(D["ncr_total"]))
if __name__ == "__main__": main()
