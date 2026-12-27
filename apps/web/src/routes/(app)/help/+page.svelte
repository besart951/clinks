<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import LifeBuoy from '@lucide/svelte/icons/life-buoy';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import History from '@lucide/svelte/icons/history';

	import { page } from '$app/state';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import { useWriteMail } from '#lib/features/mail/write-mail.svelte';
	import { routeQuery, setQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const tab = $derived(routeQuery(page.url).get('tab') ?? 'help');
	const questions = ['invite', 'modules', 'calendar', 'qr', 'offline', 'export', 'roles'];
	const releases = [
		{ version: '0.5', date: '2026-12-09', items: ['ui.ws.help.release_five_a'] },
		{ version: '0.4', date: '2026-11-21', items: ['ui.ws.help.release_four_a', 'ui.ws.help.release_four_b'] },
		{ version: '0.3', date: '2026-11-14', items: ['ui.ws.help.release_three_a', 'ui.ws.help.release_three_b'] },
		{ version: '0.2', date: '2026-11-03', items: ['ui.ws.help.release_two_a'] },
	];
	const writeMail = useWriteMail();
	const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
</script>

<svelte:head><title>{workspace.t('ui.ws.help.title')} · CLinks</title></svelte:head>

<PageHeader title={workspace.t('ui.ws.help.title')} />
<Tabs.Root value={tab} onValueChange={(value) => setQuery(page.url, { tab: value === 'help' ? null : value })}>
	<Tabs.List
		class="mobile-segments max-md:flex-wrap max-md:w-full mb-4 max-w-full group-data-horizontal/tabs:h-auto max-sm:w-full"
	>
		<Tabs.Trigger
			class="min-h-8 max-sm:h-auto max-sm:flex-auto max-sm:px-1 max-sm:text-xs max-sm:whitespace-normal"
			value="help"
		>
			{workspace.t('ui.ws.help.faq')}
		</Tabs.Trigger>
		<Tabs.Trigger
			class="min-h-8 max-sm:h-auto max-sm:flex-auto max-sm:px-1 max-sm:text-xs max-sm:whitespace-normal"
			value="changelog"
		>
			{workspace.t('ui.ws.help.changelog')}
		</Tabs.Trigger>
		<Tabs.Trigger
			class="min-h-8 max-sm:h-auto max-sm:flex-auto max-sm:px-1 max-sm:text-xs max-sm:whitespace-normal"
			value="legal"
		>
			{workspace.t('ui.ws.help.legal')}
		</Tabs.Trigger>
	</Tabs.List>
	<Tabs.Content value="help">
		<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<section aria-labelledby="faq-heading" class="bg-card min-w-0 divide-y rounded-[var(--detail-radius)] border">
				<h2 id="faq-heading" class="flex items-center gap-2 px-3 py-2 text-sm font-semibold">
					<CircleHelp class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t('ui.ws.help.faq')}
				</h2>
				{#each questions as question (question)}
					<details class="group text-sm wrap-anywhere">
						<summary
							class="hover:bg-muted/60 focus-visible:ring-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-medium focus-visible:ring-2 focus-visible:ring-inset"
						>
							{workspace.t(`ui.ws.help.q_${question}`)}<ChevronDown
								class="text-muted-foreground size-4 shrink-0 group-open:rotate-180"
								aria-hidden="true"
							/>
						</summary>
						<p class="text-muted-foreground px-3 pb-3 text-sm leading-relaxed">
							{workspace.t(`ui.ws.help.a_${question}`)}
						</p>
					</details>
				{/each}
			</section>
			<Card.Root class="h-fit gap-3 rounded-[var(--detail-radius)] py-3">
				<Card.Header>
					<Card.Title class="flex items-center gap-2 text-sm">
						<LifeBuoy class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t('ui.ws.help.contact')}
					</Card.Title>
					<Card.Description class="[overflow-wrap:anywhere]">
						{supportEmail || workspace.t('ui.ws.help.contact_admin')}
					</Card.Description>
				</Card.Header>
				{#if supportEmail}
					<Card.Content>
						<Button onclick={() => writeMail.write(supportEmail)}>{workspace.t('ui.ws.person.write_mail')}</Button>
					</Card.Content>
				{/if}
			</Card.Root>
		</div>
	</Tabs.Content>
	<Tabs.Content value="changelog">
		<ol class="space-y-4">
			{#each releases as release (release.version)}
				<li class="bg-card rounded-[var(--detail-radius)] border p-3">
					<p class="flex flex-wrap items-center gap-2 text-sm font-semibold">
						<History class="text-muted-foreground size-4" aria-hidden="true" />
						{workspace.t('ui.ws.help.version', { version: release.version })}
						<span class="text-muted-foreground text-sm font-normal">· {workspace.i18n.date(release.date)}</span>
					</p>
					<ul class="text-muted-foreground mt-2 list-disc space-y-1 pl-5 text-sm">
						{#each release.items as item (item)}<li>{workspace.t(item)}</li>{/each}
					</ul>
				</li>
			{/each}
		</ol>
	</Tabs.Content>
	<Tabs.Content value="legal">
		<div class="grid gap-4 lg:grid-cols-2">
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2">
						<FileText class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t('ui.ws.help.terms')}
					</Card.Title>
				</Card.Header><Card.Content class="text-muted-foreground text-sm">
					{workspace.t('ui.ws.help.terms_text')}
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2">
						<ShieldCheck class="text-muted-foreground size-4" aria-hidden="true" />{workspace.t('ui.ws.help.privacy')}
					</Card.Title>
				</Card.Header><Card.Content class="text-muted-foreground text-sm">
					{workspace.t('ui.ws.help.privacy_text')}
				</Card.Content>
			</Card.Root>
		</div>
	</Tabs.Content>
</Tabs.Root>
