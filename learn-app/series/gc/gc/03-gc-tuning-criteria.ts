// 3장 GC의 역할과 튜닝 기준: Ergonomics와 JVM 기본 설정 — 사실은 content/gc-tuning-criteria/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-tuning-criteria",
  "category": "gc",
  "order": 3,
  "title": "GC의 역할과 튜닝 기준: Ergonomics와 JVM 기본 설정",
  "subtitle": "GC가 하는 일과 Mark·Sweep·Compact, 세대별 수집을 보고, Ergonomics가 고르는 기본값과 Pause-Time·Throughput·Footprint 목표, 튜닝 순서를 따라갑니다.",
  "section": "JVM과 GC의 기초",
  "nodes": [
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 120,
      "y": 129,
      "sublabel": "객체를 만든다"
    },
    {
      "id": "ergo",
      "label": "JVM 설정",
      "kind": "os",
      "x": 500,
      "y": 129,
      "sublabel": "Ergonomics"
    },
    {
      "id": "os",
      "label": "OS",
      "kind": "os",
      "x": 880,
      "y": 129,
      "sublabel": "가상 주소 공간"
    },
    {
      "id": "gc",
      "label": "GC",
      "kind": "thread",
      "x": 420,
      "y": 311,
      "sublabel": "컬렉터"
    },
    {
      "id": "root",
      "label": "GC Root",
      "kind": "code",
      "x": 120,
      "y": 493,
      "sublabel": "스택 변수·static"
    },
    {
      "id": "young",
      "label": "Young",
      "kind": "memory",
      "x": 420,
      "y": 493,
      "sublabel": "Eden·S0·S1"
    },
    {
      "id": "old",
      "label": "Old",
      "kind": "memory",
      "x": 780,
      "y": 493,
      "sublabel": "오래 산 객체"
    }
  ],
  "edges": [
    {
      "id": "app-young",
      "from": "app",
      "to": "young"
    },
    {
      "id": "root-young",
      "from": "root",
      "to": "young"
    },
    {
      "id": "young-old",
      "from": "young",
      "to": "old"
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
      "id": "gc-os",
      "from": "gc",
      "to": "os"
    },
    {
      "id": "ergo-gc",
      "from": "ergo",
      "to": "gc"
    }
  ],
  "intro": {
    "problem": "GC 덕분에 메모리를 직접 해제하지 않아도 되지만 GC overhead가 생기고, 대규모 시스템에서는 이것이 주요 병목이 될 수 있습니다. JVM이 어떤 기본값을 고르고 어떤 목표로 힙을 조정하는지 모르면 튜닝을 어디서 시작할지 정하기 어렵습니다.",
    "why": [
      "GC는 OS로부터 메모리를 확보해 나눠 주고, GC Root에서 닿지 않는 객체를 회수합니다. HotSpot은 대부분의 객체가 금방 죽는다는 성질을 이용해 Young을 자주, 짧게 수집합니다.",
      "Ergonomics는 collector, heap size, GC 스레드 수, JIT compiler를 환경에 맞게 고르고, 실행 중에는 Pause-Time, Throughput, Footprint 목표 순서로 힙 크기를 조정합니다."
    ],
    "goals": [
      "memory leak과 GC가 참조 없는 객체를 수거하는 차이",
      "Mark·Sweep·Compact와 Young·Old 사이의 이동",
      "Ergonomics가 고르는 기본값과 jcmd로 본 힙 크기",
      "Pause-Time·Throughput 목표가 힙을 반대로 움직이는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "GC가 다루는 것은 JVM heap이다",
      "detail": [
        "JVM도 OS 위의 프로세스라 가상 주소 공간을 가지고, 그 안에 JVM stack, native library, Metaspace, JVM heap, code cache 같은 영역을 따로 확보합니다. Metaspace에서 GC가 일어나는 일은 드물며 Full GC 때 정리됩니다.",
        "JVM heap에는 자바 객체와 배열, `java.lang.Thread`·`java.lang.Class` 객체, String pool이 있고, 이 장의 GC는 이 영역에 대한 이야기입니다. 개념은 Serial GC를 기준으로, JVM은 HotSpot VM을 기준으로 설명합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "os",
          "kind": "request",
          "label": "가상 주소 공간 안에 확보",
          "description": "GC가 OS의 가상 주소 공간 안에 JVM heap을 확보한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "가상 주소 공간",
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
          "to": "young",
          "kind": "control",
          "label": "JVM heap",
          "description": "Young은 JVM heap의 일부다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "JVM heap",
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
          "from": "old",
          "to": "old",
          "kind": "control",
          "label": "JVM heap",
          "description": "Old도 JVM heap의 일부다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "JVM heap",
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
      "title": "delete를 빠뜨리면 아무도 가리키지 않는 메모리가 남는다",
      "detail": [
        "C++처럼 GC가 없는 언어에서는 개발자가 메모리를 직접 할당받고 반납합니다. `allocate()`는 힙에 `int(10)`을 할당하고, 쓰고 나면 `delete`로 해제해야 합니다.",
        "`delete p;`를 빠뜨리면 `allocate()`가 끝나 포인터 `p`가 사라진 뒤에도 `int(10)`은 그대로 남습니다. 이것이 memory leak이고, 프로그램이 `while` 문 안에서 계속 도는 동안 이 메모리는 다시 쓸 수 없습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          "label": "new int(10)",
          "description": "C++ 코드가 힙에 int(10)을 할당한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "int(10)",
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
          "to": "app",
          "kind": "control",
          "label": "p 사라짐",
          "description": "allocate()가 끝나 포인터 p가 사라진다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "p 사라짐",
                    "tone": "default"
                  },
                  {
                    "id": "app-n",
                    "label": "delete를 빠뜨림",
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
          "from": "young",
          "to": "young",
          "kind": "error",
          "label": "int(10) 남음",
          "description": "delete를 빠뜨려 int(10)이 해제되지 않고 남는다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "int(10) 남음",
                    "tone": "expired"
                  },
                  {
                    "id": "young-n",
                    "label": "memory leak",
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
      "title": "참조가 끊긴 객체는 GC가 수거한다",
      "detail": [
        "메모리 해제를 언어 레벨에서 알아서 처리하려고 등장한 것이 Garbage Collector입니다. 같은 흐름을 자바로 쓰면 `delete`가 없고, `allocate()`가 끝나 stack의 `obj`가 사라지면 JVM heap의 `Object`는 더 이상 참조되지 않아 GC가 수거합니다.",
        "개발자가 메모리를 할당받고 반납하는 관리 비용과, 메모리를 직접 관리할 때 생기는 문제 상당 부분이 사라집니다. 대신 GC로 인한 overhead가 생기고, 이것이 GC 선택과 튜닝이 필요한 이유가 됩니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          "label": "new Object()",
          "description": "자바 코드가 JVM heap에 Object를 만든다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "Object",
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
          "to": "app",
          "kind": "control",
          "label": "obj 사라짐",
          "description": "allocate()가 끝나 stack의 obj가 사라진다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "obj 사라짐",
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
          "to": "young",
          "kind": "data",
          "label": "참조 없는 객체 수거",
          "description": "GC가 더 이상 참조되지 않는 Object를 수거한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "회수됨",
                    "tone": "committed"
                  }
                ]
              },
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "overhead",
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
      "title": "GC는 메모리를 확보하고 나눠 주고 회수한다",
      "detail": [
        "Oracle GC Tuning Guide는 GC가 하는 일을 네 가지로 설명합니다. OS로부터 메모리를 확보하고 필요 없어진 메모리는 돌려주고, 애플리케이션이 요청할 때 나눠 주고, 아직 쓰는 부분을 판단하고, 쓰지 않는 메모리를 회수해 다시 쓸 수 있게 합니다.",
        "그림의 초록색 객체는 아직 참조되고 있어 사용 중인 객체이고, 빨간색 객체는 더 이상 참조되지 않아 GC가 회수할 대상입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "os",
          "kind": "request",
          "label": "메모리 확보",
          "description": "GC가 OS로부터 메모리 영역을 확보한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "JVM 힙 확보",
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
          "to": "young",
          "kind": "request",
          "label": "객체 생성",
          "description": "애플리케이션이 객체를 만들 때 GC가 확보한 메모리를 나눠 준다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "나눠 줌",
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
          "from": "gc",
          "to": "young",
          "kind": "control",
          "label": "쓰는 객체 판단",
          "description": "GC가 아직 쓰는 메모리인지 판단한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "참조 없는 객체",
                    "tone": "expired"
                  },
                  {
                    "id": "young-n",
                    "label": "회수 대상",
                    "tone": "expired"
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
          "to": "young",
          "kind": "data",
          "label": "회수해 다시 씀",
          "description": "쓰지 않는 메모리를 회수해 다시 쓸 수 있게 한다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "빈 공간",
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
      "title": "GC Root에서 닿는 객체만 남기고 모은다",
      "detail": [
        "기준은 \"도달 가능한가\"입니다. 실행 중인 스레드의 스택 변수, static 변수처럼 GC가 출발점으로 삼는 참조(GC Root)에서 참조를 따라가 닿는 객체는 살아 있고, 닿지 않는 객체는 회수 대상입니다.",
        "Mark는 닿는 객체에 표시하고, Sweep은 표시되지 않은 객체를 회수하고, Compact는 살아 있는 객체를 한쪽으로 모아 빈 공간을 연속되게 만듭니다. Sweep만 하면 빈 공간이 흩어져, 합은 충분해도 큰 객체를 놓을 자리가 없을 수 있습니다."
      ],
      "note": "G1도 살아 있는 객체를 새 영역으로 복사(evacuation)하면서 Compact와 같은 효과를 얻습니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "root",
          "to": "young",
          "kind": "control",
          "label": "Mark: 참조를 따라감",
          "description": "GC Root에서 참조를 따라가 닿는 객체에 표시한다(Mark)",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "표시됨",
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
          "kind": "data",
          "label": "Sweep: 표시 없는 객체 회수",
          "description": "표시되지 않은 객체를 회수한다(Sweep)",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "빈 공간 흩어짐",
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
          "to": "young",
          "kind": "data",
          "label": "Compact: 한쪽으로 모음",
          "description": "살아 있는 객체를 한쪽으로 모아 빈 공간을 연속되게 만든다(Compact)",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "연속된 free 영역",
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
      "title": "Young을 자주, 짧게 수집하고 오래 산 객체는 Old로",
      "detail": [
        "weak generational hypothesis는 \"대부분의 객체는 생성된 뒤 짧은 시간만 살아 있다\"는 성질입니다. 그래서 힙을 새 객체가 할당되는 Young(Eden, S0, S1)과 오래 살아남은 객체가 가는 Old로 나눕니다.",
        "Young이 가득 차면 Young만 수집하는 Minor GC가 일어나고, 살아남은 소수만 Survivor로 옮기며 age가 1씩 늘어납니다(aging). age가 기준을 넘으면 Old로 옮겨지고(promotion), Old가 가득 차면 힙 전체를 수집하는 Major GC가 일어나 Minor GC보다 오래 걸립니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          "label": "새 객체는 Eden에",
          "description": "새 객체가 Young에 할당되다가 가득 찬다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "가득 참",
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
          "to": "young",
          "kind": "data",
          "label": "Minor GC",
          "description": "Young만 수집하는 Minor GC가 살아남은 객체를 Survivor로 옮긴다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "Survivor로, age +1",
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
          "to": "old",
          "kind": "data",
          "label": "승격(promotion)",
          "description": "age가 기준을 넘은 객체가 Old로 옮겨진다(promotion)",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "가득 참",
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
          "to": "old",
          "kind": "data",
          "label": "Major GC",
          "description": "Old가 가득 차면 힙 전체를 수집하는 Major GC가 일어난다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "힙 전체 수집",
                    "tone": "expired"
                  },
                  {
                    "id": "old-n",
                    "label": "Minor GC보다 김",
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
      "title": "프로세서가 늘수록 GC가 병목이 된다",
      "detail": [
        "Java SE는 시스템 특성을 보고 GC를 스스로 고르므로, pause가 있어도 성능이 잘 나오면 따로 고르거나 튜닝할 필요는 없습니다. 다만 데이터와 스레드를 많이 쓰고 높은 처리량이 필요한 큰 애플리케이션에서는 선택과 튜닝이 필요할 수 있습니다.",
        "Oracle GC Tuning Guide의 Figure 1-1을 보면, 단일 프로세서에서 GC에 시간의 1%만 쓰는 애플리케이션도 32개 프로세서에서는 처리량을 20% 넘게 잃고, 10%를 쓰면 75% 넘게 잃습니다. GC는 병렬로 나누기 어려운 몫이 있어서 프로세서가 늘수록 비중이 커집니다(Amdahl의 법칙)."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": [
              {
                "id": "gc-b",
                "label": "GC 1%",
                "tone": "new"
              }
            ]
          },
          "root": {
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
          "label": "32개 프로세서",
          "description": "단일 프로세서에서 32개 프로세서로 늘린다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "32개 프로세서",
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
          "to": "gc",
          "kind": "error",
          "label": "순차적인 몫",
          "description": "GC의 병렬로 나누기 어려운 몫이 병목이 된다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "순차적인 몫",
                    "tone": "expired"
                  },
                  {
                    "id": "gc-n",
                    "label": "병렬로 나누기 어려움",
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
      "title": "Serial GC는 작은 힙에, 나머지는 병렬로",
      "detail": [
        "자바는 네 개의 garbage collector를 제공하고(JDK 21 기준 문서의 Serial, Parallel, G1, ZGC), Serial GC를 빼면 모두 병렬로 동작합니다. 오늘날 서버 클래스 머신에서는 보통 G1GC가 디폴트입니다.",
        "Serial GC는 대략 100MB 이하의 힙이 필요한 소규모 애플리케이션에 맞습니다. 다른 collector에는 추가적인 오버헤드와 복잡도가 있기 때문입니다. 반대로 큰 메모리와 멀티코어에서 스레드를 많이 쓰는 대규모 애플리케이션이라면 첫 번째 선택지가 될 수 없습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "removed",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          "label": "Serial: 스레드 하나",
          "description": "Serial GC는 소규모 애플리케이션에 적절하다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Serial: 스레드 하나",
                    "tone": "new"
                  },
                  {
                    "id": "gc-n",
                    "label": "소규모에 적절",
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
          "to": "gc",
          "kind": "control",
          "label": "Parallel·G1·ZGC",
          "description": "Parallel·G1·ZGC는 병렬로 동작한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "Parallel·G1·ZGC",
                    "tone": "committed"
                  },
                  {
                    "id": "gc-n",
                    "label": "병렬로 동작",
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
      "title": "Ergonomics는 지정하지 않은 항목만 고른다",
      "detail": [
        "Ergonomics는 JVM이 환경에 맞게 collector, heap size, GC 스레드 수, JIT compiler를 고르고(default selection), 실행 중에는 Pause-Time 목표(`-XX:MaxGCPauseMillis=nnn`)와 Throughput 목표(`-XX:GCTimeRatio=nnn`)를 보고 동적으로 조정하는 것입니다. 두 목표가 충족되는 동안에는 minimum footprint를 추구합니다.",
        "옵션으로 지정한 항목은 그 값을 쓰고, 지정하지 않은 항목만 JVM이 고릅니다. 기본 GC는 JDK 8까지 서버급에서 Parallel GC였고 JDK 9부터 G1 GC(JEP 248)이며, 서버급이 아니면 Serial GC입니다. JDK 27부터는 JEP 523에 따라 항상 G1을 고릅니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "active",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "ergo",
          "kind": "control",
          "label": "옵션 지정?",
          "description": "옵션으로 지정한 항목은 그 값을 쓰고, 지정하지 않은 항목만 JVM이 고른다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "옵션 지정?",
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
          "to": "gc",
          "kind": "control",
          "label": "서버급이면 G1",
          "description": "서버급 머신이면 G1 GC를, 아니면 Serial GC를 고른다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "G1 GC",
                    "tone": "committed"
                  },
                  {
                    "id": "gc-n",
                    "label": "아니면 Serial GC",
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
      "title": "초기 힙은 RAM의 1/64, 최대 힙은 1/4",
      "detail": [
        "서버용 머신(두 개 이상의 프로세서, RAM 1792MB 이상)에는 G1GC, 그 외에는 Serial Collector를 씁니다(JDK 26까지). initial heap size는 RAM의 1/64, maximum heap size는 1/4이고, JIT compiler는 C1과 C2를 모두 쓰는 tiered compiler입니다.",
        "`jcmd 51379 VM.flags`로 본 값은 `-XX:+UseG1GC`, `-XX:InitialHeapSize=536870912`(512MB), `-XX:MaxHeapSize=8589934592`(8GB), `-XX:MinHeapSize=8388608`(8MB)였습니다. 최대 힙 8GB가 1/4이면 메모리는 32GB이고, 512MB도 32GB의 1/64와 맞습니다."
      ],
      "note": "서버 애플리케이션은 initial·maximum·minimum heap size를 같게 맞춥니다. Oracle 문서도 실행 중에 OS에서 메모리를 받거나 돌려주는 과정이 지연을 만들 수 있어 `-Xms`와 `-Xmx`를 같은 값으로 지정하길 권장합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "gc",
          "kind": "control",
          "label": "-XX:+UseG1GC",
          "description": "jcmd로 본 플래그에서 G1이 선택되어 있다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "G1",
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
          "from": "gc",
          "to": "os",
          "kind": "request",
          "label": "시작할 때 512MB 확보",
          "description": "시작할 때 512MB를 확보하고 최대 8GB까지 쓴다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "최대 8GB까지",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "32GB의 1/4",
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
      "title": "Pause-Time, Throughput, Footprint 순서로 맞춘다",
      "detail": [
        "Ergonomics의 목표는 Maximum Pause-Time goal, Throughput goal, Minimum Footprint 세 가지이고, 이 순서대로 처리됩니다. Pause-Time을 먼저 맞추고, 충족된 뒤에 Throughput을 보고, 둘 다 충족되면 Footprint를 고려합니다.",
        "GC가 끝날 때마다 통계를 갱신하고 목표를 확인합니다. Pause-Time 목표와 Throughput 목표는 힙 크기를 서로 반대 방향으로 움직입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "gc",
          "to": "ergo",
          "kind": "control",
          "label": "GC가 끝날 때마다 통계",
          "description": "GC가 끝날 때마다 통계를 갱신하고 Pause-Time 목표부터 확인한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "① Pause-Time",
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
          "to": "ergo",
          "kind": "control",
          "label": "② Throughput",
          "description": "Pause-Time 목표가 충족되면 Throughput 목표를 본다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "② Throughput",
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
          "to": "ergo",
          "kind": "control",
          "label": "③ Footprint",
          "description": "두 목표가 충족되면 Footprint를 고려한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "③ Footprint",
                    "tone": "new"
                  },
                  {
                    "id": "ergo-n",
                    "label": "앞의 둘이 충족되면",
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
      "title": "pause를 줄이려면 힙을 줄이고, GC는 더 자주 돈다",
      "detail": [
        "pause time은 GC로 애플리케이션이 멈추는 stop-the-world 시간입니다. `-XX:MaxGCPauseMillis=nnn`(밀리초)로 지정하고, GC는 pause의 가중평균과 분산의 합을 목표와 비교합니다. 목표는 힌트라 항상 지켜지지는 않고, 기본값은 G1이 200ms, Parallel은 없습니다.",
        "1.5초인 pause를 1초로 줄이려면 힙을 작게 가져가야 합니다. 한 번에 수집할 영역이 작아져 pause는 짧아지지만 공간이 빨리 차서 GC 횟수가 늘고, 전체 처리량은 줄어들 수 있습니다."
      ],
      "note": "G1은 Young 크기를 조절해 pause 목표를 맞추므로, Oracle 문서는 `-Xmn`이나 `-XX:NewRatio`로 Young 크기를 고정하지 말라고 안내합니다.",
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "pause 1.5초",
                "tone": "warn"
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
          "from": "ergo",
          "to": "gc",
          "kind": "control",
          "label": "힙을 줄임",
          "description": "Pause-Time 목표를 맞추려고 힙을 줄인다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "작아짐",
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
          "kind": "data",
          "label": "더 자주 수집",
          "description": "수집할 영역이 작아져 pause는 짧아지고 GC는 더 자주 돈다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "pause 1초",
                    "tone": "committed"
                  },
                  {
                    "id": "young-n",
                    "label": "GC는 더 자주",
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
      "title": "GC 시간 비율을 줄이려면 힙을 늘린다",
      "detail": [
        "Throughput goal은 GC time(pause 시간의 총합)과 application time을 비교해 비율을 맞추는 것입니다. `-XX:GCTimeRatio=nnn`은 GC 시간 비율 1 / (1+nnn)을 목표로 하므로, 19면 1/20, 즉 5%입니다. 기본값은 Parallel이 99(1%), G1이 12(약 8%)입니다.",
        "30초 중 3초(10%)를 GC에 쓰고 있다면 힙을 늘려 GC 사이에 일할 시간을 길게 만들고 GC 횟수를 줄입니다. 그러면 같은 30초 동안 GC 시간이 1.5초(5%)로 줄어듭니다. Parallel GC는 힙을 한 번에 20%씩 늘리고 5%씩 줄입니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
                "label": "GC 10%",
                "tone": "warn"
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
          "to": "gc",
          "kind": "control",
          "label": "힙을 늘림",
          "description": "Throughput 목표를 맞추려고 힙을 늘린다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "커짐",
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
          "to": "old",
          "kind": "data",
          "label": "덜 자주 수집",
          "description": "GC 횟수가 줄어 30초 중 GC 시간이 1.5초로 준다",
          "apply": {
            "nodes": {
              "old": {
                "items": [
                  {
                    "id": "old-b",
                    "label": "GC 5%",
                    "tone": "committed"
                  },
                  {
                    "id": "old-n",
                    "label": "30초 중 1.5초",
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
      "title": "두 목표가 충족되면 힙을 조금씩 줄인다",
      "detail": [
        "Footprint는 프로세스가 지금 쓰는 메모리 크기이고, heap 크기가 가장 큰 영향을 미칩니다. Pause-Time과 Throughput 목표가 모두 충족되면 GC는 힙을 조금씩 줄여 다른 프로세스도 메모리를 쓸 수 있게 합니다.",
        "줄이다 보면 대부분은 Throughput 목표가 먼저 깨지고, 다시 늘리는 쪽으로 돌아갑니다. 범위는 `-Xms`(최소)와 `-Xmx`(최대)로 정하며, `-Xms1g -Xmx2g`면 시작할 때 1GB를 확보하고 1GB와 2GB 사이에서 조정합니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "gc",
          "kind": "control",
          "label": "힙을 조금씩 줄임",
          "description": "두 목표가 충족되면 힙을 조금씩 줄여 메모리를 돌려준다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "메모리 돌려받음",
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
          "from": "ergo",
          "to": "ergo",
          "kind": "control",
          "label": "Throughput 깨짐",
          "description": "대부분은 Throughput 목표가 먼저 깨져 다시 힙을 늘린다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "Throughput 깨짐",
                    "tone": "warn"
                  },
                  {
                    "id": "ergo-n",
                    "label": "다시 늘림",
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
      "id": "s15",
      "title": "Throughput을 먼저 정하고 pause와 타협한다",
      "detail": [
        "Throughput goal을 정하고, max heap size까지 써도 달성하지 못하면 swap이 일어나지 않는 범위에서 RAM에 근접하게 max heap size를 늘립니다. 그래도 안 되면 RAM 대비 목표가 너무 높은 것입니다. 달성했는데 pause가 너무 길면 Maximum Pause-Time goal을 지정하고, 둘 사이에서 적당히 타협합니다.",
        "Throughput 목표는 힙을 늘리는 쪽으로, Pause-Time 목표와 Footprint는 줄이는 쪽으로 움직여 trade-off 관계입니다. 다만 `-Xms`와 `-Xmx`를 같게 지정하면 실행 중에 힙 크기를 조정하지 않아 이 가이드의 효용성이 크지는 않습니다."
      ],
      "enter": {
        "nodes": {
          "app": {
            "status": "idle",
            "items": []
          },
          "ergo": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "root": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ergo",
          "to": "ergo",
          "kind": "control",
          "label": "① Throughput",
          "description": "Throughput 목표를 먼저 정한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "① Throughput",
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
          "to": "os",
          "kind": "request",
          "label": "max heap size 늘림",
          "description": "달성하지 못하면 swap이 일어나지 않는 범위에서 max heap size를 늘린다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "swap 없는 범위",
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
          "from": "ergo",
          "to": "ergo",
          "kind": "control",
          "label": "② Pause-Time",
          "description": "pause가 너무 길면 Pause-Time 목표를 지정하고 둘 사이에서 타협한다",
          "apply": {
            "nodes": {
              "ergo": {
                "items": [
                  {
                    "id": "ergo-b",
                    "label": "② Pause-Time",
                    "tone": "committed"
                  },
                  {
                    "id": "ergo-n",
                    "label": "둘 사이에서 타협",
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
      "GC는 메모리를 확보하고 나눠 주고, 쓰는 부분을 판단해 나머지를 회수합니다. 대신 GC overhead가 생깁니다.",
      "GC Root에서 닿는 객체만 살아 있는 객체이고, Mark·Sweep·Compact로 회수한 뒤 빈 공간을 연속되게 만듭니다.",
      "Amdahl의 법칙 때문에 프로세서가 늘수록 GC 비중이 커지므로, 대규모 시스템에서는 collector 선택과 튜닝이 중요합니다.",
      "Ergonomics는 서버급 머신에서 G1, 그 외에는 Serial GC를 고르고, initial heap size는 RAM의 1/64, maximum heap size는 1/4로 잡습니다.",
      "Pause-Time 목표는 힙을 줄이고 Throughput 목표는 힙을 늘리며, 두 목표가 충족되면 Footprint를 위해 힙을 조금씩 줄입니다.",
      "튜닝은 Throughput 목표부터 정하고, pause가 길면 Pause-Time 목표를 지정해 둘 사이에서 타협합니다."
    ],
    "commands": [
      "jps -l",
      "jcmd 51379 VM.flags",
      "-XX:MaxGCPauseMillis=nnn",
      "-XX:GCTimeRatio=nnn",
      "-Xms1g -Xmx2g"
    ]
  }
}

export default lesson
