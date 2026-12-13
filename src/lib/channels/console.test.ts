import { describe, it, expect, vi } from 'vitest'
import { consoleAdapter, maskRecipient } from './console'
import { smsAdapter } from './sms'

describe('console channel', () => {
  it('prints instead of sending, with the number masked', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const r = await consoleAdapter.send({ to: '+48600100200', body: 'Which date?' })
    expect(r).toEqual({ externalId: null, threadKey: null })
    expect(log.mock.calls[0]![0]).toContain('***200')
    expect(log.mock.calls[0]![0]).not.toContain('600100')
    log.mockRestore()
  })
  it('masks short values completely', () => {
    expect(maskRecipient('12')).toBe('***')
  })
})

describe('sms channel stub', () => {
  it('red: refuses to send until FA-S.02', async () => {
    await expect(smsAdapter.send({ to: '+48600100200', body: 'x' })).rejects.toThrow('FA-S.02')
  })
})
