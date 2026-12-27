<script lang="ts">
	import MediaLanguage from '#lib/components/media/MediaLanguage.svelte';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	import LibraryBig from '@lucide/svelte/icons/library-big';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import LogOut from '@lucide/svelte/icons/log-out';

	import PersonalPrograms from '#lib/components/media/PersonalPrograms.svelte';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { publicRoutes } from '@clinks/contracts/public-links';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { href, routeQuery, setQuery } from '#lib/navigation';
	import { ViewerAccessForm } from '#lib/features/media/viewer.svelte';
	const form = untrack(
		() =>
			new ViewerAccessForm(
				useMediaLanguage(),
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

<main
	lang={form.lang.locale}
	class={[
		'mobile-page mx-auto w-full min-w-0 px-3 py-5 wrap-anywhere sm:px-5 sm:py-8',
		form.viewer ? 'max-w-4xl' : 'max-w-lg',
	]}
>
	<div
		class={[
			'mobile-panel max-md:p-4 grid min-w-0 grid-cols-1 gap-3 [&_button]:min-h-11 [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal',
			!form.viewer && 'rounded-(--detail-radius) border bg-card p-4 sm:p-5',
		]}
	>
		<header class="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
			<h1 class="flex min-w-0 items-start gap-2 text-xl font-semibold max-md:flex-[1_1_9rem]">
				<LibraryBig aria-hidden="true" class="mt-1 size-5 text-muted-foreground shrink-0" />
				{t(form.scope === 'spitex' ? 'ui.ws.media_viewer.training' : 'ui.ws.media_viewer.exercises')}
			</h1>
			<MediaLanguage />
		</header>
		{#if form.error && !form.invalidCode}<p role="alert" class="text-destructive">{form.error}</p>{/if}
		{#if form.viewer}
			<p role="status" class="flex items-center gap-2 text-sm text-muted-foreground">
				<CircleCheck class="size-4 text-success" aria-hidden="true" />{t('ui.ws.media_viewer.active')}
			</p>
			<PersonalPrograms viewer={form.viewer} repo={form.repo} lang={form.lang} />
			{#if routeQuery(page.url).get('return') === 'offers'}<Button
					href={href(publicRoutes.mediaCatalogOffers(form.viewer.tenantId, form.viewer.scope))}
				>
					{t('ui.ws.videos.offers')}
				</Button>{/if}
			{#if form.viewer.showOrders}
				<Button variant="outline" href={href(publicRoutes.mediaOrders(form.viewer.tenantId, form.viewer.scope))}>
					{t('ui.ws.media_orders.title')}
				</Button>
			{/if}
			<Button variant="outline" disabled={form.busy} onclick={() => form.logout()}>
				<LogOut aria-hidden="true" />
				{t('ui.ws.media_viewer.signout')}
			</Button>
		{:else if form.ready}
			{#if form.scope === 'physio'}
				<form
					class="grid min-w-0 grid-cols-1 gap-3 text-sm [&_input]:min-h-11"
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
							aria-invalid={form.invalidCode}
							aria-describedby={form.invalidCode ? 'viewer-code-error' : undefined}
							oninput={() => form.correctCode()}
							class="text-center text-lg tracking-[.3em]"
							type="text"
							inputmode="numeric"
							autocomplete="one-time-code"
							pattern={'[0-9]{6}'}
							maxlength={6}
							bind:value={form.code}
							required
						/>
						{#if form.invalidCode}
							<p id="viewer-code-error" class="text-destructive text-sm" role="alert">{form.error}</p>
						{/if}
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
				<a
					class="inline-flex min-h-11 items-center justify-center text-sm underline underline-offset-4"
					href={href('/login')}
					target="_blank"
					rel="noopener noreferrer"
				>
					{t('ui.ws.media_viewer.back')}
				</a>
			{/if}
		{/if}
	</div>
</main>
