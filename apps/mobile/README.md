# CLinks auf Android und iOS

Die Flutter-App verbindet sich mit der Hono-API und PowerSync. Der [Startbildschirm](../../docs/prototypes/mobile-start.png) und die [Einsatzansicht](../../docs/prototypes/mobile-visit.png) zeigen die Flutter-Widgets mit synthetischen Daten. Für Anmeldung, Mandantenwahl und ersten Abgleich braucht die App eine Verbindung. Die [HTML-Demo](../../docs/prototypes/clinks-mobile-app.html) läuft separat.

## Lokal starten

Node 26, pnpm 12.21, Docker und Flutter mit Dart ab 3.14 werden benötigt. Aus dem Projektstamm die Entwicklungsdienste starten und die Migrationen einschliesslich 0079 bis 0084 anwenden. Die Befehle für die beiden Server in eigenen Terminals laufen lassen.

```sh
pnpm dev:services
pnpm db:migrate
pnpm dev:api
VITE_API_URL=http://localhost:8787 pnpm dev
```

Ein synthetisches Konto in der Web-App anlegen, die E-Mail über Mailpit bestätigen und einen Mandanten einrichten. Für den Android-Emulator die beiden Ports vom Host erreichbar machen. Der Debug-Build erlaubt dafür HTTP. Reale Geräte mit HTTPS-Endpunkten betreiben.

```sh
node apps/mobile/tool/generate.mjs
cd apps/mobile
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=CLINKS_API=http://10.0.2.2:8787 --dart-define=CLINKS_SYNC=http://10.0.2.2:8080
flutter build apk --debug --dart-define=CLINKS_API=http://10.0.2.2:8787 --dart-define=CLINKS_SYNC=http://10.0.2.2:8080
```

Die APK liegt unter `build/app/outputs/flutter-apk/app-debug.apk`. Der Build benötigt Android API 26 oder neuer. Für ein lokales PowerSync-Integrationstestkonto `CLINKS_TEST_EMAIL` und `CLINKS_TEST_PASSWORD` in der Prozessumgebung setzen und `flutter test test/backend_test.dart` mit den vom Testrechner aus erreichbaren Endpunkten als Dart-Defines starten. Das Konto benötigt mindestens einen Kontakt. Mit `CLINKS_TEST_MULTI=1` werden zwei Mandanten mit je einem Kontakt sowie die erneute Anmeldung geprüft. Nur in einer eigens angelegten Testumgebung mit Administratorrolle und freigeschalteten Modulen zusätzlich `CLINKS_TEST_WRITES=1` setzen. Der Test legt eine Aufgabe, einen Kontakt, einen Arbeitszeitblock und eine Ausgabe an und liest die Daten in einer zweiten lokalen Datenbank zurück.

## Bedienung

- **Start** zeigt die laufende Arbeitszeit, den nächsten Termin, Tageszahlen, Schnellzugriffe und Handlungsbedarf.
- **Einsätze oder Termine** zeigt Tag und Woche mit Statusfilter. In einem Einsatz lassen sich Anfahrt und Telefon starten, Vitalwerte inklusive SpO₂ erfassen und Medikamente lesen. Eine Leistung aus der zum Einsatztag gültigen Verordnung wählen oder eine zusätzliche Leistung mit KLV-Kategorie erfassen. Beim Abgleich prüft die API die Zuordnung erneut. Planungspersonal kann unbesetzte Einsätze online übernehmen. Eine vorhandene Springer-Reihenfolge bleibt verbindlich.
- **Zeit** bietet Stempeluhr, Pause, Tagesblöcke, Wochenübersicht und Abgabe. **Kontakte** bietet Suche und Rollenfilter. Die sichtbaren Funktionen hängen von den Modulen, der Zuweisung und den Berechtigungen ab.
- **Mehr** enthält Aufgaben, Teamchat, Scanner, Sprachnotizen, Mitteilungen, Sicherheit, Abgleich und Mandantenwahl. Im Chat werden pro Unterhaltung 100 Nachrichten je Seite angezeigt. Mit **Ältere Nachrichten** blättert man zurück, mit **Neueste Nachrichten** kehrt man zum aktuellen Stand zurück. Einsatzübergaben werden über den jeweiligen Einsatz geöffnet. Der Chat benötigt eine Verbindung.
- Das Scannen von Dokumenten und Belegen erzeugt ein PDF bis 1 MB. Eine vCard kann als Person übernommen werden. Bei Schweizer QR-Rechnungen die erkannten Werte kontrollieren. Ein bestätigter CHF-Betrag wird als offene Ausgabe erfasst. EUR bleibt zur Ansicht. Die App löst keine Zahlung aus.

