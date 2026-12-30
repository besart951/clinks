<script lang="ts">
	import CopyValue from './CopyValue.svelte';
	import Phone from '@lucide/svelte/icons/phone';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import MailLink from '#lib/components/common/MailLink.svelte';
	import { untrack } from 'svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import X from '@lucide/svelte/icons/x';
	import Pencil from '@lucide/svelte/icons/pencil';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import {
		InlineEditor,
		maskValue,
		readGroup,
		suggestedValue,
		type InlineFieldSpec,
		type InlinePart,
		type InlineSave,
	} from '@clinks/ui/kit/inline-edit';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { formatted } from '#lib/platform/formatted';
	import { inlineKind } from './inline-kinds.ts';

	let {
		field,
		onsave,
		onremove,
		autostart = false,
	}: { field: InlineFieldSpec; onsave: InlineSave; onremove?: () => void; autostart?: boolean } = $props();

	const workspace = useWorkspace();
	const kind = $derived(field.kind ?? 'text');
	// AHV, phone, CHF, %, IBAN, GLN and ZSR edit like their form inputs: same keyboard, grouping and checks.
	const rules = $derived(inlineKind(kind));
	const editor = new InlineEditor(
		(value) => onsave(value),
		(value) => {
			const problem = value === '' ? null : (rules?.problem?.(value) ?? null);
			return problem ? workspace.t(problem) : (field.validate?.(value) ?? null);
		},
		(value) => (value === '' ? value : (rules?.normalize?.(value) ?? value)),
	);
	let revealed = $state(false);
	const readonly = $derived(field.mode === 'readonly');
	const searchable = $derived(field.searchable && !readonly);
	const masked = $derived(kind === 'masked' || !!rules?.masked);
	const mono = $derived(field.mono || masked || !!rules?.mono);
	function optionLabel(value: string) {
		return field.options?.find((option) => option.value === value)?.label ?? value;
	}

	const shown = $derived.by(() => {
		if (masked && !revealed) return maskValue(field.value);
		if (kind === 'select') return optionLabel(field.value);
		return field.display ?? (field.value && rules?.display ? rules.display(field.value) : field.value);
	});
	const filled = $derived(kind === 'group' ? shown !== '' : field.value !== '');
	const groupDraft = $derived(kind === 'group' ? readGroup(editor.draft) : {});
	const partId = $props.id();

	// Per suggested part: what its suggestion filled in, and the last draft that had suggestions (a complete postal
	// code). A city that was filled in, or that belongs to the last complete code, follows a new code; a typed one stays.
	let filledIn: Record<string, string> = {};
	let anchors: Record<string, Record<string, string>> = {};

	function setPart(key: string, value: string) {
		const next = { ...groupDraft, [key]: value };
		for (const part of field.parts ?? []) {
			if (part.key === key || !part.suggest) continue;
			const current = (next[part.key] ?? '').trim();
			const before = (anchors[part.key] ??= groupDraft);
			const previous = filledIn[part.key] ?? (part.suggest(before)?.options.includes(current) ? current : null);
			const suggestions = part.suggest(next);
			if (suggestions) anchors[part.key] = next;
			const suggested = suggestedValue(suggestions?.options, current, previous);
			if (suggested !== null) next[part.key] = filledIn[part.key] = suggested;
			// Typed before the directory was there: suggest once it arrives, from what the part holds by then.
			const pending = suggestions ? null : part.loading?.();
			if (pending) void pending.then(() => editor.editing && setPart(key, readGroup(editor.draft)[key] ?? ''));
		}
		editor.draft = JSON.stringify(next);
	}

	/** Choices for a part, while its value is not one of them (several places, or the directory came late). */
	function choicesFor(part: InlinePart) {
		const suggestions = part.suggest?.(groupDraft);
		return suggestions && !suggestions.options.includes((groupDraft[part.key] ?? '').trim()) ? suggestions : null;
	}

	/** Moving between the inputs of a group keeps editing; leaving the group saves. */
	function groupFocusOut(event: FocusEvent) {
		const group = event.currentTarget as HTMLElement;
		if (!group.contains(event.relatedTarget as Node | null)) void blurCommit();
	}

	const inputType = $derived(
		rules
			? (rules.input.type ?? 'text')
			: kind === 'masked' || kind === 'textarea' || kind === 'select'
				? 'text'
				: kind,
	);
	const inputExtras = $derived.by(() => {
		if (!rules) return {};
		const { type: _type, ...extras } = rules.input;
		return { ...extras, autocomplete: 'off' as const, spellcheck: false };
	});

	untrack(() => {
		if (autostart && !field.searchable) editor.start(field.value);
	});

	function begin() {
		if (readonly) return;
		filledIn = {};
		anchors = {};
		editor.start(field.value);
		// Asking for the suggestions once loads what they come from (the postal-code directory) before typing.
		for (const part of field.parts ?? []) part.suggest?.(groupDraft);
	}

	function focusInput(node: HTMLElement) {
		node.focus();
		if (node instanceof HTMLInputElement && node.type === 'text') node.select();
	}

	async function blurCommit() {
		await editor.commit();
	}

	// A label that does not fit wraps: cut off, «1. Mahnung: Zahlungs…» and «1. Mahnung: Gebühr …» read alike.
	// In a list narrower than 24rem (a phone) the label stands above its value, which then has the whole width:
	// an e-mail address or an IBAN stays on one line instead of breaking inside a word.
	const labelClass =
		'text-muted-foreground col-span-2 pt-1.5 text-[13px] leading-4 [overflow-wrap:anywhere] @sm:col-span-1 @sm:py-1';
