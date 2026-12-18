// 10장 G1 GC concurrent marking: SATB, pre-write barrier와 TAMS — 사실은 content/gc-g1-concurrent-marking/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-g1-concurrent-marking",
  "category": "gc",
  "order": 10,
  "title": "G1 GC concurrent marking: SATB, pre-write barrier와 TAMS",
  "subtitle": "old 객체를 애플리케이션과 동시에 marking할 때 생기는 오판과, 이를 막는 pre-write barrier·SATB buffer·mark stack·TAMS를 따라갑니다.",
  "section": "G1 GC",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 120,
      "y": 139,
      "sublabel": "mutator thread"
    },
    {
      "id": "lsatb",
      "label": "SATB 버퍼",
      "kind": "memory",
      "x": 360,
      "y": 139,
      "sublabel": "local SATB buffer"
    },
    {
      "id": "gsatb",
      "label": "전역 SATB",
      "kind": "memory",
      "x": 600,
      "y": 139,
      "sublabel": "global SATB buffer"
    },
    {
      "id": "gc",
      "label": "GC 스레드",
      "kind": "thread",
      "x": 840,
      "y": 139,
      "sublabel": "local mark stack"
    },
    {
      "id": "region",
      "label": "region",
      "kind": "memory",
      "x": 120,
      "y": 450,
      "sublabel": "TAMS · Top"
    },
    {
      "id": "objs",
      "label": "old 객체",
      "kind": "memory",
      "x": 360,
      "y": 450,
      "sublabel": "객체 그래프"
    },
    {
      "id": "bitmap",
      "label": "마킹 비트맵",
      "kind": "memory",
      "x": 600,
      "y": 450,
      "sublabel": "mark bitmap"
    },
    {
      "id": "gstack",
      "label": "전역 스택",
      "kind": "memory",
      "x": 840,
      "y": 450,
      "sublabel": "global mark stack"
    }
  ],
  "edges": [
    {
      "id": "app-lsatb",
      "from": "app",
      "to": "lsatb"
    },
    {
      "id": "lsatb-gsatb",
      "from": "lsatb",
      "to": "gsatb"
    },
    {
      "id": "gsatb-gc",
      "from": "gsatb",
      "to": "gc"
    },
    {
      "id": "app-objs",
      "from": "app",
      "to": "objs"
    },
    {
      "id": "app-region",
      "from": "app",
      "to": "region"
    },
    {
      "id": "region-objs",
      "from": "region",
      "to": "objs"
    },
    {
      "id": "gc-objs",
      "from": "gc",
      "to": "objs"
    },
    {
      "id": "gc-bitmap",
      "from": "gc",
      "to": "bitmap"
    },
    {
      "id": "gc-gstack",
      "from": "gc",
      "to": "gstack"
    }
  ],
  "intro": {
    "problem": "old 객체를 애플리케이션과 동시에 marking하면, 그 사이에 참조가 바뀌어 살아 있는 객체가 죽었다고 판단되고 수거되어 버릴 수 있습니다. marking 도중 새로 할당된 객체도 놓칠 수 있습니다.",
    "why": [
      "살았으나 죽었다고 판단하려면 두 조건이 모두 필요한데, G1 GC는 pre-write barrier로 두 번째 조건(참조 삭제)이 성립하지 않게 합니다. 참조가 바뀌기 직전에 기존 참조 객체를 SATB buffer에 넣고, Remark에서 꺼내 marking합니다.",
      "marking 도중 할당된 객체는 Concurrent Start 때의 Top을 TAMS로 두어, 그 뒤에 놓인 객체를 살았다고 봅니다. 대가로 일부 garbage는 다음 cycle로 넘어갑니다."
    ],
    "goals": [
      "tri-color marking 도중 참조가 바뀌어 E를 놓치는 모습",
      "pre-write barrier가 기존 참조 객체를 SATB buffer에 넣는 모습",
      "예제에서 Remark가 2는 버리고 0을 marking하는 과정",
      "TAMS 뒤에 할당된 H(24)를 살았다고 보는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "marking 한 사이클은 STW와 concurrent 단계가 섞여 있다",
      "detail": [
        "G1 GC는 STW를 줄이기 위해 old 객체의 marking을 애플리케이션 코드와 동시에(concurrent) 진행합니다. 한 사이클은 Concurrent Start → Root Region Scanning → Concurrent Marking → Remark → Cleanup 순서입니다.",
        "Concurrent Start, Remark, Cleanup은 STW이고, Root Region Scanning과 Concurrent Marking은 애플리케이션 코드와 동시에 실행됩니다. Concurrent Start는 일반 young GC에 얹혀서(piggybacked) 수행됩니다."
      ],
      "note": "mark stack은 Concurrent Start 시작부터 Remark 완료까지, SATB buffer와 pre-write barrier는 Concurrent Start가 끝난 뒤부터 Remark 시작 직전까지 쓰입니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "Concurrent Start",
          "description": "Concurrent Start는 young GC에 얹혀 STW로 시작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Concurrent Start",
                    "tone": "warn"
                  },
                  {
                    "id": "gc-n",
                    "label": "young GC와 함께",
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
          "from": "app",
          "to": "app",
          "kind": "control",
          "label": "계속 실행",
          "description": "Concurrent 단계 동안 애플리케이션 코드는 계속 실행된다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "계속 실행",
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
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "Concurrent Marking",
          "description": "GC 스레드가 앱과 동시에 old 객체를 marking한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "concurrent",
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
      "title": "객체를 White, Grey, Black으로 나눠 marking한다",
      "detail": [
        "marking 전 객체는 **White**, marking했지만 참조하는 객체를 아직 확인하지 않은 객체는 **Grey**, 참조하는 객체까지 모두 확인한 객체는 **Black**입니다. GC root에서 시작해 White를 Grey로, Grey를 Black으로 바꿔 가며 진행합니다(tri-color marking).",
        "marking이 끝났을 때 Black으로 남은 객체는 살아 있다고, White로 남은 객체는 죽었다고 판단합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": [
              {
                "id": "objs-b",
                "label": "A Black·C Grey",
                "tone": "new"
              }
            ]
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "Grey 객체 C 탐색",
          "description": "GC 스레드가 Grey 객체 C를 탐색하며 White를 Grey로, Grey를 Black으로 바꾼다",
          "apply": {
            "nodes": {
              "objs": {
                "items": [
                  {
                    "id": "objs-n",
                    "label": "White→Grey→Black",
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
      "title": "marking 도중 애플리케이션이 참조를 바꾼다",
      "detail": [
        "GC thread가 Grey 객체 C를 탐색하는 동안 애플리케이션 코드도 실행됩니다. Black 객체 A가 참조하던 B 대신 White 객체 E를 참조하도록 바뀌고, Grey 객체 D가 참조하던 E에 대한 참조가 삭제됩니다.",
        "A는 이미 탐색이 끝났고, D에서 E로 가는 길은 지워졌습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": [
              {
                "id": "objs-b",
                "label": "A Black·C Grey",
                "tone": "new"
              }
            ]
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "C 탐색 중",
          "description": "GC 스레드는 Grey 객체 C를 탐색하는 중이다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "app",
          "to": "objs",
          "kind": "request",
          "label": "A → E, D → E 삭제",
          "description": "그 사이 앱이 Black A가 B 대신 E를 참조하게 바꾸고, D → E 참조를 삭제한다",
          "apply": {
            "nodes": {
              "objs": {
                "items": [
                  {
                    "id": "objs-b",
                    "label": "참조가 바뀜",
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
      "id": "s4",
      "title": "죽은 B는 살았다고, 살아 있는 E는 죽었다고 판단된다",
      "detail": [
        "B는 아무도 참조하지 않지만 이미 Black이라 **죽었으나 살았다고** 판단됩니다. 이번 GC에서 수거되지 않을 뿐입니다. E는 A가 참조해 살아 있지만 White로 남아 **살았으나 죽었다고** 판단되고, 수거되어 버리기 때문에 실제로 문제가 됩니다.",
        "살았으나 죽었다고 판단하려면 두 조건이 모두 필요합니다. 1) Black 객체에 White 객체를 향한 새 참조가 추가되고, 2) 그 White 객체를 참조하던 Grey 객체(또는 결국 Grey가 될 White 객체)가 그 참조를 삭제하는 것입니다. G1 GC는 두 번째 조건이 일어나지 않게 합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": [
              {
                "id": "objs-b",
                "label": "E는 White",
                "tone": "expired"
              }
            ]
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "bitmap",
          "kind": "error",
          "label": "E를 표시하지 못함",
          "description": "A는 탐색이 끝났고 D → E는 지워져, 살아 있는 E가 White로 남는다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "E 누락",
                    "tone": "expired"
                  },
                  {
                    "id": "bitmap-n",
                    "label": "살았는데 수거",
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
      "title": "참조가 바뀌기 직전에 기존 참조 객체를 SATB buffer에 넣는다",
      "detail": [
        "G1 GC는 pre-write barrier로 객체 간의 참조가 바뀔 때마다 이전에 참조하던 객체를 SATB buffer에 enqueue합니다. pre-write barrier는 `obj.field = newObj;`처럼 객체의 참조가 변경되기 직전에 실행되는 코드 조각이고, 지역 변수의 참조에는 적용되지 않습니다.",
        "GC thread는 SATB buffer에서 객체를 꺼내 자신의 mark stack에 저장합니다. 참조가 지워져도 지워지기 전의 대상이 SATB buffer에 남기 때문에 두 번째 조건이 성립하지 않습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "active",
            "items": []
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "removed",
            "items": []
          },
          "gstack": {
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
          "to": "app",
          "kind": "control",
          "label": "obj.field = newObj;",
          "description": "`obj.field = newObj;`가 실행되기 직전에 pre-write barrier가 돈다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "참조 변경",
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
          "to": "lsatb",
          "kind": "data",
          "label": "기존 참조 객체 enqueue",
          "description": "pre-write barrier가 기존 참조 객체를 local SATB buffer에 enqueue한다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": [
                  {
                    "id": "lsatb-b",
                    "label": "기존 대상",
                    "tone": "committed"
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
          "to": "objs",
          "kind": "request",
          "label": "참조 변경",
          "description": "그다음 실제로 참조가 바뀐다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "lsatb",
          "to": "gsatb",
          "kind": "control",
          "label": "다 차면 통째로",
          "description": "local SATB buffer가 다 차면 통째로 global SATB buffer로 옮긴다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "gsatb",
          "to": "gc",
          "kind": "data",
          "label": "mark stack에 저장",
          "description": "GC 스레드가 SATB buffer의 객체를 꺼내 자기 mark stack에 저장한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "놓치지 않음",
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
      "title": "Concurrent Start에서 GC root가 참조하는 1을 표시한다",
      "detail": [
        "예제의 객체 숫자는 주소이고, mark bitmap의 0~9번 칸이 각 주소입니다. 모든 객체는 old이고, 참조는 GC root → 1, 1 → 5, 1 → 2, 5 → 8, 8 → 0입니다.",
        "Concurrent Start는 young GC에 얹혀 진행되고 young 객체는 evacuation 됩니다. GC root가 참조하는 1을 mark bitmap에 표시하고 local mark stack에 push합니다. Root Region Scanning은 예제에서 skip합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": []
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": [
              {
                "id": "objs-b",
                "label": "root→1→5·2",
                "tone": "default"
              }
            ]
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "GC root → 1",
          "description": "Concurrent Start에서 GC root가 참조하는 1을 찾는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "bitmap",
          "kind": "control",
          "label": "1 표시",
          "description": "mark bitmap의 1번 칸을 표시한다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "1",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "push 1",
          "description": "1을 mark stack에 push한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "push 1",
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
      "id": "s7",
      "title": "Concurrent Marking에서 pop하고 참조하는 객체를 push한다",
      "detail": [
        "1을 pop하고 1이 참조하는 5와 2를 표시한 뒤 push합니다. 2를 pop하는데, 2는 참조하는 객체가 없습니다. 5를 pop하고 5가 참조하는 8을 표시한 뒤 push합니다.",
        "이 시점의 mark bitmap은 1, 2, 5, 8번 칸이 1이고, local mark stack에는 8이 남아 있습니다. 이 단계는 애플리케이션 코드와 동시에 실행됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": []
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "stack: 1",
                "tone": "new"
              }
            ]
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": [
              {
                "id": "bitmap-b",
                "label": "1",
                "tone": "new"
              }
            ]
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "pop 1 → 5, 2",
          "description": "1을 pop해 참조하는 5, 2를 push한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "stack: 5, 2",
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
          "from": "gc",
          "to": "bitmap",
          "kind": "control",
          "label": "5, 2 표시",
          "description": "5와 2를 mark bitmap에 표시한다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "1·2·5",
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
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "pop 2, pop 5 → 8",
          "description": "2를 pop하고, 5를 pop해 참조하는 8을 push한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "stack: 8",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "gc",
          "to": "bitmap",
          "kind": "control",
          "label": "8 표시",
          "description": "8을 mark bitmap에 표시한다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "1·2·5·8",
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
      "id": "s8",
      "title": "참조가 바뀔 때 2와 0이 local SATB buffer에 들어간다",
      "detail": [
        "1이 2 대신 0을 참조하도록 바뀝니다. 바뀌기 직전에 pre-write barrier가 기존에 참조하던 2를 local SATB buffer에 push합니다. 8이 0을 참조하던 것이 제거될 때도 0을 push합니다.",
        "GC thread는 그 사이에 8을 pop하는데, 8이 참조하던 0은 이미 지워져 더 push할 것이 없습니다. pre-write barrier가 없었다면 0은 Black 객체 1이 참조하는데도 White로 남았을 것입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": []
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "stack: 8",
                "tone": "new"
              }
            ]
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": [
              {
                "id": "bitmap-b",
                "label": "1·2·5·8",
                "tone": "new"
              }
            ]
          },
          "gstack": {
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
          "to": "objs",
          "kind": "request",
          "label": "1 → 0 (2 대신)",
          "description": "앱이 1이 2 대신 0을 참조하게 바꾼다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "app",
          "to": "lsatb",
          "kind": "data",
          "label": "barrier: 2",
          "description": "pre-write barrier가 기존 참조 객체 2를 local SATB buffer에 넣는다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": [
                  {
                    "id": "lsatb-b",
                    "label": "2",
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
          "from": "app",
          "to": "objs",
          "kind": "request",
          "label": "8 → 0 제거",
          "description": "앱이 8 → 0 참조를 제거한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "app",
          "to": "lsatb",
          "kind": "data",
          "label": "barrier: 0",
          "description": "pre-write barrier가 0을 local SATB buffer에 넣는다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": [
                  {
                    "id": "lsatb-b",
                    "label": "2, 0",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "gc",
          "to": "objs",
          "kind": "control",
          "label": "pop 8",
          "description": "GC 스레드가 8을 pop해 mark stack이 빈다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "stack 비었음",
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
      "title": "Remark에서 SATB buffer를 꺼내 필터링하고 marking한다",
      "detail": [
        "Remark는 STW 상태에서 SATB buffer에 남은 객체를 marking합니다. local SATB buffer는 통째로 global SATB buffer에 enqueue되고(global에는 buffer의 주소가 쌓입니다), GC thread가 이를 dequeue해 안의 객체를 하나씩 꺼냅니다.",
        "꺼낼 때 1) TAMS 포인터 이후에 할당된 객체, 2) 이미 marking된 객체, 3) young 객체는 discard합니다. 2는 이미 marking되어 버리고, 0은 mark stack에 push해 mark bitmap의 0번 칸이 1이 됩니다. 0이 누락되지 않았습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": [
              {
                "id": "lsatb-b",
                "label": "2, 0",
                "tone": "new"
              }
            ]
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "Remark (STW)",
                "tone": "warn"
              }
            ]
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": [
              {
                "id": "bitmap-b",
                "label": "1·2·5·8",
                "tone": "new"
              }
            ]
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "lsatb",
          "to": "gsatb",
          "kind": "control",
          "label": "local buffer 통째로",
          "description": "Remark에서 local SATB buffer가 통째로 global SATB buffer에 enqueue된다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": []
              },
              "gsatb": {
                "items": [
                  {
                    "id": "gsatb-b",
                    "label": "buffer 주소",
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
          "from": "gsatb",
          "to": "gc",
          "kind": "data",
          "label": "dequeue · 필터링",
          "description": "GC 스레드가 buffer를 dequeue해 필터링하고, 이미 marking된 2는 discard한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-n",
                    "label": "2는 discard",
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
          "to": "bitmap",
          "kind": "control",
          "label": "push 0 → 0 표시",
          "description": "0을 push하고 mark bitmap의 0번 칸을 표시해 누락을 막는다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "0·1·2·5·8",
                    "tone": "committed"
                  },
                  {
                    "id": "bitmap-n",
                    "label": "0 누락 없음",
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
      "id": "s10",
      "title": "0은 놓치지 않고, 2는 다음 cycle로 넘어간다",
      "detail": [
        "Cleanup 단계는 STW 상태에서 collection set candidate regions를 확정합니다.",
        "최종 mark bitmap은 0, 1, 2, 5, 8번 칸이 1입니다. 0은 누락 없이 살았다고 판단되었고, 2는 실제로는 더 이상 참조되지 않지만 살았다고 판단됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": [
              {
                "id": "bitmap-b",
                "label": "0·1·2·5·8",
                "tone": "committed"
              }
            ]
          },
          "gstack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "Cleanup (STW)",
          "description": "Cleanup은 STW로 collection set candidate regions를 확정한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Cleanup (STW)",
                    "tone": "warn"
                  },
                  {
                    "id": "gc-n",
                    "label": "candidate 확정",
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
          "from": "objs",
          "to": "objs",
          "kind": "control",
          "label": "2는 다음 cycle",
          "description": "2는 garbage지만 살았다고 판단되어 다음 cycle에서 해결된다",
          "apply": {
            "nodes": {
              "objs": {
                "items": [
                  {
                    "id": "objs-b",
                    "label": "2는 다음 cycle",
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
      "id": "s11",
      "title": "SATB buffer와 mark stack은 local과 global을 오간다",
      "detail": [
        "각 mutator thread는 local SATB buffer를 가지고, 다 차면 global SATB buffer로 통째로 옮긴 뒤 새 local SATB buffer를 받습니다. GC thread는 concurrent marking 중에 주기적으로 global SATB buffer에서 완료된 buffer를 가져와, 필터링한 old 객체만 local mark stack에 push합니다.",
        "각 GC thread의 local mark stack이 가득 차면 global mark stack으로 일부를 옮기고, 비면 global mark stack에서 가져옵니다. global도 비어 있으면 다른 GC thread의 local mark stack에서 가져옵니다."
      ],
      "note": "mark stack에 push될 수 있는 것은 old 객체이면서 TAMS 포인터 이전에 할당되었고 mark bitmap의 bit 값이 0인 경우뿐입니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": []
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "removed",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "removed",
            "items": []
          },
          "gstack": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "lsatb",
          "kind": "data",
          "label": "기존 참조 객체",
          "description": "앱 스레드가 기존 참조 객체를 local SATB buffer에 넣다가 buffer가 찬다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": [
                  {
                    "id": "lsatb-b",
                    "label": "다 참",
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
          "from": "lsatb",
          "to": "gsatb",
          "kind": "control",
          "label": "통째로 옮김",
          "description": "찬 buffer를 통째로 global SATB buffer로 옮기고 새 buffer를 받는다",
          "apply": {
            "nodes": {
              "lsatb": {
                "items": [
                  {
                    "id": "lsatb-b",
                    "label": "새 buffer",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gsatb",
          "to": "gc",
          "kind": "data",
          "label": "주기적으로 가져옴",
          "description": "GC 스레드가 global SATB buffer를 주기적으로 가져와 local mark stack에 push한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "stack 가득",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "gc",
          "to": "gstack",
          "kind": "data",
          "label": "일부 옮김",
          "description": "local mark stack이 가득 차면 일부를 global mark stack으로 옮긴다",
          "apply": {
            "nodes": {
              "gstack": {
                "items": [
                  {
                    "id": "gstack-b",
                    "label": "나눠 가짐",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "gstack",
          "to": "gc",
          "kind": "data",
          "label": "비면 가져옴",
          "description": "local mark stack이 비면 global mark stack에서 가져온다"
        }
      ]
    },
    {
      "id": "s12",
      "title": "marking 도중 할당된 객체는 SATB buffer로 못 잡는다",
      "detail": [
        "SATB는 concurrent start 시작 때 살아 있던 객체는 모두 살아 있다고 보는 전략입니다. Concurrent Marking 중 GC root가 old region의 A(31)를, A가 B(33)를 참조하고, A는 스캔이 끝났으며 local mark stack에는 33이 있습니다.",
        "이때 `A.huge = new H();`로 region size의 ½ 이상인 거대 객체 H(24)가 humongous region에 할당됩니다. `A.huge`는 원래 아무것도 참조하지 않아 SATB buffer에 넣을 기존 객체가 없고, A는 다시 탐색되지 않으므로 H는 **살았으나 죽었다고** 판단됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "stack: 33",
                "tone": "new"
              }
            ]
          },
          "region": {
            "status": "idle",
            "items": []
          },
          "objs": {
            "status": "idle",
            "items": [
              {
                "id": "objs-b",
                "label": "A 스캔 끝",
                "tone": "default"
              }
            ]
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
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
          "to": "region",
          "kind": "request",
          "label": "A.huge = new H();",
          "description": "marking 도중 `A.huge = new H();`로 새 객체 H(24)가 할당된다",
          "apply": {
            "nodes": {
              "region": {
                "items": [
                  {
                    "id": "region-b",
                    "label": "H(24)",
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
          "to": "lsatb",
          "kind": "error",
          "label": "넣을 기존 객체 없음",
          "description": "기존에 참조하던 객체가 없어 SATB buffer에 넣을 것이 없다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "gc",
          "to": "bitmap",
          "kind": "error",
          "label": "H를 표시하지 못함",
          "description": "A는 이미 스캔이 끝나 H를 mark bitmap에 표시하지 못한다",
          "apply": {
            "nodes": {
              "bitmap": {
                "items": [
                  {
                    "id": "bitmap-b",
                    "label": "H 누락",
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
      "id": "s13",
      "title": "Concurrent Start 때의 Top을 TAMS로 두고, 그 뒤 객체는 살았다고 본다",
      "detail": [
        "각 region의 기본 TAMS 위치는 bottom이고, Concurrent Start 시 old/humongous region의 Top을 TAMS 포인터로 지정합니다. TAMS 이후 객체는 무조건 살았다고 판단하고, TAMS 이전 객체는 mark bitmap으로 확인합니다.",
        "H(24)가 할당된 free region의 TAMS는 bottom이고 H가 할당되면서 Top만 뒤로 이동합니다. 그래서 Remark ~ Cleanup 단계에서 24는 TAMS 뒤에 있는 old 객체라 살았다고 판단됩니다. SATB buffer를 필터링할 때 TAMS 이후 객체를 버린 것도 같은 이유입니다."
      ],
      "note": "Young region(eden/survivor)의 TAMS는 항상 bottom을 가리킵니다. young 객체는 reachable 할 때마다 다른 region으로 copy되기 때문에 TAMS가 사실상 별다른 의미가 없습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "removed",
            "items": []
          },
          "gsatb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "active",
            "items": [
              {
                "id": "region-b",
                "label": "TAMS = Top",
                "tone": "new"
              },
              {
                "id": "region-n",
                "label": "Start 때 지정",
                "tone": "default"
              }
            ]
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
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
          "to": "region",
          "kind": "request",
          "label": "A.huge = new H();",
          "description": "Concurrent Start 때의 Top이 TAMS가 되어 H(24)는 TAMS 뒤에 놓인다",
          "apply": {
            "nodes": {
              "region": {
                "items": [
                  {
                    "id": "region-b",
                    "label": "TAMS 뒤",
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
          "from": "region",
          "to": "region",
          "kind": "control",
          "label": "",
          "description": "TAMS 뒤의 객체는 mark bitmap을 보지 않고 살았다고 판단한다",
          "apply": {
            "nodes": {
              "region": {
                "items": [
                  {
                    "id": "region-n",
                    "label": "살았다고 판단",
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
      "title": "SATB buffer는 참조 변경을, TAMS는 새 할당을 맡는다",
      "detail": [
        "SATB buffer와 pre-write barrier는 marking 도중에 참조가 바뀌는 경우를, TAMS pointer는 marking 도중에 새 old 객체가 할당되는 경우(humongous 객체, promotion 등)를 대응합니다.",
        "단점은 garbage인데도 살았다고 판단되는 경우가 있다는 것이고, 이는 다음 cycle에서 해결됩니다. G1 GC는 살아 있는 객체를 놓치지 않는 쪽을 택하고, 그 대가로 일부 garbage를 다음 cycle로 넘깁니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "lsatb": {
            "status": "idle",
            "items": [
              {
                "id": "lsatb-b",
                "label": "참조 변경",
                "tone": "committed"
              }
            ]
          },
          "gsatb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "region": {
            "status": "idle",
            "items": [
              {
                "id": "region-b",
                "label": "새 할당",
                "tone": "committed"
              }
            ]
          },
          "objs": {
            "status": "idle",
            "items": []
          },
          "bitmap": {
            "status": "idle",
            "items": []
          },
          "gstack": {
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
          "to": "lsatb",
          "kind": "data",
          "label": "기존 참조 객체",
          "description": "참조 변경은 pre-write barrier와 SATB buffer가 맡는다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "app",
          "to": "region",
          "kind": "request",
          "label": "TAMS 뒤에 할당",
          "description": "marking 도중 새 할당은 TAMS 포인터가 맡는다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "objs",
          "to": "objs",
          "kind": "control",
          "label": "일부 garbage는 다음 cycle",
          "description": "garbage인데 살았다고 판단된 객체는 다음 cycle에서 해결된다",
          "apply": {
            "nodes": {
              "objs": {
                "items": [
                  {
                    "id": "objs-b",
                    "label": "다음 cycle로",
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
      "marking 사이클은 Concurrent Start → Root Region Scanning → Concurrent Marking → Remark → Cleanup 순서입니다.",
      "참조가 바뀌면 죽었으나 살았다고, 또는 살았으나 죽었다고 판단될 수 있고, 실제 문제는 살았으나 죽었다고 판단되는 쪽입니다.",
      "pre-write barrier가 기존 참조 객체를 SATB buffer에 enqueue해 두 번째 조건(참조 삭제)이 성립하지 않게 합니다.",
      "Remark는 SATB buffer를 꺼내 TAMS 이후 객체, 이미 marking된 객체, young 객체를 버리고 나머지를 marking합니다.",
      "TAMS 포인터는 marking 도중 할당된 old 객체를 살았다고 보게 하고, 일부 garbage는 다음 cycle에서 해결됩니다."
    ],
    "commands": [
      "obj.field = newObj;",
      "A.huge = new H();"
    ]
  }
}

export default lesson
