<!--
	What the tenant requires of everyone who signs in to it. Saves on change, like every single setting; the switch
	shows what is saved, so a refused change falls back by itself.
-->
<script lang="ts">
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { CompanySettingsModel } from '#lib/features/settings/settings.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new CompanySettingsModel(workspace);
	const required = $derived(workspace.session.tenant?.requireTwoFactor ?? false);
</script>

<div class="mb-4 rounded-lg border px-3 py-1">
	<SwitchRow
		label={workspace.t('ui.ws.team.require_two_factor')}
		help={workspace.t('ui.ws.team.require_two_factor_help')}
		bind:checked={() => required, (on) => void model.requireTwoFactor(on)}
	/>
</div>
