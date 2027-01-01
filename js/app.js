(function(){
"use strict";
var D = window.COR_DATA, W = D.wells;
var $ = function(s,el){return (el||document).querySelector(s)};
var view = $("#view"), tip = $("#tip");
var state = {tab:"ringkasan", well:W[0].well, sort:"afe", stage:"", q:"", flt:""};

/* ---------- format ---------- */
function fmt(v,d){ d = d==null?2:d; var a=Math.abs(v), s=a.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d}); return v<0&&Math.round(a*Math.pow(10,d))>0?"("+s+")":s; }
function fmtM(v){ var a=Math.abs(v); return (v<0?"-":"")+(a>=1e6?(a/1e6).toFixed(a>=1e7?0:1)+" jt":a>=1e3?(a/1e3).toFixed(0)+" rb":a.toFixed(0)); }
function pct(a,b){ return b?(a/b*100):0; }
function cls(v){ return v>0.005?"neg":(v<-0.005?"pos":""); }          /* over budget = merah, under = hijau */
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]}); }

/* ---------- ikon & chip status ---------- */
var IC = {
  ok:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>',
  belum:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.2 1.4"/></svg>',
  selisih:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 2.5l6 10.5H2z" stroke-linejoin="round"/><path d="M8 6.8v2.9M8 11.6v.1"/></svg>',
  na:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h8"/></svg>'
};
var LBL = {ok:"Selesai", belum:"Belum", selisih:"Selisih", na:"Tidak ada"};
function chip(st,label,tipText,detail){ return '<span class="chip c-'+st+(detail?' click-chip':'')+'"'+(tipText?' data-tip="'+esc(tipText)+'"':'')+(detail?' data-detail="'+esc(detail)+'" role="button" tabindex="0"':'')+'>'+IC[st]+esc(label||LBL[st])+'</span>'; }

/* ---------- status per sumur ---------- */
function catStatus(w,k){
  if(!w.recon.has_sap) return {st:"na",label:"Tanpa SAP"};
  var c=w.recon[k];
  if(c.status==="ok") return {st:"ok",label:"Selesai",tip:Math.abs(c.diff||0)>0.005?"Selisih "+fmt(c.diff)+" dianggap selesai (pembulatan)":""};
  if(c.status==="na") return {st:"na",label:"Tidak ada"};
  if(c.status==="belum") return {st:"belum",label:"Belum diposting",tip:"Request "+fmt(c.req)+", posting 0.00. Klik untuk rincian"};
  return {st:"selisih",label:"Selisih "+fmt(c.diff),tip:"Request "+fmt(c.req)+" | Posting "+fmt(c.fin)+". Klik untuk rincian"};
}
function otherStatus(w){ var n=w.recon.other.length; return n? {st:"belum",label:n+" baris",tip:"Belum direquest. Total "+fmt(w.recon.other_sum)} : {st:"ok",label:"Tidak ada"}; }
function progressOf(w){
  var items=[w.docs.ledger,w.docs.kke,w.docs.bs19,w.docs.submit,
    catStatus(w,"gc").st!=="belum"&&catStatus(w,"gc").st!=="selisih",
    catStatus(w,"wli").st!=="belum"&&catStatus(w,"wli").st!=="selisih",
    !w.recon.other.length, presented(w)];
  var done=items.filter(Boolean).length; return {done:done,total:items.length,pct:Math.round(done/items.length*100)};
}
function sum(a,f){ return a.reduce(function(s,x){return s+f(x)},0); }

/* ---------- tooltip ---------- */
document.addEventListener("mousemove",function(e){
  var t=e.target.closest&&e.target.closest("[data-tip]");
  if(!t){ tip.hidden=true; return; }
  tip.innerHTML=t.getAttribute("data-tip").replace(/\n/g,"<br>"); tip.hidden=false;
  var x=e.clientX+14, y=e.clientY+14, r=tip.getBoundingClientRect();
  if(x+r.width>innerWidth-8) x=e.clientX-r.width-14; if(y+r.height>innerHeight-8) y=e.clientY-r.height-14;
  tip.style.left=x+"px"; tip.style.top=y+"px";
});

/* ---------- grafik pemakaian budget: bar = actual terhadap budget, garis = 100% budget ---------- */
function usageChart(items,opt){
  opt=opt||{}; var wd=Math.max(640,view.clientWidth-60), lw=opt.labelW||120, vw=250, rh=opt.rowH||34, bh=14, top=26;
  var pw=wd-lw-vw-16, h=top+items.length*rh+8;
  var maxp=Math.max.apply(null,items.map(function(i){return i.a>0?i.b/i.a*100:0}));
  var cap=Math.max(120,Math.min(200,Math.ceil((maxp+8)/20)*20)), X=function(p){return lw+Math.min(p,cap)/cap*pw};
  var s='<svg viewBox="0 0 '+wd+' '+h+'" width="100%" role="img" aria-label="'+esc(opt.label||"Pemakaian budget")+'">';
  for(var t=0;t<=cap;t+=20){ s+='<line x1="'+X(t)+'" x2="'+X(t)+'" y1="'+(top-4)+'" y2="'+(h-6)+'" stroke="var(--grid)"/><text x="'+X(t)+'" y="12" text-anchor="middle">'+t+'%</text>'; }
  s+='<text x="'+(wd-vw+8)+'" y="12">Actual / Budget</text><text x="'+(wd-6)+'" y="12" text-anchor="end">Over / (Under)</text>';
  items.forEach(function(it,i){
    var y=top+i*rh, p=it.a>0?it.b/it.a*100:(it.b>0?cap:0), over=it.b>it.a+0.005, clip=p>cap;
    s+='<g data-tip="'+esc(it.tip)+'"'+(it.click?' style="cursor:pointer" data-go="'+esc(it.click)+'"':'')+'>';
    s+='<rect x="0" y="'+(y-4)+'" width="'+wd+'" height="'+rh+'" fill="transparent"/>';
    s+='<text x="'+(lw-8)+'" y="'+(y+bh-2)+'" text-anchor="end" class="v">'+esc(it.label)+'</text>';
    s+='<rect x="'+lw+'" y="'+y+'" width="'+(X(100)-lw)+'" height="'+bh+'" rx="3" fill="var(--grid)" opacity=".55"/>';
    s+='<rect x="'+lw+'" y="'+y+'" width="'+Math.max(0,X(p)-lw)+'" height="'+bh+'" rx="3" fill="'+(over?"var(--crit)":"var(--s1)")+'"/>';
    if(clip) s+='<text x="'+(X(cap)-4)+'" y="'+(y+bh-3)+'" text-anchor="end" style="fill:#fff">\u25B6</text>';
    s+='<text x="'+(wd-vw+8)+'" y="'+(y+bh-2)+'" class="v">'+fmt(it.b,0)+' / '+fmt(it.a,0)+'  ('+(it.a>0?p.toFixed(0)+"%":"tanpa budget")+')</text>';
    var d=it.b-it.a; s+='<text x="'+(wd-6)+'" y="'+(y+bh-2)+'" text-anchor="end" style="fill:'+(d>0.005?"var(--crit-ink)":"var(--good-ink)")+'">'+(over?"\u25B2 ":"")+fmt(d,0)+'</text>';
    s+='</g>';
  });
  s+='<line x1="'+X(100)+'" x2="'+X(100)+'" y1="'+(top-4)+'" y2="'+(h-6)+'" stroke="var(--ink)" stroke-width="1.5"/>';
  return s+'</svg>';
}
var LEG='<div class="legend"><span><i style="background:var(--s1)"></i>Actual masih dalam budget</span><span><i style="background:var(--crit)"></i>Melebihi budget (\u25B2)</span><span><i style="background:var(--grid)"></i>Ruang budget sampai garis 100%</span><span>Garis hitam = 100% budget</span></div>';

/* ---------- halaman ---------- */

/* ---------- status proses COR (diisi manual, disimpan di browser + bisa disalin ke manual_status.csv) ---------- */
var STEPS=["Creation","Submit to SKK Migas","Meeting with SKK Migas","Approval Status"];
var WAITL=["To be prepared","Waiting for Submission","Waiting for Meeting","Waiting for Approval"];
var STAGES=WAITL.concat(["Approved (semua Done)"]);   /* posisi sumur saat ini = langkah pertama yang belum Done */
var PKEY="cor-proses";
function prAll(){ try{ return JSON.parse(localStorage.getItem(PKEY)||"{}"); }catch(e){ return {}; } }
function prSave(o){ try{ localStorage.setItem(PKEY,JSON.stringify(o)); }catch(e){} }
/* format lama (7 tahap bertanggal) dikonversi: Creation Done, Submit, Meeting Done, Approved -> langkah 1-4 Done */
function pw(w){ var o=prAll()[w.well]||{}, steps=o.steps;
  if(!steps){ steps=[{},{},{},{}]; var d=o.dates||{}; [0,2,4,6].forEach(function(oi,i){ if(d[oi]) steps[i]={done:true,date:d[oi]}; }); }
  return {steps:steps.map(function(x){return {done:!!(x&&x.done),date:(x&&x.date)||""}}),notes:o.notes||[],log:o.log||[],ncr:o.ncr||{}}; }
