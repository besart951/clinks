import 'package:flutter/widgets.dart';

import '../../data/capture/document_scanner.dart';
import '../../data/contacts/links.dart';
import '../../data/dictation/ports.dart';

/// Constructed at startup. Voice sessions get a fresh recorder per page.
typedef DeviceTools = ({
  ContactLinks links,
  DocumentScanner scanner,
  VoiceTools Function() voice,
  Widget Function(String title) camera,
});
