<script lang="ts">
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import type { PhysioIssue } from '@clinks/domain/physio-billing';
	import { issueTargets, physioCheckLabels } from '#lib/features/finance/physio-billing.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The check before sending: errors block issuing, warnings may stand. Each names where it is corrected, on this
	 * page (a field of the case) or on another (the tariff catalog, the team, the patient).
	 */
	let { check }: { check: { issues: PhysioIssue[]; patientPath: string | null } } = $props();
	const workspace = useWorkspace();
	const errors = $derived(check.issues.filter((issue) => issue.severity === 'error').length);

	function target(issue: PhysioIssue): string | null {
		const where: { path?: string; anchor?: string; contact?: true } = issueTargets[issue.field];
		if (where.path) return href(where.path);
		if (where.contact) return check.patientPath;
		return where.anchor ? `#${where.anchor}` : null;
	}

	function jump(event: MouseEvent, issue: PhysioIssue) {
		const where: { path?: string; anchor?: string; contact?: true } = issueTargets[issue.field];
		if (!where.anchor) return;
		// The page uses the hash for its routes: scroll and focus instead of following the link.
		event.preventDefault();
		const element = document.getElementById(where.anchor);
		element?.scrollIntoView({ block: 'start' });
		element?.querySelector<HTMLElement>('input, button, [role="combobox"]')?.focus({ preventScroll: true });
	}
</script>

<section
	class="bg-card grid min-w-0 grid-cols-1 gap-2 rounded-[var(--detail-radius)] border p-3 md:p-4"
	aria-labelledby="physio-check-title"
>
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2
			id="physio-check-title"
			class="flex items-center gap-2 text-sm font-semibold md:text-muted-foreground md:text-xs md:uppercase md:tracking-wider"
		>
			<ClipboardCheck class="size-4 shrink-0 md:hidden" aria-hidden="true" />
			{workspace.t('ui.ws.physio_billing.check')}
		</h2>
		<span class="text-xs {errors ? 'text-destructive font-medium' : 'text-muted-foreground'}" aria-live="polite">
			{errors
				? workspace.t('ui.ws.physio_billing.check_errors', { count: errors })
				: workspace.t('ui.ws.physio_billing.check_ok')}
		</span>
	</div>
	{#if check.issues.length === 0}
		<p class="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
			<CircleCheck class="size-4" aria-hidden="true" />{workspace.t('ui.ws.physio_billing.check_passed')}
		</p>
	{:else}
		<ul class="grid grid-cols-1 gap-1.5 text-sm wrap-anywhere">
			{#each check.issues as issue, index (index)}
				{@const link = target(issue)}
				<li class="flex items-center gap-2 md:items-start">
					{#if issue.severity === 'error'}
						<CircleAlert
							class="text-destructive size-4 md:mt-0.5 shrink-0"
							aria-label={workspace.t('ui.ws.physio_billing.error')}
						/>
					{:else}
						<TriangleAlert
							class="size-4 md:mt-0.5 shrink-0 text-amber-600"
							aria-label={workspace.t('ui.ws.physio_billing.warning')}
						/>
					{/if}
					<span class="min-w-0 flex-1">
						{workspace.t(physioCheckLabels[issue.check])}{#if issue.line !== undefined}
							<span class="text-muted-foreground">
								· {workspace.t('ui.ws.invoice.line_n', { n: issue.line + 1 })}
							</span>{/if}
					</span>
					{#if link}
						<a
							class="text-primary shrink-0 text-xs font-medium hover:underline max-md:flex max-md:min-h-11 max-md:items-center"
							href={link}
							onclick={(event) => jump(event, issue)}
						>
							{workspace.t('ui.ws.physio_billing.fix')}
						</a>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>
