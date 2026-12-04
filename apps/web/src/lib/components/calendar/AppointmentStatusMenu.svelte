<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { appointmentStatuses, type AppointmentStatus } from '@clinks/domain/types';
	import type { AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The status as a small pill in the dialog's head: it is changed seldom, so it stays out of the form. */
	let { form, disabled }: { form: AppointmentFormModel; disabled: boolean } = $props();
	const workspace = useWorkspace();
	const dots = {
		planned: 'bg-sky-500',
		confirmed: 'bg-emerald-600',
		done: 'bg-muted-foreground',
		cancelled: 'bg-red-500',
	} as const satisfies Record<AppointmentStatus, string>;
	const label = (status: AppointmentStatus) => workspace.t(`ui.ws.appointment.status.${status}`);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger {disabled}>
		{#snippet child({ props })}<Button
				{...props}
				id="a-status"
				variant="secondary"
				size="xs"
				class="rounded-full"
				aria-label={workspace.t('ui.ws.calendar.status_label', { status: label(form.value.status) })}
			>
				<span class="size-1.5 rounded-full {dots[form.value.status]}" aria-hidden="true"></span>
				{label(form.value.status)}
				<ChevronDown class="text-muted-foreground" />
			</Button>{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-44">
		<DropdownMenu.RadioGroup
			bind:value={() => form.value.status, (next) => (form.value.status = next as AppointmentStatus)}
		>
			{#each appointmentStatuses as status (status)}
				<DropdownMenu.RadioItem value={status} closeOnSelect>
					<span class="size-1.5 rounded-full {dots[status]}" aria-hidden="true"></span>{label(status)}
				</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</DropdownMenu.Content>
</DropdownMenu.Root>
