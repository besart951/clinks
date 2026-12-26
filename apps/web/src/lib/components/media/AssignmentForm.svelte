<script lang="ts">
	import { tick, untrack } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { newId } from '@clinks/domain/ids';
	import { addDays, daysBetween } from '@clinks/domain/dates';
	import type { MediaScope } from '@clinks/domain/media';
	import type { PlanDesk, PlanView } from '@clinks/contracts/media-assignments';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		desk,
		recipient,
		recipientName,
		scope,
		replaces,
		onclose,
		onsaved,
	}: {
		desk: PlanDesk & { version?: string };
		recipient: string;
		recipientName: string;
		scope: MediaScope;
		replaces: PlanView | null;
		onclose: () => void;
		onsaved: () => Promise<void>;
	} = $props();
	const workspace = useWorkspace(),
		t = (k: string) => workspace.t('ui.ws.media_plan.' + k);
	let starts = $state(untrack(() => desk.today)),
		through = $state(untrack(() => addDays(desk.today, desk.defaultDays - 1)));
	let instruction = $state(untrack(() => replaces?.instruction ?? '')),
		showNote = $state(untrack(() => !!replaces?.instruction));
	let note = $state<HTMLTextAreaElement | null>(null);
	let targets = $state<PlanDesk['options']>(
		untrack(
			() =>
				replaces?.targets.filter((t) => desk.options.some((o) => o.id === t.id)) ??
				desk.options.filter((o) => o.id === desk.version),
		),
	);
	let busy = $state(false),
		error = $state(''),
		key = '';
	const planId = newId<string>();
	let operationId = newId<string>();
	const candidates = $derived(
		desk.options
			.filter((o) => !targets.some((t) => t.id === o.id))
			.map((o) => ({ value: o.id, label: o.title, detail: t(o.kind) })),
	);
	const duration = $derived(starts && through ? daysBetween(starts, through) + 1 : 0);
	async function submit() {
		if (busy || !targets.length) return;
		busy = true;
		error = '';
		try {
			const draft = {
				startsOn: starts,
				through,
				instruction,
				targets: targets.map(({ id, kind }) => ({ id, kind })),
				...(replaces ? { replaces: { planId: replaces.id, revision: replaces.revision } } : {}),
			};
			const digest = JSON.stringify(draft);
			if (key && key !== digest) operationId = newId();
			key = digest;
			await workspace.mediaAssignments.save(scope, recipient, { ...draft, planId, operationId });
			await onsaved();
			onclose();
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	async function addInstruction() {
		showNote = true;
		await tick();
		note?.focus({ preventScroll: true });
	}
	// A field can grow while focused, and a rotation changes the space above the fixed action row.
	function keepNoteVisible(field: HTMLTextAreaElement) {
		let frame = 0;
		function reveal() {
			if (document.activeElement === field)
				field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
		}
		function onFocus() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(reveal);
		}
		const resize = new ResizeObserver(reveal);
		resize.observe(field);
		if (field.form) resize.observe(field.form);
		field.addEventListener('focus', onFocus);
		return () => {
			cancelAnimationFrame(frame);
			field.removeEventListener('focus', onFocus);
			resize.disconnect();
		};
	}

	function shift(index: number, by: number) {
		const next = [...targets];
		[next[index], next[index + by]] = [next[index + by], next[index]];
		targets = next;
	}
</script>

{#snippet fields()}<form
		aria-label={t(replaces ? 'replace' : 'assign')}
		class="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto]"
		onsubmit={(e) => {
			e.preventDefault();
			void submit();
		}}
	>
		<div class="grid min-w-0 content-start gap-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-4">
			<SearchPicker
				value=""
				options={candidates}
				label={t('pick')}
				placeholder={t('pick')}
				onchange={(id) => {
					const o = desk.options.find((o) => o.id === id);
					if (o && !targets.some((t) => t.id === id)) targets = [...targets, o];
				}}
			/>
			{#if targets.length}<ol class="grid gap-2">
					{#each targets as item, i (item.id)}<li class="grid min-w-0 gap-1 rounded-md border p-2">
							<span class="break-words">{i + 1}. {item.title}</span>
							<div class="flex flex-wrap gap-1">
								<Button type="button" size="sm" variant="ghost" disabled={!i} onclick={() => shift(i, -1)}>
									{t('up')}
								</Button><Button
									type="button"
									size="sm"
									variant="ghost"
									disabled={i === targets.length - 1}
									onclick={() => shift(i, 1)}
								>
									{t('down')}
								</Button><Button
									type="button"
									size="sm"
									variant="ghost"
									onclick={() => (targets = targets.filter((t) => t.id !== item.id))}
								>
									{t('remove')}
								</Button>
							</div>
						</li>{/each}
				</ol>
				<div class="grid min-w-0 gap-3 sm:grid-cols-2">
					<label>{t('start')}<Input type="date" required min={desk.today} bind:value={starts} /></label><label>
						{t('through')}<Input
							type="date"
							required
							min={starts ? addDays(starts, desk.minDays - 1) : undefined}
							max={starts ? addDays(starts, desk.maxDays - 1) : undefined}
							bind:value={through}
						/>
					</label>
				</div>
				{#if showNote}<label>
						{t('instruction')}<Textarea
							bind:ref={note}
							class="max-h-[min(12rem,25vh)] scroll-my-3"
							{@attach keepNoteVisible}
							rows={3}
							maxlength={4000}
							bind:value={instruction}
						/>
					</label>{:else}<Button type="button" variant="outline" onclick={addInstruction}>
						{t('add_instruction')}
					</Button>{/if}
				<p class="text-muted-foreground text-sm" aria-live="polite">
					{workspace.t(targets.length === 1 ? 'ui.ws.media_plan.preview_one' : 'ui.ws.media_plan.preview', {
						name: recipientName,
						count: targets.length,
						until: workspace.i18n.date(through),
					})}
				</p>
			{/if}
			{#if error}<p role="alert" {@attach (message) => message.scrollIntoView({ block: 'nearest' })}>{error}</p>{/if}
		</div>
		<div class="flex flex-wrap justify-end gap-2 border-t p-4">
			<Button type="button" variant="outline" disabled={busy} onclick={onclose}>
				{workspace.t('ui.ws.cancel')}
			</Button><Button
				type="submit"
				disabled={busy || !targets.length || duration < desk.minDays || duration > desk.maxDays}
			>
				{t('confirm')}
			</Button>
		</div>
	</form>{/snippet}
{#if desk.version}<h3 class="text-sm font-semibold wrap-anywhere">{recipientName}</h3>
	{@render fields()}{:else}<Dialog.Root
		open
		onOpenChange={(open) => {
			if (!open && !busy) onclose();
		}}
	>
		<Dialog.Content
			closeLabel={workspace.t('ui.ws.close')}
			class="grid-rows-[auto_minmax(0,1fr)] gap-0 p-0 sm:max-w-lg"
		>
			<Dialog.Header class="ps-4 pt-4 pe-12 pb-2">
				<Dialog.Title>{t(replaces ? 'replace' : 'assign')}</Dialog.Title><Dialog.Description>
					{recipientName}
				</Dialog.Description>
			</Dialog.Header>
			{@render fields()}
		</Dialog.Content>
	</Dialog.Root>
{/if}
