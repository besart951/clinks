<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import FileSignature from '@lucide/svelte/icons/file-signature';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { PublicContract, Submit } from '@clinks/contracts/contracts';
	import { publicContractsRepo, type PublicContractsRepo } from '#lib/data/contracts/public';
	import PublicCard from '#lib/components/common/PublicCard.svelte';
	import PdfPreview from '#lib/components/documents/PdfPreview.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const ws = useWorkspace();
	const token = page.params.token ?? '';
	let repo: PublicContractsRepo;
	let view = $state.raw<PublicContract | null>(null),
		busy = $state(false),
		error = $state(''),
		code = $state(''),
		receipt = $state.raw<Submit | null>(null);
	async function perform(work: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await work();
		} catch (e) {
			error = e instanceof Error ? e.message : ws.message(e);
		} finally {
			busy = false;
		}
	}
	async function open() {
		await ws.session.ready;
		if (ws.session.status !== 'anonymous') {
			error = ws.t('ui.ws.physio_contract.staff_browser');
			return;
		}
		repo = await publicContractsRepo(
			token,
			(key) => ws.t(key),
			() => ws.i18n.locale,
		);
		view = await repo.view();
		if (view.state === 'otp') await repo.requestOtp();
	}
	onMount(() => {
		void perform(open);
	});
	function fields(v: Extract<PublicContract, { state: 'ready' }>) {
		return v.fields.filter((f) => f.roleKey === v.roleKey);
	}
	async function sign(data: FormData) {
		if (view?.state !== 'ready') return;
		const values: Submit['values'] = {};
		for (const f of fields(view)) {
			const v = String(data.get('field-' + f.id) ?? '').trim();
			if (v) values[f.id] = f.type === 'signature' ? { kind: 'typed', name: v } : f.type === 'checkbox' ? true : v;
		}
		receipt ??= { place: String(data.get('signing-place')), consent: true, values };
		const result = await repo.submit(receipt);
		view = { state: 'signed', ...result };
		receipt = null;
	}
</script>

<PublicCard
	icon={FileSignature}
	wide
	title={view?.state === 'ready' || view?.state === 'otp' ? view.title : ws.t('ui.ws.physio_contract.sign_page')}
>
	{#if error}<p role="alert">{error}</p>{/if}
	{#if view?.state === 'ready'}
		<PdfPreview load={() => repo.pdf(false)} />
		<form
			method="post"
			class="grid gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget);
				void perform(() => sign(data));
			}}
		>
			<fieldset class="grid gap-3" disabled={busy || !!receipt}>
				<legend>{view.signerName}</legend>
				{#each fields(view) as f (f.id)}
					<label class="grid min-h-12 content-center gap-1">
						{f.label}
						{#if f.type === 'checkbox'}<input type="checkbox" name={'field-' + f.id} required={f.required} />
						{:else}<Input
								type={f.type === 'date' ? 'date' : 'text'}
								name={'field-' + f.id}
								required={f.required}
								maxlength={f.type === 'signature' ? 120 : 2000}
								autocomplete={f.type === 'signature' ? 'name' : 'off'}
							/>{/if}
					</label>
				{/each}
				<label>
					{ws.t('ui.ws.physio_contract.place')}<Input
						name="signing-place"
						required
						maxlength={120}
						autocomplete="address-level2"
					/>
				</label>
				<label class="flex min-h-12 items-center gap-2">
					<input required type="checkbox" name="consent" />{ws.t('ui.ws.physio_contract.consent')}
				</label>
			</fieldset>
			<Button type="submit" class="min-h-12" disabled={busy}>
				{ws.t(receipt ? 'ui.try_again' : 'ui.ws.physio_contract.sign_submit')}
			</Button>
		</form>
	{:else if view?.state === 'otp'}
		<p>{view.practiceName} · {view.maskedEmail}</p>
		<form
			method="post"
			class="grid gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void perform(async () => {
					await repo.verifyOtp(code);
					view = await repo.view();
				});
			}}
		>
			<label>
				{ws.t('ui.ws.auth.code')}<Input
					name="code"
					bind:value={code}
					required
					maxlength={6}
					pattern="[0-9]{6}"
					inputmode="numeric"
					autocomplete="one-time-code"
				/>
			</label>
			<Button type="submit" disabled={busy} class="min-h-12">{ws.t('ui.ws.auth.verify_submit')}</Button>
		</form>
		<Button type="button" variant="outline" disabled={busy} onclick={() => perform(() => repo.requestOtp())}>
			{ws.t('ui.ws.auth.resend_code')}
		</Button>
	{:else if view?.state === 'signed'}
		<p role="status">{ws.t('ui.ws.physio_contract.confirmed', { time: ws.i18n.dateTime(view.signedAt) })}</p>
		{#if view.sealedPdfAvailable}<PdfPreview load={() => repo.pdf(true)} /><Button
				onclick={() =>
					perform(async () => {
						await ws.platform.files.save(await repo.pdf(true), 'contract.pdf');
					})}
			>
				{ws.t('ui.ws.physio_contract.download')}
			</Button>{/if}
	{:else if view?.state === 'waiting'}<p role="status">{ws.t('ui.ws.physio_contract.pending')}</p>
		<Button disabled={busy} onclick={() => perform(open)}>{ws.t('ui.try_again')}</Button>
	{:else if error}<Button disabled={busy} onclick={() => perform(open)}>{ws.t('ui.try_again')}</Button>
	{:else}<p role="status">{ws.t('ui.loading')}</p>{/if}
</PublicCard>
