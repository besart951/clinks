# Privater Schweizer Medienworker

API und Worker verwenden einen eigenen privaten Medienbucket. Vor der Produktivaktivierung die Datenflüsse im [Medienpilot](media-pilot.md) bestätigen. Der Operator stellt dem Medienworker den Datenbankzugang der API-Rolle bereit. Konfiguration für API und Worker kommt aus privaten Umgebungsdateien.

| Variable                                 | Verwendung                                                                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MEDIA_S3_ENDPOINT, MEDIA_S3_REGION       | Produktiv ist der genehmigte Ursprung auf s3.pub1.infomaniak.cloud / dc3-a vorgesehen, lokal ist ein Loopback-S3 für Tests zulässig.                                 |
| MEDIA_S3_BUCKET                          | Eigener privater Bucket für Medien. Öffentliches Lesen und Auflisten sperren.                                                                                        |
| MEDIA_S3_ACCESS_KEY, MEDIA_S3_SECRET_KEY | Auf diesen Bucket beschränkte Rechte für Multipart, Lesen, Schreiben und Bereinigen.                                                                                 |
| MEDIA_QUOTA_BYTES                        | Grenze für reservierte und bestehende Originalbytes je Mandant über beide Fachbereiche hinweg. Default 5 GiB. Der Operator budgetiert Fassungen und Backups separat. |
| DATABASE_URL                             | Login als clinks_api, auch für den Worker.                                                                                                                           |

CORS erlaubt ausschliesslich die gewünschten Web-Ursprünge, PUT und den Header x-amz-checksum-sha256. Dauerhaft unvollständige Multipart-Uploads nach der eintägigen Reservierung über eine Bucket-Lebenszyklusregel als Ausfallsicherung abbrechen. Die Reinigung im Worker behandelt eigene abgelaufene Aufträge. Bei aktivierter Versionierung die Aufbewahrung für entfernte temporäre Objekte im gesonderten Medienbucket konfigurieren.

Der Upload besteht aus nummerierten Teilen zu 8 MiB, maximal 1 GiB pro Datei. Beim Fortsetzen vergleicht der Client die SHA-256-Prüfsummen der vorhandenen Teile. Nach Fertigstellung überprüft der Worker Format, Videospur, Auflösung und Laufzeit (maximal eine Stunde). Er erzeugt ein Poster und private HLS-Fassungen. Erst wenn alle Objekte gespeichert sind, legt eine PostgreSQL-Transaktion die redaktionelle Fassung an. Die spätere Veröffentlichung ist ein eigener Schritt.

Nach der Freigabe der Schweizer Datenflüsse den aktuellen Receiver aus diesem Release auf debi installieren (siehe [VPS-Betrieb](../../infra/production/debi/README.md)). Die fünf MEDIA_S3-Werte im bestehenden GitHub-Environment-Secret CLINKS_PROVIDER_ENV ergänzen. Der nächste Main-Release baut den separaten Worker und startet ihn mit der privaten Datenbankverbindung und den dedizierten Medienzugangsdaten. Fehlt die Medienkonfiguration, läuft der normale Release weiter. Wird sie entfernt, stoppt der Release auch den bisherigen Worker. API und Worker müssen denselben Medienbucket verwenden.

Bei einem Workerwechsel laufende Aufträge auslaufen lassen. Abgelaufene Arbeitsaufträge erhalten eine neue Lease und einen neuen Ausgabepräfix. Ein veralteter Worker kann keine fertige Fassung überschreiben. Die bei einem Fehler angelegten Ausgabedateien werden nur nach dem Abgleich des aktuellen Auftrags entfernt.
