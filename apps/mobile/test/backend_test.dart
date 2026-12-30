import 'dart:convert';
import 'dart:io';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/http_transport.dart';
import 'package:clinks_mobile/data/ids.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/domain/capture/capture.dart';
import 'package:clinks_mobile/domain/capture/contact_card.dart';
import 'package:clinks_mobile/domain/capture/swiss_bill.dart';
import 'package:clinks_mobile/domain/session/tenant.g.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

// Only this integration probe inspects the underlying SQLite replica.
WorkspaceRepository replicaOf(MobileBackend client) =>
    client.workspace! as WorkspaceRepository;

void main() {
  final email = Platform.environment['CLINKS_TEST_EMAIL'];
  final password = Platform.environment['CLINKS_TEST_PASSWORD'];
  test(
    'a native session syncs contacts for its tenant and clears on logout',
    () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      HttpOverrides.global = null;
      FlutterSecureStorage.setMockInitialValues({});
      final dir = await Directory.systemTemp.createTemp('clinks-mobile-');
      addTearDown(() => dir.delete(recursive: true));
      final client = MobileBackend(
        'de-CH',
        accessMessage: 'access changed',
        transport: const HttpTransport(
          MobileBackend.api,
          'de-CH',
          failureMessage: 'request failed',
        ),
      );
      addTearDown(client.close);
      await client.login(email!, password!);

      final first = client.tenants.first;
      await checkTenant(client, dir, first);
      final task = Platform.environment['CLINKS_TEST_WRITES'] == '1'
          ? await verifyWrites(client, dir, first)
          : null;
      if (Platform.environment['CLINKS_TEST_MULTI'] == '1') {
        final second = client.tenants.firstWhere((t) => t.id != first.id);
        await checkTenant(client, dir, second);
        if (task != null) {
          expect(
            await replicaOf(client).db
                .getOptional('SELECT id FROM tasks WHERE id=?', [task]),
            isNull,
          );
        }
        await client.logout();
        await client.login(email, password);
        await checkTenant(
          client,
          dir,
          client.tenants.firstWhere((t) => t.id == first.id),
        );
        if (task != null) {
          // A populated directory may be cached. Wait for a change made exclusively
          // on the second database before considering this reconnection successful.
          final current = await replicaOf(client).db
              .watch(
                'SELECT tenant_id,status FROM tasks WHERE id=?',
                parameters: [task],
              )
              .firstWhere(
                (rows) => rows.isNotEmpty && rows.single['status'] == 'done',
              )
              .timeout(const Duration(seconds: 30));
          expect(current.single['tenant_id'], first.id);
        }
      }
      expect(await client.hasPending(), isFalse);
      await client.logout();
      expect(client.session, isNull);
      expect(await client.hasRefresh, isFalse);
    },
    // Four replica openings can each wait up to 45 s for initial sync.
    // Keep the individual timeouts so a stalled step reports its own failure.
    timeout: const Timeout(Duration(minutes: 3)),
    skip: email == null || password == null,
  );
}

Future<void> checkTenant(
  MobileBackend client,
  Directory dir,
  TenantSummary tenant,
) async {
  await client.open(tenant, databasePath: '${dir.path}/workspace.db');
  final db = replicaOf(client).db;
  await db.waitForFirstSync().timeout(const Duration(seconds: 45));
  final contacts = await db
      .watch('SELECT tenant_id FROM parties')
      .firstWhere((rows) => rows.isNotEmpty)
      .timeout(const Duration(seconds: 45));
  expect(contacts.every((row) => row['tenant_id'] == tenant.id), isTrue);
}

Future<void> waitForUploads(
  MobileBackend client,
  WorkspaceRepository repo,
) async {
  for (var i = 0; i < 120 && await client.hasPending(); i++) {
    final failed = await repo.db.getAll(
      'select failure from pending_actions where failure is not null',
    );
    expect(failed, isEmpty);
    await Future<void>.delayed(const Duration(milliseconds: 250));
  }
  expect(await client.hasPending(), isFalse);
}

/// Opt-in writes only against disposable, fully provisioned test tenants.
Future<String> verifyWrites(
  MobileBackend client,
  Directory dir,
  TenantSummary first,
) async {
  final repo = replicaOf(client);
  final id = uuid(), title = 'Mobile $id';
  final capture = repo.capture;
  await repo.tasks.addTask(title, null, repo.grant.user);
  await capture.save(
    ContactCapture(ContactCard('Test $id', '', '+41790000000')),
  );
  final now = DateTime.now();
  final started = now.subtract(const Duration(minutes: 2));
  await repo.time.clockChange('work', started);
  await repo.time.clockChange(null, now);
  await capture.save(
    ExpenseCapture.bill(
      code: const SwissBill(
        'CH9300762011623852957',
        'Test',
        '',
        '8.00',
        'CHF',
        '',
      ),
      amount: 800,
      vendor: title,
      original: DocumentCapture(
        title,
        await File('test/fixtures/receipt.pdf').readAsBytes(),
      ),
    ),
  );

  await waitForUploads(client, repo);
  await client.open(first, databasePath: '${dir.path}/other.db');
  final replica = replicaOf(client);
  expect(replica, isNot(same(repo)));
  expect(repo.guard, throwsStateError);
  final rows = await replica
      .watch()
      .firstWhere(
        (data) =>
            data['tasks']!.any((r) => r['title'] == title) &&
            data['parties']!.any((r) => r['display_name'] == 'Test $id') &&
            data['work_time_blocks']!.any(
              (r) =>
                  r['ends_at'] != null &&
                  r.instant('starts_at').millisecondsSinceEpoch ==
                      started.millisecondsSinceEpoch &&
                  r.instant('ends_at').millisecondsSinceEpoch ==
                      now.millisecondsSinceEpoch,
            ),
      )
      .timeout(const Duration(seconds: 30));
  final task = rows['tasks']!.singleWhere((r) => r['title'] == title);
  expect(task['status'], 'todo');
  final expense = await replica.db
      .watch(
        'select e.id,e.amount,d.name,d.targets from expenses e join documents d on d.id=e.receipt_id where e.supplier=?',
        parameters: [title],
      )
      .firstWhere((r) => r.isNotEmpty)
      .timeout(const Duration(seconds: 15));
  expect(expense.single['amount'], 800);
  expect(expense.single['name'], '$title.pdf');
  expect(jsonDecode(expense.single['targets'] as String), [
    {'kind': 'expense', 'id': expense.single['id']},
  ]);

  await replica.tasks.complete(task.id, true);
  await waitForUploads(client, replica);
  return task.id;
}
