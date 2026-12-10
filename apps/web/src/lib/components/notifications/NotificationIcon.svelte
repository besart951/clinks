<script lang="ts" module>
	import type { Component } from 'svelte';
	import type { NotificationKind } from '@clinks/domain/activity';
	import AtSign from '@lucide/svelte/icons/at-sign';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import Receipt from '@lucide/svelte/icons/receipt';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import Info from '@lucide/svelte/icons/info';

	const icons = {
		mention: AtSign,
		assignment: UserCheck,
		invoice: Receipt,
		appointment: CalendarClock,
		plan: CalendarRange,
		system: Info,
	} satisfies Record<NotificationKind, Component<{ class?: string }>>;
</script>

<!--
	What a notification is about, at a glance: one icon per kind, and a dot while it is unread. The text beside it says
	the same in words, so the icon is decorative; «Ungelesen» is spelled out for screen readers.
-->
<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';

	let { kind, read }: { kind: NotificationKind; read: boolean } = $props();
	const workspace = useWorkspace();
	const Icon = $derived(icons[kind]);
</script>

<span class="bg-muted text-muted-foreground relative grid size-8 shrink-0 place-items-center rounded-full">
	<Icon class="size-4" aria-hidden="true" />
	{#if !read}<span class="ring-background absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-sky-500 ring-2"></span>
		<span class="sr-only">{workspace.t('ui.ws.mail.unread')}</span>{/if}
</span>
