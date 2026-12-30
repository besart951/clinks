import '../../domain/session/tokens.g.dart';
import '../rows.dart';
import '../secrets/secret_slot.dart';
import '../transport.dart';
import 'session_client.dart';

/// Access-token lifetime and refresh rotation for one sign-in. Rotation keeps
/// the scope. A new login, a tenant switch or a logout invalidates old work.
final class TokenSession implements AccountSession, WorkspaceSession {
  final Transport _transport;
  final SecretSlot _refreshToken;
  final Future<String?> Function()? _savedScopeKey;
  final void Function() _onExpired;
  final String _accessMessage;

  TokenSession({
    required this._accessMessage,
    required this._transport,
    required this._refreshToken,
    this._savedScopeKey,
    required this._onExpired,
  });

  SessionTokens? _current;
  int _scope = 0;
  Future<void>? _refreshing;

  SessionTokens? get current => _current;
  @override
  String? get scopeKey => _current?.scopeKey;
  @override
  bool get signedIn => _current != null;
  @override
  int get scope => _scope;
  @override
  Future<bool> get hasRefresh async => await _refreshToken.read() != null;

  @override
  Future<RowData> authenticate(String path, RowData body) async =>
      await _transport.request(path, null, body: body) as RowData;

  void _check(int expected) {
    if (_scope != expected) throw StateError('Session changed');
  }

  @override
  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
    void Function()? guard,
  }) async {
    final previous = _current;
    final expected = _scope;

    // Leaving a workspace can cancel its requests while this login remains active.
    Future<Object?> send() async {
      guard?.call();
      final result = await _transport.request(
        path,
        _current?.accessToken,
        body: body,
        delete: delete,
      );
      _check(expected);
      guard?.call();
      return result;
    }

    try {
      return await send();
    } on ApiFailure catch (error) {
      if (previous == null ||
          error.status != 401 ||
          _current == null ||
          expected != _scope) {
        rethrow;
      }
      guard?.call();
      if (identical(_current, previous)) await refresh();
      if (_current == null || expected != _scope) rethrow;
      return send();
    }
  }

  /// Supply a live access token only to the session that requested it.
  @override
  Future<String?> validToken(DateTime now) async {
    final expected = _scope;
    final current = _current;
    if (current == null ||
        DateTime.parse(current.expiresAt)
            .isBefore(now.add(const Duration(minutes: 1)))) {
      await refresh();
    }
    return _scope == expected ? _current?.accessToken : null;
  }

  @override
  Future<void> adopt(RowData body) async {
    final next = SessionTokens.fromJson(body);
    invalidate();
    final expected = _scope;
    await _accept(next, expected);
    _check(expected);
  }

  Future<void> _accept(SessionTokens next, int expected) async {
    // A response without a refresh credential must forget the previous one.
    await _refreshToken.write(next.refreshToken);
    if (expected == _scope) _current = next;
  }

  @override
  Future<void> refresh() {
    if (_refreshing case final running?) return running;
    final expected = _scope;
    return _refreshing = _rotate(expected).whenComplete(() {
      if (expected == _scope) _refreshing = null;
    });
  }

  Future<void> _rotate(int expected) async {
    final token = await _refreshToken.read();
    if (expected != _scope) return;
    if (token == null) {
      if (_current != null) _onExpired();
      return;
    }
    // A cold start has no in-memory token. Compare with the last workspace
    // before the first request that could make a stale lease reusable.
    final previous = _current == null
        ? await _savedScopeKey?.call()
        : _current?.scopeKey;
    if (expected != _scope) return;
    try {
      final data = await authenticate('/auth/refresh', {'refreshToken': token});
      if (expected == _scope) {
        final next = SessionTokens.fromJson(data);
        if (previous != null && previous != next.scopeKey) {
          // Membership loss can return a session without an active workspace. Do not
          // replay local writes under the replacement session.
          throw ApiFailure(_accessMessage, 401);
        }
        await _accept(next, expected);
      }
    } on ApiFailure catch (error) {
      if (error.status == 401 && expected == _scope) {
        try {
          await _refreshToken.write(null);
        } finally {
          if (expected == _scope) _onExpired();
        }
      }
      rethrow;
    }
  }

  @override
  void invalidate() {
    _scope++;
    _current = null;
    _refreshing = null;
  }

  Future<void> revoke() async {
    final rotation = _refreshing;
    final accessToken = _current?.accessToken;
    invalidate();
    final expected = _scope;
    try {
      try {
        await rotation;
      } finally {
        final token = await _refreshToken.read();
        if (expected == _scope && (token != null || accessToken != null)) {
          await _transport.request(
            '/auth/sign-out',
            accessToken,
            body: {'refreshToken': ?token},
          );
        }
      }
    } finally {
      if (expected == _scope) await _refreshToken.write(null);
    }
  }
}
