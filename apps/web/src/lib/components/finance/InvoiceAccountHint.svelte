<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { isQrIban, isValidSwissIban } from '@clinks/domain/qr-bill';
	import FormField from '#lib/components/common/FormField.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Without a valid IBAN the invoice has no payment part: the account is entered right where it is missed. */
	const workspace = useWorkspace();
	let iban = $state('');
	let error = $state('');
	let busy = $state(false);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const value = iban.trim();
		error = isValidSwissIban(value) && !isQrIban(value) ? '' : workspace.t('ui.ws.settings.iban_invalid');
		if (error) return;
		busy = true;
		try {
			await workspace.run(
				async () => {
					await workspace.account.updateTenant({ iban: value });
					await workspace.session.refresh();
				},
				{
					success: 'ui.ws.inline.saved',
					successParams: { field: workspace.t('ui.ws.settings.iban') },
				},
			);
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="grid gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
	aria-labelledby="inv-account-title"
>
	<div class="flex items-center justify-between gap-2">
		<h2 id="inv-account-title" class="text-sm font-semibold">{workspace.t('ui.ws.invoice.account_title')}</h2>
		<span class="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium">
			{workspace.t('ui.ws.invoice.qr_bill')}
		</span>
	</div>
	<p class="text-muted-foreground text-xs leading-relaxed">{workspace.t('ui.ws.invoice.account_text')}</p>
	{#if workspace.session.can('settings.manage')}
		<form class="grid gap-2" novalidate onsubmit={save}>
			<FormField id="inv-iban" label={workspace.t('ui.ws.settings.iban')} {error}>
				<div class="flex gap-2">
					<Input
						id="inv-iban"
						class="bg-field min-w-0 flex-1 font-mono text-[13px]"
						placeholder="CH93 0076 2011 6238 5295 7"
						autocomplete="off"
						autocapitalize="characters"
						spellcheck={false}
						aria-invalid={!!error}
						aria-describedby={error ? 'inv-iban-error' : undefined}
						bind:value={iban}
					/>
					<Button type="submit" size="sm" class="h-9" disabled={busy}>{workspace.t('ui.save')}</Button>
				</div>
			</FormField>
		</form>
	{:else}
		<p class="text-xs">{workspace.t('ui.ws.invoice.account_admin')}</p>
	{/if}
</section>
