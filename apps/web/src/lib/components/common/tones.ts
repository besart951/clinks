import type {
	AppointmentStatus,
	CampaignStatus,
	InvoiceStatus,
	NewsletterStatus,
	TaskPriority,
} from '@clinks/domain/types';
import type { ClientStatus } from '@clinks/domain/client-status';
import type { Tone } from './StatusBadge.svelte';

export const clientStatusTone: { [status in ClientStatus]: Tone } = {
	inquiry: 'info',
	active: 'success',
	paused: 'warning',
	hospital: 'danger',
	ended: 'neutral',
};

export const invoiceTone: { [status in InvoiceStatus]: Tone } = {
	draft: 'neutral',
	open: 'info',
	partially_paid: 'accent',
	paid: 'success',
	overdue: 'danger',
	reminded: 'warning',
	cancelled: 'neutral',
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

export const newsletterTone: { [status in NewsletterStatus]: Tone } = {
	none: 'neutral',
	pending: 'warning',
	subscribed: 'success',
	unsubscribed: 'neutral',
};
