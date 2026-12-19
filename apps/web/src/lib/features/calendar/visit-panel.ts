import { getContext, setContext } from 'svelte';
import type { Appointment } from '@clinks/domain/appointments';

const visitPanel = Symbol('visitPanel');
type OpenVisit = (visit: Appointment) => void;

/** Tasks can open the existing calendar sheet when embedded, or link to the calendar from their own page. */
export function provideVisitPanel(open: OpenVisit) {
	setContext(visitPanel, open);
}

export function useVisitPanel() {
	return getContext<OpenVisit | undefined>(visitPanel);
}
