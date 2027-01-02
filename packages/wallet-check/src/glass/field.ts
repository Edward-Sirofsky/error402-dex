// Keeps the drawn glass and the page together: which elements are glass, where they are, and which one is under the pointer.
import type { Kind, Pane } from './layer';

// Later rules win, so a chosen button can look different from its neighbours. glass.css clears the same elements' own backgrounds.
export const RULES: [string, Kind][] = [
  ['.g-center, .g-ticket, .g-pool-detail, .g-pool-panel, .g-transaction, .g-footer, .a-connect, .a-draft, .a-more, .a-problem, .w-panel, .w-switch, .w-pitch, .w-demo, .k-result, .k-tally footer, .f-sheet, .o-chat, .o-door', 'panel'],
  ['.g-nav, .w-ways, .g-theme-toggle', 'bar'],
  ['.g-field, .g-sides, .a-code, .a-asks li, .w-list li, .k-switch, .k-count, .g-mobile-switch, .o-chat form', 'well'],
  ['.g-connect, .g-secondary, .g-status, .n-button, .g-downarrow, .k-hint, .k-corner button, .a-agents label, .o-top button, .o-quick button, .o-fill button', 'button'],
  ['.market, .g-pool-row, .k-editions button, .g-periods button, .k-tabs button, .g-sides button, .g-mobile-switch button, .g-nav button, .k-count button', 'tile'],
  [':is(.market, .g-pool-row, .g-periods button, .k-tabs button, .g-sides button, .g-mobile-switch button, .g-nav button)[aria-pressed=true], .k-tabs button[aria-selected=true], .k-editions button[aria-checked=true], .a-agents label:has(:checked)', 'lit'],
  ['.g-action, .a-copy', 'primary'],
  ['.f-dawn', 'dawn'],
];
// Menus open above other content, so they carry CSS glass; so does the bar that stays put on a phone while the page scrolls.
const NOT_IN = '.n-menu, .g-wallet-picker, .f-share, .m-veil, .g-looks, [hidden]';
const TOUCHED = 'button, label, .g-nav, .g-theme-toggle';
// These only exist while they are chosen or under the pointer; at rest there is nothing to see.
const BARE = '.market, .g-pool-row, .g-periods button, .k-tabs button, .g-sides button, .g-mobile-switch button, .g-nav button, .k-count button';

/** What counts as glass on a page. The wallet extension brings its own list. */
export type Parts = { rules: [string, Kind][]; not: string; touched: string; bare: string; /** Drawn after everything else. */ last: string };
const PAGE: Parts = { rules: RULES, not: NOT_IN, touched: TOUCHED, bare: BARE, last: '.g-downarrow' };

type Item = Pane & { el: HTMLElement; bare: boolean; clips: Element[]; born: number; still: boolean; off: boolean };

/** What is folded away in a closed box. Browsers still tell where it would stand, so without this rule it would get glass. */
export const SHUT = 'details:not([open]) > :not(summary), details:not([open]) > :not(summary) *';

export class GlassField {
  private items = new Map<HTMLElement, Item>(); private order: Item[] = []; private stale = true; private moved = true; private begun = false;
  private pointer = { x: -1e4, y: -1e4, down: false, at: null as Element | null }; private watcher: MutationObserver; private sizes: ResizeObserver;
  /** True while something is still moving and needs every frame. */
  busy = false;

  constructor(private root: HTMLElement, private calm: boolean, private parts: Parts = PAGE) {
    this.watcher = new MutationObserver(() => { this.stale = true; });
    this.watcher.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-selected', 'aria-checked', 'disabled', 'hidden', 'data-page', 'data-tall', 'data-up', 'open'] });
    this.sizes = new ResizeObserver(() => { this.moved = true; });
    addEventListener('pointermove', this.move, { passive: true }); addEventListener('pointerdown', this.press, { passive: true }); addEventListener('pointerup', this.lift, { passive: true }); addEventListener('pointercancel', this.lift, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.leave); addEventListener('scroll', this.shift, { passive: true, capture: true }); addEventListener('resize', this.shift); addEventListener('focusin', this.shift); addEventListener('focusout', this.shift);
    root.addEventListener('transitionrun', this.shift); root.addEventListener('animationstart', this.shift);
  }
  private shift = () => { this.moved = true; };
  private move = (e: PointerEvent) => { if (e.pointerType === 'touch' && !this.pointer.down) return; this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.at = e.target as Element; this.moved = true; };
  private press = (e: PointerEvent) => { this.pointer.down = true; this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.at = e.target as Element; this.moved = true; };
  private lift = (e: PointerEvent) => { this.pointer.down = false; if (e.pointerType === 'touch') this.pointer.at = null; this.moved = true; };
  private leave = () => { this.pointer.at = null; this.moved = true; };