## Kopplung und Wiederherstellung

1. Dasselbe Konto am Computer und auf dem Mobilgerät anmelden. Falls der Mandant bereits einen zweiten Faktor verlangt, ist die Geräteverwaltung schon vor der Mandantenwahl erreichbar.
2. Im Web unter Profil oder in der Zwei-Faktor-Einrichtung die Kopplung mit dem Passwort starten. Bei vorhandenem Faktor zusätzlich einen Authenticator- oder Notfallcode eingeben.
3. Auf dem Mobilgerät **Sicherheit** öffnen, den QR-Code innerhalb von zwei Minuten scannen und die Schlüsselerstellung biometrisch bestätigen. Die einmalig angezeigten Notfallcodes getrennt vom Gerät aufbewahren. Die Kopplung innerhalb von fünf Minuten auf dem Handy abschliessen. Erst die Bestätigung aktiviert das Gerät. Bei unterbrochener Bestätigung die Sicherheit erneut öffnen und den Vorgang fortsetzen. Falls der Scan noch nicht bestätigt wurde und die Codes nicht mehr sichtbar sind, einen neuen QR-Code anfordern.
4. Bei der nächsten Web-Anmeldung die angezeigten beiden Ziffern auf dem gekoppelten Gerät eingeben und die Freigabe signieren. Nach 90 Sekunden oder drei falschen Eingaben verfällt die Anfrage. Unbekannte Anfragen ablehnen.
5. Die Kopplung gilt für die angemeldete Gerätesitzung. Bei Geräteverlust die Sitzung widerrufen und einen anderen Faktor oder einen unbenutzten Notfallcode zur Anmeldung verwenden. Vor dem Abmelden des letzten Geräts sicherstellen, dass ein Ersatz verfügbar ist.

## Aufbau und Prüfung

Die Ansichten delegieren Aktionen an fachliche Repositories in `lib/data`. `WorkspaceModel` liest über `WorkspaceReader`. Jede Tabellenabfrage hat einen eigenen Stream. Die Akte abonniert Vitalwerte, Medikamente, Berichte und Leistungen gezielt pro Person und gegebenenfalls Einsatz. `lib/domain` enthält die fachlichen Regeln für Sollzeit und Kopplung. Das Chatmodell hält die ID eines unbestätigten Entwurfs bis zur erfolgreichen Übertragung. `MobileBackend` koordiniert die Sitzung und erhält austauschbare Adapter für HTTP, verschlüsselte Datenbanken und Geräteschlüssel.

`pnpm verify` prüft die Abhängigkeiten zwischen den mobilen Schichten, Importzyklen und die aus OpenAPI und der Zeitdomäne generierten Dateien. Die API-Integrationstests prüfen die Serverregeln. Im Flutter-Projekt führt `flutter test` zusätzlich die Offline-, Widget- und Fehlerszenarien aus. Für die neuen Kopplungen die API und die App zusammen aktualisieren.

## Offline und Sprache

Der Gerätespeicher schützt die Sitzung und den Schlüssel der verschlüsselten SQLite-Datenbank. Die lokale Datenbank ist nach Konto, Mandant, Mitgliedschaft und Rechten getrennt. Die App sperrt nach fünf Minuten Inaktivität oder einer Minute im Hintergrund. Nach spätestens 24 Stunden ohne erfolgreiche Prüfung ist eine Online-Prüfung nötig. Bei der Rückkehr ins Netz prüft die App die Mitgliedschaft erneut. Widerrufe lassen sich auf einem vollständig getrennten Gerät erst bei Wiederverbindung feststellen.