function pset(well,fn){ var o=prAll(), c=pw({well:well}); fn(c); o[well]={steps:c.steps,notes:c.notes,log:c.log,ncr:c.ncr}; prSave(o); }
function plog(c,t){ c.log.push({ts:new Date().toISOString(),text:t}); }
function today(){ var d=new Date(); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }
function dayDiff(a,b){ return Math.round((new Date(b+"T00:00:00")-new Date(a+"T00:00:00"))/864e5); }
function stIdx(w){ var s=pw(w).steps; for(var i=0;i<4;i++) if(!s[i].done) return i; return 4; }
function lastDone(w){ var s=pw(w).steps, r=null; s.forEach(function(x){ if(x.done&&x.date) r=x.date; }); return r; }
function stAge(w){ var d=lastDone(w); if(!d||stIdx(w)>=4) return ""; var n=dayDiff(d,today()); return isNaN(n)?"":n; }
function presented(w){ return pw(w).steps[2].done; }
function stChip(w){ var i=stIdx(w), a=stAge(w); if(i>=4) return chip("ok","Approved","Semua langkah Done");
  return chip(i===0?"na":"belum",WAITL[i],a===""?"":"Menunggu "+a+" hari sejak langkah sebelumnya Done"); }
function openItems(w){ return pw(w).notes.filter(function(n){return n.type==="tl"&&!n.done}).length; }
function durs(w){ var s=pw(w).steps, prev=null, first=null;
  return s.map(function(x){ var o={done:x.done,date:x.date,step:null,cum:null};
    if(x.done&&x.date){ if(prev) o.step=dayDiff(prev,x.date); if(first) o.cum=dayDiff(first,x.date); else first=x.date; prev=x.date; } return o; }); }
function prosesCard(w){
  var p=pw(w), D2=durs(w), cur=stIdx(w);
  var h='<div class="card" style="margin-bottom:16px"><div class="row" style="margin:0 0 8px"><h3 style="margin:0">Proses COR</h3><span style="flex:1"></span>'+stChip(w)+'</div><p class="sub" style="margin:0 0 8px">Pilih status tiap langkah. Saat dipilih Done, tanggal terisi hari ini dan bisa diubah. Durasi dihitung otomatis antar langkah Done.</p><div class="tablewrap"><table class="mini"><thead><tr><th>#</th><th class="l">Langkah</th><th class="l">Status</th><th class="l">Tanggal Done</th><th>Durasi dari langkah sebelumnya</th><th>Kumulatif dari langkah pertama</th></tr></thead><tbody>';
  STEPS.forEach(function(x,i){ var d=D2[i], st=p.steps[i];
    h+='<tr><td>'+(i+1)+'</td><td class="l"><b>'+x+'</b></td><td class="l"><select class="stsel" data-pstat="'+esc(w.well)+'|'+i+'" aria-label="Status '+x+'"><option value="wait"'+(st.done?"":" selected")+'>'+WAITL[i]+'</option><option value="done"'+(st.done?" selected":"")+'>Done</option></select></td><td class="l"><input type="date" class="dt" data-pdate="'+esc(w.well)+'|'+i+'" value="'+st.date+'"'+(st.done?"":" disabled")+' aria-label="Tanggal '+x+' Done"></td><td>'+(d.step==null?"-":d.step+" hari")+'</td><td>'+(d.cum==null?"-":d.cum+" hari")+'</td></tr>'; });
  h+='</tbody></table></div>'+(cur<4&&stAge(w)!==""?'<p class="sub" style="margin:8px 0 0">Sudah '+stAge(w)+' hari sejak langkah sebelumnya Done (sekarang: <b>'+WAITL[cur]+'</b>).</p>':'')+'</div>';
  return h;
}
function notesCard(w){
  var p=pw(w), ns=p.notes.slice().sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:b.id-a.id});
  var h='<div class="card" style="margin-bottom:16px"><h3>Catatan meeting dan tindak lanjut</h3><div class="notef"><label>Tanggal<input type="date" id="nt-date" value="'+today()+'"></label><label>Jenis<select id="nt-type"><option value="cat">Catatan meeting</option><option value="tl">Tindak lanjut</option></select></label><label>PIC (opsional)<input type="text" id="nt-pic" placeholder="mis. SKK reviewer / saya"></label><label class="wide">Isi<textarea id="nt-text" rows="2" placeholder="Tulis catatan atau tindak lanjut..."></textarea></label><button class="btn" type="button" data-addnote="'+esc(w.well)+'">Tambah</button></div>';
  if(!ns.length) return h+'<p class="sub">Belum ada catatan.</p></div>';
  h+='<div class="tablewrap"><table class="mini"><thead><tr><th class="l">Tanggal</th><th class="l">Jenis</th><th class="l">Isi</th><th class="l">PIC</th><th class="l">Status</th><th></th></tr></thead><tbody>';
  ns.forEach(function(n){ var tl=n.type==="tl";
    h+='<tr class="'+(tl&&n.done?"minor":"")+'"><td class="l">'+esc(n.date)+'</td><td class="l">'+(tl?"Tindak lanjut":"Catatan meeting")+'</td><td class="l just">'+esc(n.text).replace(/\n/g,"<br>")+'</td><td class="l">'+esc(n.pic||"")+'</td><td class="l">'+(tl?'<label class="ck"><input type="checkbox" data-notedone="'+esc(w.well)+'|'+n.id+'"'+(n.done?" checked":"")+'> '+(n.done?"Selesai":"Terbuka")+'</label>':"")+'</td><td><button class="btn" type="button" data-notedel="'+esc(w.well)+'|'+n.id+'" aria-label="Hapus catatan">Hapus</button></td></tr>'; });
  return h+'</tbody></table></div></div>';
}
function addNote(well){
  var t=$("#nt-text").value.trim(); if(!t){ $("#nt-text").focus(); return; }
  pset(well,function(c){ c.notes.push({id:Date.now(),date:$("#nt-date").value||today(),type:$("#nt-type").value,text:t,pic:$("#nt-pic").value.trim(),done:false}); plog(c,(($("#nt-type").value==="tl")?"Tindak lanjut":"Catatan meeting")+" ditambahkan: "+t.slice(0,80)); }); render(); }
function editNote(key,act){
  var p=key.split("|");
  pset(p[0],function(c){ var nn=c.notes.filter(function(n){return String(n.id)===p[1]})[0]; if(act==="del") { c.notes=c.notes.filter(function(n){return String(n.id)!==p[1]}); if(nn) plog(c,"Catatan dihapus: "+nn.text.slice(0,60)); } else if(nn){ nn.done=!nn.done; plog(c,"Tindak lanjut "+(nn.done?"selesai":"dibuka lagi")+": "+nn.text.slice(0,60)); } }); render(); }
function backupOut(){
  var b=new Blob([JSON.stringify({app:"cor-proses",saved:today(),data:prAll()},null,1)],{type:"application/json"}), a=document.createElement("a");
  a.href=URL.createObjectURL(b); a.download="cadangan_proses_COR_"+today()+".json"; document.body.appendChild(a); a.click(); a.remove(); }
