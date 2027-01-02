import 'package:url_launcher/url_launcher.dart';

import '../data/contacts/links.dart';

class ExternalContactLinks implements ContactLinks {
  const ExternalContactLinks();

  @override
  Future<bool> call(String number) =>
      launchUrl(Uri(scheme: 'tel', path: number));
  @override
  Future<bool> directions(String address) => launchUrl(
    Uri.https('www.google.com', '/maps/dir/', {
      'api': '1',
      'destination': address,
    }),
    mode: LaunchMode.externalApplication,
  );
  @override
  Future<bool> coordinates(double lat, double lng) => launchUrl(
    Uri.https('www.google.com', '/maps/search/', {
      'api': '1',
      'query': '${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}',
    }),
    mode: LaunchMode.externalApplication,
  );
}
