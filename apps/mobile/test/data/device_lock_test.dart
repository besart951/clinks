import 'package:clinks_mobile/data/session/device_lock.dart';
import 'package:clinks_mobile/l10n/strings.g.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:local_auth/local_auth.dart';

void main() {
  group('DeviceLock', () {
    test('only a positive response confirms the device', () async {
      for (final confirmed in [true, false]) {
        String? prompt;
        final lock = DeviceLock(
          authenticate: (reason) async {
            prompt = reason;
            return confirmed;
          },
        );
        final result = await lock.unlock('CLinks entsperren');
        expect(prompt, 'CLinks entsperren');
        expect(
          result,
          confirmed ? DeviceUnlock.confirmed : DeviceUnlock.cancelled,
        );
        expect(result.messageKey, isNull);
      }
    });
    for (final code in LocalAuthExceptionCode.values) {
      test('keeps the device locked on ${code.name}', () async {
        final lock = DeviceLock(
          authenticate: (_) async => throw LocalAuthException(
            code: code,
            description: 'private details',
          ),
        );
        final result = await lock.unlock('Unlock CLinks');
        if ([
          LocalAuthExceptionCode.userCanceled,
          LocalAuthExceptionCode.systemCanceled,
        ].contains(code)) {
          expect(result, DeviceUnlock.cancelled);
          expect(result.messageKey, isNull);
        } else {
          expect(
            result,
            code == LocalAuthExceptionCode.noCredentialsSet
                ? DeviceUnlock.setupRequired
                : DeviceUnlock.unavailable,
          );
          final messages = labels[result.messageKey]!;
          expect(messages, hasLength(2));
          for (final message in messages) {
            expect(message, isNotEmpty);
            expect(message, isNot(contains('private details')));
          }
        }
      });
    }
    test('platform failures are reported as device failures', () async {
      final lock = DeviceLock(
        authenticate: (_) async => throw StateError('platform'),
      );
      expect(await lock.unlock('Unlock CLinks'), DeviceUnlock.unavailable);
    });
  });
}
