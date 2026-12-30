<!-- The media area's title and its pages (contents, offers) per area the role may use. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import SectionNav from '#lib/components/common/SectionNav.svelte';
	import { mediaAreas } from '#lib/features/media/access';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { actions }: { actions?: Snippet } = $props();
	const workspace = useWorkspace();
	const areas = $derived(mediaAreas(workspace.session));
	// With one area the pages read «Inhalte» and «Angebote»; with Physio and Spitex they name the area.
	const links = $derived(
		areas.flatMap((area) => {
			const named = areas.length > 1;
			return [
				...(area.editorial
					? [
							{
								path: `/media/${area.scope}`,
								label: named ? `ui.ws.media.nav.${area.scope}_contents` : 'ui.ws.media.nav.contents',
								exact: true,
							},
						]
					: []),
				...(area.offers
					? [
							{
								path: `/media/${area.scope}/offers`,
								label: named ? `ui.ws.media.nav.${area.scope}_offers` : 'ui.ws.media.nav.offers',
							},
						]
					: []),
			];
		}),
	);
</script>

<PageHeader title={workspace.t('ui.ws.nav.media')} {actions} />
{#if links.length > 1}<SectionNav label={workspace.t('ui.ws.nav.media')} {links} />{/if}
