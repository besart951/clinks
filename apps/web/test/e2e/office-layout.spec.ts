import { test } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';
import { mailTests } from './office-layout/mail.ts';
import { contractsDocumentsTests } from './office-layout/contracts-documents.ts';
import { invoicesTests } from './office-layout/invoices.ts';
import { tasksTests } from './office-layout/tasks.ts';
import { insightsTests } from './office-layout/insights.ts';
import { contactsTests } from './office-layout/contacts.ts';
import { permissionsTests } from './office-layout/permissions.ts';
import { settingsTests } from './office-layout/settings.ts';
import { calendarTests } from './office-layout/calendar.ts';
import { spitexPlanTests } from './office-layout/spitex-plan.ts';
import { navigationTests } from './office-layout/navigation.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated office demo.');
failOnCspViolations();

mailTests();
contractsDocumentsTests();
invoicesTests();
tasksTests();
insightsTests();
contactsTests();
permissionsTests();
settingsTests();
calendarTests();
spitexPlanTests();
navigationTests();