  private scan(now: number) {
    this.stale = false; const phone = innerWidth <= 700, { rules, not, bare, last: top } = this.parts, next = new Map<HTMLElement, Item>(); this.sizes.disconnect();
    for (const el of this.root.querySelectorAll<HTMLElement>(rules.map(([s]) => s).join(','))) {
      if (el.closest(not) || el.matches(SHUT) || (phone && el.closest('.g-nav'))) continue;
      let kind: Kind = 'panel'; for (const [rule, k] of rules) if (el.matches(rule)) kind = k;
      const css = getComputedStyle(el); if (css.visibility === 'hidden') continue;
      const old = this.items.get(el), tone = /rgb\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(el.style.getPropertyValue('--heat'));
      // The glass waits for a panel that comes in late, so it never stands there empty. What was on the page before the glass is there at once.
      let late = 0; if (!old) for (let up: Element | null = el; up && up !== this.root; up = up.parentElement) { const c = up === el ? css : getComputedStyle(up); if (c.animationName === 'k-in') late = Math.max(late, parseFloat(c.animationDelay) * 1000 || 0); }
      const clips: Element[] = []; for (let up = el.parentElement; up && up !== this.root; up = up.parentElement) if (getComputedStyle(up).overflow !== 'visible') clips.push(up);
      const item: Item = Object.assign(old ?? { el, x: 0, y: 0, w: 0, h: 0, hover: 0, press: 0, alpha: 0, cx: 0, cy: 0, clip: [0, 0, 0, 0] as Pane['clip'], born: this.begun || late ? now + late : -1e6, still: true }, {
        kind, clips, bare: kind === 'tile' && el.matches(bare), radius: css.borderTopLeftRadius.endsWith('%') ? 999 : parseFloat(css.borderTopLeftRadius) || 0,
        off: (el as HTMLButtonElement).disabled === true || el.hasAttribute('data-soon'), tone: tone ? [1, 2, 3].map(i => (+tone[i] / 255) ** 2.2) as Pane['tone'] : null }) as Item;
      next.set(el, item); this.sizes.observe(el);
    }
    // Page order puts a button on top of its panel. The arrow between two fields is the one thing that overlaps what follows it.
    const last = (g: Item) => g.el.matches(top); this.begun = true; this.items = next; this.order = [...next.values()].sort((a, b) => +last(a) - +last(b)); this.moved = true;
  }

  /** Where every pane is now, measured from the top left of the canvas. fade: how visible the page's own panes are. */
  panes(now: number, dt: number, left: number, top: number, fade = 1): Pane[] {
    if (this.stale) this.scan(now);
    const p = this.pointer, target = p.at?.closest(this.parts.touched), focus = document.activeElement?.matches(':focus-visible') ? document.activeElement : null, seen = new Map<Element, DOMRect>(); let busy = this.moved; this.moved = false;
    const list: Pane[] = [];
    for (const g of this.order) {
      const r = g.el.getBoundingClientRect(); g.x = r.left - left; g.y = r.top - top; g.w = r.width; g.h = r.height; if (r.width < 2 || r.height < 2) continue;
      g.clip = [-1e5, -1e5, 1e5, 1e5];
      for (const c of g.clips) { let b = seen.get(c); if (!b) seen.set(c, b = c.getBoundingClientRect()); g.clip = [Math.max(g.clip[0], b.left - left), Math.max(g.clip[1], b.top - top), Math.min(g.clip[2], b.right - left), Math.min(g.clip[3], b.bottom - top)]; }
      // A pane that is wholly in view may throw its shadow past the edge of the list it is in.
      if (g.x >= g.clip[0] - 1 && g.y >= g.clip[1] - 1 && g.x + g.w <= g.clip[2] + 1 && g.y + g.h <= g.clip[3] + 1) g.clip = [-1e5, -1e5, 1e5, 1e5];
      const live = g.kind !== 'panel' && g.kind !== 'well' && !g.off && !(g.bare && g.el.closest('.g-nav')), over = live && !!target && (g.el === target || (g.kind === 'bar' && g.el.contains(target))), held = live && focus === g.el;
      const quick = this.calm ? 1 : 1 - Math.exp(-dt * (over ? 13 : 7)), hover = over ? 1 : held ? 0.55 : 0, press = over && p.down ? 1 : 0;
      if (g.hover < 0.02 && over) { g.cx = p.x - r.left; g.cy = p.y - r.top; }
      g.hover += (hover - g.hover) * quick; g.press += (press - g.press) * (this.calm ? 1 : 1 - Math.exp(-dt * 18));
      if (over) { const follow = this.calm ? 1 : 1 - Math.exp(-dt * 16); g.cx += (p.x - r.left - g.cx) * follow; g.cy += (p.y - r.top - g.cy) * follow; if (Math.abs(p.x - r.left - g.cx) > 0.4) busy = true; } else if (held) { g.cx = r.width / 2; g.cy = r.height * 0.8; }
      if (Math.abs(hover - g.hover) > 0.004 || Math.abs(press - g.press) > 0.004) busy = true;
      const inShow = !!g.el.closest('.k-opening, .f-over'), age = this.calm ? 1 : Math.max(0, Math.min(1, (now - g.born) / 260)); if (age < 1) busy = true;
      g.alpha = (inShow ? 1 : fade) * age * (g.off ? 0.5 : 1) * (g.bare ? Math.min(1, g.hover * 0.7) : 1);
      if (g.alpha > 0.003) { list.push(g); if (g.kind === 'dawn' && !this.calm) busy = true; }
    }
    this.busy = busy; return list;
  }
  dispose() {
    this.watcher.disconnect(); this.sizes.disconnect(); removeEventListener('pointermove', this.move); removeEventListener('pointerdown', this.press); removeEventListener('pointerup', this.lift); removeEventListener('pointercancel', this.lift);
    document.documentElement.removeEventListener('pointerleave', this.leave); removeEventListener('scroll', this.shift, { capture: true }); removeEventListener('resize', this.shift); removeEventListener('focusin', this.shift); removeEventListener('focusout', this.shift);
    this.root.removeEventListener('transitionrun', this.shift); this.root.removeEventListener('animationstart', this.shift);
  }
}

/** 'live': drawn panes. 'css': the browser's own blur. 'solid': the visitor asked for less transparency. */
export const setGlass = (how: 'live' | 'css' | 'solid') => { document.documentElement.dataset.glass = how; };
export const wantsSolid = () => matchMedia('(prefers-reduced-transparency: reduce)').matches;
