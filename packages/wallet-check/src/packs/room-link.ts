// Which Overload room this tab is in, so that a reload in the middle of a game leads straight back to the same seat.
import { ROOM_ID } from '../../../overload/src/rules';

const PLACE = 'error402-room';
type Place = { id: string; inside: boolean };
export function placeNow(): Place | null { try { const p = JSON.parse(sessionStorage.getItem(PLACE) ?? 'null') as Place | null; return p && ROOM_ID.test(p.id) ? { id: p.id, inside: p.inside === true } : null; } catch { return null; } }
export function setPlace(place: Place | null) { try { if (place) sessionStorage.setItem(PLACE, JSON.stringify(place)); else sessionStorage.removeItem(PLACE); } catch { /* private browsing: a reload starts over */ } }
/** The room to open right away. Somebody who left the room on purpose finds it in the panel instead. */
export const roomToReturnTo = () => { const p = placeNow(); return p?.inside ? p.id : undefined; };
