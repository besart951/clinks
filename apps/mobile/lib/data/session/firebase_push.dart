import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'push.dart';

class FirebasePush implements PushProvider {
  const FirebasePush();

  @override
  Future<String?> token() => FirebaseMessaging.instance.getToken();
  @override
  Stream<String> get renewals => FirebaseMessaging.instance.onTokenRefresh;
  @override
  Future<void> disable() async {
    if (Firebase.apps.isNotEmpty) {
      await FirebaseMessaging.instance.setAutoInitEnabled(false);
      await FirebaseMessaging.instance.deleteToken();
    }
  }

  @override
  Future<void> connect(bool ask) async {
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
}
