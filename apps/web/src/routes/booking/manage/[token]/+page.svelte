<script lang="ts">
	import { page } from '$app/state';
	import Calendar from '@lucide/svelte/icons/calendar';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { publicBookingRepository } from '#lib/data/public-booking';
	const ws = useWorkspace(),
		repo = publicBookingRepository({ t: (key) => ws.t(key), locale: () => ws.i18n.locale });
	const token = $derived(page.params.token ?? '');
	let refresh = $state(0),
		busy = $state(false),
		error = $state('');
	function load(key: string, _revision: number) {
		return repo.then((api) => api.manage(key));
	}
	const result = $derived(load(token, refresh));
	async function cancel(id: string) {
		busy = true;
		error = '';
		try {
			await (await repo).cancel(token, id);
			refresh++;
		} catch (e) {
			error = e && typeof e === 'object' && 'message' in e ? String(e.message) : ws.t('error.ws.unavailable');
		} finally {
			busy = false;
		}
	}
</script>

<PublicCard icon={Calendar} title={ws.t('mail.booking.manage')}>
	{#if error}<p role="alert">{error}</p>{/if}
	{#await result}<p role="status">{ws.t('ui.loading')}</p>{:then view}
		<h2 class="font-semibold">{view.practiceName}</h2>
		{#each view.appointments as visit (visit.appointmentId)}<section class="space-y-2 border-t py-3">
				<time datetime={visit.startsAt}>
					{new Intl.DateTimeFormat(ws.i18n.locale, {
						timeZone: 'Europe/Zurich',
						dateStyle: 'long',
						timeStyle: 'short',
					}).format(new Date(visit.startsAt))}
				</time>
				<p>{ws.t('ui.ws.appointment.status.' + visit.status)}</p>
				{#if visit.canSelfManage}<details>
						<summary>{ws.t('ui.ws.booking.cancel_visit')}</summary><Button
							class="mt-2"
							disabled={busy}
							variant="destructive"
							onclick={() => cancel(visit.appointmentId)}
						>
							{ws.t('ui.ws.booking.confirm_cancel')}
						</Button>
					</details>{/if}
			</section>{/each}
		{#if view.phone}<a class="text-primary underline" href={'tel:' + view.phone}>
				{ws.t('ui.ws.field.phone')} · {view.phone}
			</a>{/if}
	{:catch e}<p role="alert">{e.message ?? ws.t('error.ws.unavailable')}</p>{/await}
</PublicCard>
