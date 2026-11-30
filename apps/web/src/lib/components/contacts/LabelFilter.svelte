<script lang="ts">
	import Tags from '@lucide/svelte/icons/tags';
	import X from '@lucide/svelte/icons/x';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import type { LabelId } from '@clinks/domain/ids';
	import type { LabelCatalog } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Filter by labels: any of the ticked options within a group, every group with a tick must match. */
	let { catalog, value = $bindable([]) }: { catalog: LabelCatalog; value: LabelId[] } = $props();
	const workspace = useWorkspace();
	const groups = $derived(
		catalog.groups
			.filter((group) => !group.archived)
			.map((group) => ({ ...group, options: group.options.filter((option) => !option.archived) }))
			.filter((group) => group.options.length > 0),
	);

	function flip(id: LabelId) {
		value = value.includes(id) ? value.filter((candidate) => candidate !== id) : [...value, id];
	}
</script>

{#if groups.length > 0}
	<Popover.Root>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" class="gap-1.5">
					<Tags class="size-4" />{workspace.t('ui.ws.labels.title')}
					{#if value.length > 0}<span
							class="bg-primary text-primary-foreground rounded-full px-1.5 text-xs tabular-nums"
						>
							{value.length}
						</span>{/if}
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="max-h-[min(70vh,28rem)] w-72 overflow-y-auto p-3" align="start">
			<div class="space-y-3">
				{#each groups as group (group.id)}
					<fieldset class="space-y-1">
						<legend class="text-muted-foreground mb-1 text-xs font-medium">{group.name}</legend>
						{#each group.options as option (option.id)}
							<label class="hover:bg-accent flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1.5 text-sm">
								<Checkbox checked={value.includes(option.id)} onCheckedChange={() => flip(option.id)} />
								{option.name}
							</label>
						{/each}
					</fieldset>
				{/each}
				{#if value.length > 0}
					<Button variant="ghost" size="sm" class="w-full" onclick={() => (value = [])}>
						<X class="size-4" />{workspace.t('ui.ws.labels.filter_clear')}
					</Button>
				{/if}
			</div>
		</Popover.Content>
	</Popover.Root>
{/if}
