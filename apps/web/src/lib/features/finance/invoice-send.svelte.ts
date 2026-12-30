import type { InvoiceId } from '@clinks/domain/ids';
import type { DeliveryMethod, Invoice, InvoiceSend } from '@clinks/domain/invoices';
import { defaultDelivery } from '@clinks/domain/invoicing';
import type { Contactable } from '@clinks/domain/party-contactable';
import type { CalendarDate, Rappen } from '@clinks/domain/records';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type InvoiceSendContext = Pick<Workspace, 'changes' | 'run'> & {
	readonly invoiceDelivery: Pick<Workspace['invoiceDelivery'], 'demoLink' | 'remind' | 'send' | 'sends'>;
	readonly session: Pick<Workspace['session'], 'tenant' | 'user'>;
};

/** What a reminder will charge and ask for, shown before it is sent. */
export interface ReminderPreview {
	level: number;
	fee: Rappen;
	dueDate: CalendarDate;
}

/** «Senden» and «Mahnen» on an issued invoice, and its send log. */
export class InvoiceSendModel {
	open = $state(false);
	/** The reminder the dialog sends; null when it sends the invoice itself. */
	reminder = $state<ReminderPreview | null>(null);
	to = $state('');
	method = $state<DeliveryMethod>('link');
	zip = $state('');
	busy = $state(false);
	readonly history: Resource<InvoiceSend[]>;
	#pollGeneration = 0;
	readonly #workspace: InvoiceSendContext;

	constructor(workspace: InvoiceSendContext, invoiceId: InvoiceId) {
		this.#workspace = workspace;
		this.history = new Resource(workspace.changes, ['invoiceSends'], () => workspace.invoiceDelivery.sends(invoiceId));
	}

	/** A link opens only with the postcode, so it cannot go to a contact without one. */
	get blocked() {
		return this.method === 'link' && this.zip.trim() === '';
	}

	get replyTo() {
		const tenant = this.#workspace.session.tenant;
		return tenant?.invoiceSettings.replyTo || this.#workspace.session.user?.email || '';
	}

	connect() {
		const disconnect = this.history.connect();
		return () => {
			this.#pollGeneration++;
			disconnect();
		};
	}

	/** The outbox sends within seconds; check queued deliveries while the log is on screen. */
	async #follow() {
		const generation = ++this.#pollGeneration;
		for (let round = 0; round < 10 && this.history.data?.some((send) => send.delivery === 'queued'); round++) {
			await new Promise((resolve) => setTimeout(resolve, 3000));
			if (generation !== this.#pollGeneration) return;
			await this.history.reload(true);
		}
	}

	show(recipient: Contactable | null, reminder: ReminderPreview | null = null) {
		this.reminder = reminder;
		const tenant = this.#workspace.session.tenant;
		this.to = recipient?.email ?? '';
		this.zip = recipient?.address?.zip ?? '';
		this.method = tenant ? defaultDelivery(tenant.invoiceSettings, tenant) : 'link';
		this.open = true;
	}

	async submit(invoice: Invoice) {
		if (this.blocked || this.busy) return;
		this.busy = true;
		const generation = this.#pollGeneration;
		try {
			const to = this.to.trim();
			const input = { to, method: this.method };
			const delivery = this.#workspace.invoiceDelivery;
			const reminder = this.reminder;
			const sent = await this.#workspace.run(
				() => (reminder ? delivery.remind(invoice.id, input) : delivery.send(invoice.id, input)),
				reminder
					? {
							success: 'ui.ws.invoice.reminder_sent_to',
							successParams: { level: reminder.level, number: invoice.number, to },
						}
					: { success: 'ui.ws.invoice.sent', successParams: { number: invoice.number, to } },
			);
			if (!sent) return;
			this.open = false;
			if (generation !== this.#pollGeneration) return;
			this.history.patch((entries) => [sent, ...entries.filter((entry) => entry.id !== sent.id)]);
			await this.history.reload(true);
			if (generation === this.#pollGeneration) void this.#follow();
		} finally {
			this.busy = false;
		}
	}

	demoLink(send: InvoiceSend) {
		return this.#workspace.invoiceDelivery.demoLink(send);
	}
}
