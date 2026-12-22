// Маха старото приложение от браузъра: изчиства запазените страници и показва съобщението за новия адрес.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
	e.waitUntil(
		(async () => {
			for (const k of await caches.keys()) if (k.startsWith('domovapp-')) await caches.delete(k);
			await self.registration.unregister();
			for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
		})()
	);
});
