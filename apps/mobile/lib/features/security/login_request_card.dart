import 'package:material_ui/material_ui.dart';

class LoginRequestCard extends StatefulWidget {
  final String label;
  final String Function(String) t;
  final ValueChanged<String> answer;
  final bool busy;
  const LoginRequestCard({
    super.key,
    required this.label,
    required this.t,
    required this.answer,
    required this.busy,
  });
  @override
  State<LoginRequestCard> createState() => _LoginRequestState();
}

class _LoginRequestState extends State<LoginRequestCard> {
  String value = '';
  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          Text(
            widget.t('login'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          Text(widget.label),
          TextField(
            keyboardType: TextInputType.number,
            maxLength: 2,
            autocorrect: false,
            decoration: InputDecoration(labelText: widget.t('number')),
            onChanged: (v) => setState(() => value = v),
          ),
          Wrap(
            children: [
              FilledButton(
                onPressed: widget.busy || !RegExp(r'^\d{2}$').hasMatch(value)
                    ? null
                    : () => widget.answer(value),
                child: Text(widget.t('confirm')),
              ),
              TextButton(
                onPressed: widget.busy ? null : () => widget.answer('deny'),
                child: Text(widget.t('reject')),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}
