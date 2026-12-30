'use client'

import { Combobox } from '@base-ui/react/combobox'
import { Select } from '@base-ui/react/select'
import { Check, ChevronDown, X } from 'lucide-react'
import {
  Children,
  Fragment,
  isValidElement,
  useContext,
  useState,
  type OptionHTMLAttributes,
  type ReactNode,
} from 'react'

import { FieldLabelContext, fieldClass } from '@/components/ui'
import { matchesSearch } from '@/lib/search'

type Option = { value: string; label: string; disabled: boolean; remote: boolean }

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((part) =>
      isValidElement<{ children?: ReactNode }>(part)
        ? textOf(part.props.children)
        : typeof part === 'string' || typeof part === 'number'
          ? String(part)
          : '',
    )
    .join('')

/** Reads `<option>` children as data, so call sites keep the markup of a native select. */
function readOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<OptionHTMLAttributes<HTMLOptionElement>>(child)) return []
    if (child.type === Fragment) return readOptions(child.props.children)
    if (child.type !== 'option') return []
    const label = textOf(child.props.children)
    return [
      {
        value: String(child.props.value ?? label),
        label,
        disabled: Boolean(child.props.disabled),
        remote:
          (child.props as OptionHTMLAttributes<HTMLOptionElement> & { 'data-remote'?: string })[
            'data-remote'
          ] === 'true',
      },
    ]
  })
}

/** `Modal` lives in the browser's top layer, so its popups must be rendered inside that dialog. */
function usePopupContainer() {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const anchorRef = (element: HTMLElement | null) => {
    if (element) setContainer(element.closest('dialog') ?? document.body)
  }
  return { container, anchorRef }
}

export const popupClass =
  'max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) overflow-hidden rounded-md border border-line bg-surface text-ink shadow-[0_12px_32px_rgb(17_24_39/0.18)] outline-hidden transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0'

const listClass =
  'max-h-[min(20rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-hidden'

const itemClass =
  'flex min-h-11 cursor-default items-center gap-2 rounded-sm px-3 py-2 text-base text-ink outline-hidden select-none data-disabled:opacity-50 data-highlighted:bg-brand-50 data-highlighted:text-brand-700 data-selected:font-semibold md:min-h-9 md:text-sm'

type DropdownProps = {
  value: string | number
  onValueChange: (value: string) => void
  /** `<option>` elements; an empty value is a normal choice, such as "Tất cả". */
  children: ReactNode
  id?: string
  name?: string
  required?: boolean
  disabled?: boolean
  className?: string
  'aria-label'?: string
  'data-testid'?: string
}

/**
 * The one dropdown of the app: shadcn's Select (Base UI flavour) with the look of our fields.
 *
 * Base UI adds a hidden input after the control. The `contents` wrapper keeps the control the last
 * child of its label; otherwise `space-y-*` puts a margin under it and filter rows misalign.
 */
