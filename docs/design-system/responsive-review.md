# Responsive UI review

## Automatic layout guard

`apps/web/test/e2e/layout-guard.spec.ts` signs in with the demo roles (admin, Spitex office, care staff), opens every page, a record of each list and the main «Neu» dialogs at 390 × 844 and 1440 × 900, and fails when:

- the page is wider than the viewport, or
- an element reaches past the viewport or is cut off by an ancestor with `overflow: hidden`.

Content inside a region that scrolls on its own, text that ends in an ellipsis, moved (`transform`) and fixed elements are not counted. Each case carries `@layout` and its module's tag, so a pull request runs the guard for the modules it touches and the nightly run checks all of them. A new page or main dialog gets a step in the guard. When the guard fails, make the wide element fit — shrinkable grid tracks, wrapping rows, a scrolling region for a table — and never hide the overflow on `html`, `body` or a parent.

## UX rules from the audit

- Badges mark deviations only. A normal state, an active record or a fact is plain text.
- One primary action per view. Secondary actions go in the ⋯ menu.
- Help text sits behind a toggletip, not permanently under the field. Whatever appears on hover is also reachable by tap and keyboard.
- Read-only values are text. A field the role cannot change has no input and no edit icon.
- Lists, calendar and visit blocks show the person's name first, then the service or code.
- On a phone a table becomes card rows, or scrolls in its own labelled region (`role="region"`, `tabindex="0"`).
- Empty optional sections stay collapsed until «Feld hinzufügen» opens them.
- Use the shared building blocks before a custom layout.
- One saving model. A single value saves on its own: an in-place field (`AttributeList`, `InlineField`) on Enter or
  blur, a switch or a choice as soon as it changes, each with a short confirmation (toast with «Rückgängig» where it
  can be undone). Only a group whose values make sense together gets a button: a password change, a reminder level, a
  point value with its canton and date, the duration limits of a library. No page-wide or card-wide «Speichern» for
  values that stand on their own.
- The head of a page is one line: title, «i» (description and help), a context switch, then the actions on the
  right. Views of the same data are a segmented switch in that head; on a phone it spans the width below.
- Coloured chips are tinted with a filled dot when pressed and show a hollow ring when not; counts and badges are
  tinted, never white on a solid colour.
- Views of the same data are tabs on the page (the calendar's Kalender · Team); other content is a section link
  (`SectionNav`) or its own navigation entry. A view that changes the address is selected by activation, not on
  focus. The period (Tag · Woche · Monat) is a second switch beside the views, not more tabs. Filters stay visible as
  chips; a workspace's industry is not a mode to switch, it comes from the workspace.

## Phone layout

Below 48rem the workspace and public pages share a canvas, card surfaces and side gutters.
Use `mobile-page` for a guest page, `mobile-panel` for its sections and `mobile-segments` for a view switch.

- Use `RecordBack` for a record's link to its list. The phone header also holds search and the record
  menu. Check that the navigation drawer opens from the menu and that closing it returns focus.
- Keep the name and record type beside the initials in `DetailHeader`. Place the primary action below
  them. In a card, show one field per row, label above value, with the edit control on the right.
- In Physio and Spitex, check the insurance section with a long insurer name at 320 px and 125% text.
  The name can move below the title. Keep both readable and the toggle visible and operable.
- Use `--mobile-nav-height` to position a sticky action bar. Check the bottom buttons with larger
  type, translated labels and the keyboard open. The navigation can grow when labels wrap.
  Change the bottom safe area without resizing the viewport. The controls must stay above the
  navigation, and notifications must clear both bars.
- Test all three states of the update notice. A failed download must leave the page usable. Retry
  must keep the user's place and allow reloading once the update is ready.

## Manual review

Open the changed flow from the same entry point a user takes. A profile page can fit on a phone while its open mail chooser extends off screen.

- Test a populated workspace with realistic long names, email addresses and translated option labels. Exercise overlays, expanded menus, sheets and validation states touched by the change.
- Compare a desktop viewport (e.g. 1440 × 900) with a phone (390 × 844). For multi-line choices also try 320 px wide. For long forms or dialogs try landscape (844 × 390). Wait for data and resize transitions before measuring.
- Keep option labels and supporting text inside their buttons. Allow grid tracks and flex children to shrink and text to wrap. Keep labels, icons, adjacent rows and the close control clear of one another.
- On narrow forms, read the complete day, month, year and time in the native inputs. Check that neighbouring tap targets can be activated independently.
- When a desktop table becomes a mobile list, open the same record and verify that its actions and attachments are reachable in both views.
- Keep the page within the viewport. Wide boards and tables may scroll in their own region. Tall dialogs must fit the current viewport, scroll internally and allow the last action and dismissal to be reached by touch and keyboard.
- Test the failing state with Playwright. Measure the control against its dialog as well as the dialog against the viewport. Visibility alone can pass while part of a control is clipped. Check both opening and returning to the calling screen.
- Include desktop and phone evidence for the affected state in the review. Use synthetic fixtures for shared screenshots and CI artifacts. Keep screenshots containing live tenant data local. Group findings with the same cause in one pull request and list the entry points and sizes verified.

## Optional fields and related records

- Open a new record, a populated record and a read-only record. Show required fields, existing values and validation errors on entry. Offer empty optional inputs through “Feld hinzufügen” and keep related inputs, such as the parts of an address, together.
- For a list of records, show the existing rows and a named action such as “Beziehung hinzufügen”. Open one editor when requested. Check that adding, cancelling and saving are keyboard accessible, and that focus returns to a useful control.
- Verify that revealing or dismissing an empty input preserves saved values. On a phone, open the menu and its longest option, then reach the field, its error and the save action.

## Reproduzierbarer Dialogvergleich

`visual-contrast.spec.ts` öffnet die Kontakterfassung mit einer ungültigen PLZ im Demo-Arbeitsbereich. Bei 390 und 1440 px in beiden Themes prüft der Test den Fehlerfokus und den Textkontrast von Beschriftung, Fehlermeldung und Speichern. Die Prüfung gilt für deckende sRGB-Farben auf einfarbigen Flächen. Der normale Testlauf hängt die Bilder als Testanhänge an. Die bestehende Ladeprüfung in `mobile.spec.ts` prüft die verzögerte Anzeige bei langsamen Antworten.

Für den Pixelvergleich unter Linux mit dem im Projekt fixierten Playwright-Chromium in `apps/web` ausführen.

```sh
CLINKS_VISUAL=1 PLAYWRIGHT_CHANNEL=chromium pnpm exec playwright test visual-contrast.spec.ts
```

Gleiche Browser-, Schrift- und Betriebssystemversionen verwenden. Die Grenze beträgt 0,1 Prozent abweichende Pixel. Referenzbilder nur bei einer beabsichtigten Änderung mit `--update-snapshots` neu erstellen und die Unterschiede im PR prüfen.
