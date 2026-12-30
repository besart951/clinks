import { matchRoom, type RoomScope } from './room-access.ts';
import { maxRoomBytes } from './room-size.ts';

export interface RoomStore {
	read(scope: RoomScope): Promise<Uint8Array | null>;
	write(scope: RoomScope, state: Uint8Array): Promise<void>;
}

/** Hocuspocus can flush after the connection has closed. Use the scope of the original change. */
export function planningRooms(store: RoomStore) {
	return {
		load(name: string, scope: RoomScope) {
			return store.read(matchRoom(scope, name));
		},
		save(name: string, scope: RoomScope, state: Uint8Array) {
			if (state.byteLength > maxRoomBytes) throw Error('planner room exceeds storage limit');
			return store.write(matchRoom(scope, name), state);
		},
	};
}
