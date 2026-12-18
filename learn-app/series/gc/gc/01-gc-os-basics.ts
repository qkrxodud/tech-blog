// 1장 GC를 이해하기 위한 OS 기초: 프로세스와 스레드 — 사실은 content/gc-os-basics/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-os-basics",
  "category": "gc",
  "order": 1,
  "title": "GC를 이해하기 위한 OS 기초: 프로세스와 스레드",
  "subtitle": "CPU가 명령어를 실행하는 방식부터 가상 메모리와 page fault, 프로세스와 스레드의 차이까지 GC 공부에 필요한 OS 기초를 따라갑니다.",
  "section": "JVM과 GC의 기초",
  "nodes": [
    {
      "id": "prog",
      "label": "프로그램",
      "kind": "code",
      "x": 120,
      "y": 129,
      "sublabel": "명령어의 집합"
    },
    {
      "id": "os",
      "label": "OS 커널",
      "kind": "os",
      "x": 500,
      "y": 129,
      "sublabel": "system call"
    },
    {
      "id": "procb",
      "label": "다른 프로세스",
      "kind": "code",
      "x": 880,
      "y": 129,
      "sublabel": "자기 주소 공간"
    },
    {
      "id": "cpu",
      "label": "CPU",
      "kind": "cpu",
      "x": 120,
      "y": 321,
      "sublabel": "IR·레지스터·MMU"
    },
    {
      "id": "ram",
      "label": "RAM",
      "kind": "memory",
      "x": 500,
      "y": 321,
      "sublabel": "프레임 단위"
    },
    {
      "id": "disk",
      "label": "보조 기억장치",
      "kind": "memory",
      "x": 880,
      "y": 321,
      "sublabel": "실행 파일·swap space"
    },
    {
      "id": "ptable",
      "label": "페이지 테이블",
      "kind": "memory",
      "x": 310,
      "y": 493,
      "sublabel": "페이지 → 프레임"
    },
    {
      "id": "threads",
      "label": "스레드 A·B",
      "kind": "thread",
      "x": 720,
      "y": 493,
      "sublabel": "stack만 따로"
    }
  ],
  "edges": [
    {
      "id": "prog-os",
      "from": "prog",
      "to": "os"
    },
    {
      "id": "procb-os",
      "from": "procb",
      "to": "os"
    },
    {
      "id": "prog-cpu",
      "from": "prog",
      "to": "cpu"
    },
    {
      "id": "cpu-os",
      "from": "cpu",
      "to": "os"
    },
    {
      "id": "cpu-ram",
      "from": "cpu",
      "to": "ram"
    },
    {
      "id": "os-ram",
      "from": "os",
      "to": "ram"
    },
    {
      "id": "ram-disk",
      "from": "ram",
      "to": "disk"
    },
    {
      "id": "os-disk",
      "from": "os",
      "to": "disk"
    },
    {
      "id": "cpu-ptable",
      "from": "cpu",
      "to": "ptable"
    },
    {
      "id": "ptable-ram",
      "from": "ptable",
      "to": "ram"
    },
    {
      "id": "threads-ram",
      "from": "threads",
      "to": "ram"
    },
    {
      "id": "prog-ram",
      "from": "prog",
      "to": "ram",
      "hidden": true,
      "dashed": true
    }
  ],
  "intro": {
    "problem": "JVM도 OS 위에서 동작하는 하나의 프로세스라서, OS가 프로그램을 어떻게 실행하고 메모리를 나눠 주는지 모르면 JVM heap과 GC 스레드가 실제로 어떻게 움직이는지 이해하기 어렵습니다.",
    "why": [
      "OS는 프로그램과 하드웨어 사이에서 컴퓨터를 쉽고 효율적이고 안전하게 중재합니다. 프로그램은 OS가 제공하는 API로 요청하고, 실제 하드웨어 제어는 OS의 커널이 맡습니다.",
      "RAM은 유한하므로 OS는 virtual memory로 필요한 페이지만 RAM에 올립니다. 프로세스마다 독립된 가상 주소 공간을 주고, 접근하려는 페이지가 RAM에 없으면 page fault 때 올립니다.",
      "CPU에서 실제로 명령어를 실행하는 단위는 스레드입니다. 같은 프로세스의 스레드는 주소 공간을 공유하고 stack만 따로 가지므로, 스레드 간 전환이 프로세스 간 전환보다 빠릅니다."
    ],
    "goals": [
      "`LOAD`·`ADD`·`store`가 레지스터와 RAM 사이를 오가는 흐름",
      "MMU가 페이지 테이블로 주소를 바꾸고 page fault를 처리하는 순서",
      "RAM이 꽉 찼을 때 페이지를 버리거나 swap space에 쓰는 갈래",
      "스레드 간 전환과 프로세스 간 전환의 비용 차이"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "프로그램이 RAM에 올라와 실행되면 프로세스가 된다",
      "detail": [
        "프로그램은 명령어와 명령어가 가리키는 대상들의 집합이고, 프로세스는 프로그램이 RAM에 올라와서 실행되고 있는 상태입니다.",
        "디스크에 저장된 실행 파일은 그 자체로는 프로그램일 뿐이고, 이것이 RAM에 올라와 CPU가 명령어를 하나씩 실행하기 시작하면 프로세스가 됩니다. JVM도 결국 OS 위에서 동작하는 하나의 프로세스입니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": [
              {
                "id": "disk-b",
                "label": "실행 파일",
                "tone": "new"
              }
            ]
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "disk",
          "to": "ram",
          "kind": "data",
          "label": "실행 파일을 RAM에 올림",
          "description": "실행 파일이 보조 기억장치에서 RAM에 올라온다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "명령어",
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
          "from": "ram",
          "to": "cpu",
          "kind": "data",
          "label": "명령어를 하나씩 읽음",
          "description": "CPU가 RAM의 명령어를 하나씩 실행하면서 프로그램이 프로세스가 된다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "실행 중",
                    "tone": "committed"
                  }
                ]
              },
              "prog": {
                "items": [
                  {
                    "id": "prog-b",
                    "label": "프로세스",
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
      "title": "a = b + c는 레지스터에서 계산되고 store에서 RAM에 쓰인다",
      "detail": [
        "`a = b + c`를 계산할 때는 IR(instruction register)로 명령어를 읽고, RAM의 값을 레지스터에 복사해 계산한 뒤 결과를 RAM에 다시 씁니다. b가 1, c가 100이면 `LOAD R1 from b`, `LOAD R2 from c`로 두 값을 R1·R2에 복사하고, `ADD R3, R1, R2`로 레지스터끼리 더합니다.",
        "마지막 `store R3 to a`에서야 RAM의 a가 **101**로 바뀝니다. 명령어 자체도 RAM에 올라와 있어야 CPU가 IR로 가져올 수 있다는 점이 뒤에 나오는 가상 메모리와 이어집니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": [
              {
                "id": "ram-b",
                "label": "b=1, c=100",
                "tone": "new"
              }
            ]
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ram",
          "to": "cpu",
          "kind": "data",
          "label": "LOAD R1 from b",
          "description": "RAM의 b 값 1을 레지스터 R1에 복사한다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "R1=1",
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
          "from": "ram",
          "to": "cpu",
          "kind": "data",
          "label": "LOAD R2 from c",
          "description": "RAM의 c 값 100을 레지스터 R2에 복사한다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "R2=100",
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
          "from": "cpu",
          "to": "cpu",
          "kind": "control",
          "label": "R3=101",
          "description": "CPU 안에서 R1과 R2를 더해 R3에 저장한다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "R3=101",
                    "tone": "committed"
                  },
                  {
                    "id": "cpu-n",
                    "label": "ADD R3, R1, R2",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "cpu",
          "to": "ram",
          "kind": "data",
          "label": "store R3 to a",
          "description": "R3의 값을 RAM의 a 위치에 써서 a가 101이 된다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "a=101",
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
      "title": "프로그램이 하드웨어를 직접 쓰면 시스템 전체가 위험하다",
      "detail": [
        "프로그램이 하드웨어를 직접 사용하려고 하면 사용자의 프로그램에 따라 시스템 전체에 문제가 생길 수 있고, 여러 프로세스를 실행할 때 자원 관리와 분배도 잘해야 합니다.",
        "그래서 컴퓨터를 쉽고 효율적이고 안전하게 중재할 존재가 필요한데, 이것이 OS입니다. 프로그램은 OS가 제공하는 API로 요청하고, 실제 하드웨어 제어는 OS의 커널이 맡습니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "prog",
          "to": "ram",
          "kind": "error",
          "label": "하드웨어를 직접 사용",
          "description": "프로그램이 하드웨어를 직접 쓰려는 길은 막혀야 한다",
          "apply": {
            "nodes": {
              "prog": {
                "items": [
                  {
                    "id": "prog-b",
                    "label": "직접 접근 막힘",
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
          "from": "prog",
          "to": "os",
          "kind": "request",
          "label": "OS API로 요청",
          "description": "프로그램이 OS가 제공하는 API로 요청한다",
          "apply": {
            "nodes": {
              "prog": {
                "items": []
              },
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "중재",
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
          "from": "os",
          "to": "ram",
          "kind": "control",
          "label": "커널이 하드웨어 제어",
          "description": "커널이 실제 하드웨어를 제어한다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "커널이 다룸",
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
      "title": "OS는 쉽게, 효율적, 안전하게 컴퓨터를 쓰게 한다",
      "detail": [
        "**쉽게**는 하드웨어를 추상화한 system call과, system call을 wrapping한 OS standard library입니다. **효율적**은 time sharing 방식으로 CPU를 나누는 process/thread scheduling과, 필요한 페이지만 RAM에 올리는 virtual memory입니다.",
        "**안전**은 크리티컬한 instruction set을 커널만 쓰게 하는 system call, 독립된 가상의 주소 공간으로 RAM에 직접 접근하지 못하게 하는 virtual memory, 레이스 컨디션을 막는 synchronization입니다. virtual memory는 효율과 안전 두 곳에 모두 나옵니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "os",
          "to": "os",
          "kind": "control",
          "label": "쉽게",
          "description": "system call과 standard library로 하드웨어를 쉽게 쓰게 한다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "쉽게",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "system call",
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
          "from": "os",
          "to": "cpu",
          "kind": "control",
          "label": "scheduling (time sharing)",
          "description": "OS가 time sharing 방식으로 CPU를 나눠 준다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "효율적",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "scheduling",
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
          "from": "os",
          "to": "os",
          "kind": "control",
          "label": "안전",
          "description": "system call·virtual memory·synchronization으로 안전하게 지킨다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "안전",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "synchronization",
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
      "title": "RAM은 유한한데 프로그램은 크고 많다",
      "detail": [
        "RAM은 유한한 자원인데 프로그램은 다양하고 점점 커집니다. 프로그램 하나가 RAM보다 큰 경우도 있고, 동시에 여러 프로그램을 올리려고 하면 RAM의 용량이 부족해지기도 합니다.",
        "또 프로그램의 일부분은 잘 사용하지 않는 기능이나 로직인데도 RAM을 차지하고 있습니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "disk",
          "to": "ram",
          "kind": "error",
          "label": "RAM보다 큰 프로그램",
          "description": "RAM보다 큰 프로그램은 통째로 올릴 수 없다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "부족",
                    "tone": "expired"
                  },
                  {
                    "id": "ram-n",
                    "label": "통째로 올릴 수 없음",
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
      "title": "여유가 있어도 조각나 있으면 올릴 수 없다",
      "detail": [
        "external fragmentation은 프로그램을 RAM의 연속된 공간에 통째로 올릴 때 생깁니다. 프로그램이 올라가고 내려가기를 반복하면 빈 공간이 여기저기 조각으로 남습니다.",
        "조각들의 합은 충분해도 하나하나가 작으면 새 프로그램이 들어갈 자리가 없습니다. RAM에 여유가 있는데도 쓰지 못하는 것입니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": [
              {
                "id": "ram-b",
                "label": "빈 조각 여럿",
                "tone": "warn"
              }
            ]
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "disk",
          "to": "ram",
          "kind": "error",
          "label": "연속된 자리가 없음",
          "description": "빈 조각의 합은 충분해도 연속된 자리가 없어 올리지 못한다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "빈 조각 여럿",
                    "tone": "expired"
                  },
                  {
                    "id": "ram-n",
                    "label": "외부 단편화",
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
      "id": "s7",
      "title": "지금 쓰는 부분만 올려도 대부분 RAM 안에서 처리된다",
      "detail": [
        "프로그램 전체를 RAM에 올리지 않아도 실행되는 이유는 locality(지역성) 때문입니다. 프로그램은 일정 시간 동안 일부 영역에 집중해서 접근합니다.",
        "Spatial Locality는 특정 위치에 접근하면 그 근처도 곧 접근될 가능성이 높다는 원리이고(배열을 순서대로 접근), Temporal Locality는 최근에 접근한 데이터가 곧 다시 접근될 가능성이 높다는 원리입니다(반복문 안의 `sum`). 이 특성을 이용해 유한한 RAM 문제를 풀려고 나온 것이 Virtual Memory입니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "removed",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "ram",
          "kind": "control",
          "label": "array[i] 근처를 차례로",
          "description": "배열을 차례로 접근하면 근처 메모리도 곧 쓰인다(Spatial Locality)",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "Spatial",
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
          "from": "cpu",
          "to": "ram",
          "kind": "control",
          "label": "sum을 반복해서",
          "description": "반복문의 sum처럼 최근에 쓴 데이터를 다시 쓴다(Temporal Locality)",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "Temporal",
                    "tone": "new"
                  },
                  {
                    "id": "ram-n",
                    "label": "일부 영역에 집중",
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
      "title": "MMU가 페이지 테이블로 가상 주소를 RAM 주소로 바꾼다",
      "detail": [
        "프로세스는 자신만의 가상 주소 공간을 가지고, 이 공간은 kernel, stack, heap, data, code 같은 영역으로 나뉘어 일정한 크기의 페이지 단위로 관리됩니다. RAM도 같은 크기의 프레임 단위로 나뉘고, 어떤 페이지가 어느 프레임에 있는지는 페이지 테이블에 기록됩니다.",
        "CPU 안의 MMU가 페이지 테이블을 보고 가상 주소를 RAM의 실제 주소로 바꿉니다. 페이지 단위로 흩어진 프레임에 올릴 수 있으므로 external fragmentation 문제도 피할 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "active",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "ptable",
          "kind": "control",
          "label": "code 페이지 2번 주소",
          "description": "CPU의 MMU가 페이지 테이블에서 code 영역의 페이지 2번을 찾는다",
          "apply": {
            "nodes": {
              "ptable": {
                "items": [
                  {
                    "id": "ptable-b",
                    "label": "2번 → 프레임",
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
          "from": "ptable",
          "to": "ram",
          "kind": "control",
          "label": "실제 주소로 바꿈",
          "description": "가상 주소를 RAM 프레임의 실제 주소로 바꾼다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "프레임",
                    "tone": "committed"
                  },
                  {
                    "id": "ram-n",
                    "label": "흩어져도 됨",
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
      "title": "필요한 순간에 페이지를 올린다: page fault",
      "detail": [
        "demand paging은 코드나 데이터가 실제로 필요한 순간에 해당 페이지를 RAM에 올리는 방식입니다. CPU가 페이지 2번에 접근했는데 페이지 테이블에 연결된 프레임이 없으면 page fault가 나고, 제어가 OS 커널로 넘어갑니다.",
        "OS가 보조 기억장치의 실행 파일에서 페이지를 읽어 빈 프레임에 올리고, 페이지 테이블의 2번에 그 프레임 주소를 기록합니다. CPU는 같은 명령어를 다시 실행하고 이번에는 RAM의 데이터를 읽습니다."
      ],
      "note": "page fault는 오류가 아니라 필요한 페이지를 올리는 정상적인 과정입니다. 다만 디스크를 읽어야 해서 RAM에서 바로 읽는 것보다 훨씬 느리고, 너무 자주 일어나면 성능이 떨어집니다.",
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": [
              {
                "id": "ptable-b",
                "label": "2번 비어 있음",
                "tone": "warn"
              }
            ]
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "ptable",
          "kind": "error",
          "label": "페이지 2번 접근",
          "description": "CPU가 페이지 2번에 접근하지만 연결된 프레임이 없다",
          "apply": {
            "nodes": {
              "ptable": {
                "items": [
                  {
                    "id": "ptable-b",
                    "label": "프레임 없음",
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
          "from": "cpu",
          "to": "os",
          "kind": "control",
          "label": "page fault",
          "description": "page fault가 나고 제어가 OS 커널로 넘어간다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "처리 중",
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
          "from": "disk",
          "to": "ram",
          "kind": "data",
          "label": "페이지를 빈 프레임에",
          "description": "OS가 실행 파일에서 페이지를 읽어 RAM의 빈 프레임에 올린다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "페이지 2번",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "ptable",
          "to": "ptable",
          "kind": "control",
          "label": "2번 → 프레임",
          "description": "OS가 페이지 테이블의 2번에 그 프레임 주소를 기록한다",
          "apply": {
            "nodes": {
              "ptable": {
                "items": [
                  {
                    "id": "ptable-b",
                    "label": "2번 → 프레임",
                    "tone": "committed"
                  },
                  {
                    "id": "ptable-n",
                    "label": "OS가 주소를 기록",
                    "tone": "default"
                  }
                ]
              },
              "os": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "cpu",
          "to": "ptable",
          "kind": "request",
          "label": "같은 명령어 다시 실행",
          "description": "CPU가 같은 명령어를 다시 실행한다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "ptable",
          "to": "ram",
          "kind": "data",
          "label": "RAM에서 읽음",
          "description": "이번에는 RAM의 데이터를 읽어 IR에 올린다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "IR에 올림",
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
      "title": "빈 프레임이 없으면 페이지를 골라 내보낸다",
      "detail": [
        "빈 프레임이 없으면 페이지 교체 알고리즘으로 내보낼 페이지를 고르고, 종류에 따라 처리합니다. 실행 파일의 code처럼 원본이 디스크에 있고 바뀌지 않은 페이지는 **버립니다**. heap이나 stack처럼 파일에 원본이 없는 데이터는 **swap space**에 써 둡니다.",
        "파일에서 읽어 왔지만 RAM에 있는 동안 수정된 페이지는 원래 파일에 다시 써 주는 **write-back**을 한 뒤 프레임을 비웁니다."
      ],
      "note": "swap space는 하드디스크에 있어 RAM, CPU보다 현저하게 느립니다. swap space 작업이 많다는 것은 RAM이 꽉 차 부하가 생기고 있다는 뜻이라 모니터링 대상이 됩니다.",
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": [
              {
                "id": "ram-b",
                "label": "꽉 참",
                "tone": "warn"
              }
            ]
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": []
          },
          "threads": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ram",
          "to": "ram",
          "kind": "control",
          "label": "code 페이지 버림",
          "description": "원본이 디스크에 있고 바뀌지 않은 code 페이지는 버린다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "code 페이지 버림",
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
          "from": "ram",
          "to": "disk",
          "kind": "data",
          "label": "heap·stack → swap space",
          "description": "heap·stack처럼 원본이 없는 데이터는 swap space에 쓴다",
          "apply": {
            "nodes": {
              "disk": {
                "items": [
                  {
                    "id": "disk-b",
                    "label": "swap space",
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
          "from": "ram",
          "to": "disk",
          "kind": "data",
          "label": "수정된 페이지 write-back",
          "description": "수정된 페이지는 원래 파일에 write-back한 뒤 프레임을 비운다",
          "apply": {
            "nodes": {
              "disk": {
                "items": [
                  {
                    "id": "disk-b",
                    "label": "원래 파일에 씀",
                    "tone": "new"
                  }
                ]
              },
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "빈 프레임",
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
      "title": "같은 프로세스의 스레드는 주소 공간을 공유한다",
      "detail": [
        "CPU에서 실행되는 가장 기본 단위는 스레드입니다. 프로세스는 가상 주소 공간 같은 자원을 가지는 단위이고, 그 안에서 실제로 CPU에 올라가 명령어를 실행하는 것은 스레드입니다.",
        "같은 프로세스의 스레드는 heap, data, code 영역을 함께 쓰고, 함수 호출 정보와 지역 변수를 담는 stack만 따로 가집니다. 그래서 스레드가 추가되면 stack 영역만 더 확보하면 됩니다. 두 스레드가 heap을 함께 쓰므로 synchronization이 필요해집니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "removed",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": []
          },
          "threads": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "cpu",
          "kind": "control",
          "label": "2코어",
          "description": "2코어 CPU에서 같은 프로세스의 스레드 두 개가 동시에 실행된다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "2코어",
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
          "from": "threads",
          "to": "ram",
          "kind": "control",
          "label": "heap·data·code 공유",
          "description": "두 스레드가 heap·data·code를 함께 쓰고 stack만 따로 가진다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "같은 heap",
                    "tone": "warn"
                  },
                  {
                    "id": "ram-n",
                    "label": "동기화 필요",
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
      "title": "프로세스 간 전환은 페이지 테이블까지 바꿔야 한다",
      "detail": [
        "CPU 코어 하나는 한 번에 하나의 스레드만 실행하므로, OS는 time sharing 방식으로 실행할 스레드를 계속 바꿉니다. 실행하던 상태를 저장하고 다음 상태를 불러오는 것이 컨텍스트 스위칭입니다.",
        "같은 프로세스의 스레드끼리는 PC, SP 같은 레지스터 값만 저장·복원하고, 페이지 테이블이 그대로라 TLB와 CPU 캐시도 계속 쓸 수 있습니다. 프로세스가 다르면 MMU가 참조할 페이지 테이블까지 바꿔야 하고, TLB와 캐시가 새 프로세스 기준으로 다시 채워질 때까지 느려집니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "idle",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": []
          },
          "threads": {
            "status": "idle",
            "items": [
              {
                "id": "threads-b",
                "label": "스레드 간 전환",
                "tone": "committed"
              }
            ]
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cpu",
          "to": "cpu",
          "kind": "control",
          "label": "PC·SP만 저장·복원",
          "description": "스레드 간 전환은 PC·SP 같은 레지스터 값만 저장·복원한다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "PC·SP만 저장·복원",
                    "tone": "committed"
                  },
                  {
                    "id": "cpu-n",
                    "label": "TLB·캐시 그대로",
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
          "from": "procb",
          "to": "os",
          "kind": "control",
          "label": "프로세스 간 전환",
          "description": "OS가 다른 프로세스로 실행을 바꾼다",
          "apply": {
            "nodes": {
              "procb": {
                "items": [
                  {
                    "id": "procb-b",
                    "label": "다음 실행",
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
          "from": "ptable",
          "to": "ptable",
          "kind": "control",
          "label": "새 프로세스 것으로",
          "description": "MMU가 참조할 페이지 테이블을 새 프로세스 것으로 바꾼다",
          "apply": {
            "nodes": {
              "ptable": {
                "items": [
                  {
                    "id": "ptable-b",
                    "label": "새 프로세스 것으로",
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
          "from": "cpu",
          "to": "cpu",
          "kind": "error",
          "label": "TLB·캐시 다시 채움",
          "description": "TLB와 캐시가 새 프로세스 기준으로 다시 채워질 때까지 느려진다",
          "apply": {
            "nodes": {
              "cpu": {
                "items": [
                  {
                    "id": "cpu-b",
                    "label": "TLB·캐시 다시 채움",
                    "tone": "expired"
                  },
                  {
                    "id": "cpu-n",
                    "label": "전환 비용이 비쌈",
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
      "title": "여러 프로세스가 하나의 CPU와 RAM을 나눠 쓴다",
      "detail": [
        "프로세스마다 자기만의 가상 주소 공간과 페이지 테이블을 가지지만, CPU와 RAM은 하나입니다. CPU는 지금 실행 중인 프로세스의 페이지 테이블로 주소를 바꾸고, 각 프로세스의 페이지는 같은 RAM의 서로 다른 프레임에 올라갑니다.",
        "컴퓨터는 다양한 프로그램과 다양한 가상 메모리가 공유하는 CPU와 RAM을 쓰고 있는 것입니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "idle",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": []
          },
          "threads": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "prog",
          "to": "os",
          "kind": "control",
          "label": "프로세스 A",
          "description": "프로세스 A는 자기 페이지 테이블로 주소를 바꾼다",
          "apply": {
            "nodes": {
              "prog": {
                "items": [
                  {
                    "id": "prog-b",
                    "label": "자기 페이지 테이블",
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
          "from": "procb",
          "to": "os",
          "kind": "control",
          "label": "프로세스 B",
          "description": "프로세스 B도 자기 페이지 테이블을 가진다",
          "apply": {
            "nodes": {
              "procb": {
                "items": [
                  {
                    "id": "procb-b",
                    "label": "자기 페이지 테이블",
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
          "from": "os",
          "to": "ram",
          "kind": "data",
          "label": "서로 다른 프레임에",
          "description": "각 프로세스의 페이지가 같은 RAM의 서로 다른 프레임에 올라간다",
          "apply": {
            "nodes": {
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "A·B 프레임",
                    "tone": "committed"
                  },
                  {
                    "id": "ram-n",
                    "label": "RAM은 하나",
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
      "title": "JVM도 하나의 프로세스다",
      "detail": [
        "JVM도 하나의 프로세스입니다. JVM의 heap도 이 장에서 본 가상 주소 공간의 일부이고, 실제로는 페이지 단위로 RAM에 올라가며, GC 스레드도 OS가 스케줄링하는 스레드 중 하나입니다.",
        "이 동작 방식을 알아야 JVM을 좀 더 상세하고 폭넓게 이해할 수 있습니다. 다음 장에서는 이 위에서 JVM이 프로세스로 실행되고 클래스를 로딩하는 과정을 봅니다."
      ],
      "enter": {
        "nodes": {
          "prog": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "procb": {
            "status": "idle",
            "items": []
          },
          "cpu": {
            "status": "idle",
            "items": []
          },
          "ram": {
            "status": "idle",
            "items": []
          },
          "disk": {
            "status": "idle",
            "items": []
          },
          "ptable": {
            "status": "idle",
            "items": []
          },
          "threads": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "prog-ram": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "prog",
          "to": "prog",
          "kind": "control",
          "label": "JVM 프로세스",
          "description": "JVM도 OS 위의 프로세스 하나다",
          "apply": {
            "nodes": {
              "prog": {
                "items": [
                  {
                    "id": "prog-b",
                    "label": "JVM 프로세스",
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
          "from": "threads",
          "to": "ram",
          "kind": "control",
          "label": "JVM heap도 페이지 단위",
          "description": "JVM heap도 페이지 단위로 RAM에 올라가고, GC 스레드도 OS가 스케줄링한다",
          "apply": {
            "nodes": {
              "threads": {
                "items": [
                  {
                    "id": "threads-b",
                    "label": "GC 스레드도 스레드",
                    "tone": "new"
                  }
                ]
              },
              "ram": {
                "items": [
                  {
                    "id": "ram-b",
                    "label": "JVM heap",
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
      "프로세스는 프로그램이 RAM에 올라와 실행되고 있는 상태이고, CPU는 RAM의 값을 레지스터로 읽어 계산한 뒤 다시 RAM에 씁니다.",
      "OS는 system call, scheduling, virtual memory, synchronization으로 컴퓨터를 쉽고 효율적이고 안전하게 쓰게 합니다.",
      "virtual memory는 페이지 단위로 흩어진 프레임에 올려 RAM 부족과 external fragmentation 문제를 피하고, 없는 페이지는 page fault 때 올립니다.",
      "RAM이 꽉 차면 code 페이지는 버리고, heap·stack은 swap space에 쓰고, 수정된 페이지는 write-back합니다. swap space 작업이 많으면 모니터링 대상입니다.",
      "같은 프로세스의 스레드는 주소 공간을 공유해 전환이 빠르고, 프로세스 간 전환은 페이지 테이블과 TLB·캐시까지 바뀌어 비쌉니다.",
      "JVM도 하나의 프로세스이고, JVM heap은 가상 주소 공간의 일부, GC 스레드는 OS가 스케줄링하는 스레드입니다."
    ]
  }
}

export default lesson
