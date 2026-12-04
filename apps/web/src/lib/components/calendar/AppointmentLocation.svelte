<script lang="ts">
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Pencil from '@lucide/svelte/icons/pencil';
	import LocateFixed from '@lucide/svelte/icons/locate-fixed';
	import X from '@lucide/svelte/icons/x';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import type { AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AppointmentRow from './AppointmentRow.svelte';

	/**
	 * Where: a filled-in location reads as one line with where it came from; a click makes it editable, with the
	 * client's address one click away again. An empty location is a field right away.
	 */
	let { form, clientAddress, canWrite }: { form: AppointmentFormModel; clientAddress: string; canWrite: boolean } =
		$props();
	const workspace = useWorkspace();
	let editing = $state(false);
	const summary = $derived(!!form.value.location && !editing);

	function focus(input: HTMLInputElement) {
		input.focus();
		input.select();
	}
	function leave(event: FocusEvent & { currentTarget: HTMLElement }) {
		// Leaving the field and its buttons shows the summary again.
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) editing = false;
	}
</script>

<AppointmentRow icon={MapPin}>
	{#if summary}
		<button
			type="button"
			class="group hover:bg-muted/60 -mx-2.5 flex min-h-9 items-center justify-between gap-2 rounded-lg px-2.5 text-left disabled:cursor-default disabled:hover:bg-transparent"
			disabled={!canWrite}
			aria-label={workspace.t('ui.ws.calendar.change_location', { location: form.value.location })}
			onclick={() => (editing = true)}
		>
			<span class="flex min-w-0 items-center gap-2">
				<span class="truncate text-sm">{form.value.location}</span>
				<Badge variant="secondary">
					{workspace.t(form.locationFromClient ? 'ui.ws.calendar.location_client' : 'ui.ws.calendar.location_custom')}
				</Badge>
			</span>
			{#if canWrite}<span
					class="text-muted-foreground flex shrink-0 items-center gap-1 text-xs opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
					aria-hidden="true"
				>
					<Pencil class="size-3" />{workspace.t('ui.ws.calendar.change')}
				</span>{/if}
		</button>
	{:else}
		<div class="grid gap-1.5" onfocusout={leave}>
			<label for="a-location" class="text-muted-foreground text-xs font-medium">
				{workspace.t('ui.ws.calendar.location')}
			</label>
			<InputGroup.Root>
				<InputGroup.Input
					id="a-location"
					value={form.value.location}
					readonly={!canWrite}
					placeholder={workspace.t('ui.ws.calendar.location_placeholder')}
					oninput={(event) => form.setLocation(event.currentTarget.value)}
					{@attach (input: HTMLInputElement) => {
						if (editing) focus(input);
					}}
				/>
				{#if canWrite}
					<InputGroup.Addon align="inline-end">
						{#if clientAddress && form.value.location !== clientAddress}<InputGroup.Button
								size="icon-xs"
								aria-label={workspace.t('ui.ws.calendar.use_client_address')}
								title={workspace.t('ui.ws.calendar.use_client_address')}
								onclick={() => {
									form.chooseParty(form.value.partyId, clientAddress);
									editing = false;
								}}
							>
								<LocateFixed />
							</InputGroup.Button>{/if}
						{#if form.value.location}<InputGroup.Button
								size="icon-xs"
								aria-label={workspace.t('ui.ws.calendar.remove_location')}
								title={workspace.t('ui.ws.calendar.remove_location')}
								onclick={() => form.setLocation('')}
							>
								<X />
							</InputGroup.Button>{/if}
					</InputGroup.Addon>
				{/if}
			</InputGroup.Root>
		</div>
	{/if}
</AppointmentRow>
