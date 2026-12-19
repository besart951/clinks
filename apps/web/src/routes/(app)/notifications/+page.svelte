<script lang="ts">
	import TeamChat from '#lib/components/notifications/TeamChat.svelte';
	import NotificationIcon from '#lib/components/notifications/NotificationIcon.svelte';
	import { onMount } from 'svelte';
	import Bell from '@lucide/svelte/icons/bell';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import { NotificationsModel } from '#lib/features/notifications/notifications.svelte';
	import type { AppNotification } from '@clinks/domain/activity';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new NotificationsModel(workspace);
	let filter = $state<'all' | 'unread'>('all');
	onMount(() => model.resource.connect());

	async function open(notification: AppNotification) {
		await model.markRead(notification);
		await navigate(notification.href);
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.notifications.title')} · CLinks</title></svelte:head>

<PageHeader title={workspace.t('ui.ws.notifications.title')}>
	{#snippet actions()}<Button variant="outline" disabled={model.unread === 0} onclick={() => model.markAllRead()}>
			{workspace.t('ui.ws.notifications.mark_all')}
		</Button>{/snippet}
</PageHeader>
{#if workspace.auth.messages}{#key workspace.session.tenantId}<TeamChat />{/key}{/if}
<Tabs.Root bind:value={filter} class="mb-4">
	<Tabs.List>
		<Tabs.Trigger value="all">{workspace.t('ui.ws.contacts.kind_all')}</Tabs.Trigger><Tabs.Trigger value="unread">
			{workspace.t('ui.ws.mail.unread')} ({model.unread})
		</Tabs.Trigger>
	</Tabs.List>
</Tabs.Root>
<AsyncView
	resource={model.resource}
	isEmpty={(rows) => rows.filter((row) => filter === 'all' || !row.read).length === 0}
>
	{#snippet empty()}<EmptyState
			icon={Bell}
			title={workspace.t(filter === 'unread' ? 'ui.ws.notifications.all_read' : 'ui.ws.notifications.empty')}
		/>{/snippet}
	{#snippet children(rows)}
		<ul
			class="bg-card divide-y overflow-hidden rounded-[var(--detail-radius)] border"
			aria-label={workspace.t('ui.ws.notifications.title')}
		>
			{#each rows.filter((row) => filter === 'all' || !row.read) as notification (notification.id)}
				<li>
					<button
						class="hover:bg-muted/60 focus-visible:ring-ring flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-inset"
						onclick={() => open(notification)}
					>
						<NotificationIcon kind={notification.kind} read={notification.read} />
						<span class="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-center">
							<span
								class="min-w-0 flex-1 wrap-anywhere {notification.read ? 'text-muted-foreground' : 'font-semibold'}"
							>
								{model.text(notification)}
							</span>
							<time
								datetime={notification.createdAt}
								title={workspace.i18n.dateTime(notification.createdAt)}
								class="text-muted-foreground shrink-0 text-xs tabular-nums"
							>
								{workspace.i18n.relative(notification.createdAt)}
							</time>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/snippet}
</AsyncView>
