import 'dart:convert';
import 'dart:math';

import 'package:path_provider/path_provider.dart';
import 'package:powersync/powersync.dart';

import '../secrets/secret_slot.dart';
import 'schema.g.dart';

typedef DatabaseFactory = Future<PowerSyncDatabase> Function(
  String scope,
  String? customPath,
);

class EncryptedDatabase {
  final SecretProvider secrets;
  EncryptedDatabase(this.secrets);

  Future<PowerSyncDatabase> open(String scope, String? customPath) async {
    final key = await secrets('key.$scope').readOrCreate(() {
      final random = Random.secure();
      return base64Url.encode(
        List<int>.generate(32, (_) => random.nextInt(256)),
      );
    });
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
