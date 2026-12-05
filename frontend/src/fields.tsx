/** The form fields (R-FORM-6, 7): Field, Select, SearchSelect and Checkbox. */

import { Command } from 'cmdk'
import { Check, ChevronDown } from 'lucide-react'
import { Checkbox as RadixCheckbox, Select as RadixSelect } from 'radix-ui'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cx, plural } from './lib'

/** A field with its visible label, required mark and error message (R-FORM-6, 7). */
export function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string
  label: string
  required?: boolean
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className={cx('field', error && 'field-invalid')}>
      <label htmlFor={id} className="field-label">
        {label}
        {required && (
          <>
            <span className="field-required" aria-hidden="true">
              {' '}
              *
            </span>
            <span className="sr-only"> (required)</span>
          </>
        )}
      </label>
      {children}
      {hint && !error && <p className="field-hint">{hint}</p>}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  )
}

/** aria attributes for an input inside a Field. */
export const fieldAria = (id: string, error?: string, required?: boolean) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? `${id}-error` : undefined,
  'aria-required': required || undefined,
})

export interface Option {
  value: string
  label: string
}

/** A short list to choose from (Radix Select). */
export function Select({
  id,
  value,
  onChange,
  options,
  error,
  required,
  name,
  triggerRef,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  options: Option[]
  error?: string
  required?: boolean
  name?: string
  /** For the form library, to focus the field when it has an error. */
  triggerRef?: (element: HTMLButtonElement | null) => void
}) {
  // The list opens inside the side panel it belongs to, not at the end of the page.
  const [dialog, setDialog] = useState<HTMLElement | null>(null)
  const setTrigger = useCallback(
    (element: HTMLButtonElement | null) => {
      setDialog(element?.closest<HTMLElement>('[role="dialog"]') ?? null)
      triggerRef?.(element)
    },
    [triggerRef],
  )
  return (
    <RadixSelect.Root value={value} onValueChange={onChange} name={name}>
      <RadixSelect.Trigger
        ref={setTrigger}
        className="input select-trigger"
        {...fieldAria(id, error, required)}
      >
        <RadixSelect.Value />
        <RadixSelect.Icon>
          <ChevronDown aria-hidden="true" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal container={dialog}>
        <RadixSelect.Content className="select-content" position="popper" sideOffset={4}>
          <RadixSelect.Viewport>
            {options.map((option) => (
              <RadixSelect.Item key={option.value} value={option.value} className="select-item">
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className="select-check">
                  <Check aria-hidden="true" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  )
}

export interface SearchOption extends Option {
  hint?: string | null
  /** Options in a group are listed first, under its heading. */
  group?: string
}

const SHOWN = 50

/**
 * A searchable list (cmdk), opened in place below its button. Lists the first 50 matches.
 * `none` adds a first choice that clears the field.
 */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  none,
  error,
  label,
  buttonRef: outerRef,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  options: SearchOption[]
  placeholder: string
  none: string
  error?: string
  label: string
  /** For the form library, to focus the field when it has an error. */
  buttonRef?: (element: HTMLButtonElement | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const selected = options.find((o) => o.value === value)
  const q = query.trim().toLowerCase()
  const matches = q
    ? options.filter(
        (o) => o.label.toLowerCase().includes(q) || (o.hint ?? '').toLowerCase().includes(q),
      )
    : options
  const shown = matches.slice(0, SHOWN)
  const groups = [...new Set(shown.map((o) => o.group ?? ''))]

  const close = (focus = true) => {
    setOpen(false)
    setQuery('')
    if (focus) buttonRef.current?.focus()
  }
  const choose = (next: string) => {
    onChange(next)
    close()
  }

  // Move focus into the search box when the popup opens.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  return (
    <div
      className="search-select"
      ref={boxRef}
      onBlur={(e) => {
        if (open && !boxRef.current?.contains(e.relatedTarget as Node)) close(false)
      }}
    >
      <button
        ref={(element) => {
          buttonRef.current = element
          outerRef?.(element)
        }}
        type="button"
        className={cx('input select-trigger', !selected && 'select-placeholder')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        {...fieldAria(id, error)}
      >
        <span className="select-value">{selected ? selected.label : placeholder}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <Command
          className="search-select-box"
          shouldFilter={false}
          label={label}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              close()
            }
          }}
        >
          <Command.Input
            ref={inputRef}
            className="input search-select-input"
            value={query}
            onValueChange={setQuery}
            placeholder="Type to search"
          />
          <Command.List className="search-select-list">
            <Command.Empty className="search-select-empty">No matches</Command.Empty>
            {!q && (
              <Command.Item
                value="__none"
                onSelect={() => choose('')}
                className="search-select-item muted"
              >
                {none}
              </Command.Item>
            )}
            {groups.map((group) => (
              <Command.Group
                key={group || 'all'}
                heading={group || undefined}
                className="search-select-group"
              >
                {shown
                  .filter((o) => (o.group ?? '') === group)
                  .map((o) => (
                    <Command.Item
                      key={o.value}
                      value={o.value}
                      onSelect={() => choose(o.value)}
                      className="search-select-item"
                    >
                      <span>{o.label}</span>
                      {o.hint && <span className="search-select-hint">{o.hint}</span>}
                      {o.value === value && (
                        <Check aria-hidden="true" className="search-select-check" />
                      )}
                    </Command.Item>
                  ))}
              </Command.Group>
            ))}
            {matches.length > SHOWN && (
              <p className="search-select-more">
                Keep typing to narrow {plural(matches.length - SHOWN, 'more match', 'more matches')}
              </p>
            )}
          </Command.List>
        </Command>
      )}
    </div>
  )
}

export function Checkbox({
  id,
  checked,
  onChange,
  label,
  disabled,
}: {
  id?: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <RadixCheckbox.Root
      id={id}
      className="checkbox"
      checked={checked}
      onCheckedChange={(next) => onChange(next === true)}
      aria-label={label}
      disabled={disabled}
    >
      <RadixCheckbox.Indicator className="checkbox-indicator">
        <Check aria-hidden="true" />
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  )
}
