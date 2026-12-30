<!--
	Who may find and play an entry: in the public catalogue (then free to play, or with a trailer), and whether it may
	go into personal programmes and paid packages. The summary on the right says the result in a few words.
-->
<script lang="ts">
	import ShieldCheck from '@lucide/svelte/icons/shield-check';

	import X from '@lucide/svelte/icons/x';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { EditorialDetails } from '@clinks/contracts/media-editorial';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		draft = $bindable(),
		trailers,
		changed,
	}: {
		draft: EditorialDetails;
		changed?: () => void;
		/** Published free videos that can serve as this entry's trailer. */
		trailers: { value: string; label: string; detail: string }[];
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const summary = $derived(
		!draft.publicListing ? 'summary_hidden' : draft.freePlayback ? 'summary_free' : 'summary_listed',
	);
</script>

<section class="grid min-w-0 gap-3" aria-labelledby="{uid}-access">
	<div class="flex min-w-0 flex-wrap items-center gap-2">
		<h3 id="{uid}-access" class="flex items-center gap-2 text-sm font-semibold">
			<ShieldCheck aria-hidden="true" class="size-4 text-muted-foreground shrink-0" />
			{workspace.t('ui.ws.editorial.access')}
		</h3>
		<span class="ms-auto text-xs {draft.publicListing ? 'text-success font-medium' : 'text-muted-foreground'}">
			{workspace.t('ui.ws.editorial.' + summary)}
		</span>
	</div>
	<div class="grid min-w-0 divide-y rounded-xl border">
		<div class="px-3 py-1">
			<SwitchRow
				bind:checked={
					() => draft.publicListing,
					(v) => {
						draft.publicListing = v;
						changed?.();
					}
				}
				label={workspace.t('ui.ws.editorial.public_listing')}
				help={workspace.t('ui.ws.editorial.public_listing_hint')}
			>
				<SwitchRow
					bind:checked={
						() => draft.freePlayback,
						(v) => {
							draft.freePlayback = v;
							changed?.();
						}
					}
					label={workspace.t('ui.ws.editorial.free_playback')}
					help={workspace.t('ui.ws.editorial.free_playback_hint')}
				/>
				{#if !draft.freePlayback}<div class="flex min-w-0 items-center gap-1 pe-3">
						<div class="min-w-0 flex-1">
							<SearchPicker
								field={{
									label: workspace.t('ui.ws.editorial.trailer'),
									placeholder: workspace.t('ui.ws.editorial.trailer'),
								}}
								value={draft.trailerVersionId ?? ''}
								source={{ options: trailers }}
								onchange={(version) => {
									draft.trailerVersionId = version;
									changed?.();
								}}
							/>
						</div>
						{#if draft.trailerVersionId}<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label={workspace.t('ui.ws.editorial.remove_trailer')}
								onclick={() => {
									draft.trailerVersionId = null;
									changed?.();
								}}
							>
								<X />
							</Button>{/if}
					</div>{/if}
			</SwitchRow>
		</div>
		<div class="px-3 py-1">
			<SwitchRow
				bind:checked={
					() => draft.personalEligible,
					(v) => {
						draft.personalEligible = v;
						changed?.();
					}
				}
				label={workspace.t('ui.ws.editorial.personal_eligible')}
				help={workspace.t('ui.ws.editorial.personal_eligible_hint')}
			/>
		</div>
		<div class="px-3 py-1">
			<SwitchRow
				bind:checked={
					() => draft.packageEligible,
					(v) => {
						draft.packageEligible = v;
						changed?.();
					}
				}
				label={workspace.t('ui.ws.editorial.package_eligible')}
				help={workspace.t('ui.ws.editorial.package_eligible_hint')}
			/>
		</div>
	</div>
</section>
