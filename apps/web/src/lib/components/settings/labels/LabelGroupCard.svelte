<script lang="ts">
	import Tags from '@lucide/svelte/icons/tags';

	import { tick } from 'svelte';
	import Archive from '@lucide/svelte/icons/archive';
	import ArchiveRestore from '@lucide/svelte/icons/archive-restore';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Grip from '@lucide/svelte/icons/grip-vertical';
	import Plus from '@lucide/svelte/icons/plus';
	import type { ContactLabel, LabelGroup } from '@clinks/domain/contact-labels';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import InlineCell from '#lib/components/kit/InlineCell.svelte';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import type { LabelSettingsModel } from '#lib/features/settings/labels.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import LabelColorPicker from './LabelColorPicker.svelte';

	/**
	 * One group of the catalog, read as text: its name edits in place, its options are ordered with the grip (dragged,
	 * or by arrow keys on it), and the rest waits behind ⋯.
	 */
	let {
		model,
		group,
		groups,
	}: {
		model: LabelSettingsModel;
		group: LabelGroup & { options: ContactLabel[] };
		groups: (LabelGroup & { options: ContactLabel[] })[];
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const options = $derived(model.showArchived ? group.options : group.options.filter((option) => !option.archived));
	let draft = $state(''),
		dragging = $state<ContactLabel | null>(null),
		over = $state<number | null>(null),
		announcement = $state('');

	async function addOption(event: SubmitEvent) {
		event.preventDefault();
		if (!draft.trim()) return;
		if ((await model.addOption(group, draft)) !== null) draft = '';
	}

	function rename(value: string, save: (name: string) => unknown, current: string) {
		const name = value.trim();
		if (name && name !== current) return save(name);
	}

	/** Moves an option and keeps the keyboard on its grip, saying where it went. */
	async function place(option: ContactLabel, target: number) {
		await model.moveTo(options, option, target);
		announcement = workspace.t('ui.ws.labels.moved_to', { name: option.name, position: target + 1 });
		await settle(`${uid}-grip-${option.id}`, target);
	}

	/** The list re-renders once the catalog has synced: then the moved grip gets the focus back. */
	async function settle(id: string, target: number) {
		for (let frame = 0; frame < 60; frame++) {
			await tick();
			await new Promise((done) => requestAnimationFrame(done));
			const row = document.getElementById(id)?.closest('li');
			if (row?.parentElement && [...row.parentElement.children].indexOf(row) === target) break;
		}
		document.getElementById(id)?.focus();
	}

	function gripKey(event: KeyboardEvent, option: ContactLabel, index: number) {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		void place(option, index + step);
	}

	function drop(event: DragEvent, index: number) {
		event.preventDefault();
		const option = dragging;
		dragging = null;
		over = null;
		if (option) void place(option, index);
	}
</script>

<section
	class="bg-card min-w-0 rounded-[var(--detail-radius)] border"
	aria-label={group.name}
	class:opacity-60={group.archived}
>
	<header class="flex flex-wrap items-center gap-2 border-b px-3 py-1.5">
		<h3
			class="flex min-w-0 flex-1 items-center gap-1.5 text-[length:var(--detail-title)] font-semibold [overflow-wrap:anywhere]"
		>
			<Tags aria-hidden="true" class="size-4 shrink-0" />
			<InlineCell
				cell={{ value: group.name, label: workspace.t('ui.ws.labels.group_name'), maxlength: 80 }}
				onsave={(value) => rename(value, (name) => model.updateGroup(group, { name }), group.name)}
			/>
		</h3>
		<!-- Facts as caption text; only the deviation «Archiviert» is a badge (design system: badges mark deviations). -->
		<span
			class="text-muted-foreground order-last flex basis-full flex-wrap items-center gap-1.5 text-xs sm:order-none sm:basis-auto"
		>
			{workspace.t(group.multiple ? 'ui.ws.labels.kind_multiple' : 'ui.ws.labels.kind_single')}{#if group.role}
				· {workspace.t(contactRoleLabels[group.role])}{/if}
			{#if group.archived}<Badge variant="outline">{workspace.t('ui.ws.labels.archived')}</Badge>{/if}
		</span>
		<RowActions
			label={workspace.t('ui.ws.labels.group_actions', { name: group.name })}
			actions={[
				{
					label: workspace.t(group.multiple ? 'ui.ws.labels.make_single' : 'ui.ws.labels.make_multiple'),
					onselect: () => void model.updateGroup(group, { multiple: !group.multiple }),
				},
				...(groups[0] === group
					? []
					: [
							{
								label: workspace.t('ui.ws.labels.move_up'),
								icon: ArrowUp,
								onselect: () => void model.move(groups, group, -1),
							},
						]),
				...(groups.at(-1) === group
					? []
					: [
							{
								label: workspace.t('ui.ws.labels.move_down'),
								icon: ArrowDown,
								onselect: () => void model.move(groups, group, 1),
							},
						]),
				{
					label: workspace.t(group.archived ? 'ui.ws.labels.restore' : 'ui.ws.labels.archive'),
					icon: group.archived ? ArchiveRestore : Archive,
					onselect: () => void model.updateGroup(group, { archived: !group.archived }),
				},
			]}
		/>
	</header>
	<p class="sr-only" role="status" aria-live="polite">{announcement}</p>
	<ul class="divide-y" aria-label={workspace.t('ui.ws.labels.options_of', { group: group.name })}>
		{#each options as option, index (option.id)}
			<li
				class="flex items-center gap-1 px-2 py-1 {option.archived ? 'opacity-60' : ''} {over === index && dragging
					? 'shadow-[inset_0_2px_0_var(--primary)]'
					: ''} {dragging?.id === option.id ? 'opacity-40' : ''}"
				ondragover={(event) => {
					if (!dragging) return;
					event.preventDefault();
					over = index;
				}}
				ondragleave={() => (over = over === index ? null : over)}
				ondrop={(event) => drop(event, index)}
			>
				<!-- The grip: dragged with a pointer, moved with the arrow keys; ⋯ offers the same on touch. -->
				<button
					id="{uid}-grip-{option.id}"
					type="button"
					draggable="true"
					class="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid size-8 shrink-0 cursor-grab place-items-center rounded-md outline-none focus-visible:ring-2 active:cursor-grabbing pointer-coarse:size-11"
					aria-label={workspace.t('ui.ws.labels.reorder', { name: option.name })}
					aria-describedby="{uid}-grip-hint"
					onkeydown={(event) => gripKey(event, option, index)}
					ondragstart={(event) => {
						dragging = option;
						event.dataTransfer?.setData('text/plain', option.id);
						const row = (event.currentTarget as HTMLElement).closest('li');
						if (row) event.dataTransfer?.setDragImage(row, 16, 16);
					}}
					ondragend={() => {
						dragging = null;
						over = null;
					}}
				>
					<Grip class="size-4" aria-hidden="true" />
				</button>
				<LabelColorPicker
					value={option.color}
					label={workspace.t('ui.ws.labels.color_of', { name: option.name })}
					onchange={(color) => model.updateOption(option, { color })}
				/>
				<span class="min-w-0 flex-1">
					<InlineCell
						cell={{ value: option.name, label: workspace.t('ui.ws.labels.option_name'), maxlength: 80 }}
						onsave={(value) => rename(value, (name) => model.updateOption(option, { name }), option.name)}
					/>
				</span>
				<RowActions
					label={workspace.t('ui.ws.labels.option_actions', { name: option.name })}
					actions={[
						...(index === 0
							? []
							: [
									{
										label: workspace.t('ui.ws.labels.move_up'),
										icon: ArrowUp,
										onselect: () => void place(option, index - 1),
									},
								]),
						...(index === options.length - 1
							? []
							: [
									{
										label: workspace.t('ui.ws.labels.move_down'),
										icon: ArrowDown,
										onselect: () => void place(option, index + 1),
									},
								]),
						{
							label: workspace.t(option.archived ? 'ui.ws.labels.restore' : 'ui.ws.labels.archive'),
							icon: option.archived ? ArchiveRestore : Archive,
							onselect: () => void model.updateOption(option, { archived: !option.archived }),
						},
					]}
				/>
			</li>
		{:else}
			<li class="text-muted-foreground px-3 py-3 text-sm">{workspace.t('ui.ws.labels.no_options')}</li>
		{/each}
	</ul>
	<p id="{uid}-grip-hint" class="sr-only">{workspace.t('ui.ws.labels.reorder_hint')}</p>
	{#if !group.archived}
		<form class="flex gap-2 border-t p-3" onsubmit={addOption}>
			<Input
				bind:value={draft}
				class="h-8"
				placeholder={workspace.t('ui.ws.labels.new_option')}
				aria-label={workspace.t('ui.ws.labels.new_option_in', { group: group.name })}
			/>
			<Button type="submit" size="sm" variant="outline" disabled={!draft.trim()}>
				<Plus class="size-4" />{workspace.t('ui.ws.labels.add')}
			</Button>
		</form>
	{/if}
</section>
