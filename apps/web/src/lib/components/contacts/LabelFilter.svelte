<script lang="ts">
	import Tags from '@lucide/svelte/icons/tags';
	import X from '@lucide/svelte/icons/x';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { LabelId } from '@clinks/domain/ids';
	import type { LabelCatalog } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';
	import LabelChecklist from './LabelChecklist.svelte';

	/** Filter by labels: any of the ticked options within a group, every group with a tick must match. */
	let { catalog, value = $bindable([]) }: { catalog: LabelCatalog; value: LabelId[] } = $props();
	const workspace = useWorkspace();
	const any = $derived(
		catalog.groups.some((group) => !group.archived && group.options.some((option) => !option.archived)),
	);
</script>

{#if any}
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
				<LabelChecklist {catalog} bind:value />
				{#if value.length > 0}
					<Button variant="ghost" size="sm" class="w-full" onclick={() => (value = [])}>
						<X class="size-4" />{workspace.t('ui.ws.labels.filter_clear')}
					</Button>
				{/if}
			</div>
		</Popover.Content>
	</Popover.Root>
{/if}
