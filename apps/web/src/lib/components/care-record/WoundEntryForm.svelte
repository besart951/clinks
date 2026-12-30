<script lang="ts">
	import type { StoredDocument } from '@clinks/domain/documents';
	import type { DocumentId, WoundId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { WoundEntryInput } from '#lib/features/care/record-actions';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A dressing change: size in mm, condition, material, how often it is changed and optionally a photo. */
	let {
		entry,
		onsave,
	}: {
		entry: { woundId: WoundId; photos: StoredDocument[]; material: string; changeEveryDays: number | null };
		onsave: (input: WoundEntryInput) => Promise<unknown>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	let length = $state(''),
		width = $state(''),
		condition = $state(''),
		material = $state(entry.material),
		every = $state(entry.changeEveryDays ? String(entry.changeEveryDays) : ''),
		photo = $state(''),
		error = $state(''),
		busy = $state(false);
	const whole = (text: string) => (text.trim() ? Number(text) : null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const numbers = [whole(length), whole(width), whole(every)];
		if (numbers.some((value) => value !== null && !Number.isInteger(value)))
			return void (error = workspace.t('error.validation'));
		busy = true;
		error = '';
		try {
			await onsave({
				woundId: entry.woundId,
				lengthMm: numbers[0],
				widthMm: numbers[1],
				condition: condition.trim(),
				material: material.trim(),
				changeEveryDays: numbers[2],
				photoDocumentId: (photo || null) as DocumentId | null,
			});
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="grid gap-3" onsubmit={submit}>
	<div class="grid grid-cols-3 items-end gap-3">
		<FormField id="{uid}-length" label={workspace.t('ui.ws.record.wound_length')}>
			<Input id="{uid}-length" inputmode="numeric" class="h-11" bind:value={length} />
		</FormField>
		<FormField id="{uid}-width" label={workspace.t('ui.ws.record.wound_width')}>
			<Input id="{uid}-width" inputmode="numeric" class="h-11" bind:value={width} />
		</FormField>
		<FormField id="{uid}-every" label={workspace.t('ui.ws.record.wound_every')}>
			<Input id="{uid}-every" inputmode="numeric" class="h-11" bind:value={every} />
		</FormField>
	</div>
	<FormField id="{uid}-condition" label={workspace.t('ui.ws.record.wound_condition')}>
		<Input id="{uid}-condition" bind:value={condition} />
	</FormField>
	<FormField id="{uid}-material" label={workspace.t('ui.ws.record.wound_material')}>
		<Input id="{uid}-material" bind:value={material} />
	</FormField>
	{#if entry.photos.length}
		<FormField
			id="{uid}-photo"
			label={workspace.t('ui.ws.record.wound_photo')}
			feedback={{ hint: workspace.t('ui.ws.record.wound_photo_hint') }}
		>
			<Choice
				field={{ id: `${uid}-photo` }}
				bind:value={photo}
				options={[
					{ value: '', label: workspace.t('ui.ws.record.wound_photo_none') },
					...entry.photos.map((doc) => ({ value: doc.id, label: doc.name })),
				]}
			/>
		</FormField>
	{/if}
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<Button type="submit" class="justify-self-start" disabled={busy}>
		{workspace.t('ui.ws.record.wound_entry_save')}
	</Button>
</form>
