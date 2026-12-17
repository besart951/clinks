import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'access.dart';

typedef SendPreferences = Future<dynamic> Function(
  String path, {
  RowData? body,
});

/// Register this refresh family only after explicit consent. Native builds
/// without a provisioned Firebase app continue to use foreground polling.
class PushNotifications {
  final SendPreferences send;
  PushNotifications(this.send);
  StreamSubscription<String>? _renew;
  int _generation = 0;
  bool available = false, login = false, activity = false;
  Future<void> load() async {
    final generation = _generation;
    final data = await send('/me/push');
    if (generation != _generation ||
        data is! Map ||
        data['available'] != true) {
      return;
    }
    login = data['login'] == true;
    activity = data['activity'] == true;
    available = true;
    if ((login || activity) && _renew == null) {
      await _connect(false);
      if (generation == _generation) await _update(login, activity);
    }
  }

  Future<void> _connect(bool ask) async {
    if (Firebase.apps.isEmpty) await Firebase.initializeApp();
    final fcm = FirebaseMessaging.instance;
    final settings = ask
        ? await fcm.requestPermission()
        : await fcm.getNotificationSettings();
    if (settings.authorizationStatus != AuthorizationStatus.authorized &&
        settings.authorizationStatus != AuthorizationStatus.provisional) {
      throw StateError('permission');
    }
    await fcm.setAutoInitEnabled(true);
    if (Platform.isIOS) {
      for (int i = 0; i < 10 && await fcm.getAPNSToken() == null; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 300));
      }
    }
  }

  Future<void> change(bool login, bool activity) async {
    final generation = _generation;
    if (login || activity) await _connect(true);
    if (generation == _generation) await _update(login, activity);
  }

  Future<void> _update(
    bool nextLogin,
    bool nextActivity, {
    String? rotated,
  }) async {
    final generation = _generation;
    final enabled = nextLogin || nextActivity;
    final token = enabled
        ? rotated ?? await FirebaseMessaging.instance.getToken()
        : null;
    if (enabled && token == null) throw StateError('token');
    if (generation != _generation) return;
    await send(
      '/me/push',
      body: {'token': token, 'login': nextLogin, 'activity': nextActivity},
    );
    if (generation != _generation) return;
    login = nextLogin;
    activity = nextActivity;
    if (enabled) {
      _renew ??= FirebaseMessaging.instance.onTokenRefresh.listen((
        value,
      ) async {
        try {
          await _update(login, activity, rotated: value);
        } catch (_) {
          /* retry on the next start */
        }
      });
    } else {
      await _renew?.cancel();
      _renew = null;
      if (Firebase.apps.isNotEmpty) {
        await FirebaseMessaging.instance.setAutoInitEnabled(false);
        await FirebaseMessaging.instance.deleteToken();
      }
    }
  }

  void close() {
    _generation++;
    unawaited(_renew?.cancel());
    _renew = null;
    login = activity = available = false;
  }
}
