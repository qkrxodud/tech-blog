// 12장 G1 GC: humongous object, evacuation failure와 full GC — 사실은 content/gc-g1-humongous-evacuation/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-g1-humongous-evacuation",
  "category": "gc",
  "order": 12,
  "title": "G1 GC: humongous object, evacuation failure와 full GC",
  "subtitle": "humongous object가 할당·회수되는 길, evacuation failure와 full GC가 일어나는 흐름, collection set이 무엇으로 채워지는지 따라갑니다.",
  "section": "G1 GC",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 110,
      "y": 129,
      "sublabel": "mutator"
    },
    {
      "id": "gc",
      "label": "GC 스레드",
      "kind": "thread",
      "x": 270,
      "y": 305,
      "w": 200,
      "sublabel": "parallel"
    },
    {
      "id": "young",
      "label": "young",
      "kind": "memory",
      "x": 440,
      "y": 129,
      "sublabel": "eden·survivor region"
    },
    {
      "id": "old",
      "label": "old",
      "kind": "memory",
      "x": 770,
      "y": 129,
      "sublabel": "old region"
    },
    {
      "id": "hum",
      "label": "humongous",
      "kind": "memory",
      "x": 110,
      "y": 482,
      "sublabel": "거대 객체 region"
    },
    {
      "id": "free",
      "label": "free",
      "kind": "memory",
      "x": 440,
      "y": 482,
      "sublabel": "빈 region"
    },
    {
      "id": "cand",
      "label": "CSet 후보",
      "kind": "memory",
      "x": 770,
      "y": 482,
      "sublabel": "candidate regions"
    }
  ],
  "edges": [
    {
      "id": "app-young",
      "from": "app",
      "to": "young"
    },
    {
      "id": "app-hum",
      "from": "app",
      "to": "hum"
    },
    {
      "id": "young-old",
      "from": "young",
      "to": "old"
    },
    {
      "id": "young-free",
      "from": "young",
      "to": "free"
    },
    {
      "id": "hum-free",
      "from": "hum",
      "to": "free"
    },
    {
      "id": "old-cand",
      "from": "old",
      "to": "cand"
    },
    {
      "id": "cand-free",
      "from": "cand",
      "to": "free"
    },
    {
      "id": "gc-app",
      "from": "gc",
      "to": "app"
    },
    {
      "id": "gc-young",
      "from": "gc",
      "to": "young"
    },
    {
      "id": "gc-hum",
      "from": "gc",
      "to": "hum"
    },
    {
      "id": "gc-free",
      "from": "gc",
      "to": "free"
    }
  ],
  "intro": {
    "problem": "region 크기의 1/2 이상인 거대 객체는 다른 객체처럼 다루기 어렵습니다. 그대로 두면 heap을 실제 크기보다 많이 차지하고, 옮길 곳이 없거나 연속된 free region이 없으면 evacuation failure와 full GC로 이어집니다.",
    "why": [
      "G1 GC는 거대 객체를 연속된 humongous region에 할당하고, 할당할 때마다 IHOP를 확인해 필요하면 concurrent start를 바로 실행합니다. GC 중에는 살아 있는지만 확인하고 옮기지 않으며, primitive 배열처럼 적게 참조되는 거대 객체는 eager reclamation으로 young GC에서도 회수합니다.",
      "살아 있는 객체를 옮기지 못한 region은 회수하지 않고 old region으로 승격해 CSet candidate regions에 등록합니다. 그래도 free space가 없거나 거대 객체를 담을 연속된 free region이 없으면 full GC가 일어나고, 필요하면 같은 pause 안에서 humongous object까지 옮겨 압축합니다.",
      "이렇게 collection set은 young region, humongous region, candidate region으로 채워지고, pause가 시작될 때 확정됩니다."
    ],
    "goals": [
      "거대 객체 할당과 IHOP 확인",
      "young GC에서의 eager reclamation",
      "evacuation failure region의 승격과 CSet 후보 등록",
      "free region 고갈과 두 번의 full GC",
      "pause 안의 collection set 확정과 evacuation"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "G1 GC는 balance collector다",
      "detail": [
        "G1 GC는 high throughput을 보장하면서도 max pause-time goal을 높은 확률로 충족하는 **balance collector**입니다. 여러 GC 스레드가 parallel로 동작하고, old generation을 수집할 때 garbage가 많은 old region 위주로 수집하기 때문에 throughput이 보장됩니다.",
        "young GC에서는 이전 GC 사이클의 통계와 휴리스틱으로, mixed GC에서는 수집될 old region까지 고려해서 young generation 크기를 동적으로 계산합니다. 그래서 max pause-time goal을 높은 확률로 충족합니다."
      ],
      "note": "예측이 실패하거나 full GC가 발생하면 max pause-time goal을 충족하지 못할 때가 있습니다. 즉, real-time collector는 아닙니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "parallel",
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
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "description": "앱 스레드가 young region에 객체를 할당한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "차는 중",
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
          "to": "young",
          "kind": "control",
          "label": "young GC",
          "description": "GC 스레드가 young GC를 하며 young generation 크기를 동적으로 계산한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "크기 동적 계산",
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
      "title": "generational, incremental, parallel, mostly concurrent, STW, evacuating",
      "detail": [
        "Oracle 문서는 G1 GC를 generational, incremental, parallel, mostly concurrent, stop-the-world, evacuating collector라고 소개합니다. heap은 region 단위로 관리되어 각 generation이 더 이상 연속적인 주소 공간이 아니고, old generation은 Space-reclamation phase에서 mixed GC가 여러 번에 걸쳐 조금씩 수집합니다.",
        "marking 과정의 대부분은 mutator 스레드와 동시에 실행하지만, young GC·mixed GC·full GC 자체는 항상 STW입니다. young GC와 mixed GC는 **살아 있는 객체를 다른 영역으로 복사**하는 방식으로 처리합니다(full GC는 제외)."
      ],
      "note": "Remark, Cleanup phase도 STW로 동작합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "STW",
                "tone": "default"
              }
            ]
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
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "kind": "control",
          "label": "young GC (STW)",
          "description": "GC 스레드가 앱 스레드를 멈추고(STW) young GC를 시작한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "young",
          "to": "free",
          "kind": "data",
          "label": "살아 있는 객체 복사",
          "description": "GC 스레드가 young region의 살아 있는 객체를 free region으로 복사한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "회수",
                    "tone": "committed"
                  }
                ]
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "복사 받음",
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
          "to": "app",
          "kind": "control",
          "label": "mutator 재시작",
          "description": "GC가 끝나고 앱 스레드(mutator)가 다시 실행된다",
          "apply": {
            "nodes": {
              "app": {
                "items": []
              }
            }
          }
        }
      ]
    },
    {
      "id": "s3",
      "title": "humongous object는 region 크기의 1/2 이상인 객체다",
      "detail": [
        "humongous object(거대 객체)는 region 크기의 1/2 이상의 크기를 가지는 객체입니다. 하나의 region보다 크면 **연속된 region들에 할당**되고, 이렇게 할당된 region은 old generation으로 분류됩니다.",
        "할당된 region들 중 마지막 region의 남은 공간은 사용되지 않고 버려집니다. 두 번째 region의 남은 공간에는 다른 객체를 할당하지 않기 때문에, humongous object가 많으면 실제 객체 크기보다 더 많은 heap 공간이 사용됩니다."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "hum",
          "kind": "request",
          "label": "거대 객체 할당",
          "description": "앱 스레드가 거대 객체를 연속된 region에 할당하고, 이 region은 old generation으로 분류된다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "old generation",
                    "tone": "new"
                  },
                  {
                    "id": "hum-n",
                    "label": "남은 공간은 버려짐",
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
      "title": "humongous object는 할당할 때마다 IHOP를 확인한다",
      "detail": [
        "보통은 normal young GC가 끝날 때 IHOP(old generation의 heap 점유율 임계치)를 확인하고, 넘겼으면 **다음 번 young GC**를 concurrent start로 활용합니다.",
        "humongous object는 할당될 때마다 G1 GC가 임계치를 확인합니다. 현재까지의 할당이 임계치를 넘겼고 아직 마킹 전이라면 concurrent start(pause)를 **즉시** 실행합니다. 그래서 concurrent start가 더 일찍 시작될 수 있습니다."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "hum",
          "kind": "request",
          "label": "거대 객체 할당",
          "description": "앱 스레드가 거대 객체를 할당한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "hum",
          "to": "gc",
          "kind": "control",
          "label": "IHOP 확인",
          "description": "G1 GC가 할당할 때마다 IHOP를 확인하고, 넘겼으면 concurrent start를 즉시 실행한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "concurrent start",
                    "tone": "warn"
                  },
                  {
                    "id": "gc-n",
                    "label": "즉시 실행",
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
      "title": "GC 중에는 살아 있는지만 확인하고 옮기지 않는다",
      "detail": [
        "GC 중에는 humongous object가 살아 있는지만 확인하고, 살아 있더라도 보통은 이동하지 않습니다. 옮기는 데 오래 걸리기 때문입니다. 최후의 full GC가 돌면 그때는 이동하고, 이 동작은 JDK 21부터 들어갔습니다(JDK-8191565).",
        "humongous object가 garbage가 되면 할당되어 있던 humongous region들은 회수됩니다. 회수는 보통 **Remark phase나 full GC** 때 일어나지만, 더 일찍 회수되는 경우도 있습니다(eager reclamation)."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "hum",
          "kind": "control",
          "label": "살아 있는지 확인",
          "description": "GC 스레드가 humongous object가 살아 있는지만 확인하고 옮기지는 않는다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "이동 안 함",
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
          "from": "hum",
          "to": "free",
          "kind": "control",
          "label": "garbage면 회수",
          "description": "humongous object가 garbage가 되면 그 region들이 회수된다",
          "apply": {
            "nodes": {
              "hum": {
                "items": []
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "region 회수",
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
      "title": "eager reclamation: young GC에서도 거대 객체를 회수한다",
      "detail": [
        "`int[] cnts` 같은 primitive type 배열은 Remark phase나 full GC가 아닌 collection에서도 garbage로 판단되면 회수될 수 있습니다. 거대 객체가 빨리 회수되지 않으면 heap 공간을 계속 차지해 GC가 너무 자주 발생할 수 있기 때문입니다.",
        "이를 위해 humongous region은 평소에도 remembered set을 관리합니다. 강의 예시에서는 `int[] cnts`가 할당된 humongous region #11의 remembered set에 C와 A가 들어 있었습니다. young GC 때 **적게 참조되는 거대 객체만** 골라 실제로 garbage인지 확인하고, garbage면 회수합니다."
      ],
      "note": "JDK 26부터는 reference type의 배열도 eager reclamation이 적용됩니다(JDK-8048180). `G1EagerReclaimHumongousObjects` 옵션은 JDK 20에서 제거되었습니다(JDK-8137280).",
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": [
              {
                "id": "hum-b",
                "label": "int[] cnts",
                "tone": "new"
              },
              {
                "id": "hum-n",
                "label": "region #11",
                "tone": "default"
              }
            ]
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "hum",
          "kind": "control",
          "label": "remembered set 확인",
          "description": "GC 스레드가 region #11의 remembered set(C, A)을 보고 적게 참조되는 거대 객체를 후보로 고른다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "C, A",
                    "tone": "new"
                  },
                  {
                    "id": "hum-n",
                    "label": "후보로 고름",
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
          "to": "hum",
          "kind": "control",
          "label": "참조가 남아 있나",
          "description": "GC 스레드가 후보에 실제로 참조가 남아 있는지 확인한다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "garbage",
                    "tone": "warn"
                  },
                  {
                    "id": "hum-n",
                    "label": "참조 없음",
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
          "from": "hum",
          "to": "free",
          "kind": "control",
          "label": "young GC에서 즉시 회수",
          "description": "참조가 없는 거대 객체를 young GC에서 바로 회수해 free region으로 돌린다",
          "apply": {
            "nodes": {
              "hum": {
                "items": []
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "free region",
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
      "title": "evacuation failure: 살아 있는 객체를 옮기지 못한다",
      "detail": [
        "evacuation failure는 GC 도중 살아 있는 객체들을 다른 region으로 이동시키지 못한 상황입니다. 원인은 두 가지입니다. 이동시키려는 목적지에 충분한 공간이 없는 **Allocation 실패**와, native에서 참조 중이라 현재 위치에 계속 있어야 하는 **Pinned 객체**입니다.",
        "강의의 mixed GC 예시에서는 A·C·D와 E·F는 다른 region으로 옮겨졌지만, survivor region의 B는 이동에 실패했고 eden region의 pinned 객체도 옮기지 못했습니다."
      ],
      "note": "Oracle 문서는 pinned 객체를 `GetPrimitiveArrayCritical()` 같은 JNI 호출로 native 코드가 안전하게 사용할 수 있도록 고정된 객체라고 설명합니다.",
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "kind": "control",
          "label": "mixed GC",
          "description": "GC 스레드가 mixed GC를 시작한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "young",
          "to": "free",
          "kind": "data",
          "label": "A, C, D · E, F 복사",
          "description": "GC 스레드가 A, C, D와 E, F를 다른 region으로 옮긴다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "복사 성공",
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
          "from": "young",
          "to": "free",
          "kind": "error",
          "label": "B 이동 실패",
          "description": "B는 이동에 실패하고 pinned 객체도 옮기지 못해 evacuation failure가 난다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "evacuation failure",
                    "tone": "expired"
                  },
                  {
                    "id": "young-n",
                    "label": "B·pinned 남음",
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
      "title": "실패한 region은 old로 승격되고 CSet 후보가 된다",
      "detail": [
        "이동에 실패한 live 객체가 속한 region은 이번에 회수되지 않습니다. 이번에 회수되지 못한 young region들은 **old region으로 승격**되고, 다음 GC 때 즉시 회수되도록 CSet candidate regions로 스케줄링 됩니다.",
        "evacuation failure 뒤에도 공간이 확보되지 않으면 full GC로 이어집니다. GC를 했음에도 free space가 전혀 없으면 full GC가 발생하고, 보통 full GC 전에는 evacuation failure가 발생하는 GC들이 먼저 일어납니다."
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
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "evacuation failure",
                "tone": "expired"
              }
            ]
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "kind": "control",
          "label": "old region으로 승격",
          "description": "회수하지 못한 young region이 old region으로 승격된다",
          "apply": {
            "nodes": {
              "young": {
                "items": []
              },
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "승격됨",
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
          "to": "cand",
          "kind": "control",
          "label": "CSet 후보로 스케줄링",
          "description": "승격된 region이 다음 GC 때 바로 수집되도록 CSet 후보로 스케줄링된다",
          "apply": {
            "nodes": {
              "cand": {
                "items": [
                  {
                    "id": "cand-b",
                    "label": "다음 GC 때 바로",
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
          "from": "cand",
          "to": "free",
          "kind": "control",
          "label": "다음 GC에서 수집",
          "description": "다음 GC에서 후보 region을 수집하고, 그래도 free space가 없으면 full GC로 이어진다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "공간 확보?",
                    "tone": "warn"
                  },
                  {
                    "id": "free-n",
                    "label": "없으면 full GC",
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
      "title": "객체 생성이 회수보다 빠르면 free region이 고갈된다",
      "detail": [
        "G1 GC의 full GC는 더 이상 객체를 할당할 free 공간이 없을 때 발생합니다. 주로 애플리케이션의 객체 생성 속도가 회수 속도보다 빠를 때입니다. full GC는 mark-sweep-compact 방식이고 parallel로 동작하며, 살아남은 young 객체는 모두 old 객체로 승격됩니다.",
        "강의의 예상 시나리오는 객체가 빠르게 생성되고, young generation이 금방 차고, young 객체가 old generation으로 **조기 승격**되고, concurrent start가 시작되고, concurrent marking 중에도 계속 객체가 생성되어 free region이 고갈되는 흐름입니다. humongous object는 heap 공간을 더 빠르게 고갈시킵니다."
      ],
      "note": "조기 승격된 객체는 곧이어 garbage가 되어도 회수되지 못합니다.",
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "label": "객체가 빠르게 생성",
          "description": "앱 스레드가 객체를 빠르게 만들어 young generation이 금방 찬다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "금방 참",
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
          "from": "young",
          "to": "old",
          "kind": "control",
          "label": "조기 승격",
          "description": "young 객체가 old generation으로 조기 승격된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "조기 승격",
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
          "to": "gc",
          "kind": "control",
          "label": "concurrent marking",
          "description": "GC 스레드가 concurrent start 뒤 concurrent marking을 진행한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "concurrent marking",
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
          "from": "app",
          "to": "hum",
          "kind": "request",
          "label": "거대 객체 할당",
          "description": "marking 중에도 앱 스레드가 거대 객체를 할당해 heap 공간을 더 빠르게 차지한다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "공간 차지",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "hum",
          "to": "free",
          "kind": "error",
          "label": "free region 고갈",
          "description": "free region이 고갈되어 full GC가 발생한다",
          "apply": {
            "nodes": {
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "free 없음",
                    "tone": "expired"
                  }
                ]
              },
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
        }
      ]
    },
    {
      "id": "s10",
      "title": "연속된 free region이 없으면 humongous object 때문에 full GC가 난다",
      "detail": [
        "잔여 공간이 있더라도, humongous object를 담을 만큼의 **연속된 free region들**이 없다면 full GC가 발생합니다.",
        "이때 1차 full GC에서는 기존 humongous object들의 위치는 옮기지 않고 나머지 객체들만 compact 시킵니다. 그 뒤에도 free region이 여기저기 흩어져 있으면 연속된 공간을 만들 수 없습니다."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": [
              {
                "id": "free-b",
                "label": "흩어짐",
                "tone": "warn"
              }
            ]
          },
          "cand": {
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
          "to": "hum",
          "kind": "error",
          "label": "새 거대 객체 할당",
          "description": "앱 스레드가 새 거대 객체를 할당하려 하지만 담을 연속된 free region이 없다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "할당 실패",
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
          "from": "gc",
          "to": "free",
          "kind": "control",
          "label": "1차 full GC",
          "description": "GC 스레드가 1차 full GC에서 humongous object는 그대로 두고 나머지 객체만 compact한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "1차 full GC",
                    "tone": "expired"
                  }
                ]
              },
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "위치 고정",
                    "tone": "default"
                  }
                ]
              },
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "compact",
                    "tone": "new"
                  }
                ]
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "아직 흩어짐",
                    "tone": "expired"
                  },
                  {
                    "id": "free-n",
                    "label": "연속 공간 부족",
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
      "id": "s11",
      "title": "같은 pause 안에서 humongous object까지 옮겨 압축한다",
      "detail": [
        "1차 full GC로도 연속된 빈 region들이 확보되지 않으면, **같은 pause 안에서** 두 번째 full GC가 발생합니다. 이때는 humongous object들도 이동해서 압축됩니다.",
        "두 번째 full GC에서 humongous object까지 옮겨 압축해야 비로소 연속된 free region이 생기고, 새 humongous object를 할당할 수 있습니다. humongous object까지 옮기는 이 동작은 JDK 21부터 들어갔습니다."
      ],
      "note": "humongous object까지 옮기는 collection은 매우 느립니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "할당 대기",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "1차 full GC",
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
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": [
              {
                "id": "free-b",
                "label": "흩어짐",
                "tone": "expired"
              }
            ]
          },
          "cand": {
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
          "to": "hum",
          "kind": "control",
          "label": "2차 full GC",
          "description": "연속된 free region이 확보되지 않아 GC 스레드가 같은 pause 안에서 2차 full GC를 한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "2차 full GC",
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
          "from": "hum",
          "to": "free",
          "kind": "data",
          "label": "humongous도 이동·압축",
          "description": "GC 스레드가 humongous object까지 옮겨 압축해 연속된 free region을 만든다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "압축됨",
                    "tone": "new"
                  }
                ]
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "연속 확보",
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
          "to": "hum",
          "kind": "request",
          "label": "새 거대 객체 할당",
          "description": "앱 스레드가 새 거대 객체를 연속된 free region에 할당한다",
          "apply": {
            "nodes": {
              "app": {
                "items": []
              },
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "할당 성공",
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
      "id": "s12",
      "title": "collection set은 세 종류의 region으로 채워진다",
      "detail": [
        "collection set은 garbage collection 동안 수집해야 할 대상이 되는 region들입니다. young GC, full GC 여부와 상관없이 **Young generation regions, Humongous regions, Collection set candidate regions**가 collection set을 구성합니다.",
        "G1 GC의 모든 collection은 언제나 young generation을 포함합니다. primitive type 배열이 든 humongous region은 garbage가 되면 어느 collection에서도 회수할 수 있고, candidate regions는 회수하기에 좋은 것으로 선택된 old generation region들입니다."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "young",
          "kind": "control",
          "label": "언제나 포함",
          "description": "young region은 G1 GC의 모든 collection에 언제나 포함된다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "언제나 포함",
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
          "from": "hum",
          "to": "hum",
          "kind": "control",
          "label": "garbage면 포함",
          "description": "humongous region은 garbage가 되면 어느 collection에서도 포함될 수 있다",
          "apply": {
            "nodes": {
              "hum": {
                "items": [
                  {
                    "id": "hum-b",
                    "label": "garbage면 포함",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "1",
          "from": "cand",
          "to": "cand",
          "kind": "control",
          "label": "회수하기 좋은 old",
          "description": "CSet 후보 region은 회수하기 좋은 것으로 선택된 old region이다",
          "apply": {
            "nodes": {
              "cand": {
                "items": [
                  {
                    "id": "cand-b",
                    "label": "회수하기 좋은 old",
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
      "title": "candidate regions가 되는 길은 두 가지다",
      "detail": [
        "첫 번째는 Concurrent start부터 Cleanup까지의 과정에서 old region들 중 garbage가 많은 region만 추려 등록하는 길입니다. 두 번째는 **evacuation failure를 경험한 region**입니다. 이 region들은 다음 GC 때 바로 수집됩니다.",
        "young region은 세대별 가설에 따라 기본적으로 garbage가 많을 것이고, old region은 애초에 evacuation 대상이 되었다는 것 자체가 garbage가 많다는 뜻입니다. 그래서 두 번째 길 때문에 **young GC에도 old region이 collection set에 포함**될 수 있습니다."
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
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
          "to": "cand",
          "kind": "control",
          "label": "marking으로 추림",
          "description": "Concurrent start부터 Cleanup까지 거치며 garbage가 많은 old region이 CSet 후보로 추려진다",
          "apply": {
            "nodes": {
              "cand": {
                "items": [
                  {
                    "id": "cand-b",
                    "label": "① marking 경로",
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
          "from": "young",
          "to": "old",
          "kind": "control",
          "label": "실패 후 old로 승격",
          "description": "evacuation failure를 겪은 young region이 old region으로 승격된다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "evacuation failure",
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
          "from": "old",
          "to": "cand",
          "kind": "control",
          "label": "바로 등록",
          "description": "실패한 region은 marking을 기다리지 않고 CSet 후보로 등록되어 다음 young GC에도 포함된다",
          "apply": {
            "nodes": {
              "cand": {
                "items": [
                  {
                    "id": "cand-b",
                    "label": "② 실패 경로",
                    "tone": "warn"
                  },
                  {
                    "id": "cand-n",
                    "label": "young GC에도 포함",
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
      "title": "pause가 시작되면 TLAB을 끊고 collection set을 확정한다",
      "detail": [
        "G1 GC의 collection은 STW pause 안에서 네 단계로 진행됩니다. mixed GC라면 그 전에 SATB 알고리즘으로 marking 합니다(pre-write barrier, TAMS 사용).",
        "1단계 Pre Evacuate Collection Set에서 mutator 스레드로부터 TLAB 연결을 차단하고, 이번 collection의 **collection set을 확정**합니다. 2단계 Merge Heap Roots에서는 collection set region들을 향하는 단일 remembered set을 구축합니다."
      ],
      "note": "collection set이 1단계에서 확정되기 때문에, young region, humongous region, candidate region 중 무엇이 이번 collection에 들어갈지는 pause가 시작될 때 정해집니다.",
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
          "young": {
            "status": "idle",
            "items": []
          },
          "old": {
            "status": "idle",
            "items": []
          },
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1단계",
          "from": "gc",
          "to": "app",
          "kind": "control",
          "label": "TLAB 연결 차단",
          "description": "GC 스레드가 mutator 스레드로부터 TLAB 연결을 차단한다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "멈춤",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1단계",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "collection set 확정",
          "description": "GC 스레드가 이번 collection의 collection set을 확정한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "collection set 확정",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2단계",
          "from": "gc",
          "to": "gc",
          "kind": "control",
          "label": "단일 remembered set",
          "description": "GC 스레드가 collection set region들을 향하는 단일 remembered set을 구축한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "단일 remembered set",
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
      "title": "roots에서 닿는 객체를 옮기고 mutator 재시작을 준비한다",
      "detail": [
        "3단계 Evacuate Collection Set에서는 roots에서부터 reachable한 객체들을 evacuation 합니다. roots는 JNI, thread stack, static, code cache, remembered set입니다.",
        "4단계 Post Evacuate Collection Set에서 clean-up을 하고 **mutator 스레드 재시작을 준비**합니다. 네 단계가 모두 한 번의 STW pause 안에서 차례로 진행됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": [
              {
                "id": "app-b",
                "label": "멈춤",
                "tone": "default"
              }
            ]
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "collection set 확정",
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
          "hum": {
            "status": "idle",
            "items": []
          },
          "free": {
            "status": "idle",
            "items": []
          },
          "cand": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "3단계",
          "from": "gc",
          "to": "young",
          "kind": "control",
          "label": "roots에서 탐색",
          "description": "GC 스레드가 roots(JNI, thread stack, static, code cache, remembered set)에서 탐색을 시작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Evacuate",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "3단계",
          "from": "young",
          "to": "free",
          "kind": "data",
          "label": "reachable 객체 evacuation",
          "description": "GC 스레드가 reachable한 객체를 다른 region으로 evacuation한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "회수",
                    "tone": "committed"
                  }
                ]
              },
              "free": {
                "items": [
                  {
                    "id": "free-b",
                    "label": "복사 받음",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "4단계",
          "from": "gc",
          "to": "app",
          "kind": "control",
          "label": "mutator 재시작 준비",
          "description": "GC 스레드가 clean-up을 하고 mutator 스레드 재시작을 준비한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "clean-up",
                    "tone": "committed"
                  }
                ]
              },
              "app": {
                "items": []
              }
            }
          }
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "G1 GC는 parallel GC 스레드와 garbage가 많은 old region 위주 수집으로 throughput을 얻고, young generation 크기를 동적으로 계산해 max pause-time goal을 높은 확률로 충족하는 balance collector입니다.",
      "humongous object는 region 크기의 1/2 이상인 객체로, 연속된 region에 할당되어 old generation으로 분류되고 마지막 region의 남은 공간은 버려집니다. 할당할 때마다 IHOP를 확인합니다.",
      "GC 중에는 humongous object가 살아 있는지만 확인하고 보통 옮기지 않으며, 적게 참조되는 거대 객체는 remembered set으로 골라 young GC에서도 회수합니다(eager reclamation).",
      "evacuation failure는 목적지 공간 부족이나 pinned 객체 때문에 생기고, 실패한 region은 old region으로 승격되어 다음 GC 때 바로 수집되는 CSet candidate regions가 됩니다.",
      "free region이 고갈되거나 거대 객체를 담을 연속된 free region이 없으면 full GC가 일어나고, 1차 full GC로 부족하면 같은 pause 안에서 humongous object까지 옮겨 압축합니다.",
      "collection set은 young region, humongous region, candidate region으로 구성되고, pause의 Pre Evacuate Collection Set 단계에서 확정됩니다."
    ]
  }
}

export default lesson
