# Online-Buchung

## Praxis einrichten

Unter **Einstellungen → Online-Buchung** aktiviert die Praxis die Buchungsseite, wählt den öffentlichen Namen und richtet Buchungstypen, Freigabe, Vorlauf, Stornofrist und Kontakttelefon ein. Sie kann einen aktiven Physio-Vertrag mit einer erforderlichen externen Unterschrift für sofort bestätigte Termine hinterlegen. Buchungstypen bestimmen Dauer, Puffer, berechtigte Behandelnde und die maximale Serienlänge.

Das Team verwaltet Wochenstunden und Ausnahmen in der Praxisverwaltung. Mitarbeitende mit Kalender-Schreibrecht können ihre eigenen Zeiten pflegen. Beim Eintragen von Ferien zeigt die Anwendung vorhandene Termine zur Prüfung an. Automatisch berücksichtigte Kantonsfeiertage und manuell importierte Feiertage stehen im Kalender. Manuelle Anfragen warten bis zur Entscheidung der Praxis im Buchungseingang.

## Patient:innen

Der öffentliche Link startet bei `/#/book/<slug>`. Bei bekanntem Typ und Behandelnden kann die Praxis den Link mit `?type=…&staff=…` vorbelegen. Patient:innen wählen einen Einzeltermin, wiederkehrende Termine oder einen Terminkorb. Die Zeitangaben beziehen sich auf Europe/Zurich. Der erste freie Termin ist direkt aus dem Monatskalender erreichbar.

Nach Eingabe von Namen, E-Mail, Telefon und Wohnadresse folgen die Datenschutz- und Stornobestätigungen. Ein E-Mail-Code bestätigt die Adresse während der zehnminütigen Reservierung. Die Bestätigung enthält die Termine, eine Kalenderdatei und den persönlichen Verwaltungslink. Die Praxis kann zusätzlich einen Behandlungsvertrag zur Unterschrift anbieten. Über `/#/booking/manage/<token>` können Patient:innen Termine vor Ablauf der Praxisfrist verschieben oder absagen. Danach hilft die Praxis telefonisch weiter.

## Einbettung

Unter **Einstellungen → Online-Buchung → Einbettung** lässt sich das Widget vorab öffnen. Den angezeigten HTML-Code in einen HTML-Block der Praxis-Website kopieren. Die Website muss HTTPS verwenden. Der enthaltene Listener prüft Quelle und Herkunft der Nachricht und passt die iframe-Höhe an. Auf Seiten mit strikten Skriptrichtlinien kann der Listener in das eigene JavaScript übernommen werden. Mit fester Höhe ist die Buchung auch ohne Listener zugänglich.

Das Widget unter `/embed/book#<slug>` hat einen eigenständigen Vite-Build. Der Build prüft, dass weder Workspace noch Anmeldung oder PowerSync im JavaScript landen. Der Webserver erlaubt nur diesem Dokument das Einbetten. Die gewöhnlichen App-Seiten verwenden weiterhin `frame-ancestors 'none'` und `X-Frame-Options: DENY`. Der Browser ruft nur die anonymen Buchungs-Endpunkte über `/embed/api/public/booking/` auf. Der Proxy entfernt Cookies und Authorization-Header.

## Daten und Konflikte

Die öffentliche API unter `/public/booking/` lädt Stammdaten, freie Zeiten und Serienvorschläge mandantenbezogen. Die Verfügbarkeitsberechnung in `@clinks/domain/availability` verbindet Wochenregeln, Ferien, Feiertage, bestehende Termine, Reservierungen und Puffer. Der Server prüft jeden gewählten Slot beim Reservieren und Bestätigen. Datenbanksperren und Überschneidungsregeln verhindern konkurrierende Belegungen. Verfügbarkeitslisten enthalten freie Zeiten und berechtigte Behandelnde.

Erst bei bestätigter E-Mail schreibt der Server die Buchung und den Patientenkontakt. Das Matching erfolgt innerhalb desselben Mandanten. Bereits vorhandene Kontaktdaten bleiben erhalten. Abweichende Angaben werden getrennt gespeichert und können in der Praxis geprüft werden. Betreffzeilen, öffentliche Kalenderdaten und der Auftrag zur E-Mail-Zustellung sollen keine klinischen Notizen offenlegen. Praxisfremde Personen erhalten Zugriff ausschliesslich über die für sie ausgestellten Links. Die lokale Demo verwendet ausschliesslich synthetische Daten.
