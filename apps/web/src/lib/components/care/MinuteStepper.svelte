<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import { minuteStep } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Minutes in steps of five, with buttons big enough for a finger. Zero is the lowest. */
	let {
		stepper,
		onchange,
	}: { stepper: { minutes: number; label: string; disabled?: boolean }; onchange: (minutes: number) => void } =
		$props();
	const workspace = useWorkspace();
</script>

<div class="flex shrink-0 items-center gap-1" role="group" aria-label={stepper.label}>
	<Button
		variant="outline"
		size="icon"
		class="touch-target size-8"
		aria-label={workspace.t('ui.ws.care.less')}
		disabled={stepper.disabled || stepper.minutes <= 0}
		onclick={() => onchange(stepper.minutes - minuteStep)}
	>
		<Minus class="size-4" />
	</Button>
	<output class="w-14 text-center text-sm font-medium tabular-nums" aria-live="polite">{stepper.minutes} min</output>
	<Button
		variant="outline"
		size="icon"
		class="touch-target size-8"
		aria-label={workspace.t('ui.ws.care.more')}
		disabled={stepper.disabled}
		onclick={() => onchange(stepper.minutes + minuteStep)}
	>
		<Plus class="size-4" />
	</Button>
</div>
