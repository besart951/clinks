import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const list = '0001_first.sql\n0097_last.sql\n';

async function exercise(t) {
	const dir = await mkdtemp(join(tmpdir(), 'clinks-backup-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const stage = join(dir, 'private stage');
	const config = join(dir, 'config files');
	const stamp = join(dir, 'stamp');
	const saved = join(dir, 'snapshot');
	const migrations = join(dir, 'database');
	const calls = join(dir, 'calls');
	await mkdir(config);
	await mkdir(saved);
	await writeFile(stamp, '');
	await utimes(stamp, 1, 1);
	await writeFile(migrations, list);
	for (const name of ['api.env', 'collab.env', 'powersync.env']) await writeFile(join(config, name), 'TEST=fixture');

	// Exercise the real shell entry points without any PostgreSQL or repository credentials.
	const stub = (tool, command) => writeFile(join(dir, tool), '#!/bin/bash\nset -eu\n' + command, { mode: 0o700 });
	await stub('psql', 'case "$*" in *migration-list.sql*) cat "$MIGRATIONS";; esac');
	await stub(
		'pg_dump',
		`
		for arg in "$@"; do case "$arg" in --file=*) echo archive > "\${arg#--file=}";; esac; done
		if [[ "$FAULT" = migrate ]]; then echo next >> "$MIGRATIONS"; fi
	`,
	);
	await stub('pg_restore', 'test -s "${!#}"');
	await stub('createdb', 'echo "create ${!#}" >> "$CALLS"');
	await stub('dropdb', 'echo "drop ${!#}" >> "$CALLS"');
	await stub(
		'restic',
		`
		if [[ $1 = check ]]; then [[ $FAULT != check ]]; exit; fi
		[[ $1 = backup ]]
		for path in "$@"; do if [[ -e $path ]]; then cp -a -- "$path" "$SAVED/"; fi; done
		if [[ "$FAULT" = edit ]]; then echo changed >> "$CLINKS_CONFIG_DIR/api.env"; fi
	`,
	);
	const run = (script, args, fault = '') =>
		exec('bash', [join(import.meta.dirname, script), ...args], {
			cwd: dir,
			timeout: 10000,
			env: {
				PATH: dir + ':' + process.env.PATH,
				PGDATABASE: 'fixture',
				CLINKS_CONFIG_DIR: config,
				BACKUP_STAMP: stamp,
				CLINKS_BACKUP_STAGE: stage,
				RESTIC_REPOSITORY: saved,
				RESTIC_PASSWORD_FILE: 'unused',
				MIGRATIONS: migrations,
				CALLS: calls,
				SAVED: saved,
				FAULT: fault,
			},
		});
	const dump = join(saved, 'clinks.dump');
	const backup = (fault) => run('backup.sh', [], fault);
	const restore = (...options) => run('restore-drill.sh', [dump, ...options]);
	return { backup, restore, config, stamp, stage, migrations, calls, manifest: dump + '.migrations' };
}

test('does not refresh the stamp for missing, empty or linked config files', async (t) => {
	const { backup, config, stamp } = await exercise(t);
	const file = join(config, 'collab.env');
	await unlink(file);
	await assert.rejects(backup(), /collab[.]env/);
	await writeFile(file, '');
	await assert.rejects(backup(), /collab[.]env/);
	await unlink(file);
	await symlink('api.env', file);
	await assert.rejects(backup(), /collab[.]env/);
	assert.equal((await stat(stamp)).mtimeMs, 1000);
});

test('does not write through a linked staging file or update the stamp', async (t) => {
	const { backup, stamp, stage, config } = await exercise(t);
	await mkdir(stage);
	const original = join(config, 'api.env');
	await symlink(original, join(stage, 'clinks.dump.migrations'));
	await assert.rejects(backup(), /staging files/);
	assert.equal(await readFile(original, 'utf8'), 'TEST=fixture');
	assert.equal((await stat(stamp)).mtimeMs, 1000);
});

test('rejects an empty history, a migration during the dump, a settings change and a failed repository check', async (t) => {
	const { backup, stamp, stage, migrations } = await exercise(t);
	await writeFile(migrations, '');
	await assert.rejects(backup(), /migration history/i);
	await writeFile(migrations, list);
	for (const fault of ['migrate', 'edit', 'check']) {
		await assert.rejects(backup(fault), (error) => {
			assert.equal(error.code, 1);
			assert.doesNotMatch(error.stdout + error.stderr, /TEST=fixture/);
			return true;
		});
		assert.equal((await stat(stamp)).mtimeMs, 1000);
		assert.deepEqual(await readdir(stage), []);
	}
});

test('checks the exact restored migration list and always removes the temporary database', async (t) => {
	const { backup, restore, stamp, stage, manifest, calls, migrations } = await exercise(t);
	await backup();
	assert.ok((await stat(stamp)).mtimeMs > 1000);
	assert.deepEqual(await readdir(stage), []);
	assert.equal(await readFile(manifest, 'utf8'), list);
	await restore();
	await writeFile(migrations, list.replace('last', 'other'));
	await assert.rejects(restore(), /migration/i);
	await assert.rejects(restore('--legacy'), /migration list/);
	const entries = (await readFile(calls, 'utf8')).trim().split('\n');
	assert.equal(entries.length, 4);
	for (const i of [0, 2]) {
		assert.match(entries[i], /^create clinks_drill_/);
		assert.equal(entries[i + 1], entries[i].replace('create ', 'drop '));
	}
});

test('requires explicit legacy mode for old snapshots and never treats an empty manifest as legacy', async (t) => {
	const { backup, restore, manifest } = await exercise(t);
	await backup();
	await writeFile(manifest, '');
	await assert.rejects(restore(), /migration list/);
	await assert.rejects(restore('--legacy'), /migration list/);
	await unlink(manifest);
	await assert.rejects(restore(), /migration list/);
	assert.match((await restore('--legacy')).stderr, /legacy/i);
});