function historyCard(w){
  var l=pw(w).log.slice().reverse();
  var h='<details class="card hist" style="margin-bottom:16px"><summary><h3 style="display:inline">Riwayat perubahan</h3> <span class="sub" style="margin:0">'+l.length+' catatan</span></summary>';
  if(!l.length) return h+'<p class="sub">Belum ada perubahan tercatat. Perubahan status, tanggal, catatan, dan keputusan NCR akan muncul di sini.</p></details>';
  h+='<div class="tablewrap"><table class="mini"><thead><tr><th class="l">Waktu</th><th class="l">Perubahan</th></tr></thead><tbody>';
  l.slice(0,60).forEach(function(x){ var d=new Date(x.ts), t=isNaN(d)?x.ts:d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)+" "+("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2); h+='<tr><td class="l">'+esc(t)+'</td><td class="l just">'+esc(x.text)+'</td></tr>'; });
  return h+'</tbody></table></div></div>';
}
function pageQC(){
  var has=W.some(function(w){return w.qc});
  var h='<h2>Cek data</h2><p class="sub">Pemeriksaan otomatis ledger, KKE, BS-19, WBS, AFE, pembulatan SP, dan rekonsiliasi SAP. Data dicek ulang setiap <code>data.js</code> diperbarui.</p>';
  if(!has) return h+'<div class="card">Data cek belum ada. Minta data.js dibuat ulang lengkap dengan cek.</div>';
  var ids=[], lab={}; W[0].qc.checks.forEach(function(c){ ids.push(c.id); lab[c.id]=c.label; });
  var nf=sum(W,function(w){return w.qc?w.qc.fail:0}), nw=sum(W,function(w){return w.qc?w.qc.warn:0}), clean=W.filter(function(w){return w.qc&&!w.qc.fail&&!w.qc.warn}).length;
  h+='<div class="grid kpis">'+kpi("Sumur lolos semua cek",clean+" dari "+W.length,"")+kpi("Cek gagal",'<span class="'+(nf?"neg":"pos")+'">'+nf+'</span>',nf?"perlu diperbaiki sebelum submit":"tidak ada")+kpi("Perlu perhatian",nw,"belum gagal, tapi cek dulu")+'</div>';
  var allok=(nf+nw)===0;
  h+=(allok?'<details class="card qcall"><summary>Semua '+ids.length+' cek lulus untuk '+W.length+' sumur. Klik untuk lihat rincian.</summary>':'<div class="card">')+'<div class="tablewrap"><table><thead><tr><th>Sumur</th>'+ids.map(function(i){return '<th>'+esc(lab[i])+'</th>'}).join("")+'</tr></thead><tbody>';
  W.forEach(function(w){ h+='<tr><td><b>'+w.well+'</b></td>'+(w.qc?w.qc.checks.map(function(c){
      var st=c.status==="ok"?"ok":c.status==="gagal"?"selisih":c.status==="perhatian"?"belum":"na", lb=c.status==="ok"?"Lulus":c.status==="gagal"?"Gagal":c.status==="perhatian"?"Perhatian":"-";
      return '<td>'+chip(st,lb,c.detail,w.well+"|qc|"+c.id)+'</td>'; }).join(""):ids.map(function(){return '<td>-</td>'}).join(""))+'</tr>'; });
  h+='</tbody></table></div><p class="sub" style="margin:8px 0 0">Klik chip untuk melihat penjelasannya.</p>'+(allok?'</details>':'</div>');
  var bad=[]; W.forEach(function(w){ if(w.qc) w.qc.checks.forEach(function(c){ if(c.status==="gagal"||c.status==="perhatian") bad.push([w.well,c]); }); });
  if(bad.length){ h+='<div class="card" style="margin-top:16px"><h3>Yang perlu dicek</h3><div class="tablewrap"><table class="mini"><thead><tr><th class="l">Sumur</th><th class="l">Cek</th><th class="l">Status</th><th class="l">Penjelasan</th></tr></thead><tbody>';
    bad.forEach(function(x){ h+='<tr><td class="l"><b>'+x[0]+'</b></td><td class="l">'+esc(x[1].label)+'</td><td class="l">'+chip(x[1].status==="gagal"?"selisih":"belum",x[1].status==="gagal"?"Gagal":"Perhatian")+'</td><td class="l just">'+esc(x[1].detail)+'</td></tr>'; }); h+='</tbody></table></div></div>'; }
  return h;
}
function procChart(){
  var rows=W.map(function(w){ var d=durs(w), seg=[]; d.forEach(function(x,i){ if(x.step!=null) seg.push({i:i,v:x.step}); });
    var wait=stAge(w); return {w:w.well,seg:seg,wait:wait===""?0:wait,tot:sum(seg,function(s){return s.v})+(wait===""?0:wait)}; }).filter(function(r){return r.tot>0});
  var h='<div class="card" style="margin-bottom:16px"><h3>Lama proses per sumur (hari)</h3>';
  if(!rows.length) return h+'<p class="sub">Belum ada tanggal yang cukup untuk dihitung. Isi tanggal Done di Detail sumur.</p></div>';
  var mx=Math.max.apply(null,rows.map(function(r){return r.tot}));
  var names=["Creation \u2192 Submit","Submit \u2192 Meeting","Meeting \u2192 Approval"];
  h+='<div class="legend2"><span><i class="sw s1"></i>'+names[0]+'</span><span><i class="sw s2"></i>'+names[1]+'</span><span><i class="sw s3"></i>'+names[2]+'</span><span><i class="sw sw0"></i>Sedang menunggu (sampai hari ini)</span></div>';
  h+='<div class="pc">'+rows.map(function(r){
    var bars=r.seg.map(function(s){ return '<i class="seg s'+s.i+'" style="width:'+(s.v/mx*100)+'%" data-tip="'+esc("<b>"+r.w+"</b>\n"+names[s.i-1]+": "+s.v+" hari")+'"></i>'; }).join("")+(r.wait?'<i class="seg sw0" style="width:'+(r.wait/mx*100)+'%" data-tip="'+esc("<b>"+r.w+"</b>\nMenunggu: "+r.wait+" hari")+'"></i>':'');
    return '<div class="pcr"><span class="pcn">'+r.w+'</span><span class="pcb">'+bars+'</span><span class="pct">'+r.tot+' hari</span></div>'; }).join("")+'</div>';
  return h+'<p class="sub" style="margin:8px 0 0">Tiap segmen adalah lama antar langkah yang sudah Done. Segmen abu-abu adalah waktu menunggu sejak langkah terakhir Done sampai hari ini.</p></div>';
}
var KS={tmpl:null,leds:[],res:[],busy:false,err:""};
function dl(blob,name){ var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); setTimeout(function(){a.remove();URL.revokeObjectURL(a.href)},500); }
function pageKKE(){
  var h='<h2>Buat KKE otomatis</h2><p class="sub">Isi Anggaran dan Realisasi per Line, No AFE, dan nama sumur di KKE dari ledger. Semua diproses di browser ini, file tidak diunggah ke mana pun. Format dan rumus template tidak berubah.</p>';
  if(typeof JSZip==="undefined"||!window.KKE) return h+'<div class="card">Pustaka pembuat KKE belum termuat. Refresh halaman dengan Ctrl+Shift+R.</div>';
  h+='<div class="explain"><b>Yang diisi otomatis:</b> No AFE (B10), nama sumur (B11), Anggaran (kolom D, dari budget final BS-19) dan Realisasi (kolom E, jumlah per Line di ledger), hari bor dan komplesi, TD, rig (dari sheet BS19-PHM), serta Keterangan per Line (kolom O, dari kolom Explanation BS19-PHM). <b>Yang tidak diisi:</b> narasi H14 (persetujuan AFE, realisasi pekerjaan, hasil, PPP), hari moving/geologi di luar yang ada di BS19-PHM, tanda tangan, dan sheet tersembunyi. Bagian ini masih milik sumur template, jadi wajib kamu ganti sebelum submit.</div>';
  h+='<div class="card" style="margin-top:16px"><div class="kkef"><div><label for="kk-t"><b>1. Template KKE</b> (satu KKE sumur lain yang sudah jadi)</label><input type="file" id="kk-t" accept=".xlsx"><div class="sub" style="margin:4px 0 0">'+(KS.tmpl?esc(KS.tmpl.name):"Belum dipilih")+'</div></div>'+
   '<div><label for="kk-l"><b>2. Ledger sumur baru</b> (boleh banyak file)</label><input type="file" id="kk-l" accept=".xlsx" multiple><div class="sub" style="margin:4px 0 0">'+(KS.leds.length?KS.leds.map(function(f){return esc(f.name)}).join("<br>"):"Belum dipilih")+'</div></div></div>'+
   '<p class="sub">Nama file ledger harus berbentuk <code>No AFE_Sumur.xlsx</code>, contoh <code>23-190-263-OO_TN-AA653.xlsx</code>.</p>'+
   '<div class="actions"><button class="btn" type="button" data-kkemake="1"'+((KS.tmpl&&KS.leds.length&&!KS.busy)?"":" disabled")+'>'+(KS.busy?"Memproses...":"Buat KKE")+'</button>'+(KS.res.filter(function(r){return r.blob}).length>1?'<button class="btn" type="button" data-kkezip="1">Unduh semua (ZIP)</button>':'')+'</div>'+(KS.err?'<p class="neg">'+KS.err+'</p>':'')+'</div>';
  if(KS.res.length){
    h+='<div class="card" style="margin-top:16px"><h3>Hasil</h3><div class="tablewrap"><table class="mini"><thead><tr><th class="l">Sumur</th><th class="l">AFE</th><th>Anggaran KKE</th><th>Budget final BS-19</th><th>Realisasi KKE</th><th>Total ledger</th><th class="l">Hari bor / komp.</th><th>TD aktual (m)</th><th class="l">Rig</th><th class="l">Cek</th><th class="l">File</th></tr></thead><tbody>';
    KS.res.forEach(function(r,i){
      if(r.error){ h+='<tr><td class="l" colspan="9"><b>'+esc(r.file)+'</b></td><td class="l" colspan="2"><span class="chip c-selisih">'+IC.selisih+'Gagal</span> '+r.error+'</td></tr>'; return; }
      var okD=!r.hasBS||Math.abs(r.sumD-r.bsBudget)<=0.05, okE=Math.abs(r.sumE-r.ledgerTotal)<=0.01, ok=okD&&okE&&!r.miss.length&&!r.warn.length;
      h+='<tr><td class="l"><b>'+esc(r.well)+'</b></td><td class="l">'+esc(r.afe)+'</td><td class="'+(okD?"":"neg")+'">'+fmt(r.sumD)+'</td><td>'+fmt(r.bsBudget)+'</td><td class="'+(okE?"":"neg")+'">'+fmt(r.sumE)+'</td><td>'+fmt(r.ledgerTotal)+'</td><td class="l">'+(r.info&&r.info.bor?(r.info.bor[1]+" / "+r.info.komp[1]):"-")+'</td><td>'+(r.info&&r.info.td?fmt(r.info.td[1]):"-")+'</td><td class="l">'+(r.info&&r.info.rig?esc(String(r.info.rig[1])):"-")+'</td><td class="l">'+chip(ok?"ok":"selisih",ok?"Cocok":"Periksa")+'</td><td class="l"><button class="btn" type="button" data-kkedl="'+i+'">Unduh</button></td></tr>';
      var n=[]; r.miss.forEach(function(m){ n.push("Line "+m.line+" ada di ledger"+(m.budget?" (budget "+fmt(m.budget)+")":" ("+fmt(m.v)+")")+" tetapi tidak ada barisnya di template KKE, sehingga tidak ikut terisi."); }); r.warn.forEach(function(x){ n.push(x); });
      if(!okD) n.push("Total anggaran KKE berbeda dari total budget final BS-19."); if(!okE) n.push("Total realisasi KKE berbeda dari total ledger.");
      if(n.length) h+='<tr><td class="l" colspan="11"><ul class="kkew">'+n.map(function(x){return '<li>'+x+'</li>'}).join("")+'</ul></td></tr>';
    });
    h+='</tbody></table></div><p class="sub" style="margin:8px 0 0">Cocok berarti total anggaran sama dengan BS-19, total realisasi sama dengan ledger, dan tidak ada Line yang tertinggal. Setelah dibuka di Excel, periksa narasi dan sheet lain sebelum submit.</p></div>';
  }
  return h;
}
async function kkeRun(){
  KS.busy=true; KS.err=""; KS.res=[]; render();
  try{
    var tb=await KS.tmpl.arrayBuffer();
    for(var i=0;i<KS.leds.length;i++){ var f=KS.leds[i];
      try{ var r=await KKE.make(tb,await f.arrayBuffer(),f.name); KS.res.push(r); }
      catch(e){ KS.res.push({error:esc(e.message||String(e)),file:f.name}); }
      render(); }
  }catch(e){ KS.err=esc(e.message||String(e)); }
  KS.busy=false; render();
}
function pageProses(){
  var h='<h2>Proses COR</h2><p class="sub">Tanggal tiap langkah sampai closing dengan SKK Migas, dan lama waktu antar langkah. Ubah status dan tanggal di halaman Detail sumur (klik baris sumur).</p>';
  h+=procChart();
  var avg=[]; for(var i=1;i<4;i++){ var v=[]; W.forEach(function(w){ var s=durs(w)[i].step; if(s!=null) v.push(s); }); avg.push(v); }
  h+='<div class="card" style="margin-bottom:16px"><h3>Rata-rata durasi antar langkah</h3><div class="tablewrap"><table class="mini"><thead><tr><th class="l">Perpindahan</th><th>Jumlah sumur</th><th>Rata-rata</th><th>Tercepat</th><th>Terlama</th></tr></thead><tbody>';
  avg.forEach(function(v,i){ h+='<tr><td class="l">'+STEPS[i]+' Done &rarr; '+STEPS[i+1]+' Done</td><td>'+v.length+'</td><td>'+(v.length?Math.round(sum(v,function(x){return x})/v.length)+" hari":"-")+'</td><td>'+(v.length?Math.min.apply(null,v)+" hari":"-")+'</td><td>'+(v.length?Math.max.apply(null,v)+" hari":"-")+'</td></tr>'; });
  h+='</tbody></table></div><p class="sub" style="margin:8px 0 0">Dihitung hanya untuk sumur yang kedua langkahnya sudah Done dan bertanggal.</p></div>';
  h+='<div class="card"><div class="row" style="margin:0 0 8px"><h3 style="margin:0">Linimasa per sumur</h3><span style="flex:1"></span><button class="btn" type="button" data-backup="1">Ekspor cadangan</button><button class="btn" type="button" data-restore="1">Impor cadangan</button></div><div class="tablewrap"><table><thead><tr><th>Sumur</th>'+STEPS.map(function(x){return '<th>'+x+'</th>'}).join("")+'<th>Status sekarang</th><th>Total hari</th><th>Tindak lanjut terbuka</th></tr></thead><tbody>';
  W.forEach(function(w){ var d=durs(w), dn=d.filter(function(x){return x.done&&x.date});
    var tot=dn.length>1?dayDiff(dn[0].date,dn[dn.length-1].date):null;
    h+='<tr class="click" data-go="'+esc(w.well)+'"><td><b>'+w.well+'</b></td>'+d.map(function(x,i){ return '<td>'+(x.done?(x.date||"Done")+(x.step!=null?'<div class="sub" style="margin:2px 0 0">+'+x.step+' hari</div>':''):'<span class="muted">'+WAITL[i]+'</span>')+'</td>'; }).join("")+'<td>'+stChip(w)+'</td><td>'+(tot==null?"-":tot+" hari")+'</td><td>'+(openItems(w)||"-")+'</td></tr>'; });
  h+='</tbody></table></div><p class="sub" style="margin:8px 0 0">Data proses tersimpan di browser ini. Pakai Ekspor cadangan untuk menyimpannya sebagai file, dan Impor cadangan untuk memulihkannya di browser atau perangkat lain.</p></div>';
  return h;
}
function pipeline(){
  var cnt=STAGES.map(function(x,i){return W.filter(function(w){return stIdx(w)===i}).length});
  var h='<div class="card" style="margin-bottom:16px"><div class="row" style="margin:0 0 10px"><h3 style="margin:0">Status proses COR</h3><span style="flex:1"></span>'+(state.stage!==""?'<button class="btn" type="button" data-stage="">Tampilkan semua</button>':'')+'</div><div class="pipe">';
  STAGES.forEach(function(x,i){ h+='<button type="button" class="pstep'+(state.stage===String(i)?" on":"")+(i===4?" fin":"")+'" data-stage="'+i+'" aria-pressed="'+(state.stage===String(i))+'"><span class="pn">'+(i<4?"Langkah "+(i+1)+": "+STEPS[i]:"Selesai")+'</span><span class="pc">'+cnt[i]+'</span><span class="pl">'+x+'</span></button>'; });
  h+='</div><p class="sub" style="margin:10px 0 0">Posisi sumur = langkah pertama yang belum Done. Ubah di halaman Detail sumur atau tab Proses COR.</p></div>';
  return h;
}
var FLT=[["","Semua sumur"],["over","Melebihi budget total"],["recon","Recoding GC/WLI belum sesuai"],["sp","Ada SP lain belum direquest"],["ncr","Ada potential NCR belum diputuskan"],["tl","Ada tindak lanjut terbuka"],["qc","Cek data perlu dilihat"]];
function rowFlags(w){ var f=[];
  if(w.actual>w.budget+0.005) f.push("over");
  if(["gc","wli"].some(function(k){var q=catStatus(w,k).st;return q==="belum"||q==="selisih"})) f.push("recon");
  if(w.recon.other.length) f.push("sp");
  if(w.ncr&&w.ncr.items.some(function(i){return i.counted&&!ncrOf(w,i.line)})) f.push("ncr");
  if(openItems(w)) f.push("tl");
  if(w.qc&&(w.qc.fail||w.qc.warn)) f.push("qc");
  return f.join(" "); }
function applyFilter(){
  var rows=document.querySelectorAll("table.sum tbody tr"); if(!rows.length) return; var q=(state.q||"").toLowerCase().trim(), f=state.flt||"", n=0;
  rows.forEach(function(r){ var ok=(!q||r.getAttribute("data-s").indexOf(q)>=0)&&(!f||(" "+r.getAttribute("data-f")+" ").indexOf(" "+f+" ")>=0); r.hidden=!ok; if(ok) n++; });
  var c=$("#fcount"); if(c) c.textContent="Menampilkan "+n+" dari "+rows.length; }
function todoPanel(){
  var it=[];
  var rc=W.filter(function(w){return ["gc","wli"].some(function(k){var q=catStatus(w,k).st;return q==="belum"||q==="selisih"})});
  if(rc.length) it.push([rc.length,"Recoding belum sesuai di SAP","General Cost atau WLI: "+rc.map(function(w){return w.well}).join(", "),"finance"]);
  var sp=W.filter(function(w){return w.recon.other.length});
  if(sp.length) it.push([sp.length,"Sumur dengan SP lain yang belum direquest","Total "+sum(sp,function(w){return w.recon.other.length})+" baris, perlu direquest ke finance","recon"]);
  var ov=W.filter(function(w){return w.actual>w.budget+0.005});
  if(ov.length) it.push([ov.length,"Sumur melebihi budget total",ov.map(function(w){return w.well}).join(", "),"ringkasan"]);
  var nu=0, nv=0; W.forEach(function(w){ if(w.ncr) w.ncr.items.forEach(function(i){ if(i.counted&&!ncrOf(w,i.line)){ nu++; nv+=i.over; } }); });
  if(nu) it.push([nu,"Potential NCR belum diputuskan","Total USD "+fmt(nv)+" belum ditandai diajukan, diterima, atau ditolak","ncr"]);
  var tl=sum(W,function(w){return openItems(w)});
  if(tl) it.push([tl,"Tindak lanjut meeting masih terbuka","Lihat di Detail sumur atau tab Proses COR","proses"]);
  var q=sum(W,function(w){return w.qc?w.qc.fail+w.qc.warn:0});
  if(q) it.push([q,"Cek data perlu dilihat","Ada cek gagal atau perlu perhatian","qc"]);
  var wt=null; W.forEach(function(w){ var a=stAge(w); if(a!==""&&(!wt||a>wt.a)) wt={w:w.well,a:a,s:WAITL[stIdx(w)]}; });
  if(wt) it.push([wt.a,"Hari menunggu terlama","<b>"+wt.w+"</b> sudah "+wt.a+" hari di tahap "+wt.s,"proses"]);
  var h='<div class="card" style="margin-bottom:16px"><h3>Perlu tindakan</h3>';
  if(!it.length) return h+'<p class="sub">Tidak ada yang tertunda.</p></div>';
  return h+'<ul class="todo">'+it.map(function(x){ return '<li><button type="button" data-tab="'+x[3]+'"><span class="n">'+x[0]+'</span><span class="t"><b>'+x[1]+'</b><small>'+x[2]+'</small></span><span aria-hidden="true">&rsaquo;</span></button></li>'; }).join("")+'</ul></div>';
}
function pageRingkasan(){
  var tb=sum(W,function(w){return w.budget}), ta=sum(W,function(w){return w.actual}), ov=ta-tb;
  var nOver=W.filter(function(w){return w.actual>w.budget+0.005}).length;
  var open=W.filter(function(w){return ["gc","wli"].some(function(k){var s=catStatus(w,k).st;return s==="belum"||s==="selisih"}) }).length;
  var avg=Math.round(sum(W,function(w){return progressOf(w).pct})/W.length);
  var h='<h2>Ringkasan</h2><p class="sub">Status COR '+W.length+' sumur: budget final (evaluasi SKK Migas) dibanding actual ledger.</p>';
  h+='<div class="grid kpis">'+
   kpi("Total budget final",fmt(tb,0),W.length+" sumur")+
   kpi("Total actual",fmt(ta,0),pct(ta,tb).toFixed(1)+"% dari budget")+
   kpi("Over / (Under)",'<span class="'+cls(ov)+'">'+fmt(ov,0)+'</span>',nOver+" sumur melebihi budget")+
   kpi("Recoding belum beres",open+" sumur","General Cost atau WLI belum sesuai di SAP")+
   kpi("Progress dokumen",avg+"%","rata-rata 8 langkah per sumur")+'</div>';
  h+=todoPanel()+pipeline();
  h+='<div class="card"><div class="row" style="margin:0 0 10px"><h3 style="margin:0">Tabel sumur</h3><span style="flex:1"></span><label for="q" class="sub" style="margin:0">Cari</label><input type="search" id="q" placeholder="nama sumur atau AFE" value="'+esc(state.q||"")+'" style="min-width:170px"><label for="flt" class="sub" style="margin:0">Tampilkan</label><select id="flt">'+FLT.map(function(o){return '<option value="'+o[0]+'"'+((state.flt||"")===o[0]?" selected":"")+'>'+o[1]+'</option>'}).join("")+'</select><span id="fcount" class="sub" style="margin:0"></span></div><div class="tablewrap"><table class="sum"><thead><tr><th>Sumur</th><th class="l">Status COR</th><th>AFE</th><th>Budget final</th><th>Actual</th><th>Over / (Under)</th><th class="l">Pemakaian budget</th><th class="l">Recoding GC</th><th class="l">Recoding WLI</th><th class="l">SP lain</th></tr></thead><tbody>';
  W.filter(function(w){return state.stage===""||String(stIdx(w))===state.stage}).forEach(function(w){ var o=w.actual-w.budget,p=pct(w.actual,w.budget), g=catStatus(w,"gc"), l=catStatus(w,"wli"), x=otherStatus(w);
    h+='<tr class="click" data-go="'+esc(w.well)+'" data-s="'+esc((w.well+' '+w.afe).toLowerCase())+'" data-f="'+rowFlags(w)+'"><td><b>'+w.well+'</b></td><td class="l">'+stChip(w)+(stAge(w)!==""?'<div class="sub" style="margin:2px 0 0">'+stAge(w)+' hari</div>':'')+'</td><td>'+w.afe+'</td><td>'+fmt(w.budget)+'</td><td>'+fmt(w.actual)+'</td><td class="'+cls(o)+'">'+fmt(o)+'</td>'+
      '<td class="l"><div class="progress"><div class="bar'+(p>100?" over":"")+'" style="flex:1"><b style="width:'+Math.min(100,p)+'%"></b></div><span>'+p.toFixed(0)+'%</span></div></td>'+
      '<td class="l">'+chip(g.st,g.label,g.tip,w.well+"|gc")+'</td><td class="l">'+chip(l.st,l.label,l.tip,w.well+"|wli")+'</td><td class="l">'+chip(x.st,x.label,x.tip,w.well+"|other")+'</td></tr>'; });
  h+='</tbody><tfoot><tr><td>Total</td><td></td><td></td><td>'+fmt(tb)+'</td><td>'+fmt(ta)+'</td><td class="'+cls(ov)+'">'+fmt(ov)+'</td><td></td><td></td><td></td><td></td></tr></tfoot></table></div></div>';
  return h;
}
function kpi(l,v,n){ return '<div class="card kpi"><div class="lbl">'+l+'</div><div class="val">'+v+'</div><div class="note">'+n+'</div></div>'; }

function pageDetail(){
  var w=W.filter(function(x){return x.well===state.well})[0]||W[0], o=w.actual-w.budget;
  var h='<h2>Detail sumur</h2><div class="row"><label for="sel">Sumur</label><select id="sel">'+W.map(function(x){return '<option'+(x.well===w.well?' selected':'')+'>'+x.well+'</option>'}).join("")+'</select><span class="sub" style="margin:0">AFE '+w.afe+'</span></div>';
  h+='<div class="grid kpis">'+kpi("Budget final",fmt(w.budget),"")+kpi("Actual",fmt(w.actual),pct(w.actual,w.budget).toFixed(1)+"% dari budget")+kpi("Over / (Under)",'<span class="'+cls(o)+'">'+fmt(o)+'</span>',o>0?"melebihi budget":"di bawah budget")+kpi("Progress dokumen",progressOf(w).pct+"%",progressOf(w).done+" dari "+progressOf(w).total+" langkah")+'</div>';
  var ls=w.lines.filter(function(l){return Math.abs(l.budget)>0.005||Math.abs(l.actual)>0.005});
  var items=ls.map(function(l){var d=l.actual-l.budget;return {label:"Line "+l.line+" "+(l.desc.length>22?l.desc.slice(0,21)+"\u2026":l.desc),a:l.budget,b:l.actual,
    tip:"<b>Line "+l.line+" - "+esc(l.desc)+"</b><div class='r'><span>Budget</span><span>"+fmt(l.budget)+"</span></div><div class='r'><span>Actual</span><span>"+fmt(l.actual)+"</span></div><div class='r'><span>Over/(Under)</span><span>"+fmt(d)+"</span></div>"}});
  h+=prosesCard(w)+notesCard(w)+historyCard(w);
  h+='<div class="card" style="margin-bottom:16px"><h3>Pemakaian budget per Line</h3>'+LEG+usageChart(items,{rowH:30,labelW:210,label:"Pemakaian budget per Line"})+'</div>';
  h+='<div class="card"><h3>Rincian per Line</h3><div class="tablewrap"><table><thead><tr><th>Line</th><th class="l">Deskripsi</th><th>Budget</th><th>Actual</th><th>Over / (Under)</th><th>%</th></tr></thead><tbody>';
  ls.forEach(function(l){var d=l.actual-l.budget; h+='<tr><td>'+l.line+'</td><td class="l">'+esc(l.desc)+'</td><td>'+fmt(l.budget)+'</td><td>'+fmt(l.actual)+'</td><td class="'+cls(d)+'">'+fmt(d)+'</td><td>'+(l.budget?pct(l.actual,l.budget).toFixed(0)+"%":"-")+'</td></tr>';});
  h+='</tbody><tfoot><tr><td></td><td class="l">Total</td><td>'+fmt(w.budget)+'</td><td>'+fmt(w.actual)+'</td><td class="'+cls(o)+'">'+fmt(o)+'</td><td>'+pct(w.actual,w.budget).toFixed(0)+'%</td></tr></tfoot></table></div></div>';
  return h;
}

function pageRecon(){
  var h='<h2>Rekonsiliasi ledger vs SAP</h2><p class="sub">Bottom line ledger (sama dengan KKE dan BS-19) dibanding total ledger SAP finance.</p>';
  h+='<div class="explain"><b>Cara baca:</b> Selisih = SP lain belum direquest + General Cost (request &minus; posting) + WLI (request &minus; posting) + sisa. Kolom <b>Sisa</b> harus 0.00; kalau tidak, ada selisih yang belum bisa dijelaskan.</div>';
  h+='<div class="card"><div class="tablewrap"><table><thead><tr><th>Sumur</th><th>Ledger</th><th>SAP</th><th>Selisih</th><th>SP lain belum direquest</th><th>GC (req &minus; posting)</th><th>WLI (req &minus; posting)</th><th>Sisa</th></tr></thead><tbody>';
  var T=[0,0,0,0,0,0,0];
  W.forEach(function(w){ var r=w.recon; if(!r.has_sap){ h+='<tr><td><b>'+w.well+'</b></td><td>'+fmt(r.ledger)+'</td><td colspan="6" class="l">Ledger SAP belum tersedia</td></tr>'; return; }
    var g=r.gc.req-r.gc.fin, l=r.wli.req-r.wli.fin, v=[r.ledger,r.sap,r.diff,r.other_sum,g,l,r.resid]; v.forEach(function(x,i){T[i]+=x});
    h+='<tr><td><b>'+w.well+'</b></td>'+v.map(function(x,i){ var c=(i===6&&Math.abs(x)>0.005)?' class="neg"':(i===2||i>=3)&&Math.abs(x)>0.005&&i!==6?'':''; return '<td'+c+'>'+(i===6&&Math.abs(x)<0.005?'<span class="ok-text">0.00</span>':fmt(x))+'</td>'; }).join("")+'</tr>'; });
  h+='</tbody><tfoot><tr><td>Total</td>'+T.map(function(x){return '<td>'+fmt(x)+'</td>'}).join("")+'</tr></tfoot></table></div></div>';
  h+='<div class="card" style="margin-top:16px"><h3>Rincian per sumur</h3>';
  W.forEach(function(w){ var r=w.recon; if(!r.other.length&&!r.posted_manual.length) return;
    var parts=[]; if(r.other.length) parts.push(r.other.length+' baris SP lain, total '+fmt(r.other_sum)); if(r.posted_manual.length) parts.push(r.posted_manual.length+' baris manual sudah diposting');
    h+='<details><summary>'+w.well+' &middot; '+parts.join(' &middot; ')+'</summary>';
    if(r.other.length) h+=miniTable("SP lain belum direquest",r.other);
    if(r.posted_manual.length) h+=miniTable("Baris manual yang sudah diposting finance (hapus dari ledger saat ledger SAP dijadikan dasar)",r.posted_manual);
    h+='</details>'; });
  return h+'</div>';
}
function miniTable(t,rows){ var h='<div class="mini"><b>'+t+'</b><div class="tablewrap"><table class="mini"><thead><tr><th>Line</th><th class="l">WBS</th><th class="l">Tanggal</th><th class="l">Cost Elem.</th><th class="l">Catatan</th><th>Nilai</th></tr></thead><tbody>';
  rows.forEach(function(x){h+='<tr><td>'+x.line+'</td><td class="l">'+esc(x.wbs)+'</td><td class="l">'+x.date+'</td><td class="l">'+x.ce+' '+esc(x.desc)+'</td><td class="l">'+esc(x.note)+'</td><td>'+fmt(x.val)+'</td></tr>'}); return h+'</tbody></table></div></div>'; }

function pageProgress(){
  var cols=["Dokumen","Recoding GC","Recoding WLI","SP lain","Presentasi SKK"];
  var h='<h2>Progress dokumen COR</h2><p class="sub">Dokumen dicek dari file di folder <code>input</code>. Kolom Presentasi SKK otomatis Sudah kalau langkah Meeting with SKK Migas berstatus Done (atur di Detail sumur).</p><div class="card"><div class="tablewrap"><table class="docs"><thead><tr><th>Sumur</th>'+cols.map(function(c){return '<th>'+c+'</th>'}).join("")+'<th class="l">Progress</th></tr></thead><tbody>';
  W.forEach(function(w){ var p=progressOf(w), g=catStatus(w,"gc"), l=catStatus(w,"wli"), x=otherStatus(w), pr=presented(w);
    var dk=[["Ledger",w.docs.ledger],["KKE",w.docs.kke],["BS-19 PDF",w.docs.bs19],["Submit COR PDF",w.docs.submit]], dn=dk.filter(function(x){return x[1]}).length, dm=dk.filter(function(x){return !x[1]}).map(function(x){return x[0]});
    var f=function(){return chip(dn===4?"ok":"belum",dn+"/4",dn===4?"Ledger, KKE, BS-19 PDF, Submit COR PDF lengkap":"Belum ada: "+dm.join(", "))};
    h+='<tr><td><b>'+w.well+'</b></td><td>'+f()+'</td><td>'+chip(g.st,g.label,g.tip,w.well+"|gc")+'</td><td>'+chip(l.st,l.label,l.tip,w.well+"|wli")+'</td><td>'+chip(x.st,x.label,x.tip,w.well+"|other")+'</td><td>'+chip(pr?"ok":"belum",pr?"Sudah":"Belum",w.manual.catatan)+'</td>'+
      '<td class="l"><div class="progress"><div class="bar" style="flex:1"><b style="width:'+p.pct+'%"></b></div><span>'+p.pct+'%</span></div></td></tr>'; });
  return h+'</tbody></table></div></div>';
}

function pageFinance(){
  var rows=[]; W.forEach(function(w){ ["gc","wli"].forEach(function(k){ var c=w.recon[k]; if(!w.recon.has_sap||c.status==="ok"||c.status==="na") return;
    rows.push({well:w.well,kat:k==="gc"?"General Cost":"WLI Cost",req:c.req,fin:c.fin,diff:c.diff,st:c.status}); }); });
  var h='<h2>Konfirmasi ke finance</h2><p class="sub">Recoding yang sudah diminta tetapi posting SAP belum sama dengan request.</p>';
  if(!rows.length) return h+'<div class="card">Semua recoding sudah sesuai.</div>';
  h+='<div class="actions"><button class="btn" id="copy" type="button">Salin tabel (untuk Excel)</button><span id="copied" class="sub" style="margin:0"></span></div><div class="card"><div class="tablewrap"><table><thead><tr><th>No</th><th class="l">Sumur</th><th class="l">Kategori</th><th>Request</th><th>Posting finance</th><th>Selisih (posting &minus; request)</th><th class="l">Status</th></tr></thead><tbody>';
  rows.forEach(function(r,i){ h+='<tr><td>'+(i+1)+'</td><td class="l"><b>'+r.well+'</b></td><td class="l">'+r.kat+'</td><td>'+fmt(r.req)+'</td><td>'+fmt(r.fin)+'</td><td class="'+(Math.abs(r.diff)>0.005?"neg":"")+'">'+fmt(r.diff)+'</td><td class="l">'+chip(r.st,r.st==="belum"?"Belum diposting":"Selisih")+'</td></tr>'; });
  h+='</tbody></table></div></div>';
  setTimeout(function(){ var b=$("#copy"); if(b) b.onclick=function(){
    var t="No\tSumur\tKategori\tRequest\tPosting finance\tSelisih\n"+rows.map(function(r,i){return [i+1,r.well,r.kat,fmt(r.req),fmt(r.fin),fmt(r.diff)].join("\t")}).join("\n");
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){$("#copied").textContent="Tersalin."},function(){var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();document.execCommand("copy");a.remove();$("#copied").textContent="Tersalin."}); }; },0);
  return h;
}


