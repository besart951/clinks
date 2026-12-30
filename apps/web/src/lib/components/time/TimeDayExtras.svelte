<script lang="ts">
	import { tick } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Receipt from '@lucide/svelte/icons/receipt';
	import Percent from '@lucide/svelte/icons/percent';
	import StickyNote from '@lucide/svelte/icons/sticky-note';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import X from '@lucide/svelte/icons/x';
	import type { Rappen } from '@clinks/domain/records';
	import type { WorkExtraKind } from '@clinks/domain/work-time';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import type { TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { workExtraKindLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Expenses, surcharges and a note for the chosen day: «Hinzufügen ▾» opens the small form for each. */
	let { model, locked }: { model: TimeTracking; locked: boolean } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let open = $state<WorkExtraKind | 'note' | null>(null),
		label = $state(''),
		amount = $state<number | null>(null),
		note = $state('');
	const day = $derived(model.dayOf(model.selected));
	const strip = [
		{ id: 'expense', label: 'ui.ws.time.add_expense', icon: Receipt },
		{ id: 'surcharge', label: 'ui.ws.time.add_surcharge', icon: Percent },
		{ id: 'note', label: 'ui.ws.time.add_note', icon: StickyNote },
	] as const;

	function start(kind: WorkExtraKind | 'note') {
		open = kind;
		label = '';
		amount = null;
		note = day?.note ?? '';
	}
	// The menu would hand focus back to its button; the form's first field takes it instead.
	function focusForm(event: Event) {
		if (!open) return;
		event.preventDefault();
		void tick().then(() => document.getElementById(`${uid}-${open === 'note' ? 'note' : 'label'}`)?.focus());
	}
	const shown = (kind: WorkExtraKind, value: number) =>
		kind === 'expense' ? workspace.i18n.money(value as Rappen) : `+${value} %`;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (open === 'note') await model.days.setNote(note);
		else if (open && amount !== null)
			await model.days.addExtra({
				kind: open,
				label,
				amount: open === 'expense' ? Math.round(amount * 100) : Math.round(amount),
			});
		open = null;
	}
</script>

<div class="grid gap-3">
	{#if day?.extras.length || day?.note}
		<ul class="flex flex-wrap gap-1.5" aria-label={workspace.t('ui.ws.time.extras')}>
			{#each day.extras as extra (extra.id)}
				<li class="bg-muted inline-flex h-7 items-center gap-1.5 rounded-full ps-2.5 pe-1 text-xs">
					<span class="text-muted-foreground">{workspace.t(workExtraKindLabels[extra.kind])}</span>
					{extra.label}
					<span class="font-medium tabular-nums">{shown(extra.kind, extra.amount)}</span>
					{#if !locked}<button
							type="button"
							class="text-muted-foreground hover:text-foreground hover:bg-background grid size-5 place-items-center rounded-full"
							aria-label={workspace.t('ui.ws.time.remove_extra', { label: extra.label })}
							onclick={() => model.days.removeExtra(extra.id)}
						>
							<X class="size-3" aria-hidden="true" />
						</button>{/if}
				</li>
			{/each}
			{#if day.note}<li class="bg-muted inline-flex h-7 max-w-full items-center gap-1.5 rounded-full px-2.5 text-xs">
					<span class="text-muted-foreground">{workspace.t('ui.ws.time.note_label')}</span>
					<span class="truncate">{day.note}</span>
				</li>{/if}
		</ul>
	{/if}
	{#if !locked}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="outline"
						size="sm"
						class="justify-self-start"
						aria-label={workspace.t('ui.ws.time.add_extra_label')}
					>
						<Plus />{workspace.t('ui.ws.time.add_extra')}<ChevronDown class="text-muted-foreground" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" onCloseAutoFocus={focusForm}>
				{#each strip as item (item.id)}
					<DropdownMenu.Item onclick={() => start(item.id)}>
						<item.icon class="size-4" />{workspace.t(item.label)}
					</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{#if open}
			<form
				class="bg-muted/40 grid gap-2 rounded-lg border p-3"
				aria-label={workspace.t(strip.find((item) => item.id === open)?.label ?? 'ui.ws.time.add_extra')}
				onsubmit={submit}
			>
				{#if open === 'note'}
					<label class="grid gap-1 text-xs font-medium" for="{uid}-note">
						{workspace.t('ui.ws.time.note_label')}
						<Textarea id="{uid}-note" maxlength={500} class="min-h-16" bind:value={note} />
					</label>
				{:else}
					<div class="flex flex-wrap items-end gap-2">
						<label class="grid min-w-40 flex-1 gap-1 text-xs font-medium" for="{uid}-label">
							{workspace.t('ui.ws.time.extra_label')}
							<Input
								id="{uid}-label"
								class="h-9"
								required
								maxlength={120}
								placeholder={workspace.t(
									open === 'expense' ? 'ui.ws.time.expense_placeholder' : 'ui.ws.time.surcharge_placeholder',
								)}
								bind:value={label}
							/>
						</label>
						<label class="grid gap-1 text-xs font-medium" for="{uid}-amount">
							{workspace.t(open === 'expense' ? 'ui.ws.time.amount_chf' : 'ui.ws.time.amount_percent')}
							<Input
								id="{uid}-amount"
								type="number"
								required
								min={0}
								step={open === 'expense' ? 0.05 : 1}
								class="h-9 w-28 tabular-nums"
								bind:value={amount}
							/>
						</label>
					</div>
				{/if}
				<div class="flex justify-end gap-2">
					<Button type="button" variant="ghost" size="sm" onclick={() => (open = null)}>
						{workspace.t('ui.ws.cancel')}
					</Button>
					<Button type="submit" size="sm">
						{workspace.t(open === 'note' ? 'ui.ws.time.apply' : 'ui.ws.time.add')}
					</Button>
				</div>
			</form>
		{/if}
	{/if}
</div>
