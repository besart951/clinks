import 'package:material_ui/material_ui.dart';

import '../../domain/session/workspace_access.dart';
import '../shared/mobile_widgets.dart';
import '../shared/workspace_tab.dart';

List<Widget> more({
  required Label t,
  required WorkspaceAccess grant,
  required bool online,
  required ThemeMode mode,
  required ValueChanged<ThemeMode> setTheme,
  required ValueChanged<bool> exit,
  required ValueChanged<WorkspaceTab> go,
  required VoidCallback security,
  required VoidCallback lock,
  required VoidCallback showChat,
  required VoidCallback scan,
  required VoidCallback voice,
}) => [
  if (!grant.spitexFocused)
    panel([
      if (WorkspaceTab.tasks.available(grant))
        item(Icons.task_alt, t('tasks'), () => go(WorkspaceTab.tasks)),
      item(Icons.forum_outlined, t('chat'), () => showChat()),
      if (grant.canScan)
        item(Icons.document_scanner_outlined, t('scanner'), scan),
      if (grant.canRecord)
        item(Icons.keyboard_voice_outlined, t('voice'), () => voice()),
      item(
        Icons.notifications_none,
        t('messages'),
        () => go(WorkspaceTab.messages),
      ),
    ]),
  panel([
    item(Icons.shield_outlined, t('security'), security),
    item(Icons.lock_outline, t('lock'), lock),
    item(
      Icons.sync,
      t('sync'),
      () => go(WorkspaceTab.sync),
      detail: t(online ? 'online' : 'cached'),
    ),
    item(
      Icons.business,
      t('change'),
      () => exit(false),
      detail: grant.tenant.name,
    ),
    title(t('theme')),
    chips(
      t,
      ['system', 'light', 'dark'],
      mode.name,
      (v) => setTheme(ThemeMode.values.byName(v)),
    ),
    item(Icons.logout, t('ui.sign_out'), () => exit(true)),
  ]),
];
