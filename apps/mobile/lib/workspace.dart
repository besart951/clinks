import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:powersync/powersync.dart';

import 'access.dart';
import 'backend.dart';
import 'common.dart';
import 'capture.dart';
import 'domain/work_time.dart';
import 'data/store.dart';
import 'data/chat_repository.dart';
import 'data/tasks.dart';
import 'data/work_time.dart';
import 'data/care_repository.dart';
import 'data/outbox.dart';
export 'common.dart';

class WorkspaceRepository implements WorkspaceReader {
  final MobileBackend _backend;
  final PowerSyncDatabase db;
  bool get connected => db.currentStatus.connected;
  bool get hasSynced => db.currentStatus.hasSynced == true;
  Stream<SyncStatus> get statusStream => db.statusStream;
  Future<UploadQueueStats> stats() => db.getUploadQueueStats();
  @override
  final WorkspaceAccess grant;
  WorkspaceRepository(this._backend)
    : db = _backend.database!,
      grant = _backend.access!;
  void guard() {
    if (_backend.database != db ||
        _backend.access?.valid(DateTime.now()) != true) {
      throw StateError('expired');
    }
  }

  late final store = WorkspaceStore(db, grant, guard);
  late final capture = CaptureRepository(store);
  late final TaskRepository tasks = LocalTasks(store);
  late final TimeRepository time = LocalTime(store);
  late final CareRepository care = LocalCare(store);
  late final ChatRepository chat = RemoteChat(_backend.authorized, guard);
  late final Outbox outbox = LocalOutbox(
    store,
    _backend.authorized,
    () => _backend.offline,
  );
  @override
  Stream<Map<String, Rows>> watch() {
    final tables = <String>[
      'parties',
      'party_roles',
      'party_addresses',
      'party_contact_points',
      'visit_parties',
      'visit_party_addresses',
      'visit_party_contact_points',
      'appointments',
      'users',
      'work_time_blocks',
      'work_time_weeks',
      'work_time_accounts',
      'employee_target_times',
      'tasks',
      'notifications',
      'pending_actions',
      'work_time_days',
    ];

    return combineRows({for (final name in tables) name: store.observe(name)});
  }

  Future<void> markRead(String id) =>
      store.update('notifications', id, {'is_read': 1});
  Future<void> comment(String party, String text) async {
    await store.insert('contact_comments', {
      'target': jsonEncode({'kind': 'party', 'id': party}),
      'body': text,
      'author_id': grant.user,
      'mentions': '[]',
    });
  }

  Future<void> claim(RowData visit) async {
    guard();
    await _backend.authorized(
      '/spitex/visits/${visit["id"]}/reserve/claim',
      body: {'revision': visit['revision']},
    );
  }
}

class WorkspaceModel extends ChangeNotifier {
  final WorkspaceReader repo;
  WorkspaceModel(this.repo);
  WorkspaceAccess get grant => repo.grant;
  bool can(String right) => grant.can(right);
  bool get care => can('spitex.own.read');
  bool get hasCalendar => care || can('calendar.read');
  Map<String, Rows> data = {};
  Rows rows(String table) => data[table] ?? const [];
  bool loading = true, failed = false;
  StreamSubscription<Map<String, Rows>>? _listener;
  void start() {
    _listener = repo.watch().listen(
      (value) {
        data = value;
        loading = false;
        failed = false;
        notifyListeners();
      },
      onError: (Object error) {
        failed = true;
        loading = false;
        notifyListeners();
      },
    );
  }

  @override
  void dispose() {
    _listener?.cancel();
    super.dispose();
  }

  Rows get people =>
      {
        for (final row in [...rows('visit_parties'), ...rows('parties')])
          if (row['archived'] != 1) row['id']: row,
      }.values.toList()..sort(
        (a, b) => a['display_name'].toString().compareTo(
          b['display_name'].toString(),
        ),
      );
  String name(dynamic id) => person(id)?['display_name'] ?? '';
  RowData? person(dynamic id) =>
      rows('parties').where((p) => p['id'] == id).firstOrNull ??
      rows('visit_parties').where((p) => p['id'] == id).firstOrNull;
  String userName(String id) {
    final row = rows('users').where((p) => p['id'] == id).firstOrNull;
    return [row?['first_name'], row?['last_name']].nonNulls.join(' ');
  }

  String phone(dynamic id) =>
      [...rows('visit_party_contact_points'), ...rows('party_contact_points')]
          .where(
            (p) =>
                p['party_id'] == id &&
                const {'phone', 'mobile'}.contains(p['channel']),
          )
          .firstOrNull?['value'] ??
      '';
  String address(dynamic id) {
    final a = [
      ...rows('visit_party_addresses'),
      ...rows('party_addresses'),
    ].where((p) => p['party_id'] == id).firstOrNull;
    return a == null
        ? ''
        : [
            a['street'],
            a['house_number'],
            a['zip'],
            a['city'],
          ].nonNulls.join(' ');
  }

  Rows schedule(DateTime date, {bool week = false}) {
    final from = week
        ? monday(date)
        : DateTime(date.year, date.month, date.day);
    final end = DateTime(from.year, from.month, from.day + (week ? 7 : 1));
    return rows('appointments').where((r) {
      if (r['status'] == 'cancelled' || r['kind'] == 'spitex' && !care) {
        return false;
      }
      final at = stamp(r['starts_at']);
      return !at.isBefore(from) && at.isBefore(end);
    }).toList();
  }

  Rows get mine => rows('tasks')
      .where(
        (r) => (jsonDecode(r['assignee_ids'] ?? '[]') as List).contains(
          grant.user,
        ),
      )
      .toList();
  RowData? get running =>
      rows('work_time_blocks').where((b) => b['ends_at'] == null).firstOrNull;
  int minutes(DateTime day, {String kind = 'work'}) => rows('work_time_blocks')
      .where((r) => r['kind'] == kind)
      .fold(0, (sum, row) {
        final start = stamp(row['starts_at']),
            end = row['ends_at'] == null
                ? DateTime.now()
                : stamp(row['ends_at']);
        final from = DateTime(day.year, day.month, day.day),
            to = DateTime(day.year, day.month, day.day + 1);
        final span = (end.isAfter(to) ? to : end)
            .difference(start.isBefore(from) ? from : start)
            .inMinutes;
        return sum + (span > 0 ? span : 0);
      });

  int target(DateTime date) => dailyTarget(
    date,
    rows('employee_target_times').map(
      (row) => (
        from: row['valid_from'] as String,
        weekly: row['weekly_target_minutes'] as int,
      ),
    ),
    off: rows('work_time_days')
        .any((row) => row['date'] == dayKey(date) && row['kind'] == 'off'),
  );
}
