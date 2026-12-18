import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Clapperboard,
  Images,
  GalleryHorizontalEnd,
  Image,
  Layers,
  Type,
  Aperture,
  Music2,
} from 'lucide-react'
import {
  GenerationPanel,
  AssetGrid,
  Dialog,
  presets,
  initialDraft,
  type Draft,
  type Asset,
  type GenerationInputs,
} from './generation'
import sheet from './products.webp'
import './showcase.css'

const icons = [GalleryHorizontalEnd, Image, Layers, Type, Aperture, Music2]
const sample = async (): Promise<Asset[]> => {
  const im = document.createElement('img')
  im.src = sheet
  await im.decode()
  const names = [
    '暮光香氛 · 全景',
    '暮光香氛 · 细节',
    '山野咖啡',
    '山野咖啡 · 细节',
    '蓝色耳机',
    '远行背包',
  ]
  return [1, 1, 0, 0, 2, 3].map((n, i) => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 512
    const w = im.width / 2,
      h = im.height / 2,
      mag = i === 1 || i === 3 ? 1.78 : 1
    c.getContext('2d')!.drawImage(
      im,
      (n % 2) * w + w * (1 - 1 / mag) * 0.5,
      Math.floor(n / 2) * h + h * (1 - 1 / mag) * 0.64,
      w / mag,
      h / mag,
      0,
      0,
      512,
      512,
    )
    return { id: 'sample-' + i, name: names[i], source: c.toDataURL('image/jpeg', 0.93) }
  })
}
function App() {
  const [idx, setIndex] = useState(0)
  const [draft, setDraft] = useState<Draft>({
    ...initialDraft(),
    prompt: '镜头从薰衣草旁缓缓推近，玻璃瓶身折射出柔和的紫色光晕，最后停在瓶身细节上。',
    negative: '瓶身变形、镜头抖动、闪烁、文字、水印',
  })
  const [library, setLibrary] = useState<Asset[]>([])
  const [selected, select] = useState<Asset>()
  const [expanded, expand] = useState(false)
  const [result, preview] = useState<GenerationInputs>()
  const preset = presets[idx]
  useEffect(() => {
    let live = true
    void sample().then((a) => {
      if (!live) return
      setLibrary(a)
      setDraft((d) => ({
        ...d,
        frames: {
          first: { asset: a[0] },
          last: { asset: a[1] },
          ref1: { asset: a[2] },
          ref2: { asset: a[4] },
          ...d.frames,
        },
      }))
    })
    return () => {
      live = false
    }
  }, [])
  return (
    <div className="frame-demo fg-ui">
      <header className="demo-top">
        <span>
          <Clapperboard size={20} />
        </span>
        <b>Frame Studio</b>
        <i>/</i> 创作面板 <small>本地预览</small>
      </header>
      <main>
        <aside className="demo-side">
          <h3>生成方式</h3>
          <nav>
            {presets.map((p, i) => {
              const Icon = icons[i]
              return (
                <button type="button" key={p.id} aria-pressed={idx === i} onClick={() => setIndex(i)}>
                  <Icon size={16} />
                  {p.name}
                </button>
              )
            })}
          </nav>
          {!!preset.slots.length && (
            <div className="demo-assets">
              <h3>团队素材</h3>
              <AssetGrid assets={library} onPick={select} />
              <small>拖入画面，或点击选用</small>
            </div>
          )}
          {!!preset.slots.length && (
            <button className="demo-mobile" onClick={() => expand(true)}>
              <Images size={15} />
              团队素材
            </button>
          )}
        </aside>
        <GenerationPanel
          preset={preset}
          value={draft}
          onChange={setDraft}
          library={library}
          onSubmit={preview}
        />
      </main>
      {expanded && (
        <Dialog title="团队素材" close={() => expand(false)}>
          <AssetGrid
            assets={library}
            onPick={(a) => {
              expand(false)
              select(a)
            }}
          />
        </Dialog>
      )}
      {selected && (
        <Dialog title={'放入哪个画面 · ' + selected.name} close={() => select(undefined)}>
          <div className="fg-seg">
            {preset.slots.map((s) => (
              <button
                type="button"
                key={s.key}
                onClick={() => {
                  setDraft((d) => ({ ...d, frames: { ...d.frames, [s.key]: { asset: selected } } }))
                  select(undefined)
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {result && (
        <Dialog title={preset.name + ' · 当前参数'} close={() => preview(undefined)}>
          <small>仅显示当前模式用到的字段。演示不会上传文件或提交生成任务。</small>
          <pre>
            {JSON.stringify(
              result,
              (k, v) => (k === 'source' ? undefined : v instanceof File ? v.name : v),
              2,
            )}
          </pre>
          <button type="button" className="fg-primary" onClick={() => preview(undefined)}>
            继续编辑
          </button>
        </Dialog>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
