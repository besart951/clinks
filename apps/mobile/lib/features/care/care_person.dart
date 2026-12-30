import 'package:material_ui/material_ui.dart';

import '../../domain/contacts/directory.dart';
import '../shared/mobile_widgets.dart';

/// Identity and contact actions are shared by visits and contact files.
class CarePerson extends StatelessWidget {
  final Person person;
  final bool appointment;
  final Label t;
  final VoidCallback call;
  final VoidCallback? handoff, dictate;
  const CarePerson({
    super.key,
    required this.person,
    required this.appointment,
    required this.t,
    required this.call,
    this.handoff,
    this.dictate,
  });

  @override
  Widget build(BuildContext context) {
    final phone = person.phone;
    return panel([
      Row(
        children: [
          ContactAvatar(person.name, size: 56),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              person.name,
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w700,
                letterSpacing: -.35,
              ),
            ),
          ),
        ],
      ),
      if (person.address.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text(person.address),
        ),
      if (!appointment && phone.isNotEmpty) ...[
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: call,
          icon: const Icon(Icons.phone_outlined),
          label: Text(phone, semanticsLabel: '${t('phone')} $phone'),
        ),
      ],
      if (appointment || dictate != null) ...[
        const SizedBox(height: 12),
        const Divider(height: 1),
      ],
      if (appointment && phone.isNotEmpty) item(Icons.phone, phone, call),
      if (handoff case final action?)
        item(Icons.forum_outlined, t('handoff'), action),
      if (dictate case final action?) item(Icons.mic_none, t('voice'), action),
    ]);
  }
}
