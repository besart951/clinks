<script lang="ts">
	import type { PlayerClip } from '#lib/data/media-playback';
	import Play from '@lucide/svelte/icons/play';
	let { clips, current, select }: { clips: readonly PlayerClip[]; current: number; select: (index: number) => void } =
		$props();
</script>

<ol class="grid min-w-0 content-start gap-1.5">
	{#each clips as clip, i (i)}
		<li class="min-w-0">
			<button
				type="button"
				aria-current={current === i ? 'step' : undefined}
				onclick={() => select(i)}
				class="flex w-full min-w-0 items-center gap-2 rounded-xl border border-transparent p-2 text-start text-sm hover:bg-muted aria-[current=step]:border-primary/40 aria-[current=step]:bg-primary/5"
			>
				<span class="w-5 shrink-0 text-center tabular-nums text-muted-foreground">
					{#if current === i}<Play aria-hidden="true" class="size-4 fill-primary text-primary" />{:else}{i + 1}{/if}
				</span>
				{#if clip.cover}<img
						src={clip.cover}
						alt=""
						class="aspect-video w-1/4 max-w-24 shrink-0 rounded-md object-cover"
					/>{/if}
				<span class="min-w-0 font-medium wrap-anywhere">
					{clip.title}
					<span class="block text-xs font-normal text-muted-foreground">
						{clip.repetitions ?? 1} × {#if clip.pauseSeconds}
							· {clip.pauseSeconds} s{/if}
					</span>
				</span>
			</button>
		</li>
	{/each}
</ol>
