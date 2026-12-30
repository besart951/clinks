<script lang="ts">
	import { Progress } from '@clinks/ui/components/ui/progress';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { FileField } from '@clinks/domain/client-checklist';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import type { ClientFileModel } from '#lib/features/spitex/client-file.svelte';
	import type { ContactLinksModel } from '#lib/features/contacts/contact-links.svelte';
	import type { ClientSection } from '#lib/components/spitex/client-section';
	import { clientChecklist } from '#lib/features/spitex/client-checklist';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		model,
		links,
		open,
	}: { model: ClientFileModel; links: ContactLinksModel; open: (section: ClientSection) => void } = $props();
	const workspace = useWorkspace();
	const check = $derived(clientChecklist(workspace, model, links));
	const fields = {
		name: ['ui.ws.contacts.name', 'master'],
		birthday: ['ui.ws.field.birth_date', 'master'],
		contact: ['ui.ws.client_check.contact', 'master'],
		address: ['ui.ws.contacts.address', 'master'],
		insuranceNumber: ['ui.ws.field.insurance_number', 'insurance'],
		billingMode: ['ui.ws.field.billing_mode', 'insurance'],
		payer: ['ui.ws.link.insurer', 'links'],
		order: ['ui.ws.client_check.order', 'order'],
	} satisfies Record<FileField, [ProductTranslationKey, ClientSection]>;
</script>

{#if check && check.missing.length}
	<section
		aria-labelledby="file-check-title"
		class="@container bg-card text-card-foreground rounded-xl border px-3 py-2.5"
	>
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
			<h2 id="file-check-title" class="flex items-center gap-2 text-sm font-semibold">
				<ListChecks aria-hidden="true" class="text-muted-foreground size-4" />{workspace.t('ui.ws.client_check.title')}
			</h2>
			<div class="flex items-center gap-2">
				<Progress
					class="bg-foreground/15 hidden h-1.5 w-16 @[20rem]:flex [&>[data-slot=progress-indicator]]:transition-none"
					aria-labelledby="file-check-title"
					max={check.total}
					value={check.done}
				/>
				<span aria-live="polite" class="text-muted-foreground text-xs tabular-nums">
					{workspace.t('ui.ws.client_check.progress', { done: check.done, total: check.total })}
				</span>
			</div>
		</div>
		<ul class="mt-2 flex flex-wrap gap-1.5">
			{#each check.missing as item (item.key)}
				{@const [title, section] = fields[item.key]}
				<li class="max-w-full">
					<button
						type="button"
						class="bg-background hover:bg-muted focus-visible:outline-ring inline-flex min-h-8 max-w-full items-center gap-1 rounded-md border ps-2.5 pe-1.5 py-1 text-start text-xs font-medium focus-visible:outline-2 pointer-coarse:min-h-11"
						onclick={() => open(section)}
					>
						<span class="wrap-anywhere">
							{workspace.t(title, { date: item.day ? workspace.i18n.date(item.day) : '' })}
						</span><ChevronRight aria-hidden="true" class="text-muted-foreground size-3.5 shrink-0" />
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
