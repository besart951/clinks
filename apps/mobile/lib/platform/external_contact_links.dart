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
}
