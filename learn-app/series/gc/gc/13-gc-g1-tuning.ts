// 13장 G1 GC 튜닝: young generation 크기, mixed GC, IHOP — 사실은 content/gc-g1-tuning/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-g1-tuning",
  "category": "gc",
  "order": 13,
  "title": "G1 GC 튜닝: young generation 크기, mixed GC, IHOP",
  "subtitle": "G1 GC를 디폴트 옵션과 MaxGCPauseMillis·-Xmx로 튜닝하고, pause time 목표를 넘거나 full GC가 날 때 어떤 옵션을 손대는지 따라갑니다.",
  "section": "G1 GC",
  "nodes": [
    {
      "id": "ops",
      "label": "운영자",
      "kind": "os",
      "x": 95,
      "y": 305,
      "sublabel": "JVM 옵션·GC 로그"
    },
    {
      "id": "app",
      "label": "애플리케이션",
      "kind": "thread",
      "x": 340,
      "y": 129,
      "sublabel": "mutator thread"
    },
    {
      "id": "gc",
      "label": "G1 GC 스레드",
      "kind": "thread",
      "x": 340,
      "y": 482,
      "sublabel": "pause · marking"
    },
    {
      "id": "young",
      "label": "young 영역",
      "kind": "memory",
      "x": 620,
      "y": 129,
      "sublabel": "eden · survivor"
    },
    {
      "id": "old",
      "label": "old 영역",
      "kind": "memory",
      "x": 620,
      "y": 482,
      "sublabel": "old regions"
    },
    {
      "id": "os",
      "label": "OS 메모리",
      "kind": "memory",
      "x": 900,
      "y": 305,
      "sublabel": "commit · uncommit"
    }
  ],
  "edges": [
    {
      "id": "ops-gc",
      "from": "ops",
      "to": "gc"
    },
    {
      "id": "app-young",
      "from": "app",
      "to": "young"
    },
    {
      "id": "app-gc",
      "from": "app",
      "to": "gc"
    },
    {
      "id": "gc-young",
      "from": "gc",
      "to": "young"
    },
    {
      "id": "gc-old",
      "from": "gc",
      "to": "old"
    },
    {
      "id": "young-old",
      "from": "young",
      "to": "old"
    },
    {
      "id": "young-os",
      "from": "young",
      "to": "os"
    },
    {
      "id": "old-os",
      "from": "old",
      "to": "os"
    }
  ],
  "intro": {
    "problem": "young generation 크기를 고정하는 옵션을 쓰면 G1 GC가 young 크기를 조정하지 못해 pause time control을 하지 못합니다. pause time 목표를 넘거나 full GC가 날 때도 young과 old 중 어디에 시간이 쓰였는지 모르면 어떤 옵션을 손대야 할지 정할 수 없습니다.",
    "why": [
      "G1 GC는 디폴트 옵션을 권장합니다. 다른 옵션은 그대로 두고 -XX:MaxGCPauseMillis와 -Xmx만으로도 throughput 쪽이나 latency 쪽으로 어느 정도 방향을 잡을 수 있습니다.",
      "pause time 목표를 맞추는 열쇠는 young generation 크기입니다. young은 어떤 collection 때라도 항상 수집되기 때문에, 크기를 고정하지 않고 -XX:G1NewSizePercent·-XX:G1MaxNewSizePercent 비율 범위로 주면 G1 GC가 그 안에서 크기를 움직여 목표를 맞춥니다.",
      "목표를 넘을 때는 young GC인지 mixed GC인지, mixed GC라면 young과 old 중 어디에 시간을 썼는지에 따라 손대는 옵션이 달라집니다. full GC가 날 때는 old가 다 차기 전에 concurrent marking이 끝나도록 IHOP과 G1ReservePercent, marking thread 수를 조정합니다."
    ],
    "goals": [
      "비율 범위 안에서 young 크기를 정하는 G1 GC",
      "OS에서 commit 받아 늘고 pause 뒤 반환되는 heap",
      "young·minimum·additional·optional set 순서로 채우는 mixed GC",
      "IHOP을 넘어 시작되는 Concurrent Start",
      "marking보다 old가 먼저 차서 나는 full GC"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "G1 GC는 pause time 목표를 높은 확률로 맞추는 balance collector다",
      "detail": [
        "G1 GC는 high throughput을 보장하면서도 max pause-time goal을 높은 확률로 충족하는 **balance collector**입니다. young GC에서는 이전 GC 사이클의 통계와 휴리스틱으로, mixed GC에서는 수집될 old regions까지 고려해서 young generation 크기를 동적으로 계산합니다.",
        "가끔 목표를 넘는 이유는 예측 실패와 full GC입니다. 즉, G1 GC는 real-time collector가 아닙니다. 이 장의 옵션들은 대부분 \"young과 old의 크기가 어떻게 정해지는가\"라는 질문과 이어져 있습니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "young",
          "kind": "request",
          "label": "객체 할당",
          "description": "애플리케이션이 young 영역에 객체를 할당한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "young",
          "kind": "data",
          "label": "young GC evacuation",
          "description": "G1 GC 스레드가 young GC로 살아 있는 객체를 evacuation 한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "다음 young 크기 계산",
          "description": "G1 GC 스레드가 이전 통계와 휴리스틱으로 다음 young 크기를 계산한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "다음 young 크기",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s2",
      "title": "디폴트 옵션에 MaxGCPauseMillis와 -Xmx만 손댄다",
      "detail": [
        "G1 GC는 기본적으로 디폴트 옵션을 권장합니다. 다른 옵션은 그대로 두고 `-XX:MaxGCPauseMillis`(디폴트 200)와 `-Xmx`만 써도 어느 정도 원하는 형태로 튜닝할 수 있습니다.",
        "throughput을 원하면 `-XX:MaxGCPauseMillis`를 조금 더 길게 잡거나 `-Xmx`를 키우고, latency를 줄이고 싶다면 `-XX:MaxGCPauseMillis`를 조금 더 타이트하게 잡습니다. 다만 너무 타이트하면 GC 자체가 잦아집니다."
      ],
      "note": "다른 collector에서 옮겨 올 때는 GC에 영향을 줄 만한 기존 옵션을 모두 지우고 `-XX:MaxGCPauseMillis`, `-Xmx`, `-Xms`만으로 튜닝합니다. `-Xmx`와 `-Xms`를 같게 두면 OS와 메모리를 주고받는 delay가 줄어듭니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "active",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "-XX:MaxGCPauseMillis",
          "description": "운영자가 -XX:MaxGCPauseMillis로 pause time 목표를 준다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "pause 목표 200ms",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "-Xmx = -Xms",
          "description": "운영자가 -Xmx와 -Xms를 같은 값으로 지정한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "목표 맞춤",
          "description": "G1 GC 스레드가 목표에 맞추며, 목표가 너무 타이트하면 GC가 잦아진다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "pause 목표 200ms",
                    "tone": "new"
                  },
                  {
                    "id": "gc-n",
                    "label": "조이면 GC가 잦아짐",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s3",
      "title": "heap은 Remark·Full GC 때 free 비율로 resize된다",
      "detail": [
        "초기 heap은 machine memory의 1/64, max heap은 1/4이 디폴트입니다. free memory 비율이 `MinHeapFreeRatio`(40)보다 낮으면 늘리고 `MaxHeapFreeRatio`(70)보다 높으면 줄이는데, 이 resize는 **오직 Remark과 Full GC 때만** 일어납니다.",
        "이와 별개로 heap expansion은 어떤 GC pause에서도 일어날 수 있습니다. evacuation 중 free region이 부족하면 heap을 늘려 free region을 가져오고, 축소가 필요하다고 판단하면 GC pause 뒤에 concurrent하게 일부 heap 영역을 반환합니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "free region 부족",
          "description": "evacuation 중에 old 영역의 free region이 부족해진다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "free region 부족",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "evacuation 중",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "old",
          "to": "os",
          "kind": "request",
          "label": "commit (heap expansion)",
          "description": "heap을 늘릴 수 있으면 OS에서 메모리를 commit 받아 heap을 확장한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "os",
          "to": "old",
          "kind": "response",
          "label": "free region",
          "description": "OS에서 받은 메모리가 free region으로 들어온다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "heap 확장",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "old",
          "to": "os",
          "kind": "request",
          "label": "pause 뒤 uncommit",
          "description": "축소가 필요하면 GC pause 뒤 일부 heap을 concurrent하게 OS에 반환한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "일부 반환",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "concurrent하게",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s4",
      "title": "young GC 끝에 다음 young generation 크기를 정한다",
      "detail": [
        "young generation은 어떤 collection 때라도 항상 수집되는 영역이라, pause time 목표를 맞추는 키 포인트입니다. G1 GC는 `MaxGCPauseMillis`를 고려해 young GC의 끝에 다음 mutator phase의 초기 young generation size를 정하고, mutator phase 동안 미세 조정합니다.",
        "매 `-XX:GCPauseIntervalMillis`마다 pause time을 `-XX:MaxGCPauseMillis`로 제한합니다. 계산에는 비슷한 크기의 young을 evacuation할 때 걸린 시간, copy된 객체 수, 객체들이 얼마나 interconnected 되어 있었는지(remembered set 등)를 씁니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "pause 목표 200ms",
                "tone": "new"
              }
            ]
          },
          "young": {
            "status": "active",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "young",
          "kind": "data",
          "label": "young GC evacuation",
          "description": "G1 GC 스레드가 young GC로 young 영역을 evacuation 한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "다음 young 크기 결정",
          "description": "G1 GC 스레드가 지난 evacuation 시간과 copy 양을 보고 다음 young 크기를 정한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "다음 young 크기",
                    "tone": "new"
                  },
                  {
                    "id": "gc-n",
                    "label": "지난 통계 사용",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "app",
          "to": "young",
          "kind": "request",
          "label": "mutator phase 할당",
          "description": "mutator phase 동안 애플리케이션이 할당하고 G1 GC가 young 크기를 미세 조정한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "크기 미세 조정",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s5",
      "title": "young 크기는 heap 대비 비율 범위로 준다",
      "detail": [
        "권장하는 옵션은 `-XX:G1NewSizePercent`(5)와 `-XX:G1MaxNewSizePercent`(60)입니다. 전체 heap size 대비 minimum과 maximum young generation 비율이라, G1 GC가 그 범위 안에서 young 크기를 움직일 수 있습니다.",
        "비율로 주면 heap size가 바뀌어도 young의 초기·최소값과 최대값이 바뀐 heap size에 맞춰 자동으로 반응합니다."
      ],
      "note": "두 옵션은 experimental 옵션이라 값을 바꾸려면 `-XX:+UnlockExperimentalVMOptions`를 함께 지정해야 합니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "active",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "active",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1NewSizePercent=5",
          "description": "운영자가 minimum young 비율 -XX:G1NewSizePercent를 준다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1MaxNewSizePercent=60",
          "description": "운영자가 maximum young 비율 -XX:G1MaxNewSizePercent를 준다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "young",
          "kind": "control",
          "label": "범위 안에서 크기 조정",
          "description": "G1 GC 스레드가 heap의 5~60% 범위 안에서 young 크기를 조정한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "heap의 5~60%",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s6",
      "title": "young 크기를 고정하면 pause time을 조절하지 못한다",
      "detail": [
        "`-XX:NewSize` = `-XX:MaxNewSize`, `-Xmn`(e.g. `-Xmn1g`), `-XX:G1NewSizePercent` = `-XX:G1MaxNewSizePercent`는 모두 young generation 크기를 **고정**합니다. 고정되면 young 크기를 적절하게 조정하지 못하고, 결국 pause time control을 하지 못합니다.",
        "`-XX:NewRatio`는 young 크기를 old generation 크기에 비례해서 정하기 때문에 young 크기 설정의 유연성을 떨어뜨립니다."
      ],
      "note": "`-XX:NewSize`, `-XX:MaxNewSize`를 따로 주더라도 바이트 단위보다 비율로 설정하는 것을 추천합니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "active",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "active",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "-Xmn1g",
          "description": "운영자가 -Xmn1g로 young 크기를 고정한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "young",
          "kind": "error",
          "label": "크기 조정 불가",
          "description": "G1 GC 스레드가 고정된 young 크기를 조정하지 못한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "크기 고정",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "gc",
          "kind": "error",
          "label": "pause time control 못 함",
          "description": "G1 GC 스레드가 pause time control을 하지 못한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "pause 조절 못 함",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s7",
      "title": "young GC가 pause time 목표를 넘는 모양에 따라 손대는 옵션이 다르다",
      "detail": [
        "young GC 실행 시간이 **지속적으로** `-XX:MaxGCPauseMillis`를 넘는다면 최소 young 크기부터 너무 큰 것이므로 `-XX:G1NewSizePercent`를 줄여 봅니다.",
        "평소에는 괜찮은데 **간헐적으로 spike**를 치며 넘는다면 young이 커졌을 때 한 번에 처리할 양이 많아지는 것이므로 `-XX:G1MaxNewSizePercent`를 줄여 봅니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "pause 목표 200ms",
                "tone": "new"
              }
            ]
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "young",
          "kind": "data",
          "label": "young GC evacuation",
          "description": "G1 GC 스레드가 young GC로 young 영역을 evacuation 한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "ops",
          "kind": "error",
          "label": "MaxGCPauseMillis 초과",
          "description": "young GC 실행 시간이 -XX:MaxGCPauseMillis를 넘는다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "목표 초과",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1NewSizePercent ↓",
          "description": "지속적으로 넘으면 운영자가 -XX:G1NewSizePercent를 줄인다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1MaxNewSizePercent ↓",
          "description": "간헐적으로 spike를 치면 운영자가 -XX:G1MaxNewSizePercent를 줄인다"
        }
      ]
    },
    {
      "id": "s8",
      "title": "mixed GC는 young과 old regions의 세 부류로 collection set을 채운다",
      "detail": [
        "Space-Reclamation Phase에서도 young 크기를 정하는 방식은 같지만, old regions의 minimum set까지 포함해 pause time을 예측하므로 young GC 때보다 young이 작게 잡힐 가능성이 큽니다. minimum set 개수는 CSet candidate regions 수를 `-XX:G1MixedGCCountTarget`(8)으로 나눈 값입니다.",
        "시간이 남으면 남은 시간의 80%가 소비될 것으로 예측될 때까지 **additional set**을 더하고, initial GC pass 뒤에도 여유가 있으면 additional collection passes로 **optional set**을 하나씩 더 evacuation합니다."
      ],
      "note": "mixed GC 시작 단계(Pre Evacuate Collection Set phase)에서 collection set에 선택되는 old regions는 minimum set과 additional set입니다. 이 단계에서 mutator thread로부터 TLAB 연결도 차단합니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "pause 목표 200ms",
                "tone": "new"
              }
            ]
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "active",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "app",
          "kind": "control",
          "label": "TLAB 연결 차단",
          "description": "G1 GC 스레드가 mutator thread로부터 TLAB 연결을 차단한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "young",
          "kind": "data",
          "label": "young",
          "description": "G1 GC 스레드가 young 영역을 evacuation 한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "gc",
          "to": "old",
          "kind": "data",
          "label": "minimum + additional set",
          "description": "G1 GC 스레드가 old regions의 minimum set과 additional set을 함께 evacuation 한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "initial GC pass 끝",
          "description": "initial GC pass가 끝나고 G1 GC 스레드가 pause time 대비 남은 시간을 본다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "initial GC pass 끝",
                    "tone": "new"
                  },
                  {
                    "id": "gc-n",
                    "label": "시간이 남으면",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "4",
          "from": "gc",
          "to": "old",
          "kind": "data",
          "label": "optional set 하나씩",
          "description": "시간이 남으면 G1 GC 스레드가 optional set의 old region을 하나씩 더 evacuation 한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "optional set",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s9",
      "title": "mixed GC가 목표를 넘으면 young과 old 중 어디에 시간을 썼는지 본다",
      "detail": [
        "`gc+ergo+cset=debug` 로그에서 predicted eden time과 predicted base time이 young 쪽 예측 시간, predicted initial time이 minimum set of old regions를 evacuation하는 예측 시간입니다. young에 시간을 많이 썼다면 앞의 young GC 튜닝 방식을 따릅니다.",
        "old 쪽에 많이 썼다면 세 가지 중에 고릅니다. `-XX:G1MixedGCCountTarget`(8)을 늘려 더 많은 mixed GC에 candidate를 퍼뜨리거나, `-XX:G1MixedGCLiveThresholdPercent`(85)를 줄여 candidate를 엄격하게 구성하거나, `-XX:G1HeapWastePercent`를 늘려 candidate 수를 줄입니다."
      ],
      "note": "로그 예시: predicted eden time 4.86ms, predicted base time 9.98ms, predicted initial time 147.70ms, target pause time 200.00ms. `G1HeapWastePercent` 디폴트는 Oracle JDK 25 문서 기준 5입니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "active",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "mixed GC 목표 초과",
                "tone": "expired"
              }
            ]
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "ops",
          "kind": "control",
          "label": "gc+ergo+cset=debug",
          "description": "G1 GC 스레드가 gc+ergo+cset=debug 로그에 예측 시간을 남긴다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "initial 147.70ms",
          "description": "minimum set of old regions의 예측 시간(predicted initial time)이 147.70ms로 나온다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "initial 147.70ms",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "old 쪽에 시간을 씀",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1MixedGCCountTarget ↑",
          "description": "운영자가 -XX:G1MixedGCCountTarget을 늘려 candidate를 더 많은 mixed GC에 퍼뜨린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "LiveThresholdPercent ↓",
          "description": "운영자가 -XX:G1MixedGCLiveThresholdPercent를 줄여 candidate를 엄격하게 고른다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "G1HeapWastePercent ↑",
          "description": "운영자가 -XX:G1HeapWastePercent를 늘려 candidate 수를 줄인다"
        }
      ]
    },
    {
      "id": "s10",
      "title": "G1HeapWastePercent만큼 garbage가 적은 region을 candidate에서 뺀다",
      "detail": [
        "CSet candidate regions 중 garbage가 가장 적은 region부터 garbage 크기를 누적하면서, `-XX:G1HeapWastePercent`를 넘지 않을 때까지 candidate에서 pruning합니다. garbage가 적은 region은 살아 있는 객체가 많아 수집에 시간이 오래 걸리기 때문입니다.",
        "heap이 1000MB이고 허용 비율이 5%라면 50MB까지 wasted로 둘 수 있습니다. R1~R3을 더하면 40MB라 candidate에서 빠지고, R4까지 더하면 70MB가 되므로 **R4부터는 mixed GC 대상**으로 남습니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "active",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "R1~R3 40MB",
          "description": "garbage가 적은 R1~R3을 더하면 40MB로 50MB를 넘지 않아 candidate에서 뺀다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "R1~R3 40MB",
                    "tone": "default"
                  },
                  {
                    "id": "old-n",
                    "label": "candidate에서 빠짐",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "R4까지 70MB",
          "description": "R4까지 더하면 70MB로 50MB를 넘어 R4부터는 candidate에 남긴다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "R4까지 70MB",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "R4부터 남김",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "old",
          "kind": "data",
          "label": "R4부터 evacuation",
          "description": "G1 GC 스레드가 R4부터 mixed GC로 evacuation 한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "mixed GC 대상",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s11",
      "title": "back to back GC가 이어지면 GCPauseIntervalMillis를 늘린다",
      "detail": [
        "back to back GC는 GC가 끝나자마자 바로 또 다른 GC가 이어지는 경우입니다. `-XX:MaxGCPauseMillis`(200)는 MMU time slice당 최대 GC 시간, `-XX:GCPauseIntervalMillis`(201)는 MMU time slice입니다.",
        "MMU는 (`GCPauseIntervalMillis` - `MaxGCPauseMillis`) / `GCPauseIntervalMillis`라 디폴트 값이면 (201 - 200) / 201로 **약 0.5%**입니다. back to back이 계속되면 `-XX:GCPauseIntervalMillis`를 적절하게 늘려 GC 사이 간격을 벌립니다."
      ],
      "note": "글의 그림에 나오는 400ms는 비교를 위한 예시 값입니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "app",
          "kind": "error",
          "label": "GC 끝나자마자 또 GC",
          "description": "GC가 끝나자마자 다음 GC가 이어져 애플리케이션이 거의 실행되지 못한다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "MMU 약 0.5%",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "GCPauseIntervalMillis ↑",
          "description": "운영자가 -XX:GCPauseIntervalMillis를 늘린다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "app",
          "to": "app",
          "kind": "control",
          "label": "GC 사이 간격",
          "description": "MMU가 커져 G1 GC가 GC 사이 간격을 벌리고 애플리케이션이 그 사이에 실행된다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "GC 사이 간격",
                    "tone": "committed"
                  },
                  {
                    "id": "app-n",
                    "label": "MMU가 커짐",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s12",
      "title": "old 점유율이 IHOP을 넘으면 Concurrent Start가 시작된다",
      "detail": [
        "전체 heap 대비 old region 비율이 IHOP을 넘으면 Concurrent Start가 시작됩니다. `-XX:+G1UseAdaptiveIHOP`(디폴트 enabled)이면 이전 marking 시간과 그동안 old에 할당된 양으로 IHOP을 정하고, 데이터를 모으는 처음 몇 cycle만 `-XX:InitiatingHeapOccupancyPercent`(45)를 씁니다.",
        "adaptive IHOP은 첫 mixed GC를 시작할 때 old가 max old generation size에서 `-XX:G1ReservePercent`(10)를 뺀 크기가 되도록 IHOP을 잡습니다. reserve는 빈 region이 없어 promotion failure가 날 확률을 낮추는 buffer이고, 0 ~ 50 사이 값만 지정할 수 있습니다."
      ],
      "note": "`-XX:-G1UseAdaptiveIHOP`이면 `-XX:InitiatingHeapOccupancyPercent` 값을 그대로 IHOP으로 씁니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "active",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "young",
          "to": "old",
          "kind": "data",
          "label": "promotion",
          "description": "young 영역의 객체가 old로 promotion 되어 old 점유율이 IHOP을 넘는다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "IHOP 넘음",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "old",
          "to": "gc",
          "kind": "control",
          "label": "Concurrent Start",
          "description": "old 점유율이 IHOP을 넘어 Concurrent Start가 시작된다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "old",
          "kind": "control",
          "label": "concurrent marking",
          "description": "G1 GC 스레드가 old 영역을 concurrent marking 한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "gc",
          "to": "old",
          "kind": "data",
          "label": "첫 mixed GC",
          "description": "marking이 끝나고 G1 GC 스레드가 첫 mixed GC를 시작한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "reserve 바로 아래",
                    "tone": "committed"
                  },
                  {
                    "id": "old-n",
                    "label": "reserve 남김",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s13",
      "title": "객체 생성이 너무 빠르면 marking이 끝나기 전에 old가 찬다",
      "detail": [
        "디폴트 설정만으로는 감당이 안 되는 경우입니다. Young-Only Phase에서 marking이 끝나기도 전에 old generation이 가득 차 full GC가 납니다. humongous 객체는 old를 더 빨리 고갈시킵니다.",
        "해결책은 heap size 늘리기, `-XX:ConcGCThreads`로 concurrent marking thread 늘리기, `-XX:G1ReservePercent`를 늘려 Concurrent Start를 앞당기기(또는 adaptive IHOP을 끄고 `-XX:InitiatingHeapOccupancyPercent`를 세팅), `-XX:G1HeapRegionSize`를 늘려 humongous 객체 가능성 줄이기입니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "IHOP 넘음",
                "tone": "warn"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "young",
          "kind": "request",
          "label": "빠른 객체 생성",
          "description": "애플리케이션이 객체를 너무 빠르게 생성한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "young",
          "to": "old",
          "kind": "data",
          "label": "promotion · humongous",
          "description": "promotion과 humongous 객체가 old 영역을 빠르게 채운다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "gc",
          "to": "old",
          "kind": "control",
          "label": "concurrent marking 중",
          "description": "G1 GC 스레드는 아직 old 영역을 concurrent marking 하는 중이다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "old",
          "to": "old",
          "kind": "error",
          "label": "가득 참",
          "description": "marking이 끝나기 전에 old가 가득 차 full GC가 난다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "가득 참",
                    "tone": "expired"
                  },
                  {
                    "id": "old-n",
                    "label": "full GC",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "4",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "ConcGCThreads ↑",
          "description": "운영자가 -XX:ConcGCThreads를 늘려 concurrent marking thread 수를 늘린다"
        }
      ]
    },
    {
      "id": "s14",
      "title": "System.gc() 호출은 full GC를 일으킨다",
      "detail": [
        "소스 코드에서 `System.gc()`로 명시적으로 GC를 호출하면 full GC가 동작합니다.",
        "그 코드를 고칠 수 없거나 고쳐서는 안 되는 상황이라면 `-XX:+ExplicitGCInvokesConcurrent`로 full GC 대신 concurrent하게 동작하게 하거나, `-XX:+DisableExplicitGC`로 `System.gc()`를 무시하게 합니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "gc",
          "kind": "request",
          "label": "System.gc()",
          "description": "애플리케이션이 System.gc()를 호출해 full GC를 일으킨다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "full GC",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "concurrent GC로 전환",
          "description": "운영자가 -XX:+ExplicitGCInvokesConcurrent로 full GC 대신 concurrent하게 동작하게 한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "concurrent하게",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s15",
      "title": "GC에서 Sys 시간이 크면 page fault와 로그 I/O를 의심한다",
      "detail": [
        "`-Xlog:gc+cpu=info`로 User(VM code 시간의 합), Sys(OS code 시간의 합), Real(GC pause 동안 경과 시간)을 볼 수 있습니다. 예시 로그는 `User=0.19s Sys=0.00s Real=0.01s.`입니다.",
        "Sys가 너무 크면 `-Xmx` = `-Xms`와 `-XX:+AlwaysPreTouch`로 JVM initialization 때 모든 page에 미리 page fault를 시켜 둡니다. Transparent Huge Pages(THP)를 끄거나, GC log를 별도 storage에 두거나 `-Xlog:async`로 비동기로 저장하는 방법도 있습니다."
      ],
      "note": "`-XX:+AlwaysPreTouch`는 유닉스/리눅스처럼 demand paging으로 동작하는 경우에 쏠쏠하지만, JVM 로딩 타임은 길어집니다.",
      "enter": {
        "nodes": {
          "ops": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "ops",
          "kind": "control",
          "label": "-Xlog:gc+cpu=info",
          "description": "G1 GC 스레드가 -Xlog:gc+cpu=info로 User·Sys·Real 시간을 출력한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ops",
          "to": "gc",
          "kind": "command",
          "label": "-XX:+AlwaysPreTouch",
          "description": "운영자가 -XX:+AlwaysPreTouch를 지정한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "young",
          "to": "os",
          "kind": "request",
          "label": "미리 page fault",
          "description": "JVM initialization 단계에서 young 영역의 page에 미리 page fault를 낸다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "old",
          "to": "os",
          "kind": "request",
          "label": "미리 page fault",
          "description": "JVM initialization 단계에서 old 영역의 page에 미리 page fault를 낸다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "os",
          "to": "os",
          "kind": "control",
          "label": "page 할당받은 채 시작",
          "description": "page를 할당받은 상태로 시작하는 대신 JVM 로딩 타임이 길어진다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "page 할당 완료",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "로딩 길어짐",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        }
      ]
    },
    {
      "id": "s16",
      "title": "튜닝의 대부분은 young 크기를 G1 GC가 정하게 두는 것이다",
      "detail": [
        "디폴트 옵션과 `MaxGCPauseMillis`, `-Xmx`로 방향을 잡고, heap과 young generation 크기가 정해지는 방식, young GC·mixed GC가 목표를 넘을 때의 대응, back to back GC와 IHOP, full GC와 Sys 시간의 해결책을 따라왔습니다.",
        "G1 GC 튜닝의 대부분은 young generation 크기를 G1 GC가 자유롭게 조정할 수 있도록 두는 것과 이어져 있습니다. 옵션을 하나씩 손대기 전에 로그로 **young과 old 중 어디에 시간이 쓰이는지**부터 확인합니다."
      ],
      "enter": {
        "nodes": {
          "ops": {
            "status": "active",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "active",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "ops",
          "kind": "control",
          "label": "young · old 어디에 시간?",
          "description": "G1 GC 스레드의 로그로 young과 old 중 어디에 시간이 쓰이는지 먼저 확인한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "young",
          "kind": "control",
          "label": "크기를 G1 GC가 조정",
          "description": "G1 GC 스레드가 비율 범위 안에서 young 크기를 조정한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "범위 안에서 움직임",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "G1 GC는 디폴트 옵션을 두고 -XX:MaxGCPauseMillis와 -Xmx로 방향을 잡습니다. -Xmx와 -Xms를 같게 두면 OS와 메모리를 주고받는 delay가 줄어듭니다.",
      "young generation 크기는 -XX:G1NewSizePercent·-XX:G1MaxNewSizePercent 비율로 주고, -Xmn이나 -XX:NewRatio처럼 크기를 고정하거나 old에 묶는 옵션은 쓰지 않습니다.",
      "young GC가 지속적으로 목표를 넘으면 G1NewSizePercent를, 간헐적으로 spike를 치면 G1MaxNewSizePercent를 줄입니다.",
      "mixed GC는 young과 minimum·additional set을 initial GC pass에서 처리하고 시간이 남으면 optional set을 하나씩 더합니다. old 쪽에 시간을 많이 썼다면 G1MixedGCCountTarget을 늘리거나 G1MixedGCLiveThresholdPercent를 줄이거나 G1HeapWastePercent를 늘립니다.",
      "back to back GC가 이어지면 GCPauseIntervalMillis를 늘립니다. adaptive IHOP은 첫 mixed GC 때 old가 G1ReservePercent 바로 아래에 오도록 잡힙니다.",
      "객체 생성이 너무 빨라 full GC가 나면 heap·ConcGCThreads·G1ReservePercent·G1HeapRegionSize를 늘리고, System.gc()는 -XX:+ExplicitGCInvokesConcurrent나 -XX:+DisableExplicitGC로, Sys 시간이 크면 -XX:+AlwaysPreTouch와 THP off로 대응합니다."
    ],
    "commands": [
      "-XX:MaxGCPauseMillis",
      "-Xmx",
      "-XX:G1NewSizePercent",
      "-XX:G1MaxNewSizePercent",
      "-XX:G1MixedGCCountTarget",
      "-XX:G1HeapWastePercent",
      "-XX:GCPauseIntervalMillis",
      "-XX:InitiatingHeapOccupancyPercent",
      "-XX:G1ReservePercent",
      "-XX:+AlwaysPreTouch",
      "-Xlog:gc+cpu=info"
    ]
  }
}

export default lesson
