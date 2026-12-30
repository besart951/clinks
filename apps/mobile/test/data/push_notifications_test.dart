import 'dart:async';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/push.dart';
import 'package:clinks_mobile/data/session/push_notifications.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:flutter_test/flutter_test.dart';

class _Push implements PushProvider {
  final events = StreamController<String>.broadcast(sync: true);
  final connections = <bool>[];
  bool disabled = false;
  Future<String> Function()? readToken;
  Future<void> Function()? beforeDisable;
  @override
  Future<void> connect(bool ask) async => connections.add(ask);
  @override
  Future<void> disable() async {
    await beforeDisable?.call();
    disabled = true;
  }

  @override
  Stream<String> get renewals => events.stream;
  @override
  Future<String?> token() async =>
      readToken == null ? 'first' : await readToken!();
}

class _PushTransport implements Transport {
  final List<String> events;
  _PushTransport(this.events);

  @override
  Future<Object?> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) async {
    switch (path) {
      case '/auth/sign-in':
        final id = body!['email'] as String;
        return <String, Object?>{
          'session': <String, Object?>{
            'accessToken': id,
            'refreshToken': 'refresh-$id',
            'expiresAt': '2030-01-01T00:00:00Z',
          },
        };
      case '/me':
        return <String, Object?>{
          'user': <String, Object?>{'id': token},
          'tenants': <RowData>[],
        };
      case '/me/push':
        events.add('$token ${body?['token']}');
        return null;
      case '/auth/sign-out':
        return null;
      default:
        throw StateError(path);
    }
  }
}

