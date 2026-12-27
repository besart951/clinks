<script lang="ts" module>
	export interface StepSpec {
		label: string;
		/** Who owns the step, shown small next to the label. */
		owner?: string;
		state: 'done' | 'current' | 'todo';
	}
</script>

<script lang="ts">
	import Check from '@lucide/svelte/icons/check';

	let { steps, compact = false }: { steps: StepSpec[]; compact?: boolean } = $props();
</script>

<ol class:compact class="flex flex-wrap gap-1.5">
	{#each steps as step, index (step.label)}
		<li
			data-step={step.state}
			class="inline-flex h-7 items-center gap-1.5 rounded-full border pr-3 pl-1 text-[13px] font-medium {step.state ===
			'current'
				? 'bg-primary text-primary-foreground border-primary'
				: step.state === 'done'
					? 'text-success border-success/30'
					: 'bg-muted text-muted-foreground border-transparent'}"
			aria-current={step.state === 'current' ? 'step' : undefined}
		>
			<span
				class:hidden-number={compact}
				class="grid size-5 place-items-center rounded-full text-[11px] {step.state === 'done'
					? 'bg-success text-white'
					: step.state === 'current'
						? 'bg-primary-foreground text-primary'
						: 'bg-background'}"
			>
				{#if step.state === 'done'}<Check class="size-3" />{:else}{index + 1}{/if}
			</span>
			<span class={compact ? 'max-md:sr-only' : undefined}>{step.label}</span>
			{#if step.owner}<span class="text-[11px] font-normal opacity-70">{step.owner}</span>{/if}
		</li>
	{/each}
</ol>

<style>
	@media (width < 48rem) {
		.compact li {
			height: 0.25rem;
			flex: 1;
			padding: 0;
			border: none;
			background: var(--border);
		}
		.compact li[aria-current],
		.compact li[data-step='done'] {
			background: var(--primary);
		}
		.hidden-number {
			display: none;
		}
	}
</style>
