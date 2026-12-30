import 'dart:async';

import 'package:clinks_mobile/data/api_failure.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/session/account_repository.dart';
import 'package:clinks_mobile/data/session/session_client.dart';
import 'package:flutter_test/flutter_test.dart';

final class _Session implements AccountSession {
  final Future<RowData> Function(String, RowData) _respond;
  _Session(this._respond);

  @override
  int scope = 0;
  String? user;

  @override
  Future<RowData> authenticate(String path, RowData body) =>
      _respond(path, body);

  @override
  Future<void> adopt(RowData session) async {
    scope++;
    user = session.id;
  }

  @override
  Future<RowData> authorized(String path, {void Function()? guard}) async {
    guard?.call();
    expect(path, '/me');
    return {
      'user': <String, Object?>{'id': user},
      'tenants': <RowData>[],
    };
  }
}

void main() {
  test(
    'a late first login cannot replace a second login awaiting a code',
    () async {
      final first = Completer<RowData>();
      final session = _Session((path, body) async {
        if (body['email'] == 'old@example.test') return first.future;
        if (path == '/auth/sign-in') {
          return {'status': 'two_factor', 'challengeId': 'next'};
        }
        expect(path, '/auth/two-factor');
        expect(body, {'challengeId': 'next', 'code': 'second-code'});
        return {'id': 'next'};
      });
      final accounts = AccountRepository(session);
      final old = accounts.login('old@example.test', 'first');
      await accounts.login('new@example.test', 'second');
      first.complete({
        'status': 'authenticated',
        'session': <String, Object?>{'id': 'old'},
      });
      await old;
      expect(session.user, isNull);
      expect(accounts.needsCode, isTrue);
      await accounts.confirm('second-code');
      expect(accounts.account?.userId, 'next');
      expect(accounts.needsCode, isFalse);
    },
  );

  test('a code can be retried only within the requesting session', () async {
    final session = _Session((path, body) async {
      if (path == '/auth/sign-in') {
        return {'status': 'verify_email', 'verificationId': 'email'};
      }
      expect(path, '/auth/verify-email');
      expect(body['verificationId'], 'email');
      if (body['code'] == 'wrong') throw ApiFailure('wrong code', 400);
      return {'id': 'verified'};
    });
    final accounts = AccountRepository(session);
    await accounts.login('user@example.test', 'password');
    await expectLater(accounts.confirm('wrong'), throwsA(isA<ApiFailure>()));
    expect(accounts.needsCode, isTrue);
    await accounts.confirm('valid');
    expect(accounts.account?.userId, 'verified');
    await accounts.login('other@example.test', 'password');
    await session.adopt({'id': 'different'});
    expect(accounts.needsCode, isFalse);
    expect(accounts.account, isNull);
    await expectLater(accounts.confirm('valid'), throwsStateError);
    expect(session.user, 'different');
  });
}
