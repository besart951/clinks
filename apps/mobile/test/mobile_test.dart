import 'package:clinks_mobile/access.dart';
import 'package:clinks_mobile/data/care_repository.dart';
import 'package:clinks_mobile/data/device_lock.dart';
import 'package:clinks_mobile/data/outbox.dart';
import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/capture.dart';
import 'package:clinks_mobile/dictation.dart';
import 'package:clinks_mobile/home.dart';
import 'package:clinks_mobile/models.g.dart';
import 'package:clinks_mobile/strings.g.dart';
import 'package:clinks_mobile/workspace.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:local_auth/local_auth.dart';
import 'package:material_ui/material_ui.dart';
import 'package:powersync/powersync.dart';

class TestBackend extends MobileBackend {
  TestBackend({super.deviceLock}) : super('de-CH');
  @override
  Future<dynamic> request(String path, {RowData? body}) async => {
    'requests': [],
  };
}

class DemoOutbox implements Outbox {
  @override
  Future<void> discardRejected(String id) async {}
  @override
  Future<void> flush({String? retry}) async {}
  @override
  Future<void> accessFile(String id, String kind) async {}
}

class DemoCare extends Fake implements CareRepository {
  VisitService? saved;
  @override
  Stream<Rows> records(String table, String party, {String? visit}) =>
      Stream.value(const []);
  @override
  Future<List<OrderItem>> prescribed(String party, String date) async => [
    (category: 'b', activity: 'Kontrolle'),
  ];
  @override
  Future<void> record(VisitService service) async {
    saved = service;
  }

  @override
  Stream<Map<String, Rows>> vitals(String party) => Stream.value({
    'vital_limits': [],
    'vital_signs': [
      {
        'party_id': party,
        'measured_at': iso(DateTime.now().subtract(const Duration(hours: 2))),
        'systolic': 126,
        'diastolic': 78,
        'pulse': 72,
        'temperature_tenths': 367,
        'spo2': 98,
      },
    ],
  });
}

class DemoRepository extends Fake implements WorkspaceRepository {
  final MobileBackend backend;
  DemoRepository(this.backend);
  @override
  WorkspaceAccess get grant => backend.access!;
  @override
  bool get connected => true;
  @override
  bool get hasSynced => true;
  @override
  Stream<SyncStatus> get statusStream => const Stream.empty();
  @override
  void guard() {}

  @override
  Stream<Map<String, Rows>> watch() async* {
    final start = DateTime.now(), end = start.add(const Duration(minutes: 40));
    yield {
      'parties': [
        {'id': 'p', 'display_name': 'Elisabeth Muster-Blumenstein'},
      ],
      'party_addresses': [
        {
          'party_id': 'p',
          'street': 'Alpenstrasse',
          'house_number': '47',
          'zip': '3006',
          'city': 'Bern',
        },
      ],
      'appointments': [
        {
          'id': 'v',
          'party_id': 'p',
          'title': 'Grundpflege',
          'kind': 'spitex',
          'status': 'planned',
          'starts_at': iso(start),
          'ends_at': iso(end),
          'notes': 'Haupteingang im Innenhof',
        },
      ],
      'party_contact_points': [
        {'party_id': 'p', 'channel': 'mobile', 'value': '+41 79 000 00 00'},
      ],
      'employee_target_times': [
        {'valid_from': '2026-01-01', 'weekly_target_minutes': 2400},
      ],
      'work_time_blocks': [
        {
          'date': dayKey(start),
          'kind': 'work',
          'starts_at': iso(start.subtract(const Duration(minutes: 155))),
        },
      ],
      'tasks': [
        {
          'id': 't',
          'title': 'Übergabe vorbereiten',
          'assignee_ids': '["u"]',
          'status': 'todo',
        },
      ],
    };
  }

  @override
  final Outbox outbox = DemoOutbox();
  @override
  final DemoCare care = DemoCare();
}

WorkspaceAccess demoGrant() => WorkspaceAccess.restore({
  'tenant': {
    'id': 't',
    'name': 'Stille Spitex Seeland',
    'industry': 'spitex',
    'enabledModules': ['planner', 'spitex'],
  },
  'user': 'u',
  'role': 'r',
  'admin': true,
  'permissions': [],
  'checked': DateTime.now().toIso8601String(),
});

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
        )..access = demoGrant();
        String label(String key) => labels[key]![language];
        await tester.pumpWidget(
          MobileHome(
            backend: client,
            repository: DemoRepository(client),
            translate: label,
            onExit: (_) async {},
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
    expect(parseVitals({'temp': '36,7', 'oxygen': '98'}), {
      'temperature_tenths': 367,
      'spo2': 98,
    });
    expect(() => parseVitals({'sys': '130'}), throwsFormatException);
    expect(() => parseVitals({'oxygen': '101'}), throwsFormatException);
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
      final client = TestBackend()
        ..session = SessionTokens.fromJson({
          'accessToken': 'a',
          'expiresAt': '2030-01-01T00:00:00Z',
        })
        ..access = demoGrant();
      final repo = DemoRepository(client);
      await tester.pumpWidget(
        MobileHome(
          backend: client,
          repository: repo,
          translate: (k) => labels[k]!.first,
          onExit: (_) async {},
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
      await tester.runAsync(client.close);
    });
  }
}
