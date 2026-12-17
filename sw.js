// Erst das Netz, damit immer die neueste Version kommt. Ohne Netz die zuletzt geladene Fassung.
const CACHE='regatta',FILES=['./','icon.png','icon-leitung.png','einlesen.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const page=e.request.mode==='navigate'&&['','index.html'].includes(u.pathname.replace(new URL('./',self.location).pathname,'')),key=page?'./':['icon.png','icon-leitung.png','einlesen.js','lib/pdf.min.mjs','lib/pdf.worker.min.mjs'].find(f=>u.pathname.endsWith('/'+f));
  if(!key)return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),stop=new AbortController(),t=setTimeout(()=>stop.abort(),key.startsWith('lib/')?60000:5000);
    try{const r=await fetch(page?u.pathname:e.request.url,{cache:'no-cache',signal:stop.signal});if(r.ok){await c.put(key,r.clone());return r}return await c.match(key)||r}
    catch(x){const r=await c.match(key);if(r)return r;throw x}finally{clearTimeout(t)}})())});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l[0]?.focus()))});
