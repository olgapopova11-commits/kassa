const C='fin-v35'; const FILES=['./','index.html','fin.css','app.js','parse.js','manifest.json','../supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))); self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fin-')&&x!==C&&x!=='fin-share').map(x=>caches.delete(x))))); self.clients.claim();});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  // «Поделиться» → Финансы: принимаем файлы и открываем импорт
  if(e.request.method==='POST'&&u.pathname.endsWith('/finance/share')){
    e.respondWith((async()=>{const fd=await e.request.formData(); const files=fd.getAll('files').filter(f=>f&&f.name);
      const c=await caches.open('fin-share'); for(const k of await c.keys()) await c.delete(k);
      let i=0; for(const f of files){ await c.put(new Request('./shared/'+(i++)), new Response(f,{headers:{'x-name':encodeURIComponent(f.name),'content-type':f.type||'application/octet-stream'}})); }
      return Response.redirect('./#import-shared',303);})());
    return;
  }
  if(u.origin!==location.origin||e.request.method!=='GET'||!u.pathname.includes('/finance/')&&!u.pathname.endsWith('/supabase.js')) return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{const cp=r.clone(); caches.open(C).then(c=>c.put(e.request,cp)); return r;}).catch(()=>caches.match(e.request)));});
