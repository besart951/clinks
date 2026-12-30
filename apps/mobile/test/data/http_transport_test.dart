import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:clinks_mobile/data/api_failure.dart';
import 'package:clinks_mobile/data/http_transport.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const transport = HttpTransport(
    'https://example.test',
    'de-CH',
    failureMessage: 'Fehler',
  );
  Future<Object?> send(
    Future<http.Response> Function(http.Request request) respond,
  ) => http.runWithClient(
    () => transport.request('/me', 'session'),
    () => MockClient(respond),
  );

  test(
    'keeps the display language and identity with the native request',
    () async {
      final data = await send((request) async {
        expect(request.method, 'GET');
        expect(request.url.toString(), 'https://example.test/me');
        expect(request.headers['x-clinks-client'], 'native');
        expect(request.headers['authorization'], 'Bearer session');
        expect(request.headers['accept-language'], 'de-CH');
        return http.Response.bytes(utf8.encode('{"name":"Bühler"}'), 200);
      });
      expect(data, {'name': 'Bühler'});
    },
  );
  test(
    'only socket errors and request timeouts report a missing connection',
    () async {
      for (final failure in [
        const SocketException('unreachable'),
        TimeoutException('connection'),
      ]) {
        await expectLater(
          send((_) async => throw failure),
          throwsA(isA<NetworkUnavailable>()),
        );
      }
      for (final failure in [
        const HandshakeException('certificate'),
        http.ClientException('bad response'),
      ]) {
        await expectLater(
          send((_) async => throw failure),
          throwsA(same(failure)),
        );
      }
    },
  );
  test('invalid successful data is not an empty response', () async {
    expect(await send((_) async => http.Response('', 204)), isNull);
    await expectLater(
      send((_) async => http.Response('bad input', 200)),
      throwsFormatException,
    );
  });
  test(
    'retains localized API errors and never exposes a proxy response in the UI',
    () async {
      for (final (response, expected) in [
        (
          http.Response('{"error":{"message":"Sitzung beendet"}}', 401),
          'Sitzung beendet',
        ),
        (http.Response('{"error":{"message":"  "}}', 403), 'Fehler'),
        (
          http.Response('<html>proxy</html>', 502, reasonPhrase: 'Bad Gateway'),
          'Fehler',
        ),
      ]) {
        await expectLater(
          send((_) async => response),
          throwsA(
            isA<ApiFailure>()
                .having((e) => e.status, 'status', response.statusCode)
                .having((e) => e.message, 'message', expected),
          ),
        );
      }
    },
  );
}
