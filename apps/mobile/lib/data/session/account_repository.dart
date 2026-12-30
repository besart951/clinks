import '../../domain/session/tenant.g.dart';
import '../rows.dart';
import 'account_snapshot.dart';
import 'session_client.dart';

/// Login challenges and the signed-in user's tenant directory.
class AccountRepository {
  final AccountSession _tokens;
  final DateTime Function() now;
  AccountRepository(this._tokens, {this.now = DateTime.now});
  int _attempt = 0;
  ({int scope, String path, String field, String id})? _challenge;
  bool get needsCode => _challenge?.scope == _tokens.scope;
  ({int scope, AccountSnapshot value})? _snapshot;
  // A failed /me after a login or tenant switch must never expose the last directory.
  AccountSnapshot? get account {
    final snapshot = _snapshot;
    return snapshot != null && snapshot.scope == _tokens.scope
        ? snapshot.value
        : null;
  }

  List<TenantSummary> get tenants => account?.tenants ?? const [];

  void cancelChallenge() {
    _attempt++;
    _challenge = null;
  }

  void clear() {
    _snapshot = null;
    cancelChallenge();
  }

  Future<void> login(String email, String password) async {
    cancelChallenge();
    final attempt = _attempt;
    final scope = _tokens.scope;
    final result = await _tokens.authenticate('/auth/sign-in', {
      'email': email,
      'password': password,
    });
    if (attempt != _attempt || scope != _tokens.scope) return;
    switch (result) {
      case {'session': final RowData session}:
        await _accept(session);
      case {'challengeId': final String id}:
        _challenge = (
          scope: scope,
          path: '/auth/two-factor',
          field: 'challengeId',
          id: id,
        );
      case {'verificationId': final String id}:
        _challenge = (
          scope: scope,
          path: '/auth/verify-email',
          field: 'verificationId',
          id: id,
        );
      default:
        throw const FormatException('Missing sign-in result');
    }
  }

  Future<void> confirm(String code) async {
    final challenge = _challenge;
    if (challenge == null || challenge.scope != _tokens.scope) {
      throw StateError('No active challenge');
    }
    final attempt = _attempt;
    final session = await _tokens.authenticate(challenge.path, {
      challenge.field: challenge.id,
      'code': code,
    });
    if (attempt != _attempt || challenge.scope != _tokens.scope) return;
    await _accept(session);
  }

  Future<void> _accept(RowData session) async {
    cancelChallenge();
    await _tokens.adopt(session);
    await load();
  }

  Future<AccountSnapshot> load({void Function()? guard}) async {
    final scope = _tokens.scope;
    final result = await _tokens.authorized('/me', guard: guard) as RowData;
    guard?.call();
    if (_tokens.scope != scope) throw StateError('Session changed');
    final value = AccountSnapshot.fromJson(result, now());
    _snapshot = (scope: scope, value: value);
    return value;
  }
}
