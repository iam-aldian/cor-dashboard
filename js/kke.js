/* Pembuat KKE otomatis. Berjalan penuh di browser (JSZip), file tidak diunggah ke mana pun.
   Template KKE diedit lewat XML sehingga format dan rumus tidak berubah:
   hanya No AFE (B10), nama sumur (B11), Anggaran (kolom D) dan Realisasi (kolom E) per Line yang diganti. */
(function(){
"use strict";
function r2(v){ return Math.round((v+Number.EPSILON)*100)/100; }
function colNum(c){ var n=0; for(var i=0;i<c.length;i++) n=n*26+c.charCodeAt(i)-64; return n; }
function xesc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function unesc(s){ return String(s).replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"); }
function txt(z,p){ var f=z.file(p); if(!f) throw new Error("Bagian file tidak ditemukan: "+p); return f.async("string"); }
async function sheetPath(z,name){
  var wb=await txt(z,"xl/workbook.xml"), rels=await txt(z,"xl/_rels/workbook.xml.rels"), m, rid=null, re=/<sheet\b[^>]*>/g, tag;
  while((tag=re.exec(wb))){ var nm=/name="([^"]*)"/.exec(tag[0]); if(nm && (name===null?rid===null:unesc(nm[1])===name)){ rid=/r:id="([^"]*)"/.exec(tag[0])[1]; break; } }
  if(rid===null) return null;
  var rr=new RegExp('<Relationship\\b[^>]*Id="'+rid+'"[^>]*>').exec(rels); if(!rr) return null;
  var t=/Target="([^"]*)"/.exec(rr[0])[1]; return t.charAt(0)==="/"?t.slice(1):"xl/"+t;
}
async function sharedStrings(z){
  if(!z.file("xl/sharedStrings.xml")) return [];
  var x=await txt(z,"xl/sharedStrings.xml"), out=[], re=/<si>([\s\S]*?)<\/si>/g, m;
  while((m=re.exec(x))){ var t="", r2_=/<t\b[^>]*>([\s\S]*?)<\/t>/g, k; while((k=r2_.exec(m[1]))) t+=unesc(k[1]); out.push(t); }
  return out;
}
function cells(xml,ss){
  var out={}, re=/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, m;
  while((m=re.exec(xml))){
    var attrs=m[3], inner=m[4]||"", t=/\bt="([^"]*)"/.exec(attrs), v=/<v>([\s\S]*?)<\/v>/.exec(inner), val=null;
    if(v){ if(t&&t[1]==="s") val=ss[+v[1]]; else if(t&&(t[1]==="str"||t[1]==="e")) val=unesc(v[1]); else if(t&&t[1]==="b") val=v[1]==="1"; else val=parseFloat(v[1]); }
    else { var is=/<is>[\s\S]*?<t\b[^>]*>([\s\S]*?)<\/t>/.exec(inner); if(is) val=unesc(is[1]); }
    out[m[1]+m[2]]={col:m[1],row:+m[2],val:val,hasF:/<f\b/.test(inner)};
  }
  return out;
}
/* ---------- baca ledger: jumlah per Line dan budget final BS-19 ---------- */
async function readLedger(buf){
  var z=await JSZip.loadAsync(buf), ss=await sharedStrings(z), warn=[];
  var pl=await sheetPath(z,"ledger"); if(!pl) throw new Error("Sheet 'ledger' tidak ditemukan.");
  var c=cells(await txt(z,pl),ss), sums={}, total=0, n=0;
  Object.keys(c).forEach(function(k){ var x=c[k]; if(x.col!=="G"||x.row<6||typeof x.val!=="number") return;
    var a=c["A"+x.row]; if(!a||typeof a.val!=="number") return; var ln=Math.round(a.val); sums[ln]=(sums[ln]||0)+x.val; total+=x.val; n++; });
  if(!n) throw new Error("Tidak ada baris data di sheet ledger.");
  var budget={}, bs=null, pb=await sheetPath(z,"BS19-SKK MIGAS");
  if(pb){ var b=cells(await txt(z,pb),ss), seen={};
    for(var r=28;r<=90;r++){ var a2=b["A"+r], d=b["B"+r], m=b["M"+r];
      if(!a2||typeof a2.val!=="number"||!d||typeof d.val!=="string"||/total/i.test(d.val.replace(/\s+/g,""))) continue;
      var ln2=Math.round(a2.val); if(ln2>54) continue; if(seen[ln2]){ warn.push("Line "+ln2+" muncul dua kali di BS-19, dipakai yang pertama."); continue; } seen[ln2]=1;
      budget[ln2]=(m&&typeof m.val==="number")?m.val:0; }
    bs=true;
  } else warn.push("Sheet BS19-SKK MIGAS tidak ditemukan. Anggaran tidak bisa diisi.");
  return {sums:sums,total:total,budget:budget,hasBS:!!bs,warn:warn};
}
/* ---------- edit sel di XML sheet ---------- */
function cellRe(ref){ return new RegExp('<c r="'+ref+'"([^>]*?)(?:/>|>[\\s\\S]*?</c>)'); }
function setNum(xml,ref,val){
  var m=cellRe(ref).exec(xml); if(!m) return null;
  if(/<f\b/.test(m[0])) return null;
  var attrs=m[1].replace(/\s+t="[^"]*"/,"");
  return xml.replace(m[0],'<c r="'+ref+'"'+attrs+'><v>'+val+'</v></c>');
}
function setStr(xml,ref,text){
  var m=cellRe(ref).exec(xml); if(!m) return null;
  var attrs=m[1].replace(/\s+t="[^"]*"/,"");
  return xml.replace(m[0],'<c r="'+ref+'"'+attrs+' t="inlineStr"><is><t>'+xesc(text)+'</t></is></c>');
}
function parseName(fn){
  var m=/^(?:[0-9a-f]{8}-)?(\d\d-\d{3}-\d{3}-[A-Z0-9]+)_(.+?)\.xlsx$/i.exec(fn); return m?{afe:m[1],well:m[2]}:null;
}
/* ---------- buat satu KKE ---------- */
async function make(templateBuf,ledgerBuf,ledgerName){
  var nm=parseName(ledgerName); if(!nm) throw new Error("Nama file ledger harus berbentuk &lt;No AFE&gt;_&lt;Sumur&gt;.xlsx, contoh 23-190-263-OO_TN-AA653.xlsx");
  var L=await readLedger(ledgerBuf), z=await JSZip.loadAsync(templateBuf), ss=await sharedStrings(z), warn=L.warn.slice();
  var p1=await sheetPath(z,null); if(!p1) throw new Error("Sheet pertama template tidak ditemukan.");
  var xml=await txt(z,p1), c=cells(xml,ss);
  var res=setStr(xml,"B10",nm.afe); if(res===null) warn.push("Sel B10 (No AFE) tidak ditemukan di template."); else xml=res;
  res=setStr(xml,"B11",nm.well); if(res===null) warn.push("Sel B11 (nama sumur) tidak ditemukan di template."); else xml=res;
  var used={}, sumD=0, sumE=0, rows=[];
  for(var r=26;r<=55;r++){ var b=c["B"+r]; if(!b||b.val===null||b.val==="") continue;
    var ln=parseInt(b.val,10); if(isNaN(ln)) continue;
    var D=r2(L.budget[ln]||0), E=r2(L.sums[ln]||0); used[ln]=1;
    var x1=setNum(xml,"D"+r,D), x2=x1===null?null:setNum(x1,"E"+r,E);
    if(x1===null||x2===null){ warn.push("Line "+ln+" (baris "+r+"): sel D/E berisi rumus atau tidak ada, tidak diubah."); continue; }
    xml=x2; sumD+=D; sumE+=E; rows.push({line:ln,d:D,e:E}); }
  var miss=[]; Object.keys(L.sums).forEach(function(k){ if(!used[k]&&Math.abs(L.sums[k])>0.005) miss.push({line:+k,v:r2(L.sums[k])}); });
  Object.keys(L.budget).forEach(function(k){ if(!used[k]&&Math.abs(L.budget[k])>0.005&&!miss.some(function(m){return m.line===+k})) miss.push({line:+k,v:0,budget:r2(L.budget[k])}); });
  z.file(p1,xml);
  var wbx=await txt(z,"xl/workbook.xml");
  if(/<calcPr\b/.test(wbx)){ if(!/fullCalcOnLoad/.test(wbx)) wbx=wbx.replace(/<calcPr\b/,'<calcPr fullCalcOnLoad="1"'); } else wbx=wbx.replace("</workbook>",'<calcPr fullCalcOnLoad="1"/></workbook>');
  z.file("xl/workbook.xml",wbx);
  var blob=await z.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",compression:"DEFLATE"});
  var bsTotal=Object.keys(L.budget).reduce(function(s,k){return s+L.budget[k]},0);
  return {name:"KKE_sumur_"+nm.well+".xlsx",blob:blob,afe:nm.afe,well:nm.well,sumD:r2(sumD),sumE:r2(sumE),ledgerTotal:r2(L.total),bsBudget:r2(bsTotal),miss:miss,warn:warn,hasBS:L.hasBS};
}
window.KKE={make:make,parseName:parseName};
})();
