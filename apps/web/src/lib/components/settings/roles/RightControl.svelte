<script lang="ts">
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { isSwitch, type RightArea, type RightLevel } from '#lib/features/settings/roles.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * One area's reach: «– / Sehen / Bearbeiten» as a radio group, or a switch for a right of its own. Native radios
	 * keep arrow keys and the screen reader's grouping.
	 */
	let {
		area,
		level,
		label,
		disabled,
		onchange,
	}: {
		area: RightArea;
		level: RightLevel;
		label: string;
		disabled: boolean;
		onchange: (level: RightLevel) => void;
	} = $props();
	const workspace = useWorkspace();
	const name = $props.id();
	const levels = [
		{ value: 'none', text: '–', aria: 'ui.ws.roles.none' },
		{ value: 'read', text: 'ui.ws.roles.read' },
		{ value: 'write', text: 'ui.ws.roles.write' },
	] as const;
</script>

{#if isSwitch(area)}
	{@const on = level !== 'none'}
	<label class="flex shrink-0 items-center gap-2 text-xs">
		<span class={on ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground'}>
			{workspace.t(on ? 'ui.ws.roles.allowed' : 'ui.ws.roles.off')}
		</span>
		<Switch
			checked={on}
			{disabled}
			aria-label={label}
			onCheckedChange={(next) => onchange(next ? (area.write ? 'write' : 'read') : 'none')}
		/>
	</label>
{:else}
	<div role="radiogroup" aria-label={label} class="bg-muted/60 flex shrink-0 rounded-md border p-0.5 text-xs">
		{#each levels as option (option.value)}
			<label
				class="has-focus-visible:ring-ring flex min-h-7 cursor-pointer items-center rounded px-2.5 has-checked:shadow-xs has-focus-visible:ring-2 has-disabled:cursor-default pointer-coarse:min-h-10 {level ===
				option.value
					? option.value === 'write'
						? 'bg-emerald-500/15 font-medium text-emerald-800 dark:text-emerald-200'
						: option.value === 'read'
							? 'bg-sky-500/15 font-medium text-sky-800 dark:text-sky-200'
							: 'bg-background font-medium'
					: 'text-muted-foreground'}"
			>
				<input
					type="radio"
					class="sr-only"
					{name}
					value={option.value}
					checked={level === option.value}
					{disabled}
					aria-label={'aria' in option ? workspace.t(option.aria) : undefined}
					onchange={() => onchange(option.value)}
				/>
				{option.value === 'none' ? option.text : workspace.t(option.text)}
			</label>
		{/each}
	</div>
{/if}
