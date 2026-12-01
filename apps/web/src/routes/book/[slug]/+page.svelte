<script lang="ts">
	import { page } from '$app/state';
	import { routeQuery } from '#lib/navigation';
	import { publicBookingRepository } from '#lib/data/public-booking-adapter';
	import PublicBookingPage from '#lib/components/booking/PublicBookingPage.svelte';
</script>

<PublicBookingPage
	repository={publicBookingRepository}
	route={{ key: page.params.slug ?? '', query: routeQuery(page.url) }}
/>
