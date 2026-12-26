'use client'

/**
 * Makes every action of the panel known to every page of it (FA-A.43); draws nothing. A save that had to
 * wait for the one before it is sent from wherever the person has gone meanwhile. If that page does not
 * know the action, Next passes the call on to one that does and drops the cookies of the answer, and with
 * them the word that the data has changed (lib/data-changed.ts): screens from before the save would be shown.
 */
import * as archive from '@/actions/archive'
import * as auth from '@/actions/auth'
import * as blog from '@/actions/blog'
import * as botInstructions from '@/actions/bot-instructions'
import * as care from '@/actions/care'
import * as clientOffer from '@/actions/client-offer'
import * as clientReady from '@/actions/client-ready'
import * as conversations from '@/actions/conversations'
import * as deleteInquiry from '@/actions/delete-inquiry'
import * as emails from '@/actions/emails'
import * as guideManagement from '@/actions/guide-management'
import * as guideProfile from '@/actions/guide-profile'
import * as guideRequests from '@/actions/guide-requests'
import * as guides from '@/actions/guides'
import * as incidents from '@/actions/incidents'
import * as inquiries from '@/actions/inquiries'
import * as locations from '@/actions/locations'
import * as money from '@/actions/money'
import * as newsletters from '@/actions/newsletters'
import * as offerRequest from '@/actions/offer-request'
import * as offers from '@/actions/offers'
import * as pages from '@/actions/pages'
import * as photos from '@/actions/photos'
import * as reply from '@/actions/reply'
import * as reviews from '@/actions/reviews'
import * as seasonPage from '@/actions/season-page'

const ACTIONS = [
  archive, auth, blog, botInstructions, care, clientOffer, clientReady, conversations, deleteInquiry,
  emails, guideManagement, guideProfile, guideRequests, guides, incidents, inquiries, locations, money,
  newsletters, offerRequest, offers, pages, photos, reply, reviews, seasonPage,
]

export function EveryAction() {
  // Read, so that the bundler keeps the references.
  return ACTIONS.length === 0 ? 'No actions' : null
}
