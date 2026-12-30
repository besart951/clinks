import 'package:flutter/foundation.dart';

import '../../domain/shared/dates.dart';

class AgendaFilter extends ChangeNotifier {
  final DateTime Function() now;
  AgendaFilter(this.now) : _date = now();
  DateTime _date;
  bool _week = false;
  String _filter = 'all';
  DateTime get date => _date;
  bool get week => _week;
  String get filter => _filter;

  void apply(String value) {
    _filter = value;
    notifyListeners();
  }

  void showWeek(bool value) {
    _week = value;
    notifyListeners();
  }

  void showDay(DateTime value) {
    _date = value;
    showWeek(false);
  }

  void _move(DateTime value) {
    _date = value;
    notifyListeners();
  }

  void today() => _move(now());
  void shiftBack() => _move(dayOffset(date, -7));
  void shiftForward() => _move(dayOffset(date, 7));
  void showUnassigned() {
    _filter = 'unassigned';
    showDay(now());
  }
}
