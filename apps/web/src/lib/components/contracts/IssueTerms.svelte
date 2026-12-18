<script lang="ts">
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import type { IssueModel } from '#lib/features/contracts/issue.svelte';
	import { placeholderLabel } from '#lib/features/contracts/placeholders';
	import { useWorkspace } from '#lib/workspace.svelte';
	import FormField from '../common/FormField.svelte';

	let { model, review = false }: { model: IssueModel; review?: boolean } = $props();
	const workspace = useWorkspace(),
		uid = $props.id();
	const label = (key: string) => placeholderLabel(workspace.t.bind(workspace), key);
</script>

{#if review}
	<section class="min-w-0 rounded-lg border p-3">
		<h3 class="mb-2 text-sm font-medium">{workspace.t('ui.ws.contract.preview_terms')}</h3>
		<dl class="grid gap-2 text-sm [overflow-wrap:anywhere]">
			{#each model.termKeys as key (key)}
				<div>
					<dt class="text-muted-foreground">{label(key)}</dt>
					<dd class="whitespace-pre-wrap">{model.values[key]}</dd>
				</div>
			{/each}
		</dl>
	</section>
{:else}
	<fieldset class="grid min-w-0 gap-3 rounded-lg border p-3">
		<legend class="px-1 text-sm font-semibold">{workspace.t('ui.ws.contract.review_terms')}</legend>
		<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.contract.terms_required')}</p>
		{#each model.termKeys as key (key)}
			{@const id = uid + key.replace('.', '-')}
			<FormField {id} label={label(key)}>
				{#if key === 'booking.cancellationHours'}
					<Input
						{id}
						name={key}
						class="min-h-11"
						type="number"
						min="0"
						max="168"
						step="1"
						required
						inputmode="numeric"
						value={model.terms[key]}
						oninput={(e) => (model.terms[key] = e.currentTarget.value)}
					/>
				{:else if key === 'pricing.hourlyRate'}
					<Input
						{id}
						name={key}
						class="min-h-11"
						inputmode="decimal"
						pattern={'[0-9]{1,6}([.,][0-9]{1,2})?'}
						required
						bind:value={model.terms[key]}
					/>
				{:else}
					<Textarea {id} name={key} rows={2} required maxlength={1000} bind:value={model.terms[key]} />
				{/if}
			</FormField>
		{/each}
	</fieldset>
{/if}
