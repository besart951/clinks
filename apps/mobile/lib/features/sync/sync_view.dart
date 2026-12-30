import 'package:material_ui/material_ui.dart';

import '../../data/sync/outbox.dart';
import '../../data/workspace/ports.dart';
import '../../domain/sync/pending_action.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';

class SyncView {
  final WorkspaceNavigation nav;
  final SyncStatusReader status;
  final Outbox outbox;
  final Future<void> Function() check;
  SyncView(this.nav, this.status, this.outbox, this.check);
  Label get t => nav.t;

  List<Widget> syncPage(List<PendingAction> pending) => [
    panel([
      title(t(status.connected ? 'online' : 'cached')),
      FutureBuilder(
        future: status.pendingWrites(),
        builder: (_, s) =>
            Text('${t("waiting")} · ${(s.data ?? 0) + pending.length}'),
      ),
      for (final row in pending)
        item(
          Icons.sync_problem,
          row.failure ?? t('waiting'),
          () => nav.run(() => outbox.flush(retry: row.id)),
          detail: t('retry'),
          end: row.discardable
              ? IconButton(
                  tooltip: t('discard'),
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    final confirmed = await nav.sheet<bool>(
                      (ctx) => Column(
                        children: [
                          title(t('discard_change')),
                          FilledButton(
                            onPressed: () => Navigator.pop(ctx, true),
                            child: Text(t('discard')),
                          ),
                          TextButton(
                            onPressed: () => Navigator.pop(ctx, false),
                            child: Text(t('cancel')),
                          ),
                        ],
                      ),
                    );
                    if (confirmed == true && nav.mounted) {
                      await nav.run(() => outbox.discardRejected(row.id));
                    }
                  },
                )
              : null,
        ),
      OutlinedButton(onPressed: check, child: Text(t('retry'))),
    ]),
  ];
}
