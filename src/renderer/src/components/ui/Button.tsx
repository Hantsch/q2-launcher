import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cn } from '../../lib/cn'
import { selectedTint } from './selection'

type ButtonVariant = 'primary' | 'neutral' | 'ghost' | 'danger' | 'link' | 'selected'
type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-flame-500 text-flame-ink border-flame-300 hover:bg-flame-400 active:translate-y-px shadow-edge',
  neutral: 'bg-raised text-ink border-line-strong hover:bg-hover active:bg-active',
  ghost: 'bg-transparent text-ink-dim border-transparent hover:bg-hover hover:text-ink',
  danger: 'bg-transparent text-danger border-danger/40 hover:bg-danger/10',
  link: 'bg-transparent text-flame-300 border-transparent hover:text-flame-200 hover:underline px-0',
  selected: `${selectedTint} border-transparent`,
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  // Matches `.btn-play`'s 3.25rem height, for controls that sit in a row with a PlayButton.
  lg: 'h-13 px-5 text-sm gap-2',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: ReactNode
  trailingIcon?: ReactNode
  fullWidth?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'neutral',
  size = 'md',
  icon,
  trailingIcon,
  fullWidth,
  className,
  children,
  type = 'button',
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-sm border font-medium whitespace-nowrap',
        'transition-[background-color,color,border-color,transform] duration-[--dur-fast] ease-[--ease-out-quart]',
        'disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {trailingIcon}
    </button>
  )
}

const ICON_SIZES: Record<ButtonSize, string> = {
  sm: 'size-7',
  md: 'size-9',
  lg: 'size-13',
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: these buttons have no visible text. */
  label: string
  variant?: ButtonVariant
  size?: ButtonSize
  /** The key bound to this action: `label` is its tooltip text, `aria` its `aria-keyshortcuts` value. */
  shortcut?: { label: string; aria: string }
  /** React 19 accepts `ref` as a plain prop on function components (no `forwardRef` needed) - kept
   * explicit here since `ButtonHTMLAttributes` doesn't itself declare it. `DemoRow.tsx`'s row-level
   * quick favourite button uses it for its own ArrowRight/ArrowLeft focus movement. */
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  shortcut,
  className,
  children,
  type = 'button',
  ref,
  ...rest
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut.label})` : label}
      aria-keyshortcuts={shortcut?.aria}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-sm border',
        'transition-colors duration-[--dur-fast] ease-[--ease-out-quart]',
        'disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant],
        ICON_SIZES[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

export type PlayButtonVariant = 'flame' | 'neutral' | 'danger'

export interface PlayButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: PlayButtonVariant
  icon?: ReactNode
}

/**
 * The single loudest control in the launcher. Shape and weight stay identical
 * across play / install / update / repair so the button never moves or resizes
 * as an installation's state changes - only its colour and label do.
 */
export function PlayButton({
  tone = 'flame',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: PlayButtonProps) {
  return (
    <button
      type={type}
      data-variant={tone === 'flame' ? undefined : tone}
      className={cn('btn-play no-drag', className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}
