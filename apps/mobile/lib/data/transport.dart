import 'dart:convert';

import 'package:http/http.dart' as http;

import '../access.dart';

class ApiFailure implements Exception {
  final String message;
  final int status;
  ApiFailure(this.message, this.status);
}

abstract interface class Transport {
  Future<dynamic> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  });
}

class HttpTransport implements Transport {
  final String api, locale;
  const HttpTransport(this.api, this.locale);
  @override
  Future<dynamic> request(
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
    final response =
        await (delete
                ? http.delete(url, headers: headers)
                : body == null
                ? http.get(url, headers: headers)
                : http.post(url, headers: headers, body: jsonEncode(body)))
            .timeout(const Duration(seconds: 15));
    dynamic data;
    if (response.body.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(response.bodyBytes));
      } on FormatException {
        data = null;
      }
    }
    if (response.statusCode >= 400) {
      final error = data is Map ? data['error'] : null;
      final message = error is Map && error['message'] is String
          ? error['message'] as String
          : (response.reasonPhrase ?? 'HTTP ${response.statusCode}');
      throw ApiFailure(message, response.statusCode);
    }
    return data;
  }
}
