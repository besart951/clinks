enum DeviceUnlock {
  confirmed,
  cancelled,
  setupRequired('ui.mobile.unlock_setup'),
  unavailable('ui.mobile.unlock_failed');

  const DeviceUnlock([this.messageKey]);
  final String? messageKey;
}
