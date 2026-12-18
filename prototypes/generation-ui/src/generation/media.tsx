import { useEffect, useState, useRef, type Dispatch, type SetStateAction } from 'react'
import { useDropzone } from 'react-dropzone'
import Cropper from 'react-easy-crop'
import { ArrowLeftRight, Crop, Images, ImagePlus, Music2, Upload, X } from 'lucide-react'
import {
  type Asset,
  type Frame,
  type Rect,
  type Draft,
  type Slot,
  aspect,
  activeFrame,
} from './model'
import { Dialog, Range } from './controls'

type SetDraft = Dispatch<SetStateAction<Draft>>
function useSource(src?: File | string) {
  const [local, setLocal] = useState<{ file: File; url: string }>()
  useEffect(() => {
    if (!src || typeof src === 'string') {
      setLocal(undefined)
      return
    }
    const url = URL.createObjectURL(src)
    setLocal({ file: src, url })
    return () => URL.revokeObjectURL(url)
  }, [src])
  return typeof src === 'string' ? src : local && local.file === src ? local.url : undefined
}

function Preview({ frame, ratio }: { frame: Frame; ratio: string }) {
  const src = useSource(frame.asset.source)
  const crop = frame.crop?.percent
  return (
    <span
      className="fg-viewport"
      style={{ aspectRatio: aspect(ratio), width: 'min(100%, ' + aspect(ratio) * 100 + 'cqh)' }}
    >
      <img
        alt={frame.asset.name}
        draggable={false}
        src={src}
        style={
          crop
            ? {
                position: 'absolute',
                width: 10000 / crop.width + '%',
                height: 10000 / crop.height + '%',
                top: (-100 * crop.y) / crop.height + '%',
                left: (-100 * crop.x) / crop.width + '%',
                objectFit: 'fill',
              }
            : undefined
        }
      />
    </span>
  )
}

export function CropDialog({
  frame,
  label,
  ratio,
  save,
  close,
}: {
  frame: Frame
  label: string
  ratio: string
  save: (rect: Rect) => void
  close: () => void
}) {
  const src = useSource(frame.asset.source)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<Rect>()
  return (
    <Dialog title={'调整' + label + ' · ' + ratio} close={close}>
      <div className="fg-crop">
        {src && (
          <Cropper
            image={src}
            aspect={aspect(ratio)}
            crop={crop}
            zoom={zoom}
            onCropChange={setCrop}
            initialCroppedAreaPercentages={frame.crop?.percent}
            onZoomChange={setZoom}
            onCropAreaChange={setArea}
          />
        )}
      </div>
      <div className="fg-row">
        <span>拖动图片调整构图</span>
        <strong>{Math.round(zoom * 100)}%</strong>
      </div>
      <Range label="缩放" min={1} max={3} step={0.01} value={zoom} onChange={setZoom} />
      <button
        type="button"
        className="fg-primary"
        disabled={!area}
        onClick={() => area && save(area)}
      >
        应用构图
      </button>
    </Dialog>
  )
}

const imageTypes = { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'] }
const assetType = 'application/x-frame-studio-asset'

export function AssetGrid({ assets, onPick }: { assets: Asset[]; onPick: (asset: Asset) => void }) {
  return (
    <div className="fg-library">
      {assets.map((a) => (
        <button
          type="button"
          key={a.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(assetType, a.id)
            e.dataTransfer.effectAllowed = 'copy'
          }}
          aria-label={a.name}
          onClick={() => onPick(a)}
        >
          <Preview frame={{ asset: a }} ratio="1:1" />
        </button>
      ))}
    </div>
  )
}

