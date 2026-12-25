import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef } from 'react';
import { Linking, View } from 'react-native';
import { Button, buzz, Sheet, Txt } from '../ui/kit';
/** Longer than any payment link needs to be. */
const MOST = 700;
export function Scan({ title = 'Scan a code', hint, onText, onClose }: { title?: string; hint?: string; onText: (text: string) => void; onClose: () => void }) {
  const paste = <Button icon="copy" title="Paste instead" onPress={() => { void Clipboard.getStringAsync().then(t => { if (t.trim()) onText(t.trim().slice(0, MOST)); }); }}/>;
  const [allowed, ask] = useCameraPermissions(), done = useRef(false); useEffect(() => { if (allowed && !allowed.granted && allowed.canAskAgain) void ask(); }, [allowed?.granted]);
  return <Sheet title={title} onClose={onClose} fixed={paste}>{hint && <View style={{ paddingHorizontal: 22 }}><Txt size={15} tone="quiet">{hint}</Txt></View>}{allowed?.granted ? <View style={{ flex: 1, margin: 18, borderRadius: 26, overflow: 'hidden' }}><CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => { if (done.current || !data) return; done.current = true; buzz('good'); onText(data.slice(0, MOST)); }}/><View pointerEvents="none" style={{ position: 'absolute', left: '14%', right: '14%', top: '26%', aspectRatio: 1, borderRadius: 30, borderWidth: 3, borderColor: '#ffffffcc' }}/></View>
    : <View style={{ flex: 1, justifyContent: 'center', padding: 26, gap: 16 }}><Txt size={22} weight="bold" center>The camera is off for 402</Txt><Txt tone="quiet" center>It is only used to read QR codes. No picture is kept or sent.</Txt><Button title={allowed?.canAskAgain ? 'Allow the camera' : 'Open the settings'} onPress={() => { if (allowed?.canAskAgain) void ask(); else void Linking.openSettings(); }}/></View>}</Sheet>;
}
