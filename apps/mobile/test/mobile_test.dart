import 'package:clinks_mobile/data/session/device_lock.dart';
import 'package:clinks_mobile/domain/capture/contact_card.dart';
import 'package:clinks_mobile/domain/capture/swiss_bill.dart';
import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:clinks_mobile/domain/dictation/suggestions.dart';
import 'package:clinks_mobile/domain/finance/money.dart';
import 'package:clinks_mobile/features/shared/workspace_exit.dart';
import 'package:clinks_mobile/features/workspace/home.dart';
import 'package:clinks_mobile/l10n/strings.g.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:local_auth/local_auth.dart';
import 'package:material_ui/material_ui.dart';

import 'support/home.dart';

void main() {
  for (final (size, language) in [
    (const Size(390, 844), 0),
    (const Size(1440, 900), 1),
  ]) {
    testWidgets(
      'failed device verification keeps the offline workspace locked at $size',
      (tester) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        var attempts = 0;
        final client = TestBackend(
          deviceLock: DeviceLock(
            authenticate: (_) async {
              return switch (++attempts) {
                1 => throw const LocalAuthException(
                  code: LocalAuthExceptionCode.noCredentialsSet,
                ),
                2 => throw const LocalAuthException(
                  code: LocalAuthExceptionCode.temporaryLockout,
                ),
                3 => false,
                _ => true,
              };
            },
          ),
        );
        String label(String key) => labels[key]![language];
        await tester.pumpWidget(
          MobileHome(
            tools: testTools,
            backend: client,
            repository: DemoRepository(client),
            translate: label,
            onExit: (_) async => WorkspaceExit.completed,
          ),
        );
        await tester.pumpAndSettle();
        final patient = find.text('Elisabeth Muster-Blumenstein');
        Future<void> unlock() async {
          expect(patient, findsNothing);
          await tester.tap(find.text(label('ui.mobile.unlock')).last);
          await tester.pumpAndSettle();
        }

        await unlock();
        expect(find.text(label('ui.mobile.unlock_setup')), findsWidgets);
        await unlock();
        expect(find.text(label('ui.mobile.unlock_setup')), findsNothing);
        expect(find.text(label('ui.mobile.unlock_failed')), findsWidgets);
        await unlock();
        expect(find.text(label('ui.mobile.unlock_failed')), findsNothing);
        await unlock();
        expect(attempts, 4);
        expect(patient, findsOneWidget);
      },
    );
  }

  test('signed amount, checksums, reference and unsupported QR payloads', () {
    final valid = [
      'SPC',
      '0200',
      '1',
      'CH9300762011623852957',
      'S',
      'Muster AG',
      'Allee',
      '5',
      '8000',
      'Zürich',
      'CH',
      ...List.filled(7, ''),
      '123.45',
      'CHF',
      ...List.filled(7, ''),
      'NON',
      '',
      'Test',
      'EPD',
    ].join('\r\n');
    expect(SwissBill.parse(valid).supplier, 'Muster AG');
    expect(rappen('123.45'), 12345);
    expect(rappen('-1.00'), isNull);
    expect(rappen('0.001'), isNull);
    for (final text in [
      'https://example.ch',
      valid.replaceFirst('CH93', 'CH92'),
      valid.replaceFirst('NON', 'QRR'),
      valid.replaceFirst('EPD', ''),
    ]) {
      expect(() => SwissBill.parse(text), throwsFormatException);
    }
    expect(
      ContactCard.parse(
        'BEGIN:VCARD\nVERSION:3.0\nFN:Anna Muster\nTEL;TYPE=HOME:+41790000000\nEND:VCARD',
      ).phone,
      '+41790000000',
    );
  });
  test(
    'speech review retains numbers, decimal points, medicines and negations',
    () {
      for (var i = 0; i < 100; i++) {
        final text = 'Keine Beschwerden nach Medikament $i,5 mg';
        expect(safeSuggestion(text, '$text.'), true);
        expect(
          safeSuggestion(text, text.replaceFirst('Keine', 'Starke')),
          false,
        );
        expect(safeSuggestion(text, text.replaceFirst(',5', '5')), false);
        expect(
          safeSuggestion(text, text.replaceFirst('Medikament', 'Placebo')),
          false,
        );
      }
    },
  );
  test('Swiss decimal vital values and mandatory blood pressure pair', () {
    expect(
      VitalMeasurements.parse({
        VitalField.temperatureTenths: '36,7',
        VitalField.spo2: '98',
      }).values,
      {VitalField.temperatureTenths: 367, VitalField.spo2: 98},
    );
    expect(
      () => VitalMeasurements.parse({VitalField.systolic: '130'}),
      throwsFormatException,
    );
    expect(
      () => VitalMeasurements.parse({VitalField.spo2: '101'}),
      throwsFormatException,
    );
  });
  for (final size in [
    const Size(360, 740),
    const Size(390, 844),
    const Size(820, 1024),
  ]) {
    testWidgets('opens a populated visit, tasks, time and more at $size', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final client = TestBackend(connected: true);
      final repo = DemoRepository(client);
      await tester.pumpWidget(
        MobileHome(
          tools: testTools,
          backend: client,
          repository: repo,
          translate: (k) => labels[k]!.first,
          onExit: (_) async => WorkspaceExit.completed,
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.text('Elisabeth Muster-Blumenstein'), findsOneWidget);
      expect(tester.takeException(), isNull);
      for (final icon in [
        Icons.schedule,
        Icons.people_outline,
        Icons.grid_view_rounded,
        Icons.calendar_month_outlined,
        Icons.home_outlined,
        Icons.task_alt,
        Icons.home_outlined,
      ]) {
        if (icon == Icons.task_alt) {
          await tester.scrollUntilVisible(
            find.byIcon(icon).hitTestable(),
            110,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();
        }
        expect(find.byIcon(icon), findsWidgets, reason: icon.toString());
        await tester.tap(find.byIcon(icon).hitTestable().last);
        await tester.pumpAndSettle();
        if (icon == Icons.task_alt) {
          expect(find.text('Neue Aufgabe'), findsOneWidget);
          expect(find.text('Übergabe vorbereiten'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      }
      for (final text in ['Öffnen', 'Vitalwerte', 'Erfassen']) {
        if (text == 'Vitalwerte') {
          expect(find.text(text), findsOneWidget);
          for (final tab in ['Details', 'Vitalwerte', 'Details']) {
            await tester.tap(find.text(tab).first);
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull);
          }
          await tester.ensureVisible(find.text('Erfassen').first);
          await tester.pumpAndSettle();
          await tester.tap(find.text('Erfassen').first);
          await tester.pumpAndSettle();
          await tester.tap(find.text('Zusätzliche Leistung').first);
          await tester.pumpAndSettle();
          await tester.tap(find.text('B · Kontrolle').last);
          await tester.pumpAndSettle();
          await tester.enterText(find.byType(TextField).last, '15');
          await tester.pumpAndSettle();
          await tester.tap(find.text('Speichern').last);
          await tester.pumpAndSettle();
          expect(repo.care.saved?.extra, false);
          expect(repo.care.saved?.minutes, 15);
          await tester.ensureVisible(find.text('Vitalwerte').first);
          await tester.pumpAndSettle();
          await tester.tap(find.text('Vitalwerte').first);
          await tester.pumpAndSettle();
          continue;
        }
        await tester.tap(find.text(text).first);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 450));
      }
      expect(
        find.byWidgetPredicate(
          (w) => w is TextField && w.decoration?.labelText == 'Systolisch',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
