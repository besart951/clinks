import 'dart:convert';

import '../../l10n/strings.g.dart';

String noticeText(Object? raw, String locale, String Function(String) t) {
  Object? data = raw;
  if (raw is String) {
    try {
      data = jsonDecode(raw);
    } on FormatException {
      data = raw;
    }
  }
  String? message;
  if (data is Map) {
    final key = data['key'];
    if (key is String &&
        key.startsWith('ui.ws.notification.') &&
        labels.containsKey(key)) {
      final args = data['params'];
      message = t(key).replaceAllMapped(
        RegExp(r'\{(\w+)\}'),
        (m) => args is Map ? args[m[1]]?.toString() ?? '' : '',
      );
    } else {
      message = (data[locale] ?? data['de-CH'] ?? data['title'])?.toString();
    }
  } else {
    message = data?.toString();
  }
  return message ?? t('messages');
}