/* ---------- jendela rincian komponen selisih ---------- */
var lastFocus=null;
function rowsTable(cols,rows,showMatch){
  var h='<div class="tablewrap"><table class="mini"><thead><tr>'+cols.map(function(c){return '<th class="'+(c.l?"l":"")+'">'+c.t+'</th>'}).join("")+(showMatch?'<th class="l">Pasangan</th>':'')+'</tr></thead><tbody>';
  rows.forEach(function(r){ var un=showMatch&&!r.m;
    h+='<tr class="'+(un?"unmatched":"")+'">'+cols.map(function(c){var v=r[c.k]; return '<td class="'+(c.l?"l":"")+'">'+(c.num?fmt(v):esc(v==null?"":v))+'</td>'}).join("")+
      (showMatch?'<td class="l">'+(un?'<span class="chip c-selisih">'+IC.selisih+'Tidak ada pasangan</span>':'<span class="muted">sama dengan sisi lain</span>')+'</td>':'')+'</tr>'; });
  if(!rows.length) h+='<tr><td colspan="'+(cols.length+(showMatch?1:0))+'" class="l muted">Tidak ada baris.</td></tr>';
  return h+'</tbody><tfoot><tr><td class="l" colspan="'+(cols.length-1)+'">Total</td><td>'+fmt(sum(rows,function(r){return r.val}))+'</td>'+(showMatch?'<td></td>':'')+'</tr></tfoot></table></div>';
}
var RCOL=[{t:"Line",k:"line"},{t:"WBS",k:"wbs",l:1},{t:"Tanggal",k:"date",l:1},{t:"Cost Elem.",k:"ce",l:1},{t:"Nilai",k:"val",num:1}];
var FCOL=[{t:"Tanggal",k:"date",l:1},{t:"WBS",k:"wbs",l:1},{t:"Cost Elem.",k:"ce",l:1},{t:"Doc",k:"doc",l:1},{t:"Nilai",k:"val",num:1}];
function detailHtml(w,k){
  var r=w.recon, name={gc:"General Cost (Line 45-52)",wli:"WLI Cost (Line 39-42"+(["TM-78.G1","TM-80.G1","PK-F101.G2","PK-F102.G2","PK-F11.G1","PK-F14.G1"].indexOf(w.well)>=0?", Line 24":"")+")",other:"SP lain yang belum direquest"}[k];
  var h='<h2 id="dlg-title">'+w.well+' &middot; '+name+'</h2><p class="sub">AFE '+w.afe+'</p>';
  if(k==="other"){
    h+='<div class="explain"><b>Baris SP di ledger yang belum direquest ke finance.</b> Total '+fmt(r.other_sum)+' ('+r.other.length+' baris).</div>';
    h+=r.other.length?rowsTable([{t:"Line",k:"line"},{t:"WBS",k:"wbs",l:1},{t:"Tanggal",k:"date",l:1},{t:"Cost Elem.",k:"ce",l:1},{t:"Deskripsi",k:"desc",l:1},{t:"Catatan",k:"note",l:1},{t:"Nilai",k:"val",num:1}],r.other,false):'<p class="muted">Tidak ada.</p>';
    if(r.posted_manual.length) h+='<h3 style="margin-top:16px">Baris manual yang sudah diposting finance</h3><p class="sub">Tidak perlu direquest. Hapus dari ledger saat ledger SAP dijadikan dasar.</p>'+rowsTable([{t:"Line",k:"line"},{t:"WBS",k:"wbs",l:1},{t:"Tanggal",k:"date",l:1},{t:"Cost Elem.",k:"ce",l:1},{t:"Deskripsi",k:"desc",l:1},{t:"Catatan",k:"note",l:1},{t:"Nilai",k:"val",num:1}],r.posted_manual,false);
    return h;
  }
  var c=r[k];
  h+='<div class="grid kpis" style="margin:0 0 14px">'+kpi("Request (ledger)",fmt(c.req),"")+kpi("Posting finance (SAP)",fmt(c.fin),"")+kpi("Selisih (posting &minus; request)",'<span class="'+(Math.abs(c.diff)>0.005?"neg":"pos")+'">'+fmt(c.diff)+'</span>',c.status==="ok"?"sudah sesuai":c.status==="belum"?"belum diposting":"belum sesuai")+'</div>';
  if(!c.req_rows){ return h+'<p class="muted">Rincian baris belum tersedia di data. Minta data.js dibuat ulang.</p>'; }
  var msg=c.status==="ok"?"Total request dan posting sama.":c.status==="belum"?"Finance belum memposting kategori ini sama sekali.":
    "Baris yang <b>tidak punya pasangan</b> (nilai dan cost element sama di sisi lain) menjelaskan selisihnya: request tanpa pasangan <b>"+fmt(c.u_req)+"</b>, posting tanpa pasangan <b>"+fmt(c.u_fin)+"</b>, selisih <b>"+fmt(Math.round((c.u_fin-c.u_req)*100)/100)+"</b>. Finance boleh memecah satu request menjadi beberapa baris selama totalnya sama.";
  h+='<div class="explain">'+msg+'</div>';
  h+='<div class="split"><div><h3>Request di ledger (DocTyp SP)</h3>'+rowsTable(RCOL,c.req_rows,true)+'</div><div><h3>Posting finance (SAP)</h3>'+rowsTable(FCOL,c.fin_rows,true)+'</div></div>';
  return h;
}
function openDetail(key){
  var p=key.split("|"), w=W.filter(function(x){return x.well===p[0]})[0]; if(!w) return;
  if(p[1]==="qc"){ var qc=w.qc.checks.filter(function(c){return c.id===p[2]})[0]; closeDetail(); lastFocus=document.activeElement;
    var o=document.createElement("div"); o.id="overlay"; o.className="overlay"; o.setAttribute("data-close","1");
    o.innerHTML='<div class="dialog" style="width:min(640px,100%)" role="dialog" aria-modal="true" aria-labelledby="dlg-title"><button class="btn close" type="button" data-close="1" aria-label="Tutup">Tutup (Esc)</button><h2 id="dlg-title">'+w.well+' &middot; '+esc(qc.label)+'</h2><p class="sub">AFE '+w.afe+'</p><div class="explain">'+esc(qc.detail)+'</div></div>';
    o.firstChild.addEventListener("click",function(e){ if(!e.target.closest("[data-close]")) e.stopPropagation(); });
    document.body.appendChild(o); document.body.style.overflow="hidden"; o.querySelector(".close").focus(); return; }
  closeDetail(); lastFocus=document.activeElement;
  var o=document.createElement("div"); o.id="overlay"; o.className="overlay"; o.setAttribute("data-close","1");
  o.innerHTML='<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"><button class="btn close" type="button" data-close="1" aria-label="Tutup">Tutup (Esc)</button>'+detailHtml(w,p[1])+'</div>';
  o.firstChild.addEventListener("click",function(e){ if(!e.target.closest("[data-close]")) e.stopPropagation(); });
  document.body.appendChild(o); document.body.style.overflow="hidden"; var b=o.querySelector(".close"); if(b) b.focus();
}
function closeDetail(){ var o=$("#overlay"); if(!o) return; o.remove(); document.body.style.overflow=""; if(lastFocus&&lastFocus.focus) lastFocus.focus(); }

