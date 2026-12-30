import 'package:material_ui/material_ui.dart';

import '../../domain/contacts/directory.dart';
import '../shared/mobile_widgets.dart';

class ContactSearch extends ChangeNotifier {
  String _query = '', _role = 'all';

  void clearQuery() {
    _query = '';
  }

  List<Widget> build(
    Directory directory,
    Label t,
    bool synced,
    ValueChanged<String> openFile,
  ) {
    final list = directory.filter(_query, _role);
    return [
      TextField(
        onChanged: (v) {
          _query = v;
          notifyListeners();
        },
        decoration: InputDecoration(
          hintText: t('search'),
          prefixIcon: const Icon(Icons.search),
        ),
      ),
      if (directory.hasRoles) ...[
        const SizedBox(height: 8),
        chips(t, ['all', 'clients', 'team', 'doctors', 'insurers'], _role, (s) {
          _role = s;
          notifyListeners();
        }),
      ],
      const SizedBox(height: 16),
      if (list.isEmpty && synced)
        panel([Text(t('ui.ws.contacts.empty_title'))]),
      for (final p in list)
        Card(
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 12,
              vertical: 8,
            ),
            leading: ContactAvatar(p.name),
            title: Text(
              p.name,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            subtitle: directory.address(p.id).isEmpty
                ? null
                : Text(directory.address(p.id)),
            onTap: () => openFile(p.id),
            trailing: const Icon(Icons.chevron_right),
          ),
        ),
    ];
  }
}
