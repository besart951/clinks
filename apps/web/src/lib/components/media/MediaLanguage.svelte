<script lang="ts">
	import { useMediaLanguage } from '#lib/features/media/public-language';
	const lang = useMediaLanguage();
</script>

<select
	class="min-h-11 max-w-full rounded-lg border bg-card px-2 text-sm"
	aria-label={lang.t('ui.ws.booking.language')}
	bind:value={lang.locale}
>
	<option value="de-CH" lang="de-CH">{lang.t('ui.ws.locale.de_short')}</option>
	<option value="en-US" lang="en-US">{lang.t('ui.ws.locale.en_us')}</option>
</select>
