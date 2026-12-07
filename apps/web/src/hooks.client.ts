import type { ClientInit } from '@sveltejs/kit/hooks';

export const init: ClientInit = () => {
	if (location.href === 'https://www.clinks.ch/' && navigator.onLine && matchMedia('(display-mode: browser)').matches) {
		// The fragment is only visible in the browser. Let the new document take over
		// before the workspace router can replace the bare URL with its login route.
		return new Promise<never>(() => location.replace('https://clinks.ch/'));
	}
};
