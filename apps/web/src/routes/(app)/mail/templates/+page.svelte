<script lang="ts">
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import ValueList from '#lib/components/common/ValueList.svelte';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import { onMount, tick } from 'svelte';
	import PlaceholderChips from '#lib/components/mail/PlaceholderChips.svelte';
	import { href } from '#lib/navigation';
	import { toast } from 'svelte-sonner';
	import Plus from '@lucide/svelte/icons/plus';
	import FileText from '@lucide/svelte/icons/file-text';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import MailNav from '#lib/components/mail/MailNav.svelte';
	import { Resource } from '#lib/state/resource.svelte';
	import type { MailTemplate } from '@clinks/domain/mail';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const api = workspace.api.templates;
	const resource = new Resource(workspace.changes, ['templates'], async () =>
		(await api.list()).sort((left, right) => left.name.localeCompare(right.name)),
	);
	const canWrite = $derived(workspace.session.can('mail.write'));
	let editing = $state<MailTemplate | null>(null);
	let open = $state(false);
	let busy = $state(false);
	let confirmation = $state<ConfirmRequest | null>(null);
	let value = $state({ name: '', subject: '', body: '' });
	let fields = $state<{ [field: string]: string }>({});
	onMount(() => resource.connect());

	function requestClose(next: boolean) {
		if (next || busy) return;
		if (
			value.name === (editing?.name ?? '') &&
			value.subject === (editing?.subject ?? '') &&
			value.body === (editing?.body ?? '')
		) {
			open = false;
		} else {
			confirmation = confirmDiscard(workspace, () => (open = false));
		}
	}

	function edit(template: MailTemplate | null) {
		target = null;
		editing = template;
		value = template
			? { name: template.name, subject: template.subject, body: template.body }
			: { name: '', subject: '', body: '' };
		fields = {};
		open = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !canWrite) return;
		busy = true;
		const draft = $state.snapshot(value);
		try {
			if (editing) await api.update(editing.id, editing.revision, draft);
			else await api.create(draft);
			toast.success(workspace.t('ui.ws.mail.template_saved'));
			open = false;
		} catch (error) {
			fields = workspace.fieldErrors(error);
			if (Object.keys(fields).length === 0) toast.error(workspace.message(error));
			else {
				await tick();
				document.querySelector<HTMLElement>('#template-form [aria-invalid="true"]')?.focus();
			}
		} finally {
			busy = false;
		}
	}

	// Where a chip inserts its placeholder: the subject or the message, whichever had the focus last.
	let target = $state<HTMLInputElement | HTMLTextAreaElement | null>(null);

	async function insert(token: string) {
		const field = target ?? (document.getElementById('tp-body') as HTMLTextAreaElement | null);
		if (!field) return;
		const start = field.selectionStart ?? field.value.length;
		const end = field.selectionEnd ?? start;
		const next = field.value.slice(0, start) + token + field.value.slice(end);
		if (field.id === 'tp-subject') value.subject = next;
		else value.body = next;
		await tick();
		field.focus();
		field.setSelectionRange(start + token.length, start + token.length);
	}

	async function remove(template: MailTemplate) {
		await workspace.run(() => api.remove(template.id), {
			success: 'ui.ws.mail.template_deleted',
			undo: () => api.restore(template),
		});
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.mail.templates')} · CLinks</title></svelte:head>

<ModuleGate module="mail" permission="mail.read">
	<PageHeader title={workspace.t('ui.ws.module.mail')}>
		{#snippet actions()}{#if canWrite}<Button onclick={() => edit(null)}>
					<Plus class="size-4" />{workspace.t('ui.ws.mail.new_template')}
				</Button>{/if}{/snippet}
	</PageHeader>
	<MailNav />
	<AsyncView {resource} isEmpty={(rows) => rows.length === 0}>
		{#snippet empty()}<EmptyState icon={FileText} title={workspace.t('ui.ws.mail.no_templates')} />{/snippet}
		{#snippet children(templates)}
			<!-- Appointment mails have their own place: say so once, with the way there. -->
			<p class="text-muted-foreground mb-3 text-sm">
				{workspace.t('ui.ws.mail.templates_appointments')}
				<a class="text-foreground underline underline-offset-2" href={href('/settings/mail')}>
					{workspace.t('ui.ws.mail.templates_appointments_link')}
				</a>
			</p>
			<ul class="@container bg-card divide-y rounded-[var(--detail-radius)] border">
				{#each templates as template (template.id)}
					<li
						class="hover:bg-accent/50 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-1 text-sm @max-[16rem]:pe-0 @max-[16rem]:gap-x-1"
					>
						<!-- The whole row opens the template. -->
						<button
							type="button"
							class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-md px-2 py-2 text-start @max-[16rem]:grid-cols-1 @max-[16rem]:px-1"
							onclick={() => edit(template)}
						>
							<FileText class="text-muted-foreground size-4 @max-[16rem]:hidden" />
							<span class="grid min-w-0">
								<span class="font-medium wrap-anywhere">{template.name}</span>
								<span class="text-muted-foreground line-clamp-2 wrap-anywhere">{template.subject}</span>
							</span>
						</button>
						{#if canWrite}
							<div class="flex">
								<RowActions
									label={workspace.t('ui.ws.actions_for', { name: template.name })}
									actions={[
										{ label: workspace.t('ui.ws.delete'), destructive: true, onselect: () => remove(template) },
									]}
								/>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/snippet}
	</AsyncView>
</ModuleGate>

<Dialog.Root bind:open={() => open, requestClose}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
		{#if !canWrite && editing}
			<Dialog.Header><Dialog.Title class="wrap-anywhere">{editing.name}</Dialog.Title></Dialog.Header>
			<ValueList
				items={[
					{ label: workspace.t('ui.ws.mail.subject'), value: editing.subject },
					{ label: workspace.t('ui.ws.mail.message'), value: editing.body, long: true },
				]}
			/>
		{:else}
			<Dialog.Header>
				<Dialog.Title class="flex items-center gap-2">
					<FileText class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
					{editing ? workspace.t('ui.ws.mail.edit_template') : workspace.t('ui.ws.mail.new_template')}
				</Dialog.Title>
				<Dialog.Description>{workspace.t('ui.ws.mail.template_text')}</Dialog.Description>
			</Dialog.Header>
			<form id="template-form" class="space-y-3" onsubmit={save} novalidate>
				<FormField id="tp-name" label={workspace.t('ui.ws.contacts.name')} feedback={{ error: fields.name }}>
					<Input id="tp-name" bind:value={value.name} aria-invalid={!!fields.name} />
				</FormField>
				<FormField id="tp-subject" label={workspace.t('ui.ws.mail.subject')} feedback={{ error: fields.subject }}>
					<Input
						id="tp-subject"
						bind:value={value.subject}
						aria-invalid={!!fields.subject}
						onfocus={(event) => (target = event.currentTarget)}
					/>
				</FormField>
				<FormField id="tp-body" label={workspace.t('ui.ws.mail.message')} feedback={{ error: fields.body }}>
					<Textarea
						id="tp-body"
						aria-invalid={!!fields.body}
						rows={8}
						bind:value={value.body}
						onfocus={(event) => (target = event.currentTarget)}
					/>
				</FormField>
				<PlaceholderChips oninsert={insert} />
			</form>
			<Dialog.Footer>
				<Button variant="outline" disabled={busy} onclick={() => requestClose(false)}>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button type="submit" form="template-form" disabled={busy}>{workspace.t('ui.save')}</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirmation} />
