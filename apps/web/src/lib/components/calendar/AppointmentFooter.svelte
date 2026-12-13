<script lang="ts">
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Footer as DialogFooter } from '@clinks/ui/components/ui/dialog';
	import type { AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		form,
		canWrite,
		cancel,
		askDelete,
	}: {
		form: AppointmentFormModel;
		canWrite: boolean;
		cancel: () => void;
		askDelete: () => void;
	} = $props();
	const workspace = useWorkspace();
</script>

<DialogFooter
	class="@container mx-0 shrink-0 flex-row flex-wrap items-center pb-[max(1rem,env(safe-area-inset-bottom))]"
>
	{#if form.original && canWrite}<Button
			variant="ghost"
			class="text-destructive mr-auto @max-[19rem]:w-10 @max-[19rem]:px-0"
			onclick={askDelete}
		>
			<Trash2 class="size-4" /><span class="@max-[19rem]:sr-only">{workspace.t('ui.ws.delete')}</span>
		</Button>{/if}
	<Button variant="outline" onclick={cancel}>
		{canWrite ? workspace.t('ui.ws.cancel') : workspace.t('ui.ws.close')}
	</Button>
	{#if canWrite}<Button type="submit" form="appointment-form" disabled={form.busy}>
			{workspace.t('ui.save')}
		</Button>{/if}
</DialogFooter>
