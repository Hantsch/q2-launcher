/**
 * The one column template the servers list's header (`ServerListHeader.tsx`) and every row
 * (`ServerRow.tsx`) share, so a header label always sits exactly above the cell it names. The name
 * column keeps at least 8rem at every list width; the copy-address action cell has no header
 * label. Columns appear by the list column's own width (container query `list`, set by
 * `ServersView`), never the window's: tier 0 is name, copy, players; tier 1 adds mod and map;
 * tier 2 adds location and ping. A tier's breakpoint must be >= its fixed columns + gaps + 40px
 * (gutter and row padding) + 8rem. Both header and row carry a 2px left border (transparent on
 * the header) so their text starts on the same x.
 */
export const SERVER_LIST_GRID = [
  'grid items-center gap-x-2 border-l-2 pr-4 pl-3',
  'grid-cols-[minmax(8rem,1fr)_1.75rem_4rem]',
  '@min-[29rem]/list:grid-cols-[minmax(8rem,1fr)_1.75rem_5rem_4rem_5.5rem]',
  '@min-[40rem]/list:grid-cols-[minmax(8rem,1fr)_1.75rem_6.5rem_5rem_4rem_5.5rem_3.5rem]',
].join(' ')

/** Which list width shows each secondary column; the header cell and the row cell of a column
 * take the same string so they appear and vanish together. */
export const SERVER_COLUMN_VISIBILITY: Record<'location' | 'mod' | 'map' | 'ping', string> = {
  location: 'hidden @min-[40rem]/list:block',
  mod: 'hidden @min-[29rem]/list:block',
  map: 'hidden @min-[29rem]/list:block',
  ping: 'hidden @min-[40rem]/list:block',
}
