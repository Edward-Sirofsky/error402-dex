// The browser is only used to look at the screens while building them. Its drawing library has to load first.
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { registerRootComponent } from 'expo';
void LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' }).then(async () => registerRootComponent((await import('./App')).default));
