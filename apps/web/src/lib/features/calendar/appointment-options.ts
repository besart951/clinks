import {
	appointmentKinds,
	physioServices,
	spitexServices,
	type AppointmentKind,
	type PhysioService,
	type SpitexService,
} from '@clinks/domain/appointments';
import type { ModuleKey } from '@clinks/domain/modules';

const visits = {
	meeting: null,
	physio: { module: 'physio', services: physioServices },
	spitex: { module: 'spitex', services: spitexServices },
	other: null,
} satisfies Record<AppointmentKind, { module: ModuleKey; services: readonly (PhysioService | SpitexService)[] } | null>;

type Translate = (key: string) => string;

export function appointmentKindOptions(session: { hasModule(module: ModuleKey): boolean }, t: Translate) {
	return appointmentKinds
		.filter((kind) => visits[kind] === null || session.hasModule(visits[kind].module))
		.map((kind) => ({ value: kind, label: t(`ui.ws.calendar.kind_${kind}`) }));
}

export function appointmentServiceOptions(kind: AppointmentKind, t: Translate) {
	return (visits[kind]?.services ?? []).map((service) => ({
		value: service,
		label: t(`ui.ws.${kind}.service.${service}`),
	}));
}
