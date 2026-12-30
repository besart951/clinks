import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/api_failure.dart';
import '../../data/session/devices.dart';
import '../../data/session/push.dart';
import '../../domain/session/phone_pairing.dart';

class DeviceModel extends ChangeNotifier {
  final DeviceAccess _access;
  final String Function(String) t;
  final DeviceRepository _repository;
  final PushPreferences _push;
  DeviceModel(this._access, this.t)
    : _repository = _access.devices,
      _push = _access.push;
  late final _pairing = _repository.phonePairing();
  bool get pushAvailable => _push.available;
  bool get pushLogin => _push.login;
  bool get pushActivity => _push.activity;
  List<PairedDevice> devices = const [];
  List<LoginRequest> requests = const [];
  List<BrowserSession> sessions = const [];
  Pairing? pending;
  bool busy = false, _loading = false, _disposed = false;
  int _revision = 0;
  String? _actionError, _loadError;
  String? get error => _actionError ?? _loadError;
  Timer? _poll;

  void start() {
    if (_disposed || _poll != null) return;
    unawaited(load());
    unawaited(
      _push.load().then((_) {
        if (!_disposed) notifyListeners();
      }),
    );
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => load());
  }

  @override
  void dispose() {
    _disposed = true;
    _poll?.cancel();
    if (!busy) unawaited(_replacePending(null));
    super.dispose();
  }

  Future<void> _replacePending(Pairing? next) async {
    final pair = pending;
    pending = next;
    if (pair == null || pair.restored || pair.alias == next?.alias) return;
    try {
      await _pairing.abandon(pair);
    } catch (_) {
      // A failed storage read is not proof that this key can be removed.
    }
  }

  Future<void> load() async {
    if (busy || _loading || _disposed) return;
    _loading = true;
    final revision = _revision;
    try {
      final status = await _repository.phoneStatus();
      final stored = await _pairing.pending();
      final list = await _repository.listSessions();
      if (_disposed || revision != _revision) return;
      _loadError = null;
      devices = status.devices;
      requests = status.requests;
      sessions = list;
      final draft = pending;
      if (devices.any((d) => d.current)) {
        await _replacePending(null);
      } else if (draft == null ||
          draft.restored ||
          (stored != null && stored.id != draft.id)) {
        await _replacePending(stored);
      }
    } catch (_) {
      if (!_disposed && revision == _revision) {
        _loadError = t('error.ws.offline');
      }
    } finally {
      _loading = false;
      if (!_disposed) {
        if (revision == _revision) {
          notifyListeners();
        } else if (!busy) {
          unawaited(load());
        }
      }
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (busy || _disposed) return;
    _revision++;
    busy = true;
    _actionError = _loadError = null;
    notifyListeners();
    try {
      await action();
    } on ApiFailure catch (e) {
      _actionError = e.message;
    } catch (_) {
      _actionError = t('invalid');
    } finally {
      busy = false;
      if (_disposed) {
        await _replacePending(null);
      } else {
        notifyListeners();
        unawaited(load());
      }
    }
  }

  Future<void> pair(Future<String?> Function() readCode) => _run(() async {
    if (pending != null || devices.any((device) => device.current)) return;
    final flow = _pairing;
    final code = await readCode();
    if (code != null && !_disposed) {
      pending = await flow.begin(code, t('pair'));
    }
  });

  Future<void> revoke(PairedDevice device) => _run(() async {
    await _repository.revokePhone(device.id);
    if (device.current) await _access.validateAccess();
  });

  Future<void> endSession(BrowserSession session) => _run(() async {
    if (!session.current) await _repository.endSession(session.id);
  });

  Future<void> changeLogin(bool login) =>
      _run(() => _push.change(login, pushActivity));
  Future<void> changeActivity(bool activity) =>
      _run(() => _push.change(pushLogin, activity));

  Future<void> answer(LoginRequest request, String answer) =>
      _run(() => _pairing.answer(request.nonce, answer, t('login')));

  Future<void> confirmPair(Pairing pair) => _run(() async {
    if (pending != pair) return;
    try {
      await _pairing.activate(pair, t('finish_pair'));
      pending = null;
    } on PairingRejected catch (error) {
      pending = null;
      _actionError = error.message;
    }
  });
}
