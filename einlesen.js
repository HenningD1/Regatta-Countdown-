/* Liest Bootslisten aus CSV, Excel, PDF, Bild oder Text. Wird erst geladen, wenn jemand eine Liste einliest.
   Alles passiert auf dem Gerät, die Datei wird nirgends hochgeladen. Nur das Programm zur Texterkennung
   (Tesseract.js, Apache 2.0) kommt bei Bildern aus dem Netz. PDF: pdf.js von Mozilla, Apache 2.0, in lib/. */

/* ---------- Text und CSV ---------- */
function decode(buf){
  const b=new Uint8Array(buf);
  if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(b);
  if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(b);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{return new TextDecoder('windows-1252').decode(b)}}   // Excel speichert CSV oft noch so
function split(text,sep){
  const rows=[];let row=[],c='',q=false;
  for(let i=0;i<text.length;i++){const z=text[i];
    if(q){if(z==='"'){if(text[i+1]==='"'){c+='"';i++}else q=false}else c+=z}
    else if(z==='"'&&!c.trim())q=true,c='';
    else if(z===sep){row.push(c);c=''}
    else if(z==='\n'){row.push(c);rows.push(row);row=[];c=''}
    else if(z!=='\r')c+=z}
  row.push(c);rows.push(row);return rows}
const tidy=rows=>rows.map(r=>r.map(c=>String(c??'').replace(/\s+/g,' ').trim())).filter(r=>r.some(c=>c));
// Eine Zeile ohne Spalten: „GER 1234 Müller, Laser 102“ oder „Laser 102“
function line(s){
  let m=/^(?:\d{1,3}[.)]\s+)?((?:[A-Z]{1,3}[ -]?)?\d{1,6})[\s,:|-]+(.*?)[\s,:|-]+(\d{2,3}(?:[.,]\d)?)$/.exec(s);if(m)return[m[1],m[2],m[3]];
  m=/^(.*[^\d\s].*?)[\s,:|-]+(\d{2,3}(?:[.,]\d)?)$/.exec(s);if(m)return['',m[1],m[2]];
  m=/^((?:[A-Z]{1,3}[ -]?)?\d{1,6})[\s,:|-]+(.*)$/.exec(s);return m?[m[1],m[2],'']:['',s,'']}
export function readText(text){
  const ls=text.split(/\r?\n/).filter(l=>l.trim()),hit=s=>ls.filter(l=>l.includes(s)).length;
  const sep=['\t',';',','].find(s=>hit(s)>=Math.max(1,ls.length*.6));
  if(sep===','&&ls.filter(l=>l.split(',').length===2&&/\s\d{2,3}$/.test(l)).length>ls.length*.5)return tidy(ls.map(l=>line(l.trim())));   // „1234 Müller, Laser 102“
  if(sep)return tidy(split(text,sep));
  const wide=ls.map(l=>l.trim().split(/\s{2,}/));
  return tidy(wide.filter(r=>r.length>1).length>=ls.length*.6?wide:ls.map(l=>line(l.trim())))}

/* ---------- Excel (.xlsx ist ein Zip mit XML darin) ---------- */
async function unzip(buf){
  const v=new DataView(buf),u=new Uint8Array(buf);let e=buf.byteLength-22;while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error('Diese Excel-Datei ist nicht lesbar.');
  const files=new Map;let p=v.getUint32(e+16,true);
  for(let i=v.getUint16(e+10,true);i>0;i--){
    const how=v.getUint16(p+10,true),size=v.getUint32(p+20,true),n=v.getUint16(p+28,true),at=v.getUint32(p+42,true);
    const name=new TextDecoder().decode(u.subarray(p+46,p+46+n)),from=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true);
    files.set(name,async()=>{const d=u.slice(from,from+size);if(how===0)return new TextDecoder().decode(d);
      const r=new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),td=new TextDecoder;let s='',n=0;   // höchstens 40 MB entpacken
      for(;;){const{done,value}=await r.read();if(done)return s+td.decode();if((n+=value.length)>4e7){r.cancel();throw Error('Diese Excel-Datei ist zu groß.')}s+=td.decode(value,{stream:true})}});
    p+=46+n+v.getUint16(p+30,true)+v.getUint16(p+32,true)}
  return files}
