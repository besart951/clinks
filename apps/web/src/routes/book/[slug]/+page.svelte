<script lang="ts">
	import { page } from '$app/state';
	import { routeQuery } from '#lib/navigation';
	import PublicBookingPage from '#lib/components/booking/PublicBookingPage.svelte';
</script>

<PublicBookingPage route={{ key: page.params.slug ?? '', query: routeQuery(page.url) }} />
