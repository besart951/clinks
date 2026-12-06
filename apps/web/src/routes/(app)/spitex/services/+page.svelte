<script lang="ts">
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import CareMonthPage from '#lib/components/care/CareMonthPage.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import SpitexNav from '#lib/components/spitex/SpitexNav.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
</script>

<svelte:head><title>{workspace.t('ui.ws.care.month_title')} · CLinks</title></svelte:head>

<ModuleGate module="spitex" permission="spitex.read">
	<PageHeader title={workspace.t('ui.ws.module.spitex')} description={workspace.t('ui.ws.care.month_text')} />
	<SpitexNav />
	<CareMonthPage />
</ModuleGate>
