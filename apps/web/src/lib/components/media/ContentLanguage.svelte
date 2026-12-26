<script lang="ts">
	import { useMediaLanguage } from '#lib/features/media/public-language';
	import { mediaLocale } from '@clinks/contracts/media-editorial';
	const lang = useMediaLanguage();
	const names = $derived(new Intl.DisplayNames([lang.locale], { type: 'language' }));
</script>

<label class="flex flex-wrap items-center gap-2 text-sm">
	{lang.t('ui.ws.studio.content_language')}
	<select class="min-h-11 max-w-full rounded-lg border bg-card px-2" bind:value={lang.content}>
		{#each mediaLocale.options as code (code)}<option value={code}>{names.of(code)}</option>{/each}
	</select>
</label>