async function readExcel(buf){
  const z=await unzip(buf),xml=async n=>z.has(n)?new DOMParser().parseFromString(await z.get(n)(),'text/xml'):null,all=(d,n)=>d?[...d.getElementsByTagNameNS('*',n)]:[];
  const txt=e=>all(e,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
  const shared=all(await xml('xl/sharedStrings.xml'),'si').map(txt);
  const rel=new Map(all(await xml('xl/_rels/workbook.xml.rels'),'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const sheets=all(await xml('xl/workbook.xml'),'sheet').filter(s=>!/hidden/i.test(s.getAttribute('state')||'')).map(s=>rel.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'))).filter(Boolean).map(t=>t.startsWith('/')?t.slice(1):'xl/'+t);
  let best=[],top=-1;
  for(const s of sheets){
    const rows=all(await xml(s),'row').map(r=>{const o=[];let at=0;
      for(const c of all(r,'c')){const a=/^[A-Z]+/.exec(c.getAttribute('r')||'');if(a)at=[...a[0]].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1;
        const t=c.getAttribute('t'),val=all(c,'v')[0]?.textContent??'';
        o[at++]=t==='s'?shared[+val]??'':t==='inlineStr'?txt(c):t==='e'?'':val!==''&&!t&&Number.isFinite(+val)?String(+(+val).toFixed(4)):val}
      return Array.from(o,x=>x??'')});
    const t=tidy(rows),g=t.length?score(t):-1;if(g>top){top=g;best=t}}   // bei mehreren Blättern das, das am ehesten eine Bootsliste ist
  return best}

/* ---------- PDF und Bild: Wörter mit Position zu Spalten ordnen ---------- */
function columns(lines){   // lines: [[{x0,x1,h,s}]]
  const ls=lines.map(ws=>{
    ws=ws.filter(w=>w.s.trim()).sort((a,b)=>a.x0-b.x0);const hs=ws.map(w=>w.h).sort((a,b)=>a-b),h=hs[hs.length>>1]||10,out=[];
    for(const w of ws){const l=out.at(-1);if(l&&w.x0-l.x1<h*.85){l.s+=(w.x0-l.x1>h*.12?' ':'')+w.s.trim();l.x1=Math.max(l.x1,w.x1)}else out.push({x0:w.x0,x1:w.x1,s:w.s.trim()})}
    return out}).filter(l=>l.length);
  const tab=ls.filter(l=>l.length>1);
  if(tab.length<Math.max(1,ls.length*.4))return tidy(ls.map(l=>line(l.map(c=>c.s).join(' '))));
  const count=new Map;for(const l of tab)count.set(l.length,(count.get(l.length)||0)+1);
  const want=Math.max(...[...count].filter(([,n])=>n>=Math.max(1,tab.length*.25)).map(([k])=>k));
  const merge=ls=>{const c=[];for(const s of ls.flat().map(c=>[c.x0,c.x1]).sort((a,b)=>a[0]-b[0])){const l=c.at(-1);if(l&&s[0]<=l[1])l[1]=Math.max(l[1],s[1]);else c.push([...s])}return c};
  let cols=merge(tab);if(cols.length<want)cols=merge(tab.filter(l=>l.length===want));
  if(cols.length<want)return tidy(tab.map(l=>l.map(c=>c.s)));
  return tidy(tab.map(l=>{const r=cols.map(()=>'');for(const c of l){const m=(c.x0+c.x1)/2,i=cols.reduce((b,k,j)=>{const d=m<k[0]?k[0]-m:m>k[1]?m-k[1]:0;return d<b[0]?[d,j]:b},[Infinity,0])[1];r[i]+=(r[i]?' ':'')+c.s}return r}))}
