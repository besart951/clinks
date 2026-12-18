<!--
	The patient's progress notes as SOAP (subjective, objective, assessment, plan), newest first and open. Someone who
	may write the file adds today's note here; notes are never changed afterwards.
-->
<script lang="ts">
	import Notebook from '@lucide/svelte/icons/notebook';
	import Plus from '@lucide/svelte/icons/plus';
	import { fieldMode } from '@clinks/domain/field-mode';
	import type { PartyId } from '@clinks/domain/ids';
	import type { ClinicalNote } from '@clinks/domain/physio';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import SoapNote from '#lib/components/kit/SoapNote.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { NoteForm } from '#lib/features/physio/physio-forms.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { id, notes, form, people }: { id: PartyId; notes: ClinicalNote[]; form: NoteForm; people: PeopleDirectory } =
		$props();
	const workspace = useWorkspace();
	const canWrite = $derived(fieldMode(workspace.session, 'physio.write') === 'edit');
	let composing = $state(false);
	const soapLabels = {
		subjective: workspace.t('ui.ws.physio.subjective'),
		objective: workspace.t('ui.ws.physio.objective'),
		assessment: workspace.t('ui.ws.physio.assessment'),
		plan: workspace.t('ui.ws.physio.plan'),
	};

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (await form.save(id)) composing = false;
	}
</script>

<AccordionSection
	section={{
		id: 'patient.notes',
		icon: Notebook,
		title: workspace.t('ui.ws.physio.progress_notes'),
		count: notes.length,
	}}
>
	{#snippet tools()}
		{#if canWrite && !composing}<Button variant="ghost" size="sm" onclick={() => (composing = true)}>
				<Plus class="size-4" />{workspace.t('ui.ws.physio.note_for', {
					date: workspace.i18n.format(new Date(), { weekday: 'short', day: 'numeric', month: 'short' }),
				})}
			</Button>{/if}
	{/snippet}
	{#if composing}
		<form class="bg-sunken mb-2 grid gap-2 rounded-lg border p-3" onsubmit={save}>
			{#each [['subjective', 'S'], ['objective', 'O'], ['assessment', 'A'], ['plan', 'P']] as const as [field, letter] (field)}
				<label class="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-2">
					<span
						class="bg-muted text-muted-foreground mt-1.5 grid size-5 place-items-center rounded text-[11px] font-semibold"
						title={workspace.t(`ui.ws.physio.${field}`)}
					>
						{letter}
					</span>
					<Textarea
						rows={2}
						class="bg-field min-h-0"
						bind:value={form[field]}
						placeholder={workspace.t(`ui.ws.physio.${field}`)}
						{@attach (node) => {
							if (field === 'subjective') node.focus();
						}}
					/>
				</label>
			{/each}
			<div class="flex items-center justify-end gap-2">
				<Input
					type="date"
					class="mr-auto h-8 w-40"
					bind:value={form.date}
					aria-label={workspace.t('ui.ws.calendar.date')}
				/>
				<Button variant="ghost" size="sm" type="button" onclick={() => (composing = false)}>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button size="sm" type="submit" disabled={form.busy || form.empty}>
					{workspace.t('ui.save')}
				</Button>
			</div>
		</form>
	{/if}
	<div class="grid">
		{#each notes as note, index (note.id)}
			<SoapNote
				{note}
				meta={{ author: people.get(note.authorId)?.name ?? '', labels: soapLabels, open: index === 0 }}
			/>
		{:else}
			{#if !composing}<p class="text-muted-foreground px-1 text-sm">
					{workspace.t('ui.ws.physio.no_notes')}
				</p>{/if}
		{/each}
	</div>
</AccordionSection>
