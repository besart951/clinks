import 'dart:convert';

import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../../domain/care/records.dart';
import '../../domain/care/vitals.dart';
import '../../domain/shared/dates.dart';
import '../agenda/visits.dart';
import '../local/combine_rows.dart';
import '../local/records.dart';
import '../rows.dart';
import 'care_records.dart';
import 'care_repository.dart';
import 'contact_area.dart';
import 'vital_records.dart';

class LocalCare implements CareRepository {
  final ObservableRecords store;
  final Transactions _transactions;
  final DateTime Function() now;
  LocalCare(this.store, this._transactions, {this.now = DateTime.now});

  @override
  Stream<List<VitalSample>> vitals(String party) => combineRows({
    for (final source in vitalSources)
      source.name: store.observe(source, party: party),
  }).map(decodeVitals);
  @override
  Stream<List<CareRecord>> records(
    RecordKind kind,
    String party, {
    String? visit,
  }) => store
      .observe(historySource(kind), party: party, visit: visit)
      .map((rows) => decodeRecords(kind, rows));
  @override
  Future<List<OrderItem>> prescribed(String party, String date) async {
    final order = await store.first(
      'care_orders',
      'party_id=? AND valid_from<=? AND valid_until>=?',
      [party, date, date],
      orderBy: 'valid_from DESC,id',
    );
    if (order == null) return const [];
    return [
      for (final item
          in (jsonDecode(order['items'] as String) as List).cast<RowData>())
        (
          category: item['category'] as String,
          activity: item['activity'] as String,
        ),
    ];
  }

  /// PowerSync can replace or remove a visit while a form is open. Read the
  /// assignment in the same tenant transaction that will append the record.
  Future<void> _append(
    String party,
    String? visit,
    Future<void> Function(TenantRecords) save, {
    ClinicalArea? noteArea,
  }) => _transactions.write((rows) async {
    final current = visit == null ? null : await requireVisit(rows, visit);
    if (current != null && current.party != party) throw VisitUnavailable();
    if (current == null &&
        await contactArea(rows, party) != (noteArea ?? ClinicalArea.spitex)) {
      throw VisitUnavailable();
    }
    final access = ClinicalAccess(rows.grant);
    final allowed = noteArea == null
        ? access.canRecord(current)
        : access.allowsDictation(noteArea) &&
              (current == null || ClinicalArea.forVisit(current) == noteArea);
    if (!allowed) throw VisitUnavailable();
    await save(rows);
  });

  @override
  Future<void> record(VisitService service) =>
      _append(service.party, service.visit, (rows) async {
        await rows.insert('visit_services', {
          'party_id': service.party,
          'appointment_id': service.visit,
          'user_id': rows.grant.user,
          'activity': service.item.activity,
          'category': service.item.category,
          'minutes': service.minutes,
          'outside_order': service.extra ? 1 : 0,
        });
      });

  @override
  Future<void> note(
    ClinicalArea area,
    String party,
    String? visit,
    String text,
  ) => _append(party, visit, (rows) async {
    await rows.insert('${area.name}_notes', {
      'kind': area.name,
      'party_id': party,
      'appointment_id': visit,
      'date': dayKey(now()),
      'author_id': rows.grant.user,
      'subjective': text,
      'objective': '',
      'assessment': '',
      'plan': '',
    });
  }, noteArea: area);

  @override
  Future<void> measure(String party, String? visit, VitalMeasurements values) =>
      _append(party, visit, (rows) async {
        await rows.insert('vital_signs', {
          ...vitalColumns(values),
          'party_id': party,
          'appointment_id': visit,
          'measured_at': iso(now()),
          'measured_by': rows.grant.user,
          'note': '',
        });
      });
}
