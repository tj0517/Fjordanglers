'use server'

/**
 * Admin Server Actions — operations only accessible to users with role='admin'.
 *
 * All actions verify the caller's admin role before mutating data.
 * Beta guide listings are created with:
 *   - user_id = NULL (no linked auth user)
 *   - is_beta_listing = TRUE
 *   - status = 'active' + verified_at = NOW() (publicly visible immediately)
 */

import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@fa/db/server'
import { stripe } from '@/lib/core-deps'
import { requireAdmin } from '@fa/db/auth/guards'
import { createGuide, saveGuide, setGuideStatus } from '@fa/db/guides/profile-write'
import type { GuideProfile, GuideRefusal } from '@fa/db/shared/guides/profile'
import { activationBlocker, slugChangeBlocker, validateGuideSlug } from '@fa/db/shared/guides/slug'
import { siteWriter } from '@/lib/cms/site-writer'

// ─── Types ────────────────────────────────────────────────────────────────────

export type AdminActionResult =
  | { error: string }
  | { success: true; guideId: string }

/** A refused write (@fa/db/guides/profile-write) in this panel's words. */
function refusalText(refusal: GuideRefusal, slug?: string | null): string {
  switch (refusal) {
    case 'not_found':    return 'Guide not found.'
    case 'changed':      return 'Someone changed this guide in the meantime. Reload and try again.'
    case 'slug_missing':
    case 'slug_invalid': return validateGuideSlug(slug) ?? 'The slug is not valid.'
    case 'slug_taken':   return 'That slug is already used by another guide. Choose a different one.'
    case 'slug_locked':  return slugChangeBlocker({ status: 'active', slug: 'current' }, 'other') ?? 'The slug cannot be changed.'
    case 'no_slug':      return activationBlocker('active', null) ?? 'A slug is required.'
    case 'photo':
    case 'trips':
    case 'failed':       return 'The guide could not be saved. Please try again.'
  }
}

/** The form's values as the columns hold them: trimmed, and empty = null. */
function profileOf(payload: Omit<BetaGuidePayload, 'slug' | 'invite_email'>): GuideProfile {
  const text = (value: string | null | undefined) => value?.trim() || null
  return {
    full_name:        payload.full_name.trim(),
    country:          payload.country,
    city:             text(payload.city),
    bio:              text(payload.bio),
    languages:        payload.languages,
    fish_expertise:   payload.fish_expertise,
    years_experience: payload.years_experience ?? null,
    avatar_url:       text(payload.avatar_url),
    cover_url:        text(payload.cover_url),
    landscape_url:    text(payload.landscape_url),
    instagram_url:    text(payload.instagram_url),
    youtube_url:      text(payload.youtube_url),
  }
}

// ─── Create Beta Guide Listing ────────────────────────────────────────────────

export type GuideGalleryImage = {
  url: string
  is_cover: boolean
  sort_order: number
}

export type BetaGuidePayload = {
  full_name: string
  country: string
  city?: string
  bio?: string
  languages: string[]
  fish_expertise: string[]
  years_experience?: number | null
  avatar_url?: string
  cover_url?: string
  /** Full-width hero landscape shown on the guide's profile page. */
  landscape_url?: string | null
  instagram_url?: string
  youtube_url?: string
  pricing_model: 'flat_fee' | 'commission'
  /** Gallery photos to save into guide_images table. */
  gallery_images?: GuideGalleryImage[]
  /** The guide's contact e-mail (assignment e-mails; prefills the invite link). Binds no account (FA-M.08). */
  invite_email?: string
  /** Public profile slug. Required: a beta listing is created `active`, and an active guide needs one. */
  slug: string
}

/**
 * Creates a publicly-visible guide listing on behalf of a beta guide.
 * No auth user is required — the listing appears on /guides immediately.
 */
export async function createBetaGuide(
  payload: BetaGuidePayload,
): Promise<AdminActionResult> {
  const { userId } = await requireAdmin()
  const slug = payload.slug?.trim() || null
  const result = await createGuide(siteWriter(userId), profileOf(payload), {
    slug, onSite: true,
    pricing_model: payload.pricing_model,
    invite_email:  payload.invite_email?.trim() || null,
    gallery:       payload.gallery_images?.map(img => img.url),
  })
  return result.ok ? { success: true, guideId: result.guideId } : { error: refusalText(result.refusal, slug) }
}

// ─── Shared delete result type ────────────────────────────────────────────────

export type AdminDeleteResult =
  | { error: string }
  | { success: true }

// ─── Delete Guide ─────────────────────────────────────────────────────────────

/**
 * Permanently deletes a guide row. Dependent rows in live tables follow the
 * FK `ON DELETE` rules of the baseline schema.
 *
 * If deleteAuthAccount is true AND the guide has a linked user_id,
 * the Supabase Auth account is also removed (irreversible).
 *
 * Uses the service-role client so RLS is bypassed for every step.
 */
