import '../../domain/agenda/agenda.dart';

abstract interface class VisitActions {
  Future<void> claim(Visit visit);
  Future<void> complete(Visit visit);
}
