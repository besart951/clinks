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
	import MailLink from '#lib/components/common/MailLink.svelte';
	import type { PartyView } from '#lib/data/parties';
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
	import ContactEntryRow from './ContactEntryRow.svelte';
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
						id="{uid}-channel"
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
					id="{uid}-context"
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
			<FormField id="{uid}-value" label={workspace.t(channelLabels[editor.draft.channel])} {error}>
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
		<ContactEntryDetails {contact} {parties} bind:draft={editor.draft} kind="point" />
	</ContactEntryForm>
{/snippet}

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.entry.id)}
			{@const point = row.entry}
			{@const link = contactPointHref(point)}
			{@const menuId = `${uid}-${point.id}`}
			<li class="px-1 py-1.5 text-sm">
				{#if editor.target === point.id}
					{@render form(menuId)}
				{:else}
					<ContactEntryRow>
						{#snippet value()}
							{#if link && point.channel === 'website'}
								<a
									class="hover:underline"
									href={link}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={workspace.t('ui.ws.contact_point.open_website', { url: point.value })}
								>
									{point.value}
								</a>
							{:else if link}
								<a class="hover:underline" href={link}>{point.value}</a>
							{:else}
								{point.value}
							{/if}
							{#if point.channel === 'email'}<MailLink address={point.value} />{/if}
						{/snippet}
						{#snippet caption()}{captionOf(row)}{/snippet}
						{#snippet actions()}
							{#if !readonly}
								<ContactEntryActions
									id={menuId}
									name={point.value}
									actions={{
										edit: () => model.edit(point),
										makeMain: row.promotable ? () => model.makeMain(point) : undefined,
										remove: () => model.remove(point),
									}}
								/>
							{/if}
						{/snippet}
					</ContactEntryRow>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">{@render form(addId)}</div>
	{:else}
		<Button id={addId} class="text-muted-foreground mt-1" variant="ghost" size="sm" onclick={() => editor.add()}>
			<Plus class="size-4" />{workspace.t('ui.ws.contact_point.add')}
		</Button>
	{/if}
{/if}
