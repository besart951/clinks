<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import StickyNote from '@lucide/svelte/icons/sticky-note';
	import Hourglass from '@lucide/svelte/icons/hourglass';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** What most appointments do without: notes and, for a visit, an arrival window. Each opens in its own box. */
	let { form, canWrite }: { form: AppointmentFormModel; canWrite: boolean } = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	let showNotes = $state(!!form.value.notes);
	const offersWindow = $derived(form.value.kind === 'spitex');
	const box = 'bg-muted/40 grid gap-2 rounded-xl border p-3';
	const head = 'text-muted-foreground flex items-center gap-1.5 text-xs font-medium';
</script>

<div class="grid gap-2.5 ps-8">
	{#if canWrite && (!showNotes || (offersWindow && !form.windowEnabled))}
		<div class="-ms-2.5 flex flex-wrap gap-1">
			{#if !showNotes}<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					aria-label={workspace.t('ui.ws.calendar.add_note')}
					onclick={() => (showNotes = true)}
				>
					<Plus />{workspace.t('ui.ws.field.notes')}
				</Button>{/if}
			{#if offersWindow && !form.windowEnabled}<Button
					variant="ghost"
					size="sm"
					class="text-muted-foreground"
					aria-label={workspace.t('ui.ws.calendar.add_window')}
					onclick={() => (form.windowEnabled = true)}
				>
					<Plus />{workspace.t('ui.ws.calendar.arrival_window')}
				</Button>{/if}
		</div>
	{/if}

	{#if showNotes}
		<div class={box}>
			<div class="flex items-center justify-between gap-2">
				<label for="a-notes" class={head}>
					<StickyNote class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.field.notes')}
				</label>
				{#if canWrite}<Button
						variant="ghost"
						size="icon-xs"
						aria-label={workspace.t('ui.ws.calendar.remove_note')}
						onclick={() => {
							form.value.notes = '';
							showNotes = false;
						}}
					>
						<X />
					</Button>{/if}
			</div>
			<Textarea id="a-notes" rows={2} class="bg-background" bind:value={form.value.notes} />
		</div>
	{/if}

	{#if offersWindow && form.windowEnabled}
		<div class={box}>
			<div class="flex items-center justify-between gap-2">
				<span class={head}>
					<Hourglass class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.calendar.arrival_window')}
				</span>
				{#if canWrite}<Button
						variant="ghost"
						size="icon-xs"
						aria-label={workspace.t('ui.ws.calendar.remove_window')}
						onclick={() => form.removeWindow()}
					>
						<X />
					</Button>{/if}
			</div>
			<div class="grid grid-cols-2 gap-3">
				<FormField id="a-window-from" label={workspace.t('ui.ws.spitex.window_from')} error={form.fields.windowFrom}>
					<Input
						id="a-window-from"
						type="time"
						step="300"
						class="bg-background"
						aria-invalid={!!form.fields.windowFrom}
						aria-describedby={form.fields.windowFrom ? 'a-window-from-error' : undefined}
						bind:value={form.value.windowFrom}
					/>
				</FormField>
				<FormField id="a-window-to" label={workspace.t('ui.ws.spitex.window_to')} error={form.fields.windowTo}>
					<Input
						id="a-window-to"
						type="time"
						step="300"
						class="bg-background"
						aria-invalid={!!form.fields.windowTo}
						aria-describedby={form.fields.windowTo ? 'a-window-to-error' : undefined}
						bind:value={form.value.windowTo}
					/>
				</FormField>
			</div>
		</div>
	{/if}
</div>
