<script lang="ts">
	import Phone from '@lucide/svelte/icons/phone';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { isPartyLinkKind, partyLinkKinds, type PartyLinkKind } from '@clinks/domain/party-links';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import { bestPhone } from '@clinks/domain/party-contactable';
	import {
		linkKindLabels,
		organizationOnly,
		type ContactLinksModel,
	} from '#lib/features/contacts/contact-links.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A contact's relationships: who is what to them and what they are to others, and adding one. */
	let { model, readonly = false }: { model: ContactLinksModel; readonly?: boolean } = $props();
	const workspace = useWorkspace();
	let kind = $state<PartyLinkKind>('relative');
	let linked = $state<PartyId | null>(null);
	let note = $state('');

	function changeKind(next: string) {
		if (!isPartyLinkKind(next)) return;
		kind = next;
		if (organizationOnly(kind) && linked && !model.candidates(kind).some((candidate) => candidate.id === linked))
			linked = null;
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		if (!linked) return;
		if ((await model.add(kind, linked, note)) !== null) {
			linked = null;
			note = '';
		}
	}
</script>

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.link.id)}
			{@const name = row.party?.name ?? '…'}
			{@const phone = row.party ? bestPhone(row.party.contactable) : null}
			<li class="flex min-h-10 items-center gap-2 px-1 py-1.5 text-sm">
				<span class="text-muted-foreground w-36 shrink-0 text-[13px]">
					{workspace.t(row.outgoing ? linkKindLabels[row.link.kind].to : linkKindLabels[row.link.kind].of)}
				</span>
				<span class="min-w-0 flex-1">
					<a class="font-medium hover:underline" href={href(`/contacts/${row.other}`)}>{name}</a>
					{#if row.link.note}<span class="text-muted-foreground"> · {row.link.note}</span>{/if}
				</span>
				{#if phone}
					<Button
						variant="ghost"
						size="icon-sm"
						href="tel:{phone}"
						aria-label={workspace.t('ui.ws.link.call', { name, phone })}
					>
						<Phone class="size-4" />
					</Button>
				{/if}
				{#if !readonly && (!row.link.role || canSetRole(workspace, row.link.role))}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={workspace.t('ui.ws.link.remove', { name })}
						onclick={() => model.remove(row.link)}
					>
						<X class="size-4" />
					</Button>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-muted-foreground px-1 text-sm">{workspace.t('ui.ws.link.empty')}</p>
{/if}

{#if !readonly}
	<form
		class="mt-2 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,10rem)_auto] sm:items-center"
		aria-label={workspace.t('ui.ws.link.add_title')}
		onsubmit={add}
	>
		<Choice
			value={kind}
			onchange={changeKind}
			label={workspace.t('ui.ws.link.kind')}
			options={partyLinkKinds.map((value) => ({ value, label: workspace.t(linkKindLabels[value].to) }))}
		/>
		<ContactPicker
			bind:value={linked}
			contacts={model.candidates(kind)}
			allowEmpty={false}
			placeholder={workspace.t('ui.ws.link.choose_contact')}
		/>
		<Input
			bind:value={note}
			maxlength={200}
			placeholder={workspace.t('ui.ws.link.note')}
			aria-label={workspace.t('ui.ws.link.note')}
		/>
		<Button type="submit" variant="outline" disabled={!linked}>
			<Plus class="size-4" />{workspace.t('ui.ws.link.add')}
		</Button>
	</form>
{/if}
