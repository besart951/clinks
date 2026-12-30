import 'dart:convert';

import 'package:crypto/crypto.dart';

import '../../domain/session/workspace_access.dart';

extension WorkspaceCacheKey on WorkspaceAccess {
  // Never open an earlier, more privileged cache after a role or membership change.
  String scope(String api) => sha256
      .convert(
        utf8.encode(
          jsonEncode([
            api,
            user,
            tenant.id,
            membership,
            role,
            admin,
            permissions.toList()..sort(),
            [...tenant.enabledModules]..sort(),
          ]),
        ),
      )
      .toString();
}
