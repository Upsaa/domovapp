/** Минава на новата версия: новият service worker поема и страницата се презарежда. */
export async function applyUpdate(): Promise<void> {
	const reg = await navigator.serviceWorker?.getRegistration();
	if (reg) {
		await reg.update().catch(() => {});
		const next = reg.waiting ?? reg.installing;
		if (next) {
			navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
			const skip = () => next.postMessage('skip-waiting');
			if (next.state === 'installed') skip();
			else next.addEventListener('statechange', () => next.state === 'installed' && skip());
			return;
		}
	}
	location.reload();
}
