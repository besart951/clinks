# CLinks – Build plan

Source of truth for the phases 0–7 and their gates. A PR ticks a box here only when it closes a phase gate or one of
its sub-items. Finished issues are recorded by the closed issue and its PR, not by a new line in this file; the list
of items below this paragraph is kept as history and no longer grows. Original planning doc (22.11.2026, not maintained):
[CLinks – Startplan](https://claude.ai/artifact/KW3EbQXgVVeDmgv4ghtyeH).

- [x] Architektur · Zugriffsregeln und Dienstwochen für Spitex teilen, belegte Zeiten mit der Online-Buchung abgleichen und Beispielvideos in der Linux-Desktop-App offline abspielen.
- [x] Architektur · Videokatalog und Trainingszugriff trennen, PDF-Grundlagen teilen und in Flutter lokale Datenquellen, Vitalwerte und die Sitzungswiederherstellung absichern.
- [x] Architektur · Vorgänge für Geräte, Unterschriften und persönliche Übungspläne an die aktive Sitzung binden. In Flutter die Push-Anmeldung pro Konto ordnen und in Web-App und UI-Kit die Komponentengrenzen ohne Ausnahmen prüfen.
- [x] Architektur · Zugriff auf den aktiven Mandanten beim Abgleich und beim Wechsel absichern. Buchung, Belege, Vorlagen und Mail zwischen Fachregeln, Anwendungsdiensten und Adaptern aufteilen und mit Tests für konkurrierende Änderungen prüfen.
- [x] [Architektur](architecture.md) · Fachregeln und Schnittstellen für Web, API, Zusammenarbeit und Flutter nach Domänen trennen. Importgrenzen und die gemeinsame Schemaerzeugung in der CI prüfen.
- [x] Architektur · Sync-Schreibregeln, Zeiterfassung und Demo-Kontodienste aufteilen und Importzyklen in den TypeScript-Quellen der Apps und Pakete prüfen.
- [x] Mobile Web-App · Markieren, Sortieren und Öffnen getrennt bedienen, Menü und Name nebeneinander anzeigen und benachbarte Schalter sowie persönliche Übungspläne mit Touch und Tastatur erreichen. [#875](https://github.com/besart951/clinks/issues/875)
- [x] Rechnungen · Fallangaben bei beiden Auswahlreihenfolgen zeigen, einen Empfängerwechsel bestätigen und die Zuordnung von Verordnung und Terminen beim Speichern prüfen. [#872](https://github.com/besart951/clinks/issues/872)
- [x] Rechnungen · Beim Öffnen den Tarifkatalog abwarten, den Abruf bei Bedarf wiederholen und eingegebene Beträge beim Abgleich behalten. [#871](https://github.com/besart951/clinks/issues/871)
- [x] Videothek · Meldungen bleiben beim Bearbeiten einer Übung über der Veröffentlichungsleiste, auch beim Drehen des Handys. [#870](https://github.com/besart951/clinks/issues/870)
- [x] Mobile App · Lesbare Navigation und einheitliche Karten, Felder und Aktionen bei grosser Schrift. Offene Akten folgen dem Farbmodus. Der Chat bleibt im Querformat und während des Abgleichs mit Tastatur bedienbar. Beim Wechsel zwischen Medikation und Berichten wartet jede Ansicht auf ihre eigenen Daten. [#865](https://github.com/besart951/clinks/issues/865)
- [x] Mobile Web-App · Akten mit Rückweg, Hauptaktion und einzelnen Feldzeilen in Karten. Navigation mit bis zu fünf Zielen, Update-Hinweis und durchgängige Abstände auf internen und öffentlichen Seiten. [#863](https://github.com/besart951/clinks/issues/863)
- [x] Web-App · «Neu laden» erst nach dem Download der Offline-Version anbieten. Bei einem Fehler bleibt die Seite mit einer Wiederholungsmöglichkeit offen. [#859](https://github.com/besart951/clinks/issues/859)
- [x] Überwachung meldet ausgefallene oder umgeleitete Dienste sowie fehlende, veraltete und zukünftige Sicherungszeitpunkte. [#837](https://github.com/besart951/clinks/issues/837)
- [x] Online-Buchung · Ferien, Kalenderkonflikt und Erinnerung im Integrationstest auf getrennten Tagen prüfen. [#831](https://github.com/besart951/clinks/issues/831)
- [x] Online-Buchung · Im Browsertest den gespeicherten Feiertag von der Vorschau unterscheiden und die Speichermeldung vor der Freigabe schliessen. [#855](https://github.com/besart951/clinks/issues/855)
- [x] Kalender · Beim Wiederöffnen im Browsertest zuerst das sichtbare Dashboard und dann die gemerkte Monatsansicht prüfen. [#841](https://github.com/besart951/clinks/issues/841)
- [x] Lokale Berichte, Browseraufzeichnungen und Anhänge im Hauptverzeichnis von Git und den Quellcodeprüfungen ausnehmen. [#851](https://github.com/besart951/clinks/issues/851)
- [x] Zeiterfassung · Ferienplan mit anteiligem Anspruch, Anträgen, Bewilligung, Teamkalender und Excel-Export. [#778](https://github.com/besart951/clinks/issues/778)
- [x] Spitex · Wöchentliche Behandlungstermine gemeinsam ab einem Datum planen, mit optionalem Ende, Vorschau und Schutz zugewiesener Einsätze. [#817](https://github.com/besart951/clinks/issues/817)
- [x] Spitex · Einsatzvorschau beim Ziehen, zuverlässige Zuweisung bei Verbindungsfehlern, Wochenplan für flexible Einsätze und lesbare Tagesplanung auf Desktop und Handy. [#815](https://github.com/besart951/clinks/issues/815)
- [x] Spitex · «Nur dieser Einsatz» im Wochenplan bearbeiten und Termine im hellen und dunklen Kalenderraster klar abgrenzen. [#813](https://github.com/besart951/clinks/issues/813)
- [x] Spitex · Wochenplan am Einsatz bearbeiten, Tagesstand pro Person sehen und einzelne Einsätze wiederkehrend zuweisen. [#811](https://github.com/besart951/clinks/issues/811)
- [x] Physio-Videothek 9/9 · Bestehende Daten und beide Oberflächen prüfen. [#797](https://github.com/besart951/clinks/issues/797)
- [x] Physio-Videothek 8/9 · Persönliche Übungspläne gezielt aktualisieren. [#796](https://github.com/besart951/clinks/issues/796)
- [x] Physio-Videothek 7/9 · Praxis-Abo für neue Trainings aktualisieren. [#795](https://github.com/besart951/clinks/issues/795)
- [x] Physio-Videothek 6/9 · Die Fassung für die ganze Trainingseinheit festhalten. [#794](https://github.com/besart951/clinks/issues/794)
- [x] Physio-Videothek 5/9 · Eine vollständige Fassung manuell freigeben. [#793](https://github.com/besart951/clinks/issues/793)
- [x] Physio-Videothek 4/9 · Uploads an die Zielplaylist binden. [#792](https://github.com/besart951/clinks/issues/792)
- [x] Physio-Videothek 3/9 · Drei Spalten und eine eigene Handyansicht aufbauen. [#791](https://github.com/besart951/clinks/issues/791)
- [x] Physio-Videothek 2/9 · Entwürfe beim Wechsel erhalten. [#790](https://github.com/besart951/clinks/issues/790)
- [x] Physio-Videothek 1/9 · Übungen pro Playlist speichern. [#789](https://github.com/besart951/clinks/issues/789)
- [x] Produktionsaudit · HTML-Parser der Mailverarbeitung mit domutils 4.1.1. [#800](https://github.com/besart951/clinks/issues/800)
- [x] Videothek · Playlists in zwei Schritten, Entwurf beim Tabwechsel, direkt bearbeitbare Karten, Körperregionen und vier Textsprachen pro Fassung. [#787](https://github.com/besart951/clinks/issues/787)
- [x] Physio · Videothek mit Playlist-Karten, Titelbildern, geschützter Vorschau, Einstellungen und Zuweisung direkt am Inhalt. [#785](https://github.com/besart951/clinks/issues/785)
- [x] Kompakte Kontaktdetails mit aufklappbaren Karten, direkter Bearbeitung, Kopieren und rollenabhängiger Versicherung. [#574](https://github.com/besart951/clinks/issues/574)
- [x] Kontakte, Spitex und Physio · Telefon, Mobilnummer, E-Mail und Versichertennummer einzeln kopieren. Maskierte Werte erst nach dem Einblenden kopieren. [#674](https://github.com/besart951/clinks/issues/674)
- [x] Kopieren in Kontakt, Physio und Spitex bestätigt nur den letzten Versuch und verwirft verspätete Rückmeldungen. [#742](https://github.com/besart951/clinks/issues/742)
- [x] Pflegeakte mit fünf einheitlichen Detailkarten und rollenabhängigen Aktionen im Kartenkopf. [#594](https://github.com/besart951/clinks/issues/594)
- [x] Spitex · Wochenplan direkt bei den offenen Einsätzen bearbeiten, mit optionaler Wunschzeit, frei wählbarer Ablagezeit und Änderungen für einen Einsatz, die Woche oder die Serie. Die Klientenkarte wählt beim Ziehen den zeitlich passenden Einsatz, Einsatzzeile und Terminblock wählen gezielt einen Besuch. [#780](https://github.com/besart951/clinks/issues/780)
- [x] Vertragsbibliothek für Spitex und Physio mit zweisprachigen Mustern, Aufnahmepaketen, Personalvorlagen und geprüften Angaben beim Ausstellen. [#573](https://github.com/besart951/clinks/issues/573)
- [x] Spitex · Verordnungen je lokalem Einsatztag prüfen, jedes genutzte Monatskontingent einmal zählen und Lücken beim Abschluss ausweisen. [#658](https://github.com/besart951/clinks/issues/658)
- [x] Spitex · Resttage, letzte Gültigkeit, künftige und abgelaufene Verordnungen in der Klientenakte mit Tageswechsel in Mandantenzeit. [#659](https://github.com/besart951/clinks/issues/659)
- [x] Spitex · Aktive Fälle mit bald endender, abgelaufener oder fehlender Verordnung filtern und nach dem Aktenbesuch zur Auswahl zurückkehren. [#660](https://github.com/besart951/clinks/issues/660)
- [x] Klientenliste mit kombinierbarer Versicherungsprüfung, direkten Wegen zur Akte und erneuter Prüfung nach der Rückkehr. Bei Tiers payant zählt ausschliesslich die Beziehung «Krankenkasse» (`insurer`). [#672](https://github.com/besart951/clinks/issues/672)
- [x] Webdesign · Neutrale Flächen und besser lesbare Begleittexte im Dunkelmodus. [#580](https://github.com/besart951/clinks/issues/580)
- [x] [Spitex-Handbuch](spitex-handbuch/README.md) für die Betriebsleitung mit 16 bebilderten Kapiteln, Schnellzugriff, Schnellübersicht und vier ausfüllbaren Checklisten. [#571](https://github.com/besart951/clinks/issues/571)
- [x] Spitex · Einzelne Einsätze oder Serien in frei wählbaren Tages- und Wochenabständen planen, mit Vorschau und Fortsetzung im selben Rhythmus. [#568](https://github.com/besart951/clinks/issues/568)
- [x] Firmeneinstellungen mit ausgewogenen Detailkarten und Kopieren für MWST-Nummer, IBAN und QR-IBAN. [#603](https://github.com/besart951/clinks/issues/603)
- [x] [Webinventar](design-system/web-inventar.md) mit Zuständigkeiten für 72 Routen, Widget und Dialoge. [#579](https://github.com/besart951/clinks/issues/579)
- [x] [Mobile App](../apps/mobile/README.md) mit Tagesübersicht, Einsatzakte, Zeit, Aufgaben, Scan, lokalem Diktat, Teamchat, Gerätefreigabe und optionalem Push. [#567](https://github.com/besart951/clinks/issues/567)
- [x] Webdesign · Seitenüberschriften umbrechen und Platz für Schliessen und Dialogaktionen sichern. [#583](https://github.com/besart951/clinks/issues/583)
- [x] Profil und Datenschutz mit kompakter Gruppierung und geprüften Fehlermeldungen für Passwort und Zwei-Faktor-Anmeldung. [#604](https://github.com/besart951/clinks/issues/604)
- [x] Mobile App nach SOLID aufgeteilt, Gerätekopplung mit Bestätigung, Push-Wiederanmeldung ohne Verlust, Chatverlauf pro Unterhaltung, Sollzeitabgleich und Verordnungsprüfung mit Regressionstests. [#567](https://github.com/besart951/clinks/issues/567)
- [x] Kalender · Parallele Termine in engen Wochenspalten mit Uhrzeit, Namen und Zuständigkeit zur Auswahl öffnen. [#586](https://github.com/besart951/clinks/issues/586)
- [x] Datenbanken mit `0066_audit_hardening.sql` übernehmen die reguläre Migration `0066_review_integrity.sql` mit Prüfung der bisherigen Bestellungen und vollständigem Rollback bei Abweichungen.
- [x] Spitex · Zeit am Handy direkt über der Liste erfassen, Entwurf beim Umklappen und beim Breitenwechsel erhalten. [#587](https://github.com/besart951/clinks/issues/587)
- [x] Mobile App · Fehlende Bildschirmsperre und abgebrochene Gerätebestätigung beim Wiederöffnen und Entsperren unterscheiden. [#843](https://github.com/besart951/clinks/issues/843)
- [ ] Geräteabnahme für iOS und Android, Push-Zustellung, Sprachproben und Pilot der mobilen App. [#829](https://github.com/besart951/clinks/issues/829)
- [x] Spitex · Anzahl, Dauer und offene Einsätze im Tagesplan für die angezeigten Mitarbeitenden zusammenfassen. [#668](https://github.com/besart951/clinks/issues/668)
- [x] Spitex · Tagesplan mit gewähltem Datum, Personenfilter und Tätigkeit als mehrseitiges PDF drucken. Eigene Einsätze bleiben auf freigegebene Wochen beschränkt. [#677](https://github.com/besart951/clinks/issues/677)
- [x] Spitex · Offene Einsätze auch bei eingeklappter Liste zählen und Zuweisung am Handy freihalten. [#591](https://github.com/besart951/clinks/issues/591)
- [x] E-Mail-Einstellungen mit kompaktem Versandstatus, offenen Domainprüfungen und direkten Aktionen je Bereich. [#605](https://github.com/besart951/clinks/issues/605)
- [x] [Mobiler Prototyp](prototypes/clinks-mobile-app.html) mit simuliertem 2FA-Zahlenabgleich, App-Sperre, Gerätekopplung und Wiederherstellung, Push-Mitteilungen, Sitzungen, Aufgaben, Dokumenten- und QR-Scan, Sprachnotizen und Teamchat mit Einsatzübergabe.
- [x] Dokumente nach Upload und Wiederherstellung sofort mit der bestätigten Versions-ID öffnen und herunterladen, auch bei verzögertem Abgleich und gleicher Dateigrösse. [#558](https://github.com/besart951/clinks/issues/558)
- [x] Spitex · Aktive Klient:innen ohne nächsten Einsatz in der gefilterten Liste zählen und anzeigen. [#667](https://github.com/besart951/clinks/issues/667)
- [x] Spitex · Nächsten Einsatz vor Adresse und weitere Merkmale aufklappbar anzeigen. [#593](https://github.com/besart951/clinks/issues/593)
- [x] [CRUD-Abläufe auf Windows und Mobilgeräten](ops/crud-ablaufpruefung.md) mit Entwurfsschutz, passenden Rollen und auffindbaren Ausgaben. [#564](https://github.com/besart951/clinks/issues/564)
- [x] Online-Buchung mit Link und Status zuerst, QR-Code und Einbettung unter «Teilen». [#606](https://github.com/besart951/clinks/issues/606)
- [x] Spitex · Offene Monatsabschlüsse und ausstehende Begründungen vor den aufklappbaren KLV-Kategorien anzeigen. [#595](https://github.com/besart951/clinks/issues/595)
- [x] [Betriebsgrenzen der Synchronisation](ops/sync-betrieb.md) für debi, lokale Rücknahme des Rollenprofils und Entscheid für TypeScript. [#555](https://github.com/besart951/clinks/issues/555)
- [x] Webdesign · Dialog mit ungültiger PLZ in beiden Themes auf Kontrast, Fokus und Bildabweichungen prüfen. [#584](https://github.com/besart951/clinks/issues/584)
- [x] Merkmalgruppen und Tarifpositionen durchsuchen und vollständige Gruppen per Tastatur sortieren. [#607](https://github.com/besart951/clinks/issues/607)
- [x] [Kapazität der Synchronisation](ops/sync-kapazitaet.md) unter gemischter Last und bei gleichzeitiger Wiederverbindung mit festen Abbruchkriterien prüfen. [#554](https://github.com/besart951/clinks/issues/554)
- [x] Physio · Hinweis und Liste auf dieselben Personen mit geplantem Termin eingrenzen. [#596](https://github.com/besart951/clinks/issues/596)
- [x] Physio · Gültige Verordnungen mit 0–2 verbleibenden Sitzungen unabhängig vom nächsten Termin filtern, zählen und direkt öffnen. [#676](https://github.com/besart951/clinks/issues/676)
- [x] [PostgreSQL-Kosten der Synchronisation](ops/sync-postgres.md) mit 100 Sitzungen messen und Abfragepläne im isolierten Lasttest vergleichen. [#553](https://github.com/besart951/clinks/issues/553)
- [x] Finanzen · Verzugstage nach offenem Betrag im Mandanten berechnen, sortieren und nach dem Öffnen eines Belegs zur gefilterten Auswahl zurückkehren. Gutschriften von Forderungen und Mahnungen ausnehmen. [#679](https://github.com/besart951/clinks/issues/679)
- [x] Zeiterfassung · Fehlende Arbeitszeiten und offene Stempelungen pro Woche und Person prüfen, direkt zum Tag springen und halbe Abwesenheitstage ergänzen. [#671](https://github.com/besart951/clinks/issues/671)
- [x] Spitex · Erledigte Pflegeeinsätze ohne verknüpften Bericht prüfen, unklare Zuordnungen erkennen und den Bericht direkt am Einsatz nachtragen. [#670](https://github.com/besart951/clinks/issues/670)
- [x] Spitex · Nach 24 Stunden eine private Aufgabe für einen eindeutig fehlenden Pflegebericht anlegen, bei Wechsel neu zuweisen und nach Bericht oder Storno schliessen. [#687](https://github.com/besart951/clinks/issues/687)
- [x] Spitex · Beobachtung, Massnahme und Verlauf am Cursor in Pflegeberichte einfügen, im Entwurf korrigieren und erst beim Speichern übernehmen. [#675](https://github.com/besart951/clinks/issues/675)
- [x] Spitex · Erledigte KLV-Einsätze ohne Leistungsnachweis im gewählten Monat finden und offene Nachweise direkt erfassen. [#669](https://github.com/besart951/clinks/issues/669)
- [x] Spitex · Monatsabschlüsse nach Status filtern und die Sammelaktion auf die sichtbaren offenen Fälle begrenzen. [#665](https://github.com/besart951/clinks/issues/665)
- [x] Monat und Statusfilter als Excel-Datei mit KLV-Minuten, Beträgen und ausgewiesener Rundungsdifferenz für die Leitung. [#666](https://github.com/besart951/clinks/issues/666)
- [x] Auswertungen · Fakturierten Umsatz anhand eindeutiger Klientenbezüge und Belege aufschlüsseln, Ungeklärtes gesondert zählen. [#682](https://github.com/besart951/clinks/issues/682)
- [x] Auswertungen · Leitungsübersicht ab Start mit rollenabhängigen Detailansichten für Umsatz, offene Forderungen, Auslastung und unverrechnete Termine. Zeitraum und Stichtag bleiben nachvollziehbar. [#684](https://github.com/besart951/clinks/issues/684)
- [x] Spitex · Excel vergleicht Anzahl und geplante Minuten pro Person mit denselben Einsätzen wie das Detailblatt. [#678](https://github.com/besart951/clinks/issues/678)
- [x] Spitex · Einsatzzeit, Soll und Rest für Tag und Woche vergleichen. Bestätigte Arbeitsfenster, Zeitlücken und Überschneidungen je Person anzeigen und die Vorwoche auf Wunsch übernehmen. [#688](https://github.com/besart951/clinks/issues/688)
- [x] Spitex · Für offene Einsätze passende Personen nach Tageslast vorschlagen. Die Planung bestätigt die Auswahl. Arbeitsfenster, Terminüberschneidungen, Abwesenheiten und Springerfolge werden beim Speichern erneut geprüft. [#689](https://github.com/besart951/clinks/issues/689)
- [x] Spitex · Restminuten pro KLV-Kategorie und insgesamt mit Überzug und fehlender Verordnung in den Monatsleistungen. [#661](https://github.com/besart951/clinks/issues/661)
- [x] KLV-Verbrauch mit beschrifteten Balken je Kategorie, begrenzter Länge bei Überzug und Text bei fehlendem Soll. [#662](https://github.com/besart951/clinks/issues/662)
- [x] Spitex · In der Monatsliste den dringendsten KLV-Hinweis zeigen, im Detail die Stufen 80, 90, 100 Prozent und den Überzug je Kategorie kennzeichnen. [#663](https://github.com/besart951/clinks/issues/663)
- [x] Spitex · Folgeverordnungen als neue Entwürfe prüfen, mit eigener Laufzeit und neuen Positionen speichern und abgeschlossene Leistungen schützen. [#664](https://github.com/besart951/clinks/issues/664)
- [x] Spitex · Unvollständige Akten zeigen die noch offenen Angaben und führen zur passenden Karte. Versicherung und verordnete Pflege werden nach Zugriffsrecht und Einsatzdatum geprüft. [#673](https://github.com/besart951/clinks/issues/673)
- [x] Spitex · Interne 30-Tage-Erinnerung je Verordnung mit täglichem Lauf in der Mandantenzeit, Folgeprüfung und erneutem Rechteabgleich vor dem Öffnen. [#686](https://github.com/besart951/clinks/issues/686)
- [x] Dokumentenspeicher mit serverseitiger Belegung und Dateigrenze, Abo und Videothek mit getrennten Einstellungsgruppen. [#608](https://github.com/besart951/clinks/issues/608)
- [x] Detailkarten mit Icon, Titel, Zähler, Werkzeugen und gemerktem Öffnungszustand im gemeinsamen Akkordeon. [#581](https://github.com/besart951/clinks/issues/581)
- [x] [Rollenabhängige Sync-Abos](ops/sync-bedarf.md) für den Web-Client optional zuschalten und mit 100 Sitzungen gegen die Standardabos prüfen. [#552](https://github.com/besart951/clinks/issues/552)
- [x] Direkte Feldbearbeitung mit Tab und Umschalt+Tab auch in Attributlisten ausserhalb der Kontakte. [#582](https://github.com/besart951/clinks/issues/582)
- [x] Plattformverwaltung mit responsiven Mandantenzeilen, bestätigtem Supportzugang und lesbarem Fehlerprotokoll. [#609](https://github.com/besart951/clinks/issues/609)
- [x] [Aufgaben, Kontakte und Mandantenwechsel](ops/ablaufpruefung-551.md) auf Desktop und Handy geprüft. Neue Karten sichtbar machen, gelöschte Akten schliessen und ausstehende Änderungen nach Offline-Neuladen schützen. [#551](https://github.com/besart951/clinks/issues/551)
- [x] Statusspalten auf dem Handy in voller Breite, Aufgabenfilter hinter der gemeinsamen Filtertaste. [#599](https://github.com/besart951/clinks/issues/599)
- [x] [Datenbedarf für die Synchronisation](ops/sync-bedarf.md) pro Rolle, Modul und Offline-Ablauf mit Abgleich gegen die PowerSync-Regeln. [#550](https://github.com/besart951/clinks/issues/550)
- [x] Rechnungsliste mit hervorgehobenem Betrag und Fälligkeit sowie kompakten Zeilen bei wenig Platz. [#611](https://github.com/besart951/clinks/issues/611)
- [x] Gewähltes Datum in Monatsraster und Liste markieren und Terminzeiten mit Ende vorlesen. [#597](https://github.com/besart951/clinks/issues/597)
- [x] Isolierter Lasttest mit 100 Sitzungen, zwei PowerSync-Profilen und Ressourcenmessung je Dienst. [#549](https://github.com/besart951/clinks/issues/549)
- [x] Terminzeit und Konflikte zu Beginn des Dialogs, Abbruch und Neustart der Einsatzserie geprüft. [#598](https://github.com/besart951/clinks/issues/598)
- [x] Rechnungsdetail auf dem Handy mit Empfänger, Fälligkeit und offenem Betrag vor der Originalvorschau. [#612](https://github.com/besart951/clinks/issues/612)
- [x] Rechnungssuche vom Listenende erreichen, Namen in kurzen Terminen priorisieren und bei einer Zugriffssperre Rolle und Abgleich lokal anzeigen. [#538](https://github.com/besart951/clinks/issues/538)
- [x] API-Browsertests starten jede Anmeldung in einem frischen Kontext und warten auf den Abschluss der Weiterleitungen bei Registrierung und Geräteanmeldung. [#747](https://github.com/besart951/clinks/issues/747)
- [x] Browserprüfung · Beim Wiederöffnen der Dokumentvorschau die Versionsliste gezielt schliessen und das Ausblenden abwarten. [#757](https://github.com/besart951/clinks/issues/757)
- [x] Browserprüfung · Vor dem erneuten Öffnen der Planungsnotizen auf beiden Geräten die Startseite und das Schliessen des alten Boards prüfen. [#766](https://github.com/besart951/clinks/issues/766)
- [x] Browserprüfungen · Zweitgeräte und separate Newsletter-Sitzungen nach jedem API-Test schliessen, auch bei einem Abbruch. [#769](https://github.com/besart951/clinks/issues/769)
- [x] Team · Wochenlast über der Terminliste, vollständige Titel und eine Kontaktangabe. [#590](https://github.com/besart951/clinks/issues/590)
- [x] Rechnungseditor mit zwei direkten Vorschlägen, aufklappbarer Auswahl und geprüftem Entwurfsschutz. [#613](https://github.com/besart951/clinks/issues/613)
- [x] Reguläre Passwortanmeldungen über die Betreiberkonfiguration steuern und eingerichtete Faktoren bei einer Pause erhalten. [#464](https://github.com/besart951/clinks/issues/464)
- [x] Livegang · HTTP-Status, API-Antwort, öffentliche Schlüssel und Webversion vor der Freigabe prüfen. [#844](https://github.com/besart951/clinks/issues/844)
- [x] debi · Nur vollständige Sicherungssätze melden und bei der Rückspielprobe die Migrationsliste vergleichen. [#833](https://github.com/besart951/clinks/issues/833)
- [x] Restic · API, Zusammenarbeit und PowerSync mit der Datenbank sichern und beim Rückspielen alle Migrationsnamen vergleichen. [#849](https://github.com/besart951/clinks/issues/849)
- [x] Dokumentenspeicher · Die Einrichtung bestätigt Modus und Dauer. Die Vorprüfung verlangt eine Standardaufbewahrung für neue Versionen. [#856](https://github.com/besart951/clinks/issues/856)
- [x] Web-App · Eingaben ohne dynamische Codeerzeugung prüfen und Meldungen der Skriptrichtlinie direkt im Browsertest erfassen. [#861](https://github.com/besart951/clinks/issues/861)
- [x] Schlankes Deployment für codelinks.clinks.ch mit gemeinsamem Caddy, isoliertem Einweg-Runner auf zep und eigenen Ressourcenlimits, Sicherungen und Rücknahme auf debi. [#536](https://github.com/besart951/clinks/issues/536)
- [x] Teamliste · Rolle unter dem Namen und direkter Sprung zu offenen Einladungen mit Anzahl. [#602](https://github.com/besart951/clinks/issues/602)
- [x] Zahlungseingang mit umbrechenden Zuordnungen, aktuellem Importstatus und schmaler Ausgabenerfassung. [#614](https://github.com/besart951/clinks/issues/614)
- [x] Nachprüfung mit Playwright und Android-Emulator. Datum und Zeit beim Bearbeiten zuerst, ganze Tage mit Wochensteuerung, erkennbare Filter, vier sichtbare Finanzansichten und Rollenprüfung nach Mandantenwechsel. Flutter synchronisiert mit der aktiven Mandantensitzung und unterscheidet den ersten Abgleich von einem leeren Verzeichnis. [#534](https://github.com/besart951/clinks/issues/534)
- [x] Rollen · Geschützten Zugriff im Kopf anzeigen und aktive Rechtefilter mobil bündeln. [#601](https://github.com/besart951/clinks/issues/601)
- [x] Playwright-Rundgang auf Desktop und Handy. Praxiserstellung in der Demo repariert, Passwortwechsel geführt, Rollenentwürfe geklärt und Start, Kontakte, Kalender sowie Rechnungen übersichtlicher dargestellt. [#532](https://github.com/besart951/clinks/issues/532)
- [x] Gemeinsame Landingpage und getrennte Anwendungen unter `www.clinks.ch` und `codelinks.clinks.ch` auf debi.
- [x] Berechtigungen, Sitzungen und Warteschlangen nachgeprüft sowie Buchungs-, Medien- und Vertragsabläufe korrigiert.
- [x] Parallelbetrieb von zwei isolierten Runnern auf zep und stabile Konfigurationspfade für PowerSync.
- [x] Dokumente direkt oder bei Bedarf über die API übertragen, mit Fortschritt, Duplikatprüfung, Mandantenlimit und Papierkorb. [#542](https://github.com/besart951/clinks/issues/542)
- [x] Buchhaltung und Auswertungen mit abgestimmten Titeln, lesbaren Kennzahlen und geprüftem Jahres-Export. [#615](https://github.com/besart951/clinks/issues/615)
- [x] Klientenakte · Einsatz und Zugang im Überblick, Verordnung und Stammdaten vor Planung und Pflegebericht. [#588](https://github.com/besart951/clinks/issues/588)
- [x] Rücksicherung mit den ursprünglichen PostgreSQL-Rollen, überprüften Mitgliedschaften und Migrationen auf einem isolierten Prüfcluster. [#540](https://github.com/besart951/clinks/issues/540)
- [x] Physio · Kompakte Übersicht mit Verordnungsaktion und offenen Rechnungsbeträgen für Berechtigte. [#589](https://github.com/besart951/clinks/issues/589)
- [x] Dokumente mit kompakter Ordnerauswahl, umbrechenden Pfaden und begrenzter Breite des Ordnerbaums. [#616](https://github.com/besart951/clinks/issues/616)
- [x] UI-Tests je Pull Request nach Modul auswählen und die vollständige Browserprüfung nachts oder manuell ausführen.
- [x] Im API-Browsertest Web-Build und Vorbereitung der Testdatenbanken gleichzeitig starten.
- [x] Aufgaben im Planner als verschiebbares Fenster oder als rechte Seitenleiste mit gespeicherter Position öffnen.
- [x] Verträge über das gemeinsame Modul ausstellen, unterschreiben und archivierte Original-PDFs abrufen. [#255](https://github.com/besart951/clinks/issues/255)
- [x] Physio · Patientenwiedergabe ohne Download-Menü, direkte Browsernavigation zu Streamingdateien gesperrt. [#809](https://github.com/besart951/clinks/issues/809)
- [x] Wiederaufnehmbare private Medienuploads und geprüfte HLS-Fassungen für beide Fachbereiche (#226).
- [x] Geschützte Wiedergabe mit erneut geprüften HLS-Abrufen, Untertiteln und Positionsübernahme. Geräteabnahme siehe #229.
- [x] Videothek je Mandant und Fachbereich mit versionierten Einstellungen und archivierbaren Filterkategorien konfigurieren (#225).
- [x] Öffentliche Videotheken, Buchungseinstieg, kostenlose Wiedergabe und eigenständige Angebotsseite für Physio und Spitex (#230).
- [x] Videothek · Laufzeit von Videos und Playlists im öffentlichen Katalog und beim Öffnen sekundengenau anzeigen. [#772](https://github.com/besart951/clinks/issues/772)
- [x] Videos und Playlists fachübergreifend redigieren, unveränderlich veröffentlichen und bei Bedarf für alle Fassungen sperren (#227).
- [x] Geordnete Springer-Liste im Spitex-Kalender mit Übernahme, Absage und rollenabhängiger Sichtbarkeit.
- [x] Spitex-Bestandsübernahme mit lesendem Quellzugriff, geprüfter Feldzuordnung und wiederholbarem Probelauf. [Betriebsablauf](ops/besmir-transfer.md)

- [x] Persönliche Übungen und Teamschulungen mit bestätigter Identität, Ablauf, Widerruf und gespeicherter Wiedergabeposition bereitstellen. [#232](https://github.com/besart951/clinks/issues/232)
- [x] Persönliche Medienzugänge mit Einmalcode oder bestehendem Konto und getrennte Spitex-Teamzugänge. [#231](https://github.com/besart951/clinks/issues/231)
- [x] Vertragsbibliothek mit mehr Platz für Vorlagen, zugänglicher Vorschau und direktem Sprung zu Layout und Versand. [#617](https://github.com/besart951/clinks/issues/617)
- [x] Gemeinsamer Medienkern, unveränderliche Fassungen und getrennte Rechte für Physio und Spitex. [#224](https://github.com/besart951/clinks/issues/224)

- [x] Anbieterseitig bestätigte Medienzahlungen im isolierten Testbetrieb mit Abgleich, Erstattung und Ablauf. [#234](https://github.com/besart951/clinks/issues/234)

- [x] CHF-Videoangebote je Bereich mit unveränderlichen Paketfassungen und geprüftem Verkaufsprofil. [#233](https://github.com/besart951/clinks/issues/233)

- [x] Persönliche und bezahlte Medienrechte pro Fassung, Zeitfenster und Fachbereich verwalten. [#228](https://github.com/besart951/clinks/issues/228)
- [x] Spitex-Startseite mit gut lesbaren Einsatzdetails, einheitlichen Kartentiteln und dauerhaft ausblendbarer Einrichtung. [#619](https://github.com/besart951/clinks/issues/619)
- [x] Start · Offene Spitex-Abrechnung je Klient mit Anzahl und direktem Aufruf der erledigten Einsätze für berechtigte Personen. [#680](https://github.com/besart951/clinks/issues/680)
- [x] Spitex · Einsätze pro Klient und Zeitraum mit Nachweisen und Monatsstatus prüfen, im Entwurf übernehmen und gegen Doppelverrechnung schützen. [#681](https://github.com/besart951/clinks/issues/681)
- [x] Rechnungsentwurf · Wiederkehrende Positionen pro Empfänger mit letztem Preis und MWST vor der Übernahme zeigen. Bei Tarifen zählt der aktuelle Katalog. [#685](https://github.com/besart951/clinks/issues/685)

## Goal and guardrails

Build CLinks as a local-first web app (installable PWA) on one small server in Switzerland, in eight phases from an empty repo to a first paying pilot tenant. Desktop (Tauri) and mobile (Flutter) come later and must not require server changes.

**Guardrails from day one**

- Static single-page app only: no server-side rendering, no SvelteKit server routes. All server logic lives in the API.
- Business rules (permissions, validation, numbering, audit) run only in the write API. Clients display and queue.
- Browser access only through platform interfaces (`FileStore`, `SecureStorage`, `Notifier`, `Updater`), so Tauri and Flutter can plug in later.
- Own small login in the API: short-lived JWT access tokens (EdDSA) as bearer tokens plus rotating refresh tokens, no cookie sessions. API, PowerSync and Hocuspocus verify the same token via the API's JWKS endpoint.
- Allowed origins, keys and URLs come from config, never from code. Secrets only in `.env`.
- Every UI text in the translation catalog (de-CH, en-US); every package pinned to an exact version.
- Health data stays in Switzerland: servers, database, object storage and backups at Infomaniak. Payments for CLinks subscriptions run through Stripe, which never sees health data.

**Starting point:** the existing prototype in `besart951/clinks` (screens, domain logic, mock API, Zod schemas, tests). It becomes the product; only the mock data layer is replaced.

## Checked versions

All versions below were read from the npm registry on 22.11.2026; pin them exactly in `package.json` and let Renovate propose updates. Two deliberate holdbacks: TypeScript stays on 6.x because SvelteKit 3 and svelte-check declare TypeScript ^6, and PostgreSQL starts on 18 until PowerSync confirms 19 (released three days ago).

| Layer               | Package / service                         | Version                                | Note                                                                                                      |
| ------------------- | ----------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Runtime             | Node.js                                   | 26 LTS                                 | Active LTS since 28.10.2026, supported until April 2029 ([endoflife.date](https://endoflife.date/nodejs)) |
| Tooling             | pnpm                                      | 12.21.0                                | Pin via `packageManager` + corepack                                                                       |
| Tooling             | TypeScript                                | 6.0.3                                  | 7.0.2 is out, but SvelteKit 3 peers on ^6                                                                 |
| UI                  | svelte                                    | 5.59.1                                 | Svelte 5 is still the current major                                                                       |
| UI                  | @sveltejs/kit                             | 3.4.0                                  | New major; prototype is on 2.70 → migrate in phase 1                                                      |
| UI                  | @sveltejs/adapter-static                  | 4.0.1                                  | SPA build for web, PWA and Tauri                                                                          |
| UI                  | @sveltejs/vite-plugin-svelte              | 7.3.1                                  |                                                                                                           |
| Build               | vite                                      | 8.3.8                                  |                                                                                                           |
| UI                  | tailwindcss + @tailwindcss/vite           | 4.3.5                                  |                                                                                                           |
| UI                  | bits-ui / shadcn-svelte                   | 2.22.0 / 1.8.1                         |                                                                                                           |
| UI                  | @lucide/svelte                            | 1.77.0                                 |                                                                                                           |
| Sync client         | @powersync/web                            | 2.7.0                                  | Ships @journeyapps/wa-sqlite 2.0.10 (SQLite in WASM, OPFS)                                                |
| Sync client         | @powersync/common                         | 2.5.0                                  | Shared schema and types                                                                                   |
| Sync client (later) | @powersync/tauri-plugin                   | 0.0.6                                  | Alpha, only for phase 7                                                                                   |
| Collaboration       | yjs / y-protocols                         | 13.6.33 / 1.0.7                        |                                                                                                           |
| Collaboration       | y-indexeddb                               | 9.0.12                                 | Offline copy of open Yjs docs                                                                             |
| Collaboration       | @hocuspocus/server / provider             | 4.9.0                                  | Plus @hocuspocus/extension-database 4.9.0                                                                 |
| Rich text           | @tiptap/core                              | 3.35.0                                 | Only where text is edited together                                                                        |
| API                 | hono / @hono/node-server                  | 4.13.20 / 2.1.11                       |                                                                                                           |
| API                 | @hono/zod-openapi                         | 1.6.3                                  | OpenAPI from Zod for Dart later                                                                           |
| Validation          | zod                                       | 4.6.7                                  | Shared client and server                                                                                  |
| Auth                | jose                                      | 6.2.18                                 | Sign and verify JWTs (EdDSA), JWKS                                                                        |
| Auth                | @node-rs/argon2                           | 2.2.2                                  | Password hashing (argon2id)                                                                               |
| Auth                | @oslojs/otp + @oslojs/encoding            | 1.1.0 + 1.1.0                          | TOTP for 2FA                                                                                              |
| Auth (later)        | @simplewebauthn/server / browser          | 14.1.0 / 14.0.0                        | Passkeys after the pilot                                                                                  |
| Mail                | nodemailer                                | 10.6.1                                 | Invitations, verification, reset                                                                          |
| Payments            | stripe (server, hosted Checkout)          | 23.4.0                                 | Checkout, subscriptions, customer portal, webhooks                                                        |
| Database access     | kysely + pg                               | 0.29.9 + 8.23.1                        | Typed SQL, no heavy ORM                                                                                   |
| Files               | @aws-sdk/client-s3 + s3-request-presigner | 3.1175.0                               | Against Infomaniak Object Storage                                                                         |
| Database            | PostgreSQL                                | 18 (19 later)                          | `wal_level=logical` for PowerSync                                                                         |
| Sync server         | PowerSync Open Edition                    | latest `journeyapps/powersync-service` | Pin the image digest at setup                                                                             |
| Tests               | vitest / @playwright/test                 | 5.1.1 / 1.65.1                         |                                                                                                           |
| Quality             | svelte-check / prettier / eslint          | 4.7.8 / 3.10.1 / 10.15.0               | prettier-plugin-svelte 4.2.0                                                                              |
| Desktop (later)     | @tauri-apps/cli / api                     | 2.12.6 / 2.12.5                        | Phase 7                                                                                                   |

## Repo structure

The pnpm workspace lists these direct internal dependencies. Flutter consumes generated files. Tauri bundles the static desktop build.

| Folder                  | Holds                                                                                                            | Depends on                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/web`              | SvelteKit static app: screens, view models, repositories, platform interfaces (web implementation)               | contract-pdf, contracts, domain, i18n-types, invoice-pdf, invoice-xml, pdf, sync-schema, ui, db (tests) |
| `apps/api`              | Hono server: login, 2FA, tokens and JWKS, write endpoint, signed URLs, Stripe checkout and webhooks, mail, admin | contract-pdf, contracts, db, domain, i18n-types, invoice-pdf, mail-layout, sync-schema                  |
| `apps/mobile`           | Flutter client, tenant-scoped offline store and platform adapters                                                | generated Dart models, strings and schema                                                               |
| `apps/desktop`          | Tauri host for the static application                                                                            | web build                                                                                               |
| `apps/collab`           | Hocuspocus server: rooms, JWT check, snapshot persistence                                                        | db, domain                                                                                              |
| `packages/domain`       | Pure rules and types: money/VAT, QR bill, scheduling, permissions, plans                                         | –                                                                                                       |
| `packages/contracts`    | Zod schemas for every write, API DTOs, generated OpenAPI file                                                    | domain                                                                                                  |
| `packages/sync-schema`  | Shared client table definitions for the TypeScript and Dart PowerSync schemas                                    | –                                                                                                       |
| `packages/db`           | Kysely types, SQL migrations, seed data, tenant-scoped transaction helper                                        | domain                                                                                                  |
| `packages/pdf`          | Shared fonts, text layout, units and tabular reports                                                             | –                                                                                                       |
| `packages/contract-pdf` | Contract pages, form fields and signatures                                                                       | domain, i18n-types, pdf                                                                                 |
| `packages/invoice-pdf`  | Invoice pages, PDF/A and Swiss QR payment section                                                                | domain, pdf                                                                                             |
| `packages/invoice-xml`  | Invoice exchange format and settlement data                                                                      | domain                                                                                                  |
| `packages/mail-layout`  | HTML and plain text rendering for outgoing messages                                                              | –                                                                                                       |
| `packages/i18n-types`   | Generated translation keys and message types                                                                     | –                                                                                                       |
| `packages/ui`           | shadcn-svelte components + the kit (inline fields, accordion, side cards)                                        | –                                                                                                       |
| `localization`          | `product-catalog.json` and generators for TypeScript keys and Dart messages                                      | –                                                                                                       |
| `infra`                 | Docker Compose (dev + prod), PowerSync `service.yaml` and sync streams, Caddy, backup scripts to Swiss Backup    | –                                                                                                       |

Rule: `apps/*` may import `packages/*`, never each other; `packages/domain` imports nothing.

## Phase plan

- [x] Videothek · Speicherwahl für neue Uploads je Mandant und Fachbereich und geprüfte Einzelkopien zwischen PostgreSQL und S3. [#262](https://github.com/besart951/clinks/issues/262)
- [x] CI prüft die Einsatzübergabe zur Zeit der Demodaten und wartet für Migrationen auf PostgreSQL über TCP (#529).

A phase ends only when its gate passes; the weeks are my estimate for one full-time developer and will move.

### Phase 0 · Foundation

- [x] Enable corepack, set `packageManager: pnpm@12.21.0`, `engines.node: >=26`
- [x] Reproduzierbarer HLS-Vergleichsversuch für Physio und Spitex. Die Abnahme auf physischem iPad und die Schweizer Anbieternachweise sind offen (#223).
- [x] Create folders per repo structure, root `tsconfig` (TypeScript 6.0.3), Prettier, ESLint, Vitest, Playwright
- [x] Docker Compose dev: PostgreSQL 18 (`wal_level=logical`), PowerSync service, RustFS as local S3 (MinIO image is gone), Mailpit, Stripe CLI for webhooks
- [x] CI (`pnpm verify`: format, types, translations, tests, build); fix the workflow file left over from the cleanup
- [ ] Infomaniak: open a Public Cloud project; ask whether the managed Database Service allows logical replication for PowerSync (otherwise run Postgres on an instance)

### Phase 1 · Migrate prototype

- [x] Upgrade to SvelteKit 3.4, Vite 8.3, vite-plugin-svelte 7.3, Svelte 5.59, Tailwind 4.3.5
- [x] Move domain, schemas, UI kit and catalog into `packages/*`
- [x] Define repository interfaces in `packages/contracts`; mock database implements them
- [x] Platform interfaces (`FileStore`, `SecureStorage`, `Notifier`, `Updater`) with web implementation
- [x] Workspace navigation lists destinations enabled for the current tenant and role.

### Phase 2 · Own login and tenants

- [x] Hono API skeleton, config from env, health endpoint, OpenAPI via @hono/zod-openapi
- [x] Migrations: users, tenants, memberships, roles, invitations, refresh tokens, audit (the prototype's account model)
- [x] Login: email + password hashed with argon2id (@node-rs/argon2), rate limit and lockout per account and IP
- [x] 2FA with TOTP (@oslojs/otp) and recovery codes; passkeys (@simplewebauthn) later, not for the pilot
- [x] Tokens: jose signs EdDSA access tokens (15 min) with `sub`, `tenant_id`, `role`; refresh tokens (30 days) stored hashed, rotated on use, revocable per device; `/.well-known/jwks.json` for PowerSync and Hocuspocus
- [x] Invitations, email verification and password reset via mail (nodemailer, Mailpit locally); tenant switch issues a new access token
- [x] SPA: login screens from the prototype, access token in memory, refresh token as HttpOnly cookie on `/auth`, behind `SecureStorage`
- [x] Tests: cross-tenant read and write are refused; expired, tampered and revoked tokens are rejected

### Phase 3 · Sync core

- [x] Postgres schema for contacts and appointments, row-level security, revision columns
- [x] Sync streams per tenant and role in PowerSync (`infra/powersync/sync-config.yaml`, streams edition 3)
- [x] Write endpoint: batched ops → Zod → permission → transaction → audit
- [x] `packages/sync-schema` generates the PowerSync client schema; @powersync/web replaces the mock for contacts and calendar
- [x] Sync status in the shell (offline, pending writes, last sync)

### Phase 4 · All modules on sync

- [x] Contact sheets expose permission-scoped employee, payer/supplier and referrer fields with shared identifier validation.

- [x] Tasks, comments, notifications, mail metadata, campaigns
- [x] Newsletter consent, campaign delivery and unsubscribe links bind to the confirmed address. [Mail](product/mail.md)
- [x] Finance: invoices, payments, expenses; invoice numbers assigned by the server
- [x] Physio and Spitex: prescriptions, notes (append-only), visits, time entries
- [x] Connected mode uses the API and SQLite repositories. The standalone demo keeps its isolated mock and seed.

### Phase 5 · Files and collaboration

- [x] Bucket with versioning and object lock; signed URL endpoints
- [x] Offline attachment upload through the durable PowerSync CRUD queue; `documents` + `document_versions`; restore = new version
- [x] `apps/collab` with Hocuspocus 4.9 + database extension; JWT check on connect
- [x] Live presence on planning boards; Yjs + Tiptap for shared texts
- [x] Per-tenant storage (CLinks, Infomaniak, Cloudflare R2, other S3): `/tenant/storage` endpoints, secret sealed with jose JWE (`STORAGE_SECRET_KEY`) in `auth.storage_configs`, connection test that names what a bucket lacks, SSRF guard on endpoints, `document_versions.storage_id` keeps old versions readable after a switch (PR #17)

### Phase 6 · Production, billing and pilot

- [x] Check SMTP transport and bucket settings without writes on demand. Report omitted checks and failed probe cleanup. [#836](https://github.com/besart951/clinks/issues/836)
- [x] Check all six configured Stripe prices, mode, currency, seat amounts, intervals and product mapping before release. [#822](https://github.com/besart951/clinks/issues/822)
- [ ] Confirm the Swiss pilot environment and responsibilities. The existing release to debi and a new Infomaniak installation have separate runbooks. [#824](https://github.com/besart951/clinks/issues/824)
- [ ] Verify TLS, mail, PowerSync replication, PostgreSQL recovery and object storage with versioning, retention and lifecycle rules on the target profile. [#825](https://github.com/besart951/clinks/issues/825)
- [ ] Restore the independent backup including roles, config and document versions. Test alert delivery to a person. [#826](https://github.com/besart951/clinks/issues/826)
- [ ] Approve CHF prices, seat adjustments, eligible payment methods and tax treatment. Verify live Stripe Checkout, webhooks and Customer Portal. [#827](https://github.com/besart951/clinks/issues/827)
- [x] Reconcile signed subscription, Checkout and invoice events against the current Stripe subscription, including delayed and duplicate deliveries. [#823](https://github.com/besart951/clinks/issues/823)
- [x] Check active membership against the displayed plan limit before opening a new Checkout. Keep the portal accessible for existing subscriptions. [#847](https://github.com/besart951/clinks/issues/847)
- [x] Internal security review against the table below ([security-review.md](security-review.md)): CSP, security headers, SSRF and DNS-rebinding guard, RLS regression test
- [x] Operational role checks, repeatable backup snapshots and release probes, and PowerSync publication aligned with the streams ([#127](https://github.com/besart951/clinks/issues/127)).
- [ ] Document privacy approvals and complete the external security review before using real patient data. [#828](https://github.com/besart951/clinks/issues/828)
- [ ] Onboard a pilot tenant with real users and document the first week. [#830](https://github.com/besart951/clinks/issues/830)

### Phase 7 · Later

- [x] Tauri 2.12 shell around the web workspace (PowerSync Tauri plugin once out of alpha)
- [x] Start the [Linux desktop demo](../apps/desktop/README.md) at an explicit file path and keep both the packaged demo and the HTML prototype usable offline. Preserve web updates for hosted builds. [#853](https://github.com/besart951/clinks/issues/853)
- [x] Flutter app with the PowerSync Dart SDK, models generated from the OpenAPI file

The production templates and operator procedures are in [infra/production](../infra/production/README.md); the German step-by-step go-live guide is [ops/livegang.md](ops/livegang.md), checked by `pnpm ops:check`. The Swiss provider project, managed replication approval, offsite restore, live payment setup, external security review and real pilot remain open. Local acceptance used versioned RustFS, two independent browsers, encrypted restic backup/restore and PostgreSQL WAL replay. Billing tests use a signed event and test transport. Plan entitlements are bundled. Independently priced add-ons need commercial rates.

The [Tauri shell](../apps/desktop/README.md) uses the web workspace. The [Flutter client](../apps/mobile/README.md) covers daily work, care records, capture, chat and account security. Native store signing and iOS acceptance remain open.

## Security and operations

The security model rests on one rule: only values signed into the JWT decide what a client may read, and only the API may write.

| Area                  | Decision                                                                                                                                                                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login                 | Own login in the API: argon2id password hashes, TOTP 2FA with recovery codes, rate limit and lockout, reset links valid 1 hour, invitations 72 hours, both single use                                                            |
| Tokens                | EdDSA access JWT 15 min with `sub`, `tenant_id`, `role`; refresh token 30 days, stored hashed, rotated on use, reuse revokes the whole device; signing key in `.env`, rotated every 90 days via JWKS (old key kept until expiry) |
| Tenant isolation      | Sync streams filter only by JWT claims (tenant, role); API writes run in a transaction that sets the tenant; Postgres row-level security as second wall                                                                          |
| Writes                | Zod validation + permission check + audit entry in the same transaction; conflicts by revision, last write wins per field                                                                                                        |
| Files                 | Private bucket on Infomaniak Object Storage, keys `tenant/document/version`, signed URLs ≤ 5 min, size/type limits; versioning and object lock are supported ([feature matrix](https://docs.infomaniak.cloud/s3aas/features))    |
| Payments              | Stripe Checkout and Customer Portal (card data never touches CLinks); webhook signatures checked, handlers idempotent; only plan and billing data go to Stripe                                                                   |
| Live rooms            | Hocuspocus checks JWT and room tenant on connect; room names carry no rights                                                                                                                                                     |
| Device data           | Sync only a working window per user; wipe local DB and caches on sign-out; idle sign-out                                                                                                                                         |
| Transport and storage | TLS everywhere (Caddy, automatic certificates); Infomaniak storage runs on an encrypted Ceph cluster (LUKS) with object encryption ([Public Cloud](https://www.infomaniak.com/en/hosting/public-cloud))                          |
| Backups               | Database with point-in-time recovery; second copy to Swiss Backup, which keeps three copies in two data centres ([Swiss Backup](https://www.infomaniak.com/en/swiss-backup/cloud-storage)); weekly restore test                  |
| Monitoring            | Health endpoints, structured JSON logs, uptime check, error tracking self-hosted; alerts on failed logins, replication lag, failed webhooks and failed backups                                                                   |
| Compliance            | Data processing agreements with Infomaniak and Stripe, record of processing activities (revDSG), retention rules per document type                                                                                               |

## As built (deviations from the original plan)

- Tokens carry `sub`, `tenant_id`, `role` and `sid` (session id). Outside production the API creates an ephemeral
  signing key with a unique key id per start; production needs a stable key from `pnpm --filter @clinks/api keys`.
- The API connects as `clinks_api` (member of `clinks_app`) and runs every tenant read and write in
  `inScope(db, { tenantId, userId }, …)`, which sets the scope for row-level security. Secrets live in the `auth`
  schema and are never published to PowerSync.
- Sync: `POST /sync/write` applies one client transaction atomically; streams filter by the `tenant_id` claim plus
  active membership and read permission. `@powersync/web` is loaded only when `VITE_API_URL` is set; without it the
  app runs fully on the in-browser mock.
- CI on GitHub runs three jobs: `verify`, integration tests against a Postgres service, and Playwright e2e on the mock.
- Production must set `TRUST_PROXY=true` behind Caddy so rate limits see the client IP.

## Risks and open decisions

| Risk or decision                                                                                                          | Impact                                | Plan                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| SvelteKit 3 is a new major; prototype is on 2.70                                                                          | Migration work in phase 1             | Migrate first, before new code; stay on 2.70 if a blocker appears                                                                    |
| Infomaniak's managed PostgreSQL may not allow logical replication                                                         | PowerSync cannot connect              | Ask in phase 0; fallback is Postgres on its own Infomaniak instance with WAL archiving                                               |
| Own login means we own its security                                                                                       | Mistakes in auth are costly           | Use proven libraries only (argon2, jose, oslo), no own crypto; auth tests for every rule; external penetration test before the pilot |
| Customers later ask for SSO (Microsoft, Google)                                                                           | Extra work                            | Keep tokens standard (JWT + JWKS) so an OIDC login can be added to the same API later                                                |
| Infomaniak Object Storage supports SSE-C but not SSE-KMS ([feature matrix](https://docs.infomaniak.cloud/s3aas/features)) | No managed per-object keys            | Rely on the encrypted cluster; add SSE-C with our own keys for the most sensitive documents if required                              |
| PowerSync Open Edition is FSL-licensed, self-hosting docs marked beta                                                     | License terms, less documentation     | Read the license once; pin the image; keep sync logic behind the repository layer                                                    |
| PostgreSQL 19 support in PowerSync not yet confirmed                                                                      | Upgrade later                         | Start on 18, upgrade after PowerSync lists 19                                                                                        |
| Stripe: TWINT has a CHF 5,000 limit and onboarding rules ([TWINT docs](https://docs.stripe.com/payments/twint))           | Large annual plans may fail via TWINT | Use eligible payment methods for the merchant and subscription. Stripe excludes B2B payments from TWINT.                             |
| Offline conflicts on the same record                                                                                      | Lost edits                            | Revisions per row, last write wins per field, care notes append-only                                                                 |
| Browser storage can be evicted (Safari)                                                                                   | Unsynced writes lost                  | Request persistent storage, show unsynced count, warn before sign-out                                                                |
| Health data on staff devices                                                                                              | Data protection                       | Working window only, wipe on sign-out, server-only data class for sensitive notes                                                    |

- [x] Responsive Bedienung und zugängliche Navigation in Pflege, Büro, Einstellungen und öffentlicher Web-App geprüft.
- [x] Kompakte Spitex-Einsatzplanung: Personen als Zeilen mit Tages- und Wochenlast, offene Einsätze als erste Zeile (Höhe verstellbar) und als einblendbare, verstellbare Liste zum Ziehen, Mitarbeitenden-Spalte verstellbar bis zum Avatar mit Details beim Hover, Woche, Zoom und Freigabe in einer Werkzeugleiste, Wochenauslastung als Seitenpanel.
- [x] Wiederkehrender Spitex-Bedarf und einzelne Tätigkeiten im Kalender. [Ablauf und Migration](product/spitex-freigabe.md#tätigkeit-bedarf-und-einsatz)

- [x] Fehlertolerante Suche in langen Auswahllisten der Web-App auf Desktop und Handy.
- [x] Kontakte über feste Rollen und einen verwalteten Merkmal-Katalog einordnen statt über freie Tags. [Plan](product/kontakt-merkmale.md)
- [x] Party-Modell: eine Identität mit mehreren Rollen, typisierten Kontaktpunkten, Adressen und Arbeitsverhältnissen statt des flachen Kontakts. [Modell](product/party-modell.md)
- [x] Arbeitsverhältnisse und Versicherer sind typgesichert. Haupteinträge rücken beim Löschen oder Verschieben nach. Demo-Patientenverträge bleiben beim Zusammenführen erhalten.
- [x] Kontaktpunkte mit Bezeichnung und Adressen mit Zusatz und Land werden pro Kontext und Arbeitsverhältnis gepflegt. Jeder Bereich hat einen Haupteintrag. [Ablauf](product/party-modell.md#in-der-web-app)
- [x] Beziehungen, Arbeitsverhältnisse und Merkmale lassen sich aus der Kontaktansicht gezielt ergänzen.
- [x] Leere Zusatzfelder und Adressen im Kontaktformular über «Feld hinzufügen» einblenden.
- [x] Kontaktansicht einheitlich: Einträge als Wert-, Untertitel- und Menüzeile, leere Bereiche und Seitenkarten ausgeblendet und über «Feld hinzufügen» bei den Stammdaten eingeblendet.
- [x] Einstellungen Videothek und Online-Buchung gegliedert: Schalter mit Erklärung, Buchungsregeln in benannten Gruppen. Leere Redaktion und Videoangebote führen mit Hinweis und Weg zum nächsten Schritt.
- [x] Spitex-Schulungen: Aktionen eines Plans im ⋯-Menü, Vorschau mit Einzahl und Schweizer Datum, Zugriffsoptionen der Redaktion als Schalter. «Abbrechen» erscheint in Medien- und Newsletter-Dialogen wieder als Text statt als Schlüssel.
- [x] Demo-Backend getrennt: ein `Backend` pro Build, Demo-Code nur per `import()` und nicht im Produktiv-Build (Build-Prüfung), Dienste als Schnittstelle mit Remote- und Demo-Umsetzung statt verstreuter `client ? :`-Zweige.
- [x] Neuere Module angeglichen: Buchungseinstellungen, Verträge und Videoangebote nutzen `Choice`, `Switch`, `Checkbox` und Tailwind statt nativer Auswahl und eigenem CSS; einheitlich `workspace` statt `w`/`ws`; Medien-Services der API in `services/media/`.
- [x] Datenbankzeilen der API über geprüfte Abbildungen statt `as unknown as` (Rechnungen, Kampagnen, Freigaben, Termine), Medientypen zusammengesetzt statt `extends`. QR-Codes verwerfen veraltete Ergebnisse, die Aufgabenansicht übernimmt Änderungen ohne `$effect`.
- [x] Aufräumen nach dem Architektur-Review ([#283](https://github.com/besart951/clinks/issues/283)): Domain-Typen nach Fachbereich statt in `types.ts`, ohne Importzyklen (Prüfung in `pnpm verify`); Abnahme-Skripte der Videothek unter `tools/media-pilot`; TimeGrid, Kalenderseite, Physio-Akte und Tourenplan in Komponenten und Modelle aufgeteilt.
- [x] Ankunftsfenster als Orientierung ([#491](https://github.com/besart951/clinks/issues/491)): Ein Einsatz landet beim Ziehen dort, wo er losgelassen wird, auch vor oder nach dem Fenster; die Vorschau sagt «ausserhalb».
- [x] Zwei-Faktor-Pflicht pro Mandant ([#507](https://github.com/besart951/clinks/issues/507)): Schalter unter Einstellungen › Team; ohne zweiten Faktor trägt das Zugangstoken keinen Mandanten, die App führt durch die Einrichtung. Abschalten des eigenen Faktors ist gesperrt, solange ein Mandant ihn verlangt.
- [x] Webreview · Seiten, Buchungswidget und Dialoge im Webinventar mit Desktop- und Mobilansicht nachführen und neue Fundstellen automatisch melden. [#635](https://github.com/besart951/clinks/issues/635)
- [x] Rate-Limits in Postgres ([#508](https://github.com/besart951/clinks/issues/508)): `auth.rate_limits` (unlogged) statt Speicher des Prozesses; Zähler überleben Neustarts und gelten über mehrere API-Instanzen. `enforceRateLimit` ist asynchron.
- [x] Kein Schlüsselwechsel für `STORAGE_SECRET_KEY` vor dem Produktivbetrieb ([#509](https://github.com/besart951/clinks/issues/509), [#515](https://github.com/besart951/clinks/issues/515)): Der Schlüsselring aus #509 ist wieder entfernt, ein neuer Schlüssel macht Versiegeltes unlesbar. Vor dem ersten echten Wechsel neu planen.
- [x] Zugriffsprotokoll ([#510](https://github.com/besart951/clinks/issues/510)): Das Öffnen einer Patienten- oder Klientenakte steht als `party.opened` in der Aktivität, höchstens einmal pro Person und Akte in 30 Minuten; offline geöffnete Akten werden nachgemeldet.
- [x] Webreview · Terminraster und Suche mit der Tastatur bedienen, Vorschauen im Sichtbereich halten, Kontraste und Touchflächen verbessern. [#636](https://github.com/besart951/clinks/issues/636)
- [x] Fehlerprotokoll ([#511](https://github.com/besart951/clinks/issues/511)): Die Web-App meldet unbehandelte Fehler ohne Personen- und Mandantenbezug an `POST /client-errors`; der Betreiber sieht sie gebündelt unter `/#/admin`.
- [x] Betriebshandbuch und Dependabot ([#512](https://github.com/besart951/clinks/issues/512)): [docs/ops/betrieb.md](ops/betrieb.md) für fehlerhafte Migration, Ausfall, Schlüssel und Verdacht auf Zugriff; wöchentliche Aktualisierungsvorschläge.
- [x] Komponenten-Wächter in `pnpm verify` ([#475](https://github.com/besart951/clinks/issues/475)): höchstens 4 Props, 8 Zustandsfelder und 400 Zeilen pro Komponente; heutige Ausnahmen als Liste, die nur schrumpfen darf.
- [x] Newsletter-Anmeldung, Einwilligung, einmalige Bestätigung, abgelaufene Links und Abmeldung mit freiwilliger Rückmeldung. [#633](https://github.com/besart951/clinks/issues/633)
- [x] Übungsredaktion nach Entwurf ([#305](https://github.com/besart951/clinks/issues/305)): Inhalte als Liste, Titel und Kurzanleitung direkt im Text, Sprache als Pille, Eigenschaften als Chips, Playlist-Reihenfolge per Ziehen (`SortableList`), Zugriff als Schalter mit Hilfe hinter dem «i» und abhängigen Optionen darunter; Lesende sehen den Entwurf als Text.
- [x] Design nach Vorlage ([#457](https://github.com/besart951/clinks/issues/457)): Seitenleiste auf hellgrauer Fläche mit der aktiven Seite als Pille, getönten Badges und Testphase, Dunkel, Sprache und Person im Fuss; Seitenkopf in einer Zeile mit Beschreibung hinter dem «i»; Ansichten als Segment-Schalter; Kalender mit getönten Chips, Dichte statt Zoom, Blöcken nach Person mit Kürzel und Schalter «Physio | Spitex» neben dem Titel.
- [x] Kalender als ein Ort für Termine, Einsätze und Aufgaben ([#443](https://github.com/besart951/clinks/issues/443)): Ansichten Kalender · Team · Liste · Board als Tabs, Zeitraum als eigener Schalter, Typ- und Filter-Chips, Zustand in der Adresse; Spitex-Tourenplan als «Team», eigene Einsätze in der Liste, Aufgaben als Chips und Kanban, Termin-Board nach Status; /spitex, /visits und /planner leiten um. [Ablauf](product/kalender.md)
- [x] Videothek mit lesbaren Angeboten, Medienkarten und zugänglicher Wiedergabe im Physio-Katalog und für das Spitex-Team. [#632](https://github.com/besart951/clinks/issues/632)
- [x] UX-Audit Folgen ([#420](https://github.com/besart951/clinks/issues/420), [#421](https://github.com/besart951/clinks/issues/421)): Aufgaben, Termine und Redaktionseinträge für Lesende als Text statt gesperrter Formulare (`ValueList`); Sollzeit mit «gültig ab» als Verlauf je Person (`employee_target_times`), Zeitkonten, Lohnexport und Planung rechnen jeden Tag mit der dann gültigen Sollzeit.
- [x] UX-Audit Phase 5 ([#345](https://github.com/besart951/clinks/issues/345)): ein Speichermodell (Einzelwerte sofort mit «Rückgängig», Gruppen mit Knopf); Mahnwesen als Zusammenfassung mit eigenem Verzugszins; Profil mit Angaben zuerst und aufklappbarem Passwort; Merkmale inline mit Ziehgriff; Abo als Kompaktkarte mit Vergleich auf Wunsch; Dokumentenspeicher mit empfohlener Option; Schalter immer rechts (`SwitchRow`); Finanzen › Buchhaltung und «Auswertungen» klar getrennt und gegenseitig verlinkt.
- [x] Öffentliche Unterschrift mit Pflichtfeldführung, Zeichenfläche bei Drehung sowie Abschluss und sicher geleertem Empfangsbildschirm. [#631](https://github.com/besart951/clinks/issues/631)
- [x] UX-Audit Phase 4 ([#344](https://github.com/besart951/clinks/issues/344)): Akten mit Zusammenfassung und einer Primäraktion, Listen mit FilterBar und Karten am Telefon, Rechnungseditor mit fester Aktionsleiste, Start mit gebündelten Hinweisen, Mail-Vorlagen mit Platzhalter-Chips, seltenere Seiten beruhigt; Kalender, Einsatzplanung und «Meine Einsätze» am Telefon mit einer Bedienzeile, Listen pro Person und Karten auf einen Blick; Spitex-Monate gesammelt abschliessen.
- [x] UX-Audit Phase 3 ([#343](https://github.com/besart951/clinks/issues/343)): `fieldMode` als eine Stelle für bearbeitbar, Text oder verborgen (mit Selbstschutz für eigene Rolle, Sollzeit und letzten Administrator); Stift bei Bearbeitbarem, Read-only als Text; Pensum an Ort und Stelle; Team-Tabelle inline; «Nur Ansicht» im Seitenkopf.
- [x] UX-Audit Phase 2 ([#342](https://github.com/besart951/clinks/issues/342)): Formate für AHV, Telefon (+41 als Standard, Ausland als E.164), CHF, Prozent, IBAN, GLN und ZSR in Domain, Formularen und Inline-Feldern; Adressen mit PLZ → Ort aus dem amtlichen Ortschaftenverzeichnis ([Quelle](ops/plz-verzeichnis.md)); Fehler erst nach der Interaktion (`:user-invalid`) mit Formathinweis und Ansage.
- [x] Rechnungen und Dateilinks mit geprüfter Vorschau, Download und klaren Hinweisen bei abgelaufener Freigabe. [#630](https://github.com/besart951/clinks/issues/630)
- [x] UX-Audit Phase 1 ([#341](https://github.com/besart951/clinks/issues/341)): gemeinsame Bausteine FilterBar, ResponsiveTable, StatTile, Bereichslinks und Tabs mit Blende, Toggletip als Peek, EntrySection, RowActions und DangerZone, eine Optik für Auswahlfelder.
- [x] UX-Audit Phase 0 ([#340](https://github.com/besart951/clinks/issues/340)): Termine und Einsätze nennen zuerst die Person, Badges nur für Abweichungen, Hilfetexte im ⓘ-Toggletip, Medien als eigener Navigationseintrag, Einstieg nach Rolle mit Rückweg aus «Kein Zugriff», Meldungen in der Handy-Leiste, Rechnungsvorschläge ohne Doppel.
- [x] Issue-Prozess: Vorhaben, Phasen, Massnahmen und Entscheide als GitHub-Issues mit Meilensteinen und Abhängigkeiten; UX/UI-Audit als Vorhaben #339 erfasst. [Ablauf](ops/issues.md)
- [x] Absicherung UI: automatische Layout-Prüfung aller Seiten und Hauptdialoge bei 390 und 1440 px (kein Überlauf, nichts abgeschnitten) und UX-Regeln im Designsystem; Tarifkatalog mobil ohne Überlauf.
- [x] Termin-Dialog ruhig: Schnellwahl, Dauer-Chips, «Mir zuweisen» und «Ändern» stehen immer da statt beim Überfahren aufzuklappen; Tätigkeit mit sichtbarem Label.
- [x] Blau als Aktionsfarbe: Knöpfe, Schalter, Auswahl und Fokusring in hellem und dunklem Theme statt Graphit.
- [x] Online-Buchung · Wochenplan mit Tageszeilen (Schalter, Stunden, Zeitblöcke, Zeitachse), Stunden pro Woche, verfügbaren Tagen, Vorlagen und Übertragen auf Mo–Fr oder alle Tage.
- [x] E-Mail-Einstellungen · Überblick als Kacheln, Sprungmarken zu den Abschnitten, Ablage-Adresse mit Ausgehend/Eingehend, Absender je Art in eigener Spalte, Terminmails mit Live-Vorschau aus derselben Vorlage wie der Versand, leerer Zustand für Newsletter-Formulare.
- [x] Online-Buchung · Einstellungen als Karten mit Erklärung, Status- und QR-Spalte daneben (auf dem Handy oben), Einheiten im Feld, Regeln als Satz, Benachrichtigungsadressen als Chips; der Aktiv-Schalter speichert sofort.
- [x] Spitex · Pflegedokumentation: Medikationsplan, Pflegeziele, Vitalwerte mit Grenzwerten und Verlauf, Wunddokumentation und Pflegebericht; Vitalwerte im Einsatz auf dem Handy. [#325](https://github.com/besart951/clinks/issues/325)
- [x] Physio-Abrechnung · Tarifstruktur 2026 mit Taxpunktwerten pro Kanton, Prüfung vor dem Stellen, generalInvoice-5.0-XML und Rückforderungsbeleg mit QR-Zahlteil; Tiers payant bis zum Vermittler gesperrt. [#326](https://github.com/besart951/clinks/issues/326)
- [x] Online-Buchung · Behandlung, Kalender und Bestätigung als kompakte Karten mit Firmenfarbe, schmaler Einbettung und dunkler Ansicht. [#629](https://github.com/besart951/clinks/issues/629)
- [x] Auswertungen · Umsatz, Debitoren nach Alter, Auslastung pro Person, nicht verrechnete Termine und Überfällige mit XLSX-Export. [#323](https://github.com/besart951/clinks/issues/323)
- [x] Auswertungen · Monatsumsatz mit Vormonat und Vorjahresmonat in CHF und Prozent vergleichen. Im laufenden Monat gilt der gleiche Stichtag, bei kürzeren Monaten deren Ende. [#683](https://github.com/besart951/clinks/issues/683)
- [x] Ersteinrichtung und Zugang · Einladung und Ablauf, Zweitfaktor, Rückkehr aus ungültigen Codes, Passwortlink und Fokus je Schritt geprüft. [#628](https://github.com/besart951/clinks/issues/628)
- [x] Spitex · Leistungen pro Einsatz gegen die ärztliche Verordnung erfassen, KLV-Minuten pro Monat auswerten und den Monat mit Begründung abschliessen. [#324](https://github.com/besart951/clinks/issues/324)
- [x] Zeiterfassung · Konten mit Überzeit-Saldo, Ferien, Feiertagen des Arbeitskantons und Lohnexport als CSV. [#322](https://github.com/besart951/clinks/issues/322)
- [x] Zeiterfassung · Tagesdetails einer Person als Seitenleiste mit Freigeben und Zurückgeben. [#320](https://github.com/besart951/clinks/issues/320)
- [x] Zeiterfassung · Team-Freigabe in festen Spalten (Ist/Saldo, Status, Aktionen) mit Spaltenköpfen. [#316](https://github.com/besart951/clinks/issues/316)
- [x] Anmeldung und Registrierung · Kontrastreiche Zugangskarte mit Passwortanzeige und fokussierten Feldfehlern, Demo-Konten bei Bedarf. [#627](https://github.com/besart951/clinks/issues/627)
- [x] Zeiterfassung · Freigeben im Team-Tab als beschrifteter Button statt Haken-Quadrat. [#314](https://github.com/besart951/clinks/issues/314)
- [x] Zeiterfassung · Stempeluhr, Tageszeiten mit ArG-Pausenhinweis, Wochenabgabe und Team-Freigabe. [#312](https://github.com/besart951/clinks/issues/312)
- [x] Audit-Fehler auf main behoben: PDF-Versiegelung, Posteingang, Medien-Worker, Plan-Desk, Sync-Stücke, Checkout-Fenster, Rate-Limiter, Gast-Dialoge, DOCX-Kodierung, Tabs. [#310](https://github.com/besart951/clinks/issues/310)
- [x] Meldungen, Aktivität und Hilfe · Lesestatus und Zeitangaben abgesetzt, lange Einträge umgebrochen, leere Suche zurücksetzbar, Fragen mit Tastatur aufklappbar. [#625](https://github.com/besart951/clinks/issues/625)
- [x] Termin erfassen: Art, Status und Leistung per Klick, Schnellwahl für die Tätigkeit, Dauer-Chips, Einsatzort von der Klientin, Überschneidungen im Kopf und Zusammenfassung im Fuss. [#303](https://github.com/besart951/clinks/issues/303)
- [x] Dokumente: Ordnergrössen im Baum als rechtsbündige Spalte, in KB, MB oder GB. [#301](https://github.com/besart951/clinks/issues/301)
- [x] Dokumente: Schnellzugriff, Ordnerbaum mit Anzahl und Grösse je Ordner, Speicherkarte mit Belegung nach Ordner, Typfilter. [#297](https://github.com/besart951/clinks/issues/297)
- [x] Kampagnen · Inhalt, Vorschau, Empfänger und Freigabe gegliedert, lokale Planungszeit und fehlende Angaben geprüft. Vorlagen mobil lesbar. [#624](https://github.com/besart951/clinks/issues/624)
- [x] Vorlageneditor: Unterzeichnende mit Feldern per Klick, Unterschriften-Übersicht unter dem Blatt, Gültigkeit als Auswahl, Inspektor haftet unter der Leiste. [#296](https://github.com/besart951/clinks/issues/296)
- [x] Rechnungseditor: Blatt auf abgesenkter Fläche, Inspektor mit eigener Scrollfläche, IBAN direkt hinterlegbar, Positionen kompakt mit Vorschlägen. [#295](https://github.com/besart951/clinks/issues/295)
- [x] Planner: Das Aufgabenfenster sperrt die Seite auf dem Desktop nicht mehr; angedockt ist die Breite verstellbar und das Board rückt zur Seite. [#293](https://github.com/besart951/clinks/issues/293)
- [x] Mail · Unterhaltungen mit aufklappbaren Nachrichten und lesbaren Adressen, kompakter Editor mit sichtbaren Aktionen und geprüfter Entwurfswiederherstellung. [#623](https://github.com/besart951/clinks/issues/623)
- [x] Ein sichtbar gewordenes Skeleton bleibt mindestens 400 ms stehen; Antworten unter 300 ms erscheinen ohne Wartezeit. [#289](https://github.com/besart951/clinks/issues/289)
- [x] Skeletons erscheinen erst nach 300 ms und blenden dann ein; schnelle Antworten zeigen keine Ladeanzeige. [#287](https://github.com/besart951/clinks/issues/287)
- [x] Verträge: Vorlagen als Karten mit Vorschau der ersten Zeilen (Liste und «Vertrag erstellen»), Kopier-Icon im Feld des Unterschriftslinks, «Erinnern» und «Link widerrufen» als Icon-Knöpfe. [#285](https://github.com/besart951/clinks/issues/285)
- [x] Mobile Zeiterfassung mit aufklappbaren Tagesdetails direkt unter der gewählten Wochenzeile und Rückkehr per Escape. [#622](https://github.com/besart951/clinks/issues/622)
- [x] Dokumente: Versionen, Kontaktverknüpfung und Namensdialog als eigene Komponenten; die Seite hält noch 8 Zustandsfelder. [#282](https://github.com/besart951/clinks/issues/282)
- [x] Feinschliff aus dem Seitendurchgang: Felder auf dem Handy mit Label über dem Wert, Abo-Knöpfe auf einer Höhe, Aktivitätsfilter paarweise, Passwortformular mit eigener Knopfzeile, lesbare Demo-Mails. [#275](https://github.com/besart951/clinks/issues/275)
- [x] Optionskarten als eine Komponente (`OptionCards`) für Versandart, Newsletter-Adresse, Speicheranbieter und Vertragszustellung; Video-Upload der Redaktion mit Designsystem-Feldern; gesperrte Kanalwahl der Terminmails entfernt. [#274](https://github.com/besart951/clinks/issues/274)
- [x] Kontaktverzeichnis mit kompakter Liste, geprüfter Feldwahl und CSV-Vorschau mit Fehlern pro Eintrag. [#621](https://github.com/besart951/clinks/issues/621)
- [x] Finanzen: negative Beträge als «− CHF 244.54», MWST-Guthaben benannt, Titel der neuen Rechnung in normaler Schrift, Bemerkungsfeld beschriftet. [#273](https://github.com/besart951/clinks/issues/273)
- [x] Dokumente: Die Dateiliste richtet sich nach ihrer eigenen Breite (Container-Abfragen), die Vorschau belegt ihre Spalte nur bei markierter Datei, Ordnerkacheln behalten eine Mindestbreite. [#272](https://github.com/besart951/clinks/issues/272)
- [x] Einstellungen › Firma: Mahnwesen pro Stufe gegliedert, Labels brechen um statt abzuschneiden, leere Felder nennen den Standard («Standardtext», «Person, die sendet»). [#271](https://github.com/besart951/clinks/issues/271)
- [x] Navigation und globale Suche mit ausgerichteten Symbolen, eindeutiger Arbeitsbereichsauswahl und geprüftem Fokusrücksprung. [#620](https://github.com/besart951/clinks/issues/620)
- [x] Konto-API nach Fähigkeiten: Abo in der App, Konto löschen und Plattform-Backoffice gibt es nur, wo ein Backend sie ausführt; der Server-Build verweist für das Löschen an den Support. Die Demo-Konto-API liegt in `demo/`, der Fehlertyp heisst `ApiError`. [#270](https://github.com/besart951/clinks/issues/270)
- [x] Optionale Aufgabendetails bei der Erfassung und den Leistungszeitraum neuer Rechnungen bei Bedarf bearbeiten.
- [x] Gemeinsamer PDF-Renderer für A4-Verträge, PDF-Formularfelder und Unterschriftsnachweise mit Word-Import. [#204](https://github.com/besart951/clinks/issues/204)
- [x] Webreview · Gestaltungsregeln und Bildvergleiche aller acht Webphasen mit [Prüfprotokoll](design-system/web-abnahme.md). [#637](https://github.com/besart951/clinks/issues/637)
- [x] Spitex · Persönliche Anleitung beim Tippen und Drehen über der Aktionsleiste halten und die Medikationsansicht nach Grössenwechseln prüfen. [#729](https://github.com/besart951/clinks/issues/729)
- [x] Physio-Verträge aus eigenen Textvorlagen ausstellen, am Empfang oder zu Hause im Web unterschreiben und das signierte PDF in der Patientenakte durchblättern oder herunterladen. Bei neu erfassten Patient:innen lädt die Vertragsliste nach der Synchronisation automatisch. [Ablauf](product/vertraege.md)

- [x] Online-Buchung in der Praxis einrichten, Terminkonflikte vor Ferien anzeigen und Anfragen freigeben. [#199](https://github.com/besart951/clinks/issues/199)
- [x] Gäste buchen Einzeltermine oder Serien mit E-Mail-Bestätigung und verwalten ihre Termine über den persönlichen Buchungslink. [#200](https://github.com/besart951/clinks/issues/200)
- [x] Online-Buchungen und Praxisfreigaben bleiben bei Vorlagenänderungen gültig. Terminmails verwenden die Zeitzone der Praxis. [#253](https://github.com/besart951/clinks/issues/253)
- [x] Öffentliches Buchungswidget mit eigenem Build, auf das Widget begrenzter iframe-Freigabe und anonymem Terminablauf. [Online-Buchung](product/online-buchung.md)
- [x] InfraLink leitet alle Pfade an den Pilot-Gateway weiter und sperrt die Einbettung. [#254](https://github.com/besart951/clinks/issues/254)
- [x] Buchungs-API mit E-Mail-Bestätigung, Praxisfreigabe, Serien, Vertragsausstellung und Selbstverwaltung ([#198](https://github.com/besart951/clinks/issues/198)).
- [x] Universelles Vertragsmodell, versionierte Vorlagen, Signaturreihenfolge und Migration vorhandener Physio-Originale mit fachbereichsbezogener Zugriffskontrolle (#203).
- [x] Online-Buchung · Verfügbarkeiten, Schweizer Feiertage und zeitlich begrenzte, überlappungsgeschützte Reservierungen ([#197](https://github.com/besart951/clinks/issues/197)).

- [x] Vertrags-API mit versionierten Vorlagen, mehreren Unterzeichnenden, optionalem E-Mail-Code und versiegeltem PDF im privaten Objektspeicher (#205).
- [x] Vertragsstudio mit Word-Import, PDF-Formularen, wiederverwendbaren Unterschriften und bereichsgeschützten Vertragsakten. [#206](https://github.com/besart951/clinks/issues/206)

- [x] Gäste unterschreiben Verträge im Browser oder am Empfang über ihren eigenen Link mit geführten Pflichtfeldern, optionalem E-Mail-Code und PDF-Nachweis. [#207](https://github.com/besart951/clinks/issues/207)
- [x] Gemeinsame Produktauswahl beim direkten Aufruf von www.clinks.ch. [#395](https://github.com/besart951/clinks/issues/395)
