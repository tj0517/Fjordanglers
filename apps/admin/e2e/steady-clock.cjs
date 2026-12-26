/**
 * Loaded into the site under test (playwright.config.ts): a clock that never steps back.
 *
 * The clock of WSL steps back by about 1.5 s every half minute. Next compares two readings of it to tell
 * whether a kept page is older than a refresh, so a page kept just before a step outlives the refresh.
 * Measured 2026-12-26 on one build (FA-A.39): 23 wrong answers in 1088 changes, all within a step, and
 * none in 946 with this file.
 */
Date.now = () => Math.floor(performance.timeOrigin + performance.now())
