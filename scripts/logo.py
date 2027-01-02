# Every icon of error402 from one picture: the glass logo, kept as its two halves in apps/wallet/assets/logo so they can slide.
# Run it after changing those four files:  python scripts/logo.py   (needs Pillow)
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
ROOT = Path(__file__).resolve().parent.parent; WALLET = ROOT / 'apps/wallet/assets'; SITE = ROOT / 'packages/wallet-check'; EXT = ROOT / 'apps/extension/public/icons'
half = lambda name, look: Image.open(WALLET / f'logo/{name}-{look}.webp').convert('RGBA')
def whole(look):
    """Both halves together, cut to the logo itself."""
    art = half('hot', look); art.alpha_composite(half('cold', look)); return art.crop(art.getbbox())
GLASS = whole('dark')
def fit(art, width): return art.resize((width, round(width * art.height / art.width)), Image.LANCZOS)
def centred(ground, art): ground.alpha_composite(art, ((ground.width - art.width) // 2, (ground.height - art.height) // 2)); return ground
def night(size):
    """The dark ground behind the logo: a little light from above, as on the site."""
    small = 128; g = Image.new('RGB', (small, small)); px = g.load(); a, b = (22, 38, 66), (6, 10, 18)
    for y in range(small):
        for x in range(small):
            d = min(1, (((x - small * .42) / small) ** 2 + ((y - small * .2) / small) ** 2) ** .5 / .95); px[x, y] = tuple(round(p + (q - p) * d) for p, q in zip(a, b))
    return g.resize((size, size), Image.BICUBIC).convert('RGBA')
def tile(size, share, corner=.0):
    """The logo on its dark ground, with round corners where nobody else rounds them, and a fine edge that shows on black."""
    big = size * 4; pic = centred(night(big), fit(GLASS, round(big * share)))
    if corner:
        mask = Image.new('L', (big, big), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * corner, fill=255)
        edge = Image.new('L', (big, big), 0); ImageDraw.Draw(edge).rounded_rectangle((0, 0, big - 1, big - 1), big * corner, outline=80, width=max(4, big // 72))
        pic.paste(Image.new('RGBA', (big, big), (214, 230, 250, 255)), (0, 0), ImageChops.multiply(edge, mask)); pic.putalpha(mask)
    return pic.resize((size, size), Image.LANCZOS)
def tiny(size):
    """For a browser's tab and toolbar: no ground, so the logo is as large as it can be, and a little stronger in colour."""
    art = fit(GLASS, size); alpha = art.split()[3]; art = ImageEnhance.Color(ImageEnhance.Brightness(art.convert('RGB')).enhance(1.16)).enhance(1.2).filter(ImageFilter.UnsharpMask(.6, 60, 0)).convert('RGBA'); art.putalpha(alpha)
    return centred(Image.new('RGBA', (size, size)), art)

# The phone app. Android cuts its own shape out of the two layers, so the logo stays well inside.
tile(1024, .66).convert('RGB').save(WALLET / 'icon.png', optimize=True); night(1024).convert('RGB').save(WALLET / 'icon-back.png', optimize=True)
centred(Image.new('RGBA', (1024, 1024)), fit(GLASS, 452)).save(WALLET / 'icon-front.png', optimize=True); centred(Image.new('RGBA', (528, 528)), fit(GLASS, 418)).save(WALLET / 'splash.png', optimize=True)
# The browser wallet. The store wants 128 px with 16 px of air around the picture.
for size in (16, 32): tiny(size).save(EXT / f'{size}.png', optimize=True)
tile(48, .74, .225).save(EXT / '48.png', optimize=True); store = Image.new('RGBA', (128, 128)); store.alpha_composite(tile(96, .72, .225), (16, 16)); store.save(EXT / '128.png', optimize=True)
# The website.
for size in (16, 32, 48): tiny(size).save(SITE / f'public/favicon-{size}.png', optimize=True)
tile(180, .68).convert('RGB').save(SITE / 'public/apple-touch-icon.png', optimize=True)
tile(144, .7, .25).save(SITE / 'src/logo/tile.webp', quality=92, method=6)
# The zero inside the written error402 and 402: half dark glass and half light, so that it stays clear when it is small.
both = [half('hot', look) for look in ('dark', 'light')]
for art, look in zip(both, ('dark', 'light')): art.alpha_composite(half('cold', look))
word = ImageEnhance.Color(ImageEnhance.Brightness(Image.blend(both[0].convert('RGB'), both[1].convert('RGB'), .5)).enhance(1.12)).enhance(.96).convert('RGBA'); word.putalpha(both[0].split()[3])
for place in (SITE / 'src/logo', WALLET / 'logo'): fit(word.crop(word.getbbox()), 240).save(place / 'word.webp', quality=93, method=6)
for name in ('cold', 'hot'): half(name, 'dark').resize((208, 208), Image.LANCZOS).save(SITE / f'src/logo/{name}.webp', quality=92, method=6)
print('The icons are ready.')
