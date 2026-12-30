import 'dart:async';

import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/devices.dart';
import 'package:clinks_mobile/data/session/push.dart';
import 'package:clinks_mobile/data/session/remote_devices.dart';
import 'package:clinks_mobile/data/session/stored_pairing.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/domain/session/phone_pairing.dart';
import 'package:clinks_mobile/features/security/device_model.dart';
import 'package:clinks_mobile/features/security/device_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _Keys implements SigningKeys {
  final removed = <String>[];
  Future<void> Function()? beforeProof;
  @override
  Future<String> create(String alias, String prompt) async => 'public';
  @override
  Future<String> prove(String alias, String text, String prompt) async {
    await beforeProof?.call();
    return 'proof';
  }

  @override
  Future<void> remove(String alias) async => removed.add(alias);
}

class _Preferences implements PushPreferences {
  @override
  bool get available => true;
  @override
  bool login = true, activity = false;
  @override
  Future<void> change(bool login, bool activity) async {
    this.login = login;
    this.activity = activity;
  }

  @override
  Future<void> load() async {}
}

class _Access extends Fake implements DeviceAccess {
  final keys = _Keys();
  String account = 'original';
  int scope = 0;
  final requests = <String>[];
  String? saved;
  late final slot = SecretSlot(
    () async => saved,
    (value) async => saved = value,
  );
  bool offline = false;
  List<String> recovery = ['private'];
  @override
  _Preferences push = _Preferences();
  Future<void> Function()? confirm;
  Future<void> Function()? stage;

  @override
  late final devices = RemoteDevices(
    send: _send,
    delete: (path) async => requests.add(path),
    makeKeys: () => keys,
    newAlias: () => 'key',
    session: () => (user: account, scope: scope),
    secrets: (_) => slot,
  );
  Future<Object?> _send(String path, {RowData? body}) async {
    requests.add(path);
    if (offline) throw TimeoutException('offline');
    switch (path) {
      case '/me/phones/pair':
        await stage?.call();
        return {'id': 'draft', 'recoveryCodes': recovery};
      case '/me/phones/confirm':
        await confirm?.call();
        return null;
      case '/me/phones':
        return {'devices': <RowData>[], 'requests': <RowData>[]};
      case '/me/sessions':
        return <RowData>[
          {'id': 'other', 'device': 'Chrome'},
        ];
      default:
        throw StateError(path);
    }
  }
}

