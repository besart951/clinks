<!-- A series of appointments for the patient: from a first date, on chosen weekdays, with a preview of the dates. -->
<script lang="ts">
	import { physioServices } from '@clinks/domain/appointments';
	import type { PartyId } from '@clinks/domain/ids';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { SeriesForm } from '#lib/features/physio/series-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Start the form with `form.start(…)`, then open the dialog. */
	let {
		open = $bindable(false),
		form,
		patient,
		people,
	}: { open?: boolean; form: SeriesForm; patient: { id: PartyId; name: string }; people: Person[] } = $props();
	const workspace = useWorkspace();
	/** Monday to Saturday. */
	const weekdays = [1, 2, 3, 4, 5, 6];

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (await form.save(patient.id, patient.name)) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.physio.plan_series')}</Dialog.Title><Dialog.Description>
				{workspace.t('ui.ws.physio.series_text')}
			</Dialog.Description>
		</Dialog.Header>
		<form id="series-form" class="@container space-y-3" onsubmit={save}>
			<div class="grid gap-3 @min-[19rem]:grid-cols-2 @min-[28rem]:grid-cols-3">
				<FormField id="s-first" label={workspace.t('ui.ws.physio.first_date')}>
					<Input id="s-first" type="date" bind:value={form.firstDate} />
				</FormField>
				<FormField id="s-time" label={workspace.t('ui.ws.physio.time')}>
					<Input id="s-time" type="time" step="300" bind:value={form.time} />
				</FormField>
				<FormField id="s-count" label={workspace.t('ui.ws.physio.count')}>
					<Input id="s-count" type="number" min="1" max="36" bind:value={form.count} />
				</FormField>
			</div>
			<fieldset class="space-y-1.5">
				<legend class="text-sm font-medium">{workspace.t('ui.ws.physio.weekdays')}</legend>
				<div class="flex flex-wrap gap-1">
					{#each weekdays as day (day)}<Button
							type="button"
							size="sm"
							variant={form.weekdays.includes(day) ? 'default' : 'outline'}
							aria-pressed={form.weekdays.includes(day)}
							onclick={() => form.toggleWeekday(day)}
						>
							{workspace.i18n.format(new Date(2024, 0, day), { weekday: 'short' })}
						</Button>{/each}
				</div>
			</fieldset>
			<div class="grid gap-3 @sm:grid-cols-2">
				<FormField id="s-service" label={workspace.t('ui.ws.calendar.service')}>
					<Choice
						field={{ id: 's-service' }}
						bind:value={form.service}
						options={physioServices.map((service) => ({
							value: service,
							label: workspace.t(`ui.ws.physio.service.${service}`),
						}))}
					/>
				</FormField>
				<FormField id="s-assignee" label={workspace.t('ui.ws.calendar.assignee')}>
					<Choice
						field={{ searchable: true, id: 's-assignee' }}
						value={form.assigneeId ?? ''}
						options={people.map((person) => ({ value: person.id, label: person.name }))}
						onchange={(value) => (form.assigneeId = (value || null) as typeof form.assigneeId)}
					/>
				</FormField>
			</div>
			<p class="text-muted-foreground text-sm">
				{workspace.t('ui.ws.physio.series_preview', {
					count: form.preview.length,
					first: form.preview[0] ? workspace.i18n.dateTime(form.preview[0].start) : '—',
					last: form.preview.at(-1) ? workspace.i18n.date(form.preview.at(-1)!.start) : '—',
				})}
			</p>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (open = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="series-form"
				disabled={form.busy || form.preview.length === 0}
			>
				{workspace.t('ui.ws.physio.create_series')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
