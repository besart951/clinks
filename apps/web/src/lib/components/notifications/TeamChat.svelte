<script lang="ts">
	import { TeamChatModel } from '#lib/features/notifications/team-chat.svelte';
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { useWorkspace } from '#lib/workspace.svelte';
	const workspace = useWorkspace();
	const model = new TeamChatModel(workspace);
	let expanded = $state(false);
	onMount(() => {
		const interval = setInterval(() => {
			if (expanded) void model.load('list');
		}, 10000);
		return () => {
			model.dispose();
			clearInterval(interval);
		};
	});
</script>

<details
	class="mb-3 rounded-xl border p-4"
	ontoggle={(event) => {
		expanded = event.currentTarget.open;
		if (expanded) void model.load('list');
	}}
>
	<summary class="cursor-pointer font-medium">{workspace.t('ui.mobile.chat')}</summary>
	<form
		method="post"
		aria-label={workspace.t('ui.mobile.chat')}
		class="my-3 space-y-2"
		onsubmit={(e) => {
			e.preventDefault();
			void model.load('send');
		}}
	>
		{#if model.target}
			<div class="flex flex-wrap items-center gap-2">
				<span class="min-w-0 break-all">
					{model.target.appointmentId ? workspace.t('ui.mobile.handoff') : model.target.author} · {model.target.body.slice(
						0,
						60,
					)}
				</span>
				<Button
					type="button"
					variant="ghost"
					disabled={model.busy}
					onclick={() => {
						model.cancel();
					}}
				>
					{workspace.t('ui.ws.cancel')}
				</Button>
			</div>
		{:else}<p>{workspace.t('ui.mobile.team')}</p>{/if}
		<label for="team-message" class="block text-sm font-medium">{workspace.t('ui.mobile.message')}</label>
		<Textarea
			id="team-message"
			name="message"
			bind:value={model.draft}
			maxlength={4000}
			required
			disabled={model.busy}
		/>
		<Button type="submit" disabled={model.busy || !model.draft.trim()}>{workspace.t('ui.mobile.send')}</Button>
	</form>
	{#if model.error}<p role="alert">{model.error}</p>{/if}
	<div class="flex flex-wrap gap-2">
		{#if model.before}<Button
				type="button"
				variant="outline"
				disabled={model.busy}
				onclick={() => model.load('newest')}
			>
				{workspace.t('ui.mobile.newest')}
			</Button>{/if}
		{#if model.rows.length === 100}<Button
				type="button"
				variant="outline"
				disabled={model.busy}
				onclick={() => model.load('older')}
			>
				{workspace.t('ui.mobile.older')}
			</Button>{/if}
	</div>
	{#key model.before}
		<ul class="max-h-96 divide-y overflow-auto">
			{#each model.rows as row (row.id)}
				<li class="py-3">
					<div class="text-muted-foreground text-sm">
						{row.author} · {workspace.i18n.relative(row.createdAt)} · {workspace.t(
							row.appointmentId ? 'ui.mobile.handoff' : row.recipientId ? 'ui.mobile.direct' : 'ui.mobile.team',
						)}
					</div>
					<p class="whitespace-pre-wrap break-all">{row.body}</p>
					{#if !row.read}<Button
							type="button"
							variant="ghost"
							disabled={model.busy}
							onclick={() => model.load('read', row.id)}
						>
							{workspace.t('ui.mobile.confirm')}
						</Button>{/if}
					{#if row.recipientId || row.appointmentId}<Button
							type="button"
							variant="ghost"
							disabled={model.busy || !!model.draft}
							onclick={() => (model.target = row)}
						>
							{workspace.t('ui.mobile.reply')}
						</Button>{/if}
				</li>
			{/each}
		</ul>
	{/key}
</details>
