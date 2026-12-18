// 11장 G1 GC의 remembered set과 collection set — 사실은 content/gc-g1-remembered-set/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-g1-remembered-set",
  "category": "gc",
  "order": 11,
  "title": "G1 GC의 remembered set과 collection set",
  "subtitle": "G1 GC가 young GC와 mixed GC에서 remembered set으로 collection set 밖의 참조를 찾고, 그룹핑·Rebuild·Merge Heap Roots로 낭비를 줄이는 흐름을 따라갑니다.",
  "section": "G1 GC",
  "nodes": [
    {
      "id": "root",
      "label": "GC root",
      "kind": "code",
      "x": 95,
      "y": 305,
      "sublabel": "탐색의 출발점"
    },
    {
      "id": "young",
      "label": "young",
      "kind": "memory",
      "x": 340,
      "y": 129,
      "sublabel": "eden · survivor region"
    },
    {
      "id": "csetOld",
      "label": "CSet old",
      "kind": "memory",
      "x": 340,
      "y": 482,
      "sublabel": "수집 대상 old region"
    },
    {
      "id": "rset",
      "label": "RSet",
      "kind": "memory",
      "x": 590,
      "y": 305,
      "sublabel": "remembered set"
    },
    {
      "id": "outOld",
      "label": "밖의 old",
      "kind": "memory",
      "x": 850,
      "y": 482,
      "sublabel": "collection set 밖"
    },
    {
      "id": "mutator",
      "label": "mutator",
      "kind": "thread",
      "x": 850,
      "y": 129,
      "sublabel": "mutator thread"
    }
  ],
  "edges": [
    {
      "id": "root-young",
      "from": "root",
      "to": "young"
    },
    {
      "id": "rset-young",
      "from": "rset",
      "to": "young"
    },
    {
      "id": "rset-csetOld",
      "from": "rset",
      "to": "csetOld"
    },
    {
      "id": "rset-outOld",
      "from": "rset",
      "to": "outOld"
    },
    {
      "id": "rset-mutator",
      "from": "rset",
      "to": "mutator"
    }
  ],
  "intro": {
    "problem": "young GC나 mixed GC는 collection set만 스캔하기 때문에, collection set 밖의 old 객체만 참조하는 객체는 살아 있어도 죽었다고 판단됩니다. 그렇다고 heap 전체의 살아 있는 객체를 모두 방문하면 그 비용이 작지 않습니다.",
    "why": [
      "remembered set은 collection set을 참조하는 collection set 밖의 old 객체를 기록해 두고, GC 때 GC root와 같은 출발점으로 씁니다. young generation은 하나의 통합된 remembered set을 가지고, old region은 각자 자신을 참조하는 외부 old 객체를 담은 remembered set을 가집니다.",
      "region마다 따로 두면 불필요한 항목과 중복이 생깁니다. 그래서 G1은 Remark에서 확정된 CSet candidate region을 그룹으로 묶어 공통의 remembered set을 두고, Remark부터 Cleanup 사이에 후보 region에 한해서만 다시 만듭니다(Rebuild remembered set).",
      "그래도 남는 중복은 mixed GC를 시작할 때 collection set의 remembered set을 하나로 합쳐(Merge Heap Roots) 줄입니다."
    ],
    "goals": [
      "young GC가 B를 스캔하지 않아 C를 놓치는 흐름",
      "young gen remembered set의 B로 C를 찾는 흐름",
      "#8의 remembered set에 든 F로 G를 찾는 mixed GC",
      "그룹핑과 Rebuild remembered set으로 줄어드는 항목",
      "Merge Heap Roots로 합친 remembered set에서 출발하는 mixed GC"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "heap은 region으로 나뉜다",
      "detail": [
        "G1 GC의 heap은 region으로 나뉘어 있고, 각 region은 **free, eden, survivor, old, humongous** 중 하나의 역할을 맡습니다.",
        "강의의 예에서는 GC root가 eden region의 A를 참조하고, A는 old region의 B를, B는 survivor region의 C를 참조합니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "A · C",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "removed",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "B",
                "tone": "new"
              },
              {
                "id": "outOld-n",
                "label": "old region",
                "tone": "default"
              }
            ]
          },
          "mutator": {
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
          "to": "young",
          "kind": "control",
          "label": "A 참조",
          "description": "GC root가 eden region의 A를 참조한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "outOld",
          "to": "outOld",
          "kind": "control",
          "label": "B → C",
          "description": "old region의 B가 survivor region의 C를 참조한다",
          "apply": {
            "nodes": {
              "outOld": {
                "items": [
                  {
                    "id": "outOld-b",
                    "label": "B → C",
                    "tone": "new"
                  },
                  {
                    "id": "outOld-n",
                    "label": "old → young",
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
      "title": "old 객체 B를 스캔하지 않아 C를 놓친다",
      "detail": [
        "young GC는 young 객체만 수집하기 때문에 old 객체인 B를 스캔하지 않습니다. 그러면 young 객체인 C도 스캔되지 않습니다.",
        "GC root에서 출발한 탐색은 A를 survivor region으로 옮기지만 B는 그냥 반환합니다. young GC가 끝났을 때 **C는 실제로는 살아 있지만 죽었다고 판단**됩니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "A · C",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "removed",
            "items": []
          },
          "rset": {
            "status": "removed",
            "items": []
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "B → C",
                "tone": "new"
              }
            ]
          },
          "mutator": {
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
          "to": "young",
          "kind": "data",
          "label": "A부터 탐색",
          "description": "GC root에서 출발한 탐색이 A를 survivor region으로 옮긴다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "A → survivor",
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
          "from": "outOld",
          "to": "outOld",
          "kind": "control",
          "label": "B",
          "description": "young GC는 old 객체인 B를 스캔하지 않고 그냥 반환한다",
          "apply": {
            "nodes": {
              "outOld": {
                "items": [
                  {
                    "id": "outOld-b",
                    "label": "B",
                    "tone": "default"
                  },
                  {
                    "id": "outOld-n",
                    "label": "old라 스캔 안 함",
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
          "from": "young",
          "to": "young",
          "kind": "error",
          "label": "C 죽음 판단",
          "description": "C는 실제로는 살아 있지만 young GC가 끝나면 죽었다고 판단된다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "C 죽음 판단",
                    "tone": "expired"
                  },
                  {
                    "id": "young-n",
                    "label": "실제론 살아 있음",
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
      "title": "young gen remembered set이 GC root처럼 쓰인다",
      "detail": [
        "remembered set은 old 객체가 young 객체를 참조하는 경우를 별도로 관리합니다. 여기에는 young 객체를 참조하는 old 객체, 예시에서는 B가 기록됩니다.",
        "young GC 때 remembered set은 **GC root와 같은 역할**을 합니다. B를 스캔하면 C가 살아 있다는 것이 확인되어 A와 함께 survivor region으로 옮겨집니다. young generation(eden regions + survivor regions)은 하나의 통합된 remembered set을 가집니다."
      ],
      "note": "Serial GC의 remembered set(minor GC root)과 같은 역할입니다.",
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "A · C",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "removed",
            "items": []
          },
          "rset": {
            "status": "active",
            "items": [
              {
                "id": "rset-b",
                "label": "young gen rset",
                "tone": "default"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "B → C",
                "tone": "new"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "outOld",
          "to": "rset",
          "kind": "data",
          "label": "B 기록",
          "description": "young 객체 C를 참조하는 old 객체 B가 young gen remembered set에 기록된다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "B",
                    "tone": "new"
                  },
                  {
                    "id": "rset-n",
                    "label": "young gen rset",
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
          "from": "root",
          "to": "young",
          "kind": "control",
          "label": "A부터",
          "description": "GC가 GC root에서 A를 출발점으로 탐색한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "rset",
          "to": "young",
          "kind": "control",
          "label": "B부터 → C",
          "description": "GC가 remembered set의 B를 스캔해 C가 살아 있다는 것을 확인한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "young",
          "to": "young",
          "kind": "data",
          "label": "A · C → survivor",
          "description": "살아 있는 A와 C가 survivor region으로 옮겨진다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "A · C → survivor",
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
      "title": "mixed GC에서는 old → old 참조를 놓친다",
      "detail": [
        "mixed GC의 수집 대상은 young generation과 일부 선택된 old region들입니다. 예시에서는 young region(#2, #3)과 old region #4, #8이 수집 대상입니다.",
        "수집 대상 밖의 D는 스캔하지 않아 D → E → F → G 참조를 따라가지 못합니다. #8의 G는 수집 대상 밖의 old 객체 F만 참조받고 있어, **G는 살아 있지만 죽었다고 판단**됩니다."
      ],
      "note": "young gen remembered set은 old → young 참조만 다루기 때문에 이 경우에는 도움이 되지 않습니다.",
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#4 · #8",
                "tone": "new"
              },
              {
                "id": "csetOld-n",
                "label": "G는 #8",
                "tone": "default"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "young gen: B",
                "tone": "default"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#1 D·E · #7 F",
                "tone": "default"
              }
            ]
          },
          "mutator": {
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
          "to": "young",
          "kind": "control",
          "label": "A부터 탐색",
          "description": "GC가 GC root에서 A부터 탐색한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "rset",
          "to": "young",
          "kind": "control",
          "label": "B부터",
          "description": "GC가 young gen remembered set의 B부터 탐색한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "outOld",
          "to": "outOld",
          "kind": "control",
          "label": "D → E → F",
          "description": "수집 대상 밖의 D를 스캔하지 않아 D → E → F로 이어지는 참조를 따라가지 못한다",
          "apply": {
            "nodes": {
              "outOld": {
                "items": [
                  {
                    "id": "outOld-b",
                    "label": "D → E → F",
                    "tone": "default"
                  },
                  {
                    "id": "outOld-n",
                    "label": "대상 밖, 스캔 안 함",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "csetOld",
          "to": "csetOld",
          "kind": "error",
          "label": "G 죽음 판단",
          "description": "#8의 G는 수집 대상 밖의 F에게만 참조되어, 살아 있지만 죽었다고 판단된다",
          "apply": {
            "nodes": {
              "csetOld": {
                "items": [
                  {
                    "id": "csetOld-b",
                    "label": "G 죽음 판단",
                    "tone": "expired"
                  },
                  {
                    "id": "csetOld-n",
                    "label": "F만 G를 참조",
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
      "title": "old region마다 remembered set을 둔다",
      "detail": [
        "old region마다 **자신을 참조하는 외부의 old 객체들**을 저장하는 remembered set을 둡니다(Remembered Set for each old region).",
        "mixed GC 직전으로 돌려 보면 #8의 remembered set에는 F가 들어 있습니다. F를 출발점으로 삼으면 G에 닿을 수 있어 G를 놓치지 않습니다. #4를 포함한 다른 old region들도 각자 remembered set을 가집니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#4 · #8",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "active",
            "items": []
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 F → G",
                "tone": "new"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "mixed GC 직전",
          "from": "outOld",
          "to": "rset",
          "kind": "data",
          "label": "F 기록",
          "description": "#7의 F가 #8의 remembered set에 기록되어 있다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "rset of #8: F",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "mixed GC",
          "from": "rset",
          "to": "csetOld",
          "kind": "control",
          "label": "F부터 → G",
          "description": "GC가 #8의 remembered set에 있는 F를 출발점으로 삼아 G에 닿는다",
          "apply": {
            "nodes": {
              "csetOld": {
                "items": [
                  {
                    "id": "csetOld-b",
                    "label": "G 살아 있음",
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
      "title": "이번 수집 대상 region의 집합, collection set",
      "detail": [
        "이번 garbage collection의 대상이 되는 region들의 집합을 **collection set**이라고 합니다. young generation은 항상 수집 대상이라 collection set에 항상 포함됩니다.",
        "remembered set은 collection set을 참조하는 collection set 외부의 old 객체들을 커버합니다. mixed GC는 일부 old region들도 collection set에 넣으므로, 각 old region은 자신만의 remembered set을 가집니다."
      ],
      "note": "remembered set을 쓰지 않으면 collection set의 살아 있는 객체를 찾기 위해 heap 전체의 살아 있는 객체를 모두 방문해야 하고, 이 비용이 작지 않습니다.",
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "항상 포함",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "선택된 old",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "밖 → 안 참조",
                "tone": "new"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "CSet 밖",
                "tone": "default"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "rset",
          "to": "young",
          "kind": "control",
          "label": "출발점",
          "description": "remembered set이 young generation을 참조하는 collection set 밖 old 객체를 출발점으로 내준다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "rset",
          "to": "csetOld",
          "kind": "control",
          "label": "출발점",
          "description": "remembered set이 선택된 old region을 참조하는 collection set 밖 old 객체를 출발점으로 내준다"
        }
      ]
    },
    {
      "id": "s7",
      "title": "remembered set은 young 객체를 커버하지 않는다",
      "detail": [
        "young → young 참조나 young → old 참조는 young generation을 evacuation하는 과정에서 자연스럽게 발견됩니다. young generation은 항상 수집 대상이기 때문입니다.",
        "collection set 안에서 출발하는 참조는 evacuation하면서 따라가므로, remembered set에 기록할 것은 **collection set 밖의 old 객체에서 안으로 들어오는 참조**뿐입니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "CSet 안",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "CSet 안",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": []
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "CSet 밖",
                "tone": "default"
              }
            ]
          },
          "mutator": {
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
          "to": "young",
          "kind": "control",
          "label": "evacuation하며 따라감",
          "description": "young에서 출발하는 참조는 evacuation하면서 따라가므로 자연스럽게 발견된다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "CSet 안",
                    "tone": "new"
                  },
                  {
                    "id": "young-n",
                    "label": "evacuation 중 발견",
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
          "from": "outOld",
          "to": "rset",
          "kind": "data",
          "label": "밖 → 안만 기록",
          "description": "collection set 밖의 old 객체에서 안으로 들어오는 참조만 remembered set에 기록된다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "밖 → 안 참조",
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
      "title": "region마다 따로 두면 불필요한 항목과 중복이 생긴다",
      "detail": [
        "새 예시에서 region마다 remembered set을 두면 #0은 H, I, #1은 D, F, young gen remembered set은 I를 가집니다. 이 상태에서 young region(#2, #3)과 #0, #1을 collection set으로 하는 mixed GC가 발생합니다.",
        "H → B, D → E는 **같은 collection set 안의 참조**라 H와 D를 가지고 있을 필요가 없습니다. 또 I가 #0의 remembered set과 young gen remembered set에 **중복**으로 들어 있습니다."
      ],
      "note": "각 region의 remembered set이 만들어지는 시기는 mixed GC 시작 후가 아닙니다.",
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              },
              {
                "id": "young-n",
                "label": "young gen rset: I",
                "tone": "default"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "#0: H, I",
                "tone": "new"
              },
              {
                "id": "rset-n",
                "label": "#1: D, F",
                "tone": "new"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8",
                "tone": "default"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "csetOld",
          "to": "rset",
          "kind": "control",
          "label": "H · D 기록",
          "description": "같은 collection set 안의 참조 H → B, D → E 때문에 든 H와 D는 필요 없는 항목이다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "H · D 불필요",
                    "tone": "expired"
                  },
                  {
                    "id": "rset-n",
                    "label": "같은 CSet 안의 참조",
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
          "from": "rset",
          "to": "rset",
          "kind": "control",
          "label": "I 중복",
          "description": "I가 #0의 remembered set과 young gen remembered set에 중복으로 들어 있다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "I 중복",
                    "tone": "expired"
                  },
                  {
                    "id": "rset-n",
                    "label": "#0 · young gen 둘 다",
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
      "title": "같이 수집될 CSet candidate region을 묶는다",
      "detail": [
        "Remark 단계에서 **CSet candidate regions**(collection set 후보 region들)가 최초로 확정되고, 같이 collection 될 것 같은 region들끼리 그룹핑합니다.",
        "mixed GC들은 incremental하게 실행되고, 같은 그룹은 같은 mixed GC 때 처리됩니다. 그래서 같은 그룹은 **공통의 remembered set**을 가지고, 그룹 안의 참조(D → E, H → B, F → G)는 저장하지 않습니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "그룹마다 하나",
                "tone": "default"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": []
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "Remark",
          "from": "csetOld",
          "to": "csetOld",
          "kind": "control",
          "label": "#0 · #1 그룹",
          "description": "Remark 뒤 #0과 #1이 한 그룹으로 묶여, D → E와 H → B는 그룹 안의 참조가 된다",
          "apply": {
            "nodes": {
              "csetOld": {
                "items": [
                  {
                    "id": "csetOld-b",
                    "label": "#0 · #1 그룹",
                    "tone": "new"
                  },
                  {
                    "id": "csetOld-n",
                    "label": "D→E · H→B 그룹 안",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "Remark",
          "from": "outOld",
          "to": "outOld",
          "kind": "control",
          "label": "#7 · #8 그룹",
          "description": "#7과 #8도 한 그룹으로 묶여, F → G는 그룹 안의 참조가 된다",
          "apply": {
            "nodes": {
              "outOld": {
                "items": [
                  {
                    "id": "outOld-b",
                    "label": "#7 · #8 그룹",
                    "tone": "new"
                  },
                  {
                    "id": "outOld-n",
                    "label": "F → G는 그룹 안",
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
      "title": "Remark부터 Cleanup 사이에 그룹의 remembered set을 다시 만든다",
      "detail": [
        "Rebuild remembered set은 모든 old region을 방문하며 살아 있는 객체를 찾고, 그 참조가 CSet candidate regions의 다른 region(또는 그룹)을 가리키면 그쪽의 공유 remembered set에 기록합니다.",
        "예시에서는 #0, #1 그룹의 remembered set에 **F와 I**만 남고, #7, #8 그룹의 remembered set에는 **E**가 들어갑니다. 그룹 안의 참조 H → B, D → E, F → G는 기록되지 않습니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1 그룹",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "active",
            "items": [
              {
                "id": "rset-b",
                "label": "비어 있음",
                "tone": "default"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8 그룹",
                "tone": "new"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "Remark~Cleanup",
          "from": "outOld",
          "to": "rset",
          "kind": "data",
          "label": "F · I → #0·#1 그룹",
          "description": "Rebuild remembered set이 #7의 F와 I를 #0, #1 그룹의 remembered set에 기록한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "#0·#1: F, I",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "Remark~Cleanup",
          "from": "csetOld",
          "to": "rset",
          "kind": "data",
          "label": "E → #7·#8 그룹",
          "description": "Rebuild remembered set이 E를 #7, #8 그룹의 remembered set에 기록한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "#0·#1: F, I",
                    "tone": "committed"
                  },
                  {
                    "id": "rset-n",
                    "label": "#7·#8: E",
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
      "title": "old region의 remembered set은 늦게 만든다",
      "detail": [
        "old region의 remembered set은 늦게(lazily) 생성됩니다. CSet candidate regions가 최초 확정되는 Remark 때 만들고, 그 region(또는 그룹)에 대해서만 만듭니다. 굳이 미리 만들고 있을 필요가 없기 때문입니다.",
        "그 뒤 mutator thread가 참조를 바꾸거나 추가해도 **post-write barrier**를 통해 remembered set에 추가합니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1 그룹",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "#0·#1: F, I",
                "tone": "committed"
              },
              {
                "id": "rset-n",
                "label": "#7·#8: E",
                "tone": "committed"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8 그룹",
                "tone": "new"
              }
            ]
          },
          "mutator": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "mutator",
          "to": "mutator",
          "kind": "control",
          "label": "참조 변경·추가",
          "description": "mutator thread가 참조를 바꾸거나 새로 추가한다",
          "apply": {
            "nodes": {
              "mutator": {
                "items": [
                  {
                    "id": "mutator-b",
                    "label": "참조 변경·추가",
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
          "from": "mutator",
          "to": "rset",
          "kind": "data",
          "label": "post-write barrier",
          "description": "post-write barrier가 바뀐 참조를 remembered set에 추가한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "참조 추가",
                    "tone": "committed"
                  },
                  {
                    "id": "rset-n",
                    "label": "후보 region만",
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
      "title": "그래도 I는 두 곳에 남는다",
      "detail": [
        "그룹으로 묶고 다시 만들어도 중복은 남습니다.",
        "예시에서는 **I가 young gen remembered set과 #0, #1 그룹의 remembered set 양쪽**에 들어 있습니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              },
              {
                "id": "young-n",
                "label": "young gen rset: I",
                "tone": "default"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1 그룹",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "#0·#1: F, I",
                "tone": "new"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8 그룹",
                "tone": "new"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "rset",
          "to": "rset",
          "kind": "control",
          "label": "#0·#1: F, I",
          "description": "I가 young gen remembered set과 #0, #1 그룹의 remembered set 양쪽에 남아 있다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "#0·#1: F, I",
                    "tone": "warn"
                  },
                  {
                    "id": "rset-n",
                    "label": "I: young gen에도",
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
      "title": "mixed GC를 시작할 때 remembered set을 하나로 합친다",
      "detail": [
        "mixed GC를 할 때 collection set의 모든 remembered set을 하나로 합칩니다(**Merge Heap Roots**). 이 과정에서 중복을 많이 제거할 수 있습니다.",
        "young gen remembered set의 I와 #0, #1 그룹의 F, I를 합치면 merged remembered set은 **F, I 두 개**가 됩니다."
      ],
      "note": "#7, #8 그룹의 remembered set(E)은 이번 collection set의 것이 아니라서 합치지 않습니다.",
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              },
              {
                "id": "young-n",
                "label": "young gen rset: I",
                "tone": "default"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1 그룹",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "active",
            "items": [
              {
                "id": "rset-b",
                "label": "#0·#1: F, I",
                "tone": "new"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8 그룹",
                "tone": "default"
              }
            ]
          },
          "mutator": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "mixed GC 시작",
          "from": "young",
          "to": "rset",
          "kind": "data",
          "label": "young gen rset의 I",
          "description": "Merge Heap Roots가 young gen remembered set의 I와 #0, #1 그룹의 F, I를 하나로 합친다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "merged: F, I",
                    "tone": "committed"
                  },
                  {
                    "id": "rset-n",
                    "label": "중복된 I는 하나로",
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
      "title": "GC root와 merged remembered set에서 출발해 옮긴다",
      "detail": [
        "mixed GC는 GC root와 merged remembered set을 출발점으로 collection set의 살아 있는 객체를 옮깁니다. A, C, L은 새 survivor region으로, B, D, E, H는 새 old region으로 옮겨지고, #0, #1과 기존 young region은 비워집니다.",
        "강의 그림에서는 mixed GC가 끝난 뒤 #7, #8 그룹의 remembered set에 E가 두 개 표시되어 있습니다. 옮겨진 E가 여전히 #7, #8 그룹의 객체를 참조해서, 옮겨진 위치가 한 번 더 기록된 것으로 보입니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": [
              {
                "id": "young-b",
                "label": "#2 · #3",
                "tone": "new"
              }
            ]
          },
          "csetOld": {
            "status": "idle",
            "items": [
              {
                "id": "csetOld-b",
                "label": "#0 · #1 그룹",
                "tone": "new"
              }
            ]
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "merged: F, I",
                "tone": "committed"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": [
              {
                "id": "outOld-b",
                "label": "#7 · #8 그룹",
                "tone": "default"
              }
            ]
          },
          "mutator": {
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
          "to": "young",
          "kind": "control",
          "label": "GC root에서",
          "description": "mixed GC가 GC root에서 탐색을 시작한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "rset",
          "to": "young",
          "kind": "control",
          "label": "I부터",
          "description": "mixed GC가 merged remembered set의 I를 출발점으로 young region을 탐색한다"
        },
        {
          "id": "e3",
          "time": "1",
          "from": "rset",
          "to": "csetOld",
          "kind": "control",
          "label": "F · I부터",
          "description": "mixed GC가 merged remembered set의 F, I를 출발점으로 #0, #1을 탐색한다"
        },
        {
          "id": "e4",
          "time": "2",
          "from": "young",
          "to": "young",
          "kind": "data",
          "label": "비워짐",
          "description": "A, C, L이 새 survivor region으로 옮겨지고 기존 young region은 비워진다",
          "apply": {
            "nodes": {
              "young": {
                "items": [
                  {
                    "id": "young-b",
                    "label": "비워짐",
                    "tone": "default"
                  },
                  {
                    "id": "young-n",
                    "label": "A·C·L → survivor",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "2",
          "from": "csetOld",
          "to": "csetOld",
          "kind": "data",
          "label": "비워짐",
          "description": "B, D, E, H가 새 old region으로 옮겨지고 #0, #1은 비워진다",
          "apply": {
            "nodes": {
              "csetOld": {
                "items": [
                  {
                    "id": "csetOld-b",
                    "label": "비워짐",
                    "tone": "default"
                  },
                  {
                    "id": "csetOld-n",
                    "label": "B·D·E·H → 새 old",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "mixed GC 뒤",
          "from": "outOld",
          "to": "outOld",
          "kind": "control",
          "label": "rset: E 두 개",
          "description": "강의 그림에서는 mixed GC가 끝난 뒤 #7, #8 그룹의 remembered set에 E가 두 개 표시된다",
          "apply": {
            "nodes": {
              "outOld": {
                "items": [
                  {
                    "id": "outOld-b",
                    "label": "rset: E 두 개",
                    "tone": "warn"
                  },
                  {
                    "id": "outOld-n",
                    "label": "강의 그림 기준",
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
      "title": "강의에서 다루지 못한 card table과 refinement",
      "detail": [
        "강의에서는 시간 관계상 **Card table**, refinement buffer와 refinement thread, post-write barrier를 다루지 못했습니다. remembered set에 저장되는 것은 객체의 주소가 아닙니다.",
        "Oracle 문서에는 G1이 remembered set 항목을 card라는 heap의 작은 논리 구역(기본 512 byte)으로 표현한다고 적혀 있습니다."
      ],
      "enter": {
        "nodes": {
          "root": {
            "status": "idle",
            "items": []
          },
          "young": {
            "status": "idle",
            "items": []
          },
          "csetOld": {
            "status": "idle",
            "items": []
          },
          "rset": {
            "status": "idle",
            "items": [
              {
                "id": "rset-b",
                "label": "card 단위",
                "tone": "new"
              },
              {
                "id": "rset-n",
                "label": "기본 512 byte",
                "tone": "default"
              }
            ]
          },
          "outOld": {
            "status": "idle",
            "items": []
          },
          "mutator": {
            "status": "idle",
            "items": [
              {
                "id": "mutator-b",
                "label": "post-write barrier",
                "tone": "default"
              },
              {
                "id": "mutator-n",
                "label": "강의에서 생략",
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
          "from": "mutator",
          "to": "rset",
          "kind": "data",
          "label": "참조 변경·추가",
          "description": "mutator의 참조 변경은 post-write barrier를 거쳐 remembered set에 추가되지만, 강의에서 자세히 다루지 못했다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "rset",
          "to": "rset",
          "kind": "control",
          "label": "card 단위",
          "description": "Oracle 문서에 따르면 G1은 remembered set 항목을 card라는 작은 논리 구역(기본 512 byte)으로 표현한다",
          "apply": {
            "nodes": {
              "rset": {
                "items": [
                  {
                    "id": "rset-b",
                    "label": "card 단위",
                    "tone": "new"
                  },
                  {
                    "id": "rset-n",
                    "label": "refinement 생략",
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
      "young GC는 old 객체를 스캔하지 않으므로, young gen remembered set에 기록된 old 객체를 GC root처럼 출발점으로 씁니다.",
      "mixed GC에서 수집 대상 old region의 객체를 놓치지 않도록 old region마다 자신을 참조하는 외부 old 객체를 담은 remembered set을 둡니다.",
      "remembered set이 기록할 것은 collection set 밖의 old 객체에서 안으로 들어오는 참조뿐이고, young 객체는 커버하지 않습니다.",
      "같이 collection 될 것 같은 CSet candidate region은 그룹으로 묶여 하나의 remembered set을 공유합니다.",
      "old region의 remembered set은 Remark부터 Cleanup 사이에 후보 region에 한해 늦게 만들고(Rebuild Remembered Set), 이후 바뀐 참조는 post-write barrier로 추가합니다.",
      "mixed GC를 시작할 때 collection set의 remembered set들을 하나로 합쳐(Merge Heap Roots) 중복을 줄입니다."
    ]
  }
}

export default lesson
