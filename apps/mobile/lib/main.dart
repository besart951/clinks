import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'backend.dart';
import 'data/device_lock.dart';
import 'device.dart';
import 'home.dart';
import 'mobile_theme.dart';
import 'mobile_widgets.dart';
import 'strings.g.dart';

String partyDisplayName(Map<String, Object?> row) =>
    (row['display_name'] as String? ?? '');

void main() => runApp(
  MaterialApp(
    theme: mobileTheme(Brightness.light),
    darkTheme: mobileTheme(Brightness.dark),
    home: const WorkspacePage(),
  ),
);

class WorkspacePage extends StatefulWidget {
  const WorkspacePage({super.key});
  @override
  State<WorkspacePage> createState() => _WorkspacePageState();
}

class _WorkspacePageState extends State<WorkspacePage> {
  final email = TextEditingController(),
      password = TextEditingController(),
      code = TextEditingController();
  late final bool english =
      WidgetsBinding.instance.platformDispatcher.locale.languageCode != 'de';
  late final backend = MobileBackend(
    english ? 'en-US' : 'de-CH',
    onSessionExpired: () {
      if (mounted) {
        setState(() {});
      }
    },
  );

  bool busy = false;
  bool showPassword = false;
  String? error;
  String t(String key) => labels[key]![english ? 1 : 0];
  bool valid(String origin) {
    final uri = Uri.tryParse(origin);
    return uri != null &&
        uri.host.isNotEmpty &&
        (uri.scheme == 'https' || (kDebugMode && uri.scheme == 'http'));
  }

  Future<void> run(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await work();
    } on ApiFailure catch (e) {
      error = e.message;
    } catch (_) {
      error = t('error.ws.offline');
    } finally {
      if (mounted) {
        setState(() => busy = false);
      } else {
        await backend.close();
      }
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (!valid(MobileBackend.api) || !valid(MobileBackend.syncEndpoint)) {
        setState(() => error = t('ui.ws.mobile.config'));
        return;
      }
      run(() async {
        if (!await backend.hasRefresh) return;
        final result = await backend.deviceLock.unlock(t('ui.mobile.unlock'));
        if (!mounted) return;
        if (result != DeviceUnlock.confirmed) {
          if (result.messageKey case final key?) error = t(key);
          return;
        }
        try {
          await backend.refresh();
          if (backend.session != null) await backend.loadTenants();
        } on ApiFailure {
          rethrow;
        } catch (_) {
          if (!await backend.restoreOffline()) {
            error = t('ui.mobile.reopen_online');
          }
        }
      });
    });
  }

  @override
  void dispose() {
    if (!busy) unawaited(backend.close());
    email.dispose();
    password.dispose();
    code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final challenge = backend.challenge != null || backend.verification != null;
    final db = backend.database;
    if (db != null) {
      return MobileHome(
        authenticated: true,
        key: ObjectKey(db),
        backend: backend,
        translate: t,
        onExit: (logout) => run(() async {
          if (logout) {
            await backend.logout();
          } else {
            await backend.loadTenants();
            await backend.leave();
          }
        }),
      );
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(t(backend.session != null ? 'ui.tenants' : 'ui.sign_in')),
        actions: [
          if (backend.session != null)
            IconButton(
              tooltip: t('ui.sign_out'),
              icon: const Icon(Icons.logout),
              onPressed: busy
                  ? null
                  : () => run(() async {
                      await backend.logout();
                    }),
            ),
        ],
      ),
      body: MobileList(
        maxWidth: 560,
        children: [
          MobilePanel(
            spacing: 12,
            children: [
              if (busy) const LinearProgressIndicator(),
              if (error != null)
                Semantics(
                  liveRegion: true,
                  child: Text(
                    error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              if (backend.session != null) ...[
                TextButton.icon(
                  onPressed: busy
                      ? null
                      : () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => DevicePage(
                              backend: backend,
                              t: (key) =>
                                  t(key.contains('.') ? key : 'ui.mobile.$key'),
                            ),
                          ),
                        ),
                  icon: const Icon(Icons.shield_outlined),
                  label: Text(t('ui.mobile.security')),
                ),
                if (backend.tenants.isEmpty) Text(t('ui.ws.mobile.existing')),
                for (final tenant in backend.tenants)
                  ListTile(
                    title: Text(tenant.name),
                    onTap: busy
                        ? null
                        : () => run(() async {
                            await backend.open(tenant);
                          }),
                  ),
              ] else ...[
                if (challenge)
                  TextField(
                    controller: code,
                    decoration: InputDecoration(
                      labelText: t('ui.ws.auth.code'),
                    ),
                    autofillHints: const [AutofillHints.oneTimeCode],
                  )
                else ...[
                  TextField(
                    controller: email,
                    decoration: InputDecoration(labelText: t('ui.email')),
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.username],
                  ),
                  TextField(
                    controller: password,
                    decoration: InputDecoration(
                      labelText: t('ui.password'),
                      suffixIcon: IconButton(
                        tooltip: t(
                          showPassword
                              ? 'ui.ws.auth.hide_password'
                              : 'ui.ws.auth.show_password',
                        ),
                        icon: Icon(
                          showPassword
                              ? Icons.visibility_off
                              : Icons.visibility,
                        ),
                        onPressed: () =>
                            setState(() => showPassword = !showPassword),
                      ),
                    ),
                    obscureText: !showPassword,
                    autocorrect: false,
                    enableSuggestions: false,
                    autofillHints: const [AutofillHints.password],
                  ),
                ],
                FilledButton(
                  onPressed:
                      busy ||
                          !valid(MobileBackend.api) ||
                          !valid(MobileBackend.syncEndpoint)
                      ? null
                      : () => run(() async {
                          if (challenge) {
                            await backend.confirm(code.text);
                            if (mounted) code.clear();
                          } else {
                            setState(() => showPassword = false);
                            await backend.login(email.text, password.text);
                            if (mounted) password.clear();
                          }
                        }),
                  child: Text(
                    t(challenge ? 'ui.ws.auth.verify_submit' : 'ui.sign_in'),
                  ),
                ),
                if (challenge)
                  TextButton(
                    onPressed: busy
                        ? null
                        : () => setState(() {
                            backend.challenge = backend.verification = null;
                            code.clear();
                            error = null;
                          }),
                    child: Text(t('ui.ws.auth.back_to_login')),
                  ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// An empty local query is only conclusive after the first sync for this tenant.
class ContactDirectory extends StatelessWidget {
  const ContactDirectory({
    super.key,
    required this.contacts,
    required this.synced,
    required this.failed,
    required this.t,
  });

  final Stream<List<String>> contacts;
  final bool synced;
  final bool failed;
  final String Function(String) t;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder(
      stream: contacts,
      builder: (context, snapshot) {
        final rows = snapshot.data;
        if (rows != null && rows.isNotEmpty) {
          return ListView.builder(
            itemCount: rows.length,
            itemBuilder: (context, index) => ListTile(title: Text(rows[index])),
          );
        }
        if (failed || snapshot.hasError) {
          return Center(child: Text(t('ui.ws.state.error_title')));
        }
        if (!synced || rows == null) {
          return Center(
            child: CircularProgressIndicator(semanticsLabel: t('ui.loading')),
          );
        }
        return Center(child: Text(t('ui.ws.contacts.empty_title')));
      },
    );
  }
}
