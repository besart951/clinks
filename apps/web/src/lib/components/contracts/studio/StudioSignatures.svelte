<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { signerToneFrames } from '#lib/features/contracts/signer-tones';
	import type { Studio } from '#lib/features/contracts/studio.svelte';

	/** Who signs what, at a glance below the document: one framed block per signer in their colour. */
	let { studio }: { studio: Studio } = $props();
	const workspace = useWorkspace(),
		uid = $props.id();
	const roles = $derived([...studio.version.signerRoles].sort((a, b) => a.order - b.order));
</script>

<section class="mx-auto mt-6 w-full max-w-[46rem]" aria-labelledby="{uid}-title">
	<h2 id="{uid}-title" class="mb-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
		{workspace.t('ui.ws.contract.signatures')}
	</h2>
	<ul class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
		{#each roles as r (r.key)}
			<li
				class="grid content-start gap-2 rounded-lg border-2 border-dashed p-3.5 {signerToneFrames[
					studio.toneOf(r.key)
				]}"
			>
				<p class="text-[11px] font-semibold tracking-wide uppercase">{r.label}</p>
				<ul class="grid gap-1.5">
					{#each studio.fieldsOf(r.key) as f (f.id)}
						<li>
							<button
								type="button"
								class="flex min-h-8 w-full items-center justify-between gap-2 rounded-md border bg-background px-2.5 text-left text-xs hover:border-foreground/40 aria-pressed:border-foreground pointer-coarse:min-h-11"
								aria-pressed={studio.selected === f.id}
								onclick={() => studio.select(f.id)}
							>
								<span class="min-w-0 truncate">{f.label}</span>
								<span class="shrink-0 text-[11px] text-muted-foreground">
									{workspace.t(f.required ? 'ui.ws.contract.required' : 'ui.ws.contract.field_optional')}
								</span>
							</button>
						</li>
					{:else}
						<li class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.no_fields')}</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
</section>
