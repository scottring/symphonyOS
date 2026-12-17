/**
 * Bounding a long section without lying about it.
 *
 * "A cap that hides its own truncation is worse than a long page. The count is
 * always visible." Completed rows are hidden first: burying a to-do behind a
 * done item inverts the point of the page.
 *
 * The caller's ordering is preserved among whatever survives, so a cap never
 * also reshuffles the list.
 */
export const DEFAULT_SECTION_CAP = 8
