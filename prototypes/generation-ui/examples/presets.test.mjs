import test from 'node:test'
import assert from 'node:assert/strict'
import { initialDraft, presets, selectInputs, validateDraft } from '../src/generation/model.ts'

const frame = (k) => ({ asset: { id: k, name: k, source: k + '.png' } })
const d = {
  ...initialDraft(),
  frames: Object.fromEntries(['first', 'last', 'ref1', 'ref2', 'ref3'].map((k) => [k, frame(k)])),
  prompt: '光影',
  negative: '模糊',
  audio: new File([], 'bg.wav'),
}
const [pair, single, refs, txt, still, sound] = presets
const images = (p) => selectInputs(p, d).images?.map((f) => f.key)
test('same first slot, restored last slot', () => {
  assert.deepEqual(images(pair), ['first', 'last'])
  assert.deepEqual(images(single), ['first'])
  assert.deepEqual(images(refs), ['ref1', 'ref2', 'ref3'])
  assert.equal(images(txt), undefined)
  assert.deepEqual(images(pair), ['first', 'last'])
})
test('hidden controls never leak into selected inputs', () => {
  assert.deepEqual(selectInputs(still, d), {
    preset: 'still',
    prompt: '光影',
    negative: '模糊',
    ratio: '1:1',
  })
  assert.equal(selectInputs(txt, d).seconds, 10)
  assert.equal(selectInputs(txt, d).audio, undefined)
  assert.equal(selectInputs(sound, d).audio.name, 'bg.wav')
  assert.equal(selectInputs(sound, d).negative, undefined)
})
test('required images, optional third reference, required audio', () => {
  assert.ok(validateDraft(pair, { ...d, frames: { first: frame('first') } }))
  assert.equal(
    validateDraft(refs, { ...d, frames: { ref1: frame('a'), ref2: frame('b') } }),
    undefined,
  )
  assert.ok(validateDraft(sound, { ...d, audio: undefined }))
  assert.ok(validateDraft(txt, { ...d, prompt: '  ' }))
})
test('preset-specific duration and crop', () => {
  const x = {
    ...d,
    seconds: 11,
    frames: {
      first: {
        ...frame('x'),
        crop: { aspect: '1:1', percent: { x: 15, y: 15, width: 70, height: 70 } },
      },
    },
  }
  assert.equal(selectInputs(sound, x).seconds, 10)
  assert.equal(selectInputs(single, x).seconds, 11)
  assert.equal(selectInputs(single, x).images[0].cropPercent.width, 70)
  assert.equal(selectInputs(single, { ...x, ratio: '9:16' }).images[0].cropPercent, undefined)
})
