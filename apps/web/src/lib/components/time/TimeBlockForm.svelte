<script lang="ts">
	import { untrack } from 'svelte';
	import { workBlockKinds, isWorkBlockKind, type WorkBlockKind } from '@clinks/domain/work-time';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import { workBlockKindLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	export type BlockInput = { from: string; to: string | null; kind: WorkBlockKind; note: string };

	/** Times, kind and note of one block, inline: a running block keeps its open end. */
	let {
		initial,
		submitLabel,
		onsubmit,
		oncancel,
	}: {
		initial: BlockInput;
		submitLabel: string;
		onsubmit: (input: BlockInput) => Promise<void>;
		oncancel: () => void;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let draft = $state(untrack(() => ({ ...initial }))),
		error = $state(''),
		busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = '';
		try {
			await onsubmit($state.snapshot(draft));
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="bg-muted/40 grid gap-2 rounded-lg border p-3" onsubmit={submit}>
	<div class="flex flex-wrap items-end gap-2">
		<label class="grid gap-1 text-xs font-medium" for="{uid}-from">
			{workspace.t('ui.ws.time.from')}
			<Input id="{uid}-from" type="time" required class="h-9 w-28 tabular-nums" bind:value={draft.from} />
		</label>
		<label class="grid gap-1 text-xs font-medium" for="{uid}-to">
			{workspace.t('ui.ws.time.to')}
			{#if draft.to === null}<span id="{uid}-to" class="text-muted-foreground flex h-9 items-center px-2 text-sm">
					{workspace.t('ui.ws.time.running')}
				</span>
			{:else}<Input id="{uid}-to" type="time" required class="h-9 w-28 tabular-nums" bind:value={draft.to} />{/if}
		</label>
		<div class="grid gap-1 text-xs font-medium">
			<span id="{uid}-kind">{workspace.t('ui.ws.time.kind_label')}</span>
			<Choice
				field={{ size: 'sm', class: 'w-32', label: workspace.t('ui.ws.time.kind_label') }}
				value={draft.kind}
				options={workBlockKinds.map((k) => ({ value: k, label: workspace.t(workBlockKindLabels[k]) }))}
				onchange={(value) => {
					if (isWorkBlockKind(value)) draft.kind = value;
				}}
			/>
		</div>
		<label class="grid min-w-40 flex-1 gap-1 text-xs font-medium" for="{uid}-note">
			{workspace.t('ui.ws.time.note')}
			<Input
				id="{uid}-note"
				class="h-9"
				maxlength={200}
				placeholder={workspace.t('ui.ws.time.note_placeholder')}
				bind:value={draft.note}
			/>
		</label>
	</div>
	{#if error}<p class="text-destructive text-xs" role="alert">{error}</p>{/if}
	<div class="flex justify-end gap-2">
		<Button type="button" variant="ghost" size="sm" onclick={oncancel}>{workspace.t('ui.ws.cancel')}</Button>
		<Button type="submit" size="sm" disabled={busy}>{submitLabel}</Button>
	</div>
</form>
