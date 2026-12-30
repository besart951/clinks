import 'package:material_ui/material_ui.dart';

/// Keep a second tap from creating another local record while the first save
/// is waiting for the database. Failed saves leave the form available.
class SubmitButton extends StatefulWidget {
  final Future<void> Function()? onPressed;
  final Widget child;
  const SubmitButton({super.key, required this.onPressed, required this.child});
  @override
  State<SubmitButton> createState() => _SubmitButtonState();
}

class _SubmitButtonState extends State<SubmitButton> {
  bool _pending = false;
  Future<void> _submit() async {
    final save = widget.onPressed;
    if (_pending || save == null) return;
    setState(() => _pending = true);
    try {
      await save();
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: _pending || widget.onPressed == null ? null : _submit,
    child: widget.child,
  );
}
