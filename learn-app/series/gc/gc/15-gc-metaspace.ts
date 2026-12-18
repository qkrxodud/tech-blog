// 15장 Metaspace: class metadata와 High-Water Mark, 압축 클래스 포인터 — 사실은 content/gc-metaspace/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-metaspace",
  "category": "gc",
  "order": 15,
  "title": "Metaspace: class metadata와 High-Water Mark, 압축 클래스 포인터",
  "subtitle": "JVM heap 밖 native memory에 있는 Metaspace가 chunk로 할당·회수되고, High-Water Mark로 GC를 일으키는 흐름을 따라갑니다.",
  "section": "ZGC와 Metaspace",
  "nodes": [
    {
      "id": "loader",
      "label": "클래스로더",
      "kind": "code",
      "x": 110,
      "y": 139,
      "sublabel": "A·B classloader"
    },
    {
      "id": "meta",
      "label": "Metaspace",
      "kind": "memory",
      "x": 480,
      "y": 139,
      "sublabel": "non-compressed space",
      "w": 200
    },
    {
      "id": "gc",
      "label": "GC",
      "kind": "thread",
      "x": 870,
      "y": 139,
      "sublabel": "full GC·G1 Remark",
      "w": 200
    },
    {
      "id": "ccs",
      "label": "클래스 공간",
      "kind": "memory",
      "x": 480,
      "y": 461,
      "sublabel": "compressed class space",
      "w": 200
    },
    {
      "id": "heap",
      "label": "JVM heap",
      "kind": "memory",
      "x": 870,
      "y": 461,
      "sublabel": "자바 객체·배열",
      "w": 200
    }
  ],
  "edges": [
    {
      "id": "loader-meta",
      "from": "loader",
      "to": "meta"
    },
    {
      "id": "meta-gc",
      "from": "meta",
      "to": "gc"
    },
    {
      "id": "gc-heap",
      "from": "gc",
      "to": "heap"
    },
    {
      "id": "loader-ccs",
      "from": "loader",
      "to": "ccs"
    },
    {
      "id": "heap-ccs",
      "from": "heap",
      "to": "ccs"
    }
  ],
  "intro": {
    "problem": "JVM heap만 GC의 대상이라고 생각하면, heap에 여유가 있는데도 일어나는 GC를 설명할 수 없습니다. class metadata가 저장되는 Metaspace는 heap 밖 native memory에 있지만, 이 영역 때문에도 GC가 트리거될 수 있습니다.",
    "why": [
      "Metaspace에는 클래스 타입, 필드 정보, 메서드 정보, 상수 풀 같은 class metadata가 저장됩니다. Metaspace는 VirtualSpaceList로 관리되고, classloader는 chunk 단위로 공간을 받아 자신이 로딩한 클래스의 metadata를 저장합니다.",
      "chunk는 오직 GC 때만 회수되고, GC는 commit된 Metaspace 공간이 High-Water Mark에 도달하면 트리거됩니다. High-Water Mark는 MetaspaceSize 값으로 시작해 GC 후 free 영역 비율에 따라 다시 조정됩니다.",
      "class pointer를 압축하면 Klass 구조체는 compressed class space라는 별도 공간에 따로 관리됩니다. GC 로그에서는 Metadata GC Threshold라는 원인과 used·capacity·committed·reserved 네 크기로 Metaspace 상태를 읽을 수 있습니다."
    ],
    "goals": [
      "클래스로더가 chunk를 받아 class metadata를 저장합니다",
      "commit된 공간이 High-Water Mark에 닿아 GC가 일어납니다",
      "classloader가 살아 있으면 chunk가 남고, unreachable이면 회수됩니다",
      "GC 후 free 비율에 따라 High-Water Mark가 다시 조정됩니다",
      "Klass가 compressed class space에 따로 저장됩니다"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "Metaspace는 JVM heap 밖 native memory에 있다",
      "detail": [
        "JVM heap에는 자바 객체와 자바 배열이 상주하고, 지금까지 다룬 GC는 이 영역에 대한 내용이었습니다. Metaspace(method area)에는 klass 객체, 메서드 바이트코드, Runtime constant pool이 있습니다.",
        "Metaspace는 같은 JVM 프로세스 안에 있지만 **JVM heap 영역 밖, 즉 native memory**에 있습니다. 그런데도 드물게 GC가 발생합니다(full GC나, G1이라면 Remark 때)."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "active",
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
          "label": "heap 안",
          "description": "자바 객체와 자바 배열은 JVM heap에 상주한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "heap 안",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "자바 객체·배열",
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
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "heap 밖",
          "description": "Metaspace는 같은 JVM 프로세스 안에 있지만 heap 밖 native memory에 있다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "heap 밖",
                    "tone": "warn"
                  },
                  {
                    "id": "meta-n",
                    "label": "native memory",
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
      "title": "Metaspace에는 class metadata가 저장된다",
      "detail": [
        "Class Metadata는 클래스 자체를 설명하는 데이터입니다. 클래스 타입(클래스 이름, 상위 클래스/인터페이스, 접근제어자), 필드 정보, 메서드 정보(메서드 시그니처, 실제 바이트 코드), 상수 풀(Constant Pool)을 담습니다.",
        "classloader가 클래스를 로딩하면 이 metadata가 Metaspace에 저장됩니다. Metaspace는 JVM heap 밖에 있지만 **여기에 할당된 공간도 GC의 대상**입니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "active",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "class metadata",
          "description": "클래스로더가 클래스를 로딩하면 그 class metadata가 Metaspace에 저장된다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "metadata",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "타입·필드·메서드",
                    "tone": "default"
                  },
                  {
                    "id": "meta-c",
                    "label": "상수 풀",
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
      "title": "classloader마다 chunk 단위로 공간을 받는다",
      "detail": [
        "Metaspace는 `VirtualSpaceList`로 관리됩니다. VirtualSpaceList는 VirtualSpaceNode들의 리스트이고, 각 VirtualSpaceNode는 하나의 연속된 주소 공간(mmap)이며 chunk 단위로 나뉘어 관리됩니다.",
        "chunk는 node 단위가 아니라 **classloader 단위**로 할당되어, 한 node 안에 A classloader와 B classloader의 chunk가 함께 있을 수 있습니다. chunk 크기는 모두 같지 않고, classloader는 자기 chunk에 자신이 로딩한 클래스의 metadata를 저장합니다."
      ],
      "note": "classloader는 여러 종류가 있고, 기본 classloader들은 프로세스가 실행되는 동안 항상 살아 있습니다. 이 점이 회수 조건에서 다시 중요해집니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "active",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "loader",
          "to": "meta",
          "kind": "request",
          "label": "A chunk",
          "description": "A classloader가 Metaspace에서 chunk 단위로 공간을 할당받는다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "loader",
          "to": "meta",
          "kind": "request",
          "label": "B chunk",
          "description": "B classloader도 같은 node 안에서 크기가 다른 chunk를 할당받을 수 있다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "metadata",
          "description": "classloader가 자기 chunk에 자신이 로딩한 클래스의 metadata를 저장한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "A·B chunk",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "같은 node 안",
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
      "title": "heap 밖 Metaspace 때문에 GC가 일어날 수 있다",
      "detail": [
        "chunk는 **오직 GC 때만** 회수됩니다. GC가 트리거되는 시점은 commit된 Metaspace 공간이 High-Water Mark에 도달했을 때입니다.",
        "즉 JVM heap 밖에 있는 Metaspace 영역의 이슈 때문에 GC가 트리거될 수 있습니다. 이때 GC 로그에는 원인으로 `Metadata GC Threshold`가 찍힙니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": [
              {
                "id": "meta-b",
                "label": "committed 증가",
                "tone": "new"
              }
            ]
          },
          "gc": {
            "status": "active",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "metadata 저장",
          "description": "클래스로더가 metadata를 계속 저장해 commit된 Metaspace 공간이 High-Water Mark에 도달한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "HWM 도달",
                    "tone": "warn"
                  },
                  {
                    "id": "meta-n",
                    "label": "committed",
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
          "from": "meta",
          "to": "gc",
          "kind": "control",
          "label": "Metadata GC Threshold",
          "description": "Metaspace가 High-Water Mark에 닿아 GC가 트리거된다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "GC 트리거",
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
      "id": "s5",
      "title": "classloader가 살아 있으면 chunk는 그대로 남는다",
      "detail": [
        "chunk는 저장된 class metadata에 더 이상 접근할 수 없을 때 회수됩니다. 기준은 셋입니다. 1. 그 class 타입의 인스턴스가 모두 unreachable, 2. static 필드나 메서드 호출 같은 직접 참조가 하나도 없음, 3. 그 class를 로딩한 **classloader 객체가 unreachable**.",
        "세 조건 중 하나라도 만족하지 않으면 class metadata는 그대로 남습니다. 기본 classloader들은 프로세스 내내 살아 있기 때문에 **3번 조건이 가장 핵심**입니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "active",
            "items": [
              {
                "id": "loader-b",
                "label": "reachable",
                "tone": "warn"
              }
            ]
          },
          "meta": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "active",
            "items": [
              {
                "id": "gc-b",
                "label": "GC 중",
                "tone": "new"
              }
            ]
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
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
          "to": "meta",
          "kind": "control",
          "label": "회수 안 함",
          "description": "GC가 돌아도 classloader가 살아 있으면 그 chunk의 class metadata는 그대로 남는다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "metadata 유지",
                    "tone": "warn"
                  },
                  {
                    "id": "meta-n",
                    "label": "loader 살아 있음",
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
      "title": "세 조건을 모두 만족하면 chunk를 회수한다",
      "detail": [
        "인스턴스, 직접 참조, classloader가 모두 unreachable이면 그 classloader에 할당된 chunk가 회수됩니다.",
        "회수된 chunk는 **재사용되거나 OS에 반환**됩니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": [
              {
                "id": "loader-b",
                "label": "unreachable",
                "tone": "default"
              }
            ]
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "active",
            "items": [
              {
                "id": "gc-b",
                "label": "GC 중",
                "tone": "new"
              }
            ]
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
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
          "to": "meta",
          "kind": "control",
          "label": "chunk 회수",
          "description": "세 조건을 모두 만족하면 GC가 그 classloader에 할당된 chunk를 회수한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "chunk 회수",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "재사용·OS 반환",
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
      "title": "첫 High-Water Mark는 MetaspaceSize와 같다",
      "detail": [
        "초기(initial) High-Water Mark 값은 `-XX:MetaspaceSize`와 같습니다. 디폴트 값은 플랫폼에 따라 다르며, Oracle 문서 기준 12MB ~ 약 20MB이고 OpenJDK 25 소스 기준 32bit 16MB, 64bit 21MB입니다.",
        "JVM 초반에 Metaspace 영역 이슈로 인한 GC가 자주 발생한다면 `-XX:MetaspaceSize` 값을 튜닝해 줄 필요가 있습니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "HWM = MetaspaceSize",
          "description": "초기 High-Water Mark 값은 MetaspaceSize와 같다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "HWM = MetaspaceSize",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "12MB ~ 약 20MB",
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
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "metadata 저장",
          "description": "클래스로더가 metadata를 저장해 commit된 공간이 초기 High-Water Mark에 도달한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "HWM 도달",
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
          "from": "meta",
          "to": "gc",
          "kind": "control",
          "label": "Metadata GC Threshold",
          "description": "Metaspace 영역 이슈로 GC가 트리거되고, JVM 초반에 이런 GC가 잦으면 MetaspaceSize를 튜닝한다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "GC 트리거",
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
      "id": "s8",
      "title": "GC 후 free 비율로 HWM을 높이거나 낮춘다",
      "detail": [
        "초기 이후의 High-Water Mark는 `-XX:MaxMetaspaceFreeRatio`(70)와 `-XX:MinMetaspaceFreeRatio`(40)로 조절됩니다. GC 후 commit된 Metaspace 중 free 영역이 차지하는 퍼센트를 두 값과 비교합니다.",
        "free 영역이 **40% 미만이면 HWM을 높여** 곧바로 다시 GC가 일어나지 않게 하고, **70%를 넘으면 HWM을 낮춥니다**. 그 사이면 그대로 둡니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "active",
            "items": [
              {
                "id": "gc-b",
                "label": "GC 끝",
                "tone": "committed"
              }
            ]
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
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
          "to": "meta",
          "kind": "control",
          "label": "free 40% 미만",
          "description": "GC 후 free 영역이 40% 미만이면 High-Water Mark를 높인다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "free 40% 미만",
                    "tone": "warn"
                  },
                  {
                    "id": "meta-n",
                    "label": "HWM 높임",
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
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "free 70% 초과",
          "description": "free 영역이 70%를 넘으면 High-Water Mark를 낮춘다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "free 70% 초과",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "HWM 낮춤",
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
      "title": "객체를 가리키는 포인터를 32bit로 압축한다",
      "detail": [
        "`UseCompressedOops`의 디폴트 값은 true입니다. 64bit 환경에서도 일반(ordinary) 객체 포인터를 32bit로 압축해서 표현합니다.",
        "32bit offset 방식이라 끝에 3 bits(000)가 붙어 최종 주소가 완성되고, 그래서 JVM heap size 32GB까지 커버합니다. 강의 예의 `name`, `lock`처럼 다른 객체를 가리키는 멤버 참조 변수가 작아져 메모리를 더 효율적으로 씁니다."
      ],
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "removed",
            "items": []
          },
          "heap": {
            "status": "active",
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
          "label": "참조 32bit",
          "description": "name·lock 같은 멤버 참조 변수가 32bit로 압축되어 JVM heap의 객체가 작아진다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "참조 32bit",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "name·lock",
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
      "title": "Klass는 compressed class space에 따로 둔다",
      "detail": [
        "`UseCompressedClassPointers`의 디폴트 값도 true입니다. 객체 헤더에서 class metadata를 가리키는 포인터를 32bit offset으로 압축해, 헤더가 false일 때 16 ~ 20 byte에서 true일 때 12 ~ 16 byte가 됩니다.",
        "true이면 Metaspace 안에 **CompressedClassSpace라는 별도의 연속된 주소 공간**이 생겨 Klass 구조체를 따로 관리합니다. classloader는 두 공간 모두에서 chunk를 받고, Klass는 compressed class space에, 나머지 class metadata는 non-compressed space에 저장됩니다."
      ],
      "note": "`-XX:CompressedClassSpaceSize`의 디폴트는 1GB로 reserve 됩니다. 지정할 수 있는 최대값은 64bit 기준 JDK 22까지 3GB, JDK 23부터 4GB입니다. `UseCompressedClassPointers` 옵션은 JDK 25에서 deprecated 되었습니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "active",
            "items": []
          },
          "meta": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "active",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "loader",
          "to": "ccs",
          "kind": "data",
          "label": "Klass",
          "description": "클래스로더가 Klass 구조체를 compressed class space에 저장한다",
          "apply": {
            "nodes": {
              "ccs": {
                "items": [
                  {
                    "id": "ccs-b",
                    "label": "Klass",
                    "tone": "new"
                  },
                  {
                    "id": "ccs-n",
                    "label": "1GB reserve",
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
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "나머지 metadata",
          "description": "Klass를 뺀 나머지 class metadata는 non-compressed space에 저장된다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "나머지 metadata",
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
          "from": "heap",
          "to": "ccs",
          "kind": "control",
          "label": "class ptr 32bit",
          "description": "객체 헤더의 class pointer가 32bit offset으로 압축되어 compressed class space의 Klass를 가리킨다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "헤더 12 ~ 16 byte",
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
      "title": "로그에서 Metadata GC Threshold와 네 크기를 읽는다",
      "detail": [
        "강의의 GC 로그 예시에는 `Metadata GC Threshold`가 GC 원인으로 찍혀 있어, Metaspace 때문에 GC가 일어났다는 것을 알 수 있습니다. 예시에서는 `Pause Young`에 이어 `Pause Full`까지 같은 원인으로 일어났습니다.",
        "크기 항목은 used(class metadata 저장에 실제로 쓴 크기) ≤ capacity(committed 주소에서 chunk화된 크기) ≤ committed(물리 메모리와 매핑될 수 있게 commit된 크기) ≤ reserved(예약된 주소 공간) 관계라, reserved가 가장 크고 used로 갈수록 차례로 작아집니다. class space의 reserved 1048576K는 `CompressedClassSpaceSize`의 디폴트 1GB와 같습니다."
      ],
      "note": "이 로그는 강의 예시라 실제 JDK 출력과 형식이 조금 다릅니다. JDK 16부터 exit 로그에 capacity가 없습니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "active",
            "items": []
          },
          "ccs": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "12.345s",
          "from": "meta",
          "to": "gc",
          "kind": "control",
          "label": "Metadata GC Threshold",
          "description": "GC(23)의 원인으로 Metadata GC Threshold가 찍힌다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "GC(23)",
                    "tone": "warn"
                  },
                  {
                    "id": "gc-n",
                    "label": "Metadata GC Threshold",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "12.345s",
          "from": "gc",
          "to": "heap",
          "kind": "control",
          "label": "Pause Young",
          "description": "Pause Young 로그에 heap 크기가 245M->89M(1024M)으로 찍힌다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "Pause Young",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "245M->89M(1024M)",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "12.356s",
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "gc,metaspace",
          "description": "gc,metaspace 로그에 Metaspace 124856K->124856K(148288K), class space 18456K->18456K(21504K)가 찍힌다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "124856K->124856K",
                    "tone": "new"
                  }
                ]
              },
              "ccs": {
                "items": [
                  {
                    "id": "ccs-b",
                    "label": "18456K->18456K",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "12.357s",
          "from": "gc",
          "to": "heap",
          "kind": "control",
          "label": "Pause Full",
          "description": "Pause Full 로그에 heap 크기가 312M->156M(2048M)으로 찍힌다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "Pause Full",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "312M->156M(2048M)",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "12.358s",
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "exit",
          "description": "exit 로그의 Metaspace 크기는 reserved가 가장 크고 committed, capacity, used 순으로 작아진다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "m-r",
                    "label": "reserved 1253376K",
                    "tone": "default"
                  },
                  {
                    "id": "m-cm",
                    "label": "committed 149504K",
                    "tone": "default"
                  },
                  {
                    "id": "m-cp",
                    "label": "capacity 148992K",
                    "tone": "default"
                  },
                  {
                    "id": "m-u",
                    "label": "used 132478K",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "12.358s",
          "from": "ccs",
          "to": "ccs",
          "kind": "control",
          "label": "reserved 1048576K",
          "description": "class space의 reserved 1048576K는 CompressedClassSpaceSize의 디폴트 1GB와 같다",
          "apply": {
            "nodes": {
              "ccs": {
                "items": [
                  {
                    "id": "c-r",
                    "label": "reserved 1048576K",
                    "tone": "warn"
                  },
                  {
                    "id": "c-cm",
                    "label": "committed 21632K",
                    "tone": "default"
                  },
                  {
                    "id": "c-cp",
                    "label": "capacity 21568K",
                    "tone": "default"
                  },
                  {
                    "id": "c-u",
                    "label": "used 19234K",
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
      "title": "MaxMetaspaceSize의 디폴트는 무한대다",
      "detail": [
        "`MetaspaceSize`는 High-Water Mark의 초기 값, 즉 처음 GC가 일어나는 기준선이고, `MaxMetaspaceSize`는 non-compressed space와 compressed class space를 **합친 committed 크기가 넘을 수 없는 상한**입니다. 그런데 `MaxMetaspaceSize`의 디폴트 값은 무한대입니다.",
        "강의에서는 이 값을 어느 정도 지정해 주는 것이 좋다고 하였습니다. 예로 `-XX:MaxMetaspaceSize=512m`, `-XX:MetaspaceSize=256m`을 주면 두 값은 그대로 적용되고, `CompressedClassSpaceSize`는 ergonomic으로 436207616(416MB)이 잡혔습니다."
      ],
      "note": "`-XX:CompressedClassSpaceSize`는 직접 지정하는 경우가 잘 없고 `MaxMetaspaceSize`에 따라 적절히 조절됩니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "active",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "512m·256m",
          "description": "MaxMetaspaceSize=512m은 두 공간을 합친 상한이 되고, MetaspaceSize=256m은 High-Water Mark의 초기 값이 된다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "Max 512m",
                    "tone": "new"
                  },
                  {
                    "id": "meta-n",
                    "label": "HWM 초기 256m",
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
          "from": "ccs",
          "to": "ccs",
          "kind": "control",
          "label": "416MB",
          "description": "CompressedClassSpaceSize는 ergonomic으로 436207616(416MB)이 잡힌다",
          "apply": {
            "nodes": {
              "ccs": {
                "items": [
                  {
                    "id": "ccs-b",
                    "label": "416MB",
                    "tone": "new"
                  },
                  {
                    "id": "ccs-n",
                    "label": "ergonomic",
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
      "title": "Compact Object Headers로 헤더가 8 ~ 12 byte가 된다",
      "detail": [
        "JDK 25에서 정식 기능이 된 Compact Object Headers는 mark word와 class pointer를 하나로 합쳐 8byte(64bit)로 압축합니다. class pointer는 22bit로 표현해 4M개의 클래스를 커버하고, 주소 공간을 식별하는 offset 개념에서 **클래스 자체를 구분하는 개념**으로 바뀌었습니다.",
        "헤더는 class pointer를 압축하지 않으면 16 ~ 20 byte, 압축하면 12 ~ 16 byte, Compact Object Headers면 8 ~ 12 byte입니다. 같은 메모리에 더 많은 객체가 들어가 GC 빈도 수가 줄고, CPU cache hit percent도 올라갑니다."
      ],
      "note": "`-XX:+UseCompactObjectHeaders`로 켜고, 디폴트 값은 false입니다. 강의에서는 안 쓸 이유가 없다고 하였습니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "idle",
            "items": []
          },
          "gc": {
            "status": "idle",
            "items": []
          },
          "ccs": {
            "status": "active",
            "items": []
          },
          "heap": {
            "status": "active",
            "items": [
              {
                "id": "heap-b",
                "label": "헤더 12 ~ 16 byte",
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
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "헤더 8 ~ 12 byte",
          "description": "Compact Object Headers가 mark word와 class pointer를 하나로 합쳐 8byte로 압축한다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "헤더 8 ~ 12 byte",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "mark word+class",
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
          "to": "ccs",
          "kind": "control",
          "label": "class pointer 22bit",
          "description": "class pointer는 22bit로 표현되어 4M개의 클래스를 구분한다",
          "apply": {
            "nodes": {
              "ccs": {
                "items": [
                  {
                    "id": "ccs-b",
                    "label": "4M개 클래스",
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
      "title": "heap에 여유가 있어도 Metaspace 때문에 GC가 난다",
      "detail": [
        "Metaspace는 VirtualSpaceList와 chunk로 관리되고, chunk는 classloader가 unreachable이 된 뒤 GC 때만 회수됩니다. GC는 commit된 Metaspace가 High-Water Mark에 닿으면 일어나고, HWM은 `MetaspaceSize`로 시작해 GC 후 free 비율로 다시 조정됩니다.",
        "JVM heap에 여유가 있어도 Metaspace 때문에 GC가 일어날 수 있습니다. GC 로그에서 `Metadata GC Threshold`가 자주 보인다면 `MetaspaceSize`부터 확인해 보는 것이 좋을 것 같습니다."
      ],
      "note": "`System.gc()`로 인한 full GC를 피하고 싶다면 `-XX:+DisableExplicitGC` 옵션을 켜서 호출을 무시하게 만들면 됩니다.",
      "enter": {
        "nodes": {
          "loader": {
            "status": "idle",
            "items": []
          },
          "meta": {
            "status": "active",
            "items": []
          },
          "gc": {
            "status": "active",
            "items": []
          },
          "ccs": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "loader",
          "to": "meta",
          "kind": "data",
          "label": "class metadata",
          "description": "클래스로더가 class metadata를 저장해 commit된 Metaspace가 High-Water Mark에 닿는다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "HWM 도달",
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
          "from": "meta",
          "to": "gc",
          "kind": "control",
          "label": "Metadata GC Threshold",
          "description": "JVM heap에 여유가 있어도 Metaspace 때문에 GC가 트리거된다",
          "apply": {
            "nodes": {
              "gc": {
                "items": [
                  {
                    "id": "gc-b",
                    "label": "GC",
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
          "to": "meta",
          "kind": "control",
          "label": "chunk 회수·HWM 재조정",
          "description": "GC가 회수 조건을 만족한 chunk를 회수하고, 끝난 뒤 High-Water Mark를 다시 조정한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "HWM 재조정",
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
      "Metaspace는 JVM heap 밖 native memory에 있고 class metadata(클래스 타입, 필드, 메서드, 상수 풀)를 저장합니다. heap 밖에 있어도 GC의 대상입니다.",
      "Metaspace는 VirtualSpaceList로 관리되고, classloader마다 chunk 단위로 공간을 받습니다. 한 VirtualSpaceNode 안에 여러 classloader의 chunk가 함께 있을 수 있습니다.",
      "chunk는 GC 때만 회수되며, 인스턴스와 직접 참조, classloader 객체가 모두 unreachable이어야 합니다. 기본 classloader들은 항상 살아 있어 classloader 조건이 가장 핵심입니다.",
      "commit된 Metaspace가 High-Water Mark에 닿으면 GC가 일어납니다. 첫 값은 MetaspaceSize와 같고, GC 후 free 영역이 40% 미만이면 높이고 70%를 넘으면 낮춥니다.",
      "UseCompressedOops와 UseCompressedClassPointers의 디폴트는 true이고, class pointer를 압축하면 Klass는 compressed class space에 따로 둡니다. 헤더는 압축하지 않으면 16 ~ 20 byte, 압축하면 12 ~ 16 byte, Compact Object Headers면 8 ~ 12 byte입니다.",
      "GC 로그의 Metadata GC Threshold는 Metaspace 때문에 일어난 GC라는 뜻이고, 크기는 reserved가 가장 크고 committed, capacity, used 순으로 작아집니다. MaxMetaspaceSize의 디폴트는 무한대라 강의에서는 어느 정도 지정해 주는 것이 좋다고 하였습니다."
    ],
    "commands": [
      "-XX:MetaspaceSize=256m",
      "-XX:MaxMetaspaceSize=512m",
      "-XX:MaxMetaspaceFreeRatio",
      "-XX:MinMetaspaceFreeRatio",
      "-XX:CompressedClassSpaceSize",
      "-XX:+UseCompressedOops",
      "-XX:+UseCompressedClassPointers",
      "-XX:+UseCompactObjectHeaders",
      "-XX:+DisableExplicitGC",
      "java -XX:MaxMetaspaceSize=512m -XX:MetaspaceSize=256m  -XX:+PrintFlagsFinal -version | grep -E \"MaxMetaspaceSize|CompressedClassSpaceSize|MetaspaceSize\""
    ]
  }
}

export default lesson
