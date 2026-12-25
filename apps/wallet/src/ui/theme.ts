// The website's colours, for the app.
import { session, type Look } from '../state/session';
export type Colours = { bg: string; ink: string; muted: string; quiet: string; accent: string; up: string; down: string; warn: string; sheet: string; line: string; field: string; key: string; press: string; veil: string; onMain: string; /** What is switched on, and its edge. */ on: string; onEdge: string; /** A button that says it worked. White text on it stays easy to read. */ done: string; dark: boolean; ember: boolean };
export const COLOURS: Record<Look, Colours> = {
  dark: { bg: '#070709', ink: '#f7f8fb', muted: '#b9bdca', quiet: '#d6d9e2', accent: '#8fc0ee', up: '#65dba4', down: '#ff94a8', warn: '#ffd592', sheet: '#0b0e15', line: 'rgba(226,238,255,.13)', field: 'rgba(3,5,10,.62)', key: 'rgba(226,238,255,.07)', press: 'rgba(226,238,255,.14)', veil: 'rgba(3,4,8,.72)', onMain: '#ffffff', on: '#1b63bd', done: '#0a6a49', onEdge: 'rgba(150,200,255,.7)', dark: true, ember: false },
  light: { bg: '#f6fafe', ink: '#081d33', muted: '#384c63', quiet: '#24394f', accent: '#084d9b', up: '#0b6a48', down: '#b0264a', warn: '#7a4a00', sheet: '#ffffff', line: 'rgba(20,70,130,.16)', field: 'rgba(255,255,255,.72)', key: 'rgba(12,72,140,.06)', press: 'rgba(12,72,140,.13)', veil: 'rgba(170,196,224,.62)', onMain: '#ffffff', on: '#1b63bd', done: '#087a50', onEdge: 'rgba(150,200,255,.7)', dark: false, ember: false },
  // The look that has to be earned: dark brown with amber light.
  ember: { bg: '#0a0605', ink: '#fffaf4', muted: '#cdbdb0', quiet: '#eaddd1', accent: '#ffb27a', up: '#7fd6a0', down: '#ff8b86', warn: '#ffd592', sheet: '#160d09', line: 'rgba(255,206,164,.14)', field: 'rgba(9,4,2,.62)', key: 'rgba(255,214,176,.07)', press: 'rgba(255,214,176,.14)', veil: 'rgba(8,4,2,.74)', onMain: '#ffffff', on: '#a8430f', done: '#1d6a43', onEdge: 'rgba(255,196,146,.7)', dark: true, ember: true },
};
export const useColours = (): Colours => COLOURS[session.use().look];
export const FONT = { text: 'Inter_400Regular', medium: 'Inter_500Medium', semi: 'Inter_600SemiBold', bold: 'Inter_700Bold', wide: 'Anybody-Wide', extra: 'Anybody-ExtraWide' } as const;
/** The website mixes its light in OKLab, so the app gets the same numbers, not colours that merely look alike. */
type Vec3 = [number, number, number];
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export function toLab(hex: string): Vec3 {
  const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Vec3;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const RAMP: Record<Look, number[]> = {
  dark: ['#070a12', '#0d2850', '#1c5aa6', '#4c95e4', '#b4d6f6', '#fbead0', '#f3cb8e', '#e2a552', '#cd8a2c'].flatMap(toLab),
  light: ['#d9ecfe', '#9ccdfd', '#3795f5', '#0056d8', '#3d9af8', '#fdebc8', '#f3c876', '#e2a03a', '#c97e14'].flatMap(toLab),
  ember: ['#0c0705', '#321108', '#6e240b', '#b2470f', '#e07b2b', '#f4ad6c', '#fbd3a6', '#feebd3', '#fff7ec'].flatMap(toLab),
};
export const PAGE: Record<Look, number[]> = { dark: toLab('#070709'), light: toLab('#f6fafe'), ember: toLab('#0a0605') };
