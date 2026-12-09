<!--
	The trial's days left, as a quiet note at the foot of the sidebar instead of a band across every page; the link
	leads those who manage the subscription to choose a plan.
-->
<script lang="ts">
	import { daysBetween, today, toCalendarDate } from '@clinks/domain/dates';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const days = $derived(
		session.tenant?.trialEndsAt ? Math.max(daysBetween(today(), toCalendarDate(session.tenant.trialEndsAt)), 0) : null,
	);
</script>

{#if days !== null && session.can('billing.manage')}
	<p
		class="mb-1 flex items-center gap-2 rounded-lg bg-[color-mix(in_oklab,var(--warning)_10%,var(--card))] px-2.5 py-2 text-[12px]"
	>
		<span class="size-1.5 shrink-0 rounded-full bg-[var(--warning)]" aria-hidden="true"></span>
		<span class="min-w-0 flex-1 truncate">
			{days === 1 ? workspace.t('ui.ws.shell.trial_day_one') : workspace.t('ui.ws.shell.trial_days', { days })}
		</span>
		<a
			class="shrink-0 font-semibold text-[var(--warning)] underline underline-offset-4"
			href={href('/settings/billing')}
		>
			{workspace.t('ui.ws.shell.trial_plan')}
		</a>
	</p>
{/if}
