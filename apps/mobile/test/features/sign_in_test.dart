import 'package:clinks_mobile/data/session/sign_in.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/domain/session/device_unlock.dart';
import 'package:clinks_mobile/domain/session/tenant.g.dart';
import 'package:clinks_mobile/domain/sync/pending_changes.dart';
import 'package:clinks_mobile/features/session/session_model.dart';
import 'package:clinks_mobile/features/session/session_recovery.dart';
import 'package:clinks_mobile/features/session/sign_in_page.dart';
import 'package:clinks_mobile/features/shared/workspace_exit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _Session extends Fake implements SignIn, SessionStartup {
  @override
  int sessionScope = 0;
  @override
  bool signedIn = false, needsCode = false;
  @override
  Future<bool> get hasRefresh async => true;
  DeviceUnlock approval = DeviceUnlock.confirmed;
  Object failure = const NetworkUnavailable();
  int restores = 0, refreshes = 0;
  @override
  bool directoryReady = false;
  int loads = 0;
  @override
  List<TenantSummary> tenants = [];
  @override
  Future<void> loadTenants() async {
    loads++;
    directoryReady = true;
  }

  @override
  Future<DeviceUnlock> unlock(String reason) async => approval;
  @override
  Future<void> login(String email, String password) async {
    needsCode = true;
  }

  @override
  void cancelChallenge() => needsCode = false;
  @override
  Future<void> refresh() async {
    refreshes++;
    throw failure;
  }

  @override
  Future<bool> restoreOffline() async {
    restores++;
    return true;
  }

  @override
  Future<void> leave() async => throw const PendingChanges();
  @override
  Future<void> logout() async => throw const PendingChanges();
  @override
  Future<void> close() async {}
}

void main() {
  late _Session session;
  late SessionModel model;
  setUp(() {
    session = _Session();
    model = SessionModel(
      session,
      (key) => key,
      configured: true,
      recovery: SessionRecovery(session),
    );
    addTearDown(model.dispose);
  });

  test(
    'late edits block exit even after the directory finished loading',
    () async {
      expect(await model.exit(false), WorkspaceExit.pending);
      expect(session.loads, 1);
      expect(model.error, 'ui.mobile.signout_pending');
      expect(await model.exit(true), WorkspaceExit.pending);
      expect(session.loads, 1);
      expect(model.busy, false);
    },
  );

  testWidgets('returning from a challenge keeps email and clears secrets', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ListenableBuilder(
          listenable: model,
          builder: (_, _) => SignInPage(model: model, openSecurity: () {}),
        ),
      ),
    );
    final fields = find.byType(TextField);
    await tester.enterText(fields.first, 'a@example.test');
    await tester.enterText(fields.last, 'secret');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(fields, findsOneWidget);
    await tester.enterText(fields.first, '123456');
    await tester.tap(find.text('ui.ws.auth.back_to_login'));
    await tester.pumpAndSettle();
    expect(fields, findsNWidgets(2));
    expect(
      tester.widget<TextField>(fields.first).controller!.text,
      'a@example.test',
    );
    expect(tester.widget<TextField>(fields.last).controller!.text, isEmpty);
  });

  testWidgets(
    'an unverified directory offers retry before exposing device actions or the empty state',
    (tester) async {
      session.signedIn = true;
      var opened = false;
      await tester.pumpWidget(
        MaterialApp(
          home: ListenableBuilder(
            listenable: model,
            builder: (_, _) => SignInPage(
              model: model,
              openSecurity: () {
                opened = true;
              },
            ),
          ),
        ),
      );
      expect(find.text('ui.mobile.security'), findsNothing);
      expect(find.text('ui.ws.mobile.existing'), findsNothing);
      await tester.tap(find.text('ui.mobile.retry'));
      await tester.pumpAndSettle();
      expect(session.loads, 1);
      expect(session.refreshes, 0);
      expect(find.text('ui.ws.mobile.existing'), findsOneWidget);
      await tester.tap(find.text('ui.mobile.security'));
      expect(opened, isTrue);
    },
  );
  test('a refused device check never opens the local cache', () async {
    session.approval = DeviceUnlock.setupRequired;
    await model.start();
    expect(model.error, 'ui.mobile.unlock_setup');
    expect(session.restores, 0);
    expect(session.refreshes, 0);
  });
  test('an API rejection never falls back to offline access', () async {
    session.failure = ApiFailure('expired', 401);
    await model.start();
    expect(model.error, 'expired');
    expect(session.restores, 0);
  });
  for (final failure in [
    const FormatException('invalid response'),
    StateError('secret unavailable'),
  ]) {
    test(
      'rejects offline restoration on a local or protocol error: ${failure.runtimeType}',
      () async {
        session.failure = failure;
        await model.start();
        expect(session.restores, 0);
        expect(model.error, 'error.internal');
      },
    );
  }
  test(
    'unreachable server can reopen the approved offline workspace',
    () async {
      await model.start();
      expect(session.restores, 1);
      expect(model.error, isNull);
    },
  );
}
