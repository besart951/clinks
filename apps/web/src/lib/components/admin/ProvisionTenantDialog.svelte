<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import MailCheck from '@lucide/svelte/icons/mail-check';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { coreModules, industries, moduleKeys, type ModuleKey, type PlanCode } from '@clinks/domain/modules';
	import { plans } from '@clinks/domain/plans';
	import type { PlatformCreatedTenant, PlatformCreateTenantInput } from '#lib/data/account';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Dialog for super administrators to pre-configure a new tenant and issue administrator invitation links. */
	let {
		open,
		onclose,
		oncreate,
	}: {
		open: boolean;
		onclose: () => void;
		oncreate: (input: PlatformCreateTenantInput) => Promise<PlatformCreatedTenant | null>;
	} = $props();

	const workspace = useWorkspace();
	const optionalModules = moduleKeys.filter((module) => !coreModules.includes(module));

	function defaultForm() {
		return {
			name: '',
			industry: 'spitex' as (typeof industries)[number],
			plan: 'business' as PlanCode,
			billingExempt: true,
			billingNote: '',
			enabledModules: [...new Set([...coreModules, 'spitex', 'planner', 'finance', 'mail'])] as ModuleKey[],
			street: '',
			houseNumber: '',
			zip: '',
			city: '',
			vatNumber: '',
			welcomeMessage: '',
			sendInvitations: true,
			administrators: [{ firstName: '', email: '' }],
		};
	}

	let form = $state(defaultForm());
	let busy = $state(false);
	let result = $state<PlatformCreatedTenant | null>(null);
	let copyState = $state<{ id: string | null; message: string; ok: boolean }>({ id: null, message: '', ok: true });
	let copyTimer: ReturnType<typeof setTimeout> | null = null;
	let lastAnnouncement = '';

	function resetAndClose() {
		if (copyTimer) clearTimeout(copyTimer);
		form = defaultForm();
		result = null;
		copyState = { id: null, message: '', ok: true };
		onclose();
	}

	function toggleModule(module: ModuleKey, checked: boolean) {
		form.enabledModules = checked
			? [...new Set([...form.enabledModules, module])]
			: form.enabledModules.filter((entry) => entry !== module);
	}

	function addAdmin() {
		if (form.administrators.length >= 10) return;
		form.administrators = [...form.administrators, { firstName: '', email: '' }];
	}

	function removeAdmin(index: number) {
		if (form.administrators.length <= 1) return;
		form.administrators = form.administrators.filter((_, position) => position !== index);
	}

	async function copyLink(id: string, link: string) {
		let ok: boolean;
		try {
			await navigator.clipboard.writeText(link);
			ok = true;
		} catch {
			ok = false;
		}
		if (copyTimer) clearTimeout(copyTimer);
		let message = workspace.t(ok ? 'ui.ws.admin.provision_copied' : 'ui.ws.admin.provision_copy_failed');
		if (message === lastAnnouncement) message += '\u00A0';
		lastAnnouncement = message;
		copyState = { id, message, ok };
		copyTimer = setTimeout(() => {
			copyState = { id: null, message: '', ok: true };
		}, 2000);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !form.name.trim()) return;
		busy = true;
		try {
			const admins = form.administrators
				.map((entry) => ({ firstName: entry.firstName.trim(), email: entry.email.trim().toLowerCase() }))
				.filter((entry) => entry.email.length > 0);
			const hasAddress = form.street.trim() || form.houseNumber.trim() || form.zip.trim() || form.city.trim();
			const created = await oncreate({
				name: form.name.trim(),
				industry: form.industry,
				plan: form.plan,
				enabledModules: [...new Set([...coreModules, ...form.enabledModules])],
				billingExempt: form.billingExempt,
				billingNote: form.billingNote.trim(),
				...(hasAddress
					? {
							address: {
								street: form.street.trim(),
								houseNumber: form.houseNumber.trim(),
								zip: form.zip.trim(),
								city: form.city.trim(),
							},
						}
					: {}),
				vatNumber: form.vatNumber.trim(),
				administrators: admins,
				sendInvitations: form.sendInvitations,
				welcomeMessage: form.welcomeMessage.trim(),
			});
			if (created) result = created;
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root
	{open}
	onOpenChange={(next) => {
		if (!next) resetAndClose();
	}}
>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-xl"
	>
		{#if result}
			<Dialog.Header class="shrink-0">
				<Dialog.Title>{workspace.t('ui.ws.admin.provision_result_title', { tenant: result.tenant.name })}</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.ws.admin.provision_result_text')}</Dialog.Description>
			</Dialog.Header>
			<div class="min-h-0 flex-1 overflow-y-auto pr-1">
				{#if result.invitations.length === 0}
					<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.admin.provision_result_empty')}</p>
				{:else}
					<ul class="space-y-3">
						{#each result.invitations as item (item.id)}
							<li class="bg-muted/40 space-y-2 rounded-lg border p-3">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<div class="min-w-0">
										<p class="truncate text-sm font-semibold">
											{item.firstName ? `${item.firstName} · ${item.email}` : item.email}
										</p>
										<p class="text-muted-foreground text-xs">{item.roleName}</p>
									</div>
									<Badge variant={item.sent ? 'secondary' : 'outline'}>
										{#if item.sent}<MailCheck class="size-3.5" aria-hidden="true" />{/if}
										{workspace.t(item.sent ? 'ui.ws.admin.provision_sent' : 'ui.ws.admin.provision_link_only')}
									</Badge>
								</div>
								<div class="flex flex-col gap-2 sm:flex-row sm:items-center">
									<Input readonly value={item.link} aria-label={item.email} class="min-w-0 flex-1 font-mono text-xs" />
									<div class="flex shrink-0 items-center gap-2">
										<Button
											type="button"
											variant="outline"
											size="sm"
											class="max-sm:w-full"
											onclick={() => copyLink(item.id, item.link)}
										>
											{#if copyState.id === item.id && copyState.ok}
												<Check class="size-4" aria-hidden="true" />
											{:else}
												<Copy class="size-4" aria-hidden="true" />
											{/if}
											{workspace.t('ui.ws.booking.copy_link')}
										</Button>
										<span role="status" class="text-muted-foreground text-xs empty:hidden">
											{copyState.id === item.id ? copyState.message : ''}
										</span>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			<Dialog.Footer class="shrink-0">
				<Button type="button" onclick={resetAndClose}>{workspace.t('ui.ws.admin.provision_done')}</Button>
			</Dialog.Footer>
		{:else}
			<Dialog.Header class="shrink-0">
				<Dialog.Title>{workspace.t('ui.ws.admin.provision_title')}</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.ws.admin.provision_description')}</Dialog.Description>
			</Dialog.Header>
			<form id="provision-tenant-form" class="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" onsubmit={submit}>
				<div class="grid gap-1.5">
					<label for="prov-name" class="text-sm font-medium">{workspace.t('ui.tenant_name')}</label>
					<Input id="prov-name" name="name" required maxlength={200} bind:value={form.name} />
				</div>

				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.admin.provision_industry')}</legend>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
						{#each industries as option (option)}
							<label
								class="hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
							>
								<input
									type="radio"
									name="industry"
									value={option}
									checked={form.industry === option}
									onchange={() => (form.industry = option)}
									class="accent-primary"
								/>
								<span>{workspace.t(`ui.ws.onboarding.industry_${option}`)}</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.admin.plan')}</legend>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
						{#each plans as option (option.code)}
							<label
								class="hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5 flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
							>
								<input
									type="radio"
									name="plan"
									value={option.code}
									checked={form.plan === option.code}
									onchange={() => (form.plan = option.code)}
									class="accent-primary"
								/>
								<span>{workspace.t(`ui.ws.billing.plan_${option.code}`)}</span>
							</label>
						{/each}
					</div>
				</fieldset>

				<div class="flex items-start justify-between gap-3 rounded-lg border p-3">
					<div class="min-w-0 space-y-0.5">
						<label for="prov-exempt" class="text-sm font-medium">{workspace.t('ui.ws.admin.billing_exempt')}</label>
						<p id="prov-exempt-hint" class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.admin.billing_exempt_hint')}
						</p>
					</div>
					<Switch id="prov-exempt" aria-describedby="prov-exempt-hint" bind:checked={form.billingExempt} />
				</div>

				<div class="grid gap-1.5">
					<label for="prov-note" class="text-sm font-medium">{workspace.t('ui.ws.admin.billing_note')}</label>
					<Input id="prov-note" name="billingNote" maxlength={500} bind:value={form.billingNote} />
				</div>

				<fieldset class="space-y-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.admin.modules')}</legend>
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
						{#each optionalModules as module (module)}
							<label
								class="hover:bg-muted/50 flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
							>
								<span>{workspace.t(`ui.ws.module.${module}`)}</span>
								<input
									type="checkbox"
									name="enabledModules"
									value={module}
									checked={form.enabledModules.includes(module)}
									onchange={(event) => toggleModule(module, event.currentTarget.checked)}
									class="accent-primary size-4"
								/>
							</label>
						{/each}
					</div>
				</fieldset>

				<div class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_5rem]">
					<div class="grid gap-1.5">
						<label for="prov-street" class="text-sm font-medium">
							{workspace.t('ui.ws.admin.provision_address_street')}
						</label>
						<Input id="prov-street" maxlength={256} bind:value={form.street} />
					</div>
					<div class="grid gap-1.5">
						<label for="prov-number" class="text-sm font-medium">
							{workspace.t('ui.ws.admin.provision_address_number')}
						</label>
						<Input id="prov-number" maxlength={16} bind:value={form.houseNumber} />
					</div>
				</div>

				<div class="grid grid-cols-1 gap-2 sm:grid-cols-[7rem_1fr_1fr]">
					<div class="grid gap-1.5">
						<label for="prov-zip" class="text-sm font-medium">{workspace.t('ui.ws.admin.provision_address_zip')}</label>
						<Input id="prov-zip" maxlength={24} bind:value={form.zip} />
					</div>
					<div class="grid gap-1.5">
						<label for="prov-city" class="text-sm font-medium">
							{workspace.t('ui.ws.admin.provision_address_city')}
						</label>
						<Input id="prov-city" maxlength={128} bind:value={form.city} />
					</div>
					<div class="grid gap-1.5">
						<label for="prov-vat" class="text-sm font-medium">{workspace.t('ui.ws.admin.provision_vat')}</label>
						<Input id="prov-vat" maxlength={50} bind:value={form.vatNumber} />
					</div>
				</div>

				<fieldset class="space-y-2 rounded-lg border p-3">
					<legend class="px-1 text-sm font-medium">{workspace.t('ui.ws.admin.provision_admins')}</legend>
					<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.admin.provision_admins_hint')}</p>
					<div class="space-y-2">
						{#each form.administrators as admin, index (index)}
							<div class="grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
								<div class="grid gap-1">
									<label for="prov-admin-first-{index}" class="text-xs font-medium">
										{workspace.t('ui.ws.field.first_name')}
									</label>
									<Input id="prov-admin-first-{index}" maxlength={100} bind:value={admin.firstName} />
								</div>
								<div class="grid gap-1">
									<label for="prov-admin-email-{index}" class="text-xs font-medium">{workspace.t('ui.email')}</label>
									<Input id="prov-admin-email-{index}" type="email" maxlength={254} bind:value={admin.email} />
								</div>
								{#if form.administrators.length > 1}
									<Button
										type="button"
										variant="ghost"
										size="icon"
										aria-label={workspace.t('ui.ws.admin.provision_remove_admin')}
										onclick={() => removeAdmin(index)}
									>
										<Trash2 class="size-4" aria-hidden="true" />
									</Button>
								{/if}
							</div>
						{/each}
					</div>
					{#if form.administrators.length < 10}
						<Button type="button" variant="outline" size="sm" onclick={addAdmin}>
							<Plus class="size-4" aria-hidden="true" />{workspace.t('ui.ws.admin.provision_add_admin')}
						</Button>
					{/if}
				</fieldset>

				<div class="flex items-start justify-between gap-3 rounded-lg border p-3">
					<div class="min-w-0 space-y-0.5">
						<label for="prov-send" class="text-sm font-medium">
							{workspace.t('ui.ws.admin.provision_send_invites')}
						</label>
						<p id="prov-send-hint" class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.admin.provision_send_invites_hint')}
						</p>
					</div>
					<Switch id="prov-send" aria-describedby="prov-send-hint" bind:checked={form.sendInvitations} />
				</div>

				<div class="grid gap-1.5">
					<label for="prov-welcome" class="text-sm font-medium">{workspace.t('ui.ws.admin.provision_welcome')}</label>
					<Textarea id="prov-welcome" rows={2} maxlength={500} bind:value={form.welcomeMessage} />
				</div>
			</form>
			<Dialog.Footer class="shrink-0">
				<Button type="button" variant="outline" onclick={resetAndClose}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" form="provision-tenant-form" disabled={busy || !form.name.trim()}>
					{workspace.t('ui.ws.admin.provision_submit')}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
