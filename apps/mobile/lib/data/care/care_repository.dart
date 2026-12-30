import '../../domain/care/clinical_access.dart';
import '../../domain/care/records.dart';
import '../../domain/care/vitals.dart';

export '../../domain/care/records.dart' show OrderItem, VisitService;

abstract interface class CareHistory {
  Stream<List<VitalSample>> vitals(String party);
  Stream<List<CareRecord>> records(
    RecordKind kind,
    String party, {
    String? visit,
  });
}

abstract interface class CareRecorder {
  Future<List<OrderItem>> prescribed(String party, String date);
  Future<void> record(VisitService service);
  Future<void> measure(String party, String? visit, VitalMeasurements values);
}

abstract interface class CareRepository implements CareHistory, CareRecorder {
  Future<void> note(
    ClinicalArea area,
    String party,
    String? visit,
    String text,
  );
}
