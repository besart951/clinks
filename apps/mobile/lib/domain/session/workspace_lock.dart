/// Inactivity and time spent in the background are independent limits.
/// Each request to lock invalidates previously started device challenges.
final class WorkspaceLock {
  static const _idleLimit = Duration(minutes: 5);
  static const _pauseLimit = Duration(minutes: 1);

  DateTime _lastActivity;
  DateTime? _pausedAt;
  bool _locked;
  int _revision = 0;

  WorkspaceLock(this._lastActivity, {required this._locked});

  bool get locked => _locked;
  int get revision => _revision;

  void lock() {
    _revision++;
    _locked = true;
  }

  void pause(DateTime now) => _pausedAt ??= now;

  void resume(DateTime now) {
    final paused = _pausedAt;
    _pausedAt = null;
    if (paused != null && now.difference(paused) >= _pauseLimit) {
      lock();
    } else {
      checkInactivity(now);
    }
  }

  void checkInactivity(DateTime now) {
    if (!_locked && now.difference(_lastActivity) >= _idleLimit) lock();
  }

  void activity(DateTime now) {
    checkInactivity(now);
    if (!_locked) _lastActivity = now;
  }

  bool confirm(int revision, DateTime now) {
    if (!_locked || revision != _revision) return false;
    _locked = false;
    _lastActivity = now;
    return true;
  }
}
