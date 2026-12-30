import 'dart:async';

import 'package:clinks_mobile/data/secrets/device_secrets.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/stored_pairing.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'two consumers of the same storage key initialize it only once',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final secrets = DeviceSecrets();
      int created = 0;
      Future<String> open(String scope) =>
          secrets.open(scope).readOrCreate(() => 'value-${++created}');
      expect(await Future.wait([open('one'), open('one')]), [
        'value-1',
        'value-1',
      ]);
      expect(await open('two'), 'value-2');
      expect(created, 2);
    },
  );
  test(
    'a failed initialization is visible to that caller and can be retried',
    () async {
      String? saved;
      int writes = 0;
      final slot = SecretSlot(() async => saved, (value) async {
        if (++writes == 1) throw StateError('storage failure');
        saved = value;
      });
      final first = expectLater(
        slot.readOrCreate(() => 'first'),
        throwsStateError,
      );
      final second = slot.readOrCreate(() => 'second');
      await first;
      expect(await second, 'second');
      expect(saved, 'second');
    },
  );
  test(
    'a delayed pairing cleanup cannot remove a newer registration',
    () async {
      final started = Completer<void>(), resume = Completer<void>();
      String? stored = '{"id":"old","alias":"one"}';
      final slot = SecretSlot(() async {
        if (!started.isCompleted) {
          started.complete();
          await resume.future;
        }
        return stored;
      }, (value) async => stored = value);
      final pairing = StoredPairing(slot);
      const old = (pendingId: 'old', alias: 'one');
      const replacement = (pendingId: 'new', alias: 'two');
      final cleanup = pairing.replace(old, null);
      await started.future;
      final newer = pairing.replace(null, replacement);
      resume.complete();
      await Future.wait([cleanup, newer]);
      expect(await pairing.replace(old, null), isFalse);
      expect(await pairing.read(), (pendingId: 'new', alias: 'two'));
      expect(
        await pairing.replace(replacement, (pendingId: null, alias: 'two')),
        isTrue,
      );
      expect(await pairing.replace(replacement, null), isFalse);
      expect(stored, 'two');
    },
  );
}
