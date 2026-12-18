// 7장 GC 종류: Serial, Parallel, G1, ZGC와 CMS, Shenandoah — 사실은 content/gc-collector-types/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "gc-collector-types",
  "category": "gc",
  "order": 7,
  "title": "GC 종류: Serial, Parallel, G1, ZGC와 CMS, Shenandoah",
  "subtitle": "Oracle JDK 25에서 쓸 수 있는 collector 네 가지와 디폴트 선택 기준, CMS GC의 은퇴와 Shenandoah GC를 정리합니다.",
  "section": "세대별 GC와 컬렉터",
  "nodes": [
    {
      "id": "jvm",
      "label": "JVM 시작",
      "kind": "cpu",
      "x": 120,
      "y": 305,
      "sublabel": "CPU·메모리 확인"
    },
    {
      "id": "serial",
      "label": "Serial GC",
      "kind": "thread",
      "x": 360,
      "y": 118,
      "sublabel": "GC 스레드 하나"
    },
    {
      "id": "parallel",
      "label": "Parallel",
      "kind": "thread",
      "x": 600,
      "y": 118,
      "sublabel": "GC 스레드 여러 개"
    },
    {
      "id": "cms",
      "label": "CMS GC",
      "kind": "thread",
      "x": 840,
      "y": 118,
      "sublabel": "JDK 14에서 제거"
    },
    {
      "id": "app",
      "label": "앱 스레드",
      "kind": "thread",
      "x": 600,
      "y": 305,
      "sublabel": "애플리케이션 코드"
    },
    {
      "id": "heap",
      "label": "Heap",
      "kind": "memory",
      "x": 840,
      "y": 305,
      "sublabel": "free 영역"
    },
    {
      "id": "g1",
      "label": "G1 GC",
      "kind": "thread",
      "x": 360,
      "y": 493,
      "sublabel": "region"
    },
    {
      "id": "zgc",
      "label": "ZGC",
      "kind": "thread",
      "x": 600,
      "y": 493,
      "sublabel": "ultra-low latency"
    },
    {
      "id": "shen",
      "label": "셰넌도어",
      "kind": "thread",
      "x": 840,
      "y": 493,
      "sublabel": "Shenandoah GC"
    }
  ],
  "edges": [
    {
      "id": "jvm-serial",
      "from": "jvm",
      "to": "serial"
    },
    {
      "id": "jvm-g1",
      "from": "jvm",
      "to": "g1"
    },
    {
      "id": "serial-app",
      "from": "serial",
      "to": "app"
    },
    {
      "id": "parallel-app",
      "from": "parallel",
      "to": "app"
    },
    {
      "id": "g1-app",
      "from": "g1",
      "to": "app"
    },
    {
      "id": "zgc-app",
      "from": "zgc",
      "to": "app"
    },
    {
      "id": "app-heap",
      "from": "app",
      "to": "heap"
    },
    {
      "id": "cms-heap",
      "from": "cms",
      "to": "heap"
    },
    {
      "id": "shen-heap",
      "from": "shen",
      "to": "heap"
    }
  ],
  "intro": {
    "problem": "collector마다 GC 스레드 수와 STW 방식이 달라 throughput과 latency 중 무엇이 좋아지는지가 다릅니다. 옵션을 주지 않으면 JVM이 CPU와 메모리를 보고 디폴트 GC를 고르는데, 컨테이너에서는 그 기준이 컨테이너에 준 자원이 됩니다.",
    "why": [
      "Oracle JDK 25에서 쓸 수 있는 collector는 Serial GC, Parallel GC, G1 GC, ZGC 네 가지입니다. Parallel GC는 throughput을, ZGC는 latency를 가장 우선하고, G1 GC는 그 사이에서 균형을 잡습니다. Serial GC는 작은 환경을 위한 collector입니다.",
      "CMS GC는 최초의 concurrent collector였지만 compact 단계가 없어 단편화가 full GC로 이어졌고, G1 GC가 디폴트가 된 뒤 제거되었습니다."
    ],
    "goals": [
      "Serial GC와 Parallel GC가 앱을 멈추는 방식의 차이",
      "G1 GC와 ZGC가 작업을 앱과 동시에 하는 모습",
      "CPU 수와 메모리로 디폴트 GC가 정해지는 과정",
      "CMS GC의 단편화와 은퇴, Shenandoah GC"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "Oracle JDK 25에서 쓸 수 있는 collector는 네 가지다",
      "detail": [
        "Oracle JDK 25에서 쓸 수 있는 collector는 Serial GC, Parallel GC, G1 GC(Garbage-First GC), ZGC입니다.",
        "Parallel GC는 throughput을, ZGC는 latency를 가장 우선하고, G1 GC는 그 사이에서 균형을 잡습니다. Serial GC는 단일 코어나 작은 힙처럼 작은 환경을 위한 collector입니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": [
              {
                "id": "serial-b",
                "label": "작은 환경",
                "tone": "default"
              }
            ]
          },
          "parallel": {
            "status": "idle",
            "items": [
              {
                "id": "parallel-b",
                "label": "throughput 우선",
                "tone": "new"
              }
            ]
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": [
              {
                "id": "g1-b",
                "label": "균형",
                "tone": "new"
              }
            ]
          },
          "zgc": {
            "status": "idle",
            "items": [
              {
                "id": "zgc-b",
                "label": "latency 우선",
                "tone": "new"
              }
            ]
          },
          "shen": {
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
          "label": "애플리케이션",
          "description": "애플리케이션이 실행되는 동안 collector 네 가지 중 하나가 GC를 맡는다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "애플리케이션",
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
      "title": "Serial GC는 GC 스레드 하나로 수집한다",
      "detail": [
        "Serial GC는 GC가 single thread로 동작하는 generational GC입니다. single core 환경이거나 사용하는 메모리가 약 100MB 이하인 애플리케이션이라면 이점이 있습니다. GC는 CPU를 집중적으로 쓰는 작업이라, core가 하나라면 GC 스레드가 하나인 것이 확실히 유리합니다.",
        "수집하는 동안에는 애플리케이션이 멈춥니다(STW). 명시적으로 쓰려면 `-XX:+UseSerialGC`를 줍니다."
      ],
      "note": "Serial GC의 heap은 왼쪽부터 Young(Eden, Survivor 두 개, Virtual), Old(사용 영역, Virtual) 순서입니다. `-Xms`가 `-Xmx`보다 작을 때 처음부터 커밋되지 않은 공간을 Virtual로 표시하고, 각 세대는 필요에 따라 Virtual 영역까지 늘어날 수 있습니다.",
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "active",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "serial",
          "to": "app",
          "kind": "error",
          "label": "수집하는 동안 STW",
          "description": "Serial GC는 GC 스레드 하나가 수집을 끝낼 때까지 앱을 멈춘다",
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
      "id": "s3",
      "title": "Parallel GC는 같은 수집을 여러 GC 스레드가 나눠 한다",
      "detail": [
        "Parallel GC는 throughput collector라고도 불리며, collector 중에서 throughput이 가장 좋습니다. Serial GC와의 가장 큰 차이는 속도 향상을 위해 GC가 multi thread로 동작한다는 점입니다.",
        "두 GC 모두 수집하는 동안 애플리케이션이 멈추는(STW) 방식입니다. 다만 Parallel GC는 같은 수집을 여러 GC 스레드가 나눠 처리하기 때문에 애플리케이션이 더 빨리 다시 실행됩니다."
      ],
      "note": "Parallel GC의 heap은 Old가 먼저 오고 Young이 뒤에 옵니다. Young 안에서도 Virtual 영역이 Eden 앞에 있어, Serial GC와 Young과 Old의 순서가 반대입니다.",
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "active",
            "items": []
          },
          "parallel": {
            "status": "active",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "serial",
          "to": "app",
          "kind": "error",
          "label": "STW 길게",
          "description": "Serial GC는 스레드 하나로 수집해 STW가 길다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "parallel",
          "to": "app",
          "kind": "error",
          "label": "나눠 처리, STW 짧게",
          "description": "Parallel GC는 같은 수집을 여러 GC 스레드가 나눠 STW가 짧다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "빨리 재개",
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
      "title": "Parallel GC는 pause보다 전체 throughput이 중요할 때 쓴다",
      "detail": [
        "한 번 GC 할 때 pause time이 길더라도, 10시간 걸릴 작업을 9시간으로 끝내는 것처럼 전체 throughput이 좋아지는 편이 더 중요할 때 적절합니다. batch나 데이터 처리에 맞을 수 있습니다. 다만 heap size가 4GB 이상이면 pause time이 수 초, 심하면 수십 초에 이르기도 합니다.",
        "쓰려면 `-XX:+UseParallelGC`를 명시해야 합니다. JDK 5부터 JDK 8까지는 server-class 머신에서 default GC였습니다."
      ],
      "note": "Parallel GC는 Ergonomics가 가장 효용성 있는 collector입니다. Pause-Time 목표는 `-XX:MaxGCPauseMillis=N`, Throughput 목표는 `-XX:GCTimeRatio=M`으로 주고, `-XX:+UseAdaptiveSizePolicy`를 함께 봅니다.",
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "active",
            "items": [
              {
                "id": "parallel-b",
                "label": "throughput 최고",
                "tone": "committed"
              }
            ]
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "parallel",
          "to": "app",
          "kind": "error",
          "label": "큰 heap에서 긴 STW",
          "description": "heap이 크면 Parallel GC도 STW가 길어질 수 있다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "수 초 멈춤",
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
      "title": "G1 GC는 무거운 작업 일부를 앱과 동시에 한다",
      "detail": [
        "G1 GC는 mostly concurrent collector입니다. GC의 일부 무거운 작업을 애플리케이션 코드와 동시에 수행해, high throughput을 내면서도 높은 확률로 max pause-time goal을 충족합니다.",
        "Parallel GC의 단점인 긴 pause time을 극복하려고 나왔고, throughput은 Parallel GC만큼은 아니지만 pause time은 수십~수백 ms로 크게 개선되었습니다. 기본은 generational GC지만 **region**이라는 새 개념이 들어왔습니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "active",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "g1",
          "to": "app",
          "kind": "control",
          "label": "무거운 작업 일부를 동시에",
          "description": "G1 GC는 무거운 작업 일부를 앱과 동시에 수행한다",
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
          "id": "e2",
          "time": "2",
          "from": "g1",
          "to": "app",
          "kind": "error",
          "label": "짧은 STW",
          "description": "나머지 작업은 짧은 STW로 처리한다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "짧게 멈춤",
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
      "id": "s6",
      "title": "CPU 수와 메모리 크기로 디폴트 GC가 정해진다",
      "detail": [
        "JDK 9부터는 CPU core가 두 개 이상이고 물리 메모리가 1792MB(약 2GB) 이상이면 G1 GC가 디폴트로 선택됩니다. 오늘날 대부분의 환경이 여기에 해당합니다. CPU core가 하나이거나 물리 메모리가 1792MB보다 작으면 Serial GC가 선택됩니다.",
        "Parallel GC와 ZGC는 디폴트로 선택되지 않으므로 옵션으로 지정해야 합니다. G1 GC를 명시하려면 `-XX:+UseG1GC`를 줍니다."
      ],
      "note": "[JEP 523](https://openjdk.org/jeps/523)이 JDK 27에 반영되어, JDK 27부터는 CPU 수나 메모리 크기와 관계없이 G1 GC가 기본으로 선택됩니다.",
      "enter": {
        "nodes": {
          "jvm": {
            "status": "active",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "jvm",
          "to": "jvm",
          "kind": "control",
          "label": "CPU·메모리 확인",
          "description": "JVM이 시작할 때 CPU 수와 메모리 크기를 확인한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "CPU·메모리 확인",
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
          "from": "jvm",
          "to": "g1",
          "kind": "request",
          "label": "CPU 2개 이상, 1792MB 이상",
          "description": "CPU 2개 이상이고 메모리 1792MB 이상이면 G1 GC를 고른다",
          "apply": {
            "nodes": {
              "g1": {
                "items": [
                  {
                    "id": "g1-b",
                    "label": "디폴트",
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
          "from": "jvm",
          "to": "serial",
          "kind": "request",
          "label": "그 밖이면 Serial GC",
          "description": "그 밖의 환경에서는 Serial GC를 고른다",
          "apply": {
            "nodes": {
              "serial": {
                "items": [
                  {
                    "id": "serial-b",
                    "label": "디폴트",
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
      "title": "컨테이너는 컨테이너에 준 CPU와 메모리로 판단한다",
      "detail": [
        "컨테이너에서 실행할 때는 호스트 머신이 아니라 컨테이너에 준 CPU 수와 메모리 크기(`--cpus`, `-m`)로 판단합니다.",
        "그래서 서버가 크더라도 컨테이너에 CPU를 1개만 주거나 메모리를 1792MB보다 작게 주면 Serial GC가 선택됩니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": [
              {
                "id": "jvm-b",
                "label": "--cpus 1",
                "tone": "warn"
              },
              {
                "id": "jvm-n",
                "label": "서버가 커도",
                "tone": "default"
              }
            ]
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "jvm",
          "to": "serial",
          "kind": "request",
          "label": "컨테이너 CPU 1개",
          "description": "컨테이너에 CPU를 1개만 주면 서버가 커도 Serial GC가 선택된다",
          "apply": {
            "nodes": {
              "serial": {
                "items": [
                  {
                    "id": "serial-b",
                    "label": "선택됨",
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
      "title": "ZGC는 heap size와 무관하게 1ms 미만을 보장한다",
      "detail": [
        "ZGC는 ultra-low latency collector입니다. 수백 MB부터 16TB까지 다양한 heap size에서 일관되게 1ms 미만의 pause time을 보장해, pause time이 heap size와 무관합니다. GC의 거의 모든 무거운 작업을 애플리케이션 코드와 동시에 수행합니다.",
        "throughput 일부를 희생하더라도 ultra-low latency를 추구하므로, 금융·주식 거래, 게임, 대용량 캐시처럼 latency가 핵심인 서비스에 맞습니다. 쓰려면 `-XX:+UseZGC`를 명시해야 합니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "active",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "zgc",
          "to": "app",
          "kind": "control",
          "label": "거의 모든 작업을 동시에",
          "description": "ZGC는 거의 모든 작업을 앱과 동시에 해 멈춤이 1ms 미만이다",
          "apply": {
            "nodes": {
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "1ms 미만 멈춤",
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
      "title": "ZGC는 non-generational에서 generational로 바뀌었다",
      "detail": [
        "JDK 15에서 ZGC가 non-generational로 정식 포함되었고([JEP 377](https://openjdk.org/jeps/377)), JDK 21에서 generational ZGC가 등장했습니다([JEP 439](https://openjdk.org/jeps/439)). generational ZGC는 throughput이 10% 개선되었고, 10~20% 개선되는 경우도 보였습니다.",
        "JDK 23에서 generational ZGC가 default 동작이 되었고([JEP 474](https://openjdk.org/jeps/474)), JDK 24에서 non-generational ZGC가 완전히 제거되었습니다([JEP 490](https://openjdk.org/jeps/490))."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "removed",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "active",
            "items": [
              {
                "id": "zgc-b",
                "label": "JDK 15",
                "tone": "default"
              }
            ]
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 21 generational 등장",
          "description": "JDK 21에서 generational ZGC가 나왔다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 21",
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
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 23 기본",
          "description": "JDK 23부터 generational ZGC가 기본이 되었다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 23",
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
          "from": "zgc",
          "to": "zgc",
          "kind": "control",
          "label": "JDK 24 generational만",
          "description": "JDK 24에서 non-generational 모드가 제거되었다",
          "apply": {
            "nodes": {
              "zgc": {
                "items": [
                  {
                    "id": "zgc-b",
                    "label": "JDK 24",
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
      "title": "CMS GC는 최초의 concurrent collector였다",
      "detail": [
        "CMS GC는 application code와 concurrent하게 동작하는 최초의 concurrent collector로, 2004년 JDK 5에 정식으로 포함되었습니다.",
        "멀티 코어와 GB 단위 메모리가 대중화되고, 2004년부터 소셜 미디어가 등장하며 웹 애플리케이션의 latency가 중요해졌습니다. 언제나 STW로 동작하는 Serial GC나 Parallel GC는 latency에 좋지 않았습니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "active",
            "items": [
              {
                "id": "cms-b",
                "label": "concurrent",
                "tone": "new"
              }
            ]
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "cms",
          "to": "heap",
          "kind": "control",
          "label": "대부분의 단계를 동시에",
          "description": "CMS GC는 대부분의 단계를 앱과 동시에 수행한다"
        }
      ]
    },
    {
      "id": "s11",
      "title": "compact 단계가 없어 단편화가 full GC로 이어진다",
      "detail": [
        "CMS GC에는 compact 단계가 없습니다. free 영역을 별도의 free list로 관리하기 때문에 단편화가 늘어나고, 객체를 놓을 적당한 free 영역이 없으면 full GC가 일어나 긴 STW compaction이 발생합니다.",
        "free 영역의 합은 충분해도 큰 객체를 놓을 연속된 공간이 없으면 이렇게 됩니다. 예측할 수 없는 STW 시간이 단점으로 부각되었고, 메모리가 커질수록 더 두드러졌습니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "단편화",
                "tone": "warn"
              },
              {
                "id": "heap-n",
                "label": "공간 없음",
                "tone": "default"
              }
            ]
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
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
          "to": "heap",
          "kind": "error",
          "label": "자리 없음",
          "description": "단편화로 큰 객체를 놓을 연속된 공간이 없다",
          "apply": {
            "nodes": {
              "heap": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "cms",
          "to": "heap",
          "kind": "data",
          "label": "STW compaction",
          "description": "full GC가 일어나 긴 STW compaction 동안 앱이 멈춘다",
          "apply": {
            "nodes": {
              "cms": {
                "items": [
                  {
                    "id": "cms-b",
                    "label": "full GC",
                    "tone": "expired"
                  }
                ]
              },
              "app": {
                "items": [
                  {
                    "id": "app-b",
                    "label": "길게 멈춤",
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
      "title": "G1 GC가 디폴트가 되고 CMS GC는 제거되었다",
      "detail": [
        "JDK 8u40에서 G1을 ready for production으로 선언했고, JDK 9에서 G1 GC가 디폴트가 되면서([JEP 248](https://openjdk.org/jeps/248)) 점점 G1 GC로 넘어갔습니다. G1 GC는 max pause time을 넘기더라도 1~2초를 넘기는 경우가 매우 드뭅니다.",
        "CMS GC는 JDK 9에서 deprecated되었고([JEP 291](https://openjdk.org/jeps/291)), JDK 14에서 완전히 제거되었습니다([JEP 363](https://openjdk.org/jeps/363))."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "idle",
            "items": []
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "idle",
            "items": []
          },
          "shen": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "jvm",
          "to": "g1",
          "kind": "request",
          "label": "JDK 9부터 디폴트",
          "description": "JDK 9부터 G1 GC가 디폴트가 되었다",
          "apply": {
            "nodes": {
              "g1": {
                "items": [
                  {
                    "id": "g1-b",
                    "label": "디폴트",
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
          "from": "cms",
          "to": "cms",
          "kind": "control",
          "label": "JDK 14 제거",
          "description": "CMS GC는 JDK 9에서 deprecated, JDK 14에서 제거되었다",
          "apply": {
            "nodes": {
              "cms": {
                "items": [
                  {
                    "id": "cms-b",
                    "label": "14 제거",
                    "tone": "default"
                  },
                  {
                    "id": "cms-n",
                    "label": "9 deprecated",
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
      "title": "Shenandoah GC는 10ms 미만을 보장하지만 Oracle JDK에는 없다",
      "detail": [
        "Shenandoah GC는 ZGC와 비슷하게 heap size와 상관없이 10ms 미만의 pause time을 보장하고, Red Hat이 주도해서 개발했습니다. Oracle은 ZGC를 밀고 있어 Oracle JDK에서는 쓸 수 없고, 대부분의 OpenJDK에서는 ZGC와 둘 다 쓸 수 있습니다.",
        "JDK 25부터 generational Shenandoah GC를 production ready로 쓸 수 있어([JEP 521](https://openjdk.org/jeps/521)) throughput이 더 좋아졌습니다. 수 GB~수십 GB 힙에 최적화되어 있고, ZGC보다 메모리 효율이 조금 더 좋다고 알려져 있으며, 32bit에서도 쓸 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": []
          },
          "parallel": {
            "status": "idle",
            "items": []
          },
          "cms": {
            "status": "idle",
            "items": [
              {
                "id": "cms-b",
                "label": "제거됨",
                "tone": "default"
              }
            ]
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": []
          },
          "zgc": {
            "status": "active",
            "items": [
              {
                "id": "zgc-b",
                "label": "1ms 미만",
                "tone": "new"
              }
            ]
          },
          "shen": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "shen",
          "to": "heap",
          "kind": "control",
          "label": "heap size와 상관없이 동시에",
          "description": "Shenandoah GC는 heap size와 상관없이 동시에 수행해 10ms 미만을 보장한다",
          "apply": {
            "nodes": {
              "shen": {
                "items": [
                  {
                    "id": "shen-b",
                    "label": "10ms 미만",
                    "tone": "new"
                  },
                  {
                    "id": "shen-n",
                    "label": "Red Hat 주도",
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
      "title": "collector마다 throughput과 latency 중 우선하는 것이 다르다",
      "detail": [
        "Parallel GC는 throughput을, ZGC는 latency를 가장 우선하고, G1 GC는 그 사이에서 균형을 잡습니다. 둘 다 쓸 수 있는 환경이라면 강의에서는 generational ZGC를 추천하는 것 같다고 하였습니다.",
        "대부분의 환경에서는 G1 GC가 디폴트로 쓰이지만, 컨테이너에 CPU나 메모리를 작게 주면 Serial GC가 선택될 수 있다는 점은 기억해 둘 만합니다."
      ],
      "enter": {
        "nodes": {
          "jvm": {
            "status": "idle",
            "items": []
          },
          "serial": {
            "status": "idle",
            "items": [
              {
                "id": "serial-b",
                "label": "작은 환경",
                "tone": "default"
              }
            ]
          },
          "parallel": {
            "status": "idle",
            "items": [
              {
                "id": "parallel-b",
                "label": "throughput",
                "tone": "new"
              }
            ]
          },
          "cms": {
            "status": "idle",
            "items": [
              {
                "id": "cms-b",
                "label": "제거됨",
                "tone": "default"
              }
            ]
          },
          "app": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": []
          },
          "g1": {
            "status": "idle",
            "items": [
              {
                "id": "g1-b",
                "label": "디폴트",
                "tone": "committed"
              }
            ]
          },
          "zgc": {
            "status": "idle",
            "items": [
              {
                "id": "zgc-b",
                "label": "latency",
                "tone": "new"
              }
            ]
          },
          "shen": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "jvm",
          "to": "g1",
          "kind": "request",
          "label": "CPU 2개 이상, 1792MB 이상",
          "description": "CPU 2개 이상, 메모리 1792MB 이상이면 디폴트는 G1 GC다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "jvm",
          "to": "serial",
          "kind": "request",
          "label": "작은 컨테이너",
          "description": "작은 컨테이너에서는 Serial GC가 디폴트가 된다"
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "Serial GC는 GC 스레드 하나로, Parallel GC는 여러 GC 스레드로 같은 STW 수집을 합니다.",
      "G1 GC는 무거운 작업 일부를, ZGC는 거의 모든 작업을 앱과 동시에 합니다.",
      "CPU 2개 이상이고 메모리 1792MB 이상이면 G1 GC, 아니면 Serial GC가 디폴트이고, 컨테이너는 컨테이너에 준 CPU와 메모리로 판단합니다.",
      "ZGC는 JDK 21에 generational이 나왔고 JDK 23부터 기본입니다.",
      "CMS GC는 단편화 때문에 긴 STW compaction이 생겼고, JDK 9에서 deprecated, JDK 14에서 제거되었습니다."
    ],
    "commands": [
      "-XX:+UseSerialGC",
      "-XX:+UseParallelGC",
      "-XX:+UseG1GC",
      "-XX:+UseZGC"
    ]
  }
}

export default lesson
