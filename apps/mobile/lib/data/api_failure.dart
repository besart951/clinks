class ApiFailure implements Exception {
  final String message;
  final int status;
  ApiFailure(this.message, this.status);
}

/// The server could not be reached. Protocol, device storage and access
/// failures deliberately do not qualify for offline session restoration.
final class NetworkUnavailable implements Exception {
  const NetworkUnavailable();
}
