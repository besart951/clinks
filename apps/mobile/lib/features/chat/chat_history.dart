import 'package:material_ui/material_ui.dart';

import '../shared/date_labels.dart';
import '../shared/mobile_widgets.dart';
import 'chat_model.dart';

class ChatHistory extends StatelessWidget {
  final ChatModel model;
  final Label t;
  const ChatHistory({super.key, required this.model, required this.t});

  @override
  Widget build(BuildContext context) {
    final selected = model.rows;
    final busy = model.busy;
    return CustomScrollView(
      key: ValueKey(model.before),
      reverse: true,
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      slivers: [
        if (model.failed)
          SliverToBoxAdapter(child: Text(t('error.ws.offline'))),
        if (model.before != null)
          SliverToBoxAdapter(
            child: TextButton(
              onPressed: busy ? null : model.latest,
              child: Text(t('newest')),
            ),
          ),
        SliverList.builder(
          itemCount: selected.length,
          itemBuilder: (_, i) {
            final r = selected[i], date = DateTime.parse(r.createdAt).toLocal();
            return Card(
              child: ListTile(
                title: Text(r.body),
                subtitle: Text(
                  '${r.author} · ${dayLabel(date)} ${clock(date)}',
                ),
                trailing: r.read
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.mark_email_read_outlined),
                        tooltip: t('confirm'),
                        onPressed: busy ? null : () => model.markRead(r.id),
                      ),
              ),
            );
          },
        ),
        if (model.canLoadOlder)
          SliverToBoxAdapter(
            child: TextButton(
              onPressed: busy ? null : model.older,
              child: Text(t('older')),
            ),
          ),
      ],
    );
  }
}
