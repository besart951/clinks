import { failOnCspViolations } from './csp-guard.ts';
import { navigationTests } from './mobile/navigation.ts';
import { calendarTests } from './mobile/calendar.ts';
import { spitexPlanTests } from './mobile/spitex-plan.ts';
import { touchFormsTests } from './mobile/touch-forms.ts';
import { contactsTests } from './mobile/contacts.ts';
import { documentsTasksTests } from './mobile/documents-tasks.ts';
import { mailTests } from './mobile/mail.ts';

// Phones and touch screens: layout, navigation and target sizes.
failOnCspViolations();

navigationTests();
calendarTests();
spitexPlanTests();
touchFormsTests();
contactsTests();
documentsTasksTests();
mailTests();
