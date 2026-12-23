/** Keeps the Tab key inside an open dialog. */
export function trapTab(e: { key: string; shiftKey: boolean; preventDefault(): void }, dialog: HTMLElement | null) {
  if (e.key !== 'Tab' || !dialog) return;
  const all = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')], at = all.indexOf(document.activeElement as HTMLElement);
  if (!all.length) return; e.preventDefault(); all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
}
