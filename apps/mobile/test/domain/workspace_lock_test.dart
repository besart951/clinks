import 'package:clinks_mobile/domain/session/workspace_lock.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final start = DateTime.utc(2026, 12, 8);
  DateTime at(int seconds) => start.add(Duration(seconds: seconds));

  test('a touch at the deadline cannot extend the session', () {
    final lock = WorkspaceLock(start, locked: false);
    lock.activity(at(299));
    lock.checkInactivity(at(598));
    expect(lock.locked, isFalse);
    lock.activity(at(599));
    expect(lock.locked, isTrue);
    lock.activity(at(600));
    expect(lock.locked, isTrue);
    expect(lock.confirm(lock.revision, at(601)), isTrue);
    lock.checkInactivity(at(900));
    expect(lock.locked, isFalse);
    lock.checkInactivity(at(901));
    expect(lock.locked, isTrue);
  });

  test('repeated pause events use the earliest background time', () {
    final lock = WorkspaceLock(start, locked: true);
    final revision = lock.revision;
    lock.pause(at(15));
    lock.pause(at(60));
    lock.resume(at(75));
    expect(lock.confirm(revision, at(76)), isFalse);
    expect(lock.locked, isTrue);
  });

  test('a short authentication prompt can still complete exactly once', () {
    final lock = WorkspaceLock(start, locked: true);
    final revision = lock.revision;
    lock.pause(at(40));
    lock.resume(at(99));
    expect(lock.confirm(revision, at(99)), isTrue);
    expect(lock.confirm(revision, at(100)), isFalse);
    lock.lock();
    expect(lock.confirm(revision, at(101)), isFalse);
    expect(lock.locked, isTrue);
  });
}
