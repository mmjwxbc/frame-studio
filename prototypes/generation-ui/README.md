# Frame Studio · 可复用的生成面板

打开 `demo.html` 即可试用。点击左侧的生成方式，上传图片或使用内置示例，然后打开「查看参数」。预览只在浏览器内工作，关闭后清空选择。样例的团队素材来自本地图片，时长、分辨率和可选控件用于展示交互。

## 直接接入已有 React 项目

复制 `src/generation/`。导航、品牌和示例素材由 `src/main.tsx` 与 `src/showcase.css` 提供，接入业务时可省略。组件使用 React 19、普通 CSS 和以下依赖，具体测试版本已锁在 package-lock.json。

```sh
npm install react-dropzone@14 react-easy-crop@5 @radix-ui/react-slider@1 lucide-react@0.552.0
```

```tsx
import { useState } from 'react'
import { GenerationPanel, initialDraft, type Preset, type GenerationInputs } from './generation'

const shot: Preset = {
  id: 'product-shot',
  name: '商品首尾帧',
  hint: '描述从全景到特写的运镜',
  slots: [
    { key: 'first', label: '首帧' },
    { key: 'last', label: '尾帧' }
  ],
  durations: [5, 10, 15],
  resolutions: ['720P', '480P'],
  ratios: ['16:9', '9:16', '1:1'],
  chips: ['慢速推进', '侧光扫过'],
  negative: true
}

export function Editor({ onConfirm }: { onConfirm: (inputs: GenerationInputs) => void }) {
  const [draft, setDraft] = useState(initialDraft)
  return <GenerationPanel preset={shot} value={draft} onChange={setDraft}
    onSubmit={onConfirm} submitLabel="确认参数" />
}
```

## 组合方式

- `GenerationPanel` 组合了素材、文字和设置区。通过 `settings` 插入你们已有的模型选择或高级选项，扩展字段值由宿主自己保存。通过 `busy` 控制忙碌时的提交按钮。
- `ImageSlots` 使用 `slots` 中的稳定 key 绑定图片。首帧与首尾帧共享 first，参考图使用 ref1、ref2 等独立键。第二个槽出现时提供一键互换，三个以上提供相邻交换。向第一个槽拖入多张本地图片可依次填入，单张上限 20 MB。支持 PNG、JPEG、WebP。
- `library` 接受 `{id, name, source}[]`，source 是预览 URL 或 File。`AssetGrid` 可单独放在素材侧栏，拖放时依据 ID 在传入的 library 里选图。业务方传入当前用户可使用的素材。示例 `src/main.tsx` 中有完整用法。
- `CropDialog` 输出相对原图的百分比区域。每张图记住最近一次构图，画幅不匹配时切回居中显示。组件不会重写文件，宿主按 cropPercent 应用裁切，无明确裁切时按当前画幅居中裁切。
- `PromptEditor` 可切换主提示词与负向提示词。`DurationPicker` 支持离散秒数。`ChoicePicker` 可复用为分辨率等单选控件。`RatioPicker` 在通用选项上显示比例图标。`AudioInput` 支持本地音频与试听。
- 不需要图片时使用空 slots。静态图隐藏 durations。需要参考音频时可将 audio 设为 required 或 optional。复用独立控件时从 `./generation` 导入并放在 `<div className="fg-ui">` 里以启用样式，可通过父层 CSS 变量 `--frame-accent` 改强调色。
- `onSubmit` 只包含当前模式的有效字段。浏览器选择的 File 必须由宿主上传，演示中会省略文件内容，只展示名字和标识。切换模式时保留草稿，换用户或换团队时应重置草稿与素材列表。

## 本地开发与验证

建议 Node.js 24。运行 `npm ci` 后可执行 `npm run dev`、`npm test` 和 `npm run build`。构建结果在 `dist/index.html`。`examples/presets.test.mjs` 覆盖模式切换、隐藏字段、必填校验及裁剪与时长。第三方库许可证见 `THIRD_PARTY_NOTICES.txt`。
