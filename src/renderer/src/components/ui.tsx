import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'

type ButtonVariant = 'default' | 'primary' | 'outline' | 'danger'

export function Button({
  variant = 'default',
  icon: Icon,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; icon?: LucideIcon }): ReactNode {
  return (
    <button className={`btn ${variant} ${className}`} {...rest}>
      {Icon && <Icon size="1.1em" aria-hidden />}
      {children}
    </button>
  )
}

export function IconButton({
  icon: Icon,
  label,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }): ReactNode {
  return (
    <button className="btn icon-btn" aria-label={label} title={label} {...rest}>
      <Icon size="1.15em" aria-hidden />
    </button>
  )
}

export function Card({ title, icon: Icon, aside, children, className = '' }: {
  title?: ReactNode
  icon?: LucideIcon
  aside?: ReactNode
  children?: ReactNode
  className?: string
}): ReactNode {
  return (
    <section className={`card ${className}`}>
      {(title || aside) && (
        <div className="card-head">
          <h3>
            {Icon && <Icon size="1.05em" aria-hidden />}
            {title}
          </h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Tile({ icon: Icon, title, subtitle, value, accent, onClick }: {
  icon: LucideIcon
  title: string
  subtitle?: string
  value?: ReactNode
  accent?: boolean
  onClick?: () => void
}): ReactNode {
  const body = (
    <>
      <span className="tile-icon">
        <Icon size="1.3em" aria-hidden />
      </span>
      <span>
        <div className="tile-title">{title}</div>
        {subtitle && <div className="tile-sub">{subtitle}</div>}
      </span>
      {value !== undefined && <span className="tile-value">{value}</span>}
    </>
  )
  const cls = `tile ${accent ? 'accent' : ''}`
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  dot?: boolean
  title?: string
}

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: SegmentOption<T>[]
  value: T
  onChange: (v: T) => void
  label: string
}): ReactNode {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
          {o.dot && <span className="dot" aria-label="today" />}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label, disabled }: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}): ReactNode {
  return (
    <button
      className="toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

export function Slider({ value, min, max, step = 1, onChange, label }: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label: string
}): ReactNode {
  const fill = `${((value - min) / (max - min)) * 100}%`
  return (
    <input
      className="slider"
      type="range"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      style={{ '--fill': fill } as CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

export function ListRow({ icon: Icon, title, subtitle, aside, onClick }: {
  icon: LucideIcon
  title: ReactNode
  subtitle?: ReactNode
  aside?: ReactNode
  onClick?: () => void
}): ReactNode {
  return (
    <button className="list-row" onClick={onClick}>
      <span className="row-icon">
        <Icon size="1.1em" aria-hidden />
      </span>
      <span className="row-main">
        <div>{title}</div>
        {subtitle && <div className="small muted">{subtitle}</div>}
      </span>
      {aside}
      <ChevronRight className="chev" size="1.1em" aria-hidden />
    </button>
  )
}

export function Pill({ tone, children }: { tone?: 'good' | 'warn' | 'danger' | 'red'; children: ReactNode }): ReactNode {
  return <span className={`pill ${tone ?? ''}`}>{children}</span>
}

export function EmptyState({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }): ReactNode {
  return (
    <div className="empty">
      <PlaybookIllustration />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}

/** A line drawing of a coach's clipboard with a play drawn on it. */
function PlaybookIllustration(): ReactNode {
  return (
    <svg width="132" height="112" viewBox="0 0 132 112" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="30" y="14" width="72" height="92" rx="12" />
      <rect x="50" y="8" width="32" height="14" rx="6" fill="var(--card-solid)" />
      <circle cx="50" cy="44" r="6" />
      <circle cx="66" cy="44" r="6" />
      <circle cx="82" cy="44" r="6" />
      <path d="M46 80 l8 8 M54 80 l-8 8" />
      <path d="M76 78 l8 8 M84 78 l-8 8" />
      <g className="accent">
        <path d="M50 76 C 48 64, 58 58, 66 56" strokeDasharray="3 5" />
        <path d="M80 74 C 86 64, 94 58, 96 50" strokeDasharray="3 5" />
        <path d="M92 52 l4 -2 l1 5" />
      </g>
      <path d="M14 30 l6 3 M12 44 h7 M112 34 l6 -3 M114 48 h7" opacity="0.5" />
    </svg>
  )
}
