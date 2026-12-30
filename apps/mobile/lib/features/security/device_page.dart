import 'package:material_ui/material_ui.dart';

import '../../data/session/devices.dart';
import '../shared/mobile_widgets.dart';
import 'device_model.dart';
import 'login_request_card.dart';

class DevicePage extends StatefulWidget {
  final DeviceAccess backend;
  final Future<String?> Function() scanCode;
  final String Function(String) t;
  const DevicePage({
    super.key,
    required this.backend,
    required this.scanCode,
    required this.t,
  });
  @override
  State<DevicePage> createState() => _DeviceState();
}

class _DeviceState extends State<DevicePage> {
  late final model = DeviceModel(widget.backend, widget.t);
  String t(String k) => widget.t(k);
  @override
  void initState() {
    super.initState();
    model.start();
  }

  @override
  void dispose() {
    model.dispose();
    super.dispose();
  }

  Future<void> pair() => model.pair(widget.scanCode);
  Future<void> revoke(String name, Future<void> Function() action) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(t('block')),
        content: Text(name),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(t('cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(t('block')),
          ),
        ],
      ),
    );
    if (ok == true && mounted) await action();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: model,
    builder: (context, _) {
      final busy = model.busy, error = model.error, pending = model.pending;
      final requests = model.requests,
          devices = model.devices,
          sessions = model.sessions;
      return Scaffold(
        appBar: AppBar(
          toolbarHeight: MediaQuery.textScalerOf(context).scale(20) * 2.4 + 12,
          title: Text(t('security'), maxLines: 2, softWrap: true),
        ),
        body: MobileList(
          children: [
            if (error != null) Text(error),
            if (busy) const LinearProgressIndicator(),
            if (pending case final pair?)
              MobilePanel(
                spacing: 12,
                children: [
                  if (pair.codes.isNotEmpty) ...[
                    Text(t('recover')),
                    SelectableText(pair.codes.join('\n')),
                  ],
                  FilledButton(
                    onPressed: busy ? null : () => model.confirmPair(pair),
                    child: Text(
                      t(pair.codes.isEmpty ? 'finish_pair' : 'activate'),
                    ),
                  ),
                ],
              ),
            for (final r in requests)
              LoginRequestCard(
                key: ValueKey(r.nonce),
                label: r.label,
                t: t,
                busy: busy,
                answer: (answer) => model.answer(r, answer),
              ),
            MobilePanel(
              spacing: 12,
              children: [
                if (pending == null && !devices.any((d) => d.current == true))
                  FilledButton.icon(
                    onPressed: busy ? null : pair,
                    icon: const Icon(Icons.qr_code_scanner),
                    label: Text(t('pair')),
                  ),
                if (model.pushAvailable) ...[
                  Text(t('push_hint')),
                  SwitchListTile(
                    title: Text(t('push_login')),
                    value: model.pushLogin,
                    onChanged: busy ? null : model.changeLogin,
                  ),
                  SwitchListTile(
                    title: Text(t('push_activity')),
                    value: model.pushActivity,
                    onChanged: busy ? null : model.changeActivity,
                  ),
                ] else
                  Text(t('push_missing')),
                for (final d in devices)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.smartphone),
                    title: Text(d.label),
                    subtitle: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton(
                        onPressed: busy
                            ? null
                            : () => revoke(d.label, () => model.revoke(d)),
                        child: Text(t('block')),
                      ),
                    ),
                  ),
              ],
            ),
            MobilePanel(
              children: [
                Text(
                  t('sessions'),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                for (final s in sessions)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(s.device),
                    subtitle: s.ip == null ? null : Text(s.ip!),
                    trailing: s.current == true
                        ? const Icon(Icons.check_circle_outline)
                        : IconButton(
                            tooltip: t('block'),
                            icon: const Icon(Icons.logout),
                            onPressed: busy
                                ? null
                                : () => revoke(
                                    s.device,
                                    () => model.endSession(s),
                                  ),
                          ),
                  ),
              ],
            ),
          ],
        ),
      );
    },
  );
}
