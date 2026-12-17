import 'dart:math';
import 'dart:convert';

import 'package:path_provider/path_provider.dart';
import 'package:powersync/powersync.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../schema.g.dart';

typedef DatabaseFactory = Future<PowerSyncDatabase> Function(
  String scope,
  String? customPath,
);

class EncryptedDatabase {
  final FlutterSecureStorage store;
  EncryptedDatabase(this.store);

  Future<PowerSyncDatabase> open(String scope, String? customPath) async {
    final keyId = 'key.$scope';
    var key = await store.read(key: keyId);
    if (key == null) {
      final random = Random.secure();
      key = base64Url.encode(
        List<int>.generate(32, (_) => random.nextInt(256)),
      );
      await store.write(key: keyId, value: key);
    }
    final base =
        customPath ??
        '${(await getApplicationSupportDirectory()).path}/workspace';
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '$base-$scope.db',
      encryption: EncryptionOptions(key: key),
    );
    try {
      await db.initialize();

      return db;
    } catch (_) {
      await db.close();
      rethrow;
    }
  }
}
