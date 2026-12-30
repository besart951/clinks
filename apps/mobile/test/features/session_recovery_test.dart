import 'dart:async';

import 'package:clinks_mobile/data/api_failure.dart';
import 'package:clinks_mobile/data/session/sign_in.dart';
import 'package:clinks_mobile/domain/session/device_unlock.dart';
import 'package:clinks_mobile/features/session/session_recovery.dart';
import 'package:flutter_test/flutter_test.dart';

class _Startup implements SessionStartup {
  @override
  int sessionScope = 0;
  @override
  bool signedIn = false;
  @override
  Future<bool> get hasRefresh async => true;
  final unlockPrompt = Completer<DeviceUnlock>();
  final refreshing = Completer<void>();
  final loading = Completer<void>();
  bool canRestore = true;
  final calls = <String>[];
  @override
  Future<DeviceUnlock> unlock(String reason) {
    calls.add(reason);
    return unlockPrompt.future;
  }

  @override
  Future<void> refresh() async {
    calls.add('renew');
    await refreshing.future;
    signedIn = true;
  }

  @override
  Future<void> loadTenants() {
    calls.add('directory');
    return loading.future;
  }

  @override
  Future<bool> restoreOffline() async {
    calls.add('offline');
    return canRestore;
  }
}

void main() {
  late _Startup session;
  late Future<String?> result;
  var mounted = true;
  setUp(() async {
    session = _Startup();
    mounted = true;
    result = SessionRecovery(session).reopen('unlock', () => mounted);
    await pumpEventQueue();
    expect(session.calls, ['unlock']);
  });

  test(
    'a successful device check from another account cannot renew the session',
    () async {
      session.sessionScope++;
      session.unlockPrompt.complete(DeviceUnlock.confirmed);
      expect(await result, isNull);
      expect(session.calls, ['unlock']);
    },
  );
  test('a dismissed sign-in page does not reopen a cache on a late connection failure', () async {
    session.unlockPrompt.complete(DeviceUnlock.confirmed);
    await pumpEventQueue();
    mounted = false;
    session.refreshing.completeError(const NetworkUnavailable());
    expect(await result, isNull);
    expect(session.calls, ['unlock', 'renew']);
  });
  test(
    'a replaced session cannot fall back after the directory connection drops',
    () async {
      session.unlockPrompt.complete(DeviceUnlock.confirmed);
      session.refreshing.complete();
      await pumpEventQueue();
      session.sessionScope++;
      session.loading.completeError(const NetworkUnavailable());
      expect(await result, isNull);
      expect(session.calls, ['unlock', 'renew', 'directory']);
    },
  );
  for (final available in [true, false]) {
    test(
      'a dropped directory connection checks the current offline grant (available=$available)',
      () async {
        session.canRestore = available;
        session.unlockPrompt.complete(DeviceUnlock.confirmed);
        session.refreshing.complete();
        await pumpEventQueue();
        session.loading.completeError(const NetworkUnavailable());
        expect(await result, available ? null : 'ui.mobile.reopen_online');
        expect(session.calls, ['unlock', 'renew', 'directory', 'offline']);
      },
    );
  }
}
