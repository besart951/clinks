/** Stop accepting work before the shared pools close. Both signals may arrive. */
export function shutdownOnce(
	stopHttp: () => Promise<void>,
	stopJobs: () => Promise<void>,
	closePools: () => Promise<void>,
) {
	let closing: Promise<void> | undefined;
	return () => (closing ??= Promise.all([stopHttp(), stopJobs()]).then(closePools));
}
