<script lang="ts">
	import { tick, untrack } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Copy from '@lucide/svelte/icons/copy';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { WindowDraft } from '#lib/features/spitex/capacity.svelte';
	import ConfirmDialog from '../common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import UnsavedChangesGuard from '../common/UnsavedChangesGuard.svelte';

	let { draft }: { draft: WindowDraft } = $props();
	const workspace = useWorkspace();
	const label = (d: string) => workspace.i18n.format(d, { weekday: 'long', day: 'numeric', month: 'short' });
	const week = untrack(() => draft.model.dates);
	let confirm = $state<ConfirmRequest | null>(null);
	let saved = $state(false);
	let body: HTMLDivElement;
	function close() {
		if (draft.busy) return;
		const discard = () => (draft.model.editor = null);
		if (draft.dirty) confirm = confirmDiscard(workspace, discard);
		else discard();
	}
	async function add(weekday: number) {
		draft.add(weekday);
		await tick();
		const section = body.querySelectorAll('fieldset')[weekday - 1];
		section?.querySelectorAll('input')[section.querySelectorAll('input').length - 2]?.focus();
	}
	async function submit(e: SubmitEvent) {
		e.preventDefault();
		saved = await draft.save();
		if (!saved) {
			await tick();
			body.querySelector<HTMLElement>('[role=alert]')?.focus();
		}
	}
	async function reload() {
		await draft.reload();
		await tick();
		body?.querySelector<HTMLElement>('[role="alert"], [role="status"]')?.focus();
	}
</script>

<Dialog.Root
	bind:open={
		() => true,
		(next) => {
			if (!next) close();
		}
	}
>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="inset-0 m-auto flex h-fit max-h-[calc(100dvh_-_1.5rem)] min-w-0 translate-x-0 translate-y-0 flex-col gap-3 overflow-clip p-4 sm:max-w-lg"
	>
		<Dialog.Header class="min-w-0 pe-7 text-left">
			<Dialog.Title>{workspace.t('ui.ws.capacity.windows')}</Dialog.Title>
			<Dialog.Description class="wrap-anywhere">
				{draft.name} · {workspace.t('ui.ws.capacity.week_dates', {
					from: workspace.i18n.date(week[0]),
					to: workspace.i18n.date(week[6]),
				})}
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} class="flex min-h-0 min-w-0 flex-col gap-3">
			<div bind:this={body} class="min-h-0 min-w-0 flex-1 space-y-2 overflow-y-auto px-1">
				<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.capacity.limit')}</p>
				<div class="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="outline"
						class="pointer-coarse:min-h-11"
						disabled={draft.busy || draft.changed}
						onclick={() => draft.copy()}
					>
						<Copy class="size-4" aria-hidden="true" />{workspace.t('ui.ws.capacity.copy')}
					</Button>
					<span class="text-muted-foreground min-w-28 flex-1 text-xs">{workspace.t('ui.ws.capacity.copy_help')}</span>
				</div>
				{#if draft.message}<p role="status" tabindex="-1" class="text-sm">{draft.message}</p>{/if}
				{#if draft.error}
					<div class="text-destructive space-y-2 text-sm" role="alert" tabindex="-1">
						<p>{draft.error}</p>
						{#if draft.changed}<Button type="button" variant="outline" disabled={draft.busy} onclick={reload}>
								{workspace.t('ui.ws.capacity.reload')}
							</Button>{/if}
					</div>
				{/if}
				<div class="divide-y">
					{#each week as day, i (day)}
						{@const weekday = i + 1}
						{@const caption = label(day)}
						<fieldset class="@container/hours min-w-0 space-y-1 py-1.5" disabled={draft.busy || draft.changed}>
							<legend class="sr-only">{caption}</legend>
							<div class="flex items-center justify-between gap-2">
								<span class="text-sm font-medium">{caption}</span>
								<Button
									type="button"
									variant="outline"
									size="icon-sm"
									class="shrink-0 pointer-coarse:size-11"
									aria-label={workspace.t('ui.ws.capacity.add', { day: caption })}
									onclick={() => add(weekday)}
								>
									<Plus class="size-4" aria-hidden="true" />
								</Button>
							</div>
							{#each draft.rows.filter((r) => r.weekday === weekday) as row, n (row)}
								<div
									class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] @min-[18rem]/hours:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5"
								>
									<label
										class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs @min-[18rem]/hours:grid @min-[18rem]/hours:gap-1"
									>
										<span>{workspace.t('ui.from')}</span><Input
											type="time"
											class="bg-field text-foreground min-w-0 px-1.5 text-sm pointer-coarse:min-h-11"
											required
											aria-label={workspace.t('ui.ws.capacity.start', { day: caption, n: n + 1 })}
											bind:value={row.from}
										/>
									</label>
									<label
										class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs @min-[18rem]/hours:grid @min-[18rem]/hours:gap-1"
									>
										<span>{workspace.t('ui.to')}</span><Input
											type="time"
											class="bg-field text-foreground min-w-0 px-1.5 text-sm pointer-coarse:min-h-11"
											required
											aria-label={workspace.t('ui.ws.capacity.end', { day: caption, n: n + 1 })}
											bind:value={row.to}
										/>
									</label>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										class="col-start-2 row-start-1 row-span-2 @min-[18rem]/hours:col-start-3 @min-[18rem]/hours:row-span-1 @min-[18rem]/hours:self-end pointer-coarse:size-11"
										aria-label={workspace.t('ui.ws.capacity.remove', { day: caption, n: n + 1 })}
										onclick={() => draft.remove(row)}
									>
										<X class="size-4" aria-hidden="true" />
									</Button>
								</div>
							{/each}
						</fieldset>
					{/each}
				</div>
			</div>
			<div class="flex flex-wrap justify-end gap-2 border-t pt-3">
				<Button variant="outline" type="button" disabled={draft.busy} onclick={close}>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button type="submit" disabled={!draft.dirty || draft.busy || draft.changed}>{workspace.t('ui.save')}</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirm} />
<UnsavedChangesGuard dirty={draft.dirty && !saved} />
