export const intervalMs = 100;
export const loadMs = 60000;
export const drainMs = 30000;
export const roleProfiles = ['default', 'role'];
export const profiles = ['control', 'default', 'five'];

// Separate the access pattern from the clock, network and database. One write per task per profile.
export function schedule(users, profile) {
	if (!profiles.includes(profile) && !roleProfiles.includes(profile)) throw Error('Unknown profile');
	const teams = Map.groupBy(users, (user) => user.tenantId);
	const groups = [...teams.values()];
	if (
		groups.length !== 10 ||
		groups.some((team) => team.length !== 10) ||
		new Set(users.map((u) => u.userId)).size !== 100
	)
		throw Error('Incomplete teams');
	const tasks = new Set();
	let read = 0,
		write = 0;
	return Array.from({ length: loadMs / intervalMs }, (_, index) => {
		if (index % 5 !== 0) return { user: users[read++ % users.length] };
		const team = groups[write % groups.length];
		const round = Math.floor(write / groups.length);
		const user = team[round % team.length];
		const id = user.tasks[round];
		if (!id || tasks.has(id)) throw Error('Missing or repeated task');
		tasks.add(id);
		return { user, id, title: profile + '-' + write++ };
	});
}
