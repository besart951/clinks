import 'package:material_ui/material_ui.dart';

import '../../domain/session/workspace_access.dart';
import '../shared/mobile_theme.dart';
import '../shared/mobile_widgets.dart';
import '../shared/workspace_tab.dart';

class WorkspaceScaffold extends StatelessWidget {
  final WorkspaceAccess grant;
  final WorkspaceTab tab;
  final bool online;
  final int unread;
  final Label t;
  final ValueChanged<WorkspaceTab> go;
  final VoidCallback quick, changeTenant;
  final Widget child;

  const WorkspaceScaffold({
    super.key,
    required this.grant,
    required this.tab,
    required this.online,
    required this.unread,
    required this.t,
    required this.go,
    required this.quick,
    required this.changeTenant,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final tabs = WorkspaceTab.primary(grant);
    final active = tabs.indexOf(tab);
    return PopScope(
      canPop: tab == WorkspaceTab.start,
      onPopInvokedWithResult: (ok, _) {
        if (!ok) go(WorkspaceTab.start);
      },
      child: Scaffold(
        appBar: _header(context, back: active < 0),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 780),
              child: child,
            ),
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: active < 0 ? tabs.indexOf(WorkspaceTab.more) : active,
          onDestinationSelected: (i) => go(tabs[i]),
          destinations: [
            for (final tab in tabs)
              NavigationDestination(icon: Icon(_icon(tab)), label: t(tab.name)),
          ],
        ),
      ),
    );
  }

  IconData _icon(WorkspaceTab tab) => switch (tab) {
    WorkspaceTab.start => Icons.home_outlined,
    WorkspaceTab.visits ||
    WorkspaceTab.appointments => Icons.calendar_month_outlined,
    WorkspaceTab.time => Icons.schedule,
    WorkspaceTab.contacts => Icons.people_outline,
    WorkspaceTab.more => Icons.grid_view_rounded,
    WorkspaceTab.messages => Icons.notifications_none,
    WorkspaceTab.sync => Icons.sync,
    WorkspaceTab.tasks => Icons.task_alt,
  };

  AppBar _header(BuildContext ctx, {required bool back}) {
    final dark = Theme.of(ctx).brightness == Brightness.dark;
    final statusColor = online
        ? dark
              ? const Color(0xff75deb6)
              : const Color(0xff116b51)
        : dark
        ? const Color(0xffffc68b)
        : const Color(0xff984508);
    return AppBar(
      automaticallyImplyLeading: false,
      leadingWidth: 46,
      leading: back
          ? BackButton(onPressed: () => go(WorkspaceTab.start))
          : const Padding(
              padding: EdgeInsets.only(left: 12),
              child: CircleAvatar(
                backgroundColor: blue,
                child: Icon(Icons.link_rounded, color: Colors.white),
              ),
            ),
      titleSpacing: 10,
      title: InkWell(
        onTap: changeTenant,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Tooltip(
              message: grant.tenant.name,
              child: Text(
                grant.tenant.name,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            Row(
              children: [
                Icon(Icons.circle, size: 8, color: statusColor),
                const SizedBox(width: 5),
                Text(
                  t(online ? "online" : "cached"),
                  style: TextStyle(color: statusColor, fontSize: 12),
                ),
              ],
            ),
          ],
        ),
      ),
      actions: [
        if (!grant.spitexFocused) ...[
          IconButton(
            tooltip: t('new'),
            icon: const Icon(Icons.add_circle_outline),
            onPressed: quick,
          ),
          IconButton(
            tooltip: t('messages'),
            onPressed: () => go(WorkspaceTab.messages),
            icon: Badge.count(
              count: unread,
              isLabelVisible: unread > 0,
              child: const Icon(Icons.notifications_none),
            ),
          ),
        ],
      ],
    );
  }
}
