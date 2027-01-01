#!/usr/bin/env python3
"""
update_data.py  -  membaca ledger, KKE, ledger SAP dan folder dokumen, lalu menulis js/data.js
untuk dashboard.  Jalankan:   python update_data.py
Atau dengan folder lain:      python update_data.py --ledger D:\\Ledger --kke D:\\KKE --sap D:\\SAP --docs D:\\Output

Kebutuhan:  Python 3.8+  dan  pip install openpyxl

Penamaan file (awalan acak seperti 'a1b2c3d4-' dari unggahan diabaikan otomatis):
  Ledger : 23-190-217-OO_TN-AA389.xlsx            (sheet 'ledger')
  KKE    : KKE_sumur_TN-AA389.xlsx
  SAP    : TN-AA389.XLSX                          (ekspor SAP, Sheet1)
  Dokumen: 'Submit COR <AFE> <Sumur>.pdf' dan 'BS-19 <AFE> <Sumur>.pdf'
Status manual (presentasi SKK Migas, catatan): edit  manual_status.csv
"""
import argparse, csv, collections, datetime, glob, json, os, re, sys, warnings
from decimal import Decimal, ROUND_HALF_UP
warnings.filterwarnings("ignore")
try:
    import openpyxl
except ImportError:
    sys.exit("openpyxl belum terpasang. Jalankan:  pip install openpyxl")

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument("--ledger", default=os.path.join(HERE, "input", "ledger"))
ap.add_argument("--kke",    default=os.path.join(HERE, "input", "kke"))
ap.add_argument("--sap",    default=os.path.join(HERE, "input", "sap"))
ap.add_argument("--docs",   default=os.path.join(HERE, "input", "dokumen"))
ap.add_argument("--manual", default=os.path.join(HERE, "manual_status.csv"))
ap.add_argument("--out",    default=os.path.join(HERE, "js", "data.js"))
A = ap.parse_args()
for _d in (A.ledger, A.kke, A.sap, A.docs):
    os.makedirs(_d, exist_ok=True)

SIDETRACK = {"TM-78.G1", "TM-80.G1", "PK-F101.G2", "PK-F102.G2", "PK-F11.G1", "PK-F14.G1"}   # Line 24 ikut recoding WLI
GC_LINES  = range(45, 53)      # General Cost: Line 45-52
WLI_LINES = range(39, 43)      # WLI cost: Line 39-42 (+ Line 24 untuk sidetrack)
TOL = 0.005
SMALL = 0.005  # selisih request vs posting di atas ini tetap ditandai (0.03 pun harus direcoding)

def strip_prefix(name):
    return re.sub(r"^[0-9a-f]{8}-", "", name)

