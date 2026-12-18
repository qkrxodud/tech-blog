// 4장 JVM TLAB (Thread Local Allocation Buffer) — 사실은 content/jvm-tlab/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "jvm-tlab",
  "category": "gc",
  "order": 4,
  "title": "JVM TLAB (Thread Local Allocation Buffer)",
  "subtitle": "여러 스레드가 동시에 객체를 만들 때 TLAB이 pointer bump로 경합 없이 할당하는 방식과, 공간이 부족할 때의 retire·TLAB 밖 할당, 크기 결정과 플래그를 따라갑니다.",
  "section": "JVM과 GC의 기초",
  "nodes": [
    {
      "id": "ta",
      "label": "Thread A",
      "kind": "thread",
      "x": 200,
      "y": 129,
      "sublabel": "new로 객체 생성"
    },
    {
      "id": "tb",
      "label": "Thread B",
      "kind": "thread",
      "x": 800,
      "y": 129,
      "sublabel": "new로 객체 생성"
    },
    {
      "id": "tlaba",
      "label": "TLAB A",
      "kind": "memory",
      "x": 200,
      "y": 311,
      "sublabel": "start·top·end"
    },
    {
      "id": "eden",
      "label": "공유 Eden",
      "kind": "memory",
      "x": 500,
      "y": 311,
      "sublabel": "TLAB 밖 영역"
    },
    {
      "id": "tlabb",
      "label": "TLAB B",
      "kind": "memory",
      "x": 800,
      "y": 311,
      "sublabel": "start·top·end"
    },
    {
      "id": "gc",
      "label": "GC",
      "kind": "thread",
      "x": 500,
      "y": 493,
      "sublabel": "회수·크기 재계산"
    }
  ],
  "edges": [
    {
      "id": "ta-tlaba",
      "from": "ta",
      "to": "tlaba"
    },
    {
      "id": "tb-tlabb",
      "from": "tb",
      "to": "tlabb"
    },
    {
      "id": "ta-eden",
      "from": "ta",
      "to": "eden"
    },
    {
      "id": "tb-eden",
      "from": "tb",
      "to": "eden"
    },
    {
      "id": "gc-eden",
      "from": "gc",
      "to": "eden"
    },
    {
      "id": "gc-tlaba",
      "from": "gc",
      "to": "tlaba"
    },
    {
      "id": "gc-tlabb",
      "from": "gc",
      "to": "tlabb"
    }
  ],
  "intro": {
    "problem": "Eden의 할당 포인터가 하나뿐이면 여러 스레드가 동시에 객체를 만들 때 같은 메모리를 받거나, 락으로 막아 할당마다 기다려야 합니다. 객체 생성이 매우 빈번한 Java에서는 이 경합이 큰 성능 병목이 됩니다.",
    "why": [
      "TLAB은 Eden 안에서 특정 스레드에게 전용으로 준 할당 영역입니다. 스레드는 자기 TLAB의 top에 객체 크기를 더하기만 하면 되므로 동기화 없이 할당합니다.",
      "공간이 부족하면 refill waste 한도에 따라 TLAB을 retire하고 새로 받거나, 그 객체만 TLAB 밖에 할당합니다. TLAB 크기는 GC마다 스레드별 할당 비율로 다시 계산합니다."
    ],
    "goals": [
      "할당 포인터 하나를 두 스레드가 함께 쓸 때의 겹침",
      "pointer bump로 top만 옮기는 할당",
      "공간이 부족할 때 retire와 TLAB 밖 할당이 갈리는 기준",
      "GC마다 스레드별 TLAB 크기를 다시 정하는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "할당 포인터가 하나면 두 스레드가 같은 블록을 받는다",
      "detail": [
        "`new`로 객체를 만들면 JVM은 Young Generation의 Eden에 먼저 놓습니다. 싱글 스레드에서는 문제가 없지만, Eden에 다음 객체를 놓을 위치를 가리키는 할당 포인터(top)가 하나뿐이라면 두 스레드가 동시에 요청했을 때 같은 메모리 블록을 받을 수 있습니다.",
        "동기화가 없으면 Thread A와 Thread B가 같은 위치 100을 받아 객체가 겹칩니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "top = 100",
                "tone": "new"
              }
            ]
          },
          "tlabb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "eden",
          "kind": "error",
          "label": "top 읽음: 100",
          "description": "Thread A가 Eden의 할당 포인터 top을 100으로 읽는다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "tb",
          "to": "eden",
          "kind": "error",
          "label": "top 읽음: 100",
          "description": "Thread B도 같은 top 100을 읽는다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "eden",
          "to": "eden",
          "kind": "error",
          "label": "객체가 겹침",
          "description": "두 스레드가 같은 위치를 받아 객체가 겹친다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "객체가 겹침",
                    "tone": "expired"
                  },
                  {
                    "id": "eden-n",
                    "label": "같은 위치 100",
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
      "title": "락이나 CAS로 막으면 할당마다 기다린다",
      "detail": [
        "단순한 해결은 락(Lock)이나 CAS로 동기화하는 것이지만, 그러면 할당할 때마다 동기화 비용이 들고 다른 스레드는 기다려야 합니다.",
        "Java는 객체 생성이 매우 빈번하기 때문에 이 경합이 큰 성능 병목이 됩니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "removed",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "eden",
          "kind": "request",
          "label": "락 잡고 할당",
          "description": "Thread A가 락을 잡고 할당한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "A가 잡음",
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
          "from": "tb",
          "to": "eden",
          "kind": "error",
          "label": "락 기다림",
          "description": "Thread B는 락이 풀릴 때까지 기다린다",
          "apply": {
            "nodes": {
              "tb": {
                "items": [
                  {
                    "id": "tb-b",
                    "label": "대기",
                    "tone": "warn"
                  },
                  {
                    "id": "tb-n",
                    "label": "할당마다 동기화 비용",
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
      "title": "Eden 안에 스레드마다 전용 할당 영역을 둔다",
      "detail": [
        "TLAB은 Eden 내부에서 특정 스레드에게 전용으로 할당된 영역입니다. 그 영역에는 오직 하나의 스레드만 새 객체를 할당하고, 각 TLAB은 시작 위치(start), 다음 객체를 놓을 위치(top), 끝 위치(end)로 관리됩니다.",
        "스레드는 자기 TLAB의 top만 옮기므로 경합하지 않고, TLAB에 들어가지 않는 할당은 TLAB 밖 공유 영역에서 처리합니다. 전용인 것은 할당뿐이라, TLAB 안의 객체도 다른 스레드가 자유롭게 참조할 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "active",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "tlaba",
          "kind": "request",
          "label": "자기 TLAB에",
          "description": "Thread A가 자기 TLAB에 객체를 할당한다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "A 전용",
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
          "from": "tb",
          "to": "tlabb",
          "kind": "request",
          "label": "자기 TLAB에",
          "description": "Thread B도 자기 TLAB에 할당해 서로 경합하지 않는다",
          "apply": {
            "nodes": {
              "tlabb": {
                "items": [
                  {
                    "id": "tlabb-b",
                    "label": "B 전용",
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
      "id": "s4",
      "title": "top에 크기를 더하기만 하면 할당이 끝난다",
      "detail": [
        "가장 빈번한 정상 경로는 TLAB의 top에 객체 크기를 더하고 진행하는 포인터 범프 할당입니다. HotSpot의 JIT 컴파일러가 이 경로를 생성 코드 안에 인라인으로 넣어, 대부분의 할당은 GC 코드를 호출하지 않고 끝납니다.",
        "객체 A(16B), B(24B)는 `top + size`가 `end`를 넘지 않아 top만 옮기면 됩니다. 남은 공간에 들어가지 않는 C는 slow path로 넘어갑니다."
      ],
      "note": "pointer bump는 할당할 공간이 연속되어 있어야 쓸 수 있습니다. 3장에서 본 Compact나 G1의 evacuation처럼 연속된 빈 공간을 만드는 과정이 이 할당 방식을 받쳐 줍니다.",
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "tlaba",
          "kind": "request",
          "label": "A(16B)",
          "description": "A(16B)는 top만 16 옮기면 할당이 끝난다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "top += 16",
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
          "from": "ta",
          "to": "tlaba",
          "kind": "request",
          "label": "B(24B)",
          "description": "B(24B)도 동기화 없이 top만 옮긴다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "top += 24",
                    "tone": "committed"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "동기화 없음",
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
          "from": "ta",
          "to": "tlaba",
          "kind": "error",
          "label": "C",
          "description": "C는 남은 공간에 들어가지 않아 slow path로 넘어간다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "end를 넘음",
                    "tone": "warn"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "slow path로",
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
      "title": "새 TLAB, TLAB 밖 할당, GC, 그리고 OutOfMemoryError",
      "detail": [
        "HotSpot 소스(`MemAllocator`) 기준으로, 먼저 지금 TLAB의 남은 공간을 버릴지 판단하고 버린다면 새 TLAB을 받습니다(①). 버리기 아깝거나 새 TLAB을 받지 못하면 공유 영역에 직접 할당하는데, 여러 스레드가 함께 쓰므로 이 경로에는 동기화가 필요합니다(②).",
        "그래도 공간이 없으면 GC로 메모리를 회수한 뒤 다시 시도하고(③), GC 뒤에도 공간이 없을 때 OutOfMemoryError가 발생합니다(④). JVM은 네 번째를 최대한 피하려 합니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "①",
          "from": "gc",
          "to": "tlaba",
          "kind": "control",
          "label": "① 새 TLAB",
          "description": "남은 공간을 버리고 새 TLAB을 받는다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "새 TLAB",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "②",
          "from": "ta",
          "to": "eden",
          "kind": "request",
          "label": "② TLAB 밖 할당",
          "description": "버리기 아깝거나 새 TLAB을 받지 못하면 공유 영역에 직접 할당한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "동기화 필요",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "③",
          "from": "gc",
          "to": "eden",
          "kind": "control",
          "label": "③ GC로 회수 후 재시도",
          "description": "그래도 공간이 없으면 GC로 메모리를 회수한 뒤 다시 시도한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "회수",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "④",
          "from": "eden",
          "to": "eden",
          "kind": "error",
          "label": "④ OutOfMemoryError",
          "description": "GC 뒤에도 공간이 없으면 OutOfMemoryError가 난다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "할당 실패",
                    "tone": "expired"
                  },
                  {
                    "id": "eden-n",
                    "label": "최악의 경우",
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
      "id": "s6",
      "title": "남은 공간이 한도보다 작으면 TLAB을 retire한다",
      "detail": [
        "첫 판단의 기준이 refill waste 한도입니다. 처음 값은 TLAB 크기를 `-XX:TLABRefillWasteFraction=N`(기본값 64)으로 나눈 값이라, 기본 설정에서는 TLAB 크기의 1/64(약 1.6%)보다 적게 남았을 때 TLAB을 바꿉니다.",
        "TLAB 크기가 491KB면 한도는 약 7.7KB입니다. 남은 공간이 3KB면 한도보다 작으므로 TLAB을 retire하고 새 TLAB을 받습니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": [
              {
                "id": "tlaba-b",
                "label": "3KB 남음",
                "tone": "warn"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "tlaba",
          "kind": "error",
          "label": "들어가지 않는 객체",
          "description": "남은 3KB에 들어가지 않는 객체를 할당하려 한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "tlaba",
          "to": "tlaba",
          "kind": "control",
          "label": "retire",
          "description": "남은 공간이 refill waste 한도(약 7.7KB)보다 작아 TLAB을 retire한다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "retire",
                    "tone": "default"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "한도보다 작음",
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
          "to": "tlaba",
          "kind": "control",
          "label": "새 TLAB",
          "description": "새 TLAB을 받는다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "새 TLAB",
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
      "title": "남은 공간이 크면 그 객체만 TLAB 밖에 둔다",
      "detail": [
        "남은 공간이 100KB면 버리기에는 크므로 TLAB은 그대로 두고, 들어가지 않는 200KB 객체만 TLAB 밖(공유 Eden)에 직접 할당합니다(Slow Allocation).",
        "Slow Allocation이 한 번 일어날 때마다 JVM은 한도를 `-XX:TLABWasteIncrement=N`(기본값 4) word만큼 올립니다. 같은 크기의 객체를 반복해서 할당하는 스레드가 계속 slow path에 머무르지 않게 하려는 것이고, 새 TLAB을 받으면 한도는 처음 값으로 돌아갑니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": [
              {
                "id": "tlaba-b",
                "label": "100KB 남음",
                "tone": "new"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "eden",
          "kind": "request",
          "label": "200KB 객체만 밖에",
          "description": "남은 100KB는 버리기 아까워 200KB 객체만 공유 Eden에 할당한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "Slow Allocation",
                    "tone": "warn"
                  }
                ]
              },
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "TLAB 유지",
                    "tone": "committed"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "한도 +4 word",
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
      "title": "retire된 TLAB의 남은 공간은 더미 객체로 채운다",
      "detail": [
        "retire된 TLAB의 남은 공간은 다른 스레드에 다시 나눠 주지 않습니다. JVM은 GC가 힙을 순서대로 훑을(파싱할) 수 있도록 이 공간을 더미(Filler) 객체로 채워 둡니다.",
        "이 공간은 다음 GC 때 함께 정리됩니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": [
              {
                "id": "tlaba-b",
                "label": "retire됨",
                "tone": "default"
              }
            ]
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "tlaba",
          "to": "tlaba",
          "kind": "control",
          "label": "Filler 객체",
          "description": "retire된 TLAB의 남은 공간을 Filler 객체로 채운다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "Filler 객체",
                    "tone": "default"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "GC가 파싱할 수 있게",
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
          "from": "gc",
          "to": "tlaba",
          "kind": "data",
          "label": "다음 GC 때 정리",
          "description": "이 공간은 다음 GC 때 함께 정리된다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "회수됨",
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
      "title": "GC마다 스레드별 할당 비율로 TLAB 크기를 다시 정한다",
      "detail": [
        "TLAB 크기는 스레드마다 동적으로 조정됩니다(`-XX:+ResizeTLAB`, 기본 활성화). 스레드가 시작할 때는 Eden을 할당하는 스레드 수의 평균과 목표 refill 횟수로 나눠 초기 크기를 정하고, GC가 일어나면 모든 TLAB을 retire한 뒤 스레드마다 Eden에서 할당한 비율을 가중 평균(`TLABAllocationWeight`, 기본값 35)으로 갱신합니다.",
        "다음 크기는 \"Eden 용량 × 할당 비율 평균 / 목표 refill 횟수\"이고, `MinTLABSize`(기본 2KB)와 최대 크기 사이로 맞춥니다. 목표 refill 횟수는 `100 / (2 × TLABWasteTargetPercent)`로 기본 50번입니다. 그래서 많이 할당하는 스레드는 큰 TLAB을, 적게 할당하는 스레드는 작은 TLAB을 받습니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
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
          "to": "tlaba",
          "kind": "control",
          "label": "모두 retire",
          "description": "GC가 TLAB A를 retire하고 할당 비율을 갱신한다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "많이 할당",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1",
          "from": "gc",
          "to": "tlabb",
          "kind": "control",
          "label": "모두 retire",
          "description": "TLAB B도 retire하고 할당 비율을 갱신한다",
          "apply": {
            "nodes": {
              "tlabb": {
                "items": [
                  {
                    "id": "tlabb-b",
                    "label": "적게 할당",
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
          "label": "크기 재계산",
          "description": "많이 할당한 스레드는 큰 TLAB을, 적게 할당한 스레드는 작은 TLAB을 받는다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "크기 재계산",
                    "tone": "committed"
                  }
                ]
              },
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "큰 TLAB",
                    "tone": "committed"
                  }
                ]
              },
              "tlabb": {
                "items": [
                  {
                    "id": "tlabb-b",
                    "label": "작은 TLAB",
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
      "title": "스레드가 끝나도 객체는 Eden에 남는다",
      "detail": [
        "스레드가 종료되면 이미 생성된 객체들은 Eden에 그대로 남아 GC가 관리합니다.",
        "스레드의 TLAB은 retire되고, 남은 미사용 공간은 GC가 힙을 파싱할 수 있도록 더미(Filler) 객체로 채워집니다. 이 공간은 다음 GC 때 Eden과 함께 회수됩니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "tb",
          "to": "tb",
          "kind": "control",
          "label": "종료",
          "description": "Thread B가 종료된다",
          "apply": {
            "nodes": {
              "tb": {
                "items": [
                  {
                    "id": "tb-b",
                    "label": "종료",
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
          "from": "tlabb",
          "to": "tlabb",
          "kind": "control",
          "label": "retire·Filler",
          "description": "TLAB B는 retire되고 남은 공간은 Filler 객체로 채워진다",
          "apply": {
            "nodes": {
              "tlabb": {
                "items": [
                  {
                    "id": "tlabb-b",
                    "label": "retire·Filler",
                    "tone": "default"
                  },
                  {
                    "id": "tlabb-n",
                    "label": "객체는 그대로 남음",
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
          "to": "tlabb",
          "kind": "data",
          "label": "다음 GC 때 Eden과 함께",
          "description": "남은 공간은 다음 GC 때 Eden과 함께 회수된다",
          "apply": {
            "nodes": {
              "tlabb": {
                "items": [
                  {
                    "id": "tlabb-b",
                    "label": "회수됨",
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
      "title": "TLAB을 끄면 할당 속도가 크게 떨어진다",
      "detail": [
        "TLAB 없이 할당하면 스레드가 하나여도 공유 포인터를 옮길 때마다 CAS 같은 원자 연산이 필요합니다. CAS는 스토어 버퍼를 비우고 메모리에 반영될 때까지 기다려야 해서 일반 store보다 비싸고, HotSpot에서는 TLAB을 끄면 할당마다 JIT 코드에서 VM 내부 코드로 호출이 넘어갑니다.",
        "Aleksey Shipilëv의 Epsilon GC 벤치마크에서 TLAB을 쓰면 단일 스레드로 초당 약 2.5GB를 할당했습니다. `-XX:-UseTLAB`로는 581MB/s로 떨어지고 실행 시간이 223ms에서 2,785ms로 늘었으며, 스레드 두 개에서는 408ms와 8,491ms로 약 20배 차이가 났습니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "tlaba",
          "kind": "request",
          "label": "TLAB: 약 2.5GB/s",
          "description": "TLAB을 쓰면 단일 스레드로 초당 약 2.5GB를 할당한다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "223ms",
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
          "from": "tb",
          "to": "eden",
          "kind": "error",
          "label": "-XX:-UseTLAB: 581MB/s",
          "description": "TLAB을 끄면 581MB/s로 떨어지고 실행 시간이 2,785ms로 늘어난다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "2,785ms",
                    "tone": "expired"
                  },
                  {
                    "id": "eden-n",
                    "label": "할당마다 CAS",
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
      "id": "s12",
      "title": "대부분은 기본값으로 두고, 최대 크기 플래그는 없다",
      "detail": [
        "HotSpot JDK 17·21 기준으로 `-XX:+UseTLAB`와 `-XX:+ResizeTLAB`는 기본 활성화, `-XX:TLABSize=N`은 0(자동), `-XX:MinTLABSize=N`은 2KB, `-XX:TLABWasteTargetPercent=N`은 1, `-XX:TLABWasteIncrement=N`은 4, `-XX:TLABRefillWasteFraction=N`은 64입니다.",
        "TLAB 최대 크기를 정하는 플래그는 따로 없습니다. `-XX:MaxTLABSize`는 HotSpot에 없어 `Unrecognized VM option`으로 JVM이 시작되지 않고, 최대 크기는 힙 구현이 정합니다. G1에서는 humongous 객체 기준(region 크기의 절반)이 최대 크기입니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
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
          "label": "-XX:+ResizeTLAB",
          "description": "ResizeTLAB이 기본으로 켜져 있어 GC마다 크기를 다시 계산한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "-XX:+ResizeTLAB",
                    "tone": "committed"
                  },
                  {
                    "id": "gc-n",
                    "label": "기본 활성화",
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
          "from": "tlaba",
          "to": "tlaba",
          "kind": "control",
          "label": "최대 = 힙 구현",
          "description": "TLAB 최대 크기는 플래그가 아니라 힙 구현이 정한다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "최대 = 힙 구현",
                    "tone": "new"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "G1: region 절반",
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
      "title": "-Xlog:gc+tlab=trace로 refill과 waste를 본다",
      "detail": [
        "JDK 9부터는 `-Xlog:gc+tlab=trace`로 TLAB 동작을 봅니다. `-XX:+PrintTLAB`는 JDK 8까지 쓰던 옵션이라 JDK 17·21에서는 `Unrecognized VM option`으로 시작되지 않습니다. `slow allocs`는 TLAB 외부 할당 횟수로 높으면 문제이고, `refills`는 재충전 횟수, `waste`는 낭비 비율로 낮을수록 효율적입니다.",
        "JDK 21(G1, `-Xmx64m`)에서는 `desired_size: 471KB`, `refill waste: 7536B`처럼 찍힙니다. 471KB / 64 = 7,536B로 앞에서 본 한도 계산과 같고, `TLAB new size`의 `refills 50`은 목표 refill 횟수입니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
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
          "to": "tlaba",
          "kind": "control",
          "label": "GC마다 통계",
          "description": "GC마다 TLAB 로그에 refill waste 7,536B가 찍힌다",
          "apply": {
            "nodes": {
              "tlaba": {
                "items": [
                  {
                    "id": "tlaba-b",
                    "label": "한도 7,536B",
                    "tone": "new"
                  },
                  {
                    "id": "tlaba-n",
                    "label": "471KB / 64",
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
      "title": "Slow Allocation이 많을 때 볼 세 가지",
      "detail": [
        "큰 배열·객체는 남은 공간이 한도보다 크면 공유 Eden에, TLAB 최대 크기보다 크면 항상 TLAB 밖에 할당되고, G1에서는 region 크기의 절반 이상이면 humongous 객체로 따로 할당됩니다. 객체 크기를 줄이거나 나눠서 할당하는 방법을 먼저 검토합니다. 스레드가 너무 많으면 각 TLAB이 작아져 자주 재충전하므로 스레드 풀 크기를 조정합니다.",
        "할당 속도가 지나치게 높으면 GC 튜닝과 함께 Young 크기(`-Xmn`) 조정을 고려하되, G1은 Young 크기로 pause 목표를 맞추므로 3장에서 본 것처럼 `-Xmn`으로 고정하지 않는 것이 좋습니다."
      ],
      "enter": {
        "nodes": {
          "ta": {
            "status": "idle",
            "items": []
          },
          "tb": {
            "status": "idle",
            "items": []
          },
          "tlaba": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": []
          },
          "tlabb": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ta",
          "to": "eden",
          "kind": "error",
          "label": "큰 배열·객체",
          "description": "큰 배열·객체는 TLAB 밖에 할당된다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "TLAB 밖 할당",
                    "tone": "warn"
                  },
                  {
                    "id": "eden-n",
                    "label": "크기를 줄이거나 나눔",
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
          "from": "tb",
          "to": "tb",
          "kind": "control",
          "label": "스레드가 많으면",
          "description": "스레드가 많으면 각 TLAB이 작아져 자주 재충전한다",
          "apply": {
            "nodes": {
              "tb": {
                "items": [
                  {
                    "id": "tb-b",
                    "label": "스레드가 많으면",
                    "tone": "warn"
                  },
                  {
                    "id": "tb-n",
                    "label": "TLAB이 작아짐",
                    "tone": "default"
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
      "TLAB은 Eden 안의 스레드 전용 할당 영역이고, 전용인 것은 할당뿐이라 그 안의 객체는 다른 스레드도 참조할 수 있습니다.",
      "정상 경로는 top에 크기를 더하는 pointer bump라 동기화가 필요 없고, JIT 컴파일러가 이 경로를 생성 코드에 인라인으로 넣습니다.",
      "공간이 부족하면 새 TLAB, TLAB 밖 할당, GC, OutOfMemoryError 순으로 이어지고, 남은 공간이 refill waste 한도(TLAB 크기의 1/64)보다 작을 때 retire합니다.",
      "TLAB 크기는 GC마다 스레드별 할당 비율로 다시 계산되어, 많이 할당하는 스레드가 큰 TLAB을 받습니다.",
      "TLAB을 끄면 할당마다 CAS가 필요해 할당 속도가 크게 떨어집니다. 대부분은 기본값으로 두고, Slow Allocation이 많을 때 TLAB 통계를 먼저 봅니다."
    ],
    "commands": [
      "-XX:+UseTLAB",
      "-XX:-UseTLAB",
      "-XX:+ResizeTLAB",
      "-XX:TLABRefillWasteFraction=N",
      "-XX:TLABWasteIncrement=N",
      "-Xlog:gc+tlab=trace"
    ]
  }
}

export default lesson
