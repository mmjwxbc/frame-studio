import { useEffect, useRef, type ReactNode } from 'react'
import * as Slider from '@radix-ui/react-slider'
import { X, Plus, Check } from 'lucide-react'
import { aspect } from './model'

export function Dialog({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="fg-modal"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="fg-body">
        <header className="fg-row">
          <strong>{title}</strong>
          <button type="button" aria-label="关闭" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  valueText,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (n: number) => void
  valueText?: string
}) {
  return (
    <Slider.Root
      className="fg-range"
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => onChange(v)}
    >
      <Slider.Track className="fg-track">
        <Slider.Range className="fg-progress" />
      </Slider.Track>
      <Slider.Thumb className="fg-thumb" aria-label={label} aria-valuetext={valueText} />
    </Slider.Root>
  )
}

export function DurationPicker({
  value,
  options,
  onChange,
}: {
  value: number
  options: number[]
  onChange: (v: number) => void
}) {
  const marks =
    options.length > 3
      ? [options[0], options[Math.floor(options.length / 2)], options.at(-1)!]
      : options
  return (
    <div className="fg-field">
      <div className="fg-row">
        <b>视频时长</b>
        <strong>{value} 秒</strong>
      </div>
      {options.length > 1 && (
        <Range
          label="视频时长"
          value={options.indexOf(value)}
          valueText={value + ' 秒'}
          min={0}
          max={options.length - 1}
          onChange={(i) => onChange(options[i])}
        />
      )}
      <div className="fg-row fg-marks">
        {marks.map((v) => (
          <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}>
            {v} 秒
          </button>
        ))}
      </div>
    </div>
  )
}

type ChoiceProps = { value: string; options: string[]; onChange: (v: string) => void }
export function RatioPicker(props: ChoiceProps) {
  return <ChoicePicker {...props} label="画面比例" showAspect />
}
export function ChoicePicker({
  label,
  value,
  options,
  onChange,
  showAspect,
}: ChoiceProps & { label: string; showAspect?: boolean }) {
  return (
    <div className="fg-field">
      <b>{label}</b>
      <div className="fg-seg">
        {options.map((r) => (
          <button type="button" key={r} onClick={() => onChange(r)} aria-pressed={value === r}>
            {showAspect && (
              <span
                style={{ width: 14 * Math.min(1, aspect(r)), height: 14 / Math.max(1, aspect(r)) }}
              />
            )}
            {r}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PromptEditor({
  value,
  onChange,
  placeholder,
  chips = [],
  negative = false,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  chips?: string[]
  negative?: boolean
}) {
  const label = negative ? '负向提示词' : '提示词'
  return (
    <div className="fg-field">
      <div className="fg-row">
        <b>{label}</b>
        <small>{negative ? '可选' : value.length + ' 字'}</small>
      </div>
      <div className="fg-editor">
        <textarea
          aria-label={label}
          placeholder={placeholder}
          rows={negative ? 2 : 3}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {!!chips.length && (
          <div className="fg-chips">
            {chips.map((c) => {
              const has = value.split(/[，,。\n]/).some((x) => x.trim() === c)
              return (
                <button
                  type="button"
                  key={c}
                  aria-pressed={has}
                  onClick={() => {
                    const v = value.trimEnd()
                    if (has) {
                      const tokens = v.split(/([，,。\n])/)
                      const i = tokens.findIndex((x) => x.trim() === c)
                      if (i >= 0) tokens.splice(i > 0 && i === tokens.length - 1 ? i - 1 : i, 2)
                      onChange(tokens.join(''))
                    } else onChange(v + (v && !/[，,。\n]$/.test(v) ? '，' : '') + c)
                  }}
                >
                  {has ? <Check size={13} /> : <Plus size={13} />}
                  {c}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