/* ---------- navigasi ---------- */
var NCRST=[["","Belum diputuskan"],["diajukan","Diajukan ke SKK"],["diterima","Diterima SKK"],["ditolak","Ditolak (jadi NCR)"]];
function ncrOf(w,line){ return pw(w).ncr[line]||""; }
function pageNCR(){
  var has=W.some(function(w){return w.ncr});
  var h='<h2>Potential NCR</h2><p class="sub">Line yang actual-nya melebihi budget SKK atau tidak dianggarkan. Over-run di bawah batas minor tidak dihitung. Ini perkiraan awal, perlu diverifikasi sebelum masuk laporan.</p>';
  if(!has) return h+'<div class="card">Data Potential NCR belum ada. Minta data.js dibuat ulang lengkap.</div>';
  var ws=W.filter(function(w){return w.ncr}).slice().sort(function(a,b){return b.ncr.total-a.ncr.total});
  var tot=sum(ws,function(w){return w.ncr.total}), nl=sum(ws,function(w){return w.ncr.items.filter(function(i){return i.counted}).length}), bud=sum(ws,function(w){return w.budget});
  var minv=ws[0].ncr.min;
  h+='<div class="grid kpis">'+kpi("Total potential NCR","USD "+fmt(tot),"semua sumur")+kpi("Line over-run",nl,"dihitung (&ge; USD "+fmt(minv)+")")+kpi("Terhadap total budget",(bud?tot/bud*100:0).toFixed(1)+"%","dari budget 16 sumur")+'</div>';
  var sumSt=function(k){ return sum(ws,function(w){ return sum(w.ncr.items.filter(function(i){return i.counted&&ncrOf(w,i.line)===k}),function(i){return i.over}); }); };
  var tD=sumSt("diterima"), tT=sumSt("ditolak"), tA=sumSt("diajukan"), tB=tot-tD-tT-tA;
  h+='<div class="grid kpis">'+kpi("Diterima SKK (justifikasi diterima)","USD "+fmt(tD),"bukan NCR")+kpi("Ditolak (NCR final)",'<span class="neg">USD '+fmt(tT)+'</span>',"menjadi NCR")+kpi("Diajukan, menunggu putusan","USD "+fmt(tA),"")+kpi("Belum diputuskan","USD "+fmt(tB),"")+'</div>';
  var mx=Math.max.apply(null,ws.map(function(w){return w.ncr.total}))||1;
  h+='<div class="actions"><button class="btn" id="copyn" type="button">Salin semua justifikasi (untuk Excel)</button><span id="copiedn" class="sub" style="margin:0"></span></div>';
  ws.forEach(function(w){
    var its=w.ncr.items;
    h+='<details class="card ncr" data-well="'+esc(w.well)+'"'+(state.open&&state.open[w.well]?' open':'')+'><summary><span class="nw">'+w.well+'</span><span class="bar"><i style="width:'+(w.ncr.total/mx*100).toFixed(1)+'%"></i></span><b class="nt">USD '+fmt(w.ncr.total)+'</b><span class="sub" style="margin:0">'+its.filter(function(i){return i.counted}).length+' Line</span></summary>';
    h+='<div class="tablewrap"><table class="mini"><thead><tr><th>Line</th><th class="l">Deskripsi</th><th>Budget</th><th>Actual</th><th>Over</th><th>%</th><th class="l">Keputusan SKK</th><th class="l">Justifikasi</th></tr></thead><tbody>';
    its.forEach(function(i){ h+='<tr class="'+(i.counted?"":"minor")+'"><td>'+i.line+'</td><td class="l">'+esc(i.desc)+'</td><td>'+fmt(i.budget)+'</td><td>'+fmt(i.actual)+'</td><td class="neg">'+fmt(i.over)+'</td><td>'+(i.pct==null?"n/a":i.pct.toFixed(1)+"%")+'</td><td class="l">'+(i.counted?'<select class="stsel" data-ncrst="'+esc(w.well)+'|'+i.line+'" aria-label="Keputusan SKK Line '+i.line+'">'+NCRST.map(function(o){return '<option value="'+o[0]+'"'+(ncrOf(w,i.line)===o[0]?" selected":"")+'>'+o[1]+'</option>'}).join("")+'</select>'+'<span class="ptxt">'+esc(NCRST.filter(function(o){return o[0]===ncrOf(w,i.line)})[0][1])+'</span>':'-')+'</td><td class="l just">'+(i.counted?"":'<span class="chip c-na">Minor, tidak dihitung</span> ')+esc(i.text)+(i.mitigation?'<div class="mit"><b>Peluang kurang:</b> '+esc(i.mitigation)+'</div>':'')+'<div class="ver"><b>Verifikasi:</b> '+esc(i.verify)+'</div></td></tr>'; });
    h+='</tbody></table></div></details>';
  });
  setTimeout(function(){ var b=$("#copyn"); if(b) b.onclick=function(){
    var L=["Sumur\tAFE\tLine\tDeskripsi\tBudget\tActual\tOver\tPotential NCR\tJustifikasi"];
    ws.forEach(function(w){ w.ncr.items.forEach(function(i){ L.push([w.well,w.afe,i.line,i.desc,fmt(i.budget),fmt(i.actual),fmt(i.over),i.counted?fmt(i.over):"0.00 (minor)",i.text.replace(/\t|\n/g," ")].join("\t")); }); });
    var t=L.join("\n");
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){$("#copiedn").textContent="Tersalin."},function(){var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();document.execCommand("copy");a.remove();$("#copiedn").textContent="Tersalin."}); }; },0);
  return h;
}
var TABS=[["ringkasan","Ringkasan",pageRingkasan],["detail","Detail sumur",pageDetail],["recon","Rekonsiliasi SAP",pageRecon],["progress","Progress dokumen",pageProgress],["finance","Konfirmasi finance",pageFinance],["ncr","Potential NCR",pageNCR],["proses","Proses COR",pageProses],["qc","Cek data",pageQC],["kke","Buat KKE",pageKKE]];
var NAV=[["ringkasan","Ringkasan"],["detail","Detail sumur"],["finance","Finance & SAP",["finance","recon","progress"]],["ncr","Potential NCR"],["proses","Proses COR"],["qc","Alat",["qc","kke"]]];
function render(){
  var t=TABS.filter(function(x){return x[0]===state.tab})[0];
  var grp=NAV.filter(function(n){return n[2]&&n[2].indexOf(state.tab)>=0})[0];
  $("#tabs").innerHTML=NAV.map(function(n){ var on=n[2]?n[2].indexOf(state.tab)>=0:n[0]===state.tab; return '<button role="tab" aria-selected="'+on+'" data-tab="'+(n[2]?(grp===n?state.tab:n[2][0]):n[0])+'">'+n[1]+'</button>'}).join("");
  var sub=grp?'<div class="subnav" role="tablist">'+grp[2].map(function(k){ var tt=TABS.filter(function(x){return x[0]===k})[0]; return '<button role="tab" aria-selected="'+(k===state.tab)+'" data-tab="'+k+'">'+tt[1]+'</button>'}).join("")+'</div>':"";
  view.innerHTML=sub+t[2](); var s=$("#sel"); if(s) s.onchange=function(){state.well=s.value;render()}; var so=$("#srt"); if(so) so.onchange=function(){state.sort=so.value;render()}; applyFilter();
}
document.addEventListener("click",function(e){
  var km=e.target.closest("[data-kkemake]"); if(km){ if(!km.disabled) kkeRun(); return; }
  var kd=e.target.closest("[data-kkedl]"); if(kd){ var rr=KS.res[+kd.getAttribute("data-kkedl")]; if(rr&&rr.blob) dl(rr.blob,rr.name); return; }
  if(e.target.closest("[data-kkezip]")){ var zz=new JSZip(); KS.res.forEach(function(r){ if(r.blob) zz.file(r.name,r.blob); }); zz.generateAsync({type:"blob"}).then(function(b){ dl(b,"KKE_sumur.zip"); }); return; }
  var an=e.target.closest("[data-addnote]"); if(an){ addNote(an.getAttribute("data-addnote")); return; }
  var nx=e.target.closest("[data-notedel]"); if(nx){ if(confirm("Hapus catatan ini?")) editNote(nx.getAttribute("data-notedel"),"del"); return; }
  if(e.target.closest("[data-backup]")){ backupOut(); return; }
  if(e.target.closest("[data-restore]")){ $("#rfile").click(); return; }
  if(e.target.closest("select,input,textarea,label")) return;
  var sg=e.target.closest("[data-stage]"); if(sg){ var v=sg.getAttribute("data-stage"); state.stage=(state.stage===v?"":v); render(); return; }
  var dt=e.target.closest("[data-detail]"); if(dt){ openDetail(dt.getAttribute("data-detail")); return; }
  if(e.target.closest("[data-close]")){ closeDetail(); return; }
  var b=e.target.closest("[data-tab]"); if(b){state.tab=b.getAttribute("data-tab");render();scrollTo(0,0);return;}
  var g=e.target.closest("[data-go]"); if(g){state.well=g.getAttribute("data-go");state.tab="detail";render();scrollTo(0,0);}
});
document.addEventListener("change",function(e){
  if(e.target.id==="rfile"){ var f=e.target.files[0]; if(!f) return; var r=new FileReader(); r.onload=function(){ try{ var j=JSON.parse(r.result); if(!j.data) throw new Error("bukan file cadangan proses COR"); if(!confirm("Ganti data proses di browser ini dengan isi file cadangan?")) return; prSave(j.data); render(); }catch(x){ alert("File tidak bisa dibaca: "+x.message); } }; r.readAsText(f); return; }
  var ck=e.target.closest&&e.target.closest("[data-notedone]"); if(ck){ editNote(ck.getAttribute("data-notedone"),"toggle"); return; } var nc=e.target.closest&&e.target.closest("[data-ncrst]"); if(nc){ var np=nc.getAttribute("data-ncrst").split("|"); pset(np[0],function(c){ var lab=NCRST.filter(function(o){return o[0]===nc.value})[0][1]; if(nc.value) c.ncr[np[1]]=nc.value; else delete c.ncr[np[1]]; plog(c,"Potential NCR Line "+np[1]+": "+lab); }); render(); return; }
  var t=e.target.closest&&e.target.closest("[data-pdate],[data-pstat]"); if(!t) return;
  if(t.hasAttribute("data-pstat")){ var p=t.getAttribute("data-pstat").split("|"); pset(p[0],function(c){ var st=c.steps[+p[1]]; var was=st.done; st.done=(t.value==="done"); if(st.done&&!st.date) st.date=today(); if(!st.done) st.date=""; plog(c,STEPS[+p[1]]+": "+(was?"Done":WAITL[+p[1]])+" \u2192 "+(st.done?"Done ("+st.date+")":WAITL[+p[1]])); }); }
  else { var q=t.getAttribute("data-pdate").split("|"); pset(q[0],function(c){ c.steps[+q[1]].date=t.value; plog(c,STEPS[+q[1]]+": tanggal Done diubah ke "+(t.value||"(kosong)")); }); }
  render(); });
