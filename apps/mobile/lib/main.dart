import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'backend.dart';
import 'data/http_transport.dart';
import 'features/security/device_page.dart';
import 'features/session/session_model.dart';
import 'features/session/session_recovery.dart';
import 'features/session/sign_in_page.dart';
import 'features/shared/mobile_theme.dart';
import 'features/workspace/device_tools.dart';
import 'features/workspace/home.dart';
import 'l10n/catalog.dart';
import 'platform/camera_page.dart';
import 'platform/dictation/local_tools.dart';
import 'platform/external_contact_links.dart';
import 'platform/native_document_scanner.dart';
import 'platform/native_location_capture.dart';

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
  final DeviceTools tools = (
    links: const ExternalContactLinks(),
    location: const NativeLocationCapture(),
    camera: CameraPage.new,
    scanner: const NativeDocumentScanner(),
    voice: localVoiceTools,
  );
  late final String locale =
      WidgetsBinding.instance.platformDispatcher.locale.languageCode == 'de'
      ? 'de-CH'
      : 'en-US';
  late final MobileBackend backend = MobileBackend(
    locale,
    accessMessage: t('ui.mobile.access_changed'),
    transport: HttpTransport(
      MobileBackend.api,
      locale,
      failureMessage: t('error.internal'),
    ),
    onSessionExpired: () {
      if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
      model.expired();
    },
  );
  late final SessionModel model = SessionModel(
    backend,
    t,
    recovery: SessionRecovery(backend),
    configured: valid(MobileBackend.api) && valid(MobileBackend.syncEndpoint),
  );

  String t(String key) => mobileText(locale, key);
  bool valid(String origin) {
    final uri = Uri.tryParse(origin);
    return uri != null &&
        uri.host.isNotEmpty &&
        (uri.scheme == 'https' || (kDebugMode && uri.scheme == 'http'));
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(model.start());
    });
  }

  @override
  void dispose() {
    model.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: model,
    builder: (context, _) {
      final services = backend.workspace;
      if (services != null) {
        return MobileHome(
          key: ObjectKey(services),
          tools: tools,
          repository: services,
          authenticated: true,
          backend: backend,
          translate: t,
          onExit: model.exit,
        );
      }
      return SignInPage(
        model: model,
        openSecurity: () => Navigator.push(
          context,
          MaterialPageRoute<void>(
            builder: (ctx) => DevicePage(
              scanCode: () => Navigator.push<String>(
                ctx,
                MaterialPageRoute(
                  builder: (_) => tools.camera(t('ui.mobile.pair')),
                ),
              ),
              backend: backend,
              t: (key) => t(key.contains('.') ? key : 'ui.mobile.$key'),
            ),
          ),
        ),
      );
    },
  );
}
