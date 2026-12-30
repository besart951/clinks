typedef Person = ({
  String id,
  String name,
  String address,
  String phone,
  Set<String> roles,
  bool visitOnly,
  bool archived,
});
typedef Colleague = ({String id, String name});

class Directory {
  final Map<String, Person> _people;
  final List<Person> listed;
  final List<Colleague> colleagues;
  final bool hasRoles;
  Directory(
    Map<String, Person> people,
    Iterable<Colleague> others, {
    required this.hasRoles,
  }) : _people = Map.unmodifiable(people),
       listed = List.unmodifiable(
         people.values.where((p) => !p.archived).toList()
           ..sort((a, b) => a.name.compareTo(b.name)),
       ),
       colleagues = List.unmodifiable(others);

  Person? find(String? id) => _people[id];
  String name(String? id) => find(id)?.name ?? '';
  String phone(String? id) => find(id)?.phone ?? '';
  String address(String? id) => find(id)?.address ?? '';

  Iterable<Person> filter(String query, String role) {
    final search = query.toLowerCase();
    return listed.where(
      (p) =>
          p.name.toLowerCase().contains(search) &&
          switch (role) {
            'all' => true,
            'team' => p.roles.contains('employee'),
            'doctors' => p.roles.contains('referrer'),
            'insurers' => p.roles.contains('payer'),
            _ => p.roles.contains('client') || p.roles.contains('patient'),
          },
    );
  }
}
