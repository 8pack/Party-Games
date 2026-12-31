import { currentRoom } from '#lib/server/rooms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	room: await currentRoom(locals.device, Date.now())
});
