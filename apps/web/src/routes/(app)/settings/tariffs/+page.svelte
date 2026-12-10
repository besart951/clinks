<script lang="ts">
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import { onMount } from 'svelte';
	import { physioCodes, physioTariff, codePoints } from '@clinks/domain/physio-tariff';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import TariffSettingsForm from '#lib/components/settings/TariffSettingsForm.svelte';
	import { physioCodeLabels } from '#lib/features/finance/physio-billing.svelte';
	import { TariffSettings } from '#lib/features/settings/tariff-settings.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new TariffSettings(workspace);
	const can = $derived(workspace.session.hasModule('physio') && workspace.session.can('finance.read'));
	onMount(() => model.resource.connect());
</script>

<svelte:head><title>{workspace.t('ui.ws.tariff_settings.title')} · CLinks</title></svelte:head>

{#if !can}<Forbidden />{:else}
	<div class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
		<h1 class="text-3xl font-semibold">{workspace.t('ui.ws.tariff_settings.title')}</h1>
		{#if model.mode !== 'edit'}<AccessLabel access="view" />{/if}
	</div>
	<!-- One shrinkable column: the catalogue's wide table scrolls in its own region instead of widening the page. -->
	<div class="grid grid-cols-1 gap-6">
		<SettingsCard
			card={{
				title: workspace.t('ui.ws.tariff_settings.practice'),
				description: workspace.t('ui.ws.tariff_settings.text'),
			}}
		>
			<AsyncView resource={model.resource} skeleton="list">
				{#snippet children(settings)}
					<TariffSettingsForm
						initial={settings}
						form={{ mode: model.mode, onsave: (change, label) => model.save(change, label) }}
					/>
				{/snippet}
			</AsyncView>
		</SettingsCard>
		<SettingsCard
			card={{
				title: workspace.t('ui.ws.tariff_settings.catalog'),
				description: workspace.t('ui.ws.tariff_settings.catalog_text'),
			}}
		>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div tabindex="0" role="region" aria-labelledby="tariff-caption" class="overflow-x-auto">
				<table class="w-full min-w-[28rem] text-sm">
					<caption id="tariff-caption" class="sr-only">{workspace.t('ui.ws.tariff_settings.catalog')}</caption>
					<thead class="text-muted-foreground border-b text-left text-xs">
						<tr>
							<th scope="col" class="py-2 pe-3 font-medium">{workspace.t('ui.ws.reclaim.code')}</th>
							<th scope="col" class="py-2 pe-3 font-medium">{workspace.t('ui.ws.reclaim.description')}</th>
							<th scope="col" class="py-2 text-right font-medium">{workspace.t('ui.ws.reclaim.points')}</th>
						</tr>
					</thead>
					<tbody class="divide-y">
						{#each physioCodes as code (code)}
							{@const position = physioTariff[code]}
							<tr>
								<th scope="row" class="py-1.5 pe-3 text-left font-medium tabular-nums">{code}</th>
								<td class="py-1.5 pe-3">{workspace.t(physioCodeLabels[code])}</td>
								<td class="py-1.5 text-right tabular-nums">
									{#if position.kind === 'fixed'}{workspace.i18n.money(
											position.amount,
										)}{:else if position.kind === 'material'}{workspace.t(
											'ui.ws.tariff_settings.at_cost',
										)}{:else}{codePoints(code)}{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</SettingsCard>
	</div>
{/if}
