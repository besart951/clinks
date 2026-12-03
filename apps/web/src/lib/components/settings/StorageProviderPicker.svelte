<script lang="ts">
	import { dataLocation, storageProviders, type StorageProvider } from '@clinks/domain/storage';
	import OptionCards from '#lib/components/common/OptionCards.svelte';
	import type { StorageSettingsModel } from '#lib/features/settings/storage.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: StorageSettingsModel } = $props();
	const workspace = useWorkspace();

	function isStorageProvider(value: string): value is StorageProvider {
		return storageProviders.some((provider) => provider === value);
	}

	/** The location a provider has before any endpoint is chosen; R2 depends on the jurisdiction picked later. */
	function locationKey(provider: StorageProvider) {
		const location = provider === 'cloudflare' ? 'eu' : dataLocation(provider, '');
		return `ui.ws.storage.location_${location}`;
	}
</script>

<OptionCards
	value={model.provider}
	onchange={(provider) => {
		if (isStorageProvider(provider)) model.selectProvider(provider);
	}}
	group={{
		legend: workspace.t('ui.ws.storage.provider'),
		columns: 2,
		options: storageProviders.map((provider) => ({
			value: provider,
			title: workspace.t(`ui.ws.storage.provider_${provider}`),
			hint: workspace.t(`ui.ws.storage.provider_${provider}_text`),
			badge: workspace.t(locationKey(provider)),
		})),
	}}
/>
