/**
 * The one column template the demos list's header (`DemoListHeader.tsx`) and every row
 * (`DemoRow.tsx`) share, so a header label always sits exactly above the cell it names - same
 * reasoning as `SERVER_LIST_GRID` (`../servers/list-grid.ts`). The name column keeps at least 8rem
 * at every list width, after a 1.5rem select-checkbox column. Columns appear by the list pane's own
 * width (container query `list`, set by `ReplaysView`), never the window's: tier 0 is checkbox and
 * name; tier 1 adds map, mod, date and the quick controls; tier 2 adds sides and duration. A tier's
 * breakpoint must be >= its fixed columns + gaps + 40px (gutter and row padding) + 8rem, and tier 1
 * must hold at a 1280px window. The date column fits `dateStyle: medium, timeStyle: short` in the
 * 11px mono face. Both header and row carry a 2px left border (transparent on the header) so their
 * text starts on the same x.
 */
export const DEMO_LIST_GRID = [
  'grid items-center gap-x-2 border-l-2 pr-4 pl-3',
  'grid-cols-[1.5rem_minmax(8rem,1fr)]',
  '@min-[38.25rem]/list:grid-cols-[1.5rem_minmax(8rem,1fr)_5rem_4.5rem_9.25rem_5rem]',
  '@min-[50.25rem]/list:grid-cols-[1.5rem_minmax(8rem,1fr)_5rem_4.5rem_7rem_9.25rem_4rem_5rem]',
].join(' ')

/** Which list width shows each secondary column; the header cell and the row cell of a column
 * take the same string so they appear and vanish together. `quick` is `flex` because its row cell
 * lays the favourite and rating controls out in a row. */
export const DEMO_COLUMN_VISIBILITY: Record<
  'map' | 'mod' | 'sides' | 'date' | 'duration' | 'quick',
  string
> = {
  map: 'hidden @min-[38.25rem]/list:block',
  mod: 'hidden @min-[38.25rem]/list:block',
  sides: 'hidden @min-[50.25rem]/list:block',
  date: 'hidden @min-[38.25rem]/list:block',
  duration: 'hidden @min-[50.25rem]/list:block',
  quick: 'hidden @min-[38.25rem]/list:flex',
}

/** Fixed row height (px) the demos list lays every `DemoRow` out at - a single constant so a
 * future virtualization pass and any layout math agree with the actual rendered row. */
export const DEMO_ROW_HEIGHT = 56
