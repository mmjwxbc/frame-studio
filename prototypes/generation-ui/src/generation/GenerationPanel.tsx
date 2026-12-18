import { useState, type Dispatch, type SetStateAction, type ReactNode } from 'react'
import { Braces, SlidersHorizontal } from 'lucide-react'
import {
  activeResolution,
  activeTime,
  activeRatio,
  ratios,
  validateDraft,
  selectInputs,
  type Asset,
  type Draft,
  type Preset,
  type GenerationInputs,
} from './model'
import { ImageSlots, AudioInput } from './media'
import { DurationPicker, ChoicePicker, RatioPicker, PromptEditor } from './controls'
import './generation.css'

export type PanelProps = {
  preset: Preset
  value: Draft
  onChange: Dispatch<SetStateAction<Draft>>
  onSubmit: (data: GenerationInputs) => void
  library?: Asset[]
  settings?: ReactNode
  busy?: boolean
  submitLabel?: string
}
export function GenerationPanel({
  preset: p,
  value: d,
  onChange,
  library = [],
  onSubmit,
  settings,
  busy,
  submitLabel = '查看参数',
}: PanelProps) {
  const [pending, setPending] = useState(false)
  const change = (patch: Partial<Draft>) => onChange((v) => ({ ...v, ...patch }))
  const ratio = activeRatio(p, d),
    seconds = activeTime(p, d),
    resolution = activeResolution(p, d)
  const issue = validateDraft(p, d)
  return (
    <div className="fg-ui">
      <div className="fg-panel">
        <section className="fg-surface">
          <header className="fg-row">
            <h2>{p.name}</h2>
            <small>
              {p.slots.length
                ? '已选 ' +
                  p.slots.filter((s) => d.frames[s.key]).length +
                  ' / ' +
                  p.slots.length +
                  ' 张'
                : '文字输入'}
            </small>
          </header>
          {!!p.slots.length && (
            <ImageSlots
              key={p.id}
              slots={p.slots}
              draft={d}
              setDraft={onChange}
              library={library}
              ratio={ratio}
              seconds={seconds}
              onBusy={setPending}
            />
          )}
          {p.audio && (
            <AudioInput
              value={d.audio}
              required={p.audio === 'required'}
              onChange={(audio) => change({ audio })}
            />
          )}
          <PromptEditor
            value={d.prompt}
            placeholder={p.hint}
            onChange={(prompt) => change({ prompt })}
            chips={p.chips ?? ['慢速推进', '轻微环绕', '柔光流动']}
          />
          {p.negative && (
            <PromptEditor
              negative
              placeholder="不希望出现的内容（可选）"
              value={d.negative}
              onChange={(negative) => change({ negative })}
            />
          )}
        </section>
        <aside className="fg-surface fg-settings">
          <h3>
            <SlidersHorizontal size={17} />
            生成设置
          </h3>
          {p.durations?.length && seconds !== undefined ? (
            <DurationPicker
              value={seconds}
              options={p.durations}
              onChange={(v) => change({ seconds: v })}
            />
          ) : null}
          <RatioPicker
            options={p.ratios?.length ? p.ratios : ratios}
            value={ratio}
            onChange={(v) => change({ ratio: v })}
          />
          {resolution && p.resolutions && (
            <ChoicePicker
              label="分辨率"
              options={p.resolutions}
              value={resolution}
              onChange={(v) => change({ resolution: v })}
            />
          )}
          {settings}
          <div className="fg-bottom">
            <small role="status">
              {pending
                ? '正在读取图片'
                : issue ||
                  [seconds ? seconds + ' 秒' : '静态图片', ratio, resolution]
                    .filter(Boolean)
                    .join(' · ')}
            </small>
            <button
              type="button"
              className="fg-primary"
              disabled={!!(pending || issue || busy)}
              onClick={() => onSubmit(selectInputs(p, d))}
            >
              <Braces size={17} />
              {submitLabel}
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}
