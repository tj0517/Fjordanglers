export function EmptySection({ title }: { title: string }) {
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">{title}</h1>
      <p className="mt-6 text-sm f-body text-foreground/45">Nothing here yet.</p>
    </div>
  )
}
