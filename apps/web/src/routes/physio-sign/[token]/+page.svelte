<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { receiptUncertain, type PatientSignature } from '#lib/data/physio-contracts';
	import FileSignature from '@lucide/svelte/icons/file-signature';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import SignaturePad from '#lib/components/physio/SignaturePad.svelte';
	import { MockApiError } from '#lib/data/database';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const token = page.params.token ?? '';
	let preview = $state<Awaited<ReturnType<typeof workspace.physioContracts.details>> | null>(null);
	let signerName = $state('');
	let place = $state('');
	let strokes = $state<{ x: number; y: number }[][]>([]);
	let consent = $state(false);
	let limit = $state(false);
	let busy = $state(false);
	let submitted = $state.raw<PatientSignature | null>(null);
	let fatal = $state('');
	let error = $state('');
	let signedAt = $state('');
	const staffSession = $derived(workspace.session.status !== 'anonymous');
	onMount(async () => {
		try {
			await workspace.session.ready;
			if (staffSession) return;
			preview = await workspace.physioContracts.details(token);
		} catch (failure) {
			fatal = workspace.message(failure);
		}
	});

	function clearDraft() {
		preview = null;
		submitted = null;
		signerName = '';
		place = '';
		strokes = [];
		consent = false;
	}
	function watchExpiry(expiresAt: string) {
		const until = Date.parse(expiresAt);
		function check() {
			if (Date.now() >= until) {
				fatal = workspace.t(submitted ? 'ui.ws.physio_contract.check_status' : 'error.ws.contract_link_invalid');
				clearDraft();
			}
		}
		const timer = window.setTimeout(check, Math.max(0, until - Date.now()));
		window.addEventListener('pageshow', check);
		document.addEventListener('visibilitychange', check);
		return () => {
			clearTimeout(timer);
			window.removeEventListener('pageshow', check);
			document.removeEventListener('visibilitychange', check);
		};
	}
	$effect(() => (preview ? watchExpiry(preview.expiresAt) : undefined));
	async function sign(event: SubmitEvent) {
		event.preventDefault();
		if (busy || staffSession || !preview || limit || !consent) return;
		if (!strokes.length) {
			error = workspace.t('ui.ws.physio_contract.draw_required');
			return;
		}
		const retry = !!submitted;
		busy = true;
		error = '';
		try {
			submitted ??= {
				signerName: signerName.trim(),
				place: place.trim(),
				consent: true,
				strokes: $state.snapshot(strokes),
			};
			const result = await workspace.physioContracts.sign(token, submitted);
			signedAt = result.signedAt;
			clearDraft();
		} catch (failure) {
			if (failure instanceof MockApiError && failure.code === 'not_found') {
				clearDraft();
				fatal = workspace.t('ui.ws.physio_contract.check_status');
			} else if (receiptUncertain(failure)) {
				error = workspace.t('ui.ws.physio_contract.uncertain');
			} else {
				if (!retry) submitted = null;
				error = workspace.message(failure);
			}
		} finally {
			busy = false;
		}
	}
</script>

<PublicCard icon={FileSignature} title={workspace.t('ui.ws.physio_contract.sign_page')} wide>
	{#if workspace.session.status === 'loading'}
		<SkeletonRows rows={2} />
	{:else if staffSession}
		<p>{workspace.t('ui.ws.physio_contract.staff_browser')}</p>
	{:else if signedAt}
		<p role="status">{workspace.t('ui.ws.physio_contract.confirmed', { time: workspace.i18n.dateTime(signedAt) })}</p>
	{:else if fatal}
		<p role="alert" class="text-destructive">{fatal}</p>
	{:else if preview}
		{#if !workspace.remote}<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.physio_contract.demo')}</p>{/if}
		<article class="space-y-3 border-b pb-5" aria-labelledby="contract-title">
			<p class="text-muted-foreground text-sm">{preview.practiceName} · {preview.patientName}</p>
			<h2 id="contract-title" class="text-xl font-semibold">{preview.title}</h2>
			<div class="whitespace-pre-wrap [tab-size:4] [overflow-wrap:anywhere] leading-relaxed">{preview.body}</div>
		</article>
		<form onsubmit={sign} class="space-y-4">
			<fieldset disabled={busy || submitted !== null} class="grid gap-4 sm:grid-cols-2">
				<FormField id="signer-name" label={workspace.t('ui.ws.physio_contract.signer_name')}>
					<Input id="signer-name" bind:value={signerName} required maxlength={120} autocomplete="off" />
				</FormField>
				<FormField id="signer-place" label={workspace.t('ui.ws.physio_contract.place')}>
					<Input id="signer-place" bind:value={place} required maxlength={120} autocomplete="off" />
				</FormField>
			</fieldset>
			<SignaturePad bind:limit bind:strokes disabled={busy || submitted !== null} />
			<label class="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					required
					disabled={busy || submitted !== null}
					bind:checked={consent}
					class="mt-1"
				/>{workspace.t('ui.ws.physio_contract.consent')}
			</label>
			{#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
			<Button type="submit" disabled={busy || limit}>
				{workspace.t(submitted && !busy ? 'ui.try_again' : 'ui.ws.physio_contract.sign_submit')}
			</Button>
		</form>
	{:else}
		<SkeletonRows rows={3} />
	{/if}
</PublicCard>
