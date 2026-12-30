<script lang="ts">
	import { tick, untrack } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { addDays } from '@clinks/domain/dates';
	import type { PlanAssignment } from '#lib/features/media/plan-assignment.svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { model, recipientName, onclose }: { model: PlanAssignment; recipientName: string; onclose: () => void } =
		$props();
	const { desk, replaces, targets } = $derived(model);
	const { busy, error } = $derived(model.action);
	const workspace = useWorkspace();
	const t = (k: string) => workspace.t('ui.ws.media_plan.' + k);
	let showNote = $state(untrack(() => !!model.instruction));
	let note = $state<HTMLTextAreaElement | null>(null);
	const candidates = $derived(model.candidates.map((o) => ({ value: o.id, label: o.title, detail: t(o.kind) })));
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
</script>

{#snippet fields()}<form
		aria-label={t(replaces ? 'replace' : 'assign')}
		class="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto]"
		onsubmit={(e) => {
			e.preventDefault();
			void model.submit();
		}}
	>
		<div inert={busy} class="grid min-w-0 content-start gap-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-4">
			<SearchPicker
				value=""
				source={{ options: candidates }}
				field={{ label: t('pick'), placeholder: t('pick') }}
				onchange={(id) => model.add(id)}
			/>
			{#if targets.length}<ol class="grid gap-2">
					{#each targets as item, i (item.id)}<li class="grid min-w-0 gap-1 rounded-md border p-2">
							<span class="break-words">{i + 1}. {item.title}</span>
							<div class="flex flex-wrap gap-1">
								<Button type="button" size="sm" variant="ghost" disabled={!i} onclick={() => model.shift(i, -1)}>
									{t('up')}
								</Button><Button
									type="button"
									size="sm"
									variant="ghost"
									disabled={i === targets.length - 1}
									onclick={() => model.shift(i, 1)}
								>
									{t('down')}
								</Button><Button type="button" size="sm" variant="ghost" onclick={() => model.remove(item.id)}>
									{t('remove')}
								</Button>
							</div>
						</li>{/each}
				</ol>
				<div class="grid min-w-0 gap-3 sm:grid-cols-2">
					<label>{t('start')}<Input type="date" required min={desk.today} bind:value={model.starts} /></label><label>
						{t('through')}<Input
							type="date"
							required
							min={model.starts ? addDays(model.starts, desk.minDays - 1) : undefined}
							max={model.starts ? addDays(model.starts, desk.maxDays - 1) : undefined}
							bind:value={model.through}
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
							bind:value={model.instruction}
						/>
					</label>{:else}<Button type="button" variant="outline" onclick={addInstruction}>
						{t('add_instruction')}
					</Button>{/if}
				<p class="text-muted-foreground text-sm" aria-live="polite">
					{workspace.t(targets.length === 1 ? 'ui.ws.media_plan.preview_one' : 'ui.ws.media_plan.preview', {
						name: recipientName,
						count: targets.length,
						until: workspace.i18n.date(model.through),
					})}
				</p>
			{/if}
			{#if error}<p role="alert" {@attach (message) => message.scrollIntoView({ block: 'nearest' })}>{error}</p>{/if}
		</div>
		<div class="flex flex-wrap justify-end gap-2 border-t p-4">
			<Button type="button" variant="outline" disabled={busy} onclick={onclose}>
				{workspace.t('ui.ws.cancel')}
			</Button><Button type="submit" disabled={busy || !model.valid}>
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
