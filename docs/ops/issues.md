# Issues: von der Idee bis zum Merge

Arbeit wird in GitHub-Issues geplant. Ein Issue beschreibt ein Ergebnis, das ein einzelner PR liefern kann.

## Aufbau

| Ebene     | Wofür                                                                                                            | Erkennbar an                        |
| --------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Vorhaben  | Ein grösseres Ziel, z. B. «UX/UI-Audit umsetzen» (#339). Die Phasen sind als Sub-Issues verknüpft.               | Label `epic`, kein Meilenstein      |
| Phase     | Ein Abschnitt mit eigener Reihenfolge, z. B. «Phase 1 · Gemeinsame Bausteine». Massnahmen hängen als Sub-Issues. | Label `epic`, Meilenstein der Phase |
| Massnahme | Ein PR-grosses Ergebnis mit Ziel, Befund, Umsetzung und Akzeptanzkriterien.                                      | nummeriert («1.2 · …»), Meilenstein |
| Entscheid | Eine Frage an Besi, ohne die nicht gebaut wird.                                                                  | Label `entscheid`                   |
| Fehler    | Etwas funktioniert nicht wie vorgesehen.                                                                         | Label `bug`                         |

Meilensteine geben die Reihenfolge der Phasen vor (UX 0 vor UX 1 usw.). Abhängigkeiten zwischen Issues stehen als «Blocked by» unter **Relationships**. Ein Issue mit offenem Blocker wird nicht begonnen.

Labels:

- `modul:*` entspricht dem e2e-Tag (`modul:spitex` ↔ `@spitex`).
- `baustein` steht für gemeinsame Komponenten in `packages/ui` oder der Domain.
- `rollen` steht für Rechte und Read-only.
- `mobil` markiert Arbeit, die vor allem die Handy-Ansicht betrifft.

## Ablauf

1. **Erfassen** – mit der passenden Vorlage (Massnahme, Fehler oder Entscheid). Eine Massnahme gehört als Sub-Issue zu einer Phase und erhält deren Meilenstein.
2. **Nächstes Issue wählen** – das offene Issue im niedrigsten Meilenstein ohne offene Blocker. Wenn Besi eine andere Reihenfolge vorgibt, gilt diese. Ein Entscheid kommt vor allem, was er blockiert.
3. **Branch** – von `main`, benannt nach Issue-Nummer und Thema, z. B. `ux/356-filterbar`.
4. **Umsetzen** – gemäss [AGENTS.md › Workflow](../../AGENTS.md#workflow). Bei UI-Arbeit:
   - Vorher die `modern-web-guidance` durchsuchen.
   - Am Ende `pnpm verify` und die betroffenen e2e-Tags ausführen.
   - Eine neue Seite oder einen Hauptdialog in `layout-guard.spec.ts` aufnehmen.
5. **PR** – die Beschreibung enthält Folgendes:
   - `Closes #<Nummer>`
   - die erfüllten Akzeptanzkriterien
   - den Abschnitt «Modern Web Guidance»

   Ein Issue, das mehrere PRs braucht, nennt im Zwischen-PR `Refs #<Nummer>` und erst im letzten `Closes`.

6. **Merge** – nur mit grüner CI (Verify, Integration, Browser tests mock und API). GitHub schliesst das Issue. Die Phase schliesst, wenn alle Sub-Issues erledigt sind, das Vorhaben nach der letzten Phase.
7. **Nachführen** – ändert sich beim Bauen der Plan, wird das Issue angepasst statt im PR erklärt:
   - Ein neuer Befund wird ein neues Issue in derselben Phase.
   - Eine Massnahme, die überflüssig geworden ist, wird mit Begründung als «not planned» geschlossen.

## Sammelbranch

Für eine Reihe zusammengehöriger Issues kann Besi einen Sammelbranch vorgeben, damit main nur einmal deployt wird. Für das UX/UI-Audit (#339) ist das `ux/audit`.

- Jedes Issue bekommt trotzdem einen eigenen Branch von `ux/audit`, einen eigenen PR mit Basis `ux/audit` und eine grüne CI. Gemergt wird per Squash.
- Ein PR in einen Sammelbranch schliesst sein Issue nicht. Das Issue erhält einen Kommentar mit dem PR und das Label `umgesetzt`.
- Ob ein Blocker erledigt ist, gilt dabei für den Stand im Sammelbranch.
- Zum Schluss geht ein Sammel-PR von `ux/audit` nach `main`. Er führt alle Issues mit `Closes #…` auf, läuft durch die volle CI und wird mit einem Merge-Commit gemergt. So bleibt pro Issue ein Commit in der Historie.

## Entscheide

Ein Entscheid-Issue stellt die Frage, nennt die Optionen und blockiert die betroffenen Massnahmen. Besi antwortet als Kommentar. Danach wird das Issue geschlossen, und die blockierten Issues werden frei. Die Antwort wird, wenn nötig, in die Massnahme übernommen.

## Lokal nachsehen

```sh
gh api 'repos/besart951/clinks/issues?milestone=2&state=open&per_page=50' --jq '.[] | "#\(.number) \(.title)"'
gh api repos/besart951/clinks/issues/365/dependencies/blocked_by --jq '.[] | "#\(.number) \(.state) \(.title)"'
```
