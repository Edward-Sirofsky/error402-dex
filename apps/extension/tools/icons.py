# Makes the extension's icons from the phone app's icon. The store wants 128 px with 16 px of air around the picture; in the
# browser's bar every pixel counts, so the small ones fill their whole square and show the mark larger.
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw
here = Path(__file__).resolve().parent.parent; art = Image.open(here.parent / 'wallet/assets/icon.png').convert('RGB')
def rounded(size, zoom):
    big = size * 8; cut = int(1024 * (1 - 1 / zoom) / 2); pic = art.crop((cut, cut, 1024 - cut, 1024 - cut)).resize((big, big), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', (big, big), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * .225, fill=255); pic.putalpha(mask)
    # A fine light edge keeps the dark icon visible in a dark browser.
    edge = Image.new('L', (big, big), 0); w = max(4, big // 64); ImageDraw.Draw(edge).rounded_rectangle((0, 0, big - 1, big - 1), big * .225, outline=90, width=w); pic.paste(Image.new('RGBA', (big, big), (214, 230, 250, 255)), (0, 0), ImageChops.multiply(edge, mask)); pic.putalpha(mask)
    return pic.resize((size, size), Image.LANCZOS)
out = here / 'public/icons'; out.mkdir(parents=True, exist_ok=True)
for size, zoom in ((16, 1.5), (32, 1.4), (48, 1.25)): rounded(size, zoom).save(out / f'{size}.png', optimize=True)
store = Image.new('RGBA', (128, 128), (0, 0, 0, 0)); store.paste(rounded(96, 1.15), (16, 16)); store.save(out / '128.png', optimize=True)
