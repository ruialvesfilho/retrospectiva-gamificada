import { generateMarkdownReport } from '../../src/shared/retroLogic.ts';
import { getRoomSnapshot } from './roomService.ts';

export async function buildRoomReport(roomId: string, viewerEmail: string, db?: string) {
    const snapshot = await getRoomSnapshot(roomId, viewerEmail, db);
    if (!snapshot) return null;

    const markdown = generateMarkdownReport({
        room: snapshot.room,
        participants: snapshot.participants,
        cards: snapshot.cards,
        clusters: snapshot.clusters,
        actions: snapshot.actions,
        kudos: snapshot.kudos,
        roti: snapshot.roti,
        badges: snapshot.badges,
    });

    return {
        markdown,
        json: snapshot,
    };
}
