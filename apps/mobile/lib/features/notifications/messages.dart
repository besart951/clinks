import 'package:material_ui/material_ui.dart';

import '../../domain/notifications/notice.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import 'notice_text.dart';

class Messages {
  final WorkspaceNavigation nav;
  final String locale;
  final Future<void> Function(String) markRead;
  Messages(this.nav, this.locale, this.markRead);
  Label get t => nav.t;

  Widget notice(Notice row) {
    return item(
      row.read
          ? Icons.mark_email_read_outlined
          : Icons.mark_email_unread_outlined,
      noticeText(row.message, locale, t),
      () => nav.run(() => markRead(row.id)),
    );
  }

  List<Widget> messages(List<Notice> notices) => [
    if (notices.isEmpty) panel([Text(t('empty'))]),
    for (final row in notices.reversed) panel([notice(row)]),
  ];
}
