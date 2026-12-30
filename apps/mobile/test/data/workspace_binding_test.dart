import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/data/api_failure.dart';
import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/workspace_identity.dart';
import 'package:clinks_mobile/data/workspace/connection.dart';
import 'package:clinks_mobile/data/workspace/lease.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:clinks_mobile/domain/sync/pending_changes.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import '../support/workspace.dart';

final class _Identity implements WorkspaceIdentity {
  @override
  int scope = 0;
  @override
  String? get scopeKey => null;
  @override
  bool signedIn = true;
  @override
  Future<bool> get hasRefresh async => true;
  @override
  void useOfflineLease() {
    scope++;
    signedIn = false;
  }

  void replaceLogin() {
    scope++;
    signedIn = true;
  }

  final selecting = Completer<void>();
  final selectionDenied = Completer<void>();
  final selections = <String>[];
  final verifying = Completer<void>();
  final response = Completer<WorkspaceAccess?>();
  int checks = 0;
  @override
  Future<WorkspaceAccess?> verify(void Function() guard) {
    guard();
    if (!verifying.isCompleted) verifying.complete();
    checks++;
    return response.future;
  }

  @override
  Future<WorkspaceAccess?> select(
    String tenant, {
    required void Function() guard,
    required Future<void> Function() detach,
  }) async {
    guard();
    selections.add(tenant);
    if (!selecting.isCompleted) selecting.complete();
    await selectionDenied.future;
    guard();
    throw ApiFailure('refused', 403);
  }

  @override
  Future<String?> syncToken() async => null;
  @override
  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
    required void Function() guard,
  }) async {
    guard();
    return null;
  }
}

void main() {
  late WorkspaceConnection workspace;
  late _Identity identity;
  late PowerSyncDatabase database;
  late String? saved;
  late Completer<void> opening, proceed;
  late int expired;
  setUp(() async {
    final directory = await Directory.systemTemp.createTemp('clinks-binding-');
    addTearDown(() => directory.delete(recursive: true));
    database = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${directory.path}/test.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await database.initialize();
    final grant = accessFor();
    saved = encodeLease(grant);
    identity = _Identity();
    opening = Completer<void>();
    proceed = Completer<void>();
    expired = 0;
    workspace = WorkspaceConnection(
      api: 'api',
      syncEndpoint: 'sync',
      accessMessage: 'access changed',
      now: () => grant.checked,
      identity: identity,
      expire: () => expired++,
      bind: WorkspaceRepository.new,
      lease: StoredWorkspaceLease(
        SecretSlot(() async => saved, (next) async => saved = next),
      ),
      openDatabase: (_, _) async {
        opening.complete();
        await proceed.future;
        return database;
      },
    );
    addTearDown(() async {
      await workspace.close();
      if (!database.closed) await database.close();
    });
  });

  test('a different login during encrypted database open never receives the offline workspace', () async {
    final loading = workspace.restoreOffline();
    await opening.future;
    identity.replaceLogin();
    proceed.complete();
    await expectLater(loading, throwsStateError);
    expect(workspace.services, isNull);
    expect(database.closed, isTrue);
  });

  test('an old 401 cannot expire a replacement sign-in', () async {
    proceed.complete();
    await workspace.restoreOffline();
    final pending = workspace.validateAccess();
    await identity.verifying.future;
    identity.replaceLogin();
    identity.response.completeError(ApiFailure('stale', 401));
    await pending;
    expect(expired, 0);
    expect(workspace.accessValid, isFalse);
  });

  test(
    'an offline write is tied to the login that opened the database',
    () async {
      proceed.complete();
      await workspace.restoreOffline();
      final repo = workspace.services!;
      identity.replaceLogin();
      await expectLater(
        repo.tasks.addTask('old session', null, 'u'),
        throwsStateError,
      );
      expect(await database.getAll('SELECT id FROM tasks'), isEmpty);
    },
  );

  test('overlapping workspace checks use one directory result', () async {
    proceed.complete();
    await workspace.restoreOffline();
    final first = workspace.validateAccess();
    await identity.verifying.future;
    final second = workspace.validateAccess();
    identity.response.complete(null);
    await Future.wait([first, second]);
    expect(identity.checks, 1);
    expect(expired, 0);
  });

  test('only one initial tenant selection reaches the server', () async {
    final first = expectLater(
      workspace.open(accessFor(id: 'a').tenant),
      throwsA(isA<ApiFailure>().having((e) => e.status, 'status', 403)),
    );
    await identity.selecting.future;
    final second = expectLater(
      workspace.open(accessFor(id: 'b').tenant),
      throwsA(isA<PendingChanges>()),
    );
    identity.selectionDenied.complete();
    await Future.wait([first, second]);
    expect(identity.selections, ['a']);
    await expectLater(
      workspace.open(accessFor(id: 'c').tenant),
      throwsA(isA<ApiFailure>()),
    );
    expect(identity.selections, ['a', 'c']);
  });

  test(
    'a second restoration cannot replace the database being opened',
    () async {
      final first = expectLater(workspace.restoreOffline(), completion(isTrue));
      await opening.future;
      final second = expectLater(
        workspace.restoreOffline(),
        throwsA(isA<PendingChanges>()),
      );
      proceed.complete();
      await Future.wait([first, second]);
      expect(workspace.services, isNotNull);
      expect(database.closed, isFalse);
    },
  );

  test(
    'a mismatched refreshed grant can never replace the offline lease',
    () async {
      proceed.complete();
      await workspace.restoreOffline();
      final previous = saved;
      final pending = workspace.validateAccess();
      await identity.verifying.future;
      identity.signedIn = true;
      identity.response.complete(accessFor(id: 'other'));
      await pending;
      expect(saved, previous);
      expect(workspace.offline, isTrue);
      expect(expired, 1);
    },
  );

  test(
    'offline tenant selection leaves the original lease and services available',
    () async {
      proceed.complete();
      await workspace.restoreOffline();
      final previous = workspace.services!;
      final before = saved;
      await expectLater(
        workspace.open(accessFor(id: 'b').tenant),
        throwsStateError,
      );
      expect(workspace.services, same(previous));
      expect(saved, before);
      await previous.tasks.addTask('offline', null, 'u');
      expect(await workspace.hasPending(), isTrue);
    },
  );
}