async function readPdf(buf,tell){
  const pdf=await import('./lib/pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./lib/pdf.worker.min.mjs',import.meta.url).href;
  const doc=await pdf.getDocument({data:new Uint8Array(buf),isEvalSupported:false}).promise,lines=[];let chars=0;
  for(let n=1;n<=Math.min(doc.numPages,20);n++){tell(`Seite ${n} von ${doc.numPages} wird gelesen …`);
    const page=await doc.getPage(n),vp=page.getViewport({scale:1}),ws=(await page.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>{const[x,y]=vp.convertToViewportPoint(i.transform[4],i.transform[5]),h=Math.hypot(i.transform[2],i.transform[3])||i.height||10;return{x0:x,x1:x+i.width,y,h,s:i.str}});
    chars+=ws.reduce((a,w)=>a+w.s.length,0);const ls=[];
    for(const w of ws.sort((a,b)=>a.y-b.y)){const l=ls.at(-1);if(l&&Math.abs(l[0].y-w.y)<w.h*.5)l.push(w);else ls.push([w])}
    lines.push(...ls)}
  if(chars>20)return columns(lines);
  const out=[];   // nur ein Scan: Seiten als Bild erkennen
  for(let n=1;n<=Math.min(doc.numPages,5);n++){const page=await doc.getPage(n),w=page.getViewport({scale:1}),vp=page.getViewport({scale:2000/Math.max(w.width,w.height)}),c=canvas(vp.width,vp.height);
    await page.render({canvas:c,canvasContext:c.getContext('2d'),viewport:vp}).promise;out.push(...await words(c,s=>tell(`Seite ${n}: ${s}`)))}
  return columns(out)}
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.round(w),height:Math.round(h)});
async function readImage(file,tell){
  tell('Bild wird geladen …');const i=new Image;i.src=URL.createObjectURL(file);
  try{await i.decode()}catch{throw Error('Dieses Bildformat kann der Browser nicht öffnen. Mach am besten einen Bildschirmfoto davon.')}
  const big=Math.max(i.naturalWidth,i.naturalHeight),k=big>2600?2600/big:big<1400?Math.min(3,2000/big):1,c=canvas(i.naturalWidth*k,i.naturalHeight*k),x=c.getContext('2d',{willReadFrequently:true});
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(i.src);
  const d=x.getImageData(0,0,c.width,c.height),p=d.data;let sum=0;for(let j=0;j<p.length;j+=4){const g=p[j]*.3+p[j+1]*.59+p[j+2]*.11;p[j]=p[j+1]=p[j+2]=g;sum+=g}
  if(sum/(p.length/4)<110)for(let j=0;j<p.length;j+=4)p[j]=p[j+1]=p[j+2]=255-p[j];   // helle Schrift auf dunkel umdrehen
  x.putImageData(d,0,0);return columns(await words(c,tell))}
const OCR='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';let reader=null,progress=()=>{};
async function words(c,tell){
  progress=tell;tell('Texterkennung wird geladen …');
  if(!self.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src=OCR+'tesseract.min.js';s.crossOrigin='anonymous';s.integrity='sha256-qOKZGNCYsrBuEBK9rv+0rsBEXF1WVHCQI+C9H0QqgOg=';s.onload=ok;s.onerror=()=>{s.remove();no(Error('Die Texterkennung ließ sich nicht laden. Dafür braucht das Handy Internet.'))};document.head.append(s)});
  if(!reader){reader=fetch(OCR+'worker.min.js',{integrity:'sha256-rKEiljn8mQfYb5boJZVaK3xXFtF/O8Os1x+cerZhgfw='}).then(r=>r.blob()).then(b=>Tesseract.createWorker('deu',1,{workerBlobURL:false,workerPath:URL.createObjectURL(new Blob([b],{type:'text/javascript'})),logger:m=>progress(m.status==='recognizing text'?`Text wird erkannt … ${Math.round(m.progress*100)} %`:'Texterkennung wird geladen …')}));   // beide Programmteile nur mit bekannter Prüfsumme
    reader.catch(()=>reader=null)}
  const w=await reader.catch(()=>{throw Error('Die Texterkennung ließ sich nicht laden. Dafür braucht das Handy Internet.')});
  await w.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  const{data}=await w.recognize(c);
  return data.lines.map(l=>{const ws=l.words.filter(w=>w.confidence>20&&/[\p{L}\p{N}]/u.test(w.text)),hs=ws.map(w=>w.bbox.y1-w.bbox.y0).sort((a,b)=>a-b),h=(hs[hs.length>>1]||20)*1.25;
    return ws.map(w=>({x0:w.bbox.x0,x1:w.bbox.x1,h,s:w.text.replace(/^[|[\]{}_]+|[|[\]{}_]+$/g,'')}))}).filter(l=>l.length)}

