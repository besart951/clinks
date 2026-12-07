<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Copy from '@lucide/svelte/icons/copy';
	import Upload from '@lucide/svelte/icons/upload';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import QrCode from '#lib/components/common/QrCode.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import MailIcon from '@lucide/svelte/icons/mail';
	import type { NewsletterFormsModel } from '#lib/features/settings/newsletter-forms.svelte';
	import NewsletterFormDialog from './NewsletterFormDialog.svelte';
	import ConsentImportDialog from './ConsentImportDialog.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Settings › E-Mail › Newsletter: sign-up forms (link and QR code for the desk) and importing consents. */
	let { model }: { model: NewsletterFormsModel } = $props();
	const workspace = useWorkspace();
	const forms = $derived(model.resource.data ?? []);
</script>

{#snippet actions(primary: boolean)}
	<div class="flex flex-wrap gap-2 {primary ? 'justify-center' : ''}">
		<Button
			variant={primary ? 'default' : 'outline'}
			size="sm"
			class="pointer-coarse:min-h-11"
			onclick={() => model.create()}
		>
			<Plus class="size-4" />{workspace.t('ui.ws.newsletter_forms.new')}
		</Button>
		{#if workspace.session.can('mail.write')}
			<Button variant="outline" size="sm" class="pointer-coarse:min-h-11" onclick={() => model.startImport()}>
				<Upload class="size-4" />{workspace.t('ui.ws.newsletter_forms.import')}
			</Button>
		{/if}
	</div>
{/snippet}

<Card.Root id="mail-newsletter" class="scroll-mt-4">
	<Card.Header>
		<Card.Title><h2>{workspace.t('ui.ws.newsletter_forms.title')}</h2></Card.Title>
		<Card.Description>{workspace.t('ui.ws.newsletter_forms.text')}</Card.Description>
	</Card.Header>
	<Card.Content class="space-y-4">
		{#each forms as form (form.id)}
			<article class="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_6rem]">
				<div class="min-w-0 space-y-2">
					<div class="flex flex-wrap items-center gap-2">
						<button type="button" class="font-medium hover:underline" onclick={() => model.edit(form)}>
							{form.title}
						</button>
						<span class="text-muted-foreground text-xs">{model.labelsOf(form)}</span>
					</div>
					<div class="bg-muted/40 flex min-w-0 items-center gap-2 rounded-md px-2 py-1">
						<a
							class="min-w-0 flex-1 truncate font-mono text-xs hover:underline"
							href={model.link(form)}
							target="_blank"
							rel="noopener"
						>
							{model.link(form)}
						</a>
						<Button
							size="icon"
							variant="ghost"
							class="size-7 shrink-0"
							aria-label={workspace.t('ui.ws.mail_settings.copy', { what: form.title })}
							onclick={() => model.copy(form)}
						>
							<Copy class="size-4" />
						</Button>
					</div>
					<div class="flex flex-wrap items-center gap-3 text-sm">
						<label class="flex items-center gap-2">
							<Switch checked={form.active} disabled={model.busy} onCheckedChange={() => model.toggle(form)} />
							{workspace.t('ui.ws.newsletter_forms.active')}
						</label>
						<Button variant="ghost" size="sm" disabled={model.busy} onclick={() => model.remove(form)}>
							{workspace.t('ui.ws.newsletter_forms.remove')}
						</Button>
					</div>
				</div>
				<div class="justify-self-start sm:justify-self-end">
					<QrCode value={model.link(form)} label={workspace.t('ui.ws.newsletter_forms.qr', { title: form.title })} />
				</div>
			</article>
		{/each}
		{#if forms.length}
			{@render actions(false)}
		{:else}
			<EmptyState
				title={workspace.t('ui.ws.newsletter_forms.empty')}
				description={workspace.t('ui.ws.newsletter_forms.empty_text')}
				icon={MailIcon}
			>
				{#snippet action()}{@render actions(true)}{/snippet}
			</EmptyState>
		{/if}
	</Card.Content>
</Card.Root>
<NewsletterFormDialog {model} />
<ConsentImportDialog {model} />
