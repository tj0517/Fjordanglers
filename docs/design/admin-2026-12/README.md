# FA-A.32 — mockups of the new admin panel

**Status: approved by tj, 2026-12-22** (round 3, the whole set with the tab list). Built in `apps/admin` after #305, #307 and FA-A.33 are merged.
Canvas: https://claude.ai/artifact/PsprWTr2v2f3w8t38wGWyL (private to tj; Play makes the menu and tabs clickable).

Each `.dc.html` is one screen: `X` = desktop 1440 px, `XPhone` = phone 390 px. Open any in a browser
(`support.js` will 404 — ignore it). All are written by `build.mjs`: change that file, not the output. Data is invented.

| Section | Files |
|---|---|
| The four choices (decided), shared parts | Choices, Parts |
| Inquiries list | Inquiries (= Dziś), InquiriesActive, InquiriesWaiting, InquiriesPostponed, InquiriesClosed |
| Inquiry card | InquiryConversation, InquiryOffer, InquiryOfferEdit, InquiryGuideRequest and InquiryGuidePicker (#307), InquiryHistory |
| Opieka (#305) | Care, CareTrips |
| Guides | Guides, GuideDetails, GuidePrices, GuideAreas, GuideFiles, GuidePhotos |
| Guides, new in FA-A.33 | GuideNew (`/guides/new`), GuideProfile (`/guides/[id]/profile`) |
| Pages | Pages (country → pages, no locations: FA-A.33), PageNew, PagesShared, PageEditor |
| Emails, Numbers, Bot settings | Emails, EmailEditor · Numbers (= Overview), NumbersFunnel, NumbersLocation, NumbersLength · BotSettings, Import, ImportUnmatched, ImportHistory |
| Login, phone menu, states | Login, MenuOwnerPhone, MenuStaffPhone, StateEmpty, StateError, StateNoAccess |

## Drawn, to be approved
- Frame: navy side menu (icon + name, "Collapse" leaves icons only — see PageEditor), white top bar with the breadcrumb.
- Page: small label, title, action on the right, underline tabs. Lines #E3E9EE, quiet text #5B6B7A, corners 6–8 px.
- Tabs with a number show how many rows (Inquiries, Opieka) or how many values wait for confirmation (guide card).
- Salmon: only the screen's main button, text on it in navy (white on salmon is 2.9:1, too weak to read).
  A screen with no such button has none. Unread dots, open menu item and proposals become navy or grey. The logo keeps its own salmon.
- DM Sans everywhere, page titles too. Neither font file in `apps/admin/src/app/fonts` has the Polish letters
  (only "ó") or "ō", so today "wędkarzy" and "Taupō" mix two typefaces. The mockups use the full fonts; phase 2 swaps the two
  files for the full versions of the same typefaces, so the panel looks like the mockups.
- "Waiting on us" replaces today's "Waiting for us" button and shows the same inquiries; they stay in Active too.
- The tab names of Opieka, Numbers and Import are new.
- Phases in colour, the same in lists, the card and the charts: New #257DE0, Collecting info #00B894, Waiting guide #F2A600,
  Offer presented #6A4CE2, Awaiting payment #EE7FAC, Paid #008A17. This order passes the colour-blindness check; the name is
  always next to the colour.
- Better or worse (Numbers): green up, orange down by up to 20%, red down by more, grey no change; always with an arrow.

## Limits
- Three things need data the panel does not get today, so a small read-only change in `packages/core`: the weekly numbers for the
  charts (`numbers/`), the next step in the list (`inquiries/list.ts`; the card already has it), the guide's photo in the
  guide list (`guide-requests/choices.ts`, #307). tj, 2026-12-22: done in this task.
- Next step is written by the AI pass. Where it has written nothing, the row shows the last message; a guide without a photo
  shows initials.
- The page editor and the shared sections are pictures of today's `@fa/ui` screens: only the frame around them changes.
  The editor has its own breadcrumb and title, so the breadcrumb shows twice. The Location box is cut out (FA-A.33 removes it).
- The layout of GuideNew and GuideProfile follows the FA-A.33 task file; FA-A.33 settles what they do.

## Decisions
tj, 2026-12-22:
- "Do odezwania się dziś" is its own tab, "Dziś", opened first: Dziś · Active · Waiting on us · Postponed · Closed.
- Search and filters stay in the open tab; the numbers on the tabs show where the other matches are.
- The one salmon is the screen's main button.
- Page titles in DM Sans.
- Round 3, on the whole set: fine except Numbers (many more charts, colours for better and worse), Inquiries (next step instead
  of the last message), phases in colour, a guide list with photos in Guide request.
- Approved 2026-12-22; the three reads in `packages/core` are part of this task.
