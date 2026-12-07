interface DemoBadgeProps {
  label?: string
}

export function DemoBadge({ label = 'DEMO DATA' }: DemoBadgeProps) {
  return (
    <span className="demo-badge" title="Displaying fictional sample demonstration data">
      {label}
    </span>
  )
}
