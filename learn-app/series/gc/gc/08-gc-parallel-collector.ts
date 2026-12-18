// 8장 Parallel GC: GC 스레드, PLAB와 Ergonomics — 사실은 content/gc-parallel-collector/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-parallel-collector",
  "category": "gc",
  "order": 8,
  "title": "Parallel GC: GC 스레드, PLAB와 Ergonomics",
  "subtitle": "Parallel GC가 GC 스레드 수를 정하는 방식과 힙 배치, PLAB, Ergonomics가 generation 크기를 조정하는 방식을 따라갑니다.",
  "section": "세대별 GC와 컬렉터",
  "nodes": [
    {
      "id": "cpu",
      "label": "CPU",
      "kind": "cpu",
      "x": 120,
      "y": 107,
      "sublabel": "core·h/w thread 수 N"
    },
    {
      "id": "ergo",
      "label": "크기 조정",
      "kind": "os",
      "x": 120,
      "y": 268,
      "sublabel": "Ergonomics"
    },
    {
      "id": "gc1",
      "label": "GC 스레드 1",
      "kind": "thread",
      "x": 360,
      "y": 129,
      "sublabel": "GC-thread-1"
    },
    {
      "id": "gc2",
      "label": "GC 스레드 2",
      "kind": "thread",
      "x": 360,
      "y": 493,
      "sublabel": "GC-thread-2"
    },
    {
      "id": "surv",
      "label": "Survivor",
      "kind": "memory",
      "x": 600,
      "y": 129,
      "sublabel": "to-survivor"
    },
    {
      "id": "old",
      "label": "Old",
      "kind": "memory",
      "x": 600,
      "y": 493,
      "sublabel": "old generation"
    },
    {
      "id": "eden",
      "label": "Eden",
      "kind": "memory",
      "x": 840,
      "y": 311,
      "sublabel": "young generation"
    }
  ],
  "edges": [
    {
      "id": "cpu-ergo",
      "from": "cpu",
      "to": "ergo"
    },
    {
      "id": "ergo-gc1",
      "from": "ergo",
      "to": "gc1"
    },
    {
      "id": "ergo-gc2",
      "from": "ergo",
      "to": "gc2"
    },
    {
      "id": "gc1-surv",
      "from": "gc1",
      "to": "surv"
    },
    {
      "id": "gc2-old",
      "from": "gc2",
      "to": "old"
    },
    {
      "id": "eden-surv",
      "from": "eden",
      "to": "surv"
    },
    {
      "id": "eden-old",
      "from": "eden",
      "to": "old"
    },
    {
      "id": "ergo-eden",
      "from": "ergo",
      "to": "eden"
    },
    {
      "id": "ergo-old",
      "from": "ergo",
      "to": "old"
    }
  ],
  "intro": {
    "problem": "GC 스레드 하나로 수집하면 core가 많아도 STW 동안 한 스레드만 일합니다. 여러 스레드가 같은 공간으로 객체를 복사하면 동기화가 필요하고, generation 크기를 사람이 매번 정하기도 어렵습니다.",
    "why": [
      "Parallel GC는 minor GC와 major GC를 모두 여러 GC 스레드로 병렬 수행하고, GC 스레드 수는 core 수 N으로 정합니다. GC 스레드마다 survivor와 old에 PLAB를 두어 동기화 없이 복사합니다.",
      "Parallel Collector Ergonomics는 Maximum GC pause time, Throughput, Footprint 목표를 위에서부터 차례로 맞추며 generation 크기를 늘리고 줄입니다."
    ],
    "goals": [
      "core 수 N으로 GC 스레드 수가 정해지는 과정",
      "GC 스레드가 자기 PLAB로 객체를 복사하는 모습",
      "pause time을 놓치면 하나만 줄이고 throughput을 놓치면 함께 늘리는 모습",
      "시작 직후 supplement로 더 크게 늘리는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "Parallel GC는 minor GC와 major GC를 모두 병렬로 한다",
      "detail": [
        "Parallel GC는 garbage collector 중 throughput이 가장 좋아 throughput collector라고 불리고, batch나 데이터 처리에 적절합니다. `-XX:+UseParallelGC`를 명시하면 Parallel GC로 동작하고, JDK 8까지는 server-class machine의 default GC였습니다.",
        "Serial GC와 비슷하지만 minor GC(=young GC)와 major GC(=full GC)를 모두 **여러 개의 GC 스레드**가 병렬로 수행합니다. 행동(behavior) 기반으로 튜닝할 수 있는 옵션을 제공해, Ergonomics가 가장 효용성 있게 동작하는 collector이기도 합니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "full GC",
                "tone": "new"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "young GC",
                "tone": "new"
              }
            ]
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "surv",
          "kind": "data",
          "label": "살아남은 객체",
          "description": "minor GC에서 살아남은 객체가 survivor로 복사된다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "eden",
          "to": "old",
          "kind": "data",
          "label": "promotion",
          "description": "오래 살아남은 객체가 old로 promotion된다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "gc1",
          "to": "gc1",
          "kind": "control",
          "label": "병렬",
          "description": "GC 스레드 1이 수집을 병렬로 나눠 맡는다",
          "apply": {
            "nodes": {
              "gc1": {
                "items": [
                  {
                    "id": "gc1-b",
                    "label": "병렬",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "2",
          "from": "gc2",
          "to": "gc2",
          "kind": "control",
          "label": "병렬",
          "description": "GC 스레드 2도 같은 수집을 함께 맡는다",
          "apply": {
            "nodes": {
              "gc2": {
                "items": [
                  {
                    "id": "gc2-b",
                    "label": "병렬",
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
      "id": "s2",
      "title": "old generation 병렬 수집은 이제 기본이다",
      "detail": [
        "초기의 Parallel GC는 young generation만 병렬로 수집하고 old generation은 serial로 수집해서, old도 병렬로 하려면 `-XX:+UseParallelOldGC`를 추가로 명시해야 했습니다.",
        "JDK 7u4부터는 `-XX:+UseParallelGC`만 줘도 이 옵션이 자동으로 켜집니다. 그 뒤 JDK 14에서 deprecated, JDK 15에서 obsoleted(넣어도 무시), JDK 16에서 expired(넣으면 JVM 시작 실패) 되었습니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "serial로 수집",
                "tone": "default"
              }
            ]
          },
          "eden": {
            "status": "removed",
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
          "label": "JDK 7u4부터 병렬",
          "description": "예전에는 old를 serial로 수집했고 JDK 7u4부터는 병렬이 기본이다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "7u4부터 병렬",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc2",
          "to": "gc2",
          "kind": "control",
          "label": "old도 병렬",
          "description": "`-XX:+UseParallelGC`만 줘도 old generation을 병렬로 수집한다",
          "apply": {
            "nodes": {
              "gc2": {
                "items": [
                  {
                    "id": "gc2-b",
                    "label": "old도 병렬",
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
      "id": "s3",
      "title": "GC 스레드 수는 core 수 N으로 정한다",
      "detail": [
        "디폴트 GC 스레드 수는 Ergonomics가 정합니다. 기준 N은 core 수이고, h/w thread를 쓰면 h/w thread 수입니다. 물리적으로 6 core라도 hyper-threading으로 12 h/w thread로 동작하면 12가 기준이고, 컨테이너에서는 컨테이너의 CPU 수(e.g. `--cpus`)에 따릅니다.",
        "N <= 8이면 GC 스레드 수는 N이고, N > 8이면 8 + (N-8) * 5 / 8(정수 나눗셈)입니다. N이 12이면 10, N이 16이면 13입니다."
      ],
      "note": "일부 시스템에서는 8 + (N-8) * 5 / 16으로 동작하지만, 오늘날의 시스템에서는 거의 해당 사항이 없습니다.",
      "enter": {
        "nodes": {
          "cpu": {
            "status": "idle",
            "items": [
              {
                "id": "cpu-b",
                "label": "N = 16",
                "tone": "new"
              }
            ]
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "ergo",
          "kind": "request",
          "label": "N = 16",
          "description": "core·hardware thread 수 N = 16을 확인한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ergo",
          "to": "ergo",
          "kind": "control",
          "label": "8 + 8 * 5 / 8",
          "description": "N이 8을 넘으면 8 + (N-8) * 5 / 8로 계산한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "8 + 8*5/8",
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
          "from": "ergo",
          "to": "gc1",
          "kind": "request",
          "label": "GC 스레드 13개",
          "description": "GC 스레드를 13개 만든다",
          "apply": {
            "nodes": {
              "gc1": {
                "items": [
                  {
                    "id": "gc1-b",
                    "label": "13개",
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
          "from": "ergo",
          "to": "gc2",
          "kind": "request",
          "label": "GC 스레드 13개",
          "description": "모든 GC 스레드가 같은 계산으로 정해진다"
        }
      ]
    },
    {
      "id": "s4",
      "title": "ParallelGCThreads로 직접 정할 수도 있다",
      "detail": [
        "강의에서 확인한 환경은 physical CPU 4개, logical CPU 8개였고, N = 8이라 `ParallelGCThreads`가 8로 잡혔습니다.",
        "`-XX:ParallelGCThreads=M`을 명시하면 계산 대신 이 값을 씁니다. default는 0, 즉 Ergonomics가 결정합니다. 한 machine에서 Java 프로세스를 여러 개 띄운다면 이 옵션으로 GC 스레드를 적절히 나눠야 합니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "idle",
            "items": [
              {
                "id": "cpu-b",
                "label": "logical 8",
                "tone": "new"
              }
            ]
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "ergo",
          "kind": "request",
          "label": "N = 8",
          "description": "강의 환경은 logical CPU 8개다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ergo",
          "to": "gc1",
          "kind": "request",
          "label": "N <= 8이면 N",
          "description": "N이 8 이하면 GC 스레드를 N개(8개) 쓴다",
          "apply": {
            "nodes": {
              "gc1": {
                "items": [
                  {
                    "id": "gc1-b",
                    "label": "8개",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "ergo",
          "to": "gc2",
          "kind": "request",
          "label": "N <= 8이면 N",
          "description": "`-XX:ParallelGCThreads`로 직접 지정하면 그 값을 쓴다"
        }
      ]
    },
    {
      "id": "s5",
      "title": "core가 많을수록 parallel collector가 유리하다",
      "detail": [
        "single-core processor에서는 serial collector와 차이가 없거나 오히려 좋지 않을 수 있습니다. 여러 GC 스레드로 동작하는 것을 목적으로 해서 동기화 오버헤드가 있기 때문입니다.",
        "dual-core에서는 중간에서 큰 크기의 힙을 쓰는 애플리케이션이면 serial보다 약간 낫고, multi-core에서는 serial보다 훨씬 우수합니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "idle",
            "items": [
              {
                "id": "cpu-b",
                "label": "multi-core",
                "tone": "committed"
              }
            ]
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc1",
          "to": "gc1",
          "kind": "control",
          "label": "동기화 오버헤드",
          "description": "GC 스레드끼리 동기화 오버헤드가 있어 single-core에서는 serial보다 나을 게 없다",
          "apply": {
            "nodes": {
              "gc1": {
                "items": [
                  {
                    "id": "gc1-b",
                    "label": "동기화 부담",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1",
          "from": "gc2",
          "to": "gc2",
          "kind": "control",
          "label": "동기화 오버헤드",
          "description": "multi-core에서는 serial collector보다 훨씬 우수하다",
          "apply": {
            "nodes": {
              "gc2": {
                "items": [
                  {
                    "id": "gc2-b",
                    "label": "동기화 부담",
                    "tone": "warn"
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
      "title": "Parallel GC는 old가 먼저, young이 뒤에 온다",
      "detail": [
        "Serial GC는 낮은 주소부터 young, old 순서로 놓지만, Parallel GC는 old가 먼저 오고 young이 뒤에 옵니다. 두 GC 모두 max heap 전체를 reserved로 잡아 두고 그중 일부만 committed로 씁니다.",
        "초기 Parallel GC는 young GC만 parallel(PS Scavenge, PSYoungGen)이었고 full GC는 single(PSOldGen)이었습니다. 이후 full GC도 parallel(PS MarkSweep, ParOldGen)이 되었습니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "낮은 주소",
                "tone": "new"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "높은 주소",
                "tone": "new"
              }
            ]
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
          "label": "",
          "description": "old가 낮은 주소에 오고 reserved 중 일부만 committed된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-n",
                    "label": "일부만 committed",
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
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "",
          "description": "young은 높은 주소에 eden·from·to 순서로 온다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-n",
                    "label": "eden·from·to",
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
      "title": "young-old 경계는 시작할 때 고정된다",
      "detail": [
        "구조 차이는 `UseAdaptiveGCBoundary` 때문에 생겼습니다. young-old boundary가 유동적으로 움직이게 하는 옵션이고 default는 false였습니다.",
        "이 옵션은 JDK 15에서 obsoleted, JDK 16에서 expired 되었고, 그 뒤로 young-old boundary는 시작할 때 정해진 뒤 움직이지 않습니다. HotSpot 소스 주석에도 generation boundary가 fixed after startup이라고 적혀 있습니다."
      ],
      "note": "강의에서는 경계가 고정된 버전이 JDK 15가 아니라 16일 수도 있다고 하였습니다.",
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
          "label": "경계 고정",
          "description": "young-old 경계는 시작할 때 고정된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "경계 고정",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "경계 고정",
          "description": "young 쪽 경계도 시작한 뒤 움직이지 않는다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "경계 고정",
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
      "id": "s8",
      "title": "GC 스레드마다 survivor와 old에 PLAB를 가진다",
      "detail": [
        "young GC 때 객체를 to-survivor로 옮기거나 old로 promotion 할 때, GC 스레드끼리 같은 공간을 두고 동기화하지 않도록 각 GC 스레드가 survivor와 old generation에 자기만의 **PLAB**를 가집니다.",
        "TLAB와 비슷하지만, TLAB는 application thread에게 할당된다는 점이 다릅니다. 기본 크기는 `OldPLABSize` 1024 heap words, `YoungPLABSize` 4096 heap words입니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": [
              {
                "id": "surv-b",
                "label": "PLAB",
                "tone": "new"
              }
            ]
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "PLAB",
                "tone": "new"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc1",
          "to": "surv",
          "kind": "data",
          "label": "자기 PLAB에 복사",
          "description": "GC 스레드 1이 survivor의 자기 PLAB에 동기화 없이 복사한다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-n",
                    "label": "동기화 없음",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1",
          "from": "gc2",
          "to": "old",
          "kind": "data",
          "label": "자기 PLAB에 복사",
          "description": "GC 스레드 2가 old의 자기 PLAB에 동기화 없이 복사한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-n",
                    "label": "동기화 없음",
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
      "id": "s9",
      "title": "살아 있는 객체는 to-survivor나 old로 복사된다",
      "detail": [
        "각 GC 스레드는 자신이 담당하는 GC root에서 시작해 mark-copy 방식으로 동작합니다. 살아 있는 객체는 보통 to-survivor로 복사하고, age가 다 찼거나 survivor에 공간이 없으면 old generation으로 복사합니다.",
        "복사할 곳이 어디든 할당 방법은 PLAB 안에 할당, direct 할당, refill 후 할당 세 가지로 같습니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "gc1": {
            "status": "idle",
            "items": []
          },
          "gc2": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "살아 있는 객체",
                "tone": "new"
              }
            ]
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "surv",
          "kind": "data",
          "label": "to-survivor로",
          "description": "살아 있는 객체는 to-survivor의 PLAB 안에 할당된다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-b",
                    "label": "PLAB 안에 할당",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "eden",
          "to": "old",
          "kind": "data",
          "label": "age가 다 차면 old로",
          "description": "age가 다 찼거나 survivor에 공간이 없으면 old로 복사된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "promotion",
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
      "id": "s10",
      "title": "Ergonomics는 세 목표를 위에서부터 차례로 맞춘다",
      "detail": [
        "Parallel GC는 행동 기반 튜닝이 가능합니다. Ergonomics는 1순위 Maximum GC pause time(`-XX:MaxGCPauseMillis=N`, default no limit), 2순위 Throughput(`-XX:GCTimeRatio=N`, default 99), 3순위 Footprint(`-XmxN`, default physical memory의 1/4)를 위에서부터 차례로 충족시킵니다.",
        "pause time 목표를 못 맞추면 generation size를 줄이고, pause time은 맞췄지만 throughput을 못 맞추면 늘립니다. 둘 다 맞췄을 때에만 footprint를 위해 heap size를 조금씩 줄입니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": [
              {
                "id": "ergo-n",
                "label": "매번 확인",
                "tone": "default"
              }
            ]
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "eden",
          "kind": "control",
          "label": "pause time → throughput",
          "description": "Ergonomics가 매 collection 뒤 pause time 목표부터 확인한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ergo",
          "to": "old",
          "kind": "control",
          "label": "둘 다 맞으면 footprint",
          "description": "pause time과 throughput을 모두 맞추면 footprint를 위해 heap을 줄인다"
        }
      ]
    },
    {
      "id": "s11",
      "title": "pause time 목표를 놓치면 한 generation만 줄인다",
      "detail": [
        "max pause-time goal을 놓치면 두 generation을 동시에 줄이지 않고 한 번에 하나만 줄입니다. 둘 다 놓쳤다면 pause time이 더 길었던 generation부터 줄입니다. 축소 비율은 확장 비율 20%를 `-XX:AdaptiveSizeDecrementScaleFactor=N`(default 4)으로 나눈 5%입니다.",
        "goal을 너무 빡빡하게 잡으면 GC가 더 자주 일어나 Throughput이 줄고, 곧 죽을 객체까지 살아 있는 상태로 수집되어 GC time이 오히려 길어질 수 있습니다."
      ],
      "note": "강의에서는 throughput collector라서 줄일 때는 신중하게 하나씩 줄이는 것이 아닐까 하였습니다.",
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "pause 더 김",
                "tone": "warn"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "old",
          "kind": "error",
          "label": "pause time 놓침",
          "description": "pause time 목표를 놓쳤다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ergo",
          "to": "old",
          "kind": "control",
          "label": "old만 5% 축소",
          "description": "pause가 더 긴 old만 5% 줄인다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "5% 축소",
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
      "id": "s12",
      "title": "throughput 목표를 놓치면 두 generation을 함께 늘린다",
      "detail": [
        "throughput goal을 놓치면 두 generation을 동시에, 더 적극적으로 늘립니다. 최종 증가 %는 total GC time 대비 각 generation을 수집한 시간 비율로 정해집니다.",
        "young time : old time = 1:3이고 `-XX:YoungGenerationSizeIncrement=20`, `-XX:TenuredGenerationSizeIncrement=20`이면 20%를 1/4과 3/4로 나눠 young은 5%, old는 15% 늘어납니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "eden",
          "kind": "error",
          "label": "throughput 놓침",
          "description": "throughput 목표를 놓쳤다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ergo",
          "to": "eden",
          "kind": "control",
          "label": "young 5% 증가",
          "description": "GC 시간 비율 1:3에 따라 young을 5% 늘린다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "+5%",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "ergo",
          "to": "old",
          "kind": "control",
          "label": "old 15% 증가",
          "description": "old는 15% 늘린다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "+15%",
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
      "id": "s13",
      "title": "시작 직후에는 supplement로 더 공격적으로 늘린다",
      "detail": [
        "시작하고 얼마 되지 않아 generation을 늘려야 하면 increment에 supplement가 더해집니다. `-XX:YoungGenerationSizeSupplement=N`의 default는 80%라서, 처음에는 20%에 80%가 더해져 100%까지 늘릴 수 있습니다.",
        "supplement는 `-XX:YoungGenerationSizeSupplementDecay=M`(default 8)번의 minor GC마다 절반으로 줄어 증가 비율이 점점 20%에 가까워집니다. old는 `-XX:TenuredGenerationSizeSupplementDecay=L`(default 2)번의 full GC마다 같은 방식으로 줄어듭니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "20% + 80%",
                "tone": "new"
              }
            ]
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "eden",
          "kind": "control",
          "label": "최대 100% 증가",
          "description": "시작 직후에는 20%에 supplement 80%를 더해 young을 최대 100%까지 늘린다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "100%까지",
                    "tone": "committed"
                  },
                  {
                    "id": "eden-n",
                    "label": "8번마다 절반",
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
          "from": "ergo",
          "to": "old",
          "kind": "control",
          "label": "old도 supplement 80%",
          "description": "old도 supplement 80%로 늘리고 full GC 2번마다 절반으로 줄인다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-n",
                    "label": "full GC 2번마다 절반",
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
      "id": "s14",
      "title": "크기를 고정하면 UseAdaptiveSizePolicy가 힘을 잃는다",
      "detail": [
        "`-XX:+UseParallelGC`를 지정하면 `UseAdaptiveSizePolicy`도 함께 켜져, 목표에 맞는 최적화를 Ergonomics에게 맡깁니다. heap size를 따로 주지 않으면 initial은 machine memory의 1/64, maximum은 1/4, maximum young은 maximum heap의 1/3입니다.",
        "다만 `-Xmx`와 `-Xms`를 같게 하거나 `-XX:MaxNewSize`와 `-XX:NewSize`를 같게 하면(또는 `-XmnN`) young/old generation 크기가 고정되어 Ergonomics가 조정할 여지가 줄어듭니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "고정",
                "tone": "default"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "고정",
                "tone": "default"
              }
            ]
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "eden",
          "kind": "error",
          "label": "-Xms = -Xmx면 조정 못 함",
          "description": "-Xms와 -Xmx가 같으면 Ergonomics가 크기를 조정하지 못한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "영향력 감소",
                    "tone": "warn"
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
      "title": "행동 기반 튜닝이면 -Xms와 -Xmx를 다르게?",
      "detail": [
        "Parallel GC를 쓰는 것은 batch나 데이터 처리처럼 throughput이 중요한 작업을 위한 것입니다. 일반적인 백엔드 애플리케이션에서는 `-Xmx`와 `-Xms`를 똑같이 두기를 권장하지만, 대신 low-level 튜닝이 필요할 수 있습니다.",
        "강의에서는 Parallel GC로 간단히 행동 기반 튜닝을 하려면 `-Xmx`와 `-Xms`를 다르게 주는 것이 맞지 않을지, 그리고 두 goal을 애매하게 잡으면 heap이 늘었다 줄었다를 반복해 성능에 나쁜 영향을 주지 않을지를 생각해 볼 부분으로 남겼습니다."
      ],
      "enter": {
        "nodes": {
          "cpu": {
            "status": "removed",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "gc1": {
            "status": "removed",
            "items": []
          },
          "gc2": {
            "status": "removed",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "eden",
          "kind": "control",
          "label": "늘림",
          "description": "-Xmx와 -Xms를 다르게 주면 Ergonomics가 heap을 늘릴 수 있다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "+",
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
          "from": "ergo",
          "to": "eden",
          "kind": "control",
          "label": "줄임",
          "description": "goal을 애매하게 잡으면 heap이 늘었다 줄었다를 반복할 수 있다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "−",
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
      "JDK 7u4부터는 `-XX:+UseParallelGC`만 줘도 old generation까지 병렬로 수집합니다.",
      "GC 스레드 수는 N이 8 이하면 N, 넘으면 8 + (N-8) * 5 / 8이고, `-XX:ParallelGCThreads`로 직접 정할 수 있습니다.",
      "Parallel GC는 old가 낮은 주소, young이 높은 주소에 오고, young-old 경계는 시작할 때 고정됩니다.",
      "GC 스레드마다 PLAB를 두어 to-survivor나 old로 복사할 때 동기화하지 않습니다.",
      "Ergonomics는 pause time 목표를 놓치면 한 generation만 줄이고, throughput 목표를 놓치면 두 generation을 함께 늘립니다.",
      "`-Xmx`와 `-Xms`를 같게 하거나 NewSize와 MaxNewSize를 같게 하면 `UseAdaptiveSizePolicy`의 영향력이 줄어듭니다."
    ],
    "commands": [
      "-XX:+UseParallelGC",
      "-XX:ParallelGCThreads=M",
      "-XX:MaxGCPauseMillis=N",
      "-XX:GCTimeRatio=N",
      "-XX:+UseAdaptiveSizePolicy"
    ]
  }
}

export default lesson
