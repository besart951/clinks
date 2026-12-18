# Verträge

## Vorbereitung

Im Bereich **Verträge** verwaltet jede Organisation ihre Vorlagen und ausgestellten Verträge. Die Vorlage legt den Bereich fest, etwa Allgemein, Physio oder Spitex. Die Berechtigungen des Bereichs gelten auch für den Vertrag und sein PDF. Klinische Verträge erscheinen in der jeweiligen Akte.

Die Vorlagen stehen als Tabelle mit Suche und Bereichsfilter. **Neue Vorlage** fragt, womit man beginnt: leeres Dokument, Word-Datei, PDF mit Feldern oder Kopie einer Vorlage. Das Vorlagenstudio öffnet als eigene Ansicht: oben Titel, Bereich und Format, Speicherstatus, **Bearbeiten / Vorschau** und **Speichern**; links das Dokument mit gruppierter Werkzeugleiste; rechts die Tabs **Unterzeichnende**, **Felder** und **Layout & Versand**. Platzhalter erscheinen im Text als benannte Chips (über **Platzhalter**, `/` am Wortanfang oder getipptes `{{party.firstName}}`), Felder in der Farbe der unterzeichnenden Person. Die Vorschau füllt die Vorlage mit Beispieldaten. Im Vorlagenstudio lassen sich Texte gestalten, Word-Dateien importieren oder Felder auf eine hochgeladene PDF-Vorlage setzen. Für jede unterschreibende Partei wird eine Rolle mit eigenen Pflichtfeldern definiert. Das Studio unterstützt Unterschrift, Initialen, Ort, Datum, Text und Bestätigung. Änderungen erzeugen eine neue Vorlagenversion. Beim Ausstellen friert CLinks Dokument, eingesetzte Werte, Rollen und Felder ein.

## Vorlagenbibliothek

Beim Öffnen von **Verträge & Vorlagen → Vorlagen** oder **Vertrag erstellen** ergänzt CLinks fehlende Muster für Spitex, Physio und Personal in der aktiven Sprache. Es berücksichtigt den gewählten Bereich und die Schreibrechte. Eigene Vorlagen erscheinen zuerst. Archivierte Muster bleiben archiviert. Die allgemeine Auftragsbestätigung bleibt optional.

Unter **Verträge & Vorlagen → Vorlagen → Vorlagenbibliothek** Bereich und Sprache wählen, den Mustertext in der Vorschau prüfen und die gewünschten Vorlagen übernehmen. Die Bibliothek ist auch bei vorhandenen Vorlagen erreichbar. Sie enthält je eine Ausgabe auf Deutsch (Schweiz) und Englisch. Die Organisation bearbeitet ihre eigene Kopie im Vorlagenstudio. Ein erneuter Import derselben Ausgabe überschreibt weder Änderungen noch die Archivierung. Die früheren Kurzvorlagen bleiben als separate Dokumente erhalten.

| Bereich                 | Enthaltene Muster                                                                                                                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spitex                  | Pflegevertrag, Betreuung und Hauswirtschaft, Schlüsselübergabe, Informationsaustausch, administrative Vollmacht, Medikamentenmanagement, private Zusatzleistungen, Bargeld und Einkäufe, Hilfsmittel, Nachtbetreuung und Sitzwache |
| Physio                  | Behandlung, Informationsaustausch, Termine und Ausfälle, Selbstzahlung, MTT, Trainingsabo, Hausbesuch, Gruppen und Kurse, Therapiegeräte, therapeutische Aufnahmen                                                                 |
| In beiden Fachbereichen | Datenschutzinformation, Auskunft an Angehörige, elektronische Kommunikation, Vertretung Minderjähriger, Ratenzahlungen, Veröffentlichung von Bildern, Videothek und Heimübungen                                                    |
| Personal                | Monatslohn, Stundenlohn, Springer, Praktikum, Schweigepflicht, Dienstfahrzeug, Privatfahrzeug, Geräteübergabe, Weiterbildung, Nacht- und Pikettdienst                                                                              |

**Vor dem Einsatz** muss die Organisation die Muster an ihre Abläufe und kantonalen Vorgaben anpassen und rechtlich prüfen lassen. Insbesondere Tarife, Kostenbeteiligung, Datenempfänger, Formvorschriften und anwendbare Gesamtarbeitsverträge prüfen. Bei erforderlicher Schriftform die Eignung der Signatur klären. Die Datenschutzinformation auch ohne Unterschrift zugänglich machen. Eine Empfangsbestätigung dokumentiert ausschliesslich den Erhalt. Ein Widerruf einer erteilten Einwilligung muss der Organisation gemeldet und von ihr umgesetzt werden. Das Widerrufen eines offenen Unterschriftslinks betrifft nur diesen Link.

### Dokumente zusammen vorbereiten