</script>

<div
	class="reveal-scope hover:bg-accent group/attr grid min-h-8 grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-x-2 rounded-md px-1 transition-colors @sm:grid-cols-[minmax(6rem,8.5rem)_minmax(0,1fr)_1.5rem] @sm:gap-y-2"
	data-inline-field={field.key}
	data-copyable={field.copyValue && !editor.editing ? '' : undefined}
	data-editing={editor.editing ? '' : undefined}
	data-revealed={editor.editing ? '' : undefined}
>
	{#if (editor.editing && kind !== 'group') || searchable}
		<label for={partId} class={labelClass}>{field.label}</label>
	{:else}
		<span class={labelClass}>{field.label}</span>
	{/if}
	{#if editor.editing}
		<div class="min-w-0 py-0.5">
			{#if kind === 'group'}
				<div class="flex flex-wrap gap-x-1.5 gap-y-1" role="group" aria-label={field.label} onfocusout={groupFocusOut}>
					{#each field.parts ?? [] as part, index (part.key)}
						<div class="flex min-w-0 flex-col {part.narrow ? 'w-20 flex-none' : 'min-w-32 flex-[1_1_8rem]'}">
							<label for="{partId}-{part.key}" class="text-muted-foreground text-[11px]">{part.label}</label>
							<input
								id="{partId}-{part.key}"
								class="bg-field ring-ring h-7 w-full rounded-md px-1.5 text-sm ring-1 outline-none focus-visible:outline-none"
								value={groupDraft[part.key] ?? ''}
								autocomplete={part.autocomplete}
								inputmode={part.inputmode}
								aria-invalid={editor.error ? 'true' : undefined}
								aria-describedby={editor.error ? partId + '-error' : undefined}
								oninput={(event) => setPart(part.key, event.currentTarget.value)}
								onkeydown={(event) => editor.keydown(event)}
								{@attach (node) => {
									if (index === 0) focusInput(node);
								}}
							/>
						</div>
					{/each}
					{#each field.parts ?? [] as part (part.key)}
						{@const choices = choicesFor(part)}
						{#if choices}
							<div class="flex w-full flex-wrap items-center gap-1" role="group" aria-label={choices.label}>
								<span class="text-muted-foreground text-[11px]">{choices.label}</span>
								{#each choices.options as option (option)}
									<!-- No focus on press: leaving the inputs would save the group before the choice lands. -->
									<button
										type="button"
										class="hover:bg-accent h-6 rounded-md border px-1.5 text-xs"
										onmousedown={(event) => event.preventDefault()}
										onclick={() => setPart(part.key, option)}
									>
										{option}
									</button>
								{/each}
							</div>
						{/if}
					{/each}
				</div>
			{:else if kind === 'textarea'}
				<textarea
					class="bg-field ring-ring w-full resize-y rounded-md px-1.5 py-1 text-sm ring-1 outline-none focus-visible:outline-none"
					rows="4"
					id={partId}
					aria-describedby={editor.error ? partId + '-error' : undefined}
					aria-invalid={editor.error ? 'true' : undefined}
					bind:value={editor.draft}
					onkeydown={(event) => editor.keydown(event, true)}
					onblur={blurCommit}
					{@attach focusInput}></textarea>
			{:else if kind === 'select'}
				<!-- Let the current choice wrap on a phone. The native select still handles taps, focus and keys. -->
				<div class="outline-ring relative rounded-md max-md:focus-within:outline-2 md:contents">
					<span
						aria-hidden="true"
						class="bg-field flex min-h-11 items-center gap-1.5 rounded-md px-1.5 py-1 text-base [overflow-wrap:anywhere] md:hidden"
					>
						{optionLabel(editor.draft)}
						<ChevronDown class="text-muted-foreground ms-auto size-[1.125rem] shrink-0" />
					</span>
					<select
						class="bg-field ring-ring h-7 w-full rounded-md px-1 text-sm ring-1 outline-none focus-visible:outline-none max-md:absolute max-md:inset-0 max-md:h-full max-md:opacity-0"
						id={partId}
						aria-describedby={editor.error ? partId + '-error' : undefined}
						aria-invalid={editor.error ? 'true' : undefined}
						bind:value={editor.draft}
						onchange={() => editor.commit()}
						onkeydown={(event) => editor.keydown(event)}
						onblur={blurCommit}
						{@attach focusInput}
					>
						{#each field.options ?? [] as option (option.value)}<option value={option.value}>
								{option.label}
							</option>{/each}
					</select>
				</div>
			{:else}
				<div class="flex items-center gap-1.5">
					{#if rules?.prefix}<span class="text-muted-foreground text-xs">{rules.prefix}</span>{/if}
					<input
						class="bg-field ring-ring h-7 w-full min-w-0 rounded-md px-1.5 text-sm ring-1 outline-none focus-visible:outline-none {mono
							? 'font-mono'
							: ''} {rules?.prefix || rules?.suffix ? 'text-right tabular-nums' : ''}"
						{...inputExtras}
						type={inputType}
						id={partId}
						aria-describedby={editor.error ? partId + '-error' : undefined}
						aria-invalid={editor.error ? 'true' : undefined}
						bind:value={editor.draft}
						onkeydown={(event) => editor.keydown(event)}
						onblur={blurCommit}
						{@attach focusInput}
						{@attach rules?.typing && formatted(rules.typing)}
					/>
					{#if rules?.suffix}<span class="text-muted-foreground text-xs">{rules.suffix}</span>{/if}
				</div>
			{/if}
			{#if editor.error}<p class="text-destructive mt-1 text-xs" id={partId + '-error'} role="alert">
					{editor.error}
				</p>{/if}
		</div>
		<span class="text-muted-foreground grid place-items-center">
			{#if editor.saving}<LoaderCircle class="size-3.5 motion-safe:animate-spin" />{/if}
		</span>
	{:else}
		{#snippet value()}
			{#if filled}
				{@const split = kind === 'email' ? shown.lastIndexOf('@') + 1 : 0}
				<span class="min-w-0 {mono ? 'font-mono text-[13px]' : ''} {kind === 'textarea' ? 'whitespace-pre-wrap' : ''}">
					{#if split}
						{shown.slice(0, split)}<wbr />{shown.slice(split)}
					{:else}
						{shown}
					{/if}
				</span>
				{#if field.hint}<span class="text-muted-foreground">· {field.hint}</span>{/if}
			{:else}
				<!-- An empty field may say what applies instead, e.g. «Standardtext». -->
				<span class="text-muted-foreground">{field.display || workspace.t('ui.ws.inline.empty')}</span>
			{/if}
		{/snippet}
		<div data-field-value class="-ml-1.5 flex min-w-0 items-center gap-1.5 text-sm [overflow-wrap:anywhere]">
			{#if searchable}
				<SearchPicker
					field={{ id: partId, size: 'sm', focusOnMount: autostart }}
					source={{ options: field.options ?? [] }}
					value={field.value}
					onchange={(value) => onsave(value)}
				/>
			{:else if readonly}
				<span class="flex min-w-0 items-center gap-1.5 px-1.5 py-1">{@render value()}</span>
			{:else}
				<button
					type="button"
					class="hover:bg-field flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-start hover:shadow-[0_0_0_1px_var(--input)] {kind ===
					'select'
						? 'cursor-pointer max-md:grow'
						: masked
							? 'cursor-text'
							: 'flex-1 cursor-text'}"
					title={workspace.t('ui.ws.inline.edit_hint')}
					data-inline-start
					onclick={begin}
				>
					{@render value()}
					<!-- The value looks like text: the pen shows it can be changed, on hover or focus, and always on touch. -->
					{#if kind === 'select'}
						<ChevronDown
							class="text-muted-foreground size-3.5 shrink-0 max-md:ms-auto max-md:size-[1.125rem]"
							aria-hidden="true"
						/>
					{:else if !field.copyValue}<Pencil
							class="edit-mark text-muted-foreground ms-auto size-3.5 shrink-0 max-md:size-[1.125rem] max-md:opacity-100 opacity-0 transition-opacity group-focus-within/attr:opacity-100 group-hover/attr:opacity-100 pointer-coarse:opacity-100"
							aria-hidden="true"
						/>{/if}
				</button>
			{/if}
			{#if filled && masked}
				<button
					type="button"
					class="text-muted-foreground hover:text-foreground grid size-6 place-items-center rounded"
					aria-label={revealed ? workspace.t('ui.ws.inline.hide') : workspace.t('ui.ws.inline.show')}
					onclick={() => (revealed = !revealed)}
				>
					{#if revealed}<EyeOff class="size-3.5" />{:else}<Eye class="size-3.5" />{/if}
				</button>
			{/if}
			{#if field.copyValue}
				{#if filled && field.value.trim() && (!masked || revealed)}<CopyValue
						label={field.label}
						read={field.copyValue}
					/>{/if}
				{#if !readonly}
					<button
						type="button"
						class="text-muted-foreground hover:text-foreground grid size-7 shrink-0 place-items-center rounded-md transition-opacity pointer-coarse:size-9 pointer-fine:opacity-0 group-focus-within/attr:opacity-100 group-hover/attr:opacity-100"
						data-inline-start
						aria-label={workspace.t('ui.ws.inline.edit_hint') + ' ' + field.label}
						onclick={begin}
					>
						<Pencil class="size-3.5" />
					</button>
				{/if}
			{/if}
		</div>
		{#if onremove && field.removable && !readonly}
			<button
				type="button"
				class="reveal text-muted-foreground hover:text-foreground grid size-6 place-items-center rounded"
				aria-label={workspace.t('ui.ws.inline.remove', { field: field.label })}
				onclick={onremove}
			>
				<X class="size-3.5" />
			</button>
		{:else if field.place}
			<!-- Beside the value, not inside it: the value is itself a button that starts editing. -->
			<MapLink place={field.place} />
		{:else if filled && field.contactLink}
			{@const link = field.contactLink}
			<a
				class="text-muted-foreground hover:text-foreground grid size-6 shrink-0 place-items-center rounded-md"
				href={link.href}
				target={link.website ? '_blank' : undefined}
				rel="noopener noreferrer"
				aria-label={link.website
					? workspace.t('ui.ws.contact_point.open_website', { url: field.value })
					: workspace.t('ui.ws.contact_detail.call')}
			>
				{#if link.website}<ExternalLink class="size-3.5" />{:else}<Phone class="size-3.5" />{/if}
			</a>
		{:else if field.mail}
			<MailLink address={field.mail} />
		{:else}<span></span>{/if}
	{/if}
</div>

<style>
	@media (width < 48rem) {
		[data-inline-field]:not(:has(> a)) [data-inline-start] :global(.edit-mark) {
			align-self: flex-start;
		}
		[data-inline-start] {
			overflow-wrap: anywhere;
		}
		[data-inline-field] :is(input, select, textarea) {
			font-size: 1rem;
			min-block-size: 2.75rem;
			min-inline-size: 0;
		}
	}
</style>
