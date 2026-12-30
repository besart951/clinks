import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../data/chat/chat_repository.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/contacts/directory.dart';
import '../shared/mobile_widgets.dart';
import 'chat_fields.dart';
import 'chat_history.dart';
import 'chat_model.dart';

class ChatPage extends StatefulWidget {
  final ChatRepository repo;
  final Future<String?> Function() dictate;
  final Directory directory;
  final Label t;
  final Visit? visit;
  const ChatPage({
    super.key,
    required this.repo,
    required this.dictate,
    required this.directory,
    required this.t,
    this.visit,
  });
  @override
  State<ChatPage> createState() => _ChatState();
}

class _ChatState extends State<ChatPage> {
  final input = TextEditingController();
  Timer? refresh;
  int _draftVersion = 0;
  late final model = ChatModel(widget.repo, widget.visit?.id);
  void refreshView() {
    if (mounted) setState(() {});
  }

  String t(String key) => widget.t(key);
  @override
  void initState() {
    super.initState();
    model.addListener(refreshView);
    unawaited(model.latest());
    refresh = Timer.periodic(
      const Duration(seconds: 8),
      (_) => model.refresh(),
    );
  }

  @override
  void dispose() {
    model.dispose();
    input.dispose();
    refresh?.cancel();
    super.dispose();
  }

  void select(String? recipient) {
    if (!model.canSelect(recipient)) return;
    _draftVersion++;
    input.clear();
    unawaited(model.select(recipient));
  }

  Future<void> dictate() async {
    if (model.busy) return;
    final version = ++_draftVersion;
    final draft = input.text;
    final text = await widget.dictate();
    if (mounted &&
        text != null &&
        version == _draftVersion &&
        input.text == draft) {
      input.text = text;
    }
  }

  Future<void> send() async {
    if (model.busy) return;
    final version = ++_draftVersion;
    final draft = input.text;
    if (await model.send(draft) &&
        mounted &&
        version == _draftVersion &&
        input.text == draft) {
      input.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    final handoff = widget.visit != null;
    final available =
        MediaQuery.sizeOf(context).height -
        MediaQuery.viewInsetsOf(context).bottom -
        MediaQuery.paddingOf(context).vertical;
    // Keep the recipient visible when the keyboard leaves little room for the draft.
    final compact = available < 360;
    // A landscape keyboard with a suggestion bar can leave less than two rows.
    final singleRow =
        available < 152 && MediaQuery.sizeOf(context).width >= 480;
    final recipient = ChatRecipient(
      directory: widget.directory,
      visit: widget.visit,
      recipient: model.recipient,
      compact: compact,
      t: t,
      onSelect: model.busy ? null : select,
    );
    final title = Text(t(handoff ? 'handoff' : 'chat'));
    return Scaffold(
      appBar: singleRow
          ? null
          : AppBar(
              title: !compact
                  ? title
                  : Row(
                      children: [
                        if (MediaQuery.sizeOf(context).width >= 560) ...[
                          title,
                          const SizedBox(width: 16),
                        ],
                        Expanded(child: recipient),
                      ],
                    ),
            ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 780),
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: 16,
                vertical: compact ? 4 : 12,
              ),
              child: LayoutBuilder(
                builder: (context, box) => Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (!compact)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: recipient,
                      ),
                    Flexible(
                      fit: singleRow ? FlexFit.loose : FlexFit.tight,
                      child: Offstage(
                        offstage: singleRow,
                        child: ChatHistory(model: model, t: t),
                      ),
                    ),
                    ConstrainedBox(
                      constraints: BoxConstraints(
                        maxHeight: box.maxHeight < 128
                            ? box.maxHeight
                            : box.maxHeight * .7,
                      ),
                      child: ChatComposer(
                        input: input,
                        compact: compact,
                        recipient: singleRow ? recipient : null,
                        busy: model.busy,
                        t: t,
                        send: send,
                        dictate: dictate,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
