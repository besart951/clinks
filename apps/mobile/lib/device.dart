import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'backend.dart';
import 'domain/phone_pairing.dart';
import 'mobile_widgets.dart';
import 'scan.dart';

class DevicePage extends StatefulWidget {
  final MobileBackend backend;
  final String Function(String) t;
  const DevicePage({super.key, required this.backend, required this.t});
  @override
  State<DevicePage> createState() => _DeviceState();
}

class _DeviceState extends State<DevicePage> {
  late final service = widget.backend.phonePairing();
  String t(String k) => widget.t(k);
  Timer? poll;
  List<dynamic> devices = [], requests = [], sessions = [];
  Pairing? pending;
  bool busy = false, loading = false;
  String? error;
  @override
  void initState() {
    super.initState();
    unawaited(load());
    unawaited(
      widget.backend.loadPush().then((_) {
        if (mounted) setState(() {});
      }),
    );
    poll = Timer.periodic(const Duration(seconds: 5), (_) => load());
  }

  @override
  void dispose() {
    poll?.cancel();
    super.dispose();
  }

  Future<void> load() async {
    if (busy || loading) return;
    loading = true;
    try {
      final data = await widget.backend.phoneStatus();
      final stored = await service.pending();
      final list = await widget.backend.listSessions();
      if (mounted) {
        setState(() {
          devices = data['devices'];
          if (!busy) {
            if (devices.any((d) => d['current'] == true)) {
              pending = null;
            } else {
              pending ??= stored;
            }
          }
          requests = data['requests'];
          sessions = list;
        });
      }
    } catch (_) {
      if (mounted) setState(() => error = t('error.ws.offline'));
    } finally {
      loading = false;
    }
  }

  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } on ApiFailure catch (e) {
      error = e.message;
    } catch (_) {
      error = t('invalid');
    } finally {
      if (mounted) {
        setState(() => busy = false);
        unawaited(load());
      }
    }
  }

  Future<void> confirmPair(Pairing pair) => run(() async {
    try {
      await service.activate(pair, t('finish_pair'));
      pending = null;
    } on ApiFailure catch (e) {
      if (e.status == 400 || e.status == 409) {
        await widget.backend.clearPendingPhone(pair.id);
        await service.keys.remove(pair.alias);
        pending = null;
      }
      rethrow;
    }
  });

  Future<void> pair() => run(() async {
    final code = await Navigator.push<String>(
      context,
      MaterialPageRoute(builder: (_) => CameraPage(t('pair'))),
    );
    if (code != null && mounted) pending = await service.begin(code, t('pair'));
  });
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
    if (ok == true && mounted) await run(action);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      toolbarHeight: MediaQuery.textScalerOf(context).scale(20) * 2.4 + 12,
      title: Text(t('security'), maxLines: 2, softWrap: true),
    ),
    body: MobileList(
      children: [
        if (error != null) Text(error!),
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
                onPressed: busy ? null : () => confirmPair(pair),
                child: Text(t(pair.codes.isEmpty ? 'finish_pair' : 'activate')),
              ),
            ],
          ),
        for (final r in requests)
          _Request(
            key: ValueKey(r['nonce']),
            label: r['label'],
            t: t,
            busy: busy,
            answer: (answer) =>
                run(() => service.answer(r['nonce'], answer, t('login'))),
          ),
        MobilePanel(
          spacing: 12,
          children: [
            if (pending == null && !devices.any((d) => d['current'] == true))
              FilledButton.icon(
                onPressed: busy ? null : pair,
                icon: const Icon(Icons.qr_code_scanner),
                label: Text(t('pair')),
              ),
            if (widget.backend.push.available) ...[
              Text(t('push_hint')),
              SwitchListTile(
                title: Text(t('push_login')),
                value: widget.backend.push.login,
                onChanged: busy
                    ? null
                    : (v) => run(
                        () => widget.backend.push.change(
                          v,
                          widget.backend.push.activity,
                        ),
                      ),
              ),
              SwitchListTile(
                title: Text(t('push_activity')),
                value: widget.backend.push.activity,
                onChanged: busy
                    ? null
                    : (v) => run(
                        () => widget.backend.push.change(
                          widget.backend.push.login,
                          v,
                        ),
                      ),
              ),
            ] else
              Text(t('push_missing')),
            for (final d in devices)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.smartphone),
                title: Text(d['label']),
                subtitle: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: () => revoke(d['label'], () async {
                      await widget.backend.revokePhone(d['id']);
                      if (d['current'] == true) {
                        await widget.backend.validateAccess();
                      }
                    }),
                    child: Text(t('block')),
                  ),
                ),
              ),
          ],
        ),
        MobilePanel(
          children: [
            Text(t('sessions'), style: Theme.of(context).textTheme.titleMedium),
            for (final s in sessions)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(s['device']),
                subtitle: s['ip'] == null ? null : Text(s['ip']),
                trailing: s['current'] == true
                    ? const Icon(Icons.check_circle_outline)
                    : IconButton(
                        tooltip: t('block'),
                        icon: const Icon(Icons.logout),
                        onPressed: () => revoke(
                          s['device'],
                          () => widget.backend.endSession(s['id']),
                        ),
                      ),
              ),
          ],
        ),
      ],
    ),
  );
}

class _Request extends StatefulWidget {
  final String label;
  final String Function(String) t;
  final ValueChanged<String> answer;
  final bool busy;
  const _Request({
    super.key,
    required this.label,
    required this.t,
    required this.answer,
    required this.busy,
  });
  @override
  State<_Request> createState() => _RequestState();
}

class _RequestState extends State<_Request> {
  String value = '';
  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          Text(
            widget.t('login'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          Text(widget.label),
          TextField(
            keyboardType: TextInputType.number,
            maxLength: 2,
            autocorrect: false,
            decoration: InputDecoration(labelText: widget.t('number')),
            onChanged: (v) => setState(() => value = v),
          ),
          Wrap(
            children: [
              FilledButton(
                onPressed: widget.busy || !RegExp(r'^\d{2}$').hasMatch(value)
                    ? null
                    : () => widget.answer(value),
                child: Text(widget.t('confirm')),
              ),
              TextButton(
                onPressed: widget.busy ? null : () => widget.answer('deny'),
                child: Text(widget.t('reject')),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}
