import 'package:flutter/foundation.dart';

import '../shared/clinical_directory.dart';

/// An open file also follows reassignment or removal of the selected visit.
abstract interface class CareContext implements ClinicalDirectory, Listenable {
  DateTime Function() get now;
}