void main() {
  final qr = 'clinks:pair:${'a' * 43}';
  late _Access access;
  late DeviceModel model;
  setUp(() {
    access = _Access();
    model = DeviceModel(access, (key) => key);
  });
  test(
    'does not take push preferences from a different signed-in account',
    () async {
      final replacement = _Preferences();
      access.push = replacement;
      await model.changeActivity(true);
      expect(replacement.activity, isFalse);
    },
  );

  test('a successful poll clears a connection failure', () async {
    addTearDown(model.dispose);
    access.offline = true;
    await model.load();
    expect(model.error, 'error.ws.offline');
    access.offline = false;
    await model.load();
    expect(model.error, isNull);
  });
  test('a restored registration follows the stored pending ID', () async {
    addTearDown(model.dispose);
    access.saved = '{"id":"old","alias":"before"}';
    await model.load();
    expect(model.pending?.id, 'old');
    access.saved = '{"id":"new","alias":"after"}';
    await model.load();
    expect(model.pending?.id, 'new');
    access.saved = null;
    await model.load();
    expect(model.pending, isNull);
  });
  test(
    'late stage result after leaving removes only its transient key',
    () async {
      final waiting = Completer<void>(), finish = Completer<void>();
      access.stage = () {
        waiting.complete();
        return finish.future;
      };
      final result = model.pair(() async => qr);
      await waiting.future;
      model.dispose();
      finish.complete();
      await result;
      expect(access.keys.removed, ['key']);
      expect(access.saved, isNull);
    },
  );
  for (final status in [200, 400, 409]) {
    test(
      'a late $status confirmation cannot replace a newer registration',
      () async {
        addTearDown(model.dispose);
        await model.pair(() async => qr);
        final store = StoredPairing(access.slot);
        access.confirm = () async {
          expect(
            await store.replace(
              (pendingId: 'draft', alias: 'key'),
              (alias: 'new', pendingId: 'next'),
            ),
            isTrue,
          );
          if (status != 200) throw ApiFailure('expired', status);
        };
        await model.confirmPair(model.pending!);
        expect(await store.read(), (alias: 'new', pendingId: 'next'));
      },
    );
  }
  test(
    'a request waiting on local authentication cannot follow another user',
    () async {
      addTearDown(model.dispose);
      access.keys.beforeProof = () async {
        access.account = 'other';
      };
      await model.pair(() async => qr);
      expect(access.requests, isNot(contains('/me/phones/pair')));
      expect(access.keys.removed, ['key']);
    },
  );
  test(
    'an old revocation cannot follow a fresh login by the same user',
    () async {
      addTearDown(model.dispose);
      await model.load();
      access.scope++;
      await model.endSession(model.sessions.single);
      expect(access.requests, isNot(contains('/me/sessions/other')));
    },
  );
  test(
    'ambiguous response preserves signing key and recovery across restart',
    () async {
      access.confirm = () async => throw TimeoutException('after commit');
      await model.pair(() async => qr);
      await model.confirmPair(model.pending!);
      model.dispose();
      final restored = DeviceModel(access, (k) => k);
      addTearDown(restored.dispose);
      await restored.load();
      expect(restored.pending?.codes, isEmpty);
      expect(access.keys.removed, isEmpty);
      access.confirm = null;
      await restored.confirmPair(restored.pending!);
      expect(access.saved, 'key');
    },
  );

  test(
    'a new pairing without additional recovery codes survives status refresh',
    () async {
      access.recovery = [];
      await model.pair(() async => qr);
      await Future<void>.delayed(Duration.zero);
      await model.load();
      expect(model.pending?.id, 'draft');
      expect(access.keys.removed, isEmpty);
      model.dispose();
      await Future<void>.delayed(Duration.zero);
      expect(access.keys.removed, ['key']);
    },
  );
  for (final status in [400, 409, 503]) {
    test(
      'only definitive rejections clear pending registration ($status)',
      () async {
        addTearDown(model.dispose);
        access.confirm = () async => throw ApiFailure('rejected', status);
        await model.pair(() async => qr);
        await model.confirmPair(model.pending!);
        await Future<void>.delayed(Duration.zero);
        expect(model.error, 'rejected');
        expect(access.keys.removed, status == 503 ? isEmpty : ['key']);
        expect(access.saved, status == 503 ? isNotNull : isNull);
        expect(model.pending, status == 503 ? isNotNull : isNull);
      },
    );
  }
  test('lost rejection does not delete a confirmed key', () async {
    addTearDown(model.dispose);
    access.confirm = () async {
      access.saved = 'key';
      throw ApiFailure('expired', 400);
    };
    await model.pair(() async => qr);
    await model.confirmPair(model.pending!);
    expect(access.saved, 'key');
    expect(access.keys.removed, isEmpty);
  });
  testWidgets(
    'security delegates switches and revokes only the confirmed session',
    (tester) async {
      addTearDown(model.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: DevicePage(
            backend: access,
            scanCode: () async => null,
            t: (key) => key,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Chrome'), findsOneWidget);
      await tester.tap(find.text('push_activity'));
      await tester.pumpAndSettle();
      expect(access.push.activity, isTrue);
      expect(access.push.login, isTrue);
      await tester.tap(find.byIcon(Icons.logout));
      await tester.pumpAndSettle();
      await tester.tap(find.text('cancel'));
      await tester.pumpAndSettle();
      expect(access.requests, isNot(contains('/me/sessions/other')));
      await tester.tap(find.byIcon(Icons.logout));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'block'));
      await tester.pumpAndSettle();
      expect(
        access.requests.where((path) => path == '/me/sessions/other'),
        hasLength(1),
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
