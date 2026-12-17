import 'dart:convert';

import '../common.dart';
import '../access.dart';
import 'store.dart';

typedef OrderItem = ({String category, String activity});
typedef VisitService = ({
  String party,
  String visit,
  OrderItem item,
  int minutes,
  bool extra,
});

abstract interface class CareRepository {
  Stream<Map<String, Rows>> vitals(String party);
  Stream<Rows> records(String table, String party, {String? visit});
  Future<List<OrderItem>> prescribed(String party, String date);
  Future<void> record(VisitService service);
  Future<void> note(String area, String party, String? visit, String text);
  Future<void> measure(String party, String? visit, RowData values);
  Future<void> complete(String id);
}

class LocalCare implements CareRepository {
  final WorkspaceStore store;
  LocalCare(this.store);
  @override
  Stream<Map<String, Rows>> vitals(String party) => combineRows({
    for (final table in ['vital_signs', 'vital_limits'])
      table: store.observe(table, party: party),
  });
  @override
  Stream<Rows> records(String table, String party, {String? visit}) =>
      store.observe(table, party: party, visit: visit);
  @override
  Future<List<OrderItem>> prescribed(String party, String date) async {
    store.guard();
    final order = await store.db.getOptional(
      'SELECT items FROM care_orders WHERE tenant_id=? AND party_id=? AND valid_from<=? AND valid_until>=? ORDER BY valid_from DESC,id LIMIT 1',
      [store.grant.tenant.id, party, date, date],
    );
    if (order == null) return const [];
    return [
      for (final item in jsonDecode(order['items'] as String))
        (
          category: item['category'] as String,
          activity: item['activity'] as String,
        ),
    ];
  }

  @override
  Future<void> record(VisitService service) async {
    await store.insert('visit_services', {
      'party_id': service.party,
      'appointment_id': service.visit,
      'user_id': store.grant.user,
      'activity': service.item.activity,
      'category': service.item.category,
      'minutes': service.minutes,
      'outside_order': service.extra ? 1 : 0,
    });
  }

  @override
  Future<void> note(
    String area,
    String party,
    String? visit,
    String text,
  ) async {
    if (area != 'physio' && area != 'spitex') throw ArgumentError(area);
    await store.insert('${area}_notes', {
      'kind': area,
      'party_id': party,
      'appointment_id': visit,
      'date': dayKey(DateTime.now()),
      'author_id': store.grant.user,
      'subjective': text,
      'objective': '',
      'assessment': '',
      'plan': '',
    });
  }

  @override
  Future<void> measure(String party, String? visit, RowData values) async {
    await store.insert('vital_signs', {
      ...values,
      'party_id': party,
      'appointment_id': visit,
      'measured_at': iso(DateTime.now()),
      'measured_by': store.grant.user,
      'note': '',
    });
  }

  @override
  Future<void> complete(String id) =>
      store.update('appointments', id, {'status': 'done'});
}
