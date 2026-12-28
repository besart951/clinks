<script lang="ts">
	import type { ContactDetail } from '#lib/features/contacts/contact-detail.svelte';
	import DeliveryNote from '#lib/components/mail/DeliveryNote.svelte';
	import NewsletterCard from '#lib/components/newsletter/NewsletterCard.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { invoiceTone } from '#lib/components/common/tones';
	import SideCard from '#lib/components/contacts/ContactSideCard.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
	import { today } from '@clinks/domain/dates';
	import { href, navigate } from '#lib/navigation';
	import { useQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { contact, invoices, tasks, mails }: Pick<ContactDetail, 'contact' | 'invoices' | 'tasks' | 'mails'> = $props();
	const contactable = $derived(contact.contactable);
	const workspace = useWorkspace();
	const session = workspace.session;
	const quick = useQuickCreate();
	const openInvoices = $derived(invoices.filter((entry) => effectiveStatus(entry, today()) !== 'paid'));
	const paidInvoices = $derived(invoices.filter((entry) => effectiveStatus(entry, today()) === 'paid'));
	const openTasks = $derived(tasks.filter((entry) => entry.status !== 'done'));
	const doneTasks = $derived(tasks.filter((entry) => entry.status === 'done'));
</script>

{#snippet invoiceRow(invoice: (typeof invoices)[number])}
	{@const status = effectiveStatus(invoice, today())}
	<a
		class="touch-target hover:bg-accent grid h-10 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md px-1 text-[13px]"
		href={href(`/finance/invoices/${invoice.id}`)}
	>
		<span class="truncate">
			<b class="font-mono text-xs font-medium">{invoice.number}</b>
			<span class="text-muted-foreground">{workspace.i18n.date(invoice.issueDate)}</span>
		</span>
		<span class="tabular-nums">{workspace.i18n.money(invoiceTotals(invoice).gross)}</span>
		<StatusBadge tone={invoiceTone[status]} label={workspace.t(`ui.ws.invoice.status.${status}`)} />
	</a>
{/snippet}

{#snippet taskRow(task: (typeof tasks)[number])}
	<a class="hover:bg-accent flex h-9 items-center gap-2 rounded-md px-1 text-[13px]" href={href(`/planner/${task.id}`)}>
		<span class="size-2 shrink-0 rounded-full {task.status === 'done' ? 'bg-success' : 'bg-input'}" aria-hidden="true"
		></span>
		<span class="flex-1 truncate {task.status === 'done' ? 'text-muted-foreground line-through' : ''}">
			{task.title}
		</span>
		{#if task.dueDate}<span class="text-muted-foreground text-xs">{workspace.i18n.date(task.dueDate)}</span>{/if}
	</a>
{/snippet}

{#snippet mailRow(mail: (typeof mails)[number])}
	<a
		class="hover:bg-accent grid gap-0.5 rounded-md px-1 py-1.5 text-[13px]"
		href={href(`/mail?folder=${mail.folder}&message=${mail.id}`)}
	>
		<span class="truncate font-medium">{mail.subject || workspace.t('ui.ws.mail.no_subject')}</span>
		<span class="text-muted-foreground text-xs">
			{workspace.i18n.dateTime(mail.sentAt)} · {workspace.t(`ui.ws.mail.folder.${mail.folder}`)}
		</span>
		<DeliveryNote delivery={mail.delivery} />
	</a>
{/snippet}
{#if session.can('finance.read') && session.hasModule('finance') && invoices.length > 0}
	<SideCard
		id="contact.invoices"
		card={{
			title: workspace.t('ui.ws.command.group_invoices'),
			count: openInvoices.length,
			addLabel: workspace.t('ui.ws.command.new_invoice'),
		}}
		onadd={session.can('finance.write') ? () => navigate(`/finance/invoices/new?contact=${contact.id}`) : undefined}
	>
		<div class="grid">
			{#each openInvoices as invoice (invoice.id)}{@render invoiceRow(invoice)}{:else}
				<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_invoices')}</p>
			{/each}
		</div>
		{#if paidInvoices.length > 0}
			<PastToggle label={workspace.t('ui.ws.contacts.paid_invoices', { count: paidInvoices.length })}>
				{#each paidInvoices as invoice (invoice.id)}{@render invoiceRow(invoice)}{/each}
			</PastToggle>
		{/if}
	</SideCard>
{/if}
{#if session.can('planner.read') && session.hasModule('planner') && tasks.length > 0}
	<SideCard
		id="contact.tasks"
		card={{
			title: workspace.t('ui.ws.contacts.open_tasks'),
			count: openTasks.length,
			addLabel: workspace.t('ui.ws.command.new_task'),
		}}
		onadd={session.can('planner.write') ? () => quick.task({ partyId: contact.id }) : undefined}
	>
		<div class="grid">
			{#each openTasks as task (task.id)}{@render taskRow(task)}{:else}
				<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_tasks')}</p>
			{/each}
		</div>
		{#if doneTasks.length > 0}
			<PastToggle label={workspace.t('ui.ws.contacts.done_tasks', { count: doneTasks.length })}>
				{#each doneTasks as task (task.id)}{@render taskRow(task)}{/each}
			</PastToggle>
		{/if}
	</SideCard>
{/if}
{#if session.can('mail.read') && session.hasModule('mail') && mails.length > 0}
	<SideCard
		id="contact.mails"
		card={{
			title: workspace.t('ui.ws.command.group_mails'),
			count: mails.length,
			addLabel: workspace.t('ui.ws.command.new_mail'),
		}}
		onadd={session.can('mail.write') && contactable.email
			? () => quick.mail({ to: contactable.email ? [contactable.email] : [] })
			: undefined}
	>
		<div class="grid">
			{#each mails.slice(0, 3) as mail (mail.id)}{@render mailRow(mail)}{:else}
				<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_mails')}</p>
			{/each}
		</div>
		{#if mails.length > 3}
			<PastToggle label={workspace.t('ui.ws.contacts.older_mails', { count: mails.length - 3 })}>
				{#each mails.slice(3) as mail (mail.id)}{@render mailRow(mail)}{/each}
			</PastToggle>
		{/if}
	</SideCard>
{/if}
{#if session.can('mail.read') && session.hasModule('mail')}<NewsletterCard {contact} />{/if}
