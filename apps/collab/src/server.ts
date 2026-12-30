import type { Doc } from 'yjs';
import { maxRoomBytes, RoomSize } from './room-size.ts';
import { Database } from '@hocuspocus/extension-database';
import { Server } from '@hocuspocus/server';
import { z } from 'zod';
import { accessIntervalMs } from './connection-access.ts';
import type { RoomAccess } from './room-access.ts';
import { planningRooms, type RoomStore } from './room-store.ts';

// Database extension hooks receive untyped context from the transport.
const roomScope = z.object({ tenantId: z.uuid(), userId: z.uuid() });
type ConnectionContext = Awaited<ReturnType<RoomAccess>>;

export function collaborationServer(port: number, authenticate: RoomAccess, store: RoomStore) {
	const rooms = planningRooms(store);
	const roomSizes = new WeakMap<Doc, RoomSize>();

	return new Server<ConnectionContext>({
		port,
		// Full-document sync frames also include the document name and protocol headers.
		websocketOptions: { maxPayload: maxRoomBytes + 1024 },
		async afterLoadDocument({ document }) {
			roomSizes.set(document, new RoomSize(document));
		},
		async beforeSync({ type, payload, document, connection }) {
			if (type !== 0 && !connection.readOnly) roomSizes.get(document)!.reserve(connection, payload);
		},
		async afterHandleMessage({ document, connection }) {
			roomSizes.get(document)?.release(connection);
		},
		stopOnSignals: false,
		async onAuthenticate({ token, documentName, connectionConfig }) {
			const context = await authenticate(token, documentName);
			connectionConfig.readOnly = !(await context.canWrite());
			return context;
		},
		async connected({ connection, context }) {
			const timer = setInterval(() => {
				void context
					.canWrite()
					.then((write) => {
						connection.readOnly = !write;
					})
					.catch(() => connection.close());
			}, accessIntervalMs);
			timer.unref();

			connection.onClose(() => {
				clearInterval(timer);
			});
		},
		async beforeHandleMessage({ context, connection }) {
			connection.readOnly = !(await context.canWrite());
		},
		extensions: [
			new Database({
				async fetch({ documentName, context }) {
					return rooms.load(documentName, roomScope.parse(context));
				},
				async store({ documentName, state, lastContext }) {
					await rooms.save(documentName, roomScope.parse(lastContext), state);
				},
			}),
		],
	});
}
