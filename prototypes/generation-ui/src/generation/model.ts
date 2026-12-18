export type Asset = { id: string; name: string; source: File | string }
export type Rect = { x: number; y: number; width: number; height: number }
export type Frame = { asset: Asset; crop?: { percent: Rect; aspect: string } }
export type Slot = { key: string; label: string; optional?: boolean }
export type Preset = {
  id: string
  name: string
  hint: string
  slots: Slot[]
  // A duration list enables video controls. Omitting it gives an image panel.
  durations?: number[]
  resolutions?: string[]
  negative?: boolean
  audio?: 'optional' | 'required'
  ratios?: string[]
  chips?: string[]
}
export type Draft = {
  frames: Record<string, Frame | undefined>
  prompt: string
  negative: string
  ratio: string
  resolution?: string
  seconds: number
  audio?: File
}
export const initialDraft = (): Draft => ({
  frames: {},
  prompt: '',
  negative: '',
  ratio: '1:1',
  seconds: 10,
})
export const ratios = ['16:9', '9:16', '1:1']
export const aspect = (ratio: string) => {
  const [w, h] = ratio.split(':').map(Number)
  return w / h
}
const first = { key: 'first', label: '首帧' }
const last = { key: 'last', label: '尾帧' }
const refs = [1, 2, 3].map((i) => ({ key: 'ref' + i, label: '参考图 ' + i, optional: i === 3 }))
const video = {
  resolutions: ['720P', '480P'],
  durations: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  negative: true,
}
export const presets: Preset[] = [
  {
    ...video,
    id: 'frames',
    name: '首尾帧生视频',
    hint: '描述从首帧到尾帧的变化、光线与运镜',
    slots: [first, last],
  },
  { ...video, id: 'image', name: '首帧生视频', hint: '描述主体与镜头的运动', slots: [first] },
  { ...video, id: 'refs', name: '多图参考', hint: '描述参考图之间的关系和画面风格', slots: refs },
  { ...video, id: 'text', name: '文生视频', hint: '描述画面、主体、环境和镜头运动', slots: [] },
  {
    id: 'still',
    name: '文生图',
    hint: '描述画面、主体、风格和光线',
    slots: [],
    negative: true,
    chips: ['柔和侧光', '胶片颗粒', '极简构图'],
  },
  {
    ...video,
    id: 'sound',
    name: '图片与音频',
    hint: '描述画面如何跟随声音变化',
    slots: [first],
    audio: 'required',
    durations: [5, 10, 15],
    negative: false,
  },
]
export function activeRatio(p: Preset, d: Draft) {
  const choices = p.ratios?.length ? p.ratios : ratios
  return choices.includes(d.ratio) ? d.ratio : choices[0]
}
export function activeResolution(p: Preset, d: Draft) {
  return d.resolution && p.resolutions?.includes(d.resolution) ? d.resolution : p.resolutions?.[0]
}
export function activeTime(p: Preset, d: Draft) {
  return p.durations?.reduce(
    (a, b) => (Math.abs(b - d.seconds) < Math.abs(a - d.seconds) ? b : a),
    p.durations[0],
  )
}
export function activeFrame(f: Frame | undefined, ratio: string) {
  if (!f) return undefined
  return f.crop?.aspect === ratio ? f : { asset: f.asset }
}
export function validateDraft(p: Preset, d: Draft): string | undefined {
  const missing = p.slots.filter((s) => !s.optional && !d.frames[s.key])
  if (missing.length) return '请添加' + missing.map((s) => s.label).join('、')
  if (p.audio === 'required' && !d.audio) return '请添加音频'
  if (!d.prompt.trim()) return '请填写提示词'
}
// The parent owns the draft. Only return inputs used by the active panel.
export function selectInputs(p: Preset, d: Draft) {
  const ratio = activeRatio(p, d)
  const seconds = activeTime(p, d)
  const resolution = activeResolution(p, d)
  const images = p.slots.flatMap(({ key }) => {
    const f = activeFrame(d.frames[key], ratio)
    return f ? [{ key, asset: f.asset, ...(f.crop ? { cropPercent: f.crop.percent } : {}) }] : []
  })
  return {
    preset: p.id,
    prompt: d.prompt.trim(),
    ratio,
    ...(p.negative && d.negative.trim() ? { negative: d.negative.trim() } : {}),
    ...(images.length ? { images } : {}),
    ...(seconds !== undefined ? { seconds } : {}),
    ...(resolution ? { resolution } : {}),
    ...(p.audio && d.audio ? { audio: d.audio } : {}),
  }
}
export type GenerationInputs = ReturnType<typeof selectInputs>
