// 9장 G1 GC 핵심 원리: region, mixed collection과 concurrent marking — 사실은 content/gc-g1-core/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-g1-core",
  "category": "gc",
  "order": 9,
  "title": "G1 GC 핵심 원리: region, mixed collection과 concurrent marking",
  "subtitle": "G1 GC가 heap을 region으로 나눠 쓰고, old 객체를 marking 해 둔 뒤 mixed collection으로 old region을 조금씩 회수하는 과정을 따라갑니다.",
  "section": "G1 GC",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 100,
      "y": 118,
      "sublabel": "mutator"
    },
    {
      "id": "eden",
      "label": "Eden",
      "kind": "memory",
      "x": 340,
      "y": 118,
      "sublabel": "region"
    },
    {
      "id": "surv",
      "label": "Survivor",
      "kind": "memory",
      "x": 580,
      "y": 118,
      "sublabel": "region"
    },
    {
      "id": "old",
      "label": "Old",
      "kind": "memory",
      "x": 820,
      "y": 118,
      "sublabel": "region"
    },
    {
      "id": "humo",
      "label": "Humongous",
      "kind": "memory",
      "x": 340,
      "y": 295,
      "sublabel": "region"
    },
    {
      "id": "free",
      "label": "free list",
      "kind": "memory",
      "x": 580,
      "y": 295,
      "sublabel": "free region"
    },
    {
      "id": "gc",
      "label": "GC 스레드",
      "kind": "thread",
      "x": 100,
      "y": 471,
      "sublabel": "G1 GC"
    },
    {
      "id": "stack",
      "label": "마킹 스택",
      "kind": "memory",
      "x": 820,
      "y": 471,
      "sublabel": "mark stack"
    }
  ],
  "edges": [
    {
      "id": "app-eden",
      "from": "app",
      "to": "eden"
    },
    {
      "id": "eden-surv",
      "from": "eden",
      "to": "surv"
    },
    {
      "id": "surv-old",
      "from": "surv",
      "to": "old"
    },
    {
      "id": "free-eden",
      "from": "free",
      "to": "eden"
    },
    {
      "id": "free-surv",
      "from": "free",
      "to": "surv"
    },
    {
      "id": "free-old",
      "from": "free",
      "to": "old"
    },
    {
      "id": "free-humo",
      "from": "free",
      "to": "humo"
    },
    {
      "id": "gc-eden",
      "from": "gc",
      "to": "eden"
    },
    {
      "id": "gc-stack",
      "from": "gc",
      "to": "stack"
    },
    {
      "id": "stack-old",
      "from": "stack",
      "to": "old"
    }
  ],
  "intro": {
    "problem": "Serial GC와 Parallel GC는 GC가 도는 동안 애플리케이션을 멈추고, young과 old의 최대 크기가 시작 때 고정됩니다. 특히 크고 살아 있는 객체가 많은 old generation을 collection 할 때 STW가 길어집니다.",
    "why": [
      "G1 GC는 heap을 같은 크기의 region으로 나누고, 각 region에 eden, survivor, old, humongous 역할을 그때그때 붙여 씁니다.",
      "old generation이 다 차기 전에 garbage가 많은 old region만 골라(Garbage-First), 살아 있는 객체를 free region으로 evacuation 합니다. old 객체 marking은 애플리케이션과 동시에 하고, 고른 old region은 young GC 때 함께 조금씩 회수합니다(mixed collection)."
    ],
    "goals": [
      "free list에서 region을 받아 역할을 바꿔 쓰고 돌려주는 모습",
      "Young-Only phase와 Space-Reclamation phase가 번갈아 도는 흐름",
      "Concurrent Start·Root region scanning·Concurrent marking이 mark stack을 채우고 비우는 모습",
      "mixed GC가 old region 일부를 evacuation 하는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "GC가 도는 동안 애플리케이션이 멈춘다",
      "detail": [
        "Serial GC와 Parallel GC의 첫 번째 문제는 Stop-The-World(STW, pause)입니다. GC가 동작하는 동안 애플리케이션 코드는 멈추고, 애플리케이션과 GC가 동시에 동작하지 않아 멀티 코어의 이점을 살리지 못합니다.",
        "G1 GC는 old generation을 collection 할 때 concurrent 하게 동작합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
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
          "kind": "control",
          "label": "GC 동작",
          "description": "GC 스레드가 collection을 시작하면 STW가 된다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "STW",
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
          "to": "app",
          "kind": "control",
          "label": "멈춤",
          "description": "GC가 끝날 때까지 애플리케이션 코드가 멈춘다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "멈춤",
                    "tone": "expired"
                  },
                  {
                    "id": "app-n",
                    "label": "끝날 때까지",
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
      "id": "s2",
      "title": "young과 old의 최대 크기가 시작 때 고정된다",
      "detail": [
        "두 번째 문제는 young, old generation의 최대 크기가 프로세스 시작 때 고정된다는 것입니다. 두 generation이 각각 연속된 주소 공간으로 예약되고 경계가 시작할 때 정해져, 영역을 유동적으로 쓰는 데 한계가 있습니다.",
        "실행 중에 경계를 조정하는 `UseAdaptiveGCBoundary` 옵션은 버그가 많아 잘 쓰이지 않았고, JDK 15에서 obsoleted, JDK 16에서 expired 되었습니다. G1 GC는 region이라는 개념을 도입하였습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "연속 주소",
                "tone": "default"
              }
            ]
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
                "label": "연속 주소",
                "tone": "default"
              },
              {
                "id": "old-n",
                "label": "최대 크기 고정",
                "tone": "default"
              }
            ]
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "removed",
            "items": []
          },
          "stack": {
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
          "to": "eden",
          "kind": "request",
          "label": "객체 할당",
          "description": "young과 old는 연속된 주소로 예약되어 경계를 넘어 늘어나지 못한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-n",
                    "label": "경계 못 넘음",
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
      "title": "heap 전체를 같은 크기의 region으로 나눈다",
      "detail": [
        "G1 GC는 young과 old를 각각 연속된 주소 공간으로 잡지 않습니다. 시작할 때 `-Xmx` 크기를 기준으로 region 크기를 정하고 전체 heap을 region 단위로 쪼개 쓰며, region 크기는 한번 고정되면 바뀌지 않습니다.",
        "region은 처음에 free 상태이고 free list에서 관리합니다. 새 region이 필요할 때마다 free list에서 받아 Eden, Survivor, Old, Humongous 역할로 쓰고, 역할을 마치면 다시 free list로 반환합니다. 그래서 region의 역할은 고정되지 않고 계속 바뀝니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "active",
            "items": [
              {
                "id": "free-b",
                "label": "free region",
                "tone": "new"
              }
            ]
          },
          "gc": {
            "status": "removed",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "free",
          "to": "eden",
          "kind": "response",
          "label": "Eden 역할",
          "description": "free list에서 region을 꺼내 Eden 역할을 붙인다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "free",
          "to": "surv",
          "kind": "response",
          "label": "Survivor 역할",
          "description": "같은 크기의 region에 Survivor 역할을 붙인다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "free",
          "to": "old",
          "kind": "response",
          "label": "Old 역할",
          "description": "Old 역할도 region 단위로 붙인다"
        },
        {
          "id": "e4",
          "time": "2",
          "from": "free",
          "to": "humo",
          "kind": "response",
          "label": "Humongous 역할",
          "description": "큰 객체를 담을 Humongous 역할도 region에 붙인다"
        }
      ]
    },
    {
      "id": "s4",
      "title": "-Xms만큼의 region만 commit 되어 free list에 들어간다",
      "detail": [
        "강의의 예는 `-Xmx`가 6G인 heap입니다. 12개의 region으로 나눈다면 region 하나는 6G / 12 = 512MB가 됩니다. 설명을 위해 12개로 나눈 것이고, 실제로는 약 2048개의 region으로 나눕니다.",
        "`-Xms4g`를 주면 시작할 때 4G, 즉 region 8개만 commit 됩니다. 1~8번 region은 free list에 들어가 있고, 9~12번 region은 reserve만 된 상태라 free list에 없습니다."
      ],
      "note": "강의에서는 free list를 top에서 region을 꺼내 주고 반환된 region을 tail 뒤에 붙이는 줄로 설명했습니다. HotSpot 구현에서는 반환된 region을 번호 순서대로 끼워 넣고, eden·survivor region은 뒤쪽에서, old·humongous region은 앞쪽에서 꺼냅니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": [
              {
                "id": "free-b",
                "label": "1~8번",
                "tone": "new"
              },
              {
                "id": "free-n",
                "label": "9~12번 reserve",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "removed",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "free",
          "to": "free",
          "kind": "control",
          "label": "region 8개",
          "description": "-Xmx 6G를 512MB region 12개로 나누고 -Xms4g면 8개만 commit 해 free list에 넣는다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "region 8개",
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
      "title": "young GC가 끝나면 eden region이 free list로 돌아간다",
      "detail": [
        "mutator가 객체 생성을 시작하면 free list의 top에서 1, 2, 3번 region을 꺼내 eden으로 씁니다. young GC가 발생하면 4, 5번 region을 survivor로 쓰고, 살아 있는 객체를 옮긴 뒤 1, 2, 3번은 free list로 반환합니다.",
        "다시 6, 7, 8, 1번을 eden으로 쓰고, 다음 young GC에서 2, 3번을 survivor로 썼는데 더 필요해서 추가로 commit 합니다. heap(committed)이 4.5G가 되고, 새로 commit 된 9번 region도 survivor로 씁니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "free",
          "to": "eden",
          "kind": "response",
          "label": "1, 2, 3번",
          "description": "free list에서 1, 2, 3번 region을 eden으로 받는다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "1, 2, 3번",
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
          "to": "eden",
          "kind": "request",
          "label": "객체 생성",
          "description": "애플리케이션이 eden region에 객체를 만든다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "free",
          "to": "surv",
          "kind": "response",
          "label": "4, 5번",
          "description": "young GC 때 4, 5번 region을 survivor로 받는다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-b",
                    "label": "4, 5번",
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
          "from": "eden",
          "to": "surv",
          "kind": "data",
          "label": "살아 있는 객체",
          "description": "살아 있는 객체를 survivor region으로 evacuation 한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "eden",
          "to": "free",
          "kind": "control",
          "label": "1, 2, 3번 반환",
          "description": "비워진 eden region 1, 2, 3번이 free list로 돌아간다",
          "apply": {
            "nodes": {
              "eden": {
                "items": []
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "6,7,8,1,2,3",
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
      "id": "s6",
      "title": "promotion은 old region으로, 큰 객체는 humongous region으로 간다",
      "detail": [
        "이어지는 young GC에서는 6번 region을 survivor로 쓰고, promotion도 발생해 7번 region을 old로 씁니다. 그다음 humongous 객체가 할당되면 free list에서 1, 2번 region을 꺼내 humongous region으로 씁니다. 처음에 eden이었던 1번이 free를 거쳐 마지막에는 humongous가 됩니다.",
        "G1 GC에서 young generation은 eden과 survivor region들의 집합이고, old generation은 old와 humongous region들의 집합입니다. 최대 크기가 고정되지 않아 heap을 더 유연하게 쓸 수 있습니다."
      ],
      "note": "Oracle 문서는 region 크기의 절반 이상인 객체를 humongous 객체라고 설명합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "surv",
          "to": "old",
          "kind": "data",
          "label": "promotion → 7번",
          "description": "promotion 되는 객체는 7번 old region으로 간다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "7번",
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
          "from": "free",
          "to": "humo",
          "kind": "response",
          "label": "1, 2번",
          "description": "큰 객체는 free list에서 받은 1, 2번 humongous region에 들어간다",
          "apply": {
            "nodes": {
              "humo": {
                "items": [
                  {
                    "id": "humo-b",
                    "label": "1, 2번",
                    "tone": "new"
                  },
                  {
                    "id": "humo-n",
                    "label": "큰 객체",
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
      "title": "STW는 old generation을 collection 할 때 특히 문제다",
      "detail": [
        "young GC는 STW여도 그래도 나름 괜찮습니다. 강의에서는 보통 200ms 미만이고, 아무리 길어도 1초 미만이라고 하였습니다.",
        "문제는 old generation입니다. 크기가 크고, 살아 있는 객체가 많고, 알고리즘에 compact 단계가 들어가서 collection 하는 데 더 오래 걸릴 수밖에 없습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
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
                "label": "살아 있는 객체 많음",
                "tone": "warn"
              }
            ]
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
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
          "kind": "control",
          "label": "young GC",
          "description": "young GC는 STW여도 보통 200ms 미만이다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "200ms 미만",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "compact까지",
          "description": "old generation collection은 compact까지 해서 더 오래 멈춘다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "compact까지",
                    "tone": "expired"
                  },
                  {
                    "id": "old-n",
                    "label": "더 오래 멈춤",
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
      "id": "s8",
      "title": "garbage가 많은 old region만, evacuation으로, marking은 동시에",
      "detail": [
        "young GC는 원래 방식(evacuation, parallel-threaded, remembered set)대로 동작합니다. old generation은 다 차기 전에 임계치를 넘으면 선제적으로, garbage가 많은 일부 region만 골라 collection 합니다(Garbage-First). 아직 free region이 있으므로 살아 있는 old 객체를 free region으로 대피(evacuation)시키면 compact 할 필요가 없어 더 빠릅니다.",
        "old generation marking은 애플리케이션 코드와 concurrent 하게 실행하고, 고른 old region은 young GC 때 같이 조금씩 evacuation 합니다. 이것이 **mixed collection**입니다. 그래도 회수가 따라가지 못하면 parallel, STW, mark-sweep-compact인 full GC가 동작합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
                "label": "garbage 많음",
                "tone": "warn"
              }
            ]
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "free",
          "to": "old",
          "kind": "response",
          "label": "free region",
          "description": "old가 다 차기 전이라 아직 free region이 있다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "old",
          "to": "free",
          "kind": "data",
          "label": "살아 있는 old 객체 대피",
          "description": "garbage가 많은 old region의 살아 있는 객체를 free region으로 evacuation 해 compact 없이 회수한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "회수",
                    "tone": "committed"
                  },
                  {
                    "id": "old-n",
                    "label": "compact 없음",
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
      "title": "Young-Only phase와 Space-Reclamation phase를 번갈아 돈다",
      "detail": [
        "Young-Only phase에서는 평소 young GC만 하다가, old generation 점유율이 임계치를 넘으면 그다음 young GC가 Concurrent Start가 되어 marking을 시작합니다. 이때도 틈틈이 young GC는 발생하고, Remark와 Cleanup을 지나며 회수할 old region을 확정합니다.",
        "Space-Reclamation phase(= mixed collection)에서는 young GC 때마다 선별된 old region 중 일부를 evacuation 하고, 더 해도 의미가 없겠다 싶으면 Young-Only phase로 돌아옵니다. 강의에서는 이를 young GC에 \"숟가락을 얹는다(piggybacked)\"고 표현했습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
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
          "to": "eden",
          "kind": "control",
          "label": "young GC",
          "description": "Young-Only phase에서는 young GC만 돈다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Young-Only",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "임계치 넘음",
          "description": "old generation 점유율이 임계치를 넘는다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "임계치 넘음",
                    "tone": "warn"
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
          "to": "stack",
          "kind": "control",
          "label": "Concurrent Start",
          "description": "그다음 young GC가 Concurrent Start가 되어 marking을 시작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "marking 시작",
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
          "from": "old",
          "to": "free",
          "kind": "data",
          "label": "mixed GC",
          "description": "Space-Reclamation phase에서 mixed GC로 old region을 회수한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Space-Reclamation",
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
      "title": "보통의 young GC는 old 객체에서 탐색을 멈춘다",
      "detail": [
        "예제에서 1, 4, 6, 7, 8, 9, 10, 12는 young 객체이고 2, 3, 5, 11, 13, 14, 15는 old 객체입니다. 보통의 young GC는 young 객체만 따라가서, old 객체 5(GC root가 직접 참조)와 2, 3, 11(young 객체가 참조)에서 탐색을 멈춥니다.",
        "old 객체가 young 객체를 참조하는 경우는 young generation remembered set으로 찾습니다. remembered set에 있는 2와 11은 young 객체 12, 10을 찾는 출발점으로만 쓰입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "idle",
            "items": [
              {
                "id": "stack-b",
                "label": "비어 있음",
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
          "from": "gc",
          "to": "eden",
          "kind": "control",
          "label": "young만 따라감",
          "description": "보통의 young GC는 young 객체만 따라가 marking 한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "young marking",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "5, 2, 3, 11",
          "description": "old 객체 5, 2, 3, 11에서 탐색을 멈춘다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "5, 2, 3, 11",
                    "tone": "default"
                  },
                  {
                    "id": "old-n",
                    "label": "여기서 탐색 멈춤",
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
      "title": "Concurrent Start는 GC root가 직접 참조하는 old 객체만 push 한다",
      "detail": [
        "old에 객체가 쌓이면 old 객체도 marking 해야 합니다. 참조된 old 객체를 모두 mark stack에 push 하면 예제에서는 5, 2, 3, 11이 쌓이지만, 그러면 young GC pause time이 길어집니다.",
        "그래서 G1 GC는 young GC 중에는 GC root가 old 객체를 직접 참조할 때만 그 객체를 push 하고 다음 young 객체로 넘어갑니다. 예제에서는 5의 주소만 push 됩니다. young GC에 이 작업을 얹어서 하는 단계가 Concurrent Start이고, STW입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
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
          "to": "eden",
          "kind": "control",
          "label": "young GC",
          "description": "임계치를 넘은 뒤의 young GC가 Concurrent Start로 동작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Concurrent Start",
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
          "from": "gc",
          "to": "stack",
          "kind": "control",
          "label": "push 5",
          "description": "GC root가 직접 참조하는 old 객체 5를 mark stack에 push 한다",
          "apply": {
            "nodes": {
              "stack": {
                "items": [
                  {
                    "id": "stack-b",
                    "label": "5",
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
      "title": "Root region scanning이 survivor에서 참조된 old 객체를 찾는다",
      "detail": [
        "young GC가 끝나면 survivor region에는 살아 있는 young 객체만 남습니다. 이 survivor region들을 Root regions라고 하고, 이를 스캔해 직접 참조되는 old 객체 2, 3, 11을 mark stack에 push 합니다. 이 단계가 Root region scanning입니다.",
        "Root region scanning은 애플리케이션과 동시에(concurrently) 진행하되, 다음 young GC 전까지 끝내야 합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "idle",
            "items": [
              {
                "id": "surv-b",
                "label": "Root regions",
                "tone": "new"
              }
            ]
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "idle",
            "items": [
              {
                "id": "stack-b",
                "label": "5",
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
          "from": "app",
          "to": "app",
          "kind": "control",
          "label": "실행 중",
          "description": "Root region scanning은 애플리케이션과 동시에 실행된다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "실행 중",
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
          "from": "surv",
          "to": "surv",
          "kind": "control",
          "label": "",
          "description": "survivor region을 스캔해 참조된 old 객체를 찾는다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-n",
                    "label": "스캔",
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
          "to": "stack",
          "kind": "control",
          "label": "push 2, 3, 11",
          "description": "찾은 old 객체 2, 3, 11을 mark stack에 push 한다",
          "apply": {
            "nodes": {
              "stack": {
                "items": [
                  {
                    "id": "stack-b",
                    "label": "11, 3, 2, 5",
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
      "id": "s13",
      "title": "Concurrent marking은 mark stack을 pop/push 하며 비운다",
      "detail": [
        "mark stack에 11, 3, 2, 5가 위에서부터 쌓여 있으면, pop 11, pop 3 & push 13, pop 13 & push 14, pop 14, pop 2, pop 5 & push 15, pop 15 순서로 진행합니다.",
        "mark stack이 비면 살아 있는 old 객체 2, 3, 5, 11, 13, 14, 15가 모두 marking 된 것입니다. 이 단계도 애플리케이션과 동시에 진행됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "실행 중",
                "tone": "committed"
              }
            ]
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "idle",
            "items": [
              {
                "id": "stack-b",
                "label": "11, 3, 2, 5",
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
          "from": "stack",
          "to": "old",
          "kind": "control",
          "label": "pop 3 & push 13",
          "description": "3을 pop 하고 3이 참조하는 13을 push 한다",
          "apply": {
            "nodes": {
              "stack": {
                "items": [
                  {
                    "id": "stack-b",
                    "label": "13, 2, 5",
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
          "from": "stack",
          "to": "old",
          "kind": "control",
          "label": "pop 5 & push 15",
          "description": "5를 pop 하고 15를 push 한다",
          "apply": {
            "nodes": {
              "stack": {
                "items": [
                  {
                    "id": "stack-b",
                    "label": "15",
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
          "from": "stack",
          "to": "old",
          "kind": "control",
          "label": "pop 15",
          "description": "15까지 pop 해 mark stack이 비면 살아 있는 old 객체가 모두 marking 된다",
          "apply": {
            "nodes": {
              "stack": {
                "items": [
                  {
                    "id": "stack-b",
                    "label": "빔",
                    "tone": "committed"
                  }
                ]
              },
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "marking 끝",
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
      "id": "s14",
      "title": "Remark와 Cleanup은 STW로 marking을 마무리한다",
      "detail": [
        "Remark는 별도의 STW 단계입니다. SATB buffer를 비워(drain) marking을 마무리하고, 완전히 비었다고 판단된 old region은 바로 회수합니다.",
        "Cleanup도 STW 단계입니다. CSet(collection set) candidate regions를 확정하고, Space-Reclamation(mixed collection) 단계를 실제로 실행할지 결정합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "멈춤",
                "tone": "warn"
              }
            ]
          },
          "eden": {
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
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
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
          "to": "gc",
          "kind": "control",
          "label": "Remark",
          "description": "Remark는 STW로 SATB buffer를 비우며 marking을 마무리한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Remark",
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
          "to": "free",
          "kind": "control",
          "label": "완전히 빈 old region",
          "description": "완전히 빈 old region은 바로 free list로 회수한다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "회수",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "CSet candidate",
          "description": "Cleanup은 STW로 CSet candidate regions를 확정한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Cleanup",
                    "tone": "warn"
                  }
                ]
              },
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "CSet candidate",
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
      "id": "s15",
      "title": "mixed GC는 young region과 old region 일부를 함께 evacuation 한다",
      "detail": [
        "예제에서 5, 3, 11, 13, 14가 있는 old region이 CSet candidate이고 mixed GC 한 번에 region 3개를 회수한다고 가정합니다. young 부분에서 살아 있는 1, 10, 12와 6, 8을 새 survivor로 복사하고, CSet candidate 중 3, 5, 14가 있는 region 세 개의 살아 있는 객체를 free region 하나로 evacuation 한 뒤 원래 region들을 회수합니다.",
        "각 old region은 자기 remembered set을 가지고 있어, 옮겨진 객체를 참조하던 곳의 주소를 바뀐 위치로 갱신할 수 있습니다. 남은 11, 13이 있는 region은 다음 mixed GC로 회수되거나, 의미가 없으면 Young-Only phase로 전환됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "eden": {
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
                "label": "CSet candidate",
                "tone": "new"
              }
            ]
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "removed",
            "items": []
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
          "label": "1, 10, 12와 6, 8",
          "description": "young 객체 1, 10, 12와 6, 8을 새 survivor로 evacuation 한다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-b",
                    "label": "새 survivor",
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
          "from": "old",
          "to": "free",
          "kind": "data",
          "label": "3, 5, 14 region evacuation",
          "description": "CSet candidate 중 3, 5, 14가 있는 old region 세 개를 evacuation 하고 11, 13은 남긴다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "11, 13 남음",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "free",
          "to": "free",
          "kind": "control",
          "label": "region 3개 회수",
          "description": "region 3개를 free list로 회수하고 remembered set으로 참조 주소를 갱신한다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "region 3개 회수",
                    "tone": "committed"
                  },
                  {
                    "id": "free-n",
                    "label": "주소 갱신",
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
      "title": "marking 도중 참조가 바뀌면 살아 있는 객체를 놓친다",
      "detail": [
        "GC가 A, B, D를 marking 한 뒤, 애플리케이션이 A가 D 대신 E를 참조하게 바꾸고 C에서 E로 가는 참조를 끊습니다. 이어서 GC가 C를 marking 해도 C에서는 E로 갈 수 없습니다.",
        "marking이 끝나면 아무도 참조하지 않는 D는 살아 있다고 marking 되어 있고, 이미 marking이 끝난 A가 참조하는 E는 방문되지 않은 채 남습니다. 강의에서는 두 객체를 \"???\"로 표시하고 어떻게 처리할지를 질문으로 남겼습니다."
      ],
      "note": "글에서는 Remark 단계의 SATB buffer가 이 문제와 관련된 것으로 보인다고 적었습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "surv": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "humo": {
            "status": "removed",
            "items": []
          },
          "free": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "stack": {
            "status": "idle",
            "items": [
              {
                "id": "stack-b",
                "label": "A, B, D marking",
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
          "from": "app",
          "to": "eden",
          "kind": "error",
          "label": "A → E, C → E 끊기",
          "description": "marking 도중 애플리케이션이 A가 E를 참조하게 바꾸고 C → E 참조를 끊는다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "참조 변경",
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
          "from": "stack",
          "to": "old",
          "kind": "control",
          "label": "C marking",
          "description": "GC가 C를 marking 하지만 E로 가는 참조가 없어 E는 방문되지 않는다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "E ???",
                    "tone": "expired"
                  },
                  {
                    "id": "old-n",
                    "label": "방문 안 됨",
                    "tone": "expired"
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
      "young GC는 원래 방식대로 evacuation(mark-copy), parallel-threaded, STW, remembered set을 씁니다.",
      "heap을 region 단위로 나눠 young/old 크기를 유연하게 관리합니다. `-Xmx` 6G를 12개로 나누면 region 하나는 512MB입니다.",
      "old generation이 다 차기 전에 garbage가 많은 일부 region만 collection 합니다(Garbage-First).",
      "old region도 free region으로 evacuation 하므로, 간혹 발생하는 full GC가 아니면 compact 하지 않습니다.",
      "old 객체 marking은 애플리케이션과 동시에 하고, mixed collection으로 young GC 때 old region을 조금씩 회수합니다.",
      "marking 도중 애플리케이션이 참조를 바꾸면 살아 있는 객체가 방문되지 않을 수 있습니다."
    ],
    "commands": [
      "-XX:+UseG1GC"
    ]
  }
}

export default lesson
