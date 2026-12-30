<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import Send from '@lucide/svelte/icons/send';
	import FileText from '@lucide/svelte/icons/file-text';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import Choice from '#lib/components/common/Choice.svelte';
	import AttachmentPicker from './AttachmentPicker.svelte';
	import { ComposeModel } from '#lib/features/mail/compose.svelte';
	import { createOptionSearch } from '../common/option-search';
	import type { PartyView } from '#lib/data/parties/directory';
	import type { MailTemplate } from '@clinks/domain/mail';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { contacts, templates, onClose }: { contacts: PartyView[]; templates: MailTemplate[]; onClose?: () => void } =
		$props();
	const workspace = useWorkspace();
	const form = new ComposeModel(workspace, () => (open = true));
	let open = $state(false);
	let recipientInput: HTMLInputElement;
	let confirm = $state<ConfirmRequest | null>(null);
	const searchRecipients = $derived(
		createOptionSearch(
			contacts.flatMap((contact) => {
				const email = contact.contactable.email;
				return email ? [{ value: contact.id, label: contact.name, keywords: email, email }] : [];
			}),
		),
	);
	const suggestions = $derived(
		form.recipientInput.trim().length < 2
			? []
			: searchRecipients(form.recipientInput)
					.filter((option) => !form.to.includes(option.email))
					.slice(0, 6),
	);

	export function show(options: Parameters<ComposeModel['start']>[0] = {}) {
		form.start(options);
		open = true;
	}

	function finish() {
		open = false;
		onClose?.();
	}

	const user = $derived(workspace.session.user);
	/** «''» stands for the platform address in the caller's name (Select needs a string). */
	const senderOptions = $derived([
		...form.senders.map((sender) => ({
			value: sender.id,
			label: sender.active
				? `${sender.displayName} <${sender.address}>`
				: workspace.t('ui.ws.mail.sender_pending', { address: sender.address }),
		})),
		...(form.senders.some((sender) => sender.kind === 'personal')
			? []
			: [
					{
						value: '',
						label: workspace.t('ui.ws.mail.sender_platform', {
							name: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(),
							email: user?.email ?? '',
						}),
					},
				]),
	]);

	async function saveDraft() {
		if (!form.busy && (await form.saveDraft(contacts))) finish();
	}

	function askToSave(closing: boolean) {
		confirm = {
			title: workspace.t('ui.ws.mail.discard_title'),
			description: workspace.t(form.attachments.length ? 'ui.ws.mail.draft_without_files' : 'ui.ws.mail.discard_text'),
			confirmLabel: workspace.t('ui.ws.mail.save_draft'),
			onDiscard: closing ? finish : undefined,
			onConfirm: saveDraft,
		};
	}

	function close(next: boolean) {
		if (next || form.busy) return;
		if (!form.dirty) return finish();
		askToSave(true);
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (await form.send()) finish();
	}

	function finishRecipient(event: FocusEvent & { currentTarget: HTMLDivElement }) {
		if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
		if (form.recipientInput.includes('@')) form.addRecipient();
	}

	function selectRecipient(email: string) {
		form.addRecipient(email);
		recipientInput.focus();
	}

	function onRecipientKey(event: KeyboardEvent) {
		if (['Enter', ',', ';'].includes(event.key)) {
			event.preventDefault();
			form.addRecipient();
		} else if (event.key === 'Backspace' && !form.recipientInput && form.to.length > 0) {
			form.removeRecipient(form.to[form.to.length - 1]);
		}
	}
</script>

