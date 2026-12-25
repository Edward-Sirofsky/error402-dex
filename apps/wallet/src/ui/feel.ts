// What the phone feels like in the hand. Android's own feelings are crisp and follow the owner's settings, so they come first;
// older phones that do not know one get the closest they have.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { BEATS, TIERS, type Feeling, type TierFeeling } from './beats';

const A = Haptics.AndroidHaptics, I = Haptics.ImpactFeedbackStyle, N = Haptics.NotificationFeedbackType, android = Platform.OS === 'android' ? Number(Platform.Version) : 0;
const own = (since: number, best: Haptics.AndroidHaptics, or: () => Promise<void>) => () => android >= since ? Haptics.performAndroidHapticsAsync(best) : or(), basic = (kind: Haptics.AndroidHaptics) => () => Haptics.performAndroidHapticsAsync(kind);
const ANDROID: Record<Feeling, () => Promise<void>> = {
  key: basic(A.Keyboard_Tap), step: own(34, A.Segment_Tick, basic(A.Clock_Tick)), press: basic(A.Context_Click), on: own(34, A.Toggle_On, basic(A.Context_Click)), off: own(34, A.Toggle_Off, basic(A.Clock_Tick)),
  good: own(30, A.Confirm, () => Haptics.notificationAsync(N.Success)), bad: own(30, A.Reject, () => Haptics.notificationAsync(N.Error)), thud: () => Haptics.impactAsync(I.Heavy),
};
const IPHONE: Record<Feeling, () => Promise<void>> = {
  key: () => Haptics.selectionAsync(), step: () => Haptics.impactAsync(I.Soft), press: () => Haptics.impactAsync(I.Medium), on: () => Haptics.impactAsync(I.Light), off: () => Haptics.impactAsync(I.Soft),
  good: () => Haptics.notificationAsync(N.Success), bad: () => Haptics.notificationAsync(N.Error), thud: () => Haptics.impactAsync(I.Heavy),
};
let last = 0;
/** A step from one page to the next is the lightest of all, and stays away right after something stronger. */
export function feel(kind: Feeling): void {
  if (Platform.OS === 'web') return; const now = Date.now(); if (kind === 'step' && now - last < 130) return; last = now;
  void (android ? ANDROID : IPHONE)[kind]().catch(() => {});
}
let run = 0;
/** For what a page of ours asks: a single feeling, or the whole answer to a card. A new card ends the one before. */
export function feelPage(kind: string): void {
  if (!(TIERS as readonly string[]).includes(kind)) { feel(kind as Feeling); return; }
  const mine = ++run; for (const [at, beat] of BEATS[kind as TierFeeling]) setTimeout(() => { if (mine === run) feel(beat); }, at);
}
