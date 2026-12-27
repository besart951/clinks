<!--
	One visit of the own plan, at a glance: time, client, service, the address that opens the route and the two things
	to record. Whom to call and the visit's note wait behind «Kontakte ▾».
-->
<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Phone from '@lucide/svelte/icons/phone';
	import { Button } from '@clinks/ui/components/ui/button';
	import { formatAddress } from '@clinks/domain/address';
	import { minutesBetween } from '@clinks/domain/dates';
	import type { Appointment } from '@clinks/domain/appointments';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import type { MyVisitsModel } from '#lib/features/spitex/my-visits.svelte';
	import { directionsUrl } from '#lib/maps';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		visit,
		model,
		onrecord,
	}: {
		visit: Appointment;
		model: MyVisitsModel;
		/** Services are recorded once the visit has begun; null before. */
		onrecord: ((view: 'services' | 'care') => void) | null;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let open = $state(false);
	const client = $derived(model.client(visit));
	const heading = $derived(headingOf(workspace, visit, client?.displayName));
	const address = $derived(client ? formatAddress(client.address) : visit.location);
	const change = $derived(model.change(visit));
	const care = $derived(model.careContacts(visit));
	const cancelled = $derived(visit.status === 'cancelled');
	const detail = $derived(
		[
			heading.detail,
			visit.arrivalWindow &&
				workspace.t('ui.ws.spitex.window', { window: `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}` }),
		]
			.filter(Boolean)
			.join(' · '),
	);
	const contacts = $derived(!!client?.phone || care.length > 0);
	const more = $derived(contacts || !!visit.notes);
	const moreLabel = $derived(
		contacts && visit.notes ? 'ui.ws.visits.contacts_notes' : contacts ? 'ui.ws.visits.contacts' : 'ui.ws.visits.note',
	);
</script>

<li
	class="bg-card grid content-start gap-2 rounded-xl border p-3 max-md:py-2 max-md:gap-1 {cancelled
		? 'opacity-60'
		: ''}"
>
	<div class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3">
		<div class="text-sm leading-tight tabular-nums">
			<b class="block font-semibold {cancelled ? 'line-through' : ''}">{workspace.i18n.time(visit.start)}</b>
			<span class="text-muted-foreground block">{workspace.i18n.time(visit.end)}</span>
			<span class="text-muted-foreground mt-0.5 block text-xs">{minutesBetween(visit.start, visit.end)} min</span>
		</div>
		<div class="grid min-w-0 content-start gap-0.5 text-sm max-md:gap-0 max-md:leading-[1.125rem]">
			<p class="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
				<span class="[overflow-wrap:anywhere] {cancelled ? 'line-through' : ''}">{heading.name}</span>
				{#if cancelled}
					<span class="bg-muted rounded px-1.5 py-0.5 text-xs font-medium">
						{workspace.t('ui.ws.visits.cancelled')}
					</span>
				{:else if change}
					<span class="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
						{workspace.t(`ui.ws.visits.${change}`)}
					</span>
				{/if}
			</p>
			{#if detail}<p class="text-muted-foreground max-md:text-[0.8125rem] max-md:leading-4">{detail}</p>{/if}
			{#if address}
				<a
					class="inline-flex w-fit items-start gap-1 underline-offset-2 hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center"
					href={directionsUrl(address)}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={workspace.t('ui.ws.maps.navigate', { place: address })}
				>
					<MapPin class="text-muted-foreground mt-0.5 size-3.5 shrink-0 pointer-coarse:mt-0" aria-hidden="true" />
					<span class="[overflow-wrap:anywhere]">{address}</span>
				</a>
			{/if}
		</div>
	</div>
	{#if onrecord || more}
		<div class="flex flex-wrap items-center gap-2">
			{#if onrecord}
				<Button
					variant="outline"
					size="sm"
					class="flex-1 pointer-coarse:min-h-11"
					aria-label={workspace.t('ui.ws.care.record')}
					onclick={() => onrecord('services')}
				>
					<ClipboardCheck class="size-4" />{workspace.t('ui.ws.visits.services_short')}
				</Button>
				<Button
					variant="outline"
					size="sm"
					class="flex-1 pointer-coarse:min-h-11"
					aria-label={workspace.t('ui.ws.record.vital_record')}
					onclick={() => onrecord('care')}
				>
					<HeartPulse class="size-4" />{workspace.t('ui.ws.visits.vitals_short')}
				</Button>
			{/if}
			{#if more}
				<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground ms-auto pointer-coarse:min-h-11"
					aria-expanded={open}
					aria-controls="{uid}-contacts"
					onclick={() => (open = !open)}
				>
					{workspace.t(moreLabel)}
					<ChevronDown class="size-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" />
				</Button>
			{/if}
		</div>
	{/if}
	{#if more}
		<div id="{uid}-contacts" class="grid gap-1 border-t pt-2 text-sm" hidden={!open}>
			{#if client?.phone}
				<p>
					<a class="inline-flex items-center gap-1.5 hover:underline pointer-coarse:min-h-11" href="tel:{client.phone}">
						<Phone class="text-muted-foreground size-3.5" />{client.phone}
					</a>
				</p>
			{/if}
			{#each care as contact (contact.id)}
				<p class="flex flex-wrap items-center gap-x-1.5">
					<span class="text-muted-foreground">
						{workspace.t(contact.kind === 'gp' ? 'ui.ws.link.gp' : 'ui.ws.link.emergency')}:
					</span>
					<span>{contact.name}</span>
					{#if contact.phone}<a
							class="inline-flex items-center gap-1.5 hover:underline pointer-coarse:min-h-11"
							href="tel:{contact.phone}"
							aria-label={workspace.t('ui.ws.link.call', { name: contact.name, phone: contact.phone })}
						>
							<Phone class="text-muted-foreground size-3.5" />{contact.phone}
						</a>{/if}
				</p>
			{/each}
			{#if visit.notes}<p class="bg-muted rounded-md px-2 py-1.5 whitespace-pre-wrap">{visit.notes}</p>{/if}
		</div>
	{/if}
</li>