<Sheet.Root bind:open={() => open, close}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full gap-0 overflow-hidden sm:max-w-2xl">
		<Sheet.Header>
			<Sheet.Title>
				{form.replyTo ? workspace.t('ui.ws.mail.reply') : workspace.t('ui.ws.command.new_mail')}
			</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.mail.compose_text')}</Sheet.Description>
		</Sheet.Header>
		<form id="compose-form" class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3" onsubmit={send} novalidate>
			{#if senderOptions.length > 1}
				<FormField id="m-from" label={workspace.t('ui.ws.mail.sender')}>
					<Choice
						field={{ searchable: true, id: 'm-from', label: workspace.t('ui.ws.mail.sender') }}
						bind:value={() => form.senderId ?? '', (next) => (form.senderId = next || null)}
						options={senderOptions}
					/>
				</FormField>
			{/if}
			<FormField
				id="m-to"
				label={workspace.t('ui.ws.mail.to')}
				feedback={{ error: form.fields.to ?? Object.entries(form.fields).find(([key]) => key.startsWith('to.'))?.[1] }}
			>
				<div class="relative" onfocusout={finishRecipient}>
					<div
						class="border-input focus-within:ring-ring/50 flex min-h-8 flex-wrap items-center gap-1 rounded-lg border px-1.5 py-1 focus-within:ring-3"
					>
						{#each form.to as email (email)}
							<span class="bg-muted inline-flex max-w-full items-center gap-1 rounded-lg py-0.5 pr-1 pl-2 text-xs">
								<span class="min-w-0 wrap-anywhere">{email}</span>
								<button
									type="button"
									class="hover:bg-background inline-grid size-6 shrink-0 place-items-center rounded-full"
									onclick={() => form.removeRecipient(email)}
									aria-label={workspace.t('ui.ws.contacts.remove_tag', { tag: email })}
								>
									<X class="size-3" />
								</button>
							</span>
						{/each}
						<input
							id="m-to"
							bind:this={recipientInput}
							class="min-w-32 flex-1 bg-transparent text-sm outline-none"
							bind:value={form.recipientInput}
							onkeydown={onRecipientKey}
							autocomplete="off"
						/>
					</div>
					{#if suggestions.length > 0}
						<ul class="bg-popover absolute top-full z-10 mt-1 w-full rounded-lg border p-1 shadow-md">
							{#each suggestions as option (option.value)}
								<li>
									<button
										type="button"
										class="hover:bg-muted grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left text-sm wrap-anywhere"
										onmousedown={(event) => event.preventDefault()}
										onclick={() => selectRecipient(option.email)}
									>
										<span>{option.label}</span><span class="text-muted-foreground">{option.email}</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</FormField>
			<FormField id="m-subject" label={workspace.t('ui.ws.mail.subject')} feedback={{ error: form.fields.subject }}>
				<Input id="m-subject" bind:value={form.subject} aria-invalid={!!form.fields.subject} />
			</FormField>
			<FormField id="m-body" label={workspace.t('ui.ws.mail.message')}>
				<Textarea id="m-body" rows={14} bind:value={form.body} />
			</FormField>
			{#if form.usesPlaceholders}
				<p class="text-muted-foreground text-xs" data-testid="placeholder-hint">
					{workspace.t('ui.ws.mail.placeholder_hint', { example: '{vorname}' })}
				</p>
			{/if}
			<AttachmentPicker
				attached={form.attachments}
				onattach={(document) => form.attach(document)}
				ondetach={(document) => form.detach(document)}
			/>
		</form>
		<Sheet.Footer class="flex-row flex-wrap items-center border-t max-sm:px-3">
			{#if templates.length > 0}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}<Button
								{...props}
								variant="ghost"
								class="mr-auto max-sm:size-9 max-sm:p-0"
								title={workspace.t('ui.ws.mail.templates')}
							>
								<FileText class="size-4" /><span class="max-sm:sr-only">{workspace.t('ui.ws.mail.templates')}</span>
							</Button>{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="start">
						{#each templates as template (template.id)}<DropdownMenu.Item onclick={() => form.applyTemplate(template)}>
								{template.name}
							</DropdownMenu.Item>{/each}
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/if}
			<Button
				variant="outline"
				disabled={form.busy}
				aria-label={workspace.t('ui.ws.mail.save_draft')}
				onclick={() => (form.attachments.length ? askToSave(false) : saveDraft())}
			>
				<span class="sm:hidden">{workspace.t('ui.ws.mail.save_draft_short')}</span>
				<span class="hidden sm:inline">{workspace.t('ui.ws.mail.save_draft')}</span>
			</Button>
			<Button type="submit" form="compose-form" disabled={form.busy}>
				<Send class="size-4" />{workspace.t('ui.ws.mail.send')}
			</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirm} />
