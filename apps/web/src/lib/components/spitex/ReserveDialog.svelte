<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import X from '@lucide/svelte/icons/x';
	import type { ReserveCandidate } from '@clinks/domain/spitex-reserve';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { VisitReserveModel } from '#lib/features/spitex/reserve.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SearchPicker from '../common/SearchPicker.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';

	let { visit, people, close }: { visit: Appointment; people: Person[]; close: () => void } = $props();
	const workspace = useWorkspace();
	const model = untrack(() => new VisitReserveModel(workspace.visitReserves, visit.id, (e) => workspace.message(e)));
	const names = $derived(new Map<string, string>(people.map((p) => [p.id, p.name])));
	const choices = $derived(
		people
			.filter((p) => model.view?.eligibleUserIds.includes(p.id) && !model.draft?.includes(p.id))
			.map((p) => ({ value: p.id, label: p.name, detail: p.jobTitle })),
	);
	const editable = $derived(visit.status !== 'cancelled' && visit.status !== 'done');
	const canClearEmpty = $derived(
		model.draft?.length === 0 &&
			!model.view?.candidates.length &&
			!!visit.reserveState &&
			(!!visit.assigneeId || !model.view?.sourceLabel),
	);
	function statusLabel(candidate: ReserveCandidate) {
		if (candidate.status === 'declined') return workspace.t('ui.ws.reserve.declined');
		if (candidate.status === 'confirmed') return workspace.t('ui.ws.reserve.confirmed');
		if (model.view?.confirmedUserId) return workspace.t('ui.ws.reserve.stand_down');
		return workspace.t(candidate.userId === model.firstPending ? 'ui.ws.reserve.next' : 'ui.ws.reserve.waiting');
	}
	let confirmation = $state<ConfirmRequest | null>(null);
	let announcement = $state('');
	let section: HTMLDivElement;
	const name = (id: string) => names.get(id) ?? workspace.t('ui.ws.reserve.inactive');
	onMount(() => {
		void model.load();
	});
	function closeDialog(open: boolean) {
		if (open || model.busy) return;
		if (!model.dirty) return close();
		confirmation = {
			title: workspace.t('ui.ws.unsaved.title'),
			description: workspace.t('ui.ws.unsaved.text'),
			confirmLabel: workspace.t('ui.ws.unsaved.discard'),
			destructive: true,
			onConfirm: close,
		};
	}
	async function move(id: string, offset: number) {
		model.move(id, offset);
		announcement = workspace.t('ui.ws.reserve.moved', {
			name: name(id),
			position: (model.draft?.indexOf(id) ?? 0) + 1,
		});
		await tick();
		const row = section.querySelector('[data-row="' + CSS.escape(id) + '"]');
		(
			row?.querySelector<HTMLElement>('[data-move="' + offset + '"]:not(:disabled)') ??
			row?.querySelector<HTMLElement>('[data-move]:not(:disabled)')
		)?.focus();
	}
	async function remove(id: string) {
		const at = model.draft?.indexOf(id) ?? 0;
		model.remove(id);
		await tick();
		const buttons = section.querySelectorAll<HTMLElement>('[data-remove]');
		(buttons[Math.min(at, buttons.length - 1)] ?? section.querySelector<HTMLElement>('[role=combobox]'))?.focus();
	}
	function decision(action: 'decline' | 'confirm') {
		const id = model.firstPending;
		if (!id) return;
		const title = workspace.t(action === 'confirm' ? 'ui.ws.reserve.take_over' : 'ui.ws.reserve.decline');
		confirmation = {
			title,
			description: workspace.t(action === 'confirm' ? 'ui.ws.reserve.take_over_text' : 'ui.ws.reserve.decline_text', {
				name: name(id),
			}),
			confirmLabel: title,
			onConfirm: () => model.decide(action),
		};
	}
</script>

