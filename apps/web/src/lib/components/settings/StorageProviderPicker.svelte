<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { dataLocation, storageProviders, type StorageProvider } from '@clinks/domain/storage';
	import OptionCards from '#lib/components/common/OptionCards.svelte';
	import type { StorageSettingsModel } from '#lib/features/settings/storage.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: StorageSettingsModel } = $props();
	const workspace = useWorkspace();

	function isStorageProvider(value: string): value is StorageProvider {
		return storageProviders.some((provider) => provider === value);
	}

	function onchange(provider: string) {
		if (isStorageProvider(provider)) model.selectProvider(provider);
	}

	function card(provider: StorageProvider) {
		return {
			value: provider,
			title: workspace.t(
				provider === 'clinks' ? 'ui.ws.storage.provider_clinks_recommended' : `ui.ws.storage.provider_${provider}`,
			),
			hint: workspace.t(`ui.ws.storage.provider_${provider}_text`),
			badge: workspace.t(locationKey(provider)),
		};
	}

	/** The location a provider has before any endpoint is chosen; R2 depends on the jurisdiction picked later. */
	function locationKey(provider: StorageProvider) {
		const location = provider === 'cloudflare' ? 'eu' : dataLocation(provider, '');
		return `ui.ws.storage.location_${location}`;
	}
</script>

<!--
	The CLinks storage is the recommended default; an own bucket waits behind «Eigenen Speicher verbinden» (open while
	one is chosen). Two groups, one value: choosing in one clears the other.
-->
<div class="grid gap-3">
	<OptionCards
		value={model.provider}
		{onchange}
		group={{ legend: workspace.t('ui.ws.storage.provider'), legendHidden: true, options: [card('clinks')] }}
	/>
	<details class="group" open={model.provider !== 'clinks'}>
		<summary
			class="hover:bg-accent focus-visible:ring-ring flex min-h-10 w-fit cursor-pointer list-none items-center gap-2 rounded-md px-2 text-sm font-medium outline-none focus-visible:ring-2 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden"
		>
			<ChevronRight class="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
			{workspace.t('ui.ws.storage.own_storage')}
		</summary>
		<div class="pt-2">
			<OptionCards
				value={model.provider}
				{onchange}
				group={{
					legend: workspace.t('ui.ws.storage.own_storage_legend'),
					columns: 2,
					options: storageProviders.filter((provider) => provider !== 'clinks').map(card),
				}}
			/>
		</div>
	</details>
</div>
