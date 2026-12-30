import type { AppointmentStatus } from '@clinks/domain/appointments';
import type { NewsletterStatus } from '@clinks/domain/contacts';
import type { InvoiceStatus } from '@clinks/domain/invoices';
import type { CampaignStatus } from '@clinks/domain/mail';
import type { TaskPriority } from '@clinks/domain/tasks';
import type { ClientStatus } from '@clinks/domain/client-status';
import type { Tone } from '#lib/state/view-types';

/** `null`: a normal state, shown as plain text; only deviations get a badge. */
type Mark = Tone | null;

export const clientStatusTone: { [status in ClientStatus]: Tone } = {
	inquiry: 'info',
	active: 'success',
	paused: 'warning',
	hospital: 'danger',
	ended: 'neutral',
};

export const invoiceTone: { [status in InvoiceStatus]: Mark } = {
	draft: null,
	open: null,
	partially_paid: 'accent',
	paid: null,
	overdue: 'danger',
	reminded: 'warning',
	cancelled: null,
};

export const appointmentTone: { [status in AppointmentStatus]: Tone } = {
	planned: 'info',
	confirmed: 'success',
	done: 'neutral',
	cancelled: 'danger',
};

export const priorityTone: { [priority in TaskPriority]: Tone } = {
	low: 'neutral',
	medium: 'info',
	high: 'warning',
	urgent: 'danger',
};

export const campaignTone: { [status in CampaignStatus]: Tone } = {
	draft: 'neutral',
	review: 'warning',
	approved: 'accent',
	scheduled: 'info',
	sent: 'success',
};

export const newsletterTone: { [status in NewsletterStatus]: Mark } = {
	none: null,
	pending: 'warning',
	subscribed: null,
	unsubscribed: null,
};
