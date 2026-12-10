export default function BrandLoader({
  label,
  compact = false,
  mini = false,
  inverse = false,
  className = '',
}) {
  const classes = [
    'brand-loader',
    compact ? 'brand-loader-compact' : '',
    mini ? 'brand-loader-mini' : '',
    inverse ? 'brand-loader-inverse' : '',
    className,
  ].filter(Boolean).join(' ')

  return (
    <div className={classes} role="status" aria-live="polite" aria-busy="true">
      <span className="brand-loader-orbit" aria-hidden="true">
        <img src="/ico.png" alt="" />
      </span>
      <span className="brand-loader-label">{label}</span>
    </div>
  )
}
