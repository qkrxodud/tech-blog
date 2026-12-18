// 6장 TLAB과 Generation 크기 조정: Serial GC의 힙 크기 옵션 — 사실은 content/gc-heap-generation-sizing/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-heap-generation-sizing",
  "category": "gc",
  "order": 6,
  "title": "TLAB과 Generation 크기 조정: Serial GC의 힙 크기 옵션",
  "subtitle": "Serial GC의 GC 로그와 TLAB을 읽고, -Xmx·-Xms의 예약과 커밋, generation 크기 옵션을 정리합니다.",
  "section": "세대별 GC와 컬렉터",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 120,
      "y": 295,
      "sublabel": "객체를 만든다"
    },
    {
      "id": "tlab",
      "label": "TLAB",
      "kind": "memory",
      "x": 360,
      "y": 139,
      "sublabel": "스레드 몫의 eden"
    },
    {
      "id": "eden",
      "label": "Eden",
      "kind": "memory",
      "x": 600,
      "y": 139,
      "sublabel": "young generation"
    },
    {
      "id": "surv",
      "label": "Survivor",
      "kind": "memory",
      "x": 840,
      "y": 139,
      "sublabel": "From"
    },
    {
      "id": "gc",
      "label": "GC 스레드",
      "kind": "thread",
      "x": 360,
      "y": 450,
      "sublabel": "Serial GC"
    },
    {
      "id": "old",
      "label": "Old",
      "kind": "memory",
      "x": 600,
      "y": 450,
      "sublabel": "Tenured"
    },
    {
      "id": "mem",
      "label": "물리 메모리",
      "kind": "memory",
      "x": 840,
      "y": 450,
      "sublabel": "커밋한 만큼 매핑"
    }
  ],
  "edges": [
    {
      "id": "app-tlab",
      "from": "app",
      "to": "tlab"
    },
    {
      "id": "tlab-eden",
      "from": "tlab",
      "to": "eden"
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
      "id": "gc-eden",
      "from": "gc",
      "to": "eden"
    },
    {
      "id": "gc-old",
      "from": "gc",
      "to": "old"
    },
    {
      "id": "eden-mem",
      "from": "eden",
      "to": "mem"
    },
    {
      "id": "old-mem",
      "from": "old",
      "to": "mem"
    },
    {
      "id": "app-eden",
      "from": "app",
      "to": "eden",
      "hidden": true,
      "dashed": true
    }
  ],
  "intro": {
    "problem": "여러 스레드가 eden에 동시에 객체를 만들면 충돌이 생기고, 락으로 막으면 병목이 됩니다. heap과 generation 크기를 잘못 잡으면 young GC가 너무 잦거나 full GC가 자주 일어납니다.",
    "why": [
      "TLAB은 eden의 일부를 스레드마다 나눠 주어, 각 스레드가 경합 없이 bump-the-pointer로 객체를 만들게 합니다.",
      "`-Xmx`는 가상 주소 공간을 예약하고 `-Xms`는 generation별로 커밋합니다. NewRatio·NewSize·SurvivorRatio로 각 generation의 크기를 정하고, 서버는 `-Xmx`와 `-Xms`를 같은 값으로 두어 확장·축소를 없앱니다."
    ],
    "goals": [
      "young GC 로그의 값이 eden·survivor·old로 옮겨 가는 모습",
      "TLAB 안 할당(fast-path)과 direct·refill(slow-path)",
      "-Xmx 예약과 -Xms 커밋, 예약 범위 안의 확장",
      "-Xmx와 -Xms를 같게 줄 때와 NewSize로 young을 고정할 때"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "young GC 로그를 힙 영역에 대응시킨다",
      "detail": [
        "Serial GC로 heap을 100MB로 고정하고 GC 로그를 출력했습니다. `Pause Young (Allocation Failure)`는 eden에 더 이상 객체를 할당할 수 없어서 young GC가 일어났다는 뜻입니다.",
        "eden은 27328K에서 0K로 비워졌고, survivor에는 살아남은 객체 1562K가 남았습니다. old generation(`Tenured`)은 1118K에서 1660K로 늘었는데, 살아남은 객체 일부가 옮겨졌기 때문입니다. heap 전체는 29M에서 3M로 줄었고 7.205ms가 걸렸습니다."
      ],
      "note": "`DefNew`의 용량 30720K는 eden(27328K)과 survivor 하나(3392K)를 더한 값이고, heap 전체 용량 96M도 100M에서 survivor 하나만큼을 뺀 값입니다. mark-copy 방식이라 survivor 두 개 중 하나는 항상 비어 있습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "27328K",
                "tone": "warn"
              },
              {
                "id": "eden-n",
                "label": "할당 불가",
                "tone": "default"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": [
              {
                "id": "surv-b",
                "label": "2104K",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "1118K",
                "tone": "default"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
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
          "label": "Pause Young",
          "description": "eden에 할당할 수 없어 GC 스레드가 young GC(Pause Young)를 시작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Pause Young",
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
          "from": "eden",
          "to": "surv",
          "kind": "data",
          "label": "살아남은 객체",
          "description": "살아남은 객체 1562K가 survivor로 복사된다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-b",
                    "label": "1562K",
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
          "from": "eden",
          "to": "old",
          "kind": "data",
          "label": "일부는 old로",
          "description": "살아남은 객체 일부가 old로 옮겨져 Tenured가 1660K가 된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "1660K",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "0K",
          "description": "eden이 27328K에서 0K로 모두 비워진다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "0K",
                    "tone": "committed"
                  },
                  {
                    "id": "eden-n",
                    "label": "모두 비워짐",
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
      "title": "full GC는 네 단계로 로그에 남는다",
      "detail": [
        "`System.gc()`로 full GC를 일으키면, 살아 있는 객체를 표시하고(Phase 1), 옮겨 갈 새 주소를 계산하고(Phase 2), 참조를 새 주소로 고치고(Phase 3), 객체를 실제로 옮기는(Phase 4) 순서로 진행됩니다. mark-sweep-compact 방식이 단계별로 로그에 남는 것입니다.",
        "young generation(`DefNew`)은 0K로 비워지고, 살아남은 객체가 old generation으로 옮겨져 1660K에서 3223K로 늘었습니다. 같은 heap에서 young GC가 7.205ms였던 것에 비해 full GC는 12.624ms가 걸렸습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "13649K",
                "tone": "default"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": [
              {
                "id": "surv-b",
                "label": "1562K",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "1660K",
                "tone": "default"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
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
          "label": "Pause Full",
          "description": "System.gc()로 GC 스레드가 full GC(Pause Full)를 시작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Pause Full",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "",
          "description": "살아 있는 객체 표시, 새 주소 계산, 참조 수정, 객체 이동 순서로 진행한다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-n",
                    "label": "Phase 1~4",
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
          "from": "eden",
          "to": "old",
          "kind": "data",
          "label": "살아남은 객체",
          "description": "young의 살아남은 객체가 old로 옮겨져 old가 3223K가 된다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "0K",
                    "tone": "committed"
                  }
                ]
              },
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "3223K",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "surv",
          "to": "surv",
          "kind": "control",
          "label": "0K",
          "description": "survivor도 0K로 비워진다",
          "apply": {
            "nodes": {
              "surv": {
                "items": [
                  {
                    "id": "surv-b",
                    "label": "0K",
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
      "title": "remembered set을 minor GC root로 쓴다",
      "detail": [
        "young GC는 young generation만 수집합니다. 그런데 old generation의 객체가 young 객체를 참조하고 있으면, GC root에서 직접 닿지 않아도 그 young 객체는 살아 있는 것으로 봐야 합니다.",
        "old에서 young을 가리키는 참조를 따로 기록해 둔 것이 remembered set이고, young GC에서는 이것을 GC root처럼 씁니다. 기록된 참조만 따라가면 되므로 old generation 전체를 훑지 않아도 됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "active",
            "items": [
              {
                "id": "old-b",
                "label": "remembered set",
                "tone": "new"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "old",
          "kind": "control",
          "label": "기록된 참조만 봄",
          "description": "GC 스레드가 old 전체 대신 remembered set에 기록된 참조만 본다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "minor GC root",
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
          "to": "eden",
          "kind": "control",
          "label": "old → young 참조",
          "description": "old가 참조하는 young 객체를 살아 있는 객체로 표시한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "살아 있음",
                    "tone": "committed"
                  },
                  {
                    "id": "eden-n",
                    "label": "old가 참조",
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
      "title": "여러 스레드가 eden에 동시에 객체를 만들면 충돌한다",
      "detail": [
        "JVM heap은 여러 스레드가 공유하는 영역이고, 객체는 그중 eden에 생성됩니다. 서로 다른 스레드가 우연히 동시에, 심지어 같은 위치에 객체를 생성하려고 하면 스레드 간에 충돌이 생길 수 있습니다.",
        "이 synchronization 이슈를 락으로 해결할 수는 있지만, 락을 쓰면 **병목**이 생깁니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "여러 스레드",
                "tone": "new"
              }
            ]
          },
          "tlab": {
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "동시에 같은 위치",
          "description": "여러 스레드가 eden의 같은 위치에 동시에 객체를 만들려 해 충돌한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "동시에 같은 위치",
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
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "",
          "description": "충돌을 락으로 막으면 병목이 생긴다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-n",
                    "label": "락을 쓰면 병목",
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
      "title": "스레드마다 eden 일부(TLAB)를 나눠 준다",
      "detail": [
        "eden 영역의 일부를 각 스레드가 독립적으로 쓸 수 있게 나눠 주고, 거기에 객체를 생성하게 합니다. 이것이 TLAB(Thread Local Allocation Buffer)입니다. 각 스레드는 자기 TLAB에만 객체를 만들므로 synchronization 이슈가 없고, 경합이 없어 병목도 없습니다.",
        "객체가 생성될 위치를 포인터로 가리키고, 생성되면 포인터를 다음 위치로 옮깁니다(bump-the-pointer). TLAB 안에서 생성되는 경우를 **fast-path**라고 부르고, JIT compiler가 컴파일한 뒤에는 CPU 명령어 약 10개로 끝납니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
            "status": "active",
            "items": [
              {
                "id": "tlab-b",
                "label": "fast-path",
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "tlab",
          "to": "eden",
          "kind": "response",
          "label": "eden 일부를 받음",
          "description": "TLAB이 eden 일부를 스레드 몫으로 받는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "app",
          "to": "tlab",
          "kind": "request",
          "label": "new 객체",
          "description": "앱 스레드가 자기 TLAB에 객체를 만들고 포인터를 다음 위치로 옮긴다",
          "apply": {
            "nodes": {
              "tlab": {
                "items": [
                  {
                    "id": "tlab-n",
                    "label": "포인터 이동",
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
          "to": "tlab",
          "kind": "request",
          "label": "new 객체",
          "description": "다음 객체도 같은 TLAB에 경합 없이 만든다(fast-path)"
        }
      ]
    },
    {
      "id": "s6",
      "title": "TLAB 남은 공간보다 큰 객체는 eden 공유 영역으로 간다",
      "detail": [
        "TLAB에 남은 공간이 여유가 있지만 새 객체가 더 크면, TLAB 밖의 eden에 직접(direct) 할당합니다. 남은 공간에 여유가 없으면 기존 TLAB을 은퇴(retire)시키고 eden에서 새 TLAB을 받습니다(refill).",
        "두 경우 모두 eden의 공유 영역에서 일어나고 동기화와 JVM 로직이 개입해 느립니다. 이것을 **slow-path**라고 부릅니다. 여유가 있는지는 refill_waste_limit으로 판단하는데, TLAB size를 `TLABRefillWasteFraction`(default 64)으로 나눈 값에서 시작해 direct 할당이 일어날 때마다 `TLABWasteIncrement`(default 4)만큼 늘어납니다."
      ],
      "note": "`-XX:+ResizeTLAB`(default true)이면 young GC 뒤 스레드별 TLAB 크기(desired_size)가 eden 크기, 스레드 수, `-XX:TLABWasteTargetPercent=N`(default 1), allocation rate와 `-XX:TLABAllocationWeight=M`(default 35)에 따라 다시 정해집니다. 대부분은 디폴트 값을 그대로 쓰면 됩니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
            "status": "idle",
            "items": [
              {
                "id": "tlab-b",
                "label": "남은 공간 부족",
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": false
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
          "label": "큰 객체는 direct 할당",
          "description": "TLAB 남은 공간보다 큰 객체는 eden 공유 영역에 직접 할당한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "공유 영역",
                    "tone": "warn"
                  },
                  {
                    "id": "eden-n",
                    "label": "동기화 개입",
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
          "from": "tlab",
          "to": "tlab",
          "kind": "control",
          "label": "retire",
          "description": "남은 공간에 여유가 없으면 기존 TLAB을 retire시킨다",
          "apply": {
            "nodes": {
              "tlab": {
                "items": [
                  {
                    "id": "tlab-b",
                    "label": "retire",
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
          "from": "eden",
          "to": "tlab",
          "kind": "response",
          "label": "새 TLAB refill",
          "description": "eden에서 새 TLAB을 받는다(refill)",
          "apply": {
            "nodes": {
              "tlab": {
                "items": [
                  {
                    "id": "tlab-b",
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
      "title": "GC의 주요 측정 지표는 Throughput과 Latency다",
      "detail": [
        "Throughput은 전체 실행 시간 중 GC 시간을 뺀 애플리케이션 실행 시간이고, 객체 할당은 애플리케이션 실행 시간에 들어갑니다. Latency는 GC로 애플리케이션이 멈추는 stop-the-world 시간입니다. 이 밖에 물리 메모리 점유량인 Footprint와, garbage가 된 메모리가 다시 쓰일 때까지의 시간인 Promptness가 있습니다.",
        "두 주요 지표는 trade-off 관계이고, generation의 크기를 정하는 것은 그 사이에서 절충점을 고르는 것과 같습니다. GC 성능에 가장 큰 영향을 주는 것은 **JVM heap size**이고, 그다음이 heap에서 young generation이 차지하는 비율입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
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
          "label": "Latency = 멈춘 시간",
          "description": "GC로 애플리케이션이 멈추는 stop-the-world 시간이 Latency다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Latency",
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
          "from": "mem",
          "to": "mem",
          "kind": "control",
          "label": "Footprint",
          "description": "애플리케이션이 점유한 물리 메모리 양이 Footprint다",
          "apply": {
            "nodes": {
              "mem": {
                "items": [
                  {
                    "id": "mem-b",
                    "label": "Footprint",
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
      "title": "-Xms는 heap 앞쪽 일부가 아니다",
      "detail": [
        "`-Xmx`는 maximum heap size(`-XX:MaxHeapSize`), `-Xms`는 minimum/initial heap size(`-XX:InitialHeapSize`와 `-XX:MinHeapSize`)입니다.",
        "`-Xmx3g -Xms1500m`이라고 하면 3g짜리 heap 중 앞쪽 1500m를 먼저 쓰고 나머지를 이어서 늘려 가는 모습을 떠올리기 쉽지만, 이렇게 동작하지 않습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "eden",
          "to": "eden",
          "kind": "control",
          "label": "앞쪽 1500m?",
          "description": "-Xms1500m은 3g heap의 앞쪽 1500m를 먼저 쓰는 뜻이 아니다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "앞쪽 1500m?",
                    "tone": "warn"
                  },
                  {
                    "id": "eden-n",
                    "label": "아님",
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
      "title": "-Xmx는 예약하고, -Xms는 generation별로 커밋한다",
      "detail": [
        "`-Xmx`는 가상 주소 공간에서 그만큼을 미리 예약(reserve)해 둡니다. `-Xms`는 generation별로 최소/초기 주소 공간을 커밋(commit)합니다. 커밋은 물리 메모리와 매핑해 데이터를 읽고 쓸 수 있는 상태로 만드는 것입니다.",
        "`-XX:NewRatio`(default 2)는 old가 young의 몇 배인지입니다. `-Xmx3g -Xms1500m`이면 max young 1g, max old 2g를 예약하고, 같은 비율로 young 500m와 old 약 1g(1000m)를 커밋합니다. 둘을 더하면 1500m입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "예약 1g",
                "tone": "default"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "예약 2g",
                "tone": "default"
              }
            ]
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "mem",
          "to": "eden",
          "kind": "control",
          "label": "커밋 500m",
          "description": "-Xms에 따라 young에 500m를 커밋한다(예약 1g)",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "500m / 1g",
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
          "from": "mem",
          "to": "old",
          "kind": "control",
          "label": "커밋 1000m",
          "description": "같은 비율로 old에 1000m를 커밋한다(예약 2g)",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "1000m / 2g",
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
      "title": "커밋한 영역이 차면 예약 범위 안에서 늘린다",
      "detail": [
        "예약은 3g만큼 해 두고 커밋은 일부만 하는 것은, 필요한 만큼만 물리 메모리와 매핑하고 공간이 부족해질 때 늘려 가기 위해서입니다. young과 old는 각자 커밋한 영역이 차면 예약 범위 안에서 커밋을 늘립니다.",
        "old generation이 max old generation(2g)까지 커지고 그마저 가득 차면 full GC가 일어납니다."
      ],
      "note": "free 공간이 `-XX:MaxHeapFreeRatio`(default 70%)보다 많으면 축소(uncommit)하고, `-XX:MinHeapFreeRatio`(default 40%)보다 적으면 확장(commit)합니다. 확장과 축소는 generation별로 독립적으로 동작합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "1000m / 2g",
                "tone": "new"
              }
            ]
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "mem",
          "to": "old",
          "kind": "control",
          "label": "커밋 늘림",
          "description": "커밋한 영역이 차면 예약 범위 안에서 old의 커밋을 늘린다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "2g / 2g",
                    "tone": "warn"
                  },
                  {
                    "id": "old-n",
                    "label": "최대까지 참",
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
          "to": "old",
          "kind": "control",
          "label": "full GC",
          "description": "old가 max old generation까지 차면 full GC가 일어난다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Pause Full",
                    "tone": "expired"
                  }
                ]
              },
              "old": {
                "items": []
              }
            }
          }
        }
      ]
    },
    {
      "id": "s11",
      "title": "서버는 -Xmx와 -Xms를 같은 값으로 준다",
      "detail": [
        "서버 애플리케이션은 예측 가능한 운영을 위해 `-Xmx3g -Xms3g`처럼 두 값을 같게 지정합니다. 예약과 커밋이 동시에 진행되어, JVM을 띄울 때부터 전체 메모리를 할당받을 자격을 확보하는 셈입니다. NewRatio 2에 따라 young은 1g, old는 2g가 됩니다.",
        "더 이상 확장되거나 축소되지 않아 성능이 향상되고, `-XX:MaxHeapFreeRatio`와 `-XX:MinHeapFreeRatio`도 의미가 없어집니다."
      ],
      "note": "Oracle GC Tuning Guide는 두 값을 같게 주면 가장 중요한 크기 결정을 JVM에서 빼앗기 때문에, 예측 가능성은 높아지지만 잘못된 값을 고르면 JVM이 보완할 수 없다고 적고 있습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "mem",
          "to": "eden",
          "kind": "control",
          "label": "커밋 1g",
          "description": "-Xmx3g -Xms3g면 시작부터 young 1g를 모두 커밋한다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "1g / 1g",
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
          "from": "mem",
          "to": "old",
          "kind": "control",
          "label": "커밋 2g",
          "description": "old 2g도 처음부터 모두 커밋해 확장·축소가 없다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "2g / 2g",
                    "tone": "committed"
                  },
                  {
                    "id": "old-n",
                    "label": "전부 커밋",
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
      "title": "young generation이 크면 young GC가 드물지만 길어진다",
      "detail": [
        "young generation이 너무 크면 young GC는 더 적게 일어나지만 한 번이 더 오래 걸리고, 상대적으로 old가 작아져 full GC가 더 자주 발생합니다. 너무 작으면 young GC가 너무 자주 발생하고 발생 대비 효과도 떨어집니다.",
        "그래서 young generation이 얼마나 빨리 차는지처럼 애플리케이션의 경향성을 분석한 뒤 튜닝해야 합니다(weak generational hypothesis)."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "크게 잡으면",
                "tone": "new"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "작아짐",
                "tone": "warn"
              },
              {
                "id": "old-n",
                "label": "full GC 잦음",
                "tone": "default"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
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
          "label": "young GC 드물게, 길게",
          "description": "young이 크면 young GC가 드물게 일어나지만 한 번이 오래 걸린다"
        }
      ]
    },
    {
      "id": "s13",
      "title": "NewSize·MaxNewSize는 NewRatio보다 우선한다",
      "detail": [
        "`-XX:NewSize`는 young의 초기/최소 크기, `-XX:MaxNewSize`는 최대 크기이고, 둘 다 default는 ergonomics가 정합니다. 두 옵션은 `-XX:NewRatio`보다 우선하고, 같은 값을 주면 young 크기가 고정됩니다.",
        "`-Xmx3g -Xms1500m -XX:MaxNewSize=1g -XX:NewSize=700m`은 young 700m와 old 800m를 커밋합니다. `-Xmx3g -Xms3g -XX:MaxNewSize=1g -XX:NewSize=700m`은 heap이 고정되어 MaxNewSize가 NewSize로 맞춰지고, old는 나머지 약 2.3g(3072m - 700m = 2372m)가 됩니다."
      ],
      "note": "JDK 21에서 두 번째 예를 `-XX:+UseSerialGC -XX:+PrintFlagsFinal`로 실행하면 `MaxNewSize`와 `NewSize`가 모두 734003200(700m)으로 출력됩니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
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
          "gc": {
            "status": "removed",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "mem",
          "to": "eden",
          "kind": "control",
          "label": "커밋 700m",
          "description": "NewSize와 MaxNewSize를 같게 주면 young이 700m로 고정된다",
          "apply": {
            "nodes": {
              "eden": {
                "items": [
                  {
                    "id": "eden-b",
                    "label": "700m 고정",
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
          "from": "mem",
          "to": "old",
          "kind": "control",
          "label": "나머지 2372m",
          "description": "heap 3g 고정이면 old는 나머지 2372m가 된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "2372m",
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
      "id": "s14",
      "title": "SurvivorRatio는 eden을 survivor의 몇 배로 둘지 정한다",
      "detail": [
        "`-XX:SurvivorRatio=N`의 default는 8입니다. eden 8, survivor 1, survivor 1의 비율이 되어 survivor 하나는 young generation의 1/10이 됩니다. 앞의 로그에서 Eden이 27328K, survivor가 3392K로 약 8배였던 것도 이 값 때문입니다.",
        "survivor가 너무 크면 young generation에서 낭비가 생기고, 너무 작으면 살아남은 객체가 너무 일찍 old로 올라갈 수 있습니다. survivor 크기는 성능에 그다지 영향을 주지 않을 때도 있습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "removed",
            "items": []
          },
          "tlab": {
            "status": "removed",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "27328K",
                "tone": "new"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": [
              {
                "id": "surv-b",
                "label": "3392K",
                "tone": "new"
              },
              {
                "id": "surv-n",
                "label": "작으면 일찍 old로",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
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
          "description": "young GC에서 살아남은 객체가 survivor로 간다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "eden",
          "to": "old",
          "kind": "data",
          "label": "자리가 없으면 일찍 old로",
          "description": "survivor가 너무 작으면 살아남은 객체가 너무 일찍 old로 올라간다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "일찍 올라옴",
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
      "title": "서버 애플리케이션의 가이드라인",
      "detail": [
        "pause가 문제가 되지 않으면 가능한 한 많은 메모리를 JVM에 할당하되, `-Xmx`가 machine의 물리 메모리 크기를 넘으면 안 됩니다. swap 이슈가 생기면 성능에 치명적입니다. `-Xmx`와 `-Xms`는 똑같이 맞추고, CPU core 수가 많을수록 heap size도 늘립니다.",
        "young generation을 충분히 확보해 young GC에서 끝나고 full GC까지 잘 가지 않게 하는 것이 핵심입니다. 오래 살아남은 객체는 계속 살아남을 가능성이 커서 old generation도 적절히 확보합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "tlab": {
            "status": "idle",
            "items": []
          },
          "eden": {
            "status": "idle",
            "items": [
              {
                "id": "eden-b",
                "label": "충분히",
                "tone": "committed"
              }
            ]
          },
          "surv": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": [
              {
                "id": "old-b",
                "label": "적절히",
                "tone": "committed"
              }
            ]
          },
          "mem": {
            "status": "idle",
            "items": [
              {
                "id": "mem-b",
                "label": "-Xmx 이상",
                "tone": "new"
              },
              {
                "id": "mem-n",
                "label": "넘으면 swap",
                "tone": "default"
              }
            ]
          }
        },
        "edges": {
          "app-eden": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "app",
          "to": "tlab",
          "kind": "request",
          "label": "new 객체",
          "description": "앱 스레드는 TLAB에 객체를 만든다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "gc",
          "to": "eden",
          "kind": "control",
          "label": "young GC에서 끝냄",
          "description": "young을 충분히 잡아 young GC에서 끝내고 full GC까지 가지 않게 한다"
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "young GC는 eden을 비우고 살아남은 객체를 survivor와 old로 옮기며, full GC는 Phase 1~4로 mark-sweep-compact를 합니다.",
      "young GC는 remembered set을 minor GC root로 써서 old generation 전체를 훑지 않습니다.",
      "TLAB 안 할당은 fast-path이고, direct 할당과 retire 뒤 refill은 eden 공유 영역에서 일어나는 slow-path입니다.",
      "`-Xmx`는 예약, `-Xms`는 generation별 커밋이며, 서버는 두 값을 같게 줍니다.",
      "NewSize·MaxNewSize는 NewRatio보다 우선하고, SurvivorRatio default 8이면 survivor 하나가 young의 1/10입니다."
    ],
    "commands": [
      "-XX:+UseSerialGC -Xms100m -Xmx100m -XX:-UseAdaptiveSizePolicy -Xlog:gc*=info",
      "-Xmx3g -Xms3g",
      "-Xmx3g -Xms3g -XX:MaxNewSize=1g -XX:NewSize=700m",
      "-XX:SurvivorRatio=N"
    ]
  }
}

export default lesson
