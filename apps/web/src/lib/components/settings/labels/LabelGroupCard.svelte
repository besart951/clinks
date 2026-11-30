<script lang="ts">
	import Archive from '@lucide/svelte/icons/archive';
	import ArchiveRestore from '@lucide/svelte/icons/archive-restore';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Plus from '@lucide/svelte/icons/plus';
	import type { ContactLabel, LabelGroup } from '@clinks/domain/types';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import type { LabelSettingsModel } from '#lib/features/settings/labels.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import LabelColorPicker from './LabelColorPicker.svelte';

	/** One group of the catalog: its name, kind and role, and its options to rename, colour, order and archive. */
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
	const options = $derived(model.showArchived ? group.options : group.options.filter((option) => !option.archived));
	let draft = $state('');

	async function addOption(event: SubmitEvent) {
		event.preventDefault();
		if (!draft.trim()) return;
		if ((await model.addOption(group, draft)) !== null) draft = '';
	}

	function rename(value: string, save: (name: string) => unknown, current: string) {
		const name = value.trim();
		if (name && name !== current) save(name);
	}
</script>

<section class="bg-card rounded-xl border" aria-label={group.name} class:opacity-60={group.archived}>
	<header class="flex flex-wrap items-center gap-2 border-b p-3">
		<Input
			id="label-group-{group.id}"
			class="h-8 min-w-0 flex-1 font-medium"
			value={group.name}
			aria-label={workspace.t('ui.ws.labels.group_name')}
			onchange={(event) => rename(event.currentTarget.value, (name) => model.updateGroup(group, { name }), group.name)}
		/>
		<!-- Facts as caption text; only the deviation «Archiviert» is a badge (design system: badges mark deviations). -->
		<span
			class="text-muted-foreground order-last flex basis-full flex-wrap items-center gap-1.5 text-xs sm:order-none sm:basis-auto"
		>
			{workspace.t(group.multiple ? 'ui.ws.labels.kind_multiple' : 'ui.ws.labels.kind_single')}{#if group.role}
				· {workspace.t(contactRoleLabels[group.role])}{/if}
			{#if group.archived}<Badge variant="outline">{workspace.t('ui.ws.labels.archived')}</Badge>{/if}
		</span>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="icon"
						class="size-8 shrink-0"
						aria-label={workspace.t('ui.ws.more_actions')}
					>
						<Ellipsis class="size-4" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end">
				<DropdownMenu.Item onclick={() => model.updateGroup(group, { multiple: !group.multiple })}>
					{workspace.t(group.multiple ? 'ui.ws.labels.make_single' : 'ui.ws.labels.make_multiple')}
				</DropdownMenu.Item>
				<DropdownMenu.Item disabled={groups[0] === group} onclick={() => model.move(groups, group, -1)}>
					<ArrowUp class="size-4" />{workspace.t('ui.ws.labels.move_up')}
				</DropdownMenu.Item>
				<DropdownMenu.Item disabled={groups.at(-1) === group} onclick={() => model.move(groups, group, 1)}>
					<ArrowDown class="size-4" />{workspace.t('ui.ws.labels.move_down')}
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item onclick={() => model.updateGroup(group, { archived: !group.archived })}>
					{#if group.archived}<ArchiveRestore class="size-4" />{workspace.t('ui.ws.labels.restore')}{:else}<Archive
							class="size-4"
						/>{workspace.t('ui.ws.labels.archive')}{/if}
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</header>
	<ul class="divide-y">
		{#each options as option, index (option.id)}
			<li class="flex items-center gap-1 px-3 py-1.5" class:opacity-60={option.archived}>
				<LabelColorPicker
					value={option.color}
					label={workspace.t('ui.ws.labels.color_of', { name: option.name })}
					onchange={(color) => model.updateOption(option, { color })}
				/>
				<Input
					class="h-8 flex-1 border-transparent shadow-none hover:border-input focus-visible:border-input"
					value={option.name}
					aria-label={workspace.t('ui.ws.labels.option_name')}
					onchange={(event) =>
						rename(event.currentTarget.value, (name) => model.updateOption(option, { name }), option.name)}
				/>
				<Button
					variant="ghost"
					size="icon"
					class="size-8"
					disabled={index === 0}
					aria-label={workspace.t('ui.ws.labels.move_up_named', { name: option.name })}
					onclick={() => model.move(options, option, -1)}
				>
					<ArrowUp class="size-4" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="size-8"
					disabled={index === options.length - 1}
					aria-label={workspace.t('ui.ws.labels.move_down_named', { name: option.name })}
					onclick={() => model.move(options, option, 1)}
				>
					<ArrowDown class="size-4" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="size-8"
					aria-label={workspace.t(option.archived ? 'ui.ws.labels.restore_named' : 'ui.ws.labels.archive_named', {
						name: option.name,
					})}
					onclick={() => model.updateOption(option, { archived: !option.archived })}
				>
					{#if option.archived}<ArchiveRestore class="size-4" />{:else}<Archive class="size-4" />{/if}
				</Button>
			</li>
		{:else}
			<li class="text-muted-foreground px-3 py-3 text-sm">{workspace.t('ui.ws.labels.no_options')}</li>
		{/each}
	</ul>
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
