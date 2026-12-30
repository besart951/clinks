<script lang="ts">
	import { Switch } from '@clinks/ui/components/ui/switch';
	import SideCard from '#lib/components/contacts/ContactSideCard.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Whether this contact gets appointment confirmations and reminders (when the workspace sends them). */
	let { contact }: { contact: PartyView } = $props();
	const workspace = useWorkspace();
	let busy = $state(false);

	async function toggle(on: boolean) {
		busy = true;
		await workspace.run(() => workspace.api.parties.update(contact.id, contact.party.revision, { reminders: on }), {
			success: on ? 'ui.ws.appointment_mail.contact_on' : 'ui.ws.appointment_mail.contact_off',
		});
		busy = false;
	}
</script>

<SideCard id="contact.reminders" card={{ title: workspace.t('ui.ws.appointment_mail.contact_title') }}>
	<label class="flex items-start gap-3 text-[13px]">
		<Switch
			checked={contact.party.reminders}
			disabled={busy || !contact.contactable.email || !workspace.session.can('contacts.write')}
			onCheckedChange={toggle}
			class="mt-0.5"
		/>
		<span>
			{workspace.t('ui.ws.appointment_mail.contact_switch')}
			<span class="text-muted-foreground block">
				{contact.contactable.email
					? workspace.t('ui.ws.appointment_mail.contact_hint')
					: workspace.t('ui.ws.appointment_mail.contact_no_email')}
			</span>
		</span>
	</label>
</SideCard>
