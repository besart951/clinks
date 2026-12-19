<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { EditorialRecord } from '@clinks/contracts/media-editorial';
	import type { EditorialEntry } from '#lib/features/media/editorial-entry';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		entry,
		disabled,
		done,
	}: {
		entry: EditorialEntry;
		disabled: boolean;
		done: (record: EditorialRecord) => Promise<void>;
	} = $props();
	const { scope, kind, id, record } = $derived(entry);
	const workspace = useWorkspace();
	let affected = $state<Awaited<ReturnType<typeof workspace.mediaEditorial.affected>> | null>(null);
	let error = $state('');
	let saving = $state(false);
	let request = 0;

	async function review(open: boolean) {
		// Dismissing and reopening must never display the previous impact assessment.
		const current = ++request;
		if (!open) return;
		affected = null;
		error = '';
		try {
			const result = await workspace.mediaEditorial.affected(scope, kind, id);
			if (request === current) affected = result;
		} catch (e) {
			if (request === current) error = workspace.message(e);
		}
	}

	async function confirm() {
		if (!affected || !record || saving || disabled) return;
		saving = true;
		error = '';
		try {
			await done(await workspace.mediaEditorial.block(scope, kind, id, record.revision, true));
		} catch (e) {
			error = workspace.message(e);
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root onOpenChange={review}>
	<Dialog.Trigger {disabled}>
		{#snippet child({ props })}
			<Button
				{...props}
				type="button"
				variant="ghost"
				size="sm"
				class="text-destructive hover:text-destructive pointer-coarse:min-h-8"
			>
				{workspace.t('ui.ws.editorial.block')}
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		showCloseButton={false}
		escapeKeydownBehavior={saving ? 'ignore' : 'close'}
		interactOutsideBehavior={saving ? 'ignore' : 'close'}
		class="sm:max-w-md"
	>
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.editorial.confirm_block')}</Dialog.Title>
			<Dialog.Description class="[overflow-wrap:anywhere]">{record?.draft.title}</Dialog.Description>
		</Dialog.Header>
		<div class="grid gap-3" aria-live="polite" aria-busy={!affected && !error}>
			{#if affected}
				<div class="grid gap-2 leading-relaxed">
					<p>{workspace.t('ui.ws.editorial.affected', { count: affected.count })}</p>
					<p>{workspace.t('ui.ws.offers.withdrawal', { offers: affected.offers, paid: affected.paid })}</p>
				</div>
				{#if affected.links.length}
					<ul class="max-h-36 divide-y overflow-y-auto rounded-lg border px-3">
						{#each affected.links as link (link.planId)}
							<li>
								<a
									class="block py-2.5 underline [overflow-wrap:anywhere]"
									href={href(
										'/' +
											(scope === 'physio' ? 'physio' : 'team') +
											'/' +
											link.recipientId +
											'?mediaPlan=' +
											link.planId,
									)}
								>
									{workspace.t('ui.ws.media_plan.open_plan', {
										number: link.planId.slice(-8),
										date: workspace.i18n.date(link.through),
									})}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			{:else if !error}
				<p>{workspace.t('ui.loading')}</p>
			{/if}
		</div>
		{#if error}<p role="alert" class="text-destructive">{error}</p>{/if}
		<Dialog.Footer>
			<Dialog.Close disabled={saving}>
				{#snippet child({ props })}
					<Button {...props} type="button" variant="outline" class="pointer-coarse:min-h-10" autofocus>
						{workspace.t('ui.ws.cancel')}
					</Button>
				{/snippet}
			</Dialog.Close>
			<Button
				type="button"
				variant="destructive"
				class="dark:bg-destructive/10 dark:hover:bg-destructive/15"
				disabled={disabled || saving || !affected}
				onclick={confirm}
			>
				{workspace.t('ui.ws.editorial.confirm_block')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
