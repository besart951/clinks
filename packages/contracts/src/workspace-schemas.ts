import { maxDocumentBytes } from './documents.ts';
import { commentSchemas, notificationSchemas } from './workspace/activity.ts';
import { clinicalSchemas } from './workspace/clinical.ts';
import { documentSchemas } from './workspace/documents.ts';
import { financeSchemas } from './workspace/finance.ts';
import { mailSchemas } from './workspace/mail.ts';
import { labelSchemas, partySchemas } from './workspace/parties.ts';
import { calendarSchemas, plannerSchemas } from './workspace/planner.ts';
import { careSchemas, visitPlanSchemas } from './workspace/spitex.ts';
import { workTimeSchemas } from './workspace/time.ts';

export { maxDocumentBytes };

/** Full records persisted by the workspace repositories, including fields outside the edit forms. */
export const workspaceSchemas = {
	...partySchemas,
	...calendarSchemas,
	...documentSchemas,
	...financeSchemas,
	...plannerSchemas,
	...labelSchemas,
	...commentSchemas,
	...mailSchemas,
	...clinicalSchemas,
	...workTimeSchemas,
	...careSchemas,
	...visitPlanSchemas,
	...notificationSchemas,
};
