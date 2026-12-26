/** FA-7.25 — the hidden Nordic pages: three hubs and 13 trip pages, and the season calendars they show. */
import * as finland from './finland.mjs'
import * as norway from './norway.mjs'
import * as sweden from './sweden.mjs'

export const CALENDARS = [...norway.calendars, ...sweden.calendars, ...finland.calendars]
export const NORDIC = [...norway.pages, ...sweden.pages, ...finland.pages]
