import 'strings.g.dart';

String mobileText(String locale, String key) =>
    labels[key]![locale.startsWith('de') ? 0 : 1];