Zum Entsperren und zum Wiederöffnen einer gespeicherten Sitzung ist eine Bildschirmsperre auf dem Gerät nötig. Wer die Gerätebestätigung abbricht, kann sie beim nächsten Öffnen erneut versuchen. Eine abgelaufene Offline-Berechtigung erfordert eine Verbindung zum Server.

Offene Änderungen und Aktenzugriffe bleiben über einen Neustart hinweg erhalten. Unter **Mehr → Abgleich** können abgelehnte Änderungen erneut gesendet oder nach Bestätigung verworfen werden. Ausstehende Aktenzugriffe können nicht verworfen werden. Offene Vorgänge blockieren den Mandantenwechsel und die Abmeldung.

Das Sprachmodell Whisper Base INT8 läuft über sherpa-onnx mit deutscher Spracherkennung. Für Korrekturvorschläge kann zusätzlich Gemma 4 E2B über LiteRT-LM geladen werden. Beide Downloads sind freiwillig und werden gegen feste SHA-256-Prüfsummen geprüft. Ein Aufnahmeabschnitt dauert maximal 28 Sekunden. Die App verarbeitet PCM im Arbeitsspeicher. Vor dem Speichern den Text kontrollieren. Geänderte Wörter und Zahlen erfordern manuelle Bearbeitung. Bestätigte Einträge werden gemäss ihrem Ziel synchronisiert. Die Sprachmodelle können wieder entfernt werden.

## Optionale Push-Mitteilungen

Ohne Anbieter-Konfiguration bleiben Anfragen bei geöffneter App abrufbar. Für Push die private API-Variable `FCM_SERVICE_ACCOUNT` mit dem JSON-Dienstkonto des Firebase-Projekts belegen. Den Schlüssel nur beim Server hinterlegen. Der Dienst verschlüsselt Geräte-Tokens mit dem bestehenden Speicherschlüssel. Die Warteschlange enthält Verweise und Ablaufzeiten. Der Versand verwendet allgemeine Texte ohne Patientendaten, Chat-Inhalte, Anmeldezahl oder Freigabelink. Pro Gerätesitzung lassen sich Hinweise für Anmeldungen und Aktivitäten getrennt schalten. Einsatzübergaben lösen keine Sammelmeldung aus.

- Unter Android die Build-Umgebung mit `CLINKS_FIREBASE_APP_ID`, `CLINKS_FIREBASE_API_KEY`, `CLINKS_FIREBASE_SENDER_ID` und `CLINKS_FIREBASE_PROJECT_ID` für `ch.clinks.clinks_mobile` konfigurieren.
- Unter iOS das passende `GoogleService-Info.plist` lokal dem Runner-Target zuordnen, Push Notifications mit dem signierten Provisioning-Profil aktivieren und den APNs-Schlüssel beim Anbieter hinterlegen. Die Berechtigungen für Kamera, Mikrofon und Face ID stehen in `Runner/Info.plist`. Für LiteRT-LM die iOS-Frameworks der fixierten Plugin-Version mit dem mitgelieferten `scripts/build_ios_frameworks.sh` auf macOS vorbereiten.
- Details zur Einrichtung stehen in den Anleitungen für [Flutter und Firebase Messaging](https://firebase.google.com/docs/cloud-messaging/flutter/client) und [FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api).

## Vor dem Pilotbetrieb

- [ ] Kamera, PDF, biometrische Schlüsselerstellung, Freigabe, Widerruf und Push mit signiertem iOS-Build und auf physischen Android-Geräten abnehmen.
- [x] Zwei Mandanten mit synthetischen Kontaktdaten über echte API, PostgreSQL und PowerSync im Flutter-Testprozess synchronisieren und Änderungen in einer frischen lokalen Datenbank prüfen.
- [ ] Netzwechsel und rollenbedingten Entzug während eines Einsatzes auf den Zielgeräten prüfen.
- [ ] Diktate mit echten Sprachproben auf den Zielgeräten beurteilen, einschliesslich Schweizer Dialekten, Verneinungen, Namen und Zahlen. Speicherbedarf, Laufzeit und Verhalten ohne Netz dokumentieren.
- [ ] Externe Sicherheitsprüfung, Datenschutzprüfung, Betriebsfreigabe und Pilot durchführen. Bis dahin synthetische Daten verwenden.
