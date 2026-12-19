<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import CalendarSearch from '@lucide/svelte/icons/calendar-search';
	import UsersRound from '@lucide/svelte/icons/users-round';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import OptionCards from '#lib/components/common/OptionCards.svelte';
	import type { SuggestionList } from '@clinks/contracts/spitex-suggestions';
	import type { Appointment } from '@clinks/domain/appointments';
	import { capacityAccess } from '@clinks/domain/spitex-capacity';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { workHours } from '#lib/features/spitex/load';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		visit,
		people,
		model,
		close,
	}: {
		visit: Appointment;
		people: PeopleDirectory;
		model: PlanningModel;
		close: (next?: 'capacity' | 'reserve') => void;
	} = $props();
	const workspace = useWorkspace();
	const hintId = $props.id();
	const canAssign = $derived(capacityAccess((p) => workspace.session.can(p)).write);
	const sync = workspace.sync;
	const ready = $derived(
		!workspace.network.offline && (!sync || (sync.connected && !!sync.lastSyncedAt && sync.pendingWrites === 0)),
	);
	const current = $derived(model.open.find((row) => row.id === visit.id));
	const stale = $derived(
		!current || current.revision !== visit.revision || current.start !== visit.start || current.end !== visit.end,
	);
	let result = $state.raw<SuggestionList | null>(null);
	let selected = $state('');
	let error = $state('');
	let loading = $state(false);
	let saving = $state(false);
	let content: HTMLDivElement;
	let opener: Element | null;
	// A delayed response cannot restore suggestions from before a disconnect.
	let generation = 0;
	const when = $derived(
		new Intl.DateTimeFormat(workspace.i18n.locale, {
			timeZone: result?.timeZone ?? workspace.session.tenant?.timeZone ?? 'Europe/Zurich',
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
		}).formatRange(new Date(visit.start), new Date(visit.end)),
	);
	const options = $derived.by(() => {
		const directory = people.byId;
		return (
			result?.people.flatMap(({ userId, planned }) => {
				const person = directory.get(userId);
				return person
					? [
							{
								value: userId,
								title: person.name,
								badge: workspace.t('ui.ws.suggest.load', { time: workHours(planned) }),
							},
						]
					: [];
			}) ?? []
		);
	});
	const issue = $derived.by(() => {
		if (!canAssign) return workspace.t('error.forbidden');
		if (stale) return workspace.t('ui.ws.suggest.stale');
		if (!ready) return workspace.t('ui.ws.suggest.sync');
		if (result && result.people.length !== options.length) return workspace.t('ui.ws.suggest.missing');
		return error;
	});

	function clear() {
		generation++;
		result = null;
		selected = '';
	}
	$effect(() => {
		if (!ready || !canAssign || stale) clear();
	});
	onMount(() => {
		opener = document.activeElement;
		void reload();
	});

	async function checked() {
		if (sync) await sync.pendingCount();
		return canAssign && !stale && ready;
	}
	async function focusResult() {
		await tick();
		content?.querySelector<HTMLElement>('[role=alert],input,[role=status]')?.focus();
	}
	async function reload() {
		if (loading || saving) return;
		loading = true;
		clear();
		const request = generation;
		error = '';
		try {
			if (!(await checked())) return;
			const response = await workspace.capacity.suggestions(visit.id);
			if (request !== generation) return;
			if (response.revision !== visit.revision) error = workspace.t('ui.ws.suggest.stale');
			else if (ready && canAssign && !stale) result = response;
		} catch (e) {
			if (request === generation) error = workspace.message(e);
		} finally {
			loading = false;
			await focusResult();
		}
	}
	function dismiss(open = false) {
		if (open || saving) return;
		close();
		void tick().then(() => {
			if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
		});
	}

	async function confirm() {
		const choice = result?.people.find((row) => row.userId === selected);
		const person = people.get(selected);
		if (!person || !choice || issue || loading || saving) return;
		saving = true;
		try {
			if (!(await checked()) || issue || choice.userId !== selected) return;
			await workspace.capacity.assign(visit.id, {
				revision: visit.revision,
				userId: choice.userId,
				windowRevisions: choice.windowRevisions,
			});
			toast.success(workspace.t('ui.ws.suggest.success', { name: person.name }));
			close();
		} catch (e) {
			error = workspace.message(e);
			clear();
			await focusResult();
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open={() => true, dismiss}>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		showCloseButton={!saving}
		class="inset-0 m-auto flex h-fit max-h-[calc(100dvh_-_1.5rem)] min-w-0 translate-x-0 translate-y-0 flex-col gap-3 overflow-clip sm:max-w-md"
	>
		<Dialog.Header class="min-w-0 pe-7 text-left">
			<Dialog.Title class="flex items-center gap-2">
				<UsersRound aria-hidden="true" class="text-muted-foreground size-5 shrink-0" />{workspace.t(
					'ui.ws.suggest.title',
				)}
			</Dialog.Title>
			<Dialog.Description class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 wrap-anywhere">
				{#if canAssign}<span class="text-foreground font-medium">{model.clientOf(visit)?.name || visit.title}</span>
					<span>{when}</span>{/if}
			</Dialog.Description>
		</Dialog.Header>
		<div bind:this={content} class="-mx-1 min-h-0 min-w-0 space-y-3 overflow-y-auto p-1">
			{#if issue}
				<p role="alert" tabindex="-1" class="rounded-md border p-3 wrap-anywhere">{issue}</p>
			{:else if loading}
				<p role="status" class="text-muted-foreground">{workspace.t('ui.loading')}</p>
			{:else if result}
				{#if result.reserve}<p class="bg-muted rounded-md p-2 text-sm">{workspace.t('ui.ws.suggest.queue')}</p>{/if}
				{#if options.length}
					<p id={hintId} class="text-muted-foreground text-xs">
						{#if options.length > 1}{workspace.t('ui.ws.suggest.order')}{/if}
						{workspace.t('ui.ws.suggest.note')}
					</p>
					<OptionCards
						bind:value={selected}
						group={{ legend: workspace.t('ui.ws.suggest.available'), options, describedBy: hintId, disabled: saving }}
					/>
				{:else}
					<div role="status" tabindex="-1" class="space-y-2 rounded-lg border border-dashed p-4 text-center">
						<CalendarSearch class="text-muted-foreground mx-auto size-6" aria-hidden="true" />
						<p class="font-medium">{workspace.t('ui.ws.suggest.empty')}</p>
						<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.suggest.empty_hint')}</p>
					</div>
				{/if}
			{:else}
				<p role="status" class="text-muted-foreground">{workspace.t('ui.ws.suggest.again')}</p>
			{/if}
		</div>
		<Dialog.Footer class="flex-wrap">
			<Button variant="outline" class="pointer-coarse:min-h-11" disabled={saving} onclick={() => dismiss()}>
				{workspace.t(selected && !issue ? 'ui.ws.cancel' : 'ui.ws.close')}
			</Button>
			{#if !issue && result && options.length}
				<Button class="pointer-coarse:min-h-11" onclick={confirm} disabled={!selected || saving}>
					{workspace.t('ui.ws.spitex.assign')}
				</Button>
			{:else if !issue && result}
				<Button class="pointer-coarse:min-h-11" onclick={() => close(result?.reserve ? 'reserve' : 'capacity')}>
					{workspace.t(result.reserve ? 'ui.ws.reserve.title' : 'ui.ws.suggest.windows')}
				</Button>
			{:else if canAssign && !stale && ready && !loading}
				<Button class="pointer-coarse:min-h-11" disabled={saving} onclick={reload}>
					{workspace.t('ui.ws.suggest.refresh')}
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
