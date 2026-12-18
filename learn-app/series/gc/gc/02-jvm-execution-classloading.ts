// 2장 JVM은 어떻게 실행되고 클래스를 로딩하는가 — 사실은 content/jvm-execution-classloading/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "jvm-execution-classloading",
  "category": "gc",
  "order": 2,
  "title": "JVM은 어떻게 실행되고 클래스를 로딩하는가",
  "subtitle": "java 명령이 jar를 프로세스로 띄워 main을 호출하기까지, 자바 스레드와 OS 스레드의 1:1 매핑, 인터프리터와 JIT, 클래스 로딩과 warm-up을 따라갑니다.",
  "section": "JVM과 GC의 기초",
  "nodes": [
    {
      "id": "jar",
      "label": "myapp.jar",
      "kind": "code",
      "x": 120,
      "y": 129,
      "sublabel": "ZIP 형태의 데이터"
    },
    {
      "id": "java",
      "label": "java 런처",
      "kind": "host",
      "x": 400,
      "y": 129,
      "sublabel": "/usr/bin/java"
    },
    {
      "id": "os",
      "label": "OS 스레드",
      "kind": "os",
      "x": 700,
      "y": 129,
      "sublabel": "pthread·커널"
    },
    {
      "id": "cache",
      "label": "코드 캐시",
      "kind": "memory",
      "x": 120,
      "y": 311,
      "sublabel": "JIT 기계어"
    },
    {
      "id": "jvm",
      "label": "JVM",
      "kind": "cpu",
      "x": 400,
      "y": 311,
      "sublabel": "인터프리터·JIT"
    },
    {
      "id": "thread",
      "label": "JVM 스레드",
      "kind": "thread",
      "x": 700,
      "y": 311,
      "sublabel": "JavaThread"
    },
    {
      "id": "client",
      "label": "사용자 요청",
      "kind": "client",
      "x": 120,
      "y": 493,
      "sublabel": "배포 직후"
    },
    {
      "id": "meta",
      "label": "Metaspace",
      "kind": "memory",
      "x": 400,
      "y": 493,
      "sublabel": "Klass 객체"
    },
    {
      "id": "heap",
      "label": "Java Heap",
      "kind": "memory",
      "x": 700,
      "y": 493,
      "sublabel": "Class 객체·인스턴스"
    }
  ],
  "edges": [
    {
      "id": "jar-java",
      "from": "jar",
      "to": "java"
    },
    {
      "id": "java-os",
      "from": "java",
      "to": "os"
    },
    {
      "id": "java-jvm",
      "from": "java",
      "to": "jvm"
    },
    {
      "id": "jvm-thread",
      "from": "jvm",
      "to": "thread"
    },
    {
      "id": "os-thread",
      "from": "os",
      "to": "thread"
    },
    {
      "id": "jvm-cache",
      "from": "jvm",
      "to": "cache"
    },
    {
      "id": "jar-jvm",
      "from": "jar",
      "to": "jvm"
    },
    {
      "id": "jvm-meta",
      "from": "jvm",
      "to": "meta"
    },
    {
      "id": "meta-heap",
      "from": "meta",
      "to": "heap"
    },
    {
      "id": "thread-heap",
      "from": "thread",
      "to": "heap"
    },
    {
      "id": "client-jvm",
      "from": "client",
      "to": "jvm"
    }
  ],
  "intro": {
    "problem": "jar를 실행하면 무엇이 프로세스가 되고 클래스가 언제 메모리에 올라가는지 모르면, 배포 직후 첫 요청이 느린 이유나 Metaspace와 Heap에 무엇이 남는지 설명하기 어렵습니다.",
    "why": [
      "`java -jar`로 실행하면 프로세스가 되는 것은 java 실행 파일이고, 런처가 새 스레드에서 JVM을 초기화한 뒤 Main 클래스를 로딩해 main을 호출합니다.",
      "자바 스레드 하나에는 JVM의 JavaThread, OS 스레드, 커널 실행 단위가 하나씩 대응됩니다. 바이트코드는 인터프리터가 실행하다가, 자주 호출되는 코드를 JIT 컴파일러가 기계어로 바꿉니다.",
      "클래스는 처음 필요할 때 로딩되어 Metaspace에 Klass, Heap에 Class 객체가 만들어집니다. 그래서 첫 로딩 비용이 생기고, warm-up으로 주요 클래스를 미리 로딩해 둘 수 있습니다."
    ],
    "goals": [
      "런처가 main을 호출하기까지의 호출 순서",
      "start()부터 커널 실행 단위까지의 1:1:1:1 매핑",
      "인터프리터에서 JIT와 코드 캐시로 넘어가는 흐름",
      "클래스가 Metaspace와 Heap에 올라가는 시점과 warm-up"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "같은 jar를 OS마다 다른 JVM이 실행한다",
      "detail": [
        "빌드 단계에서 `.java` 소스는 `javac`로 컴파일되어 `.class` 바이트코드가 되고, 여러 `.class` 파일과 설정 파일을 묶어 `.jar`로 압축합니다. 보통 Gradle, Maven 같은 빌드 도구가 이 과정을 관리합니다.",
        "바이트코드는 특정 CPU의 기계어가 아니라서, 같은 jar를 리눅스(Intel), 윈도우(AMD), macOS(ARM) 어디서든 그 환경용 JVM이 실행할 수 있습니다. jar는 하나이고, OS와 CPU마다 다른 것은 JVM 쪽입니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": [
              {
                "id": "jar-b",
                "label": "바이트코드",
                "tone": "new"
              }
            ]
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "jar",
          "to": "java",
          "kind": "request",
          "label": "같은 jar",
          "description": "같은 jar를 각 환경용으로 만들어진 JVM이 실행한다",
          "apply": {
            "nodes": {
              "java": {
                "items": [
                  {
                    "id": "java-b",
                    "label": "그 환경용 JVM",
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
      "title": "프로세스가 되는 것은 jar가 아니라 java 실행 파일이다",
      "detail": [
        "jar는 `MANIFEST.MF`, 컴파일된 `.class`, 설정 파일을 담은 특수한 형태의 ZIP 압축 파일입니다. jar 자체는 실행 파일이 아니라 데이터입니다.",
        "`java -jar`로 실행하면 프로세스가 되는 것은 `java` 실행 파일이고, `java`가 jar를 열어 `MANIFEST.MF`에 적힌 Main 클래스를 찾아 실행합니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "java",
          "to": "java",
          "kind": "control",
          "label": "프로세스",
          "description": "java 실행 파일이 프로세스가 된다",
          "apply": {
            "nodes": {
              "java": {
                "items": [
                  {
                    "id": "java-b",
                    "label": "프로세스",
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
          "from": "java",
          "to": "jar",
          "kind": "request",
          "label": "MANIFEST.MF에서 Main 찾기",
          "description": "java가 jar를 열어 MANIFEST.MF에 적힌 Main 클래스를 찾는다",
          "apply": {
            "nodes": {
              "jar": {
                "items": [
                  {
                    "id": "jar-b",
                    "label": "데이터",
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
      "title": "런처는 새 스레드에서 JavaMain을 실행해 main까지 간다",
      "detail": [
        "런처는 `JLI_Launch`에서 옵션을 해석하고 `libjvm`을 불러온 뒤, `pthread_create`로 새 스레드를 만들어 그 스레드에서 `JavaMain`을 실행합니다. 새 스레드를 만드는 이유는 `-Xss` 같은 옵션으로 정한 스택 크기를 main 스레드에 적용하기 위해서이고, 생성에 실패하면 현재 스레드에서 그대로 실행합니다.",
        "`JavaMain`은 `JNI_CreateJavaVM` → `Threads::create_vm`으로 JVM을 초기화하고(이때 main 스레드에 대응하는 `JavaThread`가 만들어집니다), `LoadMainClass`로 Main 클래스를 로딩한 다음 `main` 메서드를 찾아 호출합니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "java",
          "to": "os",
          "kind": "request",
          "label": "pthread_create",
          "description": "런처가 pthread_create로 새 스레드를 만든다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "새 스레드",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "-Xss 적용",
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
          "from": "java",
          "to": "jvm",
          "kind": "request",
          "label": "JNI_CreateJavaVM",
          "description": "새 스레드의 JavaMain이 JNI_CreateJavaVM으로 JVM을 초기화한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "초기화",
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
          "from": "jvm",
          "to": "thread",
          "kind": "control",
          "label": "Threads::create_vm",
          "description": "Threads::create_vm에서 main 스레드의 JavaThread가 만들어진다",
          "apply": {
            "nodes": {
              "thread": {
                "items": [
                  {
                    "id": "thread-b",
                    "label": "main 스레드",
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
          "from": "jvm",
          "to": "meta",
          "kind": "data",
          "label": "LoadMainClass",
          "description": "LoadMainClass로 Main 클래스를 로딩하고 main을 호출한다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "Main 클래스",
                    "tone": "committed"
                  }
                ]
              },
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "main 호출",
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
      "title": "start() 하나에 JVM 객체, OS 스레드, 커널 실행 단위가 하나씩",
      "detail": [
        "`java.lang.Thread`에서 `start()`를 호출하면 JVM은 내부 C++ 객체인 `JavaThread`를 만들고 `os::create_thread()`를 호출합니다. Linux·macOS에서는 `pthread_create()`, Windows에서는 `CreateThread()`로 OS 스레드를 만들고, 커널에는 CPU 스케줄링 대상인 실행 단위(Light Weight Process)가 생깁니다.",
        "Linux에서는 `pthread_create()`가 내부적으로 `clone()` 시스템 콜을 사용합니다. 이 1:1:1:1 관계는 `new Thread()`로 만드는 플랫폼 스레드 기준이고, JDK 21에 정식 도입된 가상 스레드는 적은 수의 캐리어 스레드 위에 번갈아 올라가므로 OS 스레드와 1:1이 아닙니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
            "status": "idle",
            "items": []
          },
          "heap": {
            "status": "idle",
            "items": [
              {
                "id": "heap-b",
                "label": "java.lang.Thread",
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
          "from": "heap",
          "to": "thread",
          "kind": "request",
          "label": "start()",
          "description": "java.lang.Thread의 start()로 JVM이 JavaThread를 만든다",
          "apply": {
            "nodes": {
              "thread": {
                "items": [
                  {
                    "id": "thread-b",
                    "label": "JavaThread",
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
          "from": "thread",
          "to": "os",
          "kind": "request",
          "label": "os::create_thread()",
          "description": "os::create_thread()가 OS 스레드와 커널 실행 단위를 만든다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "OS 스레드",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "LWP",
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
      "title": "네 레벨은 각각 다른 것을 관리한다",
      "detail": [
        "Kernel Thread는 CPU 스케줄러가 직접 관리하고 실제로 코어에 할당되는 실행 단위로, Context Switching의 주체입니다. Linux에서는 스레드마다 `task_struct`가 하나씩 있고, 같은 프로세스의 스레드들은 같은 `tgid`를 가집니다. OS Thread는 Kernel Thread를 래핑한 API이고, Linux의 pthread 구현(NPTL)이 1:1 방식입니다.",
        "JVM Thread(`JavaThread`)는 Java 스택, PC 레지스터 등을 관리하는 C++ 객체이고, `java.lang.Thread`는 개발자가 쓰는 Java 객체로 `eetop` 필드에 `JavaThread`의 주소가 들어 있습니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "eetop",
          "description": "java.lang.Thread의 eetop 필드에 JavaThread 주소가 들어 있다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "eetop",
                    "tone": "new"
                  },
                  {
                    "id": "heap-n",
                    "label": "JavaThread 주소",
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
          "from": "thread",
          "to": "thread",
          "kind": "control",
          "label": "Java 스택·PC",
          "description": "JavaThread는 Java 스택과 PC 레지스터를 관리한다",
          "apply": {
            "nodes": {
              "thread": {
                "items": [
                  {
                    "id": "thread-b",
                    "label": "Java 스택·PC",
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
          "from": "os",
          "to": "os",
          "kind": "control",
          "label": "task_struct",
          "description": "커널은 스레드마다 task_struct를 두고, 같은 프로세스의 스레드는 tgid가 같다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "task_struct",
                    "tone": "new"
                  },
                  {
                    "id": "os-n",
                    "label": "같은 tgid",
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
      "title": "nid, LWP, /proc의 task가 같은 값을 가리킨다",
      "detail": [
        "스레드를 하나 만들어 10초 동안 대기시키고 PID를 출력하면, `threadId()`(JDK 19부터)는 자바가 매기는 ID라 OS 스레드 ID와 다른 값이 나옵니다. OS 쪽은 `ps -eLf`, `/proc/12345/task/`, `jstack`으로 확인합니다(12345는 출력된 PID라고 가정, Linux 기준).",
        "결과는 nid(native thread id) = 12347 = OS Thread ID = Kernel Thread ID입니다. JDK 버전에 따라 `nid`가 16진수로 나오면 10진수로 바꿔 비교합니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "removed",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "thread",
          "to": "thread",
          "kind": "control",
          "label": "jstack nid",
          "description": "jstack으로 스레드의 nid를 확인한다",
          "apply": {
            "nodes": {
              "thread": {
                "items": [
                  {
                    "id": "thread-b",
                    "label": "jstack nid",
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
          "from": "thread",
          "to": "os",
          "kind": "control",
          "label": "같은 ID 12347",
          "description": "nid 12347이 OS 스레드 ID·LWP와 같은 값이다",
          "apply": {
            "nodes": {
              "os": {
                "items": [
                  {
                    "id": "os-b",
                    "label": "LWP 12347",
                    "tone": "committed"
                  },
                  {
                    "id": "os-n",
                    "label": "nid와 같음",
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
      "title": "인터프리터는 바이트코드를 한 줄씩 해석해 실행한다",
      "detail": [
        "JVM 안에서 바이트코드를 실행하는 방식은 인터프리터와 JIT 컴파일러 두 가지이고, 둘 다 `libjvm`의 일부라 프로세스의 JVM 코드 영역에 함께 올라갑니다.",
        "`java`로 실행하면 기본적으로 인터프리터가 바이트코드를 한 줄씩 읽으며 각 명령어에 정의된 동작을 실행합니다. `javap -c`로 보면 `superAmazingPopularMethod()`는 `bipush`, `istore_0`, `iload_0`, `iadd` 같은 명령어로 나옵니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "meta",
          "to": "jvm",
          "kind": "control",
          "label": "바이트코드 한 줄씩",
          "description": "인터프리터가 바이트코드를 한 줄씩 해석해 실행한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "인터프리터",
                    "tone": "new"
                  },
                  {
                    "id": "jvm-n",
                    "label": "한 줄씩 해석",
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
      "title": "자주 호출되는 코드는 JIT가 기계어로 바꿔 코드 캐시에 둔다",
      "detail": [
        "JVM은 메서드 호출 횟수와 반복문이 도는 횟수를 세다가 기준을 넘으면 그 메서드를 컴파일 대상으로 정합니다. JIT 컴파일러가 최적화된 기계어로 컴파일해 Code Cache에 저장하면, 이후에는 그 기계어를 직접 호출합니다.",
        "컴파일은 별도의 컴파일러 스레드에서 진행되고, 끝나기 전까지는 인터프리터가 계속 실행합니다. 이렇게 hotspot을 기계어로 실행하는 VM이 HotSpot VM이고, JDK 8부터 C1과 C2를 단계적으로 쓰는 계층형 컴파일이 기본입니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "active",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": [
              {
                "id": "jvm-b",
                "label": "호출 횟수 셈",
                "tone": "new"
              }
            ]
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "jvm",
          "to": "jvm",
          "kind": "control",
          "label": "기준 넘음",
          "description": "호출 횟수가 기준을 넘은 메서드를 컴파일 대상으로 정한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "기준 넘음",
                    "tone": "warn"
                  },
                  {
                    "id": "jvm-n",
                    "label": "컴파일러 스레드",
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
          "from": "jvm",
          "to": "cache",
          "kind": "data",
          "label": "기계어 저장",
          "description": "JIT 컴파일러가 기계어로 컴파일해 Code Cache에 저장한다",
          "apply": {
            "nodes": {
              "cache": {
                "items": [
                  {
                    "id": "cache-b",
                    "label": "기계어",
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
          "from": "cache",
          "to": "jvm",
          "kind": "response",
          "label": "다음부터 직접 호출",
          "description": "다음부터는 컴파일된 기계어를 직접 호출한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "빠름",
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
      "title": "클래스는 처음 필요할 때 Metaspace와 Heap에 올라간다",
      "detail": [
        "JAR 안의 클래스가 한 번에 RAM으로 올라가지는 않습니다. ClassLoader가 필요한 시점에 클래스 파일을 읽으면 Metaspace에 클래스 메타데이터인 Klass 객체가, Java Heap에는 그 클래스를 가리키는 `Class` 객체가 만들어지고, 그 뒤에 바이트코드를 실행할 수 있습니다.",
        "클래스는 로딩 → 링크(검증, 준비, 해석) → 초기화 단계를 거칩니다. 초기화(static 블록 실행)는 `new`나 static 메서드 호출처럼 클래스를 처음 쓸 때 하고, HotSpot은 대부분의 클래스를 처음 참조될 때 로딩합니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "jar",
          "to": "jvm",
          "kind": "data",
          "label": "ClassLoader가 읽음",
          "description": "ClassLoader가 필요한 시점에 JAR에서 클래스 파일을 읽는다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "처음 필요할 때",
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
          "to": "meta",
          "kind": "data",
          "label": "Klass 객체",
          "description": "Metaspace에 클래스 메타데이터인 Klass 객체가 만들어진다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "Klass",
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
          "from": "meta",
          "to": "heap",
          "kind": "data",
          "label": "Class 객체",
          "description": "Heap에 그 클래스를 가리키는 Class 객체가 만들어진다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "Class",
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
      "title": "클래스 종류마다 읽어 오는 곳이 다르다",
      "detail": [
        "Spring Boot 애플리케이션에서는 main의 클래스, Spring 클래스, 첫 HTTP 요청 때 컨트롤러, 메서드 실행 때 그 안의 클래스 순으로 필요할 때마다 로딩됩니다.",
        "JDK 기본 클래스는 Bootstrap·Platform 클래스 로더가 `$JAVA_HOME/lib/modules`에서 읽고, 우리 코드와 외부 라이브러리는 Application 클래스 로더가 클래스패스에서 읽습니다. Spring Boot 실행 jar는 `BOOT-INF/classes`와 `BOOT-INF/lib`를 Spring Boot의 클래스 로더가 읽습니다."
      ],
      "note": "어떤 클래스가 언제 로딩되는지는 `java -Xlog:class+load -jar myapp.jar`(JDK 9 이상)로 로그를 남겨 확인할 수 있습니다.",
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "jar",
          "to": "jvm",
          "kind": "data",
          "label": "우리 코드·의존성 JAR",
          "description": "Application 클래스 로더가 우리 코드와 의존성 JAR를 읽는다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "Application 로더",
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
          "to": "jvm",
          "kind": "control",
          "label": "Bootstrap 로더",
          "description": "JDK 기본 클래스는 Bootstrap·Platform 클래스 로더가 modules에서 읽는다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "Bootstrap 로더",
                    "tone": "new"
                  },
                  {
                    "id": "jvm-n",
                    "label": "JDK는 modules",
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
      "title": "배포 직후 첫 요청은 클래스 로딩과 JIT 비용까지 낸다",
      "detail": [
        "필요할 때 로딩한다는 것은 처음 쓰이는 순간에 디스크를 읽어야 한다는 뜻입니다. SSD는 RAM보다 약 1,000배, HDD는 약 100,000배 느립니다.",
        "글의 예시 수치로는 첫 요청에서 클래스 로딩(200ms)과 JIT 컴파일(100ms)이 실제 로직(50ms)에 더해져 350ms가 걸리고, 두 번째 요청부터는 50ms만 걸립니다. 원인은 디스크 I/O만이 아니라 검증·초기화, Spring 빈의 지연 초기화, 인터프리터로 실행되는 시간이 함께 더해진 것입니다."
      ],
      "note": "JIT 컴파일은 메서드가 수백~수천 번 호출된 뒤 단계적으로 일어나서, 두 번째 요청만으로 바로 최고 속도가 나오지는 않고 요청이 쌓이면서 점점 빨라집니다.",
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "active",
            "items": []
          },
          "meta": {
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
          "from": "client",
          "to": "jvm",
          "kind": "request",
          "label": "/fraud-check 첫 요청",
          "description": "배포 직후 첫 요청이 들어왔는데 필요한 클래스가 아직 없다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "클래스 없음",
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
          "from": "jar",
          "to": "jvm",
          "kind": "error",
          "label": "디스크에서 클래스 읽기",
          "description": "디스크에서 클래스 파일을 읽고 검증하느라 느려진다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "로딩·검증",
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
          "from": "jvm",
          "to": "meta",
          "kind": "data",
          "label": "Metaspace에 로딩",
          "description": "Metaspace 로딩까지 더해져 글의 예시 수치로 350ms가 걸린다",
          "apply": {
            "nodes": {
              "client": {
                "items": [
                  {
                    "id": "client-b",
                    "label": "350ms",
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
      "title": "트래픽 전에 주요 API를 미리 호출해 둔다",
      "detail": [
        "배포 직후 실제 트래픽을 받기 전에 주요 API를 미리 호출해 두면, 필요한 클래스가 로딩되고 자주 쓰는 코드가 컴파일된 상태에서 트래픽을 받을 수 있습니다. 예시에서는 `curl`로 health, 주문, 사기 탐지 API를 먼저 호출합니다.",
        "Kubernetes에서는 warm-up이 끝난 뒤에 readinessProbe가 성공하도록 구성하면, 그 전까지 Service가 해당 Pod로 요청을 보내지 않습니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "idle",
            "items": [
              {
                "id": "client-b",
                "label": "대기",
                "tone": "default"
              },
              {
                "id": "client-n",
                "label": "readinessProbe 전",
                "tone": "default"
              }
            ]
          },
          "meta": {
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
          "from": "jvm",
          "to": "jvm",
          "kind": "control",
          "label": "curl로 warm-up",
          "description": "트래픽을 받기 전에 curl로 주요 API를 미리 호출한다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "curl로 warm-up",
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
          "from": "jar",
          "to": "jvm",
          "kind": "data",
          "label": "주요 클래스 미리 로딩",
          "description": "필요한 클래스가 미리 로딩된다",
          "apply": {
            "nodes": {
              "jvm": {
                "items": [
                  {
                    "id": "jvm-b",
                    "label": "로딩 완료",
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
          "from": "client",
          "to": "jvm",
          "kind": "request",
          "label": "실제 트래픽",
          "description": "readinessProbe가 성공한 뒤 실제 트래픽을 받는다",
          "apply": {
            "nodes": {
              "client": {
                "items": [
                  {
                    "id": "client-b",
                    "label": "빠름",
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
      "id": "s13",
      "title": "new OrderService() 한 줄이 Metaspace와 Heap에 남기는 것",
      "detail": [
        "`new OrderService()`가 실행되면 ClassLoader가 `OrderService.class`를 JAR에서 읽고, Metaspace에 Klass 객체(필드·메서드 정보, 바이트코드)를, Heap에 `Class` 객체와 인스턴스를 만듭니다.",
        "Metaspace는 Native Memory이고, Java Heap에는 리플렉션에서 쓰는 `java.lang.Class` 인스턴스와 실제 객체 인스턴스가 있습니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "jar",
          "to": "jvm",
          "kind": "data",
          "label": "OrderService.class 읽음",
          "description": "ClassLoader가 OrderService.class를 JAR에서 읽는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "jvm",
          "to": "meta",
          "kind": "data",
          "label": "Klass 객체",
          "description": "Metaspace에 OrderService의 Klass 객체를 만든다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "OrderService",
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
          "from": "meta",
          "to": "heap",
          "kind": "data",
          "label": "Class 객체·인스턴스",
          "description": "Heap에 Class 객체와 인스턴스를 만들고 service 변수가 인스턴스를 가리킨다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "Class + 인스턴스",
                    "tone": "committed"
                  },
                  {
                    "id": "heap-n",
                    "label": "service가 가리킴",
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
      "title": "JVM 프로세스 하나의 가상 주소 공간",
      "detail": [
        "JVM stack은 OS 스레드마다 할당되는 stack을 자바 스레드가 그대로 쓰고, native library 영역에는 `libjvm.so` 등이 올라가 OS 시스템 콜을 호출합니다. Metaspace에는 klass, 메서드 바이트코드, Runtime constant pool이 있고, 클래스가 언로딩될 때만 정리되므로 GC 대상이 되는 일은 드뭅니다.",
        "JVM heap에는 자바 객체·배열과 `java.lang.Thread`·`java.lang.Class` 객체, String pool이 있습니다. code cache에는 JIT가 바꾼 기계어가 있고, JVM 내부 C++ 코드가 쓰는 heap에는 `JavaThread` 객체가 있습니다. 다음 장에서는 이 메모리 구조를 바탕으로 GC의 역할과 튜닝 기준을 봅니다."
      ],
      "enter": {
        "nodes": {
          "jar": {
            "status": "idle",
            "items": []
          },
          "java": {
            "status": "idle",
            "items": []
          },
          "os": {
            "status": "idle",
            "items": []
          },
          "cache": {
            "status": "idle",
            "items": []
          },
          "jvm": {
            "status": "idle",
            "items": []
          },
          "thread": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "removed",
            "items": []
          },
          "meta": {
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
          "from": "meta",
          "to": "meta",
          "kind": "control",
          "label": "klass·바이트코드",
          "description": "Metaspace에는 klass, 메서드 바이트코드, Runtime constant pool이 있다",
          "apply": {
            "nodes": {
              "meta": {
                "items": [
                  {
                    "id": "meta-b",
                    "label": "klass·바이트코드",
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
          "from": "heap",
          "to": "heap",
          "kind": "control",
          "label": "객체·Class·Thread",
          "description": "JVM heap에는 자바 객체와 Class·Thread 객체, String pool이 있다",
          "apply": {
            "nodes": {
              "heap": {
                "items": [
                  {
                    "id": "heap-b",
                    "label": "객체·Class·Thread",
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
          "from": "cache",
          "to": "cache",
          "kind": "control",
          "label": "JIT 기계어",
          "description": "code cache에는 JIT 컴파일러가 바꾼 기계어가 있다",
          "apply": {
            "nodes": {
              "cache": {
                "items": [
                  {
                    "id": "cache-b",
                    "label": "JIT 기계어",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "1",
          "from": "thread",
          "to": "thread",
          "kind": "control",
          "label": "JVM stack",
          "description": "JVM stack은 OS 스레드의 stack을 자바 스레드가 그대로 쓴다",
          "apply": {
            "nodes": {
              "thread": {
                "items": [
                  {
                    "id": "thread-b",
                    "label": "JVM stack",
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
      "jar는 데이터이고, 프로세스가 되는 것은 java 실행 파일입니다. 런처는 JLI_Launch, pthread_create, JavaMain을 거쳐 main을 호출합니다.",
      "플랫폼 스레드는 java.lang.Thread, JavaThread, OS 스레드, 커널 실행 단위가 1:1:1:1로 대응하고, jstack의 nid와 OS의 LWP가 같은 값입니다.",
      "JVM은 바이트코드를 인터프리터로 실행하다가, 자주 호출되는 코드를 JIT 컴파일러가 기계어로 바꿔 Code Cache에 둡니다.",
      "클래스는 처음 필요할 때 로딩되어 Metaspace에 Klass 객체, Heap에 Class 객체가 만들어집니다.",
      "배포 직후 첫 요청은 클래스 로딩·검증과 인터프리터 실행 시간 때문에 느릴 수 있어, readinessProbe와 함께 warm-up을 둡니다."
    ],
    "commands": [
      "java -jar myapp.jar",
      "ps -eLf | grep 12345",
      "jstack 12345 | grep \"MyThread-1\"",
      "java -Xlog:class+load -jar myapp.jar"
    ]
  }
}

export default lesson
