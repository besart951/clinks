import { mount } from 'svelte';
import PublicBookingPage from '../../src/lib/components/booking/PublicBookingPage.svelte';
import { remotePublicBooking } from '../../src/lib/data/public-booking.ts';
import '../../src/app.css';

const target = document.getElementById('booking')!;
const url = new URL(location.href);
const [key, hashQuery = ''] = url.hash.slice(1).split('?');
const query = new URLSearchParams(url.search);
for (const [name, value] of new URLSearchParams(hashQuery)) query.set(name, value);
mount(PublicBookingPage, {
	target,
	props: {
		route: { key: key ?? '', query },
		embed: true,
		repository: (lang) => remotePublicBooking(url.origin + '/embed/api', lang),
	},
});

if (window.parent !== window) {
	let reported = 0;
	const observer = new ResizeObserver(() => {
		const height = Math.ceil(target.getBoundingClientRect().height);
		if (height > 0 && Math.abs(height - reported) > 1) {
			reported = height;
			window.parent.postMessage({ type: 'clinks:booking:resize', height }, '*');
		}
	});
	observer.observe(target);
	window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
}