document.addEventListener("toggle",function(e){ var d=e.target; if(d&&d.classList&&d.classList.contains("ncr")){ state.open=state.open||{}; state.open[d.getAttribute("data-well")]=d.open; } },true);
document.addEventListener("input",function(e){ if(e.target.id==="q"){ state.q=e.target.value; applyFilter(); } });
document.addEventListener("change",function(e){ if(e.target.id==="flt"){ state.flt=e.target.value; applyFilter(); } });
document.addEventListener("change",function(e){
  if(e.target.id==="kk-t"){ KS.tmpl=e.target.files[0]||null; KS.res=[]; render(); }
  if(e.target.id==="kk-l"){ KS.leds=Array.prototype.slice.call(e.target.files); KS.res=[]; render(); } });
document.addEventListener("keydown",function(e){
  if(e.key==="Escape") closeDetail();
  if((e.key==="Enter"||e.key===" ")&&e.target.getAttribute&&e.target.getAttribute("data-detail")){ e.preventDefault(); openDetail(e.target.getAttribute("data-detail")); }
});
var rt; addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(render,150)});
$("#theme").onclick=function(){var r=document.documentElement,d=r.getAttribute("data-theme")==="dark"||(!r.getAttribute("data-theme")&&matchMedia("(prefers-color-scheme:dark)").matches);r.setAttribute("data-theme",d?"light":"dark");try{localStorage.setItem("cor-theme",d?"light":"dark")}catch(e){}};
try{var th=localStorage.getItem("cor-theme"); if(th) document.documentElement.setAttribute("data-theme",th);}catch(e){}
(function(){ var s=$("#stamp"); if(D.sample){ s.textContent="DATA CONTOH - klik Muat data"; return; }
  s.textContent="Data per "+D.generated; var t=Date.parse(D.generated); if(isNaN(t)) return;
  var n=Math.floor((Date.now()-t)/864e5); if(n>=2){ s.textContent+=" ("+n+" hari lalu)"; s.style.color="var(--crit-ink)"; s.title="Data sudah "+n+" hari. Minta data.js diperbarui dari ledger dan SAP terbaru."; } })();
