<script lang="ts">
	import Library from '@lucide/svelte/icons/library';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import { tick, untrack } from 'svelte';
	import { contractStarterTemplates } from '@clinks/domain/contract-starters';
	import type { ContractScope } from '@clinks/domain/contracts';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import * as D from '@clinks/ui/components/ui/dialog';
	import { contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import { placeholderLabel } from '#lib/features/contracts/placeholders';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Choice from '../common/Choice.svelte';

	let { scope, close, added }: { scope?: ContractScope; close: () => void; added: (count: number) => void } = $props();
	const workspace = useWorkspace(),
		uid = $props.id();
	const areas = $derived(
		contractAreas(workspace.session, 'write').filter((area) => contractStarterTemplates.some((t) => t.scope === area)),
	);
	let area = $state(
		untrack(() =>
			scope && areas.includes(scope) ? scope : (areas.find((a) => a === 'spitex' || a === 'physio') ?? areas[0]),
		),
	);
	let locale = $state(workspace.i18n.locale === 'en-US' ? 'en-US' : 'de-CH');
	const drafts = $derived(contractStarterTemplates.filter((t) => t.scope === area && t.locale === locale));
	let selected = $state<string[]>([]);
	let error = $state('');
	let busy = $state(false);
	let preview = $state('');
	function reset() {
		selected = [];
		error = '';
		preview = '';
	}
	async function togglePreview(key: string, button: HTMLButtonElement) {
		preview = preview === key ? '' : key;
		if (preview) {
			// Allow room for the first lines of the template while keeping the toggle in view.
			await tick();
			button.scrollIntoView({ block: 'nearest' });
		}
	}
	async function adopt(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		if (!selected.length) {
			error = workspace.t('ui.ws.contract.select_template');
			await tick();
			if (drafts.length) document.getElementById(uid + drafts[0].key)?.focus();
			return;
		}
		busy = true;
		try {
			const result = await workspace.contractTemplatesRepo.seed({
				locale: locale === 'de-CH' ? 'de-CH' : 'en-US',
				keys: $state.snapshot(selected),
			});
			added(result.created);
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
</script>

<D.Root
	open
	onOpenChange={(open) => {
		if (!open && !busy) close();
	}}
>
	<D.Content
		class="max-h-[92dvh] min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-0 p-0 sm:max-w-2xl"
		closeLabel={workspace.t('ui.ws.close')}
	>
		<D.Header class="@container pt-4 pe-12 pb-2 ps-4">
			<D.Title class="flex items-center gap-2 max-md:leading-tight">
				<Library aria-hidden="true" class="size-4 shrink-0 @max-[12rem]:hidden" />{workspace.t(
					'ui.ws.contract.library',
				)}
			</D.Title>
		</D.Header>
		<form class="grid min-h-0 min-w-0 grid-rows-[minmax(6rem,1fr)_auto]" onsubmit={adopt}>
			<div
				class="relative grid min-w-0 content-start gap-3 overflow-y-auto overscroll-contain px-4 pt-1 pb-3 scroll-py-2"
			>
				<D.Description>{workspace.t('ui.ws.contract.library_note')}</D.Description>
				<div class="grid min-w-0 gap-2 sm:grid-cols-2">
					<Choice
						field={{ label: workspace.t('ui.ws.contract.scope'), disabled: busy }}
						value={area}
						options={areas.map((a) => ({ value: a, label: workspace.t(scopeLabel(a)) }))}
						onchange={(v) => {
							area = areas.find((a) => a === v) ?? area;
							reset();
						}}
					/>
					<Choice
						field={{ label: workspace.t('ui.ws.contract.language'), disabled: busy }}
						value={locale}
						options={['de-CH', 'en-US'].map((l) => ({
							value: l,
							label: workspace.t(l === 'de-CH' ? 'ui.ws.contract.language_de' : 'ui.ws.contract.language_en'),
						}))}
						onchange={(v) => {
							locale = v;
							reset();
						}}
					/>
				</div>
				<fieldset
					class="min-w-0 divide-y rounded-lg border px-3"
					disabled={busy}
					aria-describedby={error ? uid + 'error' : undefined}
				>
					<legend class="sr-only">{workspace.t('ui.ws.contract.choose_template')}</legend>
					{#each drafts as draft (draft.key + locale)}
						<div class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2" lang={locale}>
							<Checkbox
								id={uid + draft.key}
								class="mt-4 scroll-mt-5 scroll-mb-12 max-md:after:-inset-4 pointer-coarse:after:-inset-4"
								disabled={busy}
								checked={selected.includes(draft.key)}
								onCheckedChange={(on) => {
									selected = on ? [...selected, draft.key] : selected.filter((k) => k !== draft.key);
									error = '';
								}}
							/>
							<div
								class="flex min-w-0 flex-wrap items-center justify-between gap-x-2 max-md:flex-col max-md:items-stretch"
							>
								<label
									for={uid + draft.key}
									class="flex min-h-12 min-w-0 flex-[1_1_8rem] cursor-pointer items-center py-2 text-sm font-medium max-md:flex-none max-md:text-base hyphens-auto [overflow-wrap:anywhere]"
								>
									{draft.title}
								</label>
								<button
									type="button"
									class="inline-flex min-h-9 max-md:min-h-11 max-md:text-primary max-md:px-0 cursor-pointer items-center gap-1 rounded-md px-1 text-xs font-medium hover:bg-accent aria-expanded:bg-accent aria-expanded:scroll-mb-[min(8rem,25dvh)] pointer-coarse:min-h-11"
									aria-expanded={preview === draft.key}
									aria-controls={preview === draft.key ? uid + 'preview' + draft.key : undefined}
									onclick={(event) => togglePreview(draft.key, event.currentTarget)}
								>
									<ChevronDown
										aria-hidden="true"
										class="size-3.5 shrink-0 {preview === draft.key ? 'rotate-180' : ''}"
									/>{workspace.t('ui.ws.contract.preview')} · {workspace.t('ui.ws.contract.version', {
										number: draft.edition,
									})}<span class="sr-only"> {draft.title}</span>
								</button>
							</div>
							{#if preview === draft.key}
								<div
									id={uid + 'preview' + draft.key}
									class="col-span-2 mb-3 min-w-0 space-y-2 rounded-md bg-muted/50 p-3 text-sm leading-relaxed [overflow-wrap:anywhere]"
								>
									{#each draft.documentJson.content ?? [] as block, i (i)}
										{#if block.type === 'heading'}
											<h3 class="pt-1 font-semibold">{block.content?.[0]?.text}</h3>
										{:else}
											<p>
												{#each block.content ?? [] as node, j (j)}{#if node.type === 'placeholder'}<span
															class="font-medium text-primary"
														>
															[{placeholderLabel(workspace.t.bind(workspace), String(node.attrs?.key))}]
														</span>{:else}{node.text}{/if}{/each}
											</p>
										{/if}
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</fieldset>
			</div>
			<div class="flex min-w-0 flex-wrap justify-end gap-2 border-t px-4 py-3 max-md:gap-1.5 max-md:py-2">
				{#if error}<p id={uid + 'error'} role="alert" class="basis-full text-sm text-destructive wrap-anywhere">
						{error}
					</p>{/if}
				{#if drafts.some((t) => t.recommended)}
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						class="min-h-11 max-md:flex-auto"
						onclick={() => {
							selected = drafts.filter((t) => t.recommended).map((t) => t.key);
							error = '';
						}}
					>
						{workspace.t(area === 'hr' ? 'ui.ws.contract.package_hr' : 'ui.ws.contract.package')}
					</Button>
				{/if}
				<Button
					type="submit"
					disabled={busy}
					class="h-auto min-h-11 min-w-0 max-w-full whitespace-normal max-md:flex-auto"
				>
					{workspace.t('ui.ws.contract.adopt')} ({selected.length})
				</Button>
			</div>
		</form>
	</D.Content>
</D.Root>
