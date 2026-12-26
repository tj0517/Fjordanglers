'use client'

/**
 * What this person has just read (FA-A.43). Marking a card as read does not draw the screens again, so the
 * list learns it from here: its dot goes out at once, and the server says the same the next time it is asked.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type Marks = Readonly<Record<string, string>>
interface ReadMarks { marks: Marks; mark: (inquiryId: string, seenThrough: string | null) => void }

const ReadMarksContext = createContext<ReadMarks>({ marks: {}, mark: () => {} })

export function ReadMarksProvider({ children }: { children: ReactNode }) {
  const [marks, setMarks] = useState<Marks>({})
  const mark = useCallback((inquiryId: string, seenThrough: string | null) => setMarks((before) => {
    const next = { ...before }
    if (seenThrough == null) delete next[inquiryId]
    else next[inquiryId] = seenThrough
    return next
  }), [])
  return <ReadMarksContext value={useMemo(() => ({ marks, mark }), [marks, mark])}>{children}</ReadMarksContext>
}

export const useMarkRead = () => useContext(ReadMarksContext).mark

/** The same rows, with those opened meanwhile no longer unread. */
export function useReadMarks<Row extends { id: string; unread: boolean; newsAt: string }>(rows: Row[]): Row[] {
  const { marks } = useContext(ReadMarksContext)
  return useMemo(() => rows.map(row =>
    (row.unread && marks[row.id] != null && Date.parse(row.newsAt) <= Date.parse(marks[row.id]) ? { ...row, unread: false } : row)), [rows, marks])
}
