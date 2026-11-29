<script lang="ts">
	import { onMount } from 'svelte';
	import { MailAlerts } from '#lib/features/mail/mail-alerts.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Watches the inbox for the whole session, so new mail is announced on any page (see `MailAlerts`). */
	const workspace = useWorkspace();
	const alerts = new MailAlerts(workspace);
	onMount(() => {
		const controller = new AbortController();
		let disconnect: (() => void) | undefined;
		async function start() {
			if (workspace.sync) {
				try {
					await (await workspace.sync.database()).waitForFirstSync(controller.signal);
				} catch (error) {
					if (!controller.signal.aborted) throw error;
				}
			}
			if (!controller.signal.aborted) disconnect = alerts.resource.connect();
		}
		void workspace.run(start);
		return () => {
			controller.abort();
			disconnect?.();
		};
	});
</script>
