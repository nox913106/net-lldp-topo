/* v-cards on a table with a heading row: on a phone each row stands as a card, with the heading in front of its value (admin.css) */
function label(table) {
  const names = [...table.tHead.rows[0].cells].map(th => th.textContent);
  for (const row of table.tBodies[0].rows) for (const [n, cell] of [...row.cells].entries()) if (cell.dataset.th !== names[n]) cell.dataset.th = names[n];
}
export const vCards = { mounted: label, updated: label };
