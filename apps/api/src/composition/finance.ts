import { reconcileSubscription } from '../services/billing/subscription-events.ts';
import { openSubscription } from '../services/billing/subscriptions.ts';
import type { Services } from '../services/context.ts';
import { BankImportService } from '../services/finance/bank-imports.ts';
import type { InvoiceArchiver } from '../services/finance/invoice-archive.ts';
import { invoiceQueries } from '../services/finance/invoice-queries.ts';
import { invoiceDelivery } from '../services/finance/invoice-delivery.ts';
import { invoiceCommands } from '../services/finance/invoices.ts';
import { InvoiceLinks } from '../services/finance/invoice-links.ts';

export function financeServices(services: Services, archive: InvoiceArchiver) {
	return {
		billing: { open: openSubscription.bind(null, services), webhook: reconcileSubscription.bind(null, services) },
		invoices: { ...invoiceQueries(services), ...invoiceCommands(services, archive, invoiceDelivery(services)) },
		invoiceLinks: new InvoiceLinks(services),
		bankImports: new BankImportService(services),
	};
}
