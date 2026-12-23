/** Lets the two swap fields slide past each other along the cut of the logo. Call it right after their contents changed places. */
export function passFields(fields: Element | null, calm = matchMedia('(prefers-reduced-motion: reduce)').matches): void {
  const [pay, receive] = fields?.querySelectorAll<HTMLElement>(':scope > .g-field') ?? [];
  if (calm || !pay || !receive) return;
  const step = receive.offsetTop - pay.offsetTop;
  // Each one starts where its contents just were, swings out to its own side of the cut and settles.
  for (const [field, side] of [[pay, 1], [receive, -1]] as const) field.animate(
    [{ transform: `translateY(${side * step}px)`, zIndex: side + 1 }, { transform: `translate(${side * 16}px, ${side * step * 0.45}px)`, offset: 0.4 }, { transform: 'none' }],
    { duration: 380, easing: 'cubic-bezier(.3, .7, .2, 1)' });
}
