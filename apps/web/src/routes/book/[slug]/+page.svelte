<script lang="ts">
	import { page } from '$app/state';
	import Calendar from '@lucide/svelte/icons/calendar';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { publicBookingRepository } from '#lib/data/public-booking';
	const ws = useWorkspace();
	const load = $derived(
		publicBookingRepository({ t: (key) => ws.t(key), locale: () => ws.i18n.locale }).then((api) =>
			api.details(page.params.slug ?? ''),
		),
	);
</script>

<PublicCard icon={Calendar} title={ws.t('mail.booking.book')}>
	{#await load}<p role="status">{ws.t('ui.loading')}</p>
	{:then view}
		<h2 class="font-semibold">{view.practice.name}</h2>
		{#if view.practice.introText}<p>{view.practice.introText}</p>{/if}
		<ul class="space-y-2">
			{#each view.bookingTypes as type (type.id)}<li>
					<strong>{type.name}</strong> · {ws.t('ui.ws.booking.duration_minutes', { count: type.durationMinutes })}
				</li>{/each}
		</ul>
		{#if view.practice.phone}<a class="text-primary underline" href={'tel:' + view.practice.phone}>
				{ws.t('ui.ws.field.phone')} · {view.practice.phone}
			</a>{/if}
	{:catch error}<p role="alert">{error.message ?? ws.t('error.ws.unavailable')}</p>{/await}
</PublicCard>
