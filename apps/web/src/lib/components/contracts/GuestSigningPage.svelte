<script lang="ts">
	import { onMount, tick } from 'svelte';
	import FilePenLine from '@lucide/svelte/icons/file-pen-line';
	import MailCheck from '@lucide/svelte/icons/mail-check';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Clock3 from '@lucide/svelte/icons/clock-3';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Download from '@lucide/svelte/icons/download';

	import { GuestSigning } from '#lib/features/contracts/guest-signing.svelte';
	import type { ContractFieldDefinition } from '@clinks/domain/contracts';
	import PdfSurface from './PdfSurface.svelte';
	import GuestField from './GuestField.svelte';
	import GuestDocument from './GuestDocument.svelte';
	import './guest-sign.css';
	let { token, kiosk = false }: { token: string; kiosk?: boolean } = $props();
	const model = () => new GuestSigning(token),
		m = model(),
		uid = $props.id();
	let reason = $state(''),
		now = $state(Date.now()),
		pageIndex = $state(0),
		renderFailed = $state(false),
		pendingField = $state<ContractFieldDefinition | null>(null);
	let surface: HTMLElement;
	let fieldDialog: HTMLDialogElement,
		declineDialog: HTMLDialogElement,
		active = $state<ContractFieldDefinition | null>(null);
	let place = $state<HTMLInputElement>(null!),
		consent = $state<HTMLInputElement>(null!);
	const left = $derived(m.required.filter((f) => m.missing.includes(f.id)).length);
	const cooldown = $derived(Math.max(0, Math.ceil((m.until - now) / 1000)));
	onMount(() => {
		void m.load();
		const timer = setInterval(() => {
			now = Date.now();
			if (m.ready && now >= Date.parse(m.ready.expiresAt)) {
				m.clear();
			}
		}, 1000);
		return () => clearInterval(timer);
	});
	// Modal dialogs live in the top layer, outside the page's branches: once the link is gone or the document is
	// declined, close them, so the next person at a kiosk sees no field or comment of the last one.
	$effect(() => {
		if (!m.expired && !m.declined) return;
		fieldDialog?.close();
		declineDialog?.close();
		active = null;
		pendingField = null;
		reason = '';
		m.code = '';
	});
	async function verify(event: SubmitEvent) {
		event.preventDefault();
		await m.verify();
		if (m.invalidCode) {
			await tick();
			document.getElementById(uid + '-code')?.focus();
		}
	}
	async function edit(field: ContractFieldDefinition) {
		if (!m.documentVisible) return;
		if (field.overlay && field.overlay.pageIndex !== pageIndex) {
			pendingField = field;
			m.painted = false;
			pageIndex = field.overlay.pageIndex;
			return;
		}
		active = field;
		await tick();
		if (!fieldDialog.open) fieldDialog.showModal();
		focusField(fieldDialog);
	}
	function pagePainted(index: number) {
		if (index !== pageIndex) return;
		m.painted = true;
		if (pendingField) {
			const field = pendingField;
			pendingField = null;
			void edit(field);
		}
	}
	function failedPreview() {
		m.painted = false;
		pendingField = null;
		renderFailed = true;
	}
	function retryPreview() {
		renderFailed = false;
		void m.load();
	}
	function focusField(el: Element | null) {
		if (!el) return;
		const control = el.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)');
		control?.focus({ preventScroll: true });
		el.scrollIntoView({
			block: 'center',
			behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
		});
	}
	async function next() {
		const missing = m.missing;
		if (m.ready?.kind === 'editor') {
			const pending = new Set(missing);
			const fields = surface.querySelectorAll<HTMLElement>('.sign-paper [data-sign-field]');
			const first = Array.from(fields).find((el) => pending.has(el.dataset.signField ?? ''));
			focusField(first ?? null);
			return;
		}
		const field = m.ready?.fields.find((f) => f.id === missing[0]);
		if (field?.overlay) await edit(field);
	}
	async function finish() {
		if (!m.retry) {
			if (m.missing.length) {
				await next();
				return;
			}
			if (!m.signingPlace) {
				place.reportValidity();
				place.focus();
				return;
			}
			if (!m.consent) {
				consent.reportValidity();
				consent.focus();
				return;
			}
		}
		await m.sign();
	}
	function clean() {
		m.clear();
		location.replace(location.pathname + location.search + '#/sign-complete');
	}
</script>

