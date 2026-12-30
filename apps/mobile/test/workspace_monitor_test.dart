import 'dart:async';

import 'package:clinks_mobile/data/workspace/session.dart';
import 'package:clinks_mobile/domain/session/device_unlock.dart';
import 'package:clinks_mobile/features/workspace/workspace_monitor.dart';
import 'package:flutter_test/flutter_test.dart';

class _Session extends Fake implements WorkspaceSession {
  @override
  bool offline = false, accessValid = true;
  int attempts = 0, checks = 0;
  Completer<void>? gate, approval;
  DeviceUnlock result = DeviceUnlock.confirmed;

  @override
  Future<DeviceUnlock> unlock(String reason) async {
    attempts++;
    await approval?.future;
    return result;
  }

  @override
  Future<void> validateAccess() async {
    checks++;
    await gate?.future;
  }
}

void main() {
  late DateTime clock;
  late WorkspaceMonitor monitor;
  late _Session session;
  setUp(() {
    clock = DateTime.utc(2026, 1, 15);
    session = _Session();
    monitor = WorkspaceMonitor(
      session,
      () async {},
      authenticated: true,
      now: () => clock,
    );
    addTearDown(monitor.dispose);
  });

  test(
    'locks after five minutes since the last activity, even when busy',
    () async {
      clock = clock.add(const Duration(minutes: 4));
      monitor.activity();
      clock = clock.add(const Duration(minutes: 4, seconds: 59));
      monitor.tick(1);
      expect(monitor.restricted, false);
      clock = clock.add(const Duration(seconds: 1));
      monitor.tick(2);
      expect(monitor.restricted, true);
      session.result = DeviceUnlock.setupRequired;
      await monitor.unlock('test');
      expect(monitor.unlockHint, DeviceUnlock.setupRequired.messageKey);
      expect(monitor.restricted, true);
      session.result = DeviceUnlock.confirmed;
      await monitor.unlock('test');
      expect(monitor.restricted, false);
      expect(monitor.unlockHint, isNull);
    },
  );

  test(
    'background threshold is inclusive and resumes share validation',
    () async {
      session.gate = Completer<void>();
      monitor.pause();
      clock = clock.add(const Duration(seconds: 59));
      monitor.resume();
      expect(monitor.restricted, false);
      monitor.pause();
      clock = clock.add(const Duration(minutes: 1));
      monitor.resume();
      expect(monitor.restricted, true);
      session.gate!.complete();
      await monitor.check();
      expect(session.checks, 1);
    },
  );

  test('a renewed lease after expiry still needs device approval', () async {
    session.accessValid = false;
    await monitor.unlock('test');
    expect(session.attempts, 0);
    session.accessValid = true;
    expect(monitor.restricted, true);
    await monitor.unlock('test');
    expect(session.attempts, 1);
    expect(monitor.restricted, false);
  });

  test(
    'resuming after a short pause still enforces five minutes since activity',
    () async {
      clock = clock.add(const Duration(minutes: 4, seconds: 40));
      monitor.pause();
      clock = clock.add(const Duration(seconds: 20));
      monitor.resume();
      expect(monitor.restricted, isTrue);
      await monitor.check();
    },
  );

  test(
    'a previous device confirmation cannot undo a later background lock',
    () async {
      monitor.lock();
      final approval = session.approval = Completer<void>();
      final unlocking = monitor.unlock('test');
      monitor.pause();
      clock = clock.add(const Duration(minutes: 1));
      monitor.resume();
      approval.complete();
      await unlocking;
      expect(monitor.restricted, isTrue);
      await monitor.unlock('again');
      expect(monitor.restricted, isFalse);
      expect(session.attempts, 2);
    },
  );

  test('an expired lease observed during validation needs approval even after renewal', () async {
    final validation = session.gate = Completer<void>();
    final checking = monitor.check();
    session.accessValid = false;
    validation.complete();
    await checking;
    session.accessValid = true;
    expect(monitor.restricted, isTrue);
    await monitor.unlock('test');
    expect(session.attempts, 1);
    expect(monitor.restricted, isFalse);
  });

  test('a failed device prompt can be retried', () async {
    monitor.lock();
    final gate = session.approval = Completer<void>();
    final first = monitor.unlock('test');
    gate.completeError(StateError('unavailable'));
    await first;
    expect(monitor.restricted, isTrue);
    expect(monitor.unlockHint, DeviceUnlock.unavailable.messageKey);
    session.approval = null;
    await monitor.unlock('test');
    expect(monitor.restricted, isFalse);
  });

  test(
    'another lock while validating invalidates a previous attempt',
    () async {
      session.accessValid = false;
      final gate = session.gate = Completer<void>();
      final first = monitor.unlock('test');
      monitor.lock();
      session.accessValid = true;
      gate.complete();
      await first;
      expect(session.attempts, 0);
      expect(monitor.restricted, isTrue);
    },
  );
}
