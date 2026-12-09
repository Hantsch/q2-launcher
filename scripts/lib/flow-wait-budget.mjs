/**
 * The one default timeout every Playwright wait in a flow runs on (`withApp()` sets it on the page
 * and its context). The budget detects a hang under load; it is not a speed expectation (story 348).
 *
 * This module imports nothing so any script can read the constant.
 */
export const FLOW_WAIT_BUDGET_MS = 15_000