<Dialog.Root open onOpenChange={closeDialog}>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="inset-0 m-auto flex h-fit max-h-[calc(100dvh_-_2rem)] min-w-0 translate-x-0 translate-y-0 flex-col overflow-clip sm:max-w-lg"
	>
		<Dialog.Header class="min-w-0 pe-7">
			<Dialog.Title>{workspace.t('ui.ws.reserve.title')}</Dialog.Title>
			<Dialog.Description class="break-words">
				{visit.title} · {workspace.i18n.dateTime(visit.start)}
			</Dialog.Description>
		</Dialog.Header>
		<div bind:this={section} class="min-h-0 min-w-0 space-y-4 overflow-y-auto">
			{#if model.error}<div role="alert" class="space-y-2">
					<p>{model.error}</p>
					<Button variant="outline" disabled={model.busy} onclick={() => model.load()}>
						{workspace.t('ui.ws.booking.retry')}
					</Button>
				</div>{/if}
			{#if !model.view}{#if model.busy}<p role="status">{workspace.t('ui.loading')}</p>{/if}
			{:else}
				{#if model.view.sourceLabel}<p class="text-muted-foreground break-words text-sm">
						{workspace.t('ui.ws.reserve.source', { name: model.view.sourceLabel })}
					</p>{/if}
				{#if model.draft}
					<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.reserve.order_hint')}</p>
					<ol class="space-y-1.5">
						{#each model.draft as id, i (id)}<li
								data-row={id}
								class="flex min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-lg border ps-2 pe-1 py-1"
							>
								<span class="min-w-0 flex-1 break-words text-sm">{i + 1}. {name(id)}</span>
								<span class="flex flex-wrap">
									<Button
										size="icon"
										variant="ghost"
										class="size-11"
										data-move="-1"
										aria-label={workspace.t('ui.ws.reserve.up', { name: name(id) })}
										disabled={model.busy || i === 0}
										onclick={() => move(id, -1)}
									>
										<ArrowUp />
									</Button>
									<Button
										size="icon"
										variant="ghost"
										class="size-11"
										data-move="1"
										aria-label={workspace.t('ui.ws.reserve.down', { name: name(id) })}
										disabled={model.busy || i === (model.draft?.length ?? 0) - 1}
										onclick={() => move(id, 1)}
									>
										<ArrowDown />
									</Button>
									<Button
										size="icon"
										variant="ghost"
										class="size-11"
										data-remove
										aria-label={workspace.t('ui.ws.reserve.remove', { name: name(id) })}
										disabled={model.busy}
										onclick={() => remove(id)}
									>
										<X />
									</Button>
								</span>
							</li>{/each}
					</ol>
					{#if choices.length && !model.busy}<SearchPicker
							value=""
							label={workspace.t('ui.ws.reserve.add')}
							placeholder={workspace.t('ui.ws.reserve.add')}
							options={choices}
							class="min-h-11 w-full"
							onchange={(id) => model.add(id)}
						/>{:else if !model.busy}<p class="text-muted-foreground text-sm">
							{workspace.t('ui.ws.reserve.no_available')}
						</p>{/if}
				{:else}
					{#if !model.view.candidates.length}<p>{workspace.t('ui.ws.reserve.none')}</p>{:else}
						<ol class="space-y-2">
							{#each model.view.candidates as c, i (c.userId)}<li
									class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 border-b py-2 text-sm"
								>
									<strong class="min-w-0 break-words">{i + 1}. {name(c.userId)}</strong>
									<span class="text-muted-foreground">
										{statusLabel(c)}
									</span>
								</li>{/each}
						</ol>
						{#if editable && !model.view.confirmedUserId && model.firstPending}
							<div class="flex flex-wrap gap-2">
								<Button
									class="min-h-11"
									disabled={model.busy || !model.view.eligibleUserIds.includes(model.firstPending)}
									onclick={() => decision('confirm')}
								>
									{workspace.t('ui.ws.reserve.take_over')}
								</Button>
								<Button variant="outline" class="min-h-11" disabled={model.busy} onclick={() => decision('decline')}>
									{workspace.t('ui.ws.reserve.decline')}
								</Button>
							</div>
						{:else if !model.view.confirmedUserId && !model.firstPending}<p class="text-sm">
								{workspace.t('ui.ws.reserve.exhausted')}
							</p>{/if}
					{/if}
					{#if editable}
						<Button variant="outline" class="min-h-11" disabled={model.busy} onclick={() => model.edit()}>
							{workspace.t(model.view.candidates.length ? 'ui.ws.reserve.edit' : 'ui.ws.reserve.create')}
						</Button>
					{/if}
				{/if}
			{/if}
			<p role="status" class="sr-only">{announcement}</p>
		</div>
		<Dialog.Footer class="shrink-0 flex-wrap gap-2">
			{#if model.draft}
				<Button
					variant="outline"
					disabled={model.busy}
					onclick={() => {
						model.draft = null;
						model.error = '';
					}}
				>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button disabled={(!model.dirty && !canClearEmpty) || model.busy} onclick={() => model.save()}>
					{workspace.t('ui.save')}
				</Button>
			{:else}<Button variant="outline" disabled={model.busy} onclick={() => closeDialog(false)}>
					{workspace.t('ui.ws.close')}
				</Button>{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirmation} />
