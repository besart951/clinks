# Videoangebote in der Schweizer Pilotphase

Für Entwicklung und CI werden synthetische Identitäten und Zahlungen verwendet. Der produktive Anbieterweg ist gesperrt. Für die Installation auf debi liegen keine geprüften Schweizer Datenflussnachweise für die Zahlungsabwicklung und den Belegversand vor. Das Freischalten der Videothek, eine persönliche Einladung und bereits bezahlte Perioden sind unabhängig vom Verkauf.

## Verkäufer und Abrechnung

Der Pilot bildet eine einzelne Praxis als Verkäufer, Zahlungsempfänger und Belegaussteller auf ihrem eigenen verbundenen Händlerkonto ab. Für den Testbetrieb provisioniert der Betreiber pro Mandant und Fachbereich ein separates, freigegebenes Profil in `auth.media_merchants`. Dort stehen der freigegebene Verkäufername und die Kennung des für die Tests eingerichteten Kontos. Verkaufsmitarbeitende können ausschliesslich ihr freigegebenes Profil wählen. Die Checkboxen für öffentlichen Katalog und Verkauf aktivieren die Angebotsanzeige. Ein Checkout benötigt zusätzlich `checkout_approved` und einen ausführbaren Zahlungsadapter.

Der Einzelpass läuft ab bestätigter Zahlung für die im Angebot genannte Anzahl von 24-Stunden-Tagen. Abos verwenden den vom Zahlungsdienst bestätigten Rechnungszeitraum. Eine Kündigung beendet die automatische Verlängerung zum Periodenende. Eine vollständige Erstattung widerruft die Rechte der zugehörigen Zahlung. Eine Teilrückzahlung erhält den vereinbarten Zugang. Bei ausgebliebener Verlängerung bleiben bereits bezahlte Perioden bis zu ihrem Ende nutzbar.

## Isolierter Zahlungsversuch

Einen separaten Stripe-Sandbox-Schlüssel mit begrenzten Rechten für Checkout, Zahlungen, Rechnungen, Abonnements und Quittungen konfigurieren. Die API liest `MEDIA_STRIPE_SANDBOX_KEY` und `MEDIA_STRIPE_SANDBOX_WEBHOOK`. Der signierte Connect-Webhook endet auf `/webhooks/media-payments`. Checkout-, Invoice-, Charge-, Refund- und Subscription-Ereignisse aktivieren einen zeitnahen Abgleich mit dem Händlerkonto. Der API-Scheduler gleicht auch ausstehende Bestellungen und aktive Zahlungen periodisch ab. Die Kundenseite kann den Status neu laden. Das Zurückkehren aus dem Checkout erteilt keine Freigabe.

Die Testintegration verwendet direkte Belastungen in CHF, einen neutralen Produkttext und eine zufällige Bestellkennung. Name, Behandlungsbezug und Titel der Übungen werden nicht an die Zahlungs-API übermittelt. Zahlungsanbieter können im gehosteten Checkout selbst Zahlungs- und Käuferangaben erfassen. Ein Sandbox-Schlüssel wird bei `NODE_ENV=production` ignoriert. Liveschlüssel werden auch in der Entwicklung abgewiesen.

## Vor der Produktivfreigabe

Verantwortliche der Praxis und der Plattform bestätigen den konkreten Verkäufer einschliesslich Händlerkonto, Währung, Belegverantwortung, Steuern, Rückerstattungsbedingungen und die beauftragten Versandwege. Das Betriebsdossier hält die Anbieter, Unterauftragnehmer, Verarbeitungs- und Speicherorte, Supportzugriffe, Aufbewahrung und Löschung für Checkout, Betrugsprüfung, Zahlungsdaten, Belege, E-Mails und Protokolle fest. Für den schweizbeschränkten Pilot müssen die Nachweise die vereinbarten Orte und Datenflüsse vollständig abdecken. Die Produktivanbindung benötigt anschliessend eine gesonderte technische Freigabe. Automatischer Versand durch einen externen Belegdienst ist im Pilot nicht aktiviert.

[Stripe Connect und Abonnements](https://docs.stripe.com/connect/subscriptions) · [Signaturen von Webhooks](https://docs.stripe.com/webhooks)
