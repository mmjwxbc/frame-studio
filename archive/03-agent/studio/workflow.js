const workflowTemplate={
  "1": {
    "class_type": "UNETLoader",
    "inputs": {
      "unet_name": "minimax_h3_fl2va_pruned_w6a8.safetensors",
      "weight_dtype": "default"
    },
    "_meta": {
      "title": "视频主模型  ·  W6A8"
    }
  },
  "2": {
    "class_type": "CLIPLoader",
    "inputs": {
      "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
      "type": "minimax",
      "device": "default"
    },
    "_meta": {
      "title": "文本编码器  ·  NVFP4"
    }
  },
  "3": {
    "class_type": "VAELoader",
    "inputs": {
      "vae_name": "minimax_h3_video_vae_int8_convrot.safetensors"
    },
    "_meta": {
      "title": "视频 VAE  ·  INT8"
    }
  },
  "4": {
    "class_type": "VAELoader",
    "inputs": {
      "vae_name": "minimax_h3_audio_vae_fp32.safetensors"
    },
    "_meta": {
      "title": "音频 VAE  ·  FP32"
    }
  },
  "5": {
    "class_type": "LoadImage",
    "inputs": {
      "image": "input.png"
    },
    "_meta": {
      "title": "选择首帧图片"
    }
  },
  "6": {
    "class_type": "MiniMaxH3ImageToVideo",
    "inputs": {
      "prompt": "从输入的第一帧开始，一个连续、平稳的镜头。保持主体的外形、色彩和光线一致。前五秒缓慢推近，中段向右轻微横移，近景与背景出现自然的视差，最后几秒镜头逐渐停稳。保留场景中细微的自然运动，环境声与画面同步。无字幕，无旁白。",
      "width": 864,
      "height": 480,
      "length": 362,
      "clip": [
        "2",
        0
      ],
      "vae": [
        "3",
        0
      ],
      "first_frame": [
        "5",
        0
      ]
    },
    "_meta": {
      "title": "首帧图生视频  ·  提示词、尺寸与帧数"
    }
  },
  "7": {
    "class_type": "RandomNoise",
    "inputs": {
      "noise_seed": 481516
    },
    "_meta": {
      "title": "随机种子"
    }
  },
  "8": {
    "class_type": "BasicGuider",
    "inputs": {
      "model": [
        "1",
        0
      ],
      "conditioning": [
        "6",
        0
      ]
    },
    "_meta": {
      "title": "条件引导"
    }
  },
  "9": {
    "class_type": "KSamplerSelect",
    "inputs": {
      "sampler_name": "res_multistep"
    },
    "_meta": {
      "title": "采样器"
    }
  },
  "10": {
    "class_type": "BasicScheduler",
    "inputs": {
      "scheduler": "simple",
      "steps": 20,
      "denoise": 1,
      "model": [
        "1",
        0
      ]
    },
    "_meta": {
      "title": "调度器  ·  20 步"
    }
  },
  "11": {
    "class_type": "SamplerCustomAdvanced",
    "inputs": {
      "noise": [
        "7",
        0
      ],
      "guider": [
        "8",
        0
      ],
      "sampler": [
        "9",
        0
      ],
      "sigmas": [
        "10",
        0
      ],
      "latent_image": [
        "6",
        1
      ]
    },
    "_meta": {
      "title": "音画联合采样"
    }
  },
  "12": {
    "class_type": "VAEDecode",
    "inputs": {
      "samples": [
        "11",
        0
      ],
      "vae": [
        "3",
        0
      ]
    },
    "_meta": {
      "title": "视频解码"
    }
  },
  "13": {
    "class_type": "VAEDecodeAudio",
    "inputs": {
      "samples": [
        "11",
        0
      ],
      "vae": [
        "4",
        0
      ]
    },
    "_meta": {
      "title": "音频解码"
    }
  },
  "14": {
    "class_type": "CreateVideo",
    "inputs": {
      "fps": 24,
      "bit_depth": 8,
      "images": [
        "12",
        0
      ],
      "audio": [
        "13",
        0
      ]
    },
    "_meta": {
      "title": "合成音画  ·  24 fps"
    }
  },
  "15": {
    "class_type": "SaveVideo",
    "inputs": {
      "filename_prefix": "video/H3_W6A8_I2V",
      "format": "mp4",
      "codec": "auto",
      "format.codec": "auto",
      "video": [
        "14",
        0
      ]
    },
    "_meta": {
      "title": "保存视频  ·  MP4"
    }
  }
}
;
