/* Deutsch mit Herrn Martin : garde les pages et les polices sur l'appareil.
   - Avec une bonne connexion : toujours la dernière version en ligne.
   - Connexion lente (plus de 2 s) ou absente : la version gardée sur l'appareil.
   Rien à modifier ici quand une page change. Nouvel atelier : ajouter son adresse dans PAGES. */
const CACHE = "hm-deutsch-1";
const PAGES = ["./", "lesen", "schreiben", "aussprache", "quest", "wortduell", "starkeverben", "poesie",
               "manifest.json", "icon.png", "icon-192.png"];
const ATTENTE = 2000;

const sansQuery = u => { const x = new URL(u); x.search = ""; x.hash = ""; return x.href; };

/* « lesen » est redirigé vers « lesen/ » : on range la page sous son adresse finale, en copie propre */
async function ranger(cle, rep) {
  const c = await caches.open(CACHE);
  await c.put(cle, new Response(await rep.blob(), { status: 200, headers: rep.headers }));
}

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(Promise.allSettled(PAGES.map(async p => {
    const r = await fetch(new URL(p, self.registration.scope), { cache: "no-cache" });
    if (r.ok) await ranger(sansQuery(r.url), r);      /* un atelier absent n'empêche pas les autres */
  })));
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("hm-deutsch-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function garde(url) {
  const c = await caches.open(CACHE), r = await c.match(url);
  if (r) return r;
  if (!url.endsWith("/") && await c.match(url + "/")) return Response.redirect(url + "/", 302);
  return null;
}

async function reseauDabord(e) {
  const cle = sansQuery(e.request.url);
  const net = fetch(e.request, { cache: "no-cache" }).then(async r => {
    if (r.status === 200 && r.type === "basic" && !r.redirected) {
      const copie = r.clone();
      e.waitUntil(ranger(cle, copie).catch(() => {}));
    }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const local = await garde(cle);
  if (!local) return net;
  return Promise.race([
    net.then(r => r.status >= 500 ? local : r, () => local),
    new Promise(ok => setTimeout(() => ok(local), ATTENTE))
  ]);
}

/* polices : celles de l'appareil tout de suite ; la feuille de style se met à jour en arrière-plan */
async function police(e, fixe) {
  const c = await caches.open(CACHE), url = e.request.url, local = await c.match(url);
  if (local && fixe) return local;
  const net = fetch(url, { mode: "cors", credentials: "omit" }).then(async r => {
    if (r.ok) await c.put(url, r.clone());
    return r;
  });
  if (local) { e.waitUntil(net.catch(() => {})); return local; }
  return net;
}

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || r.headers.has("range")) return;
  if (u.hostname === "fonts.gstatic.com") return e.respondWith(police(e, true));
  if (u.hostname === "fonts.googleapis.com") return e.respondWith(police(e, false));
  if (u.origin === self.location.origin) e.respondWith(reseauDabord(e));
});