$("#print").onclick=function(){ window.print(); };
var _op=[];
addEventListener("beforeprint",function(){ _op=[]; document.querySelectorAll("details").forEach(function(d){ _op.push([d,d.open]); d.open=true; }); var s=$("#stamp"); if(!s.getAttribute("data-orig")) s.setAttribute("data-orig",s.textContent); s.textContent=(state.tab&&TABS.filter(function(x){return x[0]===state.tab})[0][1]||"")+" - dicetak "+today()+" - "+s.getAttribute("data-orig"); });
addEventListener("afterprint",function(){ _op.forEach(function(x){ x[0].open=x[1]; }); var s=$("#stamp"); if(s.getAttribute("data-orig")){ s.textContent=s.getAttribute("data-orig"); s.removeAttribute("data-orig"); } });
$("#load").onclick=function(){$("#file").click()};
$("#file").onchange=function(){
  var f=this.files[0]; if(!f) return; var r=new FileReader();
  r.onload=function(){ try{
    var box={}; new Function("window",r.result)(box);
    if(!box.COR_DATA||!box.COR_DATA.wells) throw new Error("bukan data.js dashboard");
    localStorage.setItem("cor-data",JSON.stringify(box.COR_DATA)); location.reload();
  }catch(e){ alert("File tidak bisa dibaca: "+e.message); } };
  r.readAsText(f);
};
try{ if(localStorage.getItem("cor-data")){ var cb=$("#clear"); cb.hidden=false; cb.onclick=function(){ if(confirm("Hapus salinan data.js dari browser ini? Status Proses COR dan catatan tidak ikut terhapus.")){ localStorage.removeItem("cor-data"); location.reload(); } }; } }catch(e){}
if(!D.sample){ $("#load").textContent="Ganti data"; $("#load").title="Pilih data.js baru. Data hanya disimpan di browser ini."; }
render();
})();