void main() {
  test('after an offline start a verified connection retries once without asking permission again', () async {
    final provider = _Push();
    addTearDown(provider.events.close);
    var reads = 0;
    final settings = PushNotifications((path, {body}) async {
      if (body != null) return null;
      if (++reads == 1) throw StateError('offline');
      return {'available': true, 'activity': true};
    }, provider);
    addTearDown(settings.close);
    await settings.resume();
    expect(provider.connections, isEmpty);
    await Future.wait([settings.resume(), settings.resume()]);
    expect(provider.connections, [false]);
    expect(reads, 2);
    expect(settings.activity, isTrue);
    await settings.change(false, false);
    await settings.resume();
    expect(reads, 2);
    expect(provider.events.hasListener, isFalse);
    expect(settings.activity, isFalse);
  });

  test(
    'finishes deleting an old device token before a new account registers',
    () async {
      final provider = _Push();
      addTearDown(provider.events.close);
      final deleting = Completer<void>(), resume = Completer<void>();
      final order = <String>[];
      provider.beforeDisable = () async {
        deleting.complete();
        await resume.future;
        order.add('disabled');
      };
      final storage = <String, String?>{};
      final app = MobileBackend(
        'de-CH',
        accessMessage: 'access changed',
        secrets: (key) =>
            SecretSlot(() async => storage[key], (v) async => storage[key] = v),
        transport: _PushTransport(order),
        pushProvider: provider,
      );
      addTearDown(app.close);
      await app.login('old', 'example');
      final previous = app.push;
      final optOut = previous.change(false, false);
      await deleting.future;
      await app.logout();
      await app.login('new', 'example');
      final next = app.push;
      expect(next, same(app.push));
      expect(next, isNot(same(previous)));
      final stale = previous.change(true, true);
      final optIn = next.change(true, false);
      await Future<void>.delayed(Duration.zero);
      expect(provider.connections, isEmpty);
      resume.complete();
      await Future.wait([optOut, stale, optIn]);
      expect(order, ['old null', 'disabled', 'new first']);
      expect(next.login, isTrue);
    },
  );

  test('failed first registration cancels pending events and a retry uses the current token only once', () async {
    final provider = _Push();
    addTearDown(provider.events.close);
    final sent = <String?>[];
    final settings = PushNotifications((path, {body}) async {
      sent.add(body?['token'] as String?);
      if (sent.length == 1) {
        provider.events.add('old');
        throw StateError('offline');
      }
      return null;
    }, provider);
    addTearDown(settings.close);
    await expectLater(settings.change(true, false), throwsStateError);
    expect(provider.events.hasListener, isFalse);
    expect(settings.login, isFalse);
    provider.readToken = () async {
      provider.events.add('latest');
      return 'latest';
    };
    await settings.change(true, false);
    await Future<void>.delayed(Duration.zero);
    expect(sent, ['first', 'latest']);
    expect(settings.login, isTrue);
  });

  test('keeps a renewal that arrives during initial registration', () async {
    final provider = _Push();
    addTearDown(provider.events.close);
    final sent = <String?>[];
    final settings = PushNotifications((path, {body}) async {
      if (body == null) return {'available': true, 'login': true};
      sent.add(body['token'] as String?);
      return null;
    }, provider);
    addTearDown(settings.close);
    provider.readToken = () async {
      provider.events.add('second');
      return 'first';
    };
    await settings.load();
    await Future<void>.delayed(Duration.zero);
    expect(sent, ['first', 'second']);
  });

  test('a registration reference retained by a closed device page cannot opt in the next account', () async {
    final provider = _Push();
    addTearDown(provider.events.close);
    final sent = <RowData>[];
    final old = PushNotifications((path, {body}) async {
      if (body != null) sent.add(body);
      return null;
    }, provider);
    addTearDown(old.close);
    old.close();
    await old.change(true, false);
    expect(sent, isEmpty);
    expect(provider.connections, isEmpty);
  });

  test(
    'recovers after a renewal stream error without changing consent',
    () async {
      final provider = _Push();
      addTearDown(provider.events.close);
      final sent = <String?>[];
      final settings = PushNotifications((path, {body}) async {
        if (body == null) return {'available': true, 'login': true};
        sent.add(body['token'] as String?);
        return null;
      }, provider);
      addTearDown(settings.close);
      await settings.load();
      provider.events.addError(StateError('stream lost'));
      await Future<void>.delayed(Duration.zero);
      expect(settings.login, isTrue);
      expect(provider.events.hasListener, isFalse);
      provider.readToken = () async => 'replacement';
      await settings.resume();
      expect(sent, ['first', 'replacement']);
      expect(provider.events.hasListener, isTrue);
    },
  );

  test(
    'a late token renewal cannot re-enable notifications after opt-out',
    () async {
      final provider = _Push();
      addTearDown(provider.events.close);
      final sent = <RowData>[];
      final paused = Completer<void>(), resume = Completer<void>();
      final settings = PushNotifications((path, {body}) async {
        if (body == null) return {'available': true, 'login': true};
        if (body['token'] == 'second') {
          paused.complete();
          await resume.future;
        }
        sent.add(body);
        return null;
      }, provider);
      addTearDown(settings.close);
      await settings.load();
      provider.events.add('second');
      await paused.future;
      final optOut = settings.change(false, false);
      provider.events.add('third');
      resume.complete();
      await optOut;
      expect(sent.map((item) => item['token']), ['first', 'second', null]);
      expect(settings.login, false);
      expect(provider.disabled, true);
      expect(provider.connections, [false]);
    },
  );

  for (final available in [true, false]) {
    test(
      'push renewals follow remote preferences and availability ($available)',
      () async {
        final provider = _Push();
        addTearDown(provider.events.close);
        final sent = <RowData>[];
        var state = {'available': true, 'login': true};
        final settings = PushNotifications((path, {body}) async {
          if (body == null) return state;
          sent.add(body);
          return null;
        }, provider);
        addTearDown(settings.close);
        await settings.load();
        expect(provider.events.hasListener, isTrue);
        state = {'available': available, 'login': !available};
        await settings.load();
        expect(settings.available, available);
        expect(settings.login, isFalse);
        expect(settings.activity, isFalse);
        expect(provider.events.hasListener, isFalse);
        expect(provider.disabled, isFalse);
        provider.events.add('stale');
        state = {'available': true, 'activity': true};
        await settings.load();
        expect(provider.connections, [false, false]);
        expect(provider.events.hasListener, isTrue);
        expect(sent, [
          {'token': 'first', 'login': true, 'activity': false},
          {'token': 'first', 'login': false, 'activity': true},
        ]);
      },
    );
  }
}
