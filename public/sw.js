const CACHE_NAME = "ledger-static-shell-v1";
const SHARE_DB_NAME = "ledger-share-target";
const SHARE_STORE_NAME = "receipts";
const MAX_SHARED_FILE_SIZE = 4 * 1024 * 1024;
const MAX_SHARED_FILE_AGE = 24 * 60 * 60 * 1000;
const PRECACHE_URLS = [
  "/offline",
  "/icons/ledger-192.png",
  "/icons/ledger-512.png",
  "/icons/ledger-maskable-512.png",
];

function openShareDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SHARE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SHARE_STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeSharedReceipt(file) {
  const id = crypto.randomUUID();
  const database = await openShareDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(SHARE_STORE_NAME, "readwrite");
    const store = transaction.objectStore(SHARE_STORE_NAME);
    const existing = store.getAll();
    existing.onsuccess = () => {
      const createdAt = Date.now();
      existing.result.forEach((record) => {
        if (createdAt - (record.createdAt || 0) > MAX_SHARED_FILE_AGE) store.delete(record.id);
      });
      store.put({
        id,
        file,
        name: file.name,
        type: file.type,
        createdAt,
      });
    };
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error);
    };
  });
  return id;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/share-target") return;

  event.respondWith((async () => {
    try {
      const formData = await request.formData();
      const file = formData.getAll("receipt").find((value) => value instanceof File);
      if (!file || file.size < 1) {
        return Response.redirect(new URL("/scan?shareError=missing", self.location.origin), 303);
      }
      if (file.size > MAX_SHARED_FILE_SIZE) {
        return Response.redirect(new URL("/scan?shareError=too-large", self.location.origin), 303);
      }

      const id = await storeSharedReceipt(file);
      return Response.redirect(new URL(`/scan?sharedReceipt=${encodeURIComponent(id)}`, self.location.origin), 303);
    } catch (error) {
      console.error("Could not receive shared receipt", error);
      return Response.redirect(new URL("/scan?shareError=unavailable", self.location.origin), 303);
    }
  })());
});

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("ledger-static-shell-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url ?? "/budgets", self.location.origin);
  if (targetUrl.origin !== self.location.origin) targetUrl.href = new URL("/budgets", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      if (clients.length > 0) {
        await clients[0].navigate(targetUrl.href);
        await clients[0].focus();
      } else {
        await self.clients.openWindow(targetUrl.href);
      }
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (
        await caches.match("/offline") ||
        new Response("Ledger is offline. Reconnect and try again.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      )),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const responseCopy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, responseCopy));
        }
        return response;
      })),
    );
  }
});
