/* Offline cache. App files are fetched network-first so updates show on the next launch;
   large data and audio files are cache-first. */
const V="hta-v18";
const DICT="hta-dict-1"; /* dictionary shards: kept across app updates; bump only when dict/ data changes */
const CORE=["./","index.html","app.js","phrases.js","words.js","topics.js","audio.js","manifest.webmanifest","apple-touch-icon.png","icon-192.png","icon-512.png"];
const FRESH=/(\/|index\.html|app\.js|phrases\.js|words\.js|topics\.js|manifest\.webmanifest)$/;
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!==DICT).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
function put(r,res,name){if(res&&(res.ok||res.type==="opaque")){const cp=res.clone();caches.open(name||V).then(c=>c.put(r,cp))}return res}
self.addEventListener("fetch",e=>{
  const r=e.request;if(r.method!=="GET")return;
  const url=new URL(r.url);
  if(url.origin===location.origin&&url.pathname.includes("/dict/")){
    e.respondWith(caches.open(DICT).then(c=>c.match(r,{ignoreSearch:true})).then(hit=>hit||fetch(r).then(res=>put(r,res,DICT))));return;
  }
  if(url.origin===location.origin&&FRESH.test(url.pathname)){
    e.respondWith(new Promise(resolve=>{
      let done=false;
      const fallback=()=>caches.match(r,{ignoreSearch:true}).then(hit=>{if(!done&&hit){done=true;resolve(hit)}return hit});
      const timer=setTimeout(fallback,3500);
      fetch(r).then(res=>res.ok?res.clone().arrayBuffer().then(()=>res):res)
        .then(res=>{clearTimeout(timer);put(r,res);if(!done){done=true;resolve(res)}})
        .catch(()=>{clearTimeout(timer);fallback().then(hit=>{if(!done){done=true;resolve(hit||Response.error())}})});
    }));
    return;
  }
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(hit=>hit||fetch(r).then(res=>put(r,res))));
});
