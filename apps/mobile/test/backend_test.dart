import 'dart:io';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/capture.dart';
import 'package:clinks_mobile/workspace.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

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
      final client = MobileBackend('de-CH');
      addTearDown(client.close);
      await client.login(email!, password!);
      Future<void> checkTenant(int index) async {
        final tenant = client.tenants[index];
        await client.open(tenant, databasePath: '${dir.path}/workspace.db');
        final contacts = await client.database!
            .watch('SELECT tenant_id FROM parties')
            .firstWhere((rows) => rows.isNotEmpty)
            .timeout(const Duration(seconds: 45));
        expect(contacts.every((row) => row['tenant_id'] == tenant.id), isTrue);
      }

      await checkTenant(0);
      // Opt-in writes only against disposable, fully provisioned test tenants.
      if (Platform.environment['CLINKS_TEST_WRITES'] == '1') {
        final repo = WorkspaceRepository(client);
        final id = uuid(), title = 'Mobile $id';
        final capture = CaptureRepository(repo.store);
        await repo.tasks.addTask(title, null, repo.grant.user);
        await capture.contact(ContactCard('Test $id', '', '+41790000000'));
        final now = DateTime.now();
        await repo.time.clockChange(
          'work',
          now.subtract(const Duration(minutes: 2)),
        );
        await repo.time.clockChange(null, now);
        await capture.save(
          title: title,
          bill: const SwissBill(
            'CH9300762011623852957',
            'Test',
            '',
            '8.00',
            'CHF',
            '',
          ),
          amount: 800,
          vendor: title,
        );
        for (var i = 0; i < 120 && await client.hasPending(); i++) {
          final failed = await repo.db.getAll(
            'select failure from pending_actions where failure is not null',
          );
          expect(failed, isEmpty);
          await Future<void>.delayed(const Duration(milliseconds: 250));
        }
        expect(await client.hasPending(), isFalse);
        await client.open(
          client.tenants.first,
          databasePath: '${dir.path}/other.db',
        );
        final replica = WorkspaceRepository(client);
        final rows = await replica
            .watch()
            .firstWhere(
              (data) =>
                  data['tasks']!.any((r) => r['title'] == title) &&
                  data['parties']!.any(
                    (r) => r['display_name'] == 'Test $id',
                  ) &&
                  data['work_time_blocks']!.any((r) => r['ends_at'] != null),
            )
            .timeout(const Duration(seconds: 30));
        expect(rows['tasks']!.where((r) => r['title'] == title), hasLength(1));
        final expense = await replica.db
            .watch(
              'select amount from expenses where supplier=?',
              parameters: [title],
            )
            .firstWhere((r) => r.isNotEmpty)
            .timeout(const Duration(seconds: 15));
        expect(expense.single['amount'], 800);
      }
      if (Platform.environment['CLINKS_TEST_MULTI'] == '1') {
        await checkTenant(1);
        await client.logout();
        await client.login(email, password);
        await checkTenant(0);
      }
      await client.logout();
      expect(client.session, isNull);
      expect(await client.store.read(key: 'refresh'), isNull);
    },
    skip: email == null || password == null,
  );
}
