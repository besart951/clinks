abstract interface class TaskRepository {
  Future<void> addTask(
    String title,
    String? due,
    String? assignee, {
    String? party,
  });
  Future<void> complete(String id, bool done);
}
