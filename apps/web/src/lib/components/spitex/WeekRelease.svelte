<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Send from '@lucide/svelte/icons/send';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { isoWeek, toCalendarDate } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The week's release as one menu: the button shows whether staff see the plan yet («Freigegeben» or «Entwurf»);
	 * inside, who released it and when, and for planners the release or taking it back.
	 */
	let { model, people }: { model: PlanningModel; people: PeopleDirectory } = $props();
	const workspace = useWorkspace();
	const week = $derived(isoWeek(model.date));
	const canRelease = $derived(workspace.session.can('spitex.release'));
	let confirm = $state<ConfirmRequest | null>(null);
	const status = $derived(
		`${workspace.t('ui.ws.spitex.release.week', { week })} · ${workspace.t(
			model.release ? 'ui.ws.spitex.release.status_released' : 'ui.ws.spitex.release.status_draft',
		)}`,
	);
	const hint = $derived(
		model.release
			? workspace.t('ui.ws.spitex.release.status_released_hint', {
					date: workspace.i18n.format(toCalendarDate(model.release.createdAt), { day: 'numeric', month: 'long' }),
					name: people.get(model.release.releasedBy)?.name ?? '–',
				})
			: workspace.t('ui.ws.spitex.release.status_draft_hint'),
	);

	function askRelease() {
		const { visits, people: count, open } = model.weekSummary;
		confirm = {
			title: workspace.t('ui.ws.spitex.release.release_title', { week }),
			description: workspace.t(
				open > 0 ? 'ui.ws.spitex.release.release_text_open' : 'ui.ws.spitex.release.release_text',
				{ visits, people: count, open },
			),
			confirmLabel: workspace.t('ui.ws.spitex.release.release'),
			onConfirm: model.changeRelease(null),
		};
	}

	function askWithdraw() {
		if (!model.release) return;
		confirm = {
			title: workspace.t('ui.ws.spitex.release.withdraw_title', { week }),
			description: workspace.t('ui.ws.spitex.release.withdraw_text'),
			confirmLabel: workspace.t('ui.ws.spitex.release.withdraw'),
			destructive: true,
			onConfirm: model.changeRelease(model.release),
		};
	}
</script>

{#if model.currentWeek}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}<Button {...props} variant="outline" size="sm" class="max-md:h-11" aria-label={status}>
					<span class="size-2 rounded-full {model.release ? 'bg-emerald-500' : 'bg-amber-500'}" aria-hidden="true"
					></span>
					{workspace.t(model.release ? 'ui.ws.spitex.release.status_released' : 'ui.ws.spitex.release.status_draft')}
					<ChevronDown class="text-muted-foreground size-3.5" aria-hidden="true" />
				</Button>{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-72">
			<DropdownMenu.Label>{status}</DropdownMenu.Label>
			<p class="text-muted-foreground px-2 pb-2 text-xs">{hint}</p>
			{#if canRelease}
				<DropdownMenu.Separator />
				{#if model.release}
					<DropdownMenu.Item onclick={askWithdraw}>
						<EyeOff class="size-4" />{workspace.t('ui.ws.spitex.release.withdraw')}
					</DropdownMenu.Item>
				{:else}
					<DropdownMenu.Item onclick={askRelease}>
						<Send class="size-4" />{workspace.t('ui.ws.spitex.release.release')}
					</DropdownMenu.Item>
				{/if}
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<span role="status" class="sr-only">{status}. {hint}</span>
	<ConfirmDialog bind:request={confirm} />
{/if}
