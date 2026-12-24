/** A file name that opens the file. */
export function FileName({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="min-h-11 cursor-pointer break-all text-left font-semibold underline underline-offset-2 lg:min-h-0">
      {name}
    </button>
  )
}
