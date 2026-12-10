<!-- The practice's tariff details for someone who may not change them: plain text, no locked inputs. -->
<script lang="ts">
	import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { settings }: { settings: PhysioTariffSettings | null } = $props();
	const workspace = useWorkspace();
	const empty = '–';
</script>

<div class="grid gap-5">
	<dl class="grid gap-3 text-sm sm:grid-cols-3">
		<div>
			<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.tariff_settings.canton')}</dt>
			<dd>{settings?.canton || empty}</dd>
		</div>
		<div>
			<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.tariff_settings.gln')}</dt>
			<dd class="font-mono text-[13px]">{settings?.gln || empty}</dd>
		</div>
		<div>
			<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.tariff_settings.zsr')}</dt>
			<dd class="font-mono text-[13px]">{settings?.zsr || empty}</dd>
		</div>
	</dl>
	<section class="grid gap-1">
		<h3 class="text-sm font-medium">{workspace.t('ui.ws.tariff_settings.point_values')}</h3>
		{#if settings?.pointValues.length}
			<ul class="divide-y text-sm">
				{#each settings.pointValues as entry (entry.canton + entry.validFrom)}
					<li class="flex flex-wrap gap-x-3 py-1.5">
						<span class="w-10 font-medium">{entry.canton}</span>
						<span class="tabular-nums">{(entry.value / 1000).toFixed(2)}</span>
						<span class="text-muted-foreground">
							{workspace.t('ui.ws.tariff_settings.valid_from_date', { date: workspace.i18n.date(entry.validFrom) })}
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-muted-foreground text-sm">{empty}</p>
		{/if}
	</section>
</div>
