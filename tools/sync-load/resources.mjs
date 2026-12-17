import { get } from 'node:http';

export function readStats(id) {
	return new Promise((resolve, reject) => {
		const request = get(
			{ socketPath: '/var/run/docker.sock', path: '/containers/' + id + '/stats?stream=false&one-shot=true' },
			(res) => {
				let body = '';
				res.on('data', (chunk) => (body += chunk));
				res.on('error', reject);
				res.on('end', () => {
					try {
						if (res.statusCode !== 200) throw Error('Missing container stats ' + res.statusCode);
						const data = JSON.parse(body);
						const memory = data.memory_stats;
						resolve({
							at: Date.parse(data.read),
							cpuNs: data.cpu_stats.cpu_usage.total_usage,
							ramMiB: (memory.usage - (memory.stats.inactive_file ?? memory.stats.total_inactive_file ?? 0)) / 2 ** 20,
						});
					} catch (error) {
						reject(error);
					}
				});
			},
		);
		request.setTimeout(5000, () => request.destroy(Error('Docker stats timeout')));
		request.on('error', reject);
	});
}

export function resources(samples) {
	if (samples.length < 2) throw Error('Insufficient Docker samples');
	const totalRam = samples.map(() => 0);
	let totalCores = 0;
	const memory = (values) => ({
		meanMiB: values.reduce((a, b) => a + b, 0) / values.length,
		peakMiB: Math.max(...values),
	});
	const services = {};
	for (const name of Object.keys(samples[0])) {
		const first = samples[0][name],
			last = samples.at(-1)[name];
		const cores = (last.cpuNs - first.cpuNs) / ((last.at - first.at) * 1e6);
		if (!Number.isFinite(cores) || cores < 0 || last.at <= first.at) throw Error('Invalid CPU sample for ' + name);
		totalCores += cores;
		const ram = samples.map((sample, i) => {
			const value = sample[name].ramMiB;
			if (!Number.isFinite(value) || value <= 0) throw Error('Invalid memory sample for ' + name);
			totalRam[i] += value;
			return value;
		});
		services[name] = { cores, ...memory(ram) };
	}
	return { samples: samples.length, services, total: { cores: totalCores, ...memory(totalRam) } };
}
