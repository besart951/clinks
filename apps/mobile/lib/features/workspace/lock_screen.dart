import 'package:material_ui/material_ui.dart';

import '../shared/mobile_widgets.dart';
import 'workspace_monitor.dart';

class LockScreen extends StatelessWidget {
  final WorkspaceMonitor monitor;
  final Label t;
  final VoidCallback logout;
  const LockScreen({
    super.key,
    required this.monitor,
    required this.t,
    required this.logout,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.lock_outline, size: 48),
            if (monitor.expired) Text(t('expired')),
            if (monitor.unlockHint case final key?)
              Semantics(
                liveRegion: true,
                child: Text(t(key), textAlign: TextAlign.center),
              ),
            FilledButton(
              onPressed: () => monitor.unlock(t('unlock')),
              child: Text(t('unlock')),
            ),
            TextButton(onPressed: logout, child: Text(t('ui.sign_out'))),
          ],
        ),
      ),
    ),
  );
}
