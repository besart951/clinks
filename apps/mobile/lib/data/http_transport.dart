import 'dart:async';
import 'dart:convert';
import 'dart:io' show SocketException;

import 'package:http/http.dart' as http;

import 'rows.dart';
import 'transport.dart';

class HttpTransport implements Transport {
  final String api, locale, failureMessage;
  const HttpTransport(this.api, this.locale, {required this.failureMessage});
  @override
  Future<Object?> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) async {
    final url = Uri.parse('$api$path');
    final headers = {
      'Accept-Language': locale,
      'X-Clinks-Client': 'native',
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
    late final http.Response response;
    try {
      response =
          await (delete
                  ? http.delete(url, headers: headers)
                  : body == null
                  ? http.get(url, headers: headers)
                  : http.post(url, headers: headers, body: jsonEncode(body)))
              .timeout(const Duration(seconds: 15));
    } on SocketException {
      throw const NetworkUnavailable();
    } on TimeoutException {
      throw const NetworkUnavailable();
    }
    Object? data;
    if (response.bodyBytes.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(response.bodyBytes));
      } on FormatException {
        if (response.statusCode < 400) rethrow;
      }
    }
    if (response.statusCode >= 400) {
      final message = switch (data) {
        {'error': {'message': final String text}} when text.trim().isNotEmpty =>
          text,
        _ => failureMessage,
      };
      throw ApiFailure(message, response.statusCode);
    }
    return data;
  }
}
