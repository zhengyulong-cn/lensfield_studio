export default function TradeTags({ tags }: { tags: string[] }) {
  if (!tags.length) return <span className="text-xs text-slate-400">—</span>
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800"
        >
          {tag}
        </span>
      ))}
    </span>
  )
}
