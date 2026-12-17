// Open clinks-mobile-app.html with playwright-cli, then use run-code --filename=<this file>.
async function checkMobile(page) {
	const url = page.url().split('?')[0];
	const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
	const dialog = page.getByRole('dialog');
	const check = (condition, message) => {
		if (!condition) throw Error(message);
	};
	const heading = async (name) => page.getByRole('heading', { name, exact: true }).waitFor({ timeout: 2500 });
	const number = page.getByLabel('Zweistellige Zahl vom PC');
	const submit = async (value) => {
		await number.fill(value);
		await number.press('Enter');
	};
	page.setDefaultTimeout(3500);
	await page.clock.install();
	// @auth @layout
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 640],
		[844, 390],
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(url + (width === 320 ? '?theme=dark' : '?theme=light'));
		await button(/^Anmeldung prüfen/).click();
		if (width < 800) await page.getByText('Zahl am Demo-PC anzeigen').click();
		const pin = await page.locator('.pc-number').innerText();
		check(/^\d{2}$/.test(pin), 'Missing number');
		await submit('x');
		check((await number.getAttribute('aria-invalid')) === 'true', 'Invalid input accepted');
		await submit('00');
		await page.getByText(/Diese Zahl stimmt nicht/).waitFor();
		check(
			await dialog.evaluate((d) => {
				const bounds = d.getBoundingClientRect();
				return (
					d.scrollWidth <= d.clientWidth + 1 &&
					bounds.top >= 0 &&
					bounds.bottom <= innerHeight + 1 &&
					[...d.querySelectorAll('button,input')].every((el) => {
						const box = el.getBoundingClientRect();
						return box.left >= bounds.left && box.right <= bounds.right + 1;
					})
				);
			}),
			'Dialog overflow at ' + width,
		);
		await submit(pin);
		await heading('Anmeldung bestätigt');
		await dialog.getByRole('button', { name: 'Sicherheit', exact: true }).click();
		const logout = button(/^Abmelden · Chrome/);
		await logout.click();
		await button('Abbrechen').click();
		await logout.click();
		await button('Abmelden').click();
		check((await logout.count()) === 0, 'Session still active');
		await button('2FA ausprobieren').click();
		await button(/Nicht von mir/).click();
		await heading('Anmeldung abgelehnt');
		await button('Schliessen').click();
		check((await logout.count()) === 0, 'Rejected session created');
	}
	// @auth
	await page.setViewportSize({ width: 390, height: 844 });
	await button(/^Meldungen/).click();
	await button(/^Anmeldung prüfen/).click();
	for (let attempt = 0; attempt < 3; attempt++) await submit('00');
	await heading('Drei Fehlversuche');
	await button('Neue Anfrage starten').click();
	await page.clock.fastForward(91000);
	await heading('Anfrage abgelaufen');
	await button('Neue Anfrage starten').click();
	await page.keyboard.press('Escape');
	await dialog.waitFor({ state: 'hidden' });
	// @planner @settings
	await page.goto(url + '?offline=1');
	await button(/^Anmeldung prüfen/).click();
	check((await dialog.count()) === 0, 'Offline approval offered');
	await button('Start').click();
	await button(/^Meine Aufgaben/).click();
	const title = page.getByLabel('Neue Aufgabe', { exact: true }).filter({ visible: true }).last();
	await title.fill('   ');
	await button('Hinzufügen').click();
	await page.getByText('Gib eine Aufgabe ein.').waitFor();
	const text = 'Termin mit der Praxis absprechen <Beispiel>';
	await title.fill(text);
	await button('Hinzufügen').click();
	await page.getByText('Offline · 3 ausstehend').waitFor();
	await page.getByText(text, { exact: true }).click();
	await button('Rückgängig').click();
	await page.getByText('Offline · 3 ausstehend').waitFor();
	await page.getByText(text, { exact: true }).click();
	await button(/^Erledigt/).click();
	await page.getByText(text, { exact: true }).waitFor();
	await button('Mehr').click();
	await page.getByRole('switch').click();
	await button('Mandant wechseln').click();
	await button(/^Stille Physio/).click();
	await button(/^Aufgaben \(Planner\)/).click();
	check((await page.getByText(text, { exact: true }).count()) === 0, 'Shared task between tenants');
	await button('Mehr').click();
	await button(/^Sicherheit/).click();
	await page.getByText('Noch keine Anfragen in dieser Demo.').waitFor();

	// @auth @settings @layout
	const tool = page.locator('#toolDialog');
	const hit = async (name) => button(name).click();
	const choose = async (name) => tool.getByRole('button', { name, exact: true }).click();
	const fits = async (width) => {
		check(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
			'Page overflow at ' + width,
		);
		check(
			await page
				.locator('dialog[open],main .card,main .list-group,main .chat-feed')
				.evaluateAll((elements) => elements.every((el) => el.scrollWidth <= el.clientWidth + 1)),
			'Clipped panel at ' + width,
		);
	};
	for (const [width, height] of [
		[390, 844],
		[320, 640],
		[844, 390],
		[1440, 900],
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(url + (width === 320 ? '?theme=dark' : '?theme=light'));
		await hit('Sicherheit');
		await hit(/^App-Sperre/);
		await choose('Face ID');
		await hit('Jetzt sperren');
		await page.keyboard.press('Escape');
		await heading('CLinks gesperrt');
		await choose('Fehlversuch simulieren');
		await tool.getByLabel('Demo-Code', { exact: true }).fill('1234');
		await choose('Code prüfen');
		await tool.getByText(/Der Code stimmt nicht/).waitFor();
		await fits(width);
		await tool.getByLabel('Demo-Code', { exact: true }).fill('2468');
		await choose('Code prüfen');
		await hit(/^App-Sperre/);
		await choose('Fingerabdruck');
		await hit('Jetzt sperren');
		await choose('Mit Fingerabdruck entsperren');
		await hit(/^Handy verknüpfen/);
		await fits(width);
		await choose('Scan simulieren');
		await choose('Verknüpfung bestätigen');
		await page.getByText('Pixel 9', { exact: true }).first().waitFor();
		await page
			.locator('.list-row')
			.filter({ hasText: 'iPhone 14' })
			.getByRole('button', { name: 'Gerät verloren?' })
			.click();
		await choose('Gerät sperren');
		await choose('Zugang wiederherstellen');
		const code = tool.getByLabel('Wiederherstellungscode');
		await code.fill('000000');
		await choose('Code prüfen');
		await tool.getByText(/Der Code stimmt nicht/).waitFor();
		await code.fill('581942');
		await choose('Code prüfen');
		await choose('Scan simulieren');
		await choose('Verknüpfung bestätigen');
		await page.getByText('Zugang wiederhergestellt').first().waitFor();
		check(
			(await page.locator('.list-row.security-danger').filter({ hasText: 'iPhone 14' }).count()) === 1,
			'Lost device not blocked',
		);
		await hit(/^Meldungen/);
		const toggle = page.getByRole('switch', { name: 'Anmeldungen' });
		await toggle.click();
		await hit('Anmeldung simulieren');
		check(!(await page.locator('#pushBanner').isVisible()), 'Push despite opt-out');
		await toggle.click();
		await hit('Anmeldung simulieren');
		await page.locator('#pushBanner .list-row').click();
		await heading('Anmeldung prüfen');
		await page.keyboard.press('Escape');
		await hit('Einsatz simulieren');
		await page.locator('#pushBanner .list-row').click();
		await page.getByText('Peter Zaugg', { exact: true }).first().waitFor();
		// @documents @finance
		await hit('Start');
		await hit('Scanner');
		await hit('Scan simulieren');
		await tool.getByLabel('Dokumentname').fill('Beispielverordnung');
		await choose('Ablegen');
		await hit(/^Beispielverordnung/);
		await choose('Schliessen');
		await hit('QR-Rechnung');
		await hit('Scan simulieren');
		const amount = tool.getByLabel('Betrag in CHF');
		await amount.fill('-12');
		await choose('Ablegen');
		await tool.getByText(/positiven Betrag/).waitFor();
		await fits(width);
		await amount.fill('30,50');
		await choose('Ablegen');
		await hit(/CHF 30.50/);
		await choose('Als geprüft markieren');
		await page.getByText(/30.50 · Geprüft/).waitFor();
		// @spitex @collab
		await hit('Start');
		await hit('Einsatz öffnen');
		await hit(/^Sprachnotiz/);
		await hit('Aufnahme simulieren');
		await choose('Stoppen und prüfen');
		const note = 'Bitte an den Rückruf denken <Demo>';
		await tool.getByLabel('Transkript').fill(note);
		await choose('In der Akte speichern');
		await hit('Als Übergabe vorbereiten');
		check((await tool.getByLabel('Hinweis für den nächsten Dienst').inputValue()) === note, 'Missing transcript');
		await tool.getByLabel('Nächster Dienst').selectOption({ label: 'Frühdienst' });
		await fits(width);
		await choose('An Team übergeben');
		await hit('Bestätigung simulieren');
		await hit('Übernahme bestätigen');
		await page.getByText(/Übernommen · Lea Frei/).waitFor();
		await hit('Nachrichten');
		await page.getByRole('textbox', { name: 'Nachricht ans Team' }).fill('Nachricht ' + 'x'.repeat(90));
		await hit('Senden');
		await page.getByText(/^Nachricht x/).waitFor();
		await fits(width);
	}
	await page.goto(url + '?screen=chat&offline=1');
	await page.getByRole('textbox', { name: 'Nachricht ans Team' }).fill('Offline-Entwurf');
	await hit('Senden');
	await page.getByText('Wartet auf Verbindung').waitFor();
	await hit('Mehr');
	await page.getByRole('switch').click();
	await hit(/^Teamchat/);
	await page.getByText('Gesendet').waitFor();
	await hit('Mandant wechseln');
	await hit(/^Stille Physio/);
	check((await page.getByText('Offline-Entwurf').count()) === 0, 'Message crossed tenant boundary');
	return 'OK @auth @settings @layout @planner @documents @finance @spitex @collab';
}
