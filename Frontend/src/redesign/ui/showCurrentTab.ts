/** Ref for a tab row that scrolls sideways on a phone: brings the current tab into view, moving only the row. */
export function showCurrentTab(row: HTMLElement | null) {
  const tab = row?.querySelector('[aria-current="page"]');
  if (!row || !tab) return;
  const [box, at] = [row.getBoundingClientRect(), tab.getBoundingClientRect()];
  if (at.left < box.left || at.right > box.right) {
    row.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
  }
}
