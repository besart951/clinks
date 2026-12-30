import 'package:material_ui/material_ui.dart';

import '../shared/mobile_widgets.dart';
import 'session_model.dart';

class SignInPage extends StatefulWidget {
  final SessionModel model;
  final VoidCallback openSecurity;
  const SignInPage({
    super.key,
    required this.model,
    required this.openSecurity,
  });
  @override
  State<SignInPage> createState() => _SignInPageState();
}

class _SignInPageState extends State<SignInPage> {
  final email = TextEditingController(),
      password = TextEditingController(),
      code = TextEditingController();
  bool showPassword = false;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final model = widget.model;
    final t = model.t;
    final challenge = model.needsCode, busy = model.busy;
    final error = model.error;
    return Scaffold(
      appBar: AppBar(
        title: Text(t(model.signedIn ? 'ui.tenants' : 'ui.sign_in')),
        actions: [
          if (model.signedIn)
            IconButton(
              tooltip: t('ui.sign_out'),
              icon: const Icon(Icons.logout),
              onPressed: busy ? null : () => model.exit(true),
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
                    error,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              if (model.signedIn && !model.directoryReady)
                FilledButton.icon(
                  onPressed: busy ? null : model.reloadDirectory,
                  icon: const Icon(Icons.refresh),
                  label: Text(t('ui.mobile.retry')),
                )
              else if (model.directoryReady) ...[
                TextButton.icon(
                  onPressed: busy ? null : widget.openSecurity,
                  icon: const Icon(Icons.shield_outlined),
                  label: Text(t('ui.mobile.security')),
                ),
                if (model.tenants.isEmpty) Text(t('ui.ws.mobile.existing')),
                for (final tenant in model.tenants)
                  ListTile(
                    title: Text(tenant.name),
                    onTap: busy ? null : () => model.select(tenant),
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
                  onPressed: busy || !model.configured
                      ? null
                      : () async {
                          if (challenge) {
                            await model.confirm(code.text);
                            if (mounted && !model.needsCode) code.clear();
                          } else {
                            setState(() => showPassword = false);
                            await model.login(email.text, password.text);
                            if (mounted &&
                                (model.signedIn || model.needsCode)) {
                              password.clear();
                            }
                          }
                        },
                  child: Text(
                    t(challenge ? 'ui.ws.auth.verify_submit' : 'ui.sign_in'),
                  ),
                ),
                if (challenge)
                  TextButton(
                    onPressed: busy
                        ? null
                        : () {
                            model.cancelChallenge();
                            code.clear();
                          },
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
