// 14장 ZGC 핵심 요약과 튜닝 옵션 — 사실은 content/gc-zgc-summary/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-zgc-summary",
  "category": "gc",
  "order": 14,
  "title": "ZGC 핵심 요약과 튜닝 옵션",
  "subtitle": "ZGC의 특징과 generational ZGC로 바뀐 과정을 짚고, -Xmx·SoftMaxHeapSize, uncommit, OS large page, ConcGCThreads 옵션이 힙과 OS 사이에서 무엇을 바꾸는지 따라갑니다.",
  "section": "ZGC와 Metaspace",
  "nodes": [
    {
      "id": "app",
      "label": "애플리케이션",
      "kind": "thread",
      "x": 130,
      "y": 305,
      "sublabel": "객체 생성"
    },
    {
      "id": "zgc",
      "label": "ZGC",
      "kind": "thread",
      "x": 450,
      "y": 107,
      "w": 200,
      "sublabel": "GC 스레드"
    },
    {
      "id": "heap",
      "label": "힙",
      "kind": "memory",
      "x": 450,
      "y": 305,
      "w": 200,
      "sublabel": "-Xmx"
    },
    {
      "id": "os",
      "label": "OS",
      "kind": "os",
      "x": 800,
      "y": 305,
      "w": 200,
      "sublabel": "메모리 · page"
    },
    {
      "id": "tlb",
      "label": "TLB",
      "kind": "cpu",
      "x": 800,
      "y": 504,
      "sublabel": "TLB miss"
    }
  ],
  "edges": [
    {
      "id": "app-heap",
      "from": "app",
      "to": "heap"
    },
    {
      "id": "zgc-heap",
      "from": "zgc",
      "to": "heap"
    },
    {
      "id": "heap-os",
      "from": "heap",
      "to": "os"
    },
    {
      "id": "os-tlb",
      "from": "os",
      "to": "tlb"
    }
  ],
  "intro": {
    "problem": "concurrent GC인 ZGC는 GC 중에도 객체가 계속 생성되어, -Xmx가 빠듯하면 GC가 끝나기 전에 힙이 가득 찰 수 있습니다. 쓰지 않는 메모리를 uncommit 해 두면 다시 쓸 때 OS에서 다시 commit 해야 해 latency에 좋지 않은 영향을 줄 수 있습니다.",
    "why": [
      "ZGC는 latency를 최소화하는 것에 최적화된 GC입니다. heap size에 상관없이 STW(pause)가 항상 1ms 이하이고, generation 크기·GC threads 수·tenuring threshold를 스스로 조정하므로 직접 손댈 옵션이 많지 않습니다.",
      "그래도 -Xmx로 GC 중에 생성될 객체만큼 여유를 두고, -XX:SoftMaxHeapSize로 평소 운영할 범위를 정하며, -XX:-ZUncommit이나 -Xmx와 -Xms를 같게 두어 uncommit을 막을 수 있습니다.",
      "OS가 large page를 사용하도록 하면 관리할 page 수가 줄고 TLB miss를 줄일 수 있어 ZGC의 throughput, latency, start time에 도움이 됩니다."
    ],
    "goals": [
      "ZGC가 marking·relocation 하는 동안에도 객체가 생기는 모습",
      "JDK 버전별로 generational ZGC로 바뀌는 과정",
      "-Xmx 여유와 SoftMaxHeapSize 범위",
      "uncommit으로 OS에 돌려준 메모리를 다시 commit 하는 흐름",
      "large page로 page 수가 줄어드는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "latency를 최소화하는 데 맞춘 GC",
      "detail": [
        "ZGC는 latency를 최소화하는 것에 최적화된 GC입니다. heap size에 상관없이 STW(pause)가 항상 **1ms 이하**이고, 힙 사이즈 수백 MB부터 16TB까지 커버합니다.",
        "marking뿐만 아니라 relocation 또한 대부분 concurrent하게 진행합니다. 그래서 GC가 도는 동안에도 애플리케이션은 힙에 객체를 계속 만듭니다. `-XX:+UseZGC` 옵션을 통해 실행합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "-XX:+UseZGC",
          "description": "-XX:+UseZGC 옵션으로 ZGC가 켜진다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "-XX:+UseZGC",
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
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "객체 생성",
          "description": "애플리케이션이 힙에 객체를 생성한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "marking · relocation",
          "description": "ZGC가 marking과 relocation을 대부분 concurrent하게 진행한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-n",
                    "label": "대부분 concurrent",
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
      "id": "s2",
      "title": "부하에 따라 스스로 설정을 바꾼다",
      "detail": [
        "ZGC는 애플리케이션의 동작 부하에 따라 스스로 설정을 변경합니다.",
        "바꾸는 것은 **generation 크기**, **GC threads 수**, 그리고 언제 old generation으로 승격시킬지 판단하는 **tenuring threshold**입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": [
              {
                "id": "zgc-b",
                "label": "-XX:+UseZGC",
                "tone": "new"
              }
            ]
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "동작 부하",
          "description": "애플리케이션이 동작하며 힙에 부하를 만든다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "스스로 조정",
          "description": "ZGC가 부하에 따라 generation 크기, GC threads 수, tenuring threshold를 스스로 조정한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-g",
                    "label": "generation 크기",
                    "tone": "default"
                  },
                  {
                    "id": "zgc-t",
                    "label": "GC threads 수",
                    "tone": "default"
                  },
                  {
                    "id": "zgc-h",
                    "label": "tenuring threshold",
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
      "title": "non-generational에서 generational ZGC로",
      "detail": [
        "JDK 11에서 실험 기능(non-generational ZGC)으로 처음 추가되었고, JDK 15에서 production ready로 선언되었습니다. JDK 21에 generational ZGC가 포함되어 young generation을 더 자주 수집하게 되었고, 이때는 `-XX:+UseZGC -XX:+ZGenerational`을 함께 명시해야 했습니다.",
        "JDK 23에서 generational 모드가 디폴트가 되고, JDK 24에서 non-generational 모드가 제거되었습니다. `ZGenerational` 옵션도 obsolete 되어 넣어도 경고만 출력되고, `-XX:+UseZGC`만 주면 generational ZGC로 동작합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "JDK 11",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 11 실험",
          "description": "JDK 11에서 ZGC가 non-generational 실험 기능으로 처음 추가된다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 11 실험",
                    "tone": "default"
                  },
                  {
                    "id": "zgc-n",
                    "label": "non-generational",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "JDK 15",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 15 production",
          "description": "JDK 15에서 ZGC가 production ready로 선언된다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 15 production",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "JDK 21",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 21 generational",
          "description": "JDK 21에서는 -XX:+UseZGC -XX:+ZGenerational을 함께 명시해야 generational ZGC를 쓴다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 21 generational",
                    "tone": "new"
                  },
                  {
                    "id": "zgc-n",
                    "label": "+ZGenerational",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "JDK 21",
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "young generation 더 자주 수집",
          "description": "generational ZGC가 young generation을 더 자주 수집한다"
        },
        {
          "id": "e5",
          "time": "JDK 24",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 24",
          "description": "JDK 24에서 non-generational 모드가 제거되어 -XX:+UseZGC만 주면 generational ZGC로 동작한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 24",
                    "tone": "committed"
                  },
                  {
                    "id": "zgc-n",
                    "label": "generational만",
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
      "title": "GC 중에도 객체가 생겨 힙이 가득 찰 수 있다",
      "detail": [
        "ZGC는 현재 객체의 생성 속도를 고려해서 언제 GC를 트리거할지 결정합니다. 그런데 concurrent GC라 GC가 트리거된 뒤 끝날 때까지도 애플리케이션이 객체를 계속 생성합니다.",
        "그래서 그 사이 힙 사용량은 계속 늘어납니다. `-Xmx`가 빠듯하면 GC가 끝나기 전에 힙이 가득 찰 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "트리거",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "GC 트리거",
          "description": "ZGC가 객체 생성 속도를 고려해 GC를 트리거한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "GC 트리거",
                    "tone": "new"
                  },
                  {
                    "id": "zgc-n",
                    "label": "생성 속도로 판단",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "GC 중",
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "mark · relocation",
          "description": "ZGC가 힙에서 marking과 relocation을 진행한다"
        },
        {
          "id": "e3",
          "time": "GC 중",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "GC 중에도 객체 생성",
          "description": "GC가 도는 동안에도 애플리케이션이 객체를 계속 생성한다"
        },
        {
          "id": "e4",
          "time": "GC 끝나기 전",
          "from": "heap",
          "to": "heap",
          "kind": "error",
          "label": "가득 참",
          "description": "-Xmx가 빠듯해 GC가 끝나기 전에 힙이 가득 찬다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "가득 참",
                    "tone": "expired"
                  },
                  {
                    "id": "heap-n",
                    "label": "GC가 끝나기 전에",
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
      "id": "s5",
      "title": "생성될 객체만큼 -Xmx에 여유를 둔다",
      "detail": [
        "ZGC 튜닝에서 가장 중요한 옵션은 `-Xmx`입니다. GC가 끝날 때까지 생성될 객체만큼 여유를 두면, 힙이 가득 차기 전에 GC가 끝나 메모리를 회수합니다.",
        "heap size가 클수록 ZGC 성능에는 좋습니다. 하지만 메모리 낭비 또한 무시할 수는 없습니다."
      ],
      "note": "heap size가 클수록 ZGC 성능에는 좋지만, 메모리 낭비 또한 무시할 수는 없습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "트리거",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "GC 트리거",
          "description": "ZGC가 GC를 트리거한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "GC 트리거",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "GC 중",
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "mark · relocation",
          "description": "ZGC가 힙에서 marking과 relocation을 진행한다"
        },
        {
          "id": "e3",
          "time": "GC 중",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "GC 중에도 객체 생성",
          "description": "GC가 도는 동안에도 애플리케이션이 객체를 계속 생성한다"
        },
        {
          "id": "e4",
          "time": "GC 중",
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "OK",
          "description": "여유를 둔 -Xmx 안에서 힙이 가득 차지 않고 버틴다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "OK",
                    "tone": "committed"
                  },
                  {
                    "id": "heap-n",
                    "label": "여유 안에서",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "GC 완료",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "GC 완료",
          "description": "GC가 끝나 ZGC가 메모리를 회수한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "GC 완료",
                    "tone": "committed"
                  },
                  {
                    "id": "zgc-n",
                    "label": "메모리 회수",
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
      "id": "s6",
      "title": "SoftMaxHeapSize는 평소 운영 범위의 상한선",
      "detail": [
        "`-XX:SoftMaxHeapSize`는 max heap size의 soft 상한선입니다. ZGC는 최대한 `SoftMaxHeapSize`를 넘지 않으려고 하지만, heap이 부족하면 넘어서 `-Xmx`까지도 사용합니다. 예를 들어 `-Xmx5g -XX:SoftMaxHeapSize=4g`이면 평소에는 4g 안에서, 부족할 때만 4g에서 5g 사이를 씁니다.",
        "디폴트 값은 0이고 이때는 `-Xmx`와 같은 값으로 잡힙니다. `-Xmx`(또는 `MaxRAMPercentage`)를 지정하지 않으면 max heap size의 90%로 잡습니다(OpenJDK 25 zArguments.cpp 기준)."
      ],
      "note": "`-Xmx`와 `-Xms`를 다르게 준 경우에 의미가 있습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "-Xmx5g",
                "tone": "new"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "평소",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "평소 객체 생성",
          "description": "평소에는 애플리케이션이 만든 객체를 ZGC가 SoftMaxHeapSize인 4g 안에서 운영한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "SoftMax 4g",
                    "tone": "committed"
                  },
                  {
                    "id": "heap-n",
                    "label": "평소 운영 범위",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "힙 부족",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "힙이 부족할 때",
          "description": "힙이 부족하면 4g를 넘어 -Xmx인 5g까지 힙을 사용한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "5g까지",
                    "tone": "warn"
                  },
                  {
                    "id": "heap-n",
                    "label": "-Xmx까지 사용",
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
      "id": "s7",
      "title": "쓰지 않는 메모리를 OS에 돌려주면 다시 commit 해야 한다",
      "detail": [
        "ZGC는 기본적으로 쓰지 않는 메모리를 uncommit 해서 OS에 반환합니다. `-XX:ZUncommitDelay`로 메모리가 얼마 동안 쓰이지 않을 때 uncommit 할지 정하고, 디폴트 값은 300초입니다.",
        "메모리를 효율적으로 쓰기에는 좋지만, uncommit 된 메모리를 다시 쓰려면 OS에서 다시 commit 해야 하므로 GC로 인한 latency에는 좋지 않은 영향을 줄 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "committed",
                "tone": "new"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "사용하지 않음",
          "description": "힙의 메모리가 ZUncommitDelay(디폴트 300초) 동안 쓰이지 않는다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "사용하지 않음",
                    "tone": "default"
                  },
                  {
                    "id": "heap-n",
                    "label": "300초 동안 미사용",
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
          "from": "heap",
          "to": "os",
          "kind": "data",
          "label": "uncommit · OS에 반환",
          "description": "ZGC가 쓰지 않는 메모리를 uncommit 해서 OS에 반환한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "반환받음",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "메모리 효율 좋음",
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
          "to": "heap",
          "kind": "request",
          "label": "다시 필요",
          "description": "애플리케이션이 반환된 메모리를 다시 필요로 한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "heap",
          "to": "os",
          "kind": "request",
          "label": "다시 commit",
          "description": "힙이 OS에서 메모리를 다시 commit 해야 해서 latency에 영향을 준다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "다시 commit",
                    "tone": "warn"
                  },
                  {
                    "id": "heap-n",
                    "label": "latency에 영향",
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
      "id": "s8",
      "title": "uncommit을 끄거나 -Xmx와 -Xms를 같게 둔다",
      "detail": [
        "`-XX:-ZUncommit`으로 uncommit 기능을 명시적으로 끌 수 있습니다. `-Xmx`와 `-Xms`를 동일하게 설정하면 암묵적으로 uncommit을 막을 수 있습니다.",
        "latency를 극도로 낮추기를 원한다면 `-Xmx` = `-Xms`에 `-XX:+AlwaysPreTouch`를 더합니다. Oracle 문서에 따르면 `-XX:+AlwaysPreTouch`는 애플리케이션이 시작하기 전에 힙 메모리를 미리 page-in 해 두는 옵션입니다."
      ],
      "note": "latency가 중요한 서비스라면 `-Xmx`와 `-Xms`를 같게 두는 것부터 고려할 수 있습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "-Xms = -Xmx",
                "tone": "new"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "os",
          "to": "heap",
          "kind": "control",
          "label": "시작 전에 page-in",
          "description": "-XX:+AlwaysPreTouch가 애플리케이션 시작 전에 힙 메모리를 미리 page-in 해 둔다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "AlwaysPreTouch",
                    "tone": "committed"
                  },
                  {
                    "id": "heap-n",
                    "label": "시작 전 page-in",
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
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "-XX:-ZUncommit",
          "description": "-XX:-ZUncommit으로 uncommit을 꺼서 힙이 메모리를 OS에 돌려주지 않는다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "-XX:-ZUncommit",
                    "tone": "committed"
                  },
                  {
                    "id": "heap-n",
                    "label": "반환 안 함",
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
          "to": "heap",
          "kind": "request",
          "label": "객체 생성",
          "description": "애플리케이션이 다시 commit 할 필요 없이 힙에 객체를 생성한다"
        }
      ]
    },
    {
      "id": "s9",
      "title": "같은 16GB라도 2MB page면 page 수가 512분의 1",
      "detail": [
        "heap size가 16GB일 때 default page(4KB)로는 **4,194,304**개, large page(2MB)로는 **8,192**개가 필요합니다. 관리할 page 수가 512분의 1로 줄어듭니다.",
        "large page로 동작하게 되면 TLB miss를 줄일 수 있어, ZGC의 throughput, latency, start time에 도움이 됩니다. 이 튜닝은 G1 GC에도 도움이 됩니다."
      ],
      "note": "강의에서는 튜닝이 약간 복잡하다는 것 빼고는 단점이 없다고 하였습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "16GB",
                "tone": "new"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "heap",
          "to": "os",
          "kind": "control",
          "label": "4KB page 4,194,304개",
          "description": "16GB 힙을 default page(4KB)로 나누면 4,194,304개가 필요하다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "4KB",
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
          "from": "heap",
          "to": "os",
          "kind": "control",
          "label": "2MB page 8,192개",
          "description": "large page(2MB)로는 8,192개로 page 수가 512분의 1로 줄어든다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "2MB",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "512분의 1",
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
          "from": "os",
          "to": "tlb",
          "kind": "control",
          "label": "TLB miss 감소",
          "description": "large page로 동작하면 TLB miss를 줄일 수 있다",
          "apply": {
            "nodes": {
              "tlb": {
                "items": [
                  {
                    "id": "tlb-b",
                    "label": "TLB miss 감소",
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
      "id": "s10",
      "title": "OS pool 등록과 JVM 옵션, 두 군데를 설정한다",
      "detail": [
        "Linux 기준으로 먼저 필요한 메모리를 산정합니다. heap 16GB + non heap 2GB이면 9,216 large pages입니다. 그다음 OS의 large page pool에 등록합니다(`nr_hugepages`에 9216을 쓰고 `cat`으로 확인).",
        "마지막으로 `-XX:+UseLargePages`(디폴트 값 false)를 통해 자바 애플리케이션이 large page pool을 사용하도록 설정합니다."
      ],
      "note": "OS 쪽 pool 등록과 JVM 옵션 두 군데를 모두 설정해야 large page를 사용합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "16GB",
                "tone": "new"
              }
            ]
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "os",
          "to": "os",
          "kind": "control",
          "label": "nr_hugepages 9216",
          "description": "nr_hugepages에 9216을 써서 OS의 large page pool에 등록한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "nr_hugepages 9216",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "pool 등록",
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
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "-XX:+UseLargePages",
          "description": "-XX:+UseLargePages로 자바 애플리케이션이 large page pool을 사용하도록 설정한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "-XX:+UseLargePages",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "heap",
          "to": "os",
          "kind": "control",
          "label": "large page pool 사용",
          "description": "힙이 OS의 large page pool에서 2MB page를 사용한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "2MB",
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
          "from": "os",
          "to": "tlb",
          "kind": "control",
          "label": "TLB miss 감소",
          "description": "large page로 동작하면 TLB miss를 줄일 수 있다",
          "apply": {
            "nodes": {
              "tlb": {
                "items": [
                  {
                    "id": "tlb-b",
                    "label": "TLB miss 감소",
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
      "title": "ConcGCThreads를 직접 쓸 일은 줄었다",
      "detail": [
        "`-XX:ConcGCThreads`는 concurrent GC 스레드 수를 수동으로 조정하는 옵션입니다. JDK 17부터 ZGC는 concurrent GC threads 수를 동적으로 조정할 수 있게 되어, 수동으로 조정할 이유가 더 줄었습니다.",
        "generational ZGC 모드에서는 이 옵션을 직접 쓸 일이 거의 없습니다. non-generational ZGC에 비해 더 유연한 구현 방식을 가지고 있기 때문입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "동작 부하",
          "description": "애플리케이션이 동작하며 힙에 부하를 만든다"
        },
        {
          "id": "e2",
          "time": "JDK 17",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "GC threads 수 조정",
          "description": "JDK 17부터 ZGC가 concurrent GC threads 수를 동적으로 조정한다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "GC threads 수 조정",
                    "tone": "committed"
                  },
                  {
                    "id": "zgc-n",
                    "label": "JDK 17부터 동적",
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
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "concurrent GC",
          "description": "ZGC가 조정한 스레드 수로 concurrent GC를 진행한다"
        }
      ]
    },
    {
      "id": "s12",
      "title": "판단할 것은 -Xmx의 여유와 uncommit 허용 여부",
      "detail": [
        "ZGC는 generation 크기, GC threads 수, tenuring threshold를 스스로 조정하므로 직접 손댈 옵션이 많지 않습니다.",
        "결국 `-Xmx`를 얼마나 여유 있게 잡을지와 uncommit을 허용할지가 중요한 판단이 되는 것 같습니다. large page는 OS와 JVM 두 군데를 설정해 page 수를 줄이는 튜닝입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "tlb": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "heap",
          "kind": "request",
          "label": "GC 중에도 객체 생성",
          "description": "GC가 도는 동안에도 애플리케이션이 객체를 계속 생성한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "zgc",
          "to": "heap",
          "kind": "control",
          "label": "mark · relocation",
          "description": "ZGC가 힙에서 marking과 relocation을 진행한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "-Xmx 여유",
          "description": "GC가 끝날 때까지 버티도록 -Xmx를 얼마나 여유 있게 잡을지 판단한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "-Xmx 여유",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "heap",
          "to": "os",
          "kind": "control",
          "label": "uncommit 허용?",
          "description": "쓰지 않는 메모리를 OS에 uncommit 하도록 허용할지 판단한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "판단",
                    "tone": "warn"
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
      "ZGC는 STW(pause)가 항상 1ms 이하이고, marking뿐만 아니라 relocation도 대부분 concurrent하게 진행합니다.",
      "JDK 21에 generational ZGC가 포함되었고, JDK 23에서 디폴트 모드가 되었으며, JDK 24부터는 -XX:+UseZGC만 주면 generational ZGC로 동작합니다.",
      "GC 중에도 객체가 생성되므로 -Xmx를 여유 있게 잡는 것이 가장 중요하고, -XX:SoftMaxHeapSize는 평소 운영 범위의 soft 상한선입니다.",
      "uncommit은 메모리 효율에는 좋지만 latency에는 좋지 않을 수 있어, -XX:-ZUncommit이나 -Xmx와 -Xms를 같게 두어 막을 수 있습니다.",
      "large page는 OS의 large page pool 등록과 -XX:+UseLargePages 두 군데를 설정하며, 16GB 힙에서 page 수가 512분의 1로 줄어듭니다.",
      "JDK 17부터 ZGC가 concurrent GC threads 수를 동적으로 조정해 -XX:ConcGCThreads를 직접 쓸 일이 줄었습니다."
    ],
    "commands": [
      "-XX:+UseZGC",
      "-Xmx5g -XX:SoftMaxHeapSize=4g",
      "-XX:-ZUncommit",
      "-XX:ZUncommitDelay",
      "-XX:+AlwaysPreTouch",
      "-XX:+UseLargePages",
      "-XX:ConcGCThreads",
      "echo 9216 > /sys/kernel/mm/hugepages/hugepages-2048kB/nr_hugepages",
      "cat /sys/kernel/mm/hugepages/hugepages-2048kB/nr_hugepages"
    ]
  }
}

export default lesson
