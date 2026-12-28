<script lang="ts">
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import { onMount } from 'svelte';
	import { physioCodes, physioTariff, codePoints } from '@clinks/domain/physio-tariff';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import Building from '@lucide/svelte/icons/building';
	import ListOrdered from '@lucide/svelte/icons/list-ordered';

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
	let search = $state('');
	const query = $derived(search.trim().toLowerCase());
	const matches = $derived(
		physioCodes.filter(
			(code) => String(code).includes(query) || workspace.t(physioCodeLabels[code]).toLowerCase().includes(query),
		),
	);
</script>

<svelte:head><title>{workspace.t('ui.ws.tariff_settings.title')} · CLinks</title></svelte:head>

{#if !can}<Forbidden />{:else}
	<PageHeader title={workspace.t('ui.ws.tariff_settings.title')}>
		{#snippet context()}{#if model.mode !== 'edit'}<AccessLabel access="view" />{/if}{/snippet}
	</PageHeader>
	<div class="grid min-w-0 grid-cols-1 gap-3">
		<AccordionSection
			section={{ id: 'tariffs.practice', title: workspace.t('ui.ws.tariff_settings.practice'), icon: Building }}
		>
			<p class="text-muted-foreground mb-3 text-xs leading-relaxed">{workspace.t('ui.ws.tariff_settings.text')}</p>
			<AsyncView resource={model.resource} skeleton="list">
				{#snippet children(settings)}
					<TariffSettingsForm
						initial={settings}
						form={{ mode: model.mode, onsave: (change, label) => model.save(change, label) }}
					/>
				{/snippet}
			</AsyncView>
		</AccordionSection>
		<AccordionSection
			section={{ id: 'tariffs.catalog', title: workspace.t('ui.ws.tariff_settings.catalog'), icon: ListOrdered }}
		>
			<p class="text-muted-foreground mb-3 text-xs leading-relaxed">
				{workspace.t('ui.ws.tariff_settings.catalog_text')}
			</p>
			<SearchInput
				bind:value={search}
				label={workspace.t('ui.ws.tariff_settings.search')}
				class="mb-2 w-full sm:w-72"
			/>
			<div class="@container min-w-0">
				<table class="w-full text-[13px] @max-[21rem]:block">
					<caption id="tariff-caption" class="sr-only">{workspace.t('ui.ws.tariff_settings.catalog')}</caption>
					<thead class="text-muted-foreground border-b text-left text-xs sr-only @[21rem]:not-sr-only">
						<tr>
							<th scope="col" class="py-2 pe-3 font-medium">{workspace.t('ui.ws.reclaim.code')}</th>
							<th scope="col" class="py-2 pe-3 font-medium">{workspace.t('ui.ws.reclaim.description')}</th>
							<th scope="col" class="py-2 text-right font-medium">{workspace.t('ui.ws.reclaim.points')}</th>
						</tr>
					</thead>
					<tbody class="divide-y @max-[21rem]:block">
						{#each matches as code (code)}
							{@const position = physioTariff[code]}
							<tr
								class="@max-[21rem]:grid @max-[21rem]:grid-cols-[auto_minmax(0,1fr)] @max-[21rem]:py-2.5 @max-[21rem]:gap-y-1"
							>
								<th scope="row" class="py-1.5 pe-3 text-left font-medium tabular-nums @max-[21rem]:py-0">{code}</th>
								<td
									class="py-1.5 pe-2 [overflow-wrap:anywhere] @max-[21rem]:p-0 @max-[21rem]:row-start-2 @max-[21rem]:col-span-full @max-[21rem]:text-sm"
								>
									{workspace.t(physioCodeLabels[code])}
								</td>
								<td
									class="py-1.5 text-right tabular-nums @max-[21rem]:col-start-2 @max-[21rem]:row-start-1 @max-[21rem]:py-0 @max-[21rem]:font-medium @max-[21rem]:wrap-anywhere"
									data-unit={'points' in position ? workspace.t('ui.ws.reclaim.points') : undefined}
								>
									{#if position.kind === 'fixed'}{workspace.i18n.money(
											position.amount,
										)}{:else if position.kind === 'material'}{workspace.t(
											'ui.ws.tariff_settings.at_cost',
										)}{:else}{codePoints(code)}{/if}
								</td>
							</tr>
						{:else}<tr>
								<td colspan="3" class="text-muted-foreground py-4">
									<span role="status">{workspace.t('ui.ws.command.empty')}</span>
								</td>
							</tr>{/each}
					</tbody>
				</table>
			</div>
		</AccordionSection>
	</div>
{/if}

<style>
	/* On a narrow card the points appear next to the tariff code, away from the column heading. */
	@container (width < 21rem) {
		td[data-unit]::after {
			content: ' ' attr(data-unit);
		}
	}
</style>
