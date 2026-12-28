<script lang="ts">
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import CirclePlay from '@lucide/svelte/icons/circle-play';

	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { addDays } from '@clinks/domain/dates';
	import { newId } from '@clinks/domain/ids';
	import type { PlanDesk, PlanView } from '@clinks/contracts/media-assignments';
	import type { MediaScope } from '@clinks/domain/media';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { href, routeQuery } from '#lib/navigation';
	import { page } from '$app/state';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AssignmentForm from './AssignmentForm.svelte';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	let { scope, recipient, name, version }: { version?: string; scope: MediaScope; recipient: string; name: string } =
		$props();
	const workspace = useWorkspace(),
		t = (k: string) => workspace.t('ui.ws.media_plan.' + k);
	let desk = $state<PlanDesk | null>(null),
		error = $state(''),
		busy = $state(false),
		form = $state(false),
		replaces = $state<PlanView | null>(null);
	let email = $state(''),
		link = $state<string | null>(null),
		notice = $state(''),
		operation = $state<{ id: string; action: 'extend' | 'revoke'; revision: number; through: string } | null>(null);
	let pendingKey = '',
		pendingId = '';
	function commandId(input: unknown) {
		const key = JSON.stringify(input);
		if (key !== pendingKey) {
			pendingKey = key;
			pendingId = newId();
		}
		return pendingId;
	}
	function focusPlan(node: HTMLElement, id: string) {
		if (routeQuery(page.url).get('mediaPlan') === id) node.focus();
	}
	async function refresh() {
		desk = await workspace.mediaAssignments.desk(scope, recipient);
		if (version && !desk.enabled) error = workspace.t('ui.ws.studio.disabled');
		else if (version && !desk.options.some((o) => o.id === version)) error = workspace.t('ui.ws.studio.missing');
		email = desk.addresses[0] ?? '';
	}
	async function act(work: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		notice = '';
		try {
			await work();
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	async function invite() {
		await act(async () => {
			link = await workspace.mediaAssignments.invite(recipient, email);
			notice = t('invited');
		});
	}
	function start(plan: PlanView | null = null) {
		replaces = plan;
		form = true;
	}
	async function perform(p: PlanView, action: 'extend' | 'revoke' | 'resend', through?: string) {
		await act(async () => {
			const base = { action, revision: p.revision, through },
				operationId = commandId([p.id, base]);
			const input =
				action === 'extend'
					? { operationId, action, revision: p.revision, through: through! }
					: { operationId, action, revision: p.revision };
			await workspace.mediaAssignments.change(scope, recipient, p.id, input);
			pendingKey = '';
			operation = null;
			await refresh();
			notice = t('saved');
		});
	}
	onMount(() => {
		void act(refresh);
	});
</script>

{#if error || desk?.enabled || desk?.plans.length}
	<section class="bg-card grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border p-3 sm:p-4">
		<header class="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b pb-3">
			<h2 class="flex items-center gap-2 text-sm font-semibold">
				{#if scope === 'spitex'}<GraduationCap
						class="size-4 shrink-0 text-muted-foreground"
						aria-hidden="true"
					/>{:else}<CirclePlay class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{/if}{t(scope)}
			</h2>
			{#if desk?.verified && desk.enabled}<Button
					size="sm"
					class="max-md:h-auto max-md:min-h-11 max-md:w-full max-md:text-sm max-md:whitespace-normal"
					disabled={busy || !desk.options.length || (!!version && !desk.options.some((o) => o.id === version))}
					onclick={() => start()}
				>
					{t('assign')}
				</Button>{/if}
		</header>
		{#if desk}
			{#if !desk.verified && desk.enabled}
				<p class="text-muted-foreground text-sm">{t('verify')}</p>
				{#if desk.addresses.length}<SearchPicker
						value={email}
						options={desk.addresses.map((a) => ({ value: a, label: a }))}
						label={t('address')}
						onchange={(v) => (email = v)}
					/>
					<Button variant="outline" disabled={busy || !email} onclick={invite}>{t('invite')}</Button>{:else}<p>
						{t('no_address')}
					</p>{/if}
				{#if link}<a class="underline" target="_blank" rel="noopener noreferrer" href={href(link)}>
						{t('demo_link')}
					</a>{/if}
				<Button variant="ghost" size="sm" class="max-md:min-h-11" disabled={busy} onclick={() => act(refresh)}>
					{t('refresh')}
				</Button>
			{:else if desk.enabled && !desk.options.length}<p class="text-muted-foreground text-sm">{t('no_options')}</p>{/if}
			{#each desk.plans as p (p.id)}
				{@const title = p.targets.map((t) => t.title).join(' · ')}
				<article tabindex="-1" use:focusPlan={p.id} class="grid min-w-0 gap-2 rounded-md border p-3">
					<div class="flex min-w-0 items-start gap-2 max-md:items-center">
						<h3 class="min-w-0 flex-1 break-words font-medium">{title}</h3>
						{#if !p.revoked && operation?.id !== p.id}<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}<Button
											{...props}
											variant="ghost"
											size="icon-sm"
											class="max-md:size-11 max-md:-me-1"
											disabled={busy}
											aria-label={workspace.t('ui.ws.entry.actions', { name: title })}
										>
											<Ellipsis class="size-4" />
										</Button>{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end" class="min-w-48">
									<DropdownMenu.Item
										onclick={() =>
											(operation = {
												id: p.id,
												action: 'extend',
												through: addDays(p.through, 1),
												revision: p.revision,
											})}
									>
										{t('extend')}
									</DropdownMenu.Item>
									{#if desk.enabled}<DropdownMenu.Item onclick={() => start(p)}>{t('replace')}</DropdownMenu.Item>{/if}
									<DropdownMenu.Item onclick={() => perform(p, 'resend')}>{t('resend')}</DropdownMenu.Item>
									<DropdownMenu.Separator />
									<DropdownMenu.Item
										variant="destructive"
										onclick={() => (operation = { id: p.id, action: 'revoke', through: '', revision: p.revision })}
									>
										{t('revoke')}
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>{/if}
					</div>
					<p class="text-muted-foreground text-sm">
						{workspace.i18n.date(p.startsOn)} – {workspace.i18n.date(p.through)}
						{p.revoked ? t('revoked') : ''}
					</p>
					{#if p.instruction}<p class="whitespace-pre-wrap break-words">{p.instruction}</p>{/if}
					{#if !p.revoked}
						{#if operation?.id === p.id}
							{#if operation.action === 'extend'}<label>
									{t('through')}<Input
										type="date"
										min={addDays(p.through, 1)}
										max={addDays(p.startsOn, desk.maxDays - 1)}
										bind:value={operation.through}
									/>
								</label>{:else}<p>{t('confirm_revoke')}</p>{/if}
							<div class="flex flex-wrap gap-2 max-md:[&>button]:min-h-11">
								<Button
									size="sm"
									disabled={busy}
									onclick={() => operation && perform(p, operation.action, operation.through)}
								>
									{t('confirm')}
								</Button><Button size="sm" variant="outline" onclick={() => (operation = null)}>
									{workspace.t('ui.ws.cancel')}
								</Button>
							</div>
						{/if}{/if}
				</article>{/each}
			{#if form}<AssignmentForm
					desk={{ ...desk, version }}
					{recipient}
					recipientName={name}
					{scope}
					{replaces}
					onclose={() => (form = false)}
					onsaved={async () => {
						await refresh();
						notice = t('saved');
					}}
				/>{/if}
		{/if}
		{#if notice}<p role="status" class="text-muted-foreground text-sm">{notice}</p>{/if}
		{#if error}<p role="alert">{error}</p>
			<Button size="sm" variant="outline" onclick={() => act(refresh)}>{t('refresh')}</Button>{/if}
	</section>{/if}
