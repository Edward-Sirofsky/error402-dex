// Only for looking at the app in a browser while building it.
import { createElement } from 'react';
import { View } from 'react-native';
import { SITE } from '../net/site';
import type { SiteProps } from './Site';
export type { Place, SiteProps } from './Site';
export const Site = ({ show, path }: SiteProps) => <View style={{ flex: 1, display: show ? 'flex' : 'none' }}>{createElement('iframe', { key: path?.n ?? 0, src: SITE + (path?.path ?? '/'), style: { flex: 1, border: 0, width: '100%', height: '100%' }, title: 'error402' })}</View>;
