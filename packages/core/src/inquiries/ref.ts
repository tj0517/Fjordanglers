/**
 * The short number of an inquiry, as people see it in e-mails: `754803b6-4e2b-…` → `FA-7548`
 * (FA-7.19). A label only — two inquiries can share one, so nothing is ever looked up by it.
 */
export function inquiryRef(inquiryId: string): string {
  return `FA-${inquiryId.replace(/[^0-9a-z]/gi, '').slice(0, 4).toUpperCase()}`
}