/* ---------- Welche Spalte ist was? ---------- */
const NUM=/^(?:[A-Z]{1,3}[ -]?)?\d{1,6}$/i,ys=v=>{const n=/^\d{2,3}(?:[.,]\d+)?$/.test(v)?+v.replace(',','.'):0;return n>=50&&n<=180?n:0};
const HEAD=[['x',/^(lfd|pos|platz|rang|nr\.?$|#$|start\s?nr|verein|club|jahr|datum|tel|mail)/i],['y',/yard|^y\.?\s?s\.?$|^yst|^ys\b|^ysz|handicap/i],['n',/segel|sail|bug|nummer/i],['c',/klasse|bootstyp|typ|class/i],['w',/^(?!.*(steuer|skipper|name)).*(crew|mannschaft|vorschot)/i],['m',/name|steuer|skipper|eigner|segler|crew|mannschaft|vorschoter|boot/i]];
export function guess(rows){
  const w=Math.max(...rows.map(r=>r.length)),roles=Array(w).fill('x');
  const head=rows.slice(0,8).findIndex(r=>r.filter(c=>c&&!/\d{2}/.test(c)&&HEAD.some(([,re])=>re.test(c))).length>=Math.min(2,r.filter(Boolean).length));
  const body=rows.slice(head+1),free=new Set(['n','m','w','c','y']);
  if(head>=0)for(const[k,re]of HEAD)for(let i=0;i<w;i++)if(roles[i]==='x'&&re.test(rows[head][i]||'')){if(k==='x')roles[i]='-';else if(free.has(k)||k==='m'||k==='w'){roles[i]=k;free.delete(k)}}
  if(free.has('c')){const i=roles.findLastIndex((r,i)=>r==='m'&&/^boot$/i.test(rows[head][i]));if(i>=0&&roles.indexOf('m')!==i){roles[i]='c';free.delete('c')}}
  const col=i=>body.map(r=>r[i]||'').filter(Boolean),share=(v,f)=>v.length?v.filter(f).length/v.length:0;
  const open=()=>roles.map((r,i)=>i).filter(i=>roles[i]==='x'&&col(i).length>=Math.max(1,body.length*.3));
  if(head<0||free.has('y')&&free.has('n')){
    for(const i of open()){const v=col(i);if(v.length>2&&v.every((c,j)=>parseInt(c)===parseInt(v[0])+j)&&parseInt(v[0])<=2)roles[i]='-'}   // laufende Nummer
    if(free.has('y')){const i=open().filter(i=>share(col(i),ys)>.7).at(-1);if(i!==undefined){roles[i]='y';free.delete('y')}}
    if(free.has('n')){const i=open().find(i=>share(col(i),c=>NUM.test(c))>.7);if(i!==undefined){roles[i]='n';free.delete('n')}}
    const t=open().filter(i=>share(col(i),c=>/\p{L}{2}/u.test(c))>.6);
    if(free.has('c')&&(t.length>1||free.has('n')&&t.length)){const uniq=i=>new Set(col(i).map(c=>c.toLowerCase())).size/col(i).length,s=[...t].sort((a,b)=>uniq(a)-uniq(b))[0];if(uniq(s)<.8||free.has('n')&&t.length===1){roles[s]='c';free.delete('c');t.splice(t.indexOf(s),1)}}
    if(free.has('m')&&t.length){roles[t[0]]='m';free.delete('m')}}
  return{roles:roles.map(r=>r==='-'?'x':r),head}}
const score=rows=>{const g=guess(rows).roles;return(g.includes('y')?4:0)+(g.includes('n')?3:0)+(g.includes('m')?1:0)+(g.includes('c')?1:0)+Math.min(rows.length,99)/100};
export function boatsFrom(rows,roles,head){
  const get=(r,k)=>roles.map((x,i)=>x===k?r[i]||'':'').filter(Boolean).join(', ');
  return rows.slice(head+1).map(r=>{let n=get(r,'n'),m=get(r,'m'),w=get(r,'w');if(!m){m=w;w=''}const c=get(r,'c'),y=ys(get(r,'y'));
    if(/\d/.test(n)&&/^[\dA-Z OIl-]+$/.test(n))n=n.replace(/(?<=\d)[Oo]|[Oo](?=\d)/g,'0').replace(/(?<=\d)[Il]|[Il](?=\d)/g,'1');   // häufige Lesefehler bei Bildern
    if(!n&&m){n=m;m=''}return{n:n.slice(0,60),m:m.slice(0,60),w:w.slice(0,120),c:c.slice(0,40),y}}).filter(b=>b.n||b.c&&b.y)}

export async function readFile(file,tell=()=>{}){
  if(file.size>25e6)throw Error('Diese Datei ist zu groß. Bitte höchstens 25 MB.');
  const name=file.name.toLowerCase(),buf=await file.arrayBuffer(),b=new Uint8Array(buf,0,Math.min(8,buf.byteLength)),sig=String.fromCharCode(...b);
  let rows;
  if(sig.startsWith('%PDF'))rows=await readPdf(buf,tell);
  else if(sig.startsWith('PK')){if(/\.(ods|numbers|docx)$/.test(name))throw Error('Dieses Format geht nicht. Bitte als Excel (.xlsx), CSV oder PDF speichern.');rows=await readExcel(buf)}
  else if(b[0]===0xD0&&b[1]===0xCF)throw Error('Das ist das alte Excel-Format (.xls). Bitte in Excel als .xlsx oder CSV speichern.');
  else if(file.type.startsWith('image/')||/\.(jpe?g|png|heic|heif|webp|gif|bmp|tiff?)$/.test(name))rows=await readImage(file,tell);
  else rows=readText(decode(buf));
  if(!rows.length)throw Error('In dieser Datei wurde kein Text gefunden.');
  return rows.slice(0,1000)}

/* ---------- Briefpapier ----------
   Seite 1 eines PDFs oder ein Bild. Misst, wo auf der Seite Platz frei ist, und liefert ein JPEG. */
export async function readSheet(file){
  if(file.size>3e7)throw Error('Diese Datei ist zu groß, höchstens 30 MB.');
  if(/\.(docx?|dotx?|odt|pages)$/i.test(file.name))throw Error('Word- und Pages-Dateien kann die App nicht lesen. Bitte dort als PDF sichern und das PDF wählen.');
  const cv=document.createElement('canvas'),size=(w,h)=>{cv.width=Math.max(1,Math.round(w));cv.height=Math.max(1,Math.round(h));const c=cv.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,cv.width,cv.height);return c};let c;
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
    const pdf=await import('./lib/pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./lib/pdf.worker.min.mjs',import.meta.url).href;
    let doc;try{doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise}catch(e){throw Error(e.name==='PasswordException'?'Dieses PDF ist mit einem Passwort geschützt. Bitte ohne Passwort sichern.':'Diese PDF-Datei ließ sich nicht lesen.')}
    const p=await doc.getPage(1),a=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(1654/Math.min(a.width,a.height),3000/Math.max(a.width,a.height))});c=size(v.width,v.height);await p.render({canvasContext:c,viewport:v}).promise;doc.loadingTask?.destroy?.()}
  else{const u=URL.createObjectURL(file),i=new Image;try{i.src=u;await i.decode();const w=i.naturalWidth||1200,h=i.naturalHeight||1200,k=/svg/.test(file.type)?1600/Math.max(w,h):Math.min(1,2339/Math.max(w,h));c=size(w*k,h*k);c.drawImage(i,0,0,cv.width,cv.height)}finally{URL.revokeObjectURL(u)}}
  const W=cv.width,H=cv.height,d=c.getImageData(0,0,W,H).data,step=Math.max(1,Math.floor(W/600)),dark=(x,y)=>{const i=(y*W+x)*4;return d[i]*.3+d[i+1]*.59+d[i+2]*.11};
  // größte freie Höhe zwischen Kopf und Fuß, ganz helle Wasserzeichen zählen nicht
  const row=[];for(let y=0;y<H;y+=step){let n=0;for(let x=Math.floor(W*.07);x<W*.93;x+=step)if(dark(x,y)<200)n++;row.push(n>1)}
  let best=[0,0],s=0;row.push(true);row.forEach((v,i)=>{if(v){if(i-s>best[1]-best[0])best=[s,i];s=i+1}});const top=best[0]*step/H,end=Math.min(1,best[1]*step/H),q=W/H,page=q>.66&&q<.76&&end-top>.45;
  // Ausschnitt fürs Logo: bei einer ganzen Seite nur der Kopf
  let x0=W,x1=0,y0=H,y1=0;const to=page&&top>.01?top*H:H;for(let y=0;y<to;y+=step)for(let x=0;x<W;x+=step)if(dark(x,y)<244){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  if(x1<=x0||y1<=y0)throw Error('Auf dieser Seite ist nichts zu sehen. Bitte eine andere Datei wählen.');x1=Math.min(W,x1+step);y1=Math.min(H,y1+step);
  const buf=await (await new Promise(ok=>cv.toBlob(ok,'image/jpeg',.9))).arrayBuffer();
  return{kind:page?'a4':'logo',buf,w:W,h:H,t:page?Math.round(Math.max(42,top*842+18)):120,b:page?Math.round(Math.max(42,(1-end)*842+20)):60,all:page,box:[x0/W,y0/H,(x1-x0)/W,(y1-y0)/H]}}
