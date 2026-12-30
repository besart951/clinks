/// Only a generic error or pending-work notice may appear on the lock screen.
enum WorkspaceExit {
  completed,
  pending('ui.mobile.signout_pending'),
  failed('ui.ws.state.error_title');

  const WorkspaceExit([this.messageKey]);
  final String? messageKey;
}
