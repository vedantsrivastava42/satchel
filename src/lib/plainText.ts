/** Formatted text as one plain line, for lists. */
export const plainText = (text = '') =>
  text
    .replace(/<[^>]*>/g, ' ') // html
    .replace(/^[\s|:-]+$/gm, '') // table rules
    .replace(/\s*\|\s*/g, ' ') // table cells
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+(\[[ x]\]\s*)?/gim, '') // headings, lists, quotes
    .replace(/[*_`~]{1,3}/g, '') // bold, code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
