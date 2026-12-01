# Physio-Verträge

## Am Empfang

In der Physio-Patientenakte unter **Verträge** kann die Praxis eigene Vorlagen mit Titel und Vertragstext anlegen. Eine Vorlage gilt für den Mandanten. Beim Erstellen eines Vertrags lässt sich ihr Text für den einzelnen Patienten anpassen. Das Ausstellen fixiert Praxisname, Patientenname und die angezeigte Fassung. Spätere Vorlagenänderungen wirken nur auf neue Verträge.

Den Unterschriftslink direkt nach dem Ausstellen kopieren und der vorgesehenen Person über den vereinbarten Kanal geben. Der Link ist 24 Stunden gültig. Wer ihn besitzt, kann diesen Vertrag lesen und einmal unterschreiben. Bei falschem Empfänger den Link in der Akte widerrufen. Bei verlorenem Link einen neuen Vertrag ausstellen und den alten Link widerrufen.

## Auf dem Tablet oder zu Hause

Die Person öffnet den Link auf ihrem eigenen Gerät oder in einem separaten Patienten-Browserprofil am Empfang. Eine angemeldete Praxissitzung bleibt Mitarbeitenden vorbehalten. Die Person liest den Vertrag, gibt Namen und Ort an, unterschreibt mit Finger, Stift oder Maus und bestätigt den Abschluss. Eine Internetverbindung ist erforderlich. Bricht die Verbindung beim Unterschreiben ab, das Formular geöffnet lassen und **Erneut versuchen** wählen. Wurde die Unterschrift bereits gespeichert, erscheint die Bestätigung mit dem ursprünglichen Zeitpunkt. Pro Vertrag gibt es ein unterschriebenes PDF. Nach dem Schliessen des Formulars kann die Praxis den Status in der Patientenakte prüfen.

## Ablage und Nachweis

Bei erfolgreichem Abschluss enthält das PDF die unveränderte Fassung, die Vertragskennung, die eingebettete Handschrift, den angegebenen Namen und Ort sowie die Serverzeit mit Schweizer Zeitzone. Der Ort ist eine Eigenangabe. Mitarbeitende mit Physio-Leserecht können das PDF in der Patientenakte abrufen. Erstellen und Widerrufen benötigen Physio-Schreibrecht.

Der Server speichert das abgeschlossene PDF mit seiner SHA-256-Prüfsumme in der mandantengeschützten PostgreSQL-Datenbank. Das Datenbank-Backup umfasst damit auch diese Verträge. Die Unterschrift wird als Bestandteil des Vertrags gespeichert. Im Demo-Modus sind Verträge auf den lokalen Browser beschränkt.

In der Patientenakte öffnet «PDF-Vorschau» das archivierte, signierte Original direkt im Dialog. Mehrseitige Verträge lassen sich durchblättern. «Signiertes PDF herunterladen» speichert eine Kopie.
