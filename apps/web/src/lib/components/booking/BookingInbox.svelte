<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { href } from '#lib/navigation';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: BookingPractice } = $props();
	const w = $derived(model.workspace);
	let notes = $state<Record<string, string>>({});
</script>

<div class="booking-form">
	{#each model.inbox as row (row.appointmentId)}<article class="grid gap-2 rounded-lg border p-3">
			<h3>{row.bookingTypeName} · {row.patientName}</h3>
			<p>{w.i18n.format(new Date(row.startsAt), { dateStyle: 'medium', timeStyle: 'short' })}</p>
			{#if row.seriesId}<p>{w.t('ui.ws.booking.series')}</p>{/if}{#if row.hasPrescription}<p>
					{w.t('ui.ws.booking.prescription')} · {w.t('ui.ws.booking.' + row.hasPrescription)}
				</p>{/if}{#if row.payerKind}<p>
					{w.t('ui.ws.booking.payer')} · {w.t('ui.ws.booking.' + row.payerKind)}
				</p>{/if}{#if row.note}<p>{row.note}</p>{/if}
			{#if row.addressMismatchWarning}<a
					class="min-h-11 content-center font-medium underline"
					href={href('/contacts/' + row.partyId)}
				>
					{w.t('ui.ws.booking.address_mismatch')}
				</a>{/if}
			<label>
				{w.t('ui.ws.booking.decision_note')}<textarea maxlength="1000" bind:value={notes[row.appointmentId]}></textarea>
			</label>
			<div class="booking-row">
				{#each [true, false] as approve (approve)}<Button
						variant={approve ? 'default' : 'outline'}
						class="min-h-11"
						disabled={model.busy}
						onclick={() =>
							model.act(() => model.repo.decide(row.appointmentId, approve, notes[row.appointmentId] ?? ''))}
					>
						{w.t(approve ? 'ui.ws.booking.approve' : 'ui.ws.booking.decline')}
					</Button>{/each}
			</div>
		</article>{:else}<p>{w.t('ui.ws.booking.empty_inbox')}</p>{/each}
</div>
