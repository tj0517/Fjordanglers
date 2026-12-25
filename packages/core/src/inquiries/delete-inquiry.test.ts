/**
 * FA-A.38 — deleting an inquiry, on the real local database and storage, with invented clients. The rows
 * and the rights are tested in packages/db (client-handling-access.test.ts); here the order: the link, the
 * rows, the files.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { createServiceClient } from '@fa/db/server'
import { storageUp } from '@fa/db/testing/archive-storage'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { memoryStorage } from '@fa/db/testing/memory-storage'
import { closeLinkPages, LinkPaidError } from '../stripe/deposit-link'
import { deleteInquiry, readDeleteCheck, sweepDeletedFiles } from './delete-inquiry'

// CI's stack has no storage: there the files are kept in memory, the database is real either way.
const db = storageUp ? createServiceClient() : memoryStorage().client
const OWNER = { kind: 'admin' as const, id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const BUCKETS = ['message-attachments', 'client-offers']
const PDF = new Blob(['%PDF-1.4 invented'], { type: 'application/pdf' })

let cleanUp: (() => Promise<unknown>)[] = []
afterEach(async () => { for (const remove of cleanUp) await remove(); cleanUp = [] })

async function make(row: Record<string, unknown> = {}) {
  const { ids: [id], remove } = await createTestInquiries([{ row: { angler_name: 'Jo Example', ...row }, messages: [{ who: 'client', body: 'Hello', at: '2026-12-01T10:00:00Z' }] }])
  cleanUp.push(remove)
  return id
}
async function put(folder: string) {
  for (const bucket of BUCKETS) {
    const path = `${folder}/${randomUUID()}/plan.pdf`
    const { error } = await db.storage.from(bucket).upload(path, PDF, { contentType: 'application/pdf' })
    if (error != null) throw new Error(error.message)
    cleanUp.push(() => db.storage.from(bucket).remove([path]))
  }
}
const filesOf = async (folder: string) => (await Promise.all(BUCKETS.map(async b => (await db.storage.from(b).list(folder)).data?.length ?? 0))).reduce((a, b) => a + b, 0)
const exists = async (id: string) => (await db.from('inquiries').select('id').eq('id', id)).data?.length === 1
const remove = (inquiryId: string, closeLink = vi.fn(async () => {}), name = 'Jo Example') => deleteInquiry(db, { inquiryId, name, actor: OWNER }, { closeLink })

describe('deleting', () => {
  it('the link first, then the rows and the files; another client\'s files stay', async () => {
    const [id, other] = [await make({ deposit_payment_link_id: 'plink_test1' }), await make()]
    await Promise.all([put(id), put(other)])
    const closeLink = vi.fn(async () => { expect(await exists(id)).toBe(true) })
    expect(await remove(id, closeLink, '  jo   EXAMPLE ')).toEqual({ reindex: false })
    expect(closeLink).toHaveBeenCalledExactlyOnceWith('plink_test1')
    expect(await exists(id)).toBe(false)
    expect((await db.from('messages').select('id').eq('inquiry_id', id)).data).toEqual([])
    expect(await filesOf(id)).toBe(0)
    expect(await filesOf(other)).toBe(2)
    await expect(remove(id)).rejects.toMatchObject({ stale: true })
  })

  it('RED: when Stripe does not switch the link off, nothing is deleted', async () => {
    const id = await make({ deposit_payment_link_id: 'plink_test2' })
    await put(id)
    await expect(remove(id, vi.fn(async () => { throw new Error('Stripe is down') }))).rejects.toThrow('Stripe is down')
    expect(await exists(id)).toBe(true)
    expect(await filesOf(id)).toBe(2)
  })

  it('RED: a wrong name or a recorded deposit stops it before the link is touched', async () => {
    const [id, paid] = [
      await make({ deposit_payment_link_id: 'plink_test3' }),
      await make({ deposit_payment_link_id: 'plink_test4', status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }),
    ]
    const closeLink = vi.fn(async () => {})
    await expect(remove(id, closeLink, 'Jo Exampl')).rejects.toThrow('The name does not match.')
    await expect(remove(paid, closeLink)).rejects.toThrow('A deposit was recorded')
    expect(closeLink).not.toHaveBeenCalled()
    expect([await exists(id), await exists(paid)]).toEqual([true, true])
  })

  it('RED: a payment that lands while the link is being switched off keeps everything', async () => {
    const id = await make({ deposit_payment_link_id: 'plink_test5' })
    await put(id)
    await expect(remove(id, vi.fn(async () => {
      await db.from('inquiries').update({ status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-20T10:00:00Z' }).eq('id', id)
    }))).rejects.toThrow('A deposit was recorded')
    expect(await exists(id)).toBe(true)
    expect(await filesOf(id)).toBe(2)
  })

  it('a file that is still there after the deletion goes with the nightly job', async () => {
    const id = await make()
    await remove(id)
    await put(id)
    expect((await sweepDeletedFiles(db)).files).toBeGreaterThanOrEqual(2)
    expect(await filesOf(id)).toBe(0)
  })

  it('what the card says before: the name, paid or not, no such inquiry', async () => {
    expect(await readDeleteCheck(db, await make())).toEqual({ name: 'Jo Example', paid: false, linkId: null, keepsImport: false, groups: [] })
    expect(await readDeleteCheck(db, randomUUID())).toBeNull()
  })
})

describe('the open payment pages of the link', () => {
  const stripe = (complete: string[], open: string[]) => {
    const expire = vi.fn(async (_id: string) => ({}))
    const list = ({ status }: { status: string }) => {
      const data = (status === 'open' ? open : complete).map(id => ({ id }))
      return Object.assign(Promise.resolve({ data }), { async *[Symbol.asyncIterator]() { yield* data } })
    }
    return { expire, client: { checkout: { sessions: { list, expire } } } as unknown as Stripe }
  }
  it('are closed', async () => {
    const { client, expire } = stripe([], ['cs_1', 'cs_2'])
    await closeLinkPages(client, 'plink_1')
    expect(expire.mock.calls).toEqual([['cs_1'], ['cs_2']])
  })
  it('RED: one that was paid stops the deletion', async () => {
    await expect(closeLinkPages(stripe(['cs_9'], ['cs_1']).client, 'plink_1')).rejects.toBeInstanceOf(LinkPaidError)
  })
  it('RED: so does one paid while the others were being closed', async () => {
    const complete: string[] = []
    const { client, expire } = stripe(complete, ['cs_1', 'cs_2'])
    expire.mockImplementationOnce(async () => { complete.push('cs_2'); return {} })
    await expect(closeLinkPages(client, 'plink_1')).rejects.toBeInstanceOf(LinkPaidError)
  })
})
