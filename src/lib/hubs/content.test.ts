import { describe, it, expect } from 'vitest'
import { hubContentFromRow, type HubContentRow } from './content'

const row: HubContentRow = {
  id: 'id', slug: 'norway', created_at: '', updated_at: '',
  h1: 'Norway', intro: 'Intro.', meta_title: 'Norway', meta_description: 'Desc.',
  season_months: [5, 6], peak_months: [6], season_note: 'Note.', species: ['Brown trout'],
  faq: [{ question: 'Q?', answer: 'A.' }],
  hero_quote_text: 'Q', hero_quote_author: 'A', hero_quote_country: 'NZ', proof_note: 'p',
  contact_name: 'K', contact_email: 'k@example.com', contact_whatsapp: '48123456789', hero_image_url: '/x.jpg',
}

describe('hubContentFromRow (FA-1.85, FA-7.14)', () => {
  it('reads only the fields that stay in destination_hubs: name, season months, species', () => {
    expect(hubContentFromRow(row)).toEqual({ h1: 'Norway', seasonMonths: [5, 6], peakMonths: [6], species: ['Brown trout'] })
  })
})
