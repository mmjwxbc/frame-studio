# MiniMax H3 量化工作流

本包提供 W6A8 和 INT8 两套本地工作流，使用 ComfyUI 原生节点。包含画布 JSON 和本地 API 请求用的工作流图，模型及示例图片需另备。基于 Comfy Org 官方模板改编，去掉了子图和可选的加速 LoRA，保留标准的 20 步采样和音画输出。

## 第一次运行

1. 更新 ComfyUI 及其前端。W6A8 主模型要求 ComfyUI 0.38.0 或更高版本，建议使用当前稳定版。
2. 先解压缩，将 `UI/W6A8/H3-T2V-W6A8-15s.json` 拖入画布。第一次只需下载下方的 FL2VA W6A8 和三份共用权重。下载后刷新模型列表或重启 ComfyUI。
3. 在绿色节点修改提示词、宽、高与帧数。首次建议把 `length` 由 362 改为 124，试跑成功后再切回 362。点运行，在 `ComfyUI/output/video/` 中查看带音轨的 MP4。

| 使用场景 | 文件名标记 | 主模型 | 需要的输入 |
|---|---|---|---|
| 文生视频 | T2V | FL2VA | 直接写提示词，首尾帧留空 |
| 首帧图生视频 | I2V | FL2VA | 在加载图像节点选择首帧，建议先裁剪至目标比例。可另接尾帧到 last_frame |
| 参考图生视频 | R2V | REF2VA | 在加载图像节点选择参考图，以 `<Picture 1>` 指代。可在新增参考输入上再接图片，按顺序在提示词中引用 |

## 模型下载

**主模型只选一份**，保留文件原名，放在 `ComfyUI/models/diffusion_models/`。文生和首帧图生共用 FL2VA。只做参考图生时选择 REF2VA。

| 功能 | W6A8 | INT8 |
|---|---|---|
| 文生 / 首帧 | [minimax_h3_fl2va_pruned_w6a8.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/diffusion_models/minimax_h3_fl2va_pruned_w6a8.safetensors)（15.98 GB） | [minimax_h3_fl2va_pruned_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors)（20.97 GB） |
| 参考图 | [minimax_h3_ref2va_pruned_w6a8.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/diffusion_models/minimax_h3_ref2va_pruned_w6a8.safetensors)（15.98 GB） | [minimax_h3_ref2va_pruned_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors)（20.97 GB） |

**三份共用权重均需下载**，每份只存一次。

| 目标文件夹 | 文件 |
|---|---|
| `ComfyUI/models/text_encoders/` | [qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors)（15.69 GB） |
| `ComfyUI/models/vae/` | [minimax_h3_video_vae_int8_convrot.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_video_vae_int8_convrot.safetensors)（2.81 GB） |
| `ComfyUI/models/vae/` | [minimax_h3_audio_vae_fp32.safetensors](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_audio_vae_fp32.safetensors)（0.61 GB） |

也可以按上述文件名从 [ModelScope 镜像](https://modelscope.cn/models/Comfy-Org/MiniMax-H3) 或 [Hugging Face 模型库](https://huggingface.co/Comfy-Org/MiniMax-H3/tree/main) 下载。

## 显存与时长

- 单套 W6A8 四份文件共约 35.09 GB，INT8 约 40.07 GB。以上为十进制文件大小，实际峰值显存还取决于权重展开、卸载、分辨率、时长和解码等。模型放置所在磁盘需有足够空间。
- 24 GB 显卡优先 W6A8，保留 ComfyUI 自动显存管理。若不允许 CPU 卸载，24 GB 无法同时装下上述四份权重。48 GB 可先测 W6A8。若显存不足可降至 608 × 352，减少帧数或减少参考图片。工作流没有强制开启或关闭卸载。
- 默认为 864 × 480，24 fps，362 帧约 15.08 秒。H3 以 17k + 5 对齐帧数，124 帧约 5.17 秒。宽高取 32 的整数倍。竖屏可把宽高互换。需要精确 15.00 秒时，在生成后同步裁切音视频。
- 采样使用 res_multistep 和 simple，主模型 weight_dtype 保持 default。INT8 版使用默认注意力后端，避免强制启用 Comfy Kitchen attention。

## 自动化调用

`API/` 下的 JSON 是本地 ComfyUI 标准 `POST /prompt` 的 prompt 字段值。不要把整个画布文件作为 prompt 发送。图生视频时先把图片放到 ComfyUI 的 input 目录或通过上传接口上传。

| 节点 ID | API 参数 |
|---|---|
| 5 | 图生与参考图工作流的 image，替换为已上传图片文件名，默认为 input.png |
| 6 | prompt、width、height、length。length 单位为帧 |
| 7 | noise_seed。批量任务需要不同结果时，主动修改种子 |
| 10 | steps，默认 20。未加载 Turbo LoRA |
| 15 | filename_prefix，默认按量化版本和用途区分 |

以下示例在解压目录运行，仅在已启动本地 ComfyUI 并安装权重后提交一个短测试任务。

```python
import json
from pathlib import Path
from urllib.request import Request, urlopen

path = Path("API/W6A8/H3-T2V-W6A8-15s.json")
graph = json.loads(path.read_text(encoding="utf-8"))
graph["6"]["inputs"]["length"] = 124
body = json.dumps({"prompt": graph}).encode("utf-8")
req = Request("http://127.0.0.1:8188/prompt", data=body, headers={"Content-Type": "application/json"})
with urlopen(req) as response:
    print(json.load(response))
```

## 核对来源

已对照 ComfyUI 0.4 工作流 JSON 规范、官方节点输入输出及模型文件清单进行静态检查。未在 GPU 上实跑，实际显存占用和速度有待实测。

- [ComfyUI 官方中文教程](https://docs.comfy.org/zh/tutorials/video/minimax/minimax-h3)
- [H3 节点源码](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy_extras/nodes_minimax_h3.py)
- [官方文生视频模板](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_minimax_h3_t2v.json)
- [官方首帧图生视频模板](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_minimax_h3_i2v.json)
- [官方参考图生视频模板](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_minimax_h3_r2v.json)

官方模板的 MIT 许可见 LICENSE.txt。模型的使用范围以各自权重许可为准。
