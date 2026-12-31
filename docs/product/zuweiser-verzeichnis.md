# Zuweiser-Verzeichnis

Die Patientenerfassung durchsucht die aktiven Zuweiser des eigenen Mandanten nach Namen, Ort, GLN und ZSR.
Ein neuer Zuweiser kann als Person oder Organisation direkt mit der Patientenakte gespeichert werden.
Die Suche und Erfassung benötigen keinen externen Registerdienst. Die Angaben werden durch die Praxis gepflegt
und erhalten keine amtliche Bestätigung durch CLinks.

## Eigene Daten importieren

Unter Kontakte den CSV-Import öffnen und «Als Zuweiser importieren» aktivieren. Die Datei darf UTF-8,
Komma oder Semikolon als Trennzeichen verwenden. Die üblichen Kontaktspalten werden unterstützt. Optional
sind GLN, ZSR, Institution und Fachrichtung. Für Personen eine Spalte «Nachname» verwenden, für
Organisationen «Firma» ohne Nachname. Beispiel mit erfundenen Daten:

```csv
Vorname;Nachname;Firma;Telefon;Strasse;PLZ;Ort;GLN;ZSR;Institution;Fachrichtung
Alex;Beispiel;;031 555 12 12;Teststrasse 1;3000;Bern;;;Praxis Beispiel;Allgemeinmedizin
;;Klinik Beispiel;;;;;;;;
```

Vor dem Import werden ungültige GLN und ZSR angezeigt. Bereits als Zuweiser vorhandene Datensätze mit
derselben GLN, ZSR oder derselben Kombination aus Name, Ort und Kontaktart werden übersprungen.
Die ZSR wird ohne Leerzeichen und Punkte gespeichert. Prüfen Sie übersprungene oder mehrdeutige Einträge
bei Bedarf im Kontaktverzeichnis.

## Externe Grunddaten

Die [Partner-refdatabase von Refdata](https://www.refdata.ch/de/partner/abfrage) bietet kostenlose Einzelabfragen.
Refdata beschreibt die Übernahme der Basisdaten durch Softwareanbieter in seinen
[Referenzierungsgrundsätzen](https://www.refdata.ch/images/PDF_DE/Guide_Partner-refdatabase_DE.pdf).
Für einen vollständigen Download ist eine Anmeldung im Developer Portal vorgesehen. Vor der Übernahme
sind die aktuellen Bezugsbedingungen und die Berechtigung zur Weiterverwendung zu prüfen.
Ein berechtigt bezogener und in die oben genannten CSV-Spalten umgewandelter Bestand kann importiert werden.
Eine GLN ersetzt keine ZSR; ZSR-Angaben müssen separat beschafft und geprüft werden.
