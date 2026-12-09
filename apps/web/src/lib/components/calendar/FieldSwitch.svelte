<!--
	The field beside the calendar's title (Physio | Spitex), as in the design. It switches to the person's workspace of
	the other field and keeps the view (the address stays, the page reloads for that workspace); in a workspace with
	both modules it shows one field's appointments, and pressing that field again shows both. Nothing renders when the
	person works in one field only.
-->
<script lang="ts">
	import Segments from '#lib/components/common/Segments.svelte';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { fieldSwitch, type Field } from '#lib/features/shell/field-switch';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: CalendarModel } = $props();
	const workspace = useWorkspace();
	const session = workspace.session;
	const labels = { physio: 'ui.ws.module.physio', spitex: 'ui.ws.module.spitex' } as const satisfies Record<
		Field,
		string
	>;
	const choices = $derived(fieldSwitch(session.tenant, session.tenants));

	async function choose(field: Field) {
		if (!choices) return;
		if (choices.filters) return model.showField(model.soloField === field ? null : field);
		const target = choices.choices.find((choice) => choice.field === field)?.tenantId;
		const tenant = session.tenants.find((candidate) => candidate.id === target);
		if (!tenant) return;
		await workspace.run(() => session.switchTenant(tenant.id), {
			success: 'ui.ws.shell.switched_tenant',
			successParams: { name: tenant.name },
		});
	}
</script>

{#if choices}
	<Segments
		label={workspace.t('ui.ws.calendar.field')}
		options={choices.choices.map((choice) => ({ value: choice.field, label: workspace.t(labels[choice.field]) }))}
		value={choices.filters ? model.soloField : choices.current}
		onchange={choose}
	/>
{/if}