type ImageSlotProps = {
  slot: Slot
  frame?: Frame
  ratio: string
  count: number
  time?: string
  library: Asset[]
  place: (assets: Asset[]) => void
  clear: () => void
  adjust: () => void
  pick: () => void
  report: (s: string) => void
  importFiles: (files: File[]) => void
}
export function ImageSlot({
  slot,
  frame,
  ratio,
  count,
  time,
  place,
  library,
  clear,
  adjust,
  pick,
  report,
  importFiles,
}: ImageSlotProps) {
  const [over, setOver] = useState(false)
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    noClick: true,
    noKeyboard: true,
    accept: imageTypes,
    maxFiles: count,
    maxSize: 20 * 1024 * 1024,
    onDrop: (files, rejected) => {
      if (rejected.length)
        report('请选用 PNG、JPEG 或 WebP，单张不超过 20 MB，最多可放入 ' + count + ' 张。')
      else if (files.length) importFiles(files)
    },
  })
  const title = slot.label + (slot.optional ? ' · 可选' : '')
  return (
    <div
      {...getRootProps({ className: 'fg-slot' + (over || isDragActive ? ' fg-over' : '') })}
      onDragOverCapture={(e) => {
        if (e.dataTransfer.types.includes(assetType)) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeaveCapture={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setOver(false)
      }}
      onDropCapture={(e) => {
        setOver(false)
        const id = e.dataTransfer.getData(assetType)
        if (!id) return
        e.stopPropagation()
        e.preventDefault()
        const item = library.find((a) => a.id === id)
        if (item) place([item])
      }}
      onPaste={(e) => {
        const files = Array.from(e.clipboardData.files)
        if (files.length) {
          e.preventDefault()
          importFiles(files)
        }
      }}
    >
      <input {...getInputProps({ 'aria-label': '选择' + slot.label })} />
      {frame ? (
        <>
          <button
            type="button"
            onClick={adjust}
            aria-label={'调整' + slot.label}
            className="fg-photo"
          >
            <Preview frame={frame} ratio={ratio} />
          </button>
          <button
            type="button"
            className="fg-clear fg-glass"
            aria-label={'删除' + slot.label}
            onClick={clear}
          >
            <X size={15} />
          </button>
          {time && <span className="fg-time">{time}</span>}
          <span className="fg-tools">
            <button
              type="button"
              className="fg-glass"
              aria-label={'裁剪' + slot.label}
              onClick={adjust}
            >
              <Crop size={14} />
            </button>
            {!!library.length && (
              <button
                type="button"
                className="fg-glass"
                aria-label={'素材库替换' + slot.label}
                onClick={pick}
              >
                <Images size={14} />
              </button>
            )}
            <button
              type="button"
              className="fg-glass"
              aria-label={'上传替换' + slot.label}
              onClick={open}
            >
              <Upload size={14} />
            </button>
          </span>
        </>
      ) : (
        <div className="fg-empty">
          <button type="button" onClick={open} aria-label={'上传' + slot.label}>
            <ImagePlus size={23} />
            拖入或上传
          </button>
          {!!library.length && (
            <button type="button" onClick={pick}>
              从素材库选
            </button>
          )}
        </div>
      )}
      <span className={'fg-label' + (frame ? ' fg-glass' : '')}>{title}</span>
    </div>
  )
}

