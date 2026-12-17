// Erst das Netz, damit immer die neueste Version kommt. Ohne Netz die zuletzt geladene Seite.
const CACHE='regatta';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./','icon.png'])).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const page=e.request.mode==='navigate';
  if(!page&&!u.pathname.endsWith('/icon.png'))return;
  const key=page?'./':'icon.png';
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),stop=new AbortController(),t=setTimeout(()=>stop.abort(),5000);
    try{const r=await fetch(page?u.pathname:e.request.url,{cache:'no-cache',signal:stop.signal});if(r.ok){await c.put(key,r.clone());return r}return await c.match(key)||r}
    catch(x){const r=await c.match(key);if(r)return r;throw x}finally{clearTimeout(t)}})())});
