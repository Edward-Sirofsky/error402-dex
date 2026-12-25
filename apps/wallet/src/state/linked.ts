// The one connection of this app. It rests while the app is in the background, and what was asked meanwhile waits.
import { AppState } from 'react-native';
import { createLink } from './link';
import { phone } from './phone';
import { session } from './session';
export const link = createLink({ random: phone.random });
AppState.addEventListener('change', s => { if (s === 'active') link.resume(); else if (s === 'background') link.pause(); });
// Locking keeps it, because a locked wallet answers nothing. Removing the wallet or opening another one ends it.
session.listen(() => { const { phase, me } = session.get(); if (phase === 'welcome') link.only(null); else if (me) link.only(me.evm); });