export function ImageSlots({
  slots,
  draft,
  setDraft,
  library,
  ratio,
  seconds,
  onBusy,
}: {
  slots: Slot[]
  draft: Draft
  setDraft: SetDraft
  library: Asset[]
  ratio: string
  seconds?: number
  onBusy?: (pending: boolean) => void
}) {
  const [issue, report] = useState('')
  const [edit, setEdit] = useState<{ action: 'crop' | 'library'; at: number }>()
  const [waiting, setWaiting] = useState(0)
  const jobs = useRef(new Map<string, symbol>())
  useEffect(() => {
    onBusy?.(waiting > 0)
  }, [waiting, onBusy])
  useEffect(
    () => () => {
      jobs.current.clear()
      onBusy?.(false)
    },
    [onBusy],
  )
  function setFrames(updates: Record<string, Frame | undefined>) {
    for (const key in updates) jobs.current.delete(key)
    report('')
    setDraft((d) => ({ ...d, frames: { ...d.frames, ...updates } }))
  }
  function put(i: number, assets: Asset[]) {
    setFrames(Object.fromEntries(assets.map((asset, k) => [slots[i + k].key, { asset }])))
  }
  async function load(i: number, files: File[]) {
    if (
      files.length > slots.length - i ||
      files.some((f) => !Object.hasOwn(imageTypes, f.type) || f.size > 20 * 1024 * 1024)
    ) {
      return report('请检查图片数量和格式，每张最大 20 MB。')
    }
    const ids = files.map((_, j) => slots[i + j].key),
      ticket = Symbol()
    ids.forEach((k) => jobs.current.set(k, ticket))
    setWaiting((w) => w + 1)
    report('')
    try {
      const assets = await Promise.all(
        files.map(async (f) => {
          const image = new Image(),
            url = URL.createObjectURL(f)
          try {
            image.src = url
            await image.decode()
          } finally {
            URL.revokeObjectURL(url)
          }
          return {
            id:
              crypto.randomUUID?.() ??
              'local-' + crypto.getRandomValues(new Uint32Array(3)).join('-'),
            name: f.name,
            source: f,
          }
        }),
      )
      if (ids.every((id) => jobs.current.get(id) === ticket)) put(i, assets)
    } catch {
      if (ids.every((id) => jobs.current.get(id) === ticket))
        report('有图片无法读取，原来的画面已保留。')
    } finally {
      ids.forEach((id) => {
        if (jobs.current.get(id) === ticket) jobs.current.delete(id)
      })
      setWaiting((w) => w - 1)
    }
  }
  const target = edit && slots[edit.at]
  const current = target && activeFrame(draft.frames[target.key], ratio)
  function swap(i: number) {
    const a = slots[i].key,
      b = slots[i + 1].key
    setFrames({ [a]: draft.frames[b], [b]: draft.frames[a] })
  }
  const pair = slots.length === 2
  return (
    <div className="fg-field">
      <div className={'fg-slots fg-n' + Math.min(3, slots.length)}>
        {slots.map((s, i) => (
          <ImageSlot
            key={s.key}
            slot={s}
            frame={activeFrame(draft.frames[s.key], ratio)}
            time={pair && seconds ? '00:' + String(i ? seconds : 0).padStart(2, '0') : undefined}
            ratio={ratio}
            library={library}
            count={slots.length - i}
            clear={() => setFrames({ [s.key]: undefined })}
            adjust={() => setEdit({ action: 'crop', at: i })}
            pick={() => setEdit({ action: 'library', at: i })}
            place={(assets) => put(i, assets)}
            report={report}
            importFiles={(files) => void load(i, files)}
          />
        ))}
        {pair && (
          <button type="button" className="fg-swap" aria-label="互换画面" onClick={() => swap(0)}>
            <ArrowLeftRight size={17} />
          </button>
        )}
      </div>
      {slots.length > 2 && (
        <div className="fg-chips">
          {slots.slice(1).map((s, i) => (
            <button type="button" key={s.key} onClick={() => swap(i)}>
              <ArrowLeftRight size={13} />
              交换 {i + 1} 和 {i + 2}
            </button>
          ))}
        </div>
      )}
      {issue ? (
        <small role="alert" className="fg-error">
          {issue}
        </small>
      ) : (
        <small>
          {waiting
            ? '读取图片中…'
            : library.length
              ? '点击图片调整构图，也可以拖入本地图片或素材库图片。'
              : '点击图片调整构图，支持拖入本地图片。'}
        </small>
      )}
      {target && edit?.action === 'library' && (
        <Dialog title={'选择' + target.label} close={() => setEdit(undefined)}>
          <AssetGrid
            assets={library}
            onPick={(asset) => {
              put(edit.at, [asset])
              setEdit(undefined)
            }}
          />
        </Dialog>
      )}
      {target && current && edit?.action === 'crop' && (
        <CropDialog
          label={target.label}
          ratio={ratio}
          frame={current}
          save={(percent) => {
            setFrames({ [target.key]: { ...current, crop: { aspect: ratio, percent } } })
            setEdit(undefined)
          }}
          close={() => setEdit(undefined)}
        />
      )}
    </div>
  )
}

export function AudioInput({
  value,
  onChange,
  required,
}: {
  value?: File
  onChange: (f?: File) => void
  required?: boolean
}) {
  const [error, message] = useState('')
  const url = useSource(value)
  const { getRootProps, getInputProps, open } = useDropzone({
    accept: { 'audio/*': [] },
    multiple: false,
    noClick: true,
    noKeyboard: true,
    onDrop: (files, errors) => {
      if (errors.length) message('请选择一个音频文件。')
      else if (files.length) {
        message('')
        onChange(files[0])
      }
    },
  })
  return (
    <div className="fg-field" {...getRootProps()}>
      <input {...getInputProps({ 'aria-label': '上传音频' })} />
      <div className="fg-row">
        <b>参考音频 {required ? '' : '（可选）'}</b>
        {value && (
          <button
            type="button"
            aria-label="移除音频"
            onClick={() => {
              message('')
              onChange()
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <button type="button" className="fg-audio" onClick={open}>
        <Music2 size={16} />
        {value?.name ?? '拖入或选择音频'}
      </button>
      {url && <audio controls src={url} onError={() => message('此浏览器无法预览该音频。')} />}
      {error && (
        <small role="alert" className="fg-error">
          {error}
        </small>
      )}
    </div>
  )
}
