import 'package:clinks_mobile/data/capture/document_scanner.dart';
import 'package:clinks_mobile/data/care/care_repository.dart';
import 'package:clinks_mobile/data/care/vital_records.dart';
import 'package:clinks_mobile/data/contacts/links.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/session/device_lock.dart';
import 'package:clinks_mobile/data/sync/outbox.dart';
import 'package:clinks_mobile/data/tasks/task_repository.dart';
import 'package:clinks_mobile/data/time/location_capture.dart';
import 'package:clinks_mobile/data/time/time_repository.dart';
import 'package:clinks_mobile/data/workspace/ports.dart';
import 'package:clinks_mobile/data/workspace/session.dart';
import 'package:clinks_mobile/data/workspace/snapshot.dart';
import 'package:clinks_mobile/domain/care/records.dart';
import 'package:clinks_mobile/domain/session/tenant.g.dart';
import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:clinks_mobile/domain/shared/dates.dart';
import 'package:clinks_mobile/features/workspace/device_tools.dart';
import 'package:flutter_test/flutter_test.dart';

class TestBackend extends Fake implements HomeSession {
  TestBackend({this.deviceLock = const DeviceLock(), this.connected = false});
  final DeviceLock deviceLock;
  final bool connected;
  final WorkspaceAccess access = demoGrant();
  @override
  bool get offline => !connected;
  @override
  bool get accessValid => access.valid(DateTime.now());
  @override
  String get locale => 'de-CH';
  @override
  Future<void> validateAccess() async {}
  @override
  Future<bool> pendingLogins() async => false;
  @override
  Future<bool> hasPending() async => false;
  @override
  Future<DeviceUnlock> unlock(String reason) => deviceLock.unlock(reason);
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
  Stream<List<CareRecord>> records(
    RecordKind kind,
    String party, {
    String? visit,
  }) => Stream.value(const []);
  @override
  Future<List<OrderItem>> prescribed(String party, String date) async => [
    (category: 'b', activity: 'Kontrolle'),
  ];
  @override
  Future<void> record(VisitService service) async {
    saved = service;
  }

  @override
  Stream<List<VitalSample>> vitals(String party) => Stream.value(
    decodeVitals({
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
    }),
  );
}

class _Tasks extends Fake implements TaskRepository {}

class _Time extends Fake implements TimeRepository {}

class DemoRepository extends Fake implements WorkspaceServices {
  final TestBackend backend;
  DemoRepository(this.backend);
  @override
  WorkspaceAccess get grant => backend.access;
  @override
  bool get connected => true;
  @override
  bool get hasSynced => true;
  @override
  Stream<Object?> get statusStream => const Stream.empty();
  @override
  void guard() {}

  @override
  Stream<WorkspaceSnapshot> snapshots() => projectWorkspace(grant, watch());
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
  final TaskRepository tasks = _Tasks();
  @override
  final TimeRepository time = _Time();
  @override
  final DemoCare care = DemoCare();
}

WorkspaceAccess demoGrant({List<String> featureFlags = const []}) =>
    WorkspaceAccess(
      tenant: TenantSummary.fromJson({
        'id': 't',
        'name': 'Stille Spitex Seeland',
        'industry': 'spitex',
        'enabledModules': ['planner', 'spitex'],
        'featureFlags': featureFlags,
      }),
      user: 'u',
      role: 'r',
      admin: true,
      permissions: const {},
      checked: DateTime.now().toUtc(),
    );

class _Links extends Fake implements ContactLinks {}

class _Location extends Fake implements LocationCapture {
  @override
  Future<({double lat, double lng, int? accuracyM})?> current() async => null;
}

class _Scanner extends Fake implements DocumentScanner {}

final DeviceTools testTools = (
  links: _Links(),
  location: _Location(),
  scanner: _Scanner(),
  voice: () => fail('Unexpected voice input'),
  camera: (_) => fail('Unexpected camera'),
);
