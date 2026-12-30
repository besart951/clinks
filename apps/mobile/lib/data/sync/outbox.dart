import 'dart:async';

abstract interface class Outbox {
  Future<void> flush({String? retry});
  Future<void> accessFile(String id, String kind);
  Future<void> discardRejected(String id);
}
