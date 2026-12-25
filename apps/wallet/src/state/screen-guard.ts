// Screens with the words or a PIN cannot be photographed or recorded, not even by the owner.
import { usePreventScreenCapture } from 'expo-screen-capture';
export const useNoScreenshots = (why: string): void => usePreventScreenCapture(why);