**Aufnahmepaket** wählt den Pflege- oder Behandlungsvertrag und die Datenschutzinformation aus. Einwilligungen und Zusatzmodule lassen sich einzeln ergänzen. **Eintrittspaket** schlägt Monatslohn und Schweigepflicht vor. Für Stundenlohn die Auswahl anpassen. In der Akte unter **Vertrag erstellen** zeigt die Paketwahl die übernommenen Vorlagen. Jede Freigabe erzeugt einen eigenen Vertrag. **Nächstes Dokument prüfen** führt zum nächsten gewählten Dokument. Die ausstehende Auswahl gilt nur in der geöffneten Ansicht. Bereits ausgegebene Dokumente bleiben in der Akte.

### Platzhalter und Konditionen

Organisation, Adresse der Organisation, Name und Ausstellungsdatum stammen aus dem aktuellen Arbeitsbereich und der Akte. Die Versicherung ist im Studio über `{{party.insurer}}` verfügbar. Weitere Angaben wie `{{care.startDate}}`, `{{care.referencePerson}}`, `{{care.patientContribution}}`, `{{physio.referringDoctor}}`, `{{pricing.hourlyRate}}` und `{{employee.workload}}` trägt das Team beim Ausstellen ein. Eine Hausarztverknüpfung genügt beispielsweise nicht, um die zuweisende Stelle zu bestimmen. Im Studio erscheinen diese Angaben unter **Beim Ausstellen ausfüllen**. Ein für alle gleichbleibender Wert kann in der eigenen Vorlage anstelle des Platzhalters als Text eingetragen werden.

Nur die tatsächlich eingesetzten Felder werden abgefragt. Wiederholte Platzhalter verwenden denselben Wert. Das Team prüft die Werte vor dem Versand. Die API prüft Vollständigkeit, Zahlenformate und erlaubte Schlüssel. Die fachliche Richtigkeit beurteilt die Organisation. Die Absagefrist `{{booking.cancellationHours}}` wird, sofern vorhanden, aus den Buchungseinstellungen vorgeschlagen. Bei automatischer Buchung setzt der Server die dort konfigurierte Frist ein. Vorlagen mit weiteren offenen Eingaben sind von der automatischen Buchung ausgeschlossen.

Zur fachlichen Einordnung siehe [BAG zu Pflegeleistungen](https://www.bag.admin.ch/de/krankenversicherung-pflegeleistungen), [EDÖB zu Patientendaten](https://www.edoeb.admin.ch/de/faq-datenschutz), [Physioswiss zu Terminausfällen](https://physioswiss.ch/wp-content/uploads/sites/1/260319_de_gut-zu-wissen_nichterscheinen-patienten_final.pdf) und [SECO zum Vertragsabschluss](https://www.seco.admin.ch/de/faq-vertragsabschluss).

## Ausstellen und unterschreiben

Die Praxis wählt den Kontakt und die Vorlage, prüft den ausgefüllten Text und ordnet die Empfänger:innen zu. Je nach Vorlage können Praxis und Patient:in nacheinander oder parallel unterschreiben. Der Ausstellungsdialog bietet E-Mail, persönlichen Link und den Empfangsmodus. Eine Praxisunterschrift kann schon vorab geleistet werden.

Der persönliche Link öffnet die Unterzeichnung ohne Anmeldung. Bei aktiviertem E-Mail-Code wird das Dokument erst nach der Bestätigung sichtbar. Die Fortschrittsanzeige führt zur nächsten offenen Pflichtangabe. Bei einer PDF-Vorlage sind Felder zusätzlich direkt auf der betreffenden Seite anwählbar. Zum Unterschreiben stehen Zeichnen und eine handschriftliche Darstellung des eingegebenen Namens bereit. Eine bereits erfasste Unterschrift kann für weitere eigene Unterschriftsfelder übernommen werden.

Nach Ort und Einwilligung bestätigt die Person die Unterzeichnung. Bei unterbrochener Verbindung wiederholt **Erneut versuchen** dieselbe Einreichung. Bei mehreren Rollen zeigt der Abschluss, ob eine weitere Unterschrift aussteht. Über **Ablehnen oder Korrektur anfragen** lässt sich bei entsprechend konfigurierter Vorlage eine Rückmeldung an den Absender senden. Am Empfang entfernt **Fertig und Bildschirm leeren** den persönlichen Link und die eingegebenen Werte aus der aktuellen Ansicht.

## Ablage und Nachweis

Nach dem vollständigen Abschluss ist das versiegelte PDF in der Akte zum Lesen und Herunterladen bereit. Der Anhang im PDF dokumentiert Beteiligte, Zeitpunkte und Signaturinformationen. Die Anwendung verwendet eine einfache elektronische Signatur (EES). Für eine mögliche spätere qualifizierte Signatur (QES) existiert eine Providerschnittstelle. Bestehende Patient:innenlinks und archivierte PDFs bleiben nutzbar.

Die Praxis kann in den Einstellungen zur Online-Buchung eine geeignete Physio-Vorlage mit genau einer erforderlichen externen Rolle auswählen. Eine bestätigte Sofortbuchung bietet den dazugehörigen Vertrag direkt an. [Online-Buchung](online-buchung.md)