export async function deleteGuide(
  guideId: string,
  opts: { deleteAuthAccount?: boolean } = {},
): Promise<AdminDeleteResult> {
  await requireAdmin()
  try {
    const supabase = createServiceClient()

    // 1. Fetch the guide's user_id before deletion
    const { data: guide } = await supabase.from('guides').select('user_id').eq('id', guideId).single()

    // 2. Delete the guide row
    const { error: guideError } = await supabase
      .from('guides')
      .delete()
      .eq('id', guideId)

    if (guideError != null) {
      console.error('[admin/deleteGuide]', guideError.message)
      return { error: guideError.message }
    }

    // 3. Optionally remove the Supabase Auth account
    if (opts.deleteAuthAccount === true && guide?.user_id != null) {
      const { error: authError } = await supabase.auth.admin.deleteUser(guide.user_id)
      if (authError != null) {
        // Non-fatal — DB rows are already gone
        console.error('[admin/deleteGuide] Auth account delete error:', authError.message)
      }
    }

    return { success: true }
  } catch (err) {
    console.error('[admin/deleteGuide] Unexpected error:', err)
    return { error: 'Failed to delete guide. Please try again.' }
  }
}

// ─── Update Guide ─────────────────────────────────────────────────────────────

export type UpdateGuidePayload = {
  full_name: string
  country: string
  city?: string
  bio?: string
  languages: string[]
  fish_expertise: string[]
  years_experience?: number | null
  avatar_url?: string
  cover_url?: string
  /** Full-width hero landscape shown on the guide's profile page. */
  landscape_url?: string | null
  instagram_url?: string
  youtube_url?: string
  pricing_model: 'flat_fee' | 'commission'
  status: 'pending' | 'verified' | 'active' | 'suspended'
  /** When set, replaces all existing guide_images rows. */
  gallery_images?: GuideGalleryImage[]
  /**
   * The guide's contact e-mail (assignment e-mails; prefills the invite link). It binds no
   * account — since FA-M.08 only a redeemed invite link does. Pass null to clear.
   */
  invite_email?: string | null
  /**
   * Public profile slug. `undefined` = untouched. Required for the guide to be `active`;
   * read-only once the guide is active (rename = deactivate first).
   */
  slug?: string | null
}

export type AdminUpdateResult =
  | { error: string }
  | { success: true }

/**
 * Updates an existing guide profile.
 * Sets verified_at = NOW() when transitioning to 'active' or 'verified'
 * for the first time (i.e. when it was previously NULL).
 */
export async function updateGuide(
  guideId: string,
  payload: UpdateGuidePayload,
): Promise<AdminUpdateResult> {
  const { userId } = await requireAdmin()
  const slug = payload.slug === undefined ? undefined : payload.slug?.trim() || null
  const result = await saveGuide(siteWriter(userId), guideId, profileOf(payload), {
    slug,
    status:        payload.status,
    pricing_model: payload.pricing_model,
    // undefined = untouched; null = cleared; string = new value
    invite_email:  payload.invite_email === undefined ? undefined : payload.invite_email?.trim() || null,
    gallery:       payload.gallery_images?.map(img => img.url),
  })
  return result.ok ? { success: true } : { error: refusalText(result.refusal, slug) }
}

// ─── Set Guide Status ─────────────────────────────────────────────────────────

/**
 * Quick status toggle for admin — activate, suspend, or reset to pending.
 * Sets verified_at on first activation.
 */
export async function adminSetGuideStatus(
  guideId: string,
  status: 'active' | 'suspended' | 'pending',
): Promise<AdminDeleteResult> {
  const { userId } = await requireAdmin()
  const result = await setGuideStatus(siteWriter(userId), guideId, status)
  return result.ok ? { success: true } : { error: refusalText(result.refusal) }
}

// ─── Sync Stripe Account Status ───────────────────────────────────────────────

/**
 * Pulls the current account status from Stripe and syncs to DB.
 * Useful when account.updated webhook was missed.
 */
export async function adminSyncStripeStatus(
  guideId: string,
): Promise<{ success: true; chargesEnabled: boolean; payoutsEnabled: boolean } | { error: string }> {
  await requireAdmin()
  try {
    const supabase = createServiceClient()

    const { data: guide } = await supabase
      .from('guides')
      .select('id, stripe_account_id')
      .eq('id', guideId)
      .single()

    if (!guide) return { error: 'Guide not found' }
    if (!guide.stripe_account_id) return { error: 'No Stripe account linked for this guide' }

    const account = await stripe.accounts.retrieve(guide.stripe_account_id)

    const { error: dbErr } = await supabase
      .from('guides')
      .update({
        stripe_charges_enabled: account.charges_enabled ?? false,
        stripe_payouts_enabled: account.payouts_enabled ?? false,
      })
      .eq('id', guideId)

    if (dbErr != null) return { error: dbErr.message }

    revalidatePath(`/admin/guides/${guideId}`)
    return {
      success:        true,
      chargesEnabled: account.charges_enabled ?? false,
      payoutsEnabled: account.payouts_enabled ?? false,
    }
  } catch (err) {
    console.error('[admin/adminSyncStripeStatus]', err)
    return { error: 'Failed to sync Stripe status. Please try again.' }
  }
}
