<script lang="ts">
	import { page } from '$app/state';
	import { routeQuery } from '#lib/navigation';
	import GuestSigningPage from '#lib/components/contracts/GuestSigningPage.svelte';
</script>

<GuestSigningPage token={page.params.token ?? ''} kiosk={routeQuery(page.url).get('kiosk') === '1'} />