export function CustomDropdown({
  value,
  onValueChange,
  children,
  id,
  name,
  required,
  disabled,
  className = '',
  'aria-label': ariaLabel,
  'data-testid': testId,
}: DropdownProps) {
  const fieldLabel = useContext(FieldLabelContext)
  const { container, anchorRef } = usePopupContainer()
  const options = readOptions(children)

  return (
    <div className="contents">
      <Select.Root
        items={options}
        value={String(value)}
        onValueChange={(next) => onValueChange(next ?? '')}
        name={name}
        required={required}
        disabled={disabled}
      >
        <Select.Trigger
          ref={anchorRef}
          id={id}
          aria-label={ariaLabel ?? fieldLabel}
          data-testid={testId}
          data-value={String(value)}
          className={`${fieldClass} flex cursor-pointer items-center justify-between gap-2 text-left hover:border-brand-300 active:transform-none! disabled:cursor-not-allowed data-popup-open:border-brand-500 ${className}`}
        >
          <Select.Value className="min-w-0 truncate" />
          <Select.Icon className="shrink-0 text-muted transition-transform data-popup-open:rotate-180">
            <ChevronDown size={16} aria-hidden="true" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal container={container}>
          <Select.Positioner
            className="z-50 outline-hidden"
            sideOffset={4}
            positionMethod="fixed"
            alignItemWithTrigger={false}
          >
            <Select.Popup className={popupClass}>
              <Select.List className={listClass}>
                {options.map((option) => (
                  <Select.Item
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                    data-value={option.value}
                    className={itemClass}
                  >
                    <Select.ItemText className="min-w-0 flex-1">{option.label}</Select.ItemText>
                    {option.remote ? (
                      <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                        Vùng sâu, vùng xa
                      </span>
                    ) : null}
                    <Select.ItemIndicator className="shrink-0 text-brand-700">
                      <Check size={16} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  )
}

/**
 * Dropdown for long lists: type to search (accents optional), then pick. The option with an empty
 * value becomes the placeholder, and "Bỏ chọn" returns to it.
 */
export function SearchableDropdown({
  value,
  onValueChange,
  children,
  id,
  name,
  required,
  disabled,
  className = '',
  'aria-label': ariaLabel,
  'data-testid': testId,
}: DropdownProps) {
  const fieldLabel = useContext(FieldLabelContext)
  const { container, anchorRef } = usePopupContainer()
  const all = readOptions(children)
  const placeholder = all.find((option) => option.value === '')?.label
  const options = all.filter((option) => option.value !== '')
  const selected = options.find((option) => option.value === String(value)) ?? null
  const label = ariaLabel ?? fieldLabel

  return (
    <div className="contents">
      <Combobox.Root
        items={options}
        value={selected}
        onValueChange={(next) => {
          // Without an empty option there is nothing to clear to: keep the current choice.
          if (next) onValueChange(next.value)
          else if (placeholder !== undefined) onValueChange('')
        }}
        isItemEqualToValue={(item, current) => item.value === current.value}
        filter={(item, query) => matchesSearch(item.label, query)}
        name={name}
        required={required}
        disabled={disabled}
        autoHighlight
      >
        <Combobox.InputGroup
          ref={anchorRef}
          className={`relative flex w-full min-w-0 items-center ${className}`}
        >
          <Combobox.Input
            id={id}
            aria-label={label}
            data-testid={testId}
            data-value={String(value)}
            placeholder={placeholder ?? 'Gõ để tìm'}
            onFocus={(event) => event.currentTarget.select()}
            className={`${fieldClass} truncate placeholder:text-muted ${selected && placeholder !== undefined ? 'pr-20' : 'pr-11'}`}
          />
          <div className="absolute inset-y-0 right-0 flex items-center text-muted">
            {selected && placeholder !== undefined ? (
              <Combobox.Clear
                aria-label="Bỏ chọn"
                className="flex h-11 w-9 items-center justify-center hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </Combobox.Clear>
            ) : null}
            <Combobox.Trigger
              aria-label="Mở danh sách"
              className="flex h-11 w-10 items-center justify-center hover:text-ink"
            >
              <ChevronDown size={16} aria-hidden="true" />
            </Combobox.Trigger>
          </div>
        </Combobox.InputGroup>
        <Combobox.Portal container={container}>
          <Combobox.Positioner
            className="z-50 outline-hidden"
            sideOffset={4}
            positionMethod="fixed"
          >
            <Combobox.Popup className={popupClass}>
              <Combobox.Empty className="text-sm text-muted not-empty:px-4 not-empty:py-3">
                Không tìm thấy kết quả phù hợp.
              </Combobox.Empty>
              <Combobox.List className={`${listClass} data-empty:p-0`}>
                {(option: Option) => (
                  <Combobox.Item
                    key={option.value}
                    value={option}
                    disabled={option.disabled}
                    data-value={option.value}
                    className={itemClass}
                  >
                    <span className="min-w-0 flex-1">{option.label}</span>
                    <Combobox.ItemIndicator className="shrink-0 text-brand-700">
                      <Check size={16} aria-hidden="true" />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  )
}
