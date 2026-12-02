<script lang="ts">
	import PersonalPrograms from '#lib/components/media/PersonalPrograms.svelte';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { publicRoutes } from '@clinks/contracts/public-links';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { publicRoutes } from '@clinks/contracts/public-links';
	import { href, routeQuery, setQuery } from '#lib/navigation';
	import { ViewerAccessForm } from '#lib/features/media/viewer.svelte';
	const form = untrack(
		() =>
			new ViewerAccessForm(
				page.params.tenantId ?? '',
				page.params.scope ?? '',
				routeQuery(page.url).get('invitation') ?? undefined,
			),
	);
	const t = form.lang.t;
	$effect(() => {
		if (form.viewer && routeQuery(page.url).has('invitation')) void setQuery(page.url, { invitation: null });
	});
	onMount(() => {
		void form.init();
	});
</script>

<main class={['mx-auto grid w-full min-w-0 grid-cols-1 gap-5 px-4 py-10', form.viewer ? 'max-w-4xl' : 'max-w-md']}>
	<h1 class="text-2xl font-semibold">
		{t(form.scope === 'spitex' ? 'ui.ws.media_viewer.training' : 'ui.ws.media_viewer.exercises')}
	</h1>
	{#if form.error}<p role="alert" class="text-destructive">{form.error}</p>{/if}
	{#if form.viewer}
		<p role="status">{t('ui.ws.media_viewer.active')}</p>
		<PersonalPrograms viewer={form.viewer} repo={form.repo} lang={form.lang} />
		{#if routeQuery(page.url).get('return') === 'offers'}<Button
				href={href(publicRoutes.mediaCatalogOffers(form.viewer.tenantId, form.viewer.scope))}
			>
				{t('ui.ws.videos.offers')}
			</Button>{/if}
		<Button variant="outline" href={href(publicRoutes.mediaOrders(form.viewer.tenantId, form.viewer.scope))}>
			{t('ui.ws.media_orders.title')}
		</Button>
		<Button variant="outline" disabled={form.busy} onclick={() => form.logout()}>
			{t('ui.ws.media_viewer.signout')}
		</Button>
	{:else if form.ready}
		{#if form.scope === 'physio'}
			<form
				class="grid gap-4"
				onsubmit={(e) => {
					e.preventDefault();
					void form.submit();
				}}
			>
				{#if form.challenge}
					<p role="status">{t('ui.ws.media_viewer.sent')}</p>
					<label for="viewer-code">{t('ui.ws.media_viewer.code')}</label>
					<Input
						id="viewer-code"
						type="text"
						inputmode="numeric"
						autocomplete="one-time-code"
						pattern={'[0-9]{6}'}
						maxlength={6}
						bind:value={form.code}
						required
					/>
					<Button type="submit" disabled={form.busy}>{t('ui.ws.media_viewer.verify')}</Button>
					<Button type="button" variant="ghost" disabled={form.busy} onclick={() => form.reset()}>
						{t('ui.ws.media_viewer.change')}
					</Button>
				{:else}
					<label for="viewer-email">{t('ui.ws.media_viewer.enter_email')}</label>
					<Input id="viewer-email" type="email" autocomplete="email" bind:value={form.email} required />
					<Button type="submit" disabled={form.busy}>{t('ui.ws.media_viewer.send')}</Button>
				{/if}
			</form>
		{/if}
		{#if !form.challenge}
			<Button
				variant="outline"
				class="h-auto min-h-11 whitespace-normal"
				disabled={form.busy}
				onclick={() => form.account()}
			>
				{t('ui.ws.media_viewer.account')}
			</Button>
			<a class="min-h-11 underline" href={href('/login')} target="_blank" rel="noopener noreferrer">
				{t('ui.ws.media_viewer.back')}
			</a>
		{/if}
	{/if}
</main>
