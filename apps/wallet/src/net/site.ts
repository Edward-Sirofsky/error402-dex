// The one website this app belongs to. While the app is being built, it can talk to a copy of the website on the same computer.
export const SITE: string = (__DEV__ && process.env.EXPO_PUBLIC_TEST_SITE) || 'https://beta.error402.io';
export const SITES: readonly string[] = [SITE];
export const HOST = SITE.replace(/^https?:\/\//, '');
