/// The subject of an action disappeared or its access changed during editing.
class RecordUnavailable extends StateError {
  RecordUnavailable() : super('Record unavailable');
}
