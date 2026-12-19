<script lang="ts">
	import { mediaDuration } from '#lib/features/media/duration';
	import { useMediaLanguage } from '#lib/features/media/public-language';

	let { seconds }: { seconds: number } = $props();
	const lang = useMediaLanguage();
</script>

{#if seconds > 0}
	· <time class="whitespace-nowrap tabular-nums" datetime={'PT' + seconds + 'S'}>
		<span class="sr-only">
			{lang.t(seconds >= 3600 ? 'ui.ws.videos.runtime_hours' : 'ui.ws.videos.runtime_minutes')}
		</span>{mediaDuration(seconds, lang.locale)}
	</time>
{/if}
