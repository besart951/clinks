import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'backend.dart';
import 'strings.g.dart';

String partyDisplayName(Map<String, Object?> row) =>
    (row['display_name'] as String? ?? '');

void main() => runApp(const MaterialApp(home: WorkspacePage()));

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
        setState(() {
          contacts = null;
        });
      }
    },
  );
  Stream<List<String>>? contacts;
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
        await backend.refresh();
        if (backend.session != null) await backend.loadTenants();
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
    final directory = contacts;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          t(
            db != null
                ? 'ui.ws.module.contacts'
                : backend.session != null
                ? 'ui.tenants'
                : 'ui.sign_in',
          ),
        ),
        actions: [
          if (backend.session != null)
            IconButton(
              tooltip: t('ui.sign_out'),
              icon: const Icon(Icons.logout),
              onPressed: busy
                  ? null
                  : () => run(() async {
                      try {
                        await backend.logout();
                      } finally {
                        contacts = null;
                      }
                    }),
            ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (busy) const LinearProgressIndicator(),
              if (error != null) Text(error!, semanticsLabel: error),
              if (db != null && directory != null)
                Expanded(
                  child: StreamBuilder(
                    stream: db.statusStream,
                    initialData: db.currentStatus,
                    builder: (context, status) => ContactDirectory(
                      contacts: directory,
                      synced: status.data?.hasSynced == true,
                      failed:
                          status.hasError || status.data?.downloadError != null,
                      t: t,
                    ),
                  ),
                )
              else if (backend.session != null) ...[
                if (backend.tenants.isEmpty) Text(t('ui.ws.mobile.existing')),
                for (final tenant in backend.tenants)
                  ListTile(
                    title: Text(tenant.name),
                    onTap: busy
                        ? null
                        : () => run(() async {
                            await backend.open(tenant);
                            contacts = backend.database!
                                .watch(
                                  'SELECT display_name FROM parties WHERE tenant_id=? AND COALESCE(archived,0)=0 ORDER BY display_name COLLATE NOCASE',
                                  parameters: [tenant.id],
                                )
                                .map(
                                  (rows) => [
                                    for (final row in rows)
                                      partyDisplayName(row),
                                  ],
                                );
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
        ),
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
