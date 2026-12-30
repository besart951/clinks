import { InvalidVideo } from '../../services/ports/media-files.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const run = promisify(execFile);

/**
 * A failure that says nothing about the file: the tool is missing, or it was stopped (timeout, out of memory, the
 * worker shutting down). Such an upload may be tried again; only a probe that ran and rejected the file is invalid.
 */
function transient(e: unknown) {
	const error = e as NodeJS.ErrnoException & { killed?: boolean; signal?: string | null };
	return error.code === 'ENOENT' || error.code === 'ENOMEM' || error.killed === true || !!error.signal;
}
const inputFlags = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', 'mov,matroska,webm'];
/** Only local regular input files from the private media bucket are passed to the decoder. */
export async function encodeVideo(folder: string, mime: string, encoder: 'libx264' | 'libopenh264' = 'libx264') {
	const source = join(folder, 'original');
	let description;
	try {
		const probe = await run(
			'ffprobe',
			[
				'-v',
				'error',
				...inputFlags,
				'-show_entries',
				'format=format_name,duration:stream=codec_type,width,height',
				'-of',
				'json',
				source,
			],
			{ timeout: 30000, maxBuffer: 256 * 1024 },
		);
		description = JSON.parse(probe.stdout) as {
			format: { format_name: string; duration: string };
			streams: { codec_type: string; width?: number; height?: number }[];
		};
	} catch (e) {
		if (transient(e)) throw e;
		throw new InvalidVideo();
	}
	const video = description.streams.find((s) => s.codec_type === 'video');
	const duration = Math.ceil(Number(description.format.duration));
	if (
		!video?.width ||
		!video.height ||
		video.height > 8192 ||
		video.width > 8192 ||
		video.height * video.width > 4096 * 4096 ||
		!Number.isSafeInteger(duration) ||
		duration < 1 ||
		duration > 3600 ||
		!(mime === 'video/webm'
			? description.format.format_name.includes('webm')
			: description.format.format_name.includes('mov'))
	)
		throw new InvalidVideo();
	const base = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '2', ...inputFlags, '-i', source];
	const variants = [
		{ name: 'low', height: 360, bitrate: 500 },
		{ name: 'high', height: 720, bitrate: 1500 },
	].filter((v) => v.name === 'low' || video.height! > 360);
	for (const v of variants) {
		await run(
			'ffmpeg',
			[
				...base,
				'-map',
				'0:v:0',
				'-map',
				'0:a:0?',
				'-sn',
				'-dn',
				'-map_metadata',
				'-1',
				'-vf',
				`scale=-2:trunc(min(ih\\,${v.height})/2)*2,fps=24`,
				'-t',
				'3600',
				'-c:v',
				encoder,
				...(encoder === 'libx264' ? ['-preset', 'veryfast'] : []),
				'-threads',
				'2',
				'-pix_fmt',
				'yuv420p',
				'-b:v',
				v.bitrate + 'k',
				'-maxrate',
				v.bitrate + 'k',
				'-bufsize',
				v.bitrate * 2 + 'k',
				'-c:a',
				'aac',
				'-ac',
				'2',
				'-b:a',
				'96k',
				'-g',
				'96',
				'-sc_threshold',
				'0',
				'-hls_time',
				'4',
				'-hls_list_size',
				'0',
				'-hls_playlist_type',
				'vod',
				'-hls_flags',
				'independent_segments',
				'-hls_segment_filename',
				v.name + '-%05d.ts',
				v.name + '.m3u8',
			],
			{ cwd: folder, timeout: 480000, maxBuffer: 128 * 1024 },
		);
	}
	await run(
		'ffmpeg',
		[...base, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=320:-2', '-threads', '1', 'poster.jpg'],
		{ cwd: folder, timeout: 30000, maxBuffer: 128 * 1024 },
	);
	await writeFile(
		join(folder, 'index.m3u8'),
		[
			'#EXTM3U',
			'#EXT-X-INDEPENDENT-SEGMENTS',
			...variants.flatMap((v) => [`#EXT-X-STREAM-INF:BANDWIDTH=${(v.bitrate + 140) * 1000}`, v.name + '.m3u8']),
			'',
		].join('\n'),
	);
	return duration;
}
