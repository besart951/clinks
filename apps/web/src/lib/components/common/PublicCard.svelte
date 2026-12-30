<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import * as Card from '@clinks/ui/components/ui/card';
	import LocalePicker from '#lib/components/common/LocalePicker.svelte';

	/** The frame of a page people open from a mail without an account: invoice links, newsletter sign-up and links. */
	let {
		icon: Icon,
		title,
		description = '',
		wide = false,
		children,
	}: { icon: Component; title: string; description?: string; wide?: boolean; children: Snippet } = $props();
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="mobile-page bg-background grid min-h-dvh grid-cols-1 place-items-center px-3 py-6 sm:px-5">
	<div class="min-w-0 w-full space-y-3 {wide ? 'max-w-3xl' : 'max-w-md'}">
		<Card.Root class="mobile-panel ring-border max-md:ring-0 wrap-anywhere rounded-(--detail-radius)">
			<Card.Header class="border-b gap-2">
				<Card.Title>
					<h1 class="flex items-start gap-2 text-lg font-semibold leading-6">
						<Icon
							class="mt-0.5 size-5 shrink-0 text-muted-foreground max-md:text-primary max-md:size-6"
							aria-hidden="true"
						/><span class="min-w-0">
							{title}
						</span>
					</h1>
				</Card.Title>
				{#if description}<Card.Description>{description}</Card.Description>{/if}
			</Card.Header>
			<Card.Content class="space-y-4">{@render children()}</Card.Content>
		</Card.Root>
		<div class="flex justify-center"><LocalePicker look="code" /></div>
	</div>
</main>