def r2(v):
    return float(Decimal(repr(round(v, 9))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

def find_wells():
    wells = {}
    for f in glob.glob(os.path.join(A.ledger, "*.xlsx")):
        n = strip_prefix(os.path.basename(f))
        m = re.match(r"(23-190-\d+-[A-Z0-9]+)_(.+)\.xlsx$", n)
        if m: wells[m.group(2)] = dict(afe=m.group(1), ledger=f)
    return wells

def pick(folder, pattern):
    fs = glob.glob(os.path.join(folder, pattern))
    return max(fs, key=os.path.getmtime) if fs else None

def read_ledger(path):
    ws = openpyxl.load_workbook(path, data_only=True, read_only=True)["ledger"]
    rows = []
    for r in ws.iter_rows(min_row=6, max_col=12, values_only=True):
        if isinstance(r[6], (int, float)):
            rows.append(dict(line=r[0] if isinstance(r[0], int) else None, wbs=str(r[2] or ""), date=r[3], ce=int(r[4] or 0),
                             desc=str(r[5] or ""), val=float(r[6]), doc=str(r[7] or "").strip(), mat=str(r[9] or "")))
    return rows

def read_kke(path):
    ws = openpyxl.load_workbook(path, data_only=True).worksheets[0]
    lines = []
    for r in range(26, 56):
        try: ln = int(ws.cell(r, 2).value)
        except (TypeError, ValueError): continue
        lines.append(dict(line=ln, desc=str(ws.cell(r, 3).value or "").strip(),
                          budget=float(ws.cell(r, 4).value or 0), actual=float(ws.cell(r, 5).value or 0)))
    return lines, float(ws["D57"].value or 0), float(ws["E57"].value or 0)

def read_sap(path):
    ws = openpyxl.load_workbook(path, data_only=True, read_only=True).worksheets[0]
    it = ws.iter_rows(values_only=True)
    hdr = [str(h).strip() if h else "" for h in next(it)]
    ix = {h: i for i, h in enumerate(hdr)}
    out = []
    for r in it:
        v = r[ix["Val/COArea Crcy"]]
        if not isinstance(v, (int, float)): continue
        if not hasattr(r[ix["Posting Date"]], "year"): continue      # lewati baris total / kosong
        out.append(dict(ce=int(r[ix["Cost Element"]] or 0), val=float(v), doc=str(r[ix["Document type"]] or "").strip(),
                        hdr=str(r[ix["Document Header Text"]] or "").strip(), date=r[ix["Posting Date"]],
                        wbs=str(r[ix["WBS Element"]] or ""), desc=str(r[ix["Cost element descr."]] or "")))
    return out

def status_cat(req, fin):
    d = round(fin - req, 2)
    if abs(req) < TOL and abs(fin) < TOL: return "na", 0.0
    if abs(d) <= SMALL: return "ok", d
    if abs(fin) < TOL: return "belum", d
    return "selisih", d

def fdate(d):
    return d.strftime("%Y-%m-%d") if hasattr(d, "strftime") else str(d)

manual = {}
if os.path.exists(A.manual):
    with open(A.manual, newline="", encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh): manual[row["sumur"].strip()] = row

wells = find_wells()
if not wells: sys.exit(f"Tidak ada ledger (23-190-xxx_Sumur.xlsx) di {A.ledger}")
order = sorted(wells, key=lambda w: wells[w]["afe"])
data = []
for w in order:
    info = wells[w]; print("Membaca", w, flush=True)
    led = read_ledger(info["ledger"])
    kf = pick(A.kke, f"*KKE_sumur_{w}.xlsx")
    sf = pick(A.sap, f"*{w}.XLSX") or pick(A.sap, f"*{w}.xlsx")
    pdf_s = pick(A.docs, f"Submit COR {info['afe']} {w}.pdf"); pdf_b = pick(A.docs, f"BS-19 {info['afe']} {w}.pdf")
    kl, kbud, kact = read_kke(kf) if kf else ([], 0, 0)
    per = collections.defaultdict(float)
    for r in led:
        if r["line"] is not None: per[r["line"]] += r["val"]
    total = sum(r["val"] for r in led)
    lines = []
    for k in kl:
        lines.append(dict(line=k["line"], desc=k["desc"], budget=round(k["budget"], 2), actual=round(per.get(k["line"], 0), 2), kke=round(k["actual"], 2)))
    known = {k["line"] for k in kl}
    for ln, v in sorted(per.items()):
        if ln not in known and abs(v) >= TOL: lines.append(dict(line=ln, desc="(tidak ada di KKE)", budget=0, actual=round(v, 2), kke=0))
    lines.sort(key=lambda x: x["line"])
    rec = dict(well=w, afe=info["afe"], budget=round(kbud, 2), actual=round(total, 2), kke_actual=round(kact, 2),
               lines=lines, docs=dict(ledger=True, kke=bool(kf), bs19=bool(pdf_b), submit=bool(pdf_s), sap=bool(sf)))
    # ---- rekonsiliasi dengan SAP
    cat = dict(gc=dict(req=0, fin=0), wli=dict(req=0, fin=0))
    reqrows = dict(gc=[], wli=[])
    other = []
    sap = read_sap(sf) if sf else []
    sap_total = sum(s["val"] for s in sap)
    fin_gc  = sum(s["val"] for s in sap if s["hdr"] == "General Cost COR")
    fin_wli = sum(s["val"] for s in sap if s["hdr"] == "Recoding WLI Cost")
    sap_rows = [(s["ce"], round(s["val"], 2), s["doc"], s["date"]) for s in sap]
    posted_manual = []
    for r in led:
        if r["doc"] != "SP" or r["line"] is None: continue
        ln = r["line"]
        row = dict(line=ln, wbs=r["wbs"], date=fdate(r["date"]), ce=r["ce"], desc=r["desc"], val=round(r["val"], 2))
        if ln in GC_LINES: cat["gc"]["req"] += r["val"]; reqrows["gc"].append(row)
        elif ln in WLI_LINES or (ln == 24 and w in SIDETRACK): cat["wli"]["req"] += r["val"]; reqrows["wli"].append(row)
        else:
            item = dict(line=ln, wbs=r["wbs"], date=fdate(r["date"]), ce=r["ce"], desc=r["desc"], val=round(r["val"], 2), note=r["mat"][:60])
            hit = [x for x in sap_rows if abs(x[1] - round(r["val"], 2)) < TOL and abs(x[1]) >= 100 and x[2] != "SP"
                   and hasattr(r["date"], "year") and x[3] >= r["date"] - datetime.timedelta(days=35)]   # nilai sama, bukan SP, diposting sekitar/setelah tanggal request
            if hit: posted_manual.append(item)       # baris manual yang ternyata sudah diposting finance
            else: other.append(item)
    # Ledger yang sudah ditarik ulang dari SAP: request yang sudah diposting finance muncul sebagai baris non-SP (SA), bukan SP lagi.
    # Baris non-SP di Line GC/WLI yang cocok dengan posting recoding di SAP tetap dihitung sebagai request, supaya tidak tampak selisih.
    posted = [[s["ce"], round(s["val"], 2), s["date"], False, ("gc" if s["hdr"] == "General Cost COR" else "wli")] for s in sap if s["hdr"] in ("General Cost COR", "Recoding WLI Cost")]
    pending = []   # baris ledger non-SP yang tidak cocok satu-satu (mis. 2 posting SAP ditulis jadi 1 baris di ledger)
    for r in led:
        if r["doc"] == "SP" or r["line"] is None: continue
        ln = r["line"]
        if ln in GC_LINES: k = "gc"
        elif ln in WLI_LINES or (ln == 24 and w in SIDETRACK): k = "wli"
        else: continue
        if not hasattr(r["date"], "year"): continue
        hit = [x for x in posted if not x[3] and x[0] == r["ce"] and abs(x[1] - round(r["val"], 2)) < TOL
               and hasattr(x[2], "year") and abs((x[2] - r["date"]).days) <= 3]   # tanggal posting ledger bisa beda 1-2 hari dari SAP
        if not hit:
            pending.append((k, r)); continue
        hit[0][3] = True; cat[k]["req"] += r["val"]
        reqrows[k].append(dict(line=ln, wbs=r["wbs"], date=fdate(r["date"]), ce=r["ce"], desc=r["desc"], val=round(r["val"], 2)))
    # cocokkan per kelompok: baris ledger yang belum cocok vs posting SAP yang belum terpakai (CE sama, jumlah sama, tanggal +-3 hari)
    for k in ("gc", "wli"):
        for ce in {r["ce"] for kk, r in pending if kk == k}:
            cand = [x for x in posted if not x[3] and x[0] == ce and x[4] == k and hasattr(x[2], "year")]
            lr = [r for kk, r in pending if kk == k and r["ce"] == ce and any(abs((x[2] - r["date"]).days) <= 3 for x in cand)]
            px = [x for x in cand if any(abs((x[2] - r["date"]).days) <= 3 for r in lr)] if lr else []
            if px and abs(sum(x[1] for x in px) - sum(round(r["val"], 2) for r in lr)) < TOL:
                for x in px: x[3] = True
                for r in lr:
                    cat[k]["req"] += r["val"]
                    reqrows[k].append(dict(line=r["line"], wbs=r["wbs"], date=fdate(r["date"]), ce=r["ce"], desc=r["desc"], val=round(r["val"], 2)))
    cat["gc"]["fin"], cat["wli"]["fin"] = fin_gc, fin_wli
    finrows = dict(gc=[x for x in sap if x["hdr"] == "General Cost COR"], wli=[x for x in sap if x["hdr"] == "Recoding WLI Cost"])
    for k in cat:
        st, d = status_cat(cat[k]["req"], cat[k]["fin"])
        RR = reqrows[k]
        FR = [dict(date=fdate(x["date"]), ce=x["ce"], desc=x["desc"], doc=x["doc"], wbs=x["wbs"], val=round(x["val"], 2)) for x in finrows[k]]
        fc = collections.Counter((x["ce"], x["val"]) for x in FR)       # pasangkan baris yang nilainya sama persis
        for x in RR:
            key = (x["ce"], x["val"]); x["m"] = 1 if fc[key] > 0 else 0
            if x["m"]: fc[key] -= 1
        rc = collections.Counter((x["ce"], x["val"]) for x in RR)
        for x in FR:
            key = (x["ce"], x["val"]); x["m"] = 1 if rc[key] > 0 else 0
            if x["m"]: rc[key] -= 1
        cat[k].update(req=round(cat[k]["req"], 2), fin=round(cat[k]["fin"], 2), diff=d, status=st, req_rows=RR, fin_rows=FR,
                      u_req=round(sum(x["val"] for x in RR if not x["m"]), 2), u_fin=round(sum(x["val"] for x in FR if not x["m"]), 2))
    other_sum = round(sum(o["val"] for o in other), 2)
    diff = round(total - sap_total, 2)
    resid = round(diff - other_sum - (cat["gc"]["req"] - cat["gc"]["fin"]) - (cat["wli"]["req"] - cat["wli"]["fin"]), 2)
    other_status = "na" if not other else "belum"
    rec["recon"] = dict(ledger=round(total, 2), sap=round(sap_total, 2), diff=diff, gc=cat["gc"], wli=cat["wli"],
                        other=other, other_sum=other_sum, other_status=other_status, posted_manual=posted_manual, resid=resid,
                        has_sap=bool(sf))
    m = manual.get(w, {})
    rec["manual"] = dict(presentasi=(m.get("presentasi_skk") or "Belum").strip(), catatan=(m.get("catatan") or "").strip(),
                         status=(m.get("status") or "").strip(), tgl_status=(m.get("tgl_status") or "").strip())
    data.append(rec)

out = dict(generated=datetime.datetime.now().strftime("%d %b %Y %H:%M"), wells=data)
os.makedirs(os.path.dirname(A.out), exist_ok=True)
with open(A.out, "w", encoding="utf-8") as fh:
    fh.write("window.COR_DATA = " + json.dumps(out, ensure_ascii=False, indent=1) + ";\n")
print("Selesai ->", A.out)
if not os.path.exists(A.manual):
    with open(A.manual, "w", newline="", encoding="utf-8-sig") as fh:
        wr = csv.writer(fh); wr.writerow(["sumur", "presentasi_skk", "catatan", "status", "tgl_status"])
        for w in order: wr.writerow([w, "Belum", "", "", ""])
    print("Dibuat template", A.manual)
