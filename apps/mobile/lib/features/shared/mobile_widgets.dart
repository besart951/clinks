import 'package:flutter/services.dart' show FilteringTextInputFormatter;
import 'package:material_ui/material_ui.dart';

/// Constrain the reading column without shrinking the scrollable viewport.
class MobileList extends StatelessWidget {
  const MobileList({super.key, required this.children, this.maxWidth = 780});
  final List<Widget> children;
  final double maxWidth;
  @override
  Widget build(BuildContext context) => SafeArea(
    child: Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
          children: children,
        ),
      ),
    ),
  );
}

class ContactAvatar extends StatelessWidget {
  const ContactAvatar(this.name, {super.key, this.size = 48});
  final String name;
  final double size;
  @override
  Widget build(BuildContext context) {
    final parts = name
        .split(RegExp(r'\s+'))
        .where((s) => s.isNotEmpty)
        .toList();
    final initials = parts.isEmpty
        ? ''
        : (parts.first.characters.first +
                  (parts.length > 1 ? parts.last.characters.first : ''))
              .toUpperCase();
    final dark = Theme.of(context).brightness == Brightness.dark;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        padding: EdgeInsets.all(size * .12),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: dark ? const Color(0xff4b2134) : const Color(0xfffce7ef),
          borderRadius: BorderRadius.circular(size * .3),
        ),
        child: initials.isEmpty
            ? const Icon(Icons.person_outline)
            : FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  initials,
                  style: TextStyle(
                    fontSize: size * .4,
                    fontWeight: FontWeight.w700,
                    color: dark
                        ? const Color(0xffffc1d9)
                        : const Color(0xff9a254b),
                  ),
                ),
              ),
      ),
    );
  }
}

class MobilePanel extends StatelessWidget {
  const MobilePanel({
    super.key,
    required this.children,
    this.color,
    this.spacing = 0,
  });
  final List<Widget> children;
  final Color? color;
  final double spacing;
  @override
  Widget build(BuildContext context) => Card(
    color: color,
    shape: color == null
        ? null
        : RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: spacing,
        children: children,
      ),
    ),
  );
}

/// Keep the unit with the label and allow the value to move to its own line.
class MobileValueRow extends StatelessWidget {
  const MobileValueRow(
    this.label,
    this.value, {
    super.key,
    this.warning = false,
  });
  final String label;
  final String value;
  final bool warning;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return MergeSemantics(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: colors.outlineVariant)),
        ),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 12,
          runSpacing: 4,
          children: [
            Text(label, style: TextStyle(color: colors.onSurfaceVariant)),
            Text(
              warning ? '⚠ $value' : value,
              style: TextStyle(
                fontWeight: FontWeight.w600,
                color: warning ? colors.error : colors.onSurface,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Let long titles wrap on screen while storing a single line.
class MobileTitleField extends StatelessWidget {
  const MobileTitleField({
    super.key,
    required this.label,
    required this.onChanged,
    this.initialValue,
    this.autofocus = false,
    this.maxLength,
  });

  final String label;
  final String? initialValue;
  final bool autofocus;
  final int? maxLength;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => TextFormField(
    decoration: InputDecoration(labelText: label),
    initialValue: initialValue,
    minLines: 1,
    maxLines: 3,
    autofocus: autofocus,
    maxLength: maxLength,
    keyboardType: TextInputType.text,
    textInputAction: TextInputAction.done,
    inputFormatters: [FilteringTextInputFormatter.singleLineFormatter],
    onChanged: onChanged,
  );
}

typedef Label = String Function(String);

Widget panel(List<Widget> children, {Color? color}) =>
    MobilePanel(color: color, children: children);
Widget title(String text, {double size = 18}) => Padding(
  padding: const EdgeInsets.only(bottom: 9, top: 5),
  child: Text(
    text,
    style: TextStyle(
      fontSize: size,
      fontWeight: FontWeight.w700,
      letterSpacing: -.35,
    ),
  ),
);
Widget item(
  IconData icon,
  String name,
  VoidCallback? action, {
  String? detail,
  Widget? end,
}) => ListTile(
  contentPadding: EdgeInsets.zero,
  leading: Builder(
    builder: (context) =>
        Icon(icon, color: Theme.of(context).colorScheme.primary),
  ),
  title: Text(name),
  subtitle: detail == null ? null : Text(detail),
  onTap: action,
  trailing: end ?? (action != null ? const Icon(Icons.chevron_right) : null),
);
Widget chips(
  Label t,
  List<String> values,
  String value,
  ValueChanged<String> select,
) => Wrap(
  spacing: 7,
  children: [
    for (final v in values)
      ChoiceChip(
        showCheckmark: false,
        label: Text(t(v)),
        selected: value == v,
        onSelected: (_) => select(v),
      ),
  ],
);
