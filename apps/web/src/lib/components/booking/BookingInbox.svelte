<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import Inbox from '@lucide/svelte/icons/inbox';
	import { href } from '#lib/navigation';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: Pick<BookingPractice, 'busy' | 'decide' | 'inbox'> } = $props();
	const workspace = useWorkspace();
	let notes = $state<Record<string, string>>({});
</script>

<div class="grid min-w-0 gap-3">
	{#each model.inbox as row (row.appointmentId)}<article class="grid gap-2 rounded-lg border p-4 text-sm">
			<h3 class="font-semibold">{row.bookingTypeName} · {row.patientName}</h3>
			<p>{workspace.i18n.format(new Date(row.startsAt), { dateStyle: 'medium', timeStyle: 'short' })}</p>
			{#if row.seriesId}<p>{workspace.t('ui.ws.booking.series')}</p>{/if}{#if row.hasPrescription}<p>
					{workspace.t('ui.ws.booking.prescription')} · {workspace.t('ui.ws.booking.' + row.hasPrescription)}
				</p>{/if}{#if row.payerKind}<p>
					{workspace.t('ui.ws.booking.payer')} · {workspace.t('ui.ws.booking.' + row.payerKind)}
				</p>{/if}{#if row.note}<p>{row.note}</p>{/if}
			{#if row.addressMismatchWarning}<a
					class="min-h-11 content-center font-medium underline"
					href={href('/contacts/' + row.partyId)}
				>
					{workspace.t('ui.ws.booking.address_mismatch')}
				</a>{/if}
			<FormField id="note-{row.appointmentId}" label={workspace.t('ui.ws.booking.decision_note')}>
				<Textarea id="note-{row.appointmentId}" rows={2} maxlength={1000} bind:value={notes[row.appointmentId]} />
			</FormField>
			<div class="flex flex-wrap gap-2">
				{#each [true, false] as approve (approve)}<Button
						variant={approve ? 'default' : 'outline'}
						class="min-h-11"
						disabled={model.busy}
						onclick={() => model.decide(row.appointmentId, approve, notes[row.appointmentId] ?? '')}
					>
						{workspace.t(approve ? 'ui.ws.booking.approve' : 'ui.ws.booking.decline')}
					</Button>{/each}
			</div>
		</article>{:else}<EmptyState icon={Inbox} title={workspace.t('ui.ws.booking.empty_inbox')} />{/each}
</div>
