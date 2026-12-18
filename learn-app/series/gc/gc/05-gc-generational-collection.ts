// 5장 Generational GC 핵심 원리: GC root, remembered set, minor GC와 major GC — 사실은 content/gc-generational-collection/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-generational-collection",
  "category": "gc",
  "order": 5,
  "title": "Generational GC 핵심 원리: GC root, remembered set, minor GC와 major GC",
  "subtitle": "GC root에서 닿지 않는 객체를 garbage로 보는 방식과, Serial GC 기준으로 힙이 young·old, eden·survivor로 나뉜 이유, minor GC와 major GC의 동작을 따라갑니다.",
  "section": "세대별 GC와 컬렉터",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 120,
      "y": 129,
      "sublabel": "새 객체 생성"
    },
    {
      "id": "gc",
      "label": "Serial GC",
      "kind": "thread",
      "x": 500,
      "y": 129,
      "sublabel": "minor·major GC"
    },
    {
      "id": "eden",
      "label": "eden",
      "kind": "memory",
      "x": 120,
      "y": 311,
      "sublabel": "새 객체가 생기는 곳"
    },
    {
      "id": "s0",
      "label": "survivor0",
      "kind": "memory",
      "x": 420,
      "y": 311,
      "sublabel": "young"
    },
    {
      "id": "s1",
      "label": "survivor1",
      "kind": "memory",
      "x": 720,
      "y": 311,
      "sublabel": "young"
    },
    {
      "id": "root",
      "label": "GC root",
      "kind": "code",
      "x": 120,
      "y": 493,
      "sublabel": "heap 밖 참조"
    },
    {
      "id": "rset",
      "label": "old 객체 기록",
      "kind": "memory",
      "x": 420,
      "y": 493,
      "sublabel": "remembered set"
    },
    {
      "id": "old",
      "label": "old",
      "kind": "memory",
      "x": 780,
      "y": 493,
      "sublabel": "오래 산 객체"
    }
  ],
  "edges": [
    {
      "id": "app-eden",
      "from": "app",
      "to": "eden"
    },
    {
      "id": "eden-s0",
      "from": "eden",
      "to": "s0"
    },
    {
      "id": "s0-s1",
      "from": "s0",
      "to": "s1"
    },
    {
      "id": "s1-old",
      "from": "s1",
      "to": "old"
    },
    {
      "id": "s0-old",
      "from": "s0",
      "to": "old"
    },
    {
      "id": "root-eden",
      "from": "root",
      "to": "eden"
    },
    {
      "id": "rset-eden",
      "from": "rset",
      "to": "eden"
    },
    {
      "id": "old-rset",
      "from": "old",
      "to": "rset"
    },
    {
      "id": "gc-eden",
      "from": "gc",
      "to": "eden"
    },
    {
      "id": "gc-s0",
      "from": "gc",
      "to": "s0"
    },
    {
      "id": "gc-s1",
      "from": "gc",
      "to": "s1"
    }
  ],
  "intro": {
    "problem": "heap이 찰 때마다 GC root로부터 모든 live 객체를 방문하면, heap에 live 객체가 많을수록 GC pause가 길어집니다.",
    "why": [
      "대부분의 객체는 태어나서 금방 죽고, 오래된 객체가 젊은 객체를 참조하는 경우는 거의 없습니다. 그래서 heap을 young generation과 old generation으로 나누고, young만 탐색해 collection합니다(minor GC).",
      "old 객체가 young 객체를 참조하는 드문 경우는 remembered set에 기록해 GC root처럼 씁니다. young은 live 객체만 비어 있는 survivor로 복사하는 mark-copy로 비우고, 이를 위해 eden과 survivor 두 개로 나눕니다."
    ],
    "goals": [
      "GC root에서 닿지 않는 객체가 garbage가 되는 모습",
      "remembered set이 GC root 역할을 하는 minor GC",
      "eden·survivor 사이의 mark-copy와 promotion",
      "major GC와 full GC가 일어나는 경우"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "GC가 도는 동안 애플리케이션은 멈춘다",
      "detail": [
        "GC는 더 이상 쓰이지 않는 객체와 그 공간을 알아서 비웁니다. 개발자가 메모리를 챙기지 않아도 되어 편해졌지만, GC가 동작하면 애플리케이션은 pause(Stop-The-World)되므로 애플리케이션 관점에서 GC는 오버헤드입니다.",
        "그래서 GC pause-time이나 빈도를 줄일수록 애플리케이션 성능에 도움이 됩니다. 이 장은 Serial GC를 기준으로 그 구조를 봅니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "removed",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "old": {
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
          "to": "eden",
          "kind": "data",
          "label": "안 쓰는 객체 비움",
          "description": "GC가 안 쓰는 객체를 비우는 동안 애플리케이션은 멈춘다(Stop-The-World)",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "pause",
                    "tone": "warn"
                  },
                  {
                    "id": "app-n",
                    "label": "Stop-The-World",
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
      "title": "어디서도 참조되지 않는 객체가 garbage다",
      "detail": [
        "`Reachable` 예제에서 `A a = makeA();`는 A, B①, C①을 만들고, `a.b = new B();`로 A가 B②를 가리키면 B①과 B①을 통해서만 닿던 C①은 어디서도 참조되지 않습니다. `a.b.c = c;` 뒤 `a.b = null;`로 B②도 참조를 잃습니다.",
        "garbage는 B①, C①, B② 세 개입니다. C②는 B②가 garbage가 되었더라도 지역 변수 `c`가 여전히 가리키므로 garbage가 아닙니다. 객체가 unreachable하면 garbage입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "removed",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "지역 변수 a → A",
          "description": "지역 변수 a에서 A에 닿으므로 A는 live다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "A live",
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
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "지역 변수 c → C②",
          "description": "지역 변수 c에서 C②에 닿고, B①·C①·B②는 garbage가 된다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "A·C② live",
                    "tone": "committed"
                  },
                  {
                    "id": "eden-n",
                    "label": "garbage 3개",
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
      "id": "s3",
      "title": "GC root는 heap 밖에서 live 객체를 찾는 출발점이다",
      "detail": [
        "GC root에는 active thread들의 stack에 있는 지역 변수(매개변수 포함), active thread 객체(`java.lang.Thread`)가 참조하는 ThreadLocal·Runnable, 클래스로더가 로딩한 클래스의 정적 변수, JNI 참조, 동기화에 쓰이는 Monitor 객체 등이 있습니다. 관리되는 위치는 모두 JVM heap 밖입니다.",
        "GC는 GC root에서 참조를 따라가 닿는 객체를 live로 보고, live가 아니면 garbage로 판단합니다. garbage가 차지하던 공간은 다시 쓸 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "removed",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "root",
          "kind": "control",
          "label": "stack·static·JNI",
          "description": "GC root는 stack 지역 변수, 정적 변수, JNI 참조처럼 heap 밖에 있다",
          "apply": {
            "nodes": {
              "root": {
                "items": [
                  {
                    "id": "root-b",
                    "label": "stack·static·JNI",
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
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "참조를 따라감",
          "description": "GC root에서 참조를 따라가 닿는 객체만 live로 본다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "닿으면 live",
                    "tone": "committed"
                  },
                  {
                    "id": "eden-n",
                    "label": "아니면 garbage",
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
      "id": "s4",
      "title": "매번 모든 live 객체를 방문해야 할까",
      "detail": [
        "가장 단순한 방법은 heap이 차면 GC root로부터 모든 live 객체를 탐색하는 것인데, 그러면 GC마다 heap의 모든 live 객체를 방문해야 합니다.",
        "Oracle GC Tuning Guide의 Figure 3-1을 보면 할당 직후에 죽는 객체가 가장 많고 오래 사는 객체는 적습니다. 그렇다면 young 객체만 탐색하면 됩니다. 기준은 age(GC를 경험한 횟수, 객체 헤더에 있음)이고, threshold를 넘으면 old 객체입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "heap 가득",
                "tone": "warn"
              }
            ]
          },
          "s0": {
            "status": "removed",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "eden",
          "kind": "error",
          "label": "모든 live 객체 방문",
          "description": "heap이 차면 GC root로부터 모든 live 객체를 방문해야 한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "전부 방문",
                    "tone": "expired"
                  },
                  {
                    "id": "eden-n",
                    "label": "대부분 금방 죽음",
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
      "id": "s5",
      "title": "young과 old를 나누고 young만 collection한다",
      "detail": [
        "탐색하다 old 객체를 만나면 멈추게 하면, old 객체를 거쳐서만 닿는 young 객체를 방문하지 못해 garbage가 아닌데 garbage로 판단합니다. young과 old가 섞여 있으면 헤더를 하나씩 확인해야 하는 문제도 있습니다.",
        "그래서 young generation과 old generation을 나눠 주소만 보고도 구분하고, young이 다 차면 young만 collection합니다(minor GC). 살아남은 young 객체는 age가 1씩 늘고(aging), 임계치를 넘으면 old로 올라갑니다(promotion)."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "young만 탐색",
          "description": "young 객체만 탐색해 young generation만 collection한다(minor GC)",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "minor GC",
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
          "to": "s0",
          "kind": "data",
          "label": "살아남으면 age +1",
          "description": "살아남은 young 객체는 age가 1씩 늘어난다(aging)",
          "apply": {
            "nodes": {
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "aging",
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
          "from": "s0",
          "to": "old",
          "kind": "data",
          "label": "임계치를 넘으면",
          "description": "age가 임계치를 넘으면 old generation으로 올라간다(promotion)",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "promotion",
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
      "title": "young을 참조하는 old 객체만 따로 기록한다",
      "detail": [
        "세대를 나눠도 old 객체가 young 객체를 참조하면, young만 탐색해서는 그 young 객체에 닿지 못합니다. 다만 \"더 오래된 객체에서 더 젊은 객체를 참조하는 경우는 거의 없다\"는 성질이 있어, young을 참조하는 old 객체만 따로 기록해 두면 됩니다. 이것이 remembered set입니다.",
        "old generation의 1121 객체가 young 객체를 참조하면 remembered set에 1121이 기록되고, minor GC 때 remembered set이 GC root 역할을 합니다. GC root와 remembered set에서 출발하면 young만 탐색해도 live 객체를 빠뜨리지 않습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "active",
            "items": []
          },
          "old": {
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
          "to": "rset",
          "kind": "control",
          "label": "1121이 young을 참조",
          "description": "young 객체를 참조하는 old 객체 1121을 remembered set에 기록한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "1121",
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
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "GC root에서",
          "description": "GC root에서 young 객체를 탐색한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "rset",
          "to": "eden",
          "kind": "control",
          "label": "remembered set에서",
          "description": "remembered set도 출발점이 되어 live 객체를 빠뜨리지 않는다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "빠뜨리지 않음",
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
      "id": "s7",
      "title": "compact는 heap 크기에, mark-copy는 live 객체 수에 비례한다",
      "detail": [
        "mark-sweep은 표시되지 않은 객체를 지워 빈 자리가 흩어집니다. mark-sweep-compact는 live 객체의 새 주소(forwarding address)를 헤더에 저장하고, 참조를 새 주소로 바꾸고, 실제로 복사하는 linear scan을 여러 번 해서 비용이 heap 크기와 전체 객체 수에 비례합니다.",
        "mark-copy는 live 객체만 비어 있는 다른 공간(survivor)으로 복사해 원래 공간 전체를 비우므로, 비용이 live 객체 수에 비례합니다. 대부분의 young 객체는 금방 죽어서 young에서는 mark-copy가 유리하지만, 복사해 갈 빈 공간이 있어야 합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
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
          "label": "mark-compact",
          "description": "mark-sweep-compact는 linear scan을 여러 번 해 비용이 heap 크기에 비례한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "mark-compact",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "heap 크기에 비례",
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
          "to": "s0",
          "kind": "data",
          "label": "mark-copy: live만 복사",
          "description": "mark-copy는 live 객체만 survivor로 복사해 원래 공간 전체를 비운다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "전체가 빔",
                    "tone": "committed"
                  }
                ]
              },
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "live 객체",
                    "tone": "committed"
                  },
                  {
                    "id": "s0-n",
                    "label": "live 수에 비례",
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
      "title": "survivor가 하나면 다음 minor GC 때 빈 공간이 없다",
      "detail": [
        "처음 minor GC에서는 live 객체를 survivor로 복사하면 됩니다. 하지만 다음 minor GC 때는 survivor에 살아남은 객체가 있고 나머지 공간에는 새 객체가 생성되어 있어서, 복사해 갈 빈 공간이 없습니다.",
        "mark-copy를 계속하려면 살아남은 young 객체를 담을 공간, 새 객체가 생성될 공간, copy를 위한 빈 공간 세 가지가 필요합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "새 객체",
                "tone": "new"
              }
            ]
          },
          "s0": {
            "status": "idle",
            "items": [
              {
                "id": "s0-b",
                "label": "살아남은 객체",
                "tone": "new"
              }
            ]
          },
          "s1": {
            "status": "removed",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "s0",
          "kind": "error",
          "label": "다음 minor GC: 복사",
          "description": "survivor가 하나면 다음 minor GC 때 복사해 갈 빈 공간이 없다",
          "apply": {
            "nodes": {
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "빈 공간 없음",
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
      "id": "s9",
      "title": "eden, survivor0, survivor1로 나눠 한 곳은 늘 비워 둔다",
      "detail": [
        "그래서 young generation을 eden, survivor0, survivor1로 나눕니다. 새 객체는 eden에 생성되고, minor GC마다 eden과 사용 중인 survivor의 live 객체를 비어 있는 survivor로 복사합니다.",
        "두 survivor 중 한 곳은 항상 비어 있습니다. eden에 객체를 할당하는 과정은 4장 TLAB에서 부연했습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": [
              {
                "id": "s0-b",
                "label": "비어 있음",
                "tone": "default"
              }
            ]
          },
          "s1": {
            "status": "active",
            "items": [
              {
                "id": "s1-b",
                "label": "사용 중",
                "tone": "new"
              }
            ]
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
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
          "to": "eden",
          "kind": "request",
          "label": "새 객체",
          "description": "새 객체는 eden에 생성된다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "새 객체",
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
          "from": "s0",
          "to": "s0",
          "kind": "control",
          "label": "copy용 빈 공간",
          "description": "두 survivor 중 한 곳은 늘 비워 둔다",
          "apply": {
            "nodes": {
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "copy용 빈 공간",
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
      "title": "minor GC 한 번: 빈 survivor로 복사하고 promotion한다",
      "detail": [
        "eden과 survivor1의 live 객체는 모두 비어 있던 survivor0으로 복사되고 age가 1씩 늘며, 그 외 young generation 전체는 비게 됩니다. age가 임계치에 도달한 객체는 survivor가 아니라 old generation으로 올라갑니다.",
        "이번에 promotion된 1211이 young 객체를 참조하므로 remembered set에 1211이 추가됩니다. 1121이 참조하던 객체는 이번에 old로 올라가서, 1121은 다음 minor GC 때 remembered set에서 제거됩니다."
      ],
      "note": "mark-copy는 빈 survivor 공간을 늘 남겨 두어야 하므로, 공간 효율을 포기하더라도 더 빠르게 처리하는 방식입니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "가득 참",
                "tone": "warn"
              }
            ]
          },
          "s0": {
            "status": "idle",
            "items": [
              {
                "id": "s0-b",
                "label": "비어 있음",
                "tone": "default"
              }
            ]
          },
          "s1": {
            "status": "idle",
            "items": [
              {
                "id": "s1-b",
                "label": "사용 중",
                "tone": "new"
              }
            ]
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "1121",
                "tone": "new"
              }
            ]
          },
          "old": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "s0",
          "kind": "data",
          "label": "live 복사, age +1",
          "description": "eden의 live 객체를 비어 있던 survivor0으로 복사하고 age를 1 올린다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "비움",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1",
          "from": "s1",
          "to": "s0",
          "kind": "data",
          "label": "live 복사, age +1",
          "description": "survivor1의 live 객체도 survivor0으로 복사한다",
          "apply": {
            "nodes": {
              "s1": {
                "items": [
                  {
                    "id": "s1-b",
                    "label": "비움",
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
          "from": "s1",
          "to": "old",
          "kind": "data",
          "label": "임계치 도달: promotion",
          "description": "age가 임계치에 도달한 1211은 old generation으로 올라간다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "1211 올라옴",
                    "tone": "new"
                  }
                ]
              },
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "live 객체",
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
          "from": "old",
          "to": "rset",
          "kind": "control",
          "label": "1211 추가",
          "description": "young 객체를 참조하는 1211을 remembered set에 추가한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "1121·1211",
                    "tone": "new"
                  },
                  {
                    "id": "rset-n",
                    "label": "1121은 다음에 제거",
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
      "id": "s11",
      "title": "old도 부족하면 heap 전체를 mark-sweep-compact한다",
      "detail": [
        "old generation도 공간이 부족해지면 major GC(full GC)가 일어납니다. old만이 아니라 heap 전체를 collection하고, mark-sweep-compact 방식으로 동작해 minor GC보다 오래 걸립니다.",
        "old generation을 먼저 compact한 뒤, young generation에서 살아남은 객체들도 모두 old generation으로 복사합니다. remembered set은 major GC에서는 쓰이지 않습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "idle",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "공간 부족",
                "tone": "expired"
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
          "label": "compact",
          "description": "old generation을 먼저 compact한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "compact",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "오래 걸림",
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
          "from": "s0",
          "to": "old",
          "kind": "data",
          "label": "young live 객체도",
          "description": "young에서 살아남은 객체를 old generation으로 복사한다",
          "apply": {
            "nodes": {
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "비움",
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
          "from": "s1",
          "to": "old",
          "kind": "data",
          "label": "old로 복사",
          "description": "survivor1의 객체도 old로 옮겨 heap 전체가 정리된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "heap 전체 정리",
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
          "from": "rset",
          "to": "rset",
          "kind": "control",
          "label": "쓰이지 않음",
          "description": "major GC에서는 remembered set을 쓰지 않는다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "쓰이지 않음",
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
      "title": "young : old = 1 : 2, eden : survivor0 : survivor1 = 8 : 1 : 1",
      "detail": [
        "기본 비율은 young : old = 1 : 2(`-XX:NewRatio`, 기본값 2), eden : survivor0 : survivor1 = 8 : 1 : 1(`-XX:SurvivorRatio`, 기본값 8)입니다. minor GC가 full GC보다 더 자주 일어납니다.",
        "full GC는 young GC 직전에 old의 여유 공간이 부족하다고 예측될 때, young GC 도중 promotion하기에 old 공간이 부족할 때, 너무 커서 old에 바로 생성되는 객체를 놓을 공간이 부족할 때 트리거됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "idle",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "s1",
          "to": "old",
          "kind": "error",
          "label": "promotion할 공간 부족",
          "description": "promotion할 공간이 old generation에 부족하면 full GC가 일어난다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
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
          "from": "app",
          "to": "eden",
          "kind": "error",
          "label": "너무 큰 객체는 old에 바로",
          "description": "너무 큰 객체는 old에 바로 생성되는데, 공간이 부족하면 full GC가 일어난다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "full GC 트리거",
                    "tone": "expired"
                  },
                  {
                    "id": "old-n",
                    "label": "세 가지 경우",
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
      "title": "young만 탐색하고 빠르게 비우려다 나온 구조",
      "detail": [
        "eden과 survivor 두 개로 나뉜 구조는 처음부터 정해진 것이 아니라, young 객체만 탐색하고 mark-copy로 빠르게 비우기 위해 필요한 공간을 나누다 보니 나온 구조입니다. weak generational hypothesis의 두 성질, 대부분의 객체는 금방 죽고 오래된 객체가 젊은 객체를 참조하는 경우는 거의 없다는 것이 그 바탕입니다.",
        "강의 마지막의 \"무엇이 collecting되는가? live collector?\"라는 질문처럼, mark-copy와 mark-sweep-compact 모두 실제로 탐색하고 옮기는 대상은 live 객체입니다. 다음 장에서는 TLAB과 Generation 크기 조정을 봅니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "s0": {
            "status": "idle",
            "items": []
          },
          "s1": {
            "status": "idle",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "eden",
          "kind": "control",
          "label": "young만 탐색",
          "description": "GC root에서 young 객체만 탐색한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "eden",
          "to": "s0",
          "kind": "data",
          "label": "live 객체만 옮김",
          "description": "탐색하고 옮기는 대상은 live 객체다",
          "apply": {
            "nodes": {
              "s0": {
                "items": [
                  {
                    "id": "s0-b",
                    "label": "live collector?",
                    "tone": "new"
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
      "객체가 GC root에서 unreachable하면 garbage이고, GC root는 stack 지역 변수·정적 변수처럼 JVM heap 밖에 있습니다.",
      "young만 탐색하려고 heap을 young·old로 나누고, age가 임계치를 넘은 객체를 old로 올립니다(promotion).",
      "young 객체를 참조하는 old 객체는 remembered set에 기록해 minor GC 때 GC root처럼 씁니다.",
      "young은 비용이 live 객체 수에 비례하는 mark-copy로 비우고, 복사해 갈 빈 공간을 위해 survivor를 두 개 둡니다.",
      "major GC(full GC)는 heap 전체를 mark-sweep-compact로 정리해 minor GC보다 오래 걸리고, remembered set은 쓰지 않습니다.",
      "기본 비율은 young : old = 1 : 2, eden : survivor0 : survivor1 = 8 : 1 : 1입니다."
    ],
    "commands": [
      "-XX:NewRatio",
      "-XX:SurvivorRatio"
    ]
  }
}

export default lesson
