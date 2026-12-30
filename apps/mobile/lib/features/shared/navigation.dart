import 'package:material_ui/material_ui.dart';

import '../../data/api_failure.dart';
import '../../domain/shared/record_unavailable.dart';
import 'mobile_widgets.dart';

/// The nested navigator, sheets and feedback belong to the same tenant.
/// Never present the result of an asynchronous action over another workspace.
class WorkspaceNavigation {
  final navigator = GlobalKey<NavigatorState>();
  final messenger = GlobalKey<ScaffoldMessengerState>();
  final Label t;
  final void Function() guard;
  final bool Function() restricted;
  WorkspaceNavigation(this.t, this.guard, this.restricted);

  bool get mounted {
    if (navigator.currentState?.mounted != true || restricted()) return false;
    try {
      guard();
      return true;
    } on StateError {
      // The database lease can end before the last frame is unmounted.
      return false;
    }
  }

  void notify(String text) {
    if (!mounted) return;
    messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<bool> run(Future<void> Function() action) async {
    try {
      if (!mounted) return false;
      await action();
      return mounted;
    } on RecordUnavailable {
      notify(t('access'));
    } on ApiFailure catch (e) {
      notify(e.message);
    } catch (_) {
      notify(t('ui.ws.state.error_title'));
    }
    return false;
  }

  Future<T?> page<T>(Widget child) async {
    if (!mounted) return null;
    final result = await navigator.currentState!.push<T>(
      MaterialPageRoute(builder: (_) => child),
    );
    return mounted ? result : null;
  }

  Future<T?> sheet<T>(Widget Function(BuildContext) build) async {
    if (!mounted) return null;
    final result = await showModalBottomSheet<T>(
      context: navigator.currentContext!,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          20,
          0,
          20,
          MediaQuery.viewInsetsOf(ctx).bottom + 28,
        ),
        child: build(ctx),
      ),
    );
    return mounted ? result : null;
  }

  ColorScheme get palette => Theme.of(navigator.currentContext!).colorScheme;
}