<svelte:head><meta name="referrer" content="no-referrer" /></svelte:head>
<main bind:this={surface} class="sign-guest" class:sign-status={!m.ready} lang={m.lang.locale}>
	<div class:sign-stage={!m.ready}>
		{#if m.error && !m.expired}<p role="alert">{m.error}</p>{/if}
		{#if m.expired}<Link2Off aria-hidden="true" class="size-6 text-muted-foreground" />
			<h1>{m.lang.t('error.ws.contract_link_invalid')}</h1>
		{:else if m.declined}<CircleCheck aria-hidden="true" class="size-6 text-success" />
			<h1>{m.lang.t('ui.ws.guest_sign.declined')}</h1>
		{:else if !m.view}{#if m.busy}<p role="status">{m.lang.t('ui.loading')}</p>{:else}<button
					type="button"
					onclick={() => m.load()}
				>
					{m.lang.t('ui.ws.booking.retry')}
				</button>{/if}
		{:else if m.view.state === 'waiting'}<Clock3 aria-hidden="true" class="size-6 text-muted-foreground" />
			<h1>{m.lang.t('ui.ws.guest_sign.waiting')}</h1>
			<button type="button" onclick={() => m.load()}>{m.lang.t('ui.ws.booking.retry')}</button>
		{:else if m.view.state === 'otp'}<p class="flex items-start gap-2 text-sm text-muted-foreground">
				<MailCheck aria-hidden="true" class="size-5 shrink-0" />{m.view.practiceName}
			</p>
			<h1>{m.lang.t('ui.ws.guest_sign.verify')}</h1>
			<form class="sign-card" onsubmit={verify}>
				<p>{m.lang.t('ui.ws.booking.code_sent', { email: m.view.maskedEmail })}</p>
				<label>
					{m.lang.t('ui.ws.booking.code')}<input
						required
						id={uid + '-code'}
						bind:value={m.code}
						aria-invalid={m.invalidCode}
						aria-describedby={m.invalidCode ? uid + '-code-error' : undefined}
						oninput={() => (m.invalidCode = false)}
						pattern={'[0-9]{6}'}
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength="6"
					/>
				</label>
				{#if m.invalidCode}
					<p id={uid + '-code-error'} role="alert">{m.lang.t('ui.ws.booking.bad_code')}</p>
				{/if}
				<button type="submit" class="primary" disabled={m.busy}>{m.lang.t('ui.ws.guest_sign.verify')}</button>
				<button type="button" disabled={m.busy || cooldown > 0} onclick={() => m.resend()}>
					{m.lang.t('ui.ws.booking.resend')}{cooldown ? ' (' + cooldown + ' s)' : ''}
				</button>
			</form>
		{:else if m.view.state === 'signed'}<CircleCheck aria-hidden="true" class="size-6 text-success" />
			<h1>
				{m.lang.t(m.view.sealedPdfAvailable ? 'ui.ws.guest_sign.sealed' : 'ui.ws.guest_sign.saved')}
			</h1>
			{#if m.view.sealedPdfAvailable}<button
					type="button"
					class="primary"
					disabled={m.busy}
					onclick={() => m.download()}
				>
					<Download aria-hidden="true" class="size-4 shrink-0" />{m.lang.t('ui.ws.guest_sign.download')}
				</button>{/if}
		{:else if m.ready}
			<header class="sign-head">
				<p class="text-sm text-muted-foreground">{m.ready.practiceName}</p>
				<h1>
					<FilePenLine aria-hidden="true" class="size-5 shrink-0 mt-1 text-muted-foreground" /><span>
						{m.ready.title}
					</span>
				</h1>
				<p class="text-sm text-muted-foreground">
					{m.ready.signerName} · {m.ready.signerRoles.find((s) => s.roleKey === m.ready?.roleKey)?.roleLabel}
				</p>
			</header>
			<div class="sign-progress">
				<p class="flex items-center gap-2 text-sm font-medium tabular-nums" role="status">
					{#if left}<ListChecks aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />{:else}<CircleCheck
							aria-hidden="true"
							class="size-4 shrink-0 text-success"
						/>{/if}
					{m.lang.t('ui.ws.guest_sign.progress', { count: left, total: m.required.length })}
				</p>
				<button type="button" disabled={!m.documentVisible || !left || m.busy || !!m.retry} onclick={() => next()}>
					{m.lang.t('ui.ws.guest_sign.next')}
				</button>
			</div>
			{#if m.ready.kind === 'editor'}<GuestDocument model={m} />
			{:else if m.base}<PdfSurface
					source={{ file: m.base, t: m.lang.t }}
					bind:pageIndex={
						() => pageIndex,
						(n) => {
							m.painted = false;
							pageIndex = n;
						}
					}
					events={{ onpaint: pagePainted, onerror: failedPreview }}
				>
					{#snippet layer(n: number)}
						{#each m.ready?.fields.filter((f) => f.overlay?.pageIndex === n) ?? [] as field (field.id)}{@const box =
								field.overlay!}
							<span
								class="overlay-marker"
								aria-hidden="true"
								class:mine={field.roleKey === m.ready?.roleKey}
								style:left={box.xPct + '%'}
								style:top={box.yPct + '%'}
								style:width={box.widthPct + '%'}
								style:height={box.heightPct + '%'}
							>
								{field.roleKey === m.ready?.roleKey ? '✎' : '◷'}
								{field.label}
							</span>
							<button
								type="button"
								class="overlay-hit"
								style:left={'min(' + box.xPct + '%, calc(100% - 44px))'}
								style:top={'min(' + box.yPct + '%, calc(100% - 44px))'}
								style:width={box.widthPct + '%'}
								style:height={box.heightPct + '%'}
								aria-label={field.label}
								disabled={!m.documentVisible}
								onclick={() => edit(field)}
							>
							</button>{/each}
					{/snippet}
				</PdfSurface>
				<div class="sign-field-index">
					{#each m.ready.fields as f (f.id)}<button type="button" disabled={!m.documentVisible} onclick={() => edit(f)}>
							{f.label}
						</button>{/each}
				</div>
			{/if}
			{#if m.ready.kind === 'pdf_overlay' && (renderFailed || (!m.base && m.error))}<button
					type="button"
					onclick={retryPreview}
				>
					{m.lang.t('ui.ws.booking.retry')}
				</button>{/if}
			<form
				class="sign-card"
				novalidate
				onsubmit={(e) => {
					e.preventDefault();
					void finish();
				}}
			>
				<h2 class="flex items-center gap-2 border-b pb-3">
					<ShieldCheck aria-hidden="true" class="size-4 text-muted-foreground shrink-0" />{m.lang.t(
						'ui.ws.guest_sign.review',
					)}
				</h2>
				{#if !m.placeField}<label>
						{m.lang.t('ui.ws.guest_sign.place')}<input
							bind:this={place}
							required
							maxlength="120"
							bind:value={m.place}
							disabled={!m.documentVisible || !!m.retry}
							autocomplete="address-level2"
						/>
					</label>{/if}
				<label class="check">
					<input
						bind:this={consent}
						type="checkbox"
						required
						bind:checked={m.consent}
						disabled={!m.documentVisible || !!m.retry}
					/>{m.lang.t('ui.ws.guest_sign.consent')}
				</label>
				<button type="submit" class="primary" disabled={!m.documentVisible || m.busy}>
					{m.lang.t(m.retry ? 'ui.ws.booking.retry' : 'ui.ws.guest_sign.submit')}
				</button>
				{#if m.ready.allowRecipientDecline && !m.retry}<button
						type="button"
						disabled={m.busy}
						onclick={() => declineDialog.showModal()}
					>
						{m.lang.t('ui.ws.guest_sign.decline')}
					</button>{/if}
			</form>
		{/if}
		{#if kiosk && (m.declined || m.view?.state === 'signed' || m.expired)}<button type="button" onclick={clean}>
				{m.lang.t('ui.ws.guest_sign.clear')}
			</button>{/if}
	</div>
	<dialog bind:this={fieldDialog} aria-labelledby={uid + '-field'}>
		<h2 id={uid + '-field'}>{active?.label}</h2>
		{#if active}<GuestField model={m} field={active} />{/if}<button type="button" onclick={() => fieldDialog.close()}>
			{m.lang.t('ui.ws.close')}
		</button>
	</dialog>
	<dialog bind:this={declineDialog} aria-labelledby={uid + '-decline'}>
		<h2 id={uid + '-decline'}>{m.lang.t('ui.ws.guest_sign.decline')}</h2>
		<label>
			{m.lang.t('ui.ws.guest_sign.comment')}<textarea maxlength="500" bind:value={reason}></textarea>
		</label>{#if m.error}<p role="alert">{m.error}</p>{/if}
		<button type="button" onclick={() => declineDialog.close()}>{m.lang.t('ui.ws.cancel')}</button><button
			type="button"
			disabled={m.busy}
			onclick={async () => {
				await m.decline(reason);
				if (m.declined) declineDialog.close();
			}}
		>
			{m.lang.t('ui.ws.guest_sign.confirm_decline')}
		</button>
	</dialog>
</main>
