<script lang="ts">
	import { page } from '$app/state';
	import PublicManagePage from '#lib/components/booking/PublicManagePage.svelte';
</script>

<PublicManagePage token={page.params.token ?? ''} />
