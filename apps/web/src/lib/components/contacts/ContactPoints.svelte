<script lang="ts">
	import PhoneInput from '#lib/components/common/PhoneInput.svelte';
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import {
		contactPointChannels,
		contactPointContexts,
		isContactPointChannel,
		isContactPointContext,
	} from '@clinks/domain/party-contact-points';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import InlineField from '#lib/components/kit/InlineField.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import {
		channelInputTypes,
		channelLabels,
		contactPointHref,
		ContactPointsModel,
		pointContextLabels,
		type ContactPointRow,
	} from '#lib/features/contacts/contact-points';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ContactEntryActions from './ContactEntryActions.svelte';
	import ContactEntryForm from './ContactEntryForm.svelte';
	import ContactEntryDetails from './ContactEntryDetails.svelte';

	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';

	/** Every way to reach a contact: e-mail, phone, mobile, fax and website, each for what it is used. */
	let {
		contact,
		parties,
		readonly = false,
		reveal,
	}: { contact: PartyView; parties: readonly PartyView[]; readonly?: boolean; reveal?: SectionReveal } = $props();
	const workspace = useWorkspace();
	const model = new ContactPointsModel(
		workspace,
		() => contact,
		() => parties,
	);
	const editor = model.editor;
	const uid = $props.id();
	const addId = `${uid}-add`;
	// Opened from «Feld hinzufügen»: the section mounts with its add form open.
	untrack(() => {
		if (reveal?.start) editor.addOnce(reveal.done);
	});

	/** Channel and context, the organisation of a work relationship, and the mark of the main entry. */
	function captionOf(row: ContactPointRow): string {
		const { entry } = row;
		return [
			workspace.t(channelLabels[entry.channel]),
			workspace.t(pointContextLabels[entry.context]),
			row.employer,
			entry.label,
			row.main ? workspace.t('ui.ws.entry.main') : null,
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

{#snippet form(returnTo: string)}
	{@const adding = editor.target === 'new'}
	{@const error = editor.fields.value}
	<ContactEntryForm
		{editor}
		{returnTo}
		label={workspace.t(adding ? 'ui.ws.contact_point.add' : 'ui.ws.contact_point.edit')}
	>
		<div
			class="grid gap-3 sm:items-start {adding
				? 'sm:grid-cols-[minmax(0,9rem)_minmax(0,9rem)_minmax(0,1fr)]'
				: 'sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]'}"
		>
			{#if adding}
				<FormField id="{uid}-channel" label={workspace.t('ui.ws.contact_point.channel')}>
					<Choice
						field={{ id: `${uid}-channel` }}
						value={editor.draft.channel}
						onchange={(next) => {
							if (isContactPointChannel(next)) editor.draft.channel = next;
							editor.clear('value');
						}}
						options={contactPointChannels.map((value) => ({ value, label: workspace.t(channelLabels[value]) }))}
					/>
				</FormField>
			{/if}
			<FormField id="{uid}-context" label={workspace.t('ui.ws.entry.context')}>
				<Choice
					field={{ id: `${uid}-context` }}
					value={editor.draft.context}
					onchange={(next) => {
						if (isContactPointContext(next)) {
							editor.draft.context = next;
							if (next !== 'business') editor.draft.employmentId = null;
						}
					}}
					options={contactPointContexts.map((value) => ({ value, label: workspace.t(pointContextLabels[value]) }))}
				/>
			</FormField>
			<FormField id="{uid}-value" label={workspace.t(channelLabels[editor.draft.channel])} feedback={{ error }}>
				<!-- Someone else's address or number: the browser must not offer the user's own. -->
				{#if channelInputTypes[editor.draft.channel] === 'tel'}<PhoneInput
						id="{uid}-value"
						bind:value={editor.draft.value}
						maxlength={40}
						required
						autocomplete="off"
						aria-invalid={!!error}
						aria-describedby={error ? `${uid}-value-error` : undefined}
						oninput={() => editor.clear('value')}
					/>{:else}<Input
						id="{uid}-value"
						type={channelInputTypes[editor.draft.channel]}
						bind:value={editor.draft.value}
						maxlength={320}
						required
						autocomplete="off"
						autocapitalize="none"
						autocorrect="off"
						spellcheck={false}
						aria-invalid={!!error}
						aria-describedby={error ? `${uid}-value-error` : undefined}
						oninput={() => editor.clear('value')}
					/>{/if}
			</FormField>
		</div>
		<ContactEntryDetails {contact} {parties} bind:draft={editor.draft} entry={{ kind: 'point' }} />
	</ContactEntryForm>
{/snippet}

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.entry.id)}
			{@const point = row.entry}
			{@const link = contactPointHref(point)}
			{@const menuId = `${uid}-${point.id}`}
			<li class="py-1 text-sm">
				{#if editor.target === point.id}
					{@render form(menuId)}
				{:else}
					<div class="@container">
						<div
							class="point grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] items-center @sm:grid-rows-[auto]"
						>
							<InlineField
								field={{
									key: point.id,
									label: captionOf(row),
									value: point.value,
									mode: readonly ? 'readonly' : 'edit',
									kind:
										channelInputTypes[point.channel] === 'tel' ? 'phone' : point.channel === 'email' ? 'email' : 'text',
									copyValue: () => point.value,
									mail: point.channel === 'email' ? point.value : undefined,
									contactLink: link ? { href: link, website: point.channel === 'website' } : undefined,
									validate: (value) => model.valueError(point, value),
								}}
								onsave={(value) => model.saveValue(point, value)}
							/>
							{#if !readonly}
								<div class="entry-menu col-start-2 row-start-2 @sm:row-start-1">
									<ContactEntryActions
										id={menuId}
										name={point.value}
										actions={{
											edit: () => model.edit(point),
											makeMain: row.promotable ? () => model.makeMain(point) : undefined,
											remove: () => model.remove(point),
										}}
									/>
								</div>
							{/if}
						</div>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">{@render form(addId)}</div>
	{:else}
		<Button
			id={addId}
			class="text-muted-foreground mt-1 max-md:min-h-11 max-md:text-primary max-md:px-0"
			variant="ghost"
			size="sm"
			onclick={() => editor.add()}
		>
			<Plus class="size-4" />{workspace.t('ui.ws.contact_point.add')}
		</Button>
	{/if}
{/if}

<style>
	/* The menu shares the value row even when a long caption wraps above it. */
	.point > :global([data-inline-field]) {
		grid-row: 1 / -1;
		grid-template-rows: subgrid;
		min-width: 0;
	}

	/* Copy and edit share the caption row. The address keeps the width up to the call and menu buttons. */
	@media (width < 48rem) {
		.point {
			grid-template-columns: minmax(0, 1fr) 2.75rem;
			grid-template-rows: auto auto;
		}
		.point > :global([data-inline-field]:not([data-editing])) {
			grid-column: 1 / -1;
			grid-template-columns: minmax(0, 1fr) 2.75rem 2.75rem;
			padding-inline: 0;
			gap: 0;
		}
		.point :global([data-inline-field]:not([data-editing]) > :first-child) {
			grid-area: 1 / 1;
			padding-block: 0;
			font-size: 0.875rem;
		}
		.point :global([data-field-value]) {
			display: contents;
			font-size: 1rem;
		}
		.point :global([data-field-value] > :first-child) {
			grid-area: 2 / 1;
			padding-inline-start: 0;
			min-block-size: 2.75rem;
		}
		.point :global([data-field-value] > :not(:first-child)),
		.point :global([data-inline-field]:not([data-editing]) > :last-child),
		.entry-menu :global(button) {
			inline-size: 2.75rem;
			block-size: 2.75rem;
			opacity: 1;
		}
		.point :global([data-field-value] > :not(:first-child)) {
			grid-area: 1 / 2;
		}
		.point :global([data-field-value] > [data-inline-start]:not(:first-child)) {
			grid-column: 3;
		}
		.point :global([data-inline-field]:not([data-editing]) > :last-child) {
			grid-area: 2 / 2;
		}
		.entry-menu {
			grid-row: 2;
		}
		.point :global(svg) {
			inline-size: 1.125rem;
			block-size: 1.125rem;
		}
		/* With very large type, keep a whole line for the value and put the actions below it. */
		@container (width < 15rem) {
			.point:has(> :global([data-copyable])) {
				display: flex;
				flex-wrap: wrap;
				justify-content: flex-end;
			}
			.point > :global([data-copyable]) {
				display: contents;
			}
			.point :global([data-copyable] > :first-child),
			.point :global([data-field-value] > :first-child) {
				flex: 1 0 100%;
			}
		}
	}
</style>
