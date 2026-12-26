/** Rules of the fast panel (FA-A.43) that a screen or an action added later could break without anyone noticing. */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(__dirname, '..')
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name) && !name.startsWith('tests/'))
  .map(name => ({ name, text: readFileSync(path.join(SRC, name), 'utf8') }))
const using = (what: RegExp) => files.filter(({ text }) => what.test(text)).map(({ name }) => name)
const actions = files.filter(({ name }) => name.startsWith('actions/'))

describe('the rules', () => {
  it('every link goes through the panel\'s own Link, so that a click answers at once', () => {
    expect(using(/from 'next\/link'/)).toEqual(['components/ui/link.tsx'])
  })

  it('every change is announced through dataChanged(), so that no copy from before it is shown', () => {
    expect(using(/from 'next\/cache'/)).toEqual(['lib/data-changed.ts'])
  })

  it('the functions run in Paris, beside the database (eu-west-3)', () => {
    expect(JSON.parse(readFileSync(path.join(SRC, '../vercel.json'), 'utf8'))).toMatchObject({ regions: ['cdg1'] })
  })

  it('an action file that announces nothing is here on purpose', () => {
    // `auth` drops the copies itself; `photos` only puts files up, and the save that uses one announces it;
    // the others save through lib/cms/panel-writer.ts or lib/save-fact.ts, which announce every change.
    const silent = actions.filter(({ text }) => !/dataChanged\(/.test(text)).map(({ name }) => path.basename(name, '.ts'))
    expect(silent.sort()).toEqual(['auth', 'blog', 'guide-profile', 'locations', 'pages', 'photos', 'reviews'])
  })

  it('every action file is known to every page (components/every-action.tsx)', () => {
    const known = readFileSync(path.join(SRC, 'components/every-action.tsx'), 'utf8')
    const missing = actions.map(({ name }) => path.basename(name, '.ts')).filter(name => !known.includes(`from '@/actions/${name}'`))
    expect(missing).toEqual([])
  })
})
