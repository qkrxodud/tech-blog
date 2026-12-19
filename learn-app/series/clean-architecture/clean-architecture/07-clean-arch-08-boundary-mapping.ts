// 8장 경계 간 매핑하기 — 사실은 content/clean-arch-08-boundary-mapping/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "clean-arch-08-boundary-mapping",
  "category": "clean-architecture",
  "order": 7,
  "title": "[만들면서 배우는 클린 아키텍처] 경계 간 매핑하기",
  "subtitle": "송금 유스케이스에서 웹·애플리케이션·영속성 계층 사이를 오가는 모델이 매핑하지 않기·양방향·완전·단방향 전략마다 어떻게 달라지는지 따라갑니다.",
  "nodes": [
    {
      "id": "ctrl",
      "label": "AccountController",
      "kind": "app",
      "x": 120,
      "y": 300,
      "w": 210,
      "sublabel": "웹 계층"
    },
    {
      "id": "usecase",
      "label": "SendMoneyUseCase",
      "kind": "code",
      "x": 310,
      "y": 120,
      "w": 225,
      "sublabel": "인커밍 포트"
    },
    {
      "id": "svc",
      "label": "SendMoneyService",
      "kind": "app",
      "x": 500,
      "y": 300,
      "w": 215,
      "sublabel": "애플리케이션 계층"
    },
    {
      "id": "update",
      "label": "UpdateAccountStatePort",
      "kind": "code",
      "x": 700,
      "y": 120,
      "w": 260,
      "sublabel": "아웃고잉 포트"
    },
    {
      "id": "adapter",
      "label": "AccountPersistenceAdapter",
      "kind": "app",
      "x": 840,
      "y": 300,
      "w": 290,
      "sublabel": "영속성 계층"
    },
    {
      "id": "account",
      "label": "Account",
      "kind": "entity",
      "x": 500,
      "y": 495,
      "w": 200,
      "sublabel": "도메인 모델"
    }
  ],
  "edges": [
    {
      "id": "ctrl-usecase",
      "from": "ctrl",
      "to": "usecase"
    },
    {
      "id": "svc-usecase",
      "from": "svc",
      "to": "usecase",
      "dashed": true
    },
    {
      "id": "svc-update",
      "from": "svc",
      "to": "update"
    },
    {
      "id": "adapter-update",
      "from": "adapter",
      "to": "update",
      "dashed": true
    },
    {
      "id": "svc-account",
      "from": "svc",
      "to": "account"
    },
    {
      "id": "ctrl-account",
      "from": "ctrl",
      "to": "account",
      "dashed": true,
      "hidden": true
    },
    {
      "id": "adapter-account",
      "from": "adapter",
      "to": "account",
      "dashed": true,
      "hidden": true
    }
  ],
  "intro": {
    "problem": "두 계층 간에 매핑하지 않으면 양 계층이 같은 모델을 써서 강하게 결합하고, 매핑을 하면 보일러플레이트 코드를 너무 많이 만들게 됩니다. 두 주장 모두 일정 부분 맞기 때문에 한 가지 답을 정하기 어렵습니다.",
    "why": [
      "매핑 전략은 계층 경계를 넘을 때 어떤 모델이 오가는지로 나뉩니다. 매핑하지 않기는 모든 계층이 같은 Account를, 양방향은 어댑터마다 전용 모델을 두되 포트에서는 도메인 모델을, 완전은 `SendMoneyCommand` 같은 연산 전용 모델을, 단방향은 상태 인터페이스를 주고받습니다.",
      "어떤 매핑 전략도 철칙처럼 여겨져서는 안 되고, 각 유스케이스마다 적절한 전략을 택할 수 있어야 합니다."
    ],
    "goals": [
      "매핑하지 않기에서 Account에 붙는 웹·영속성 관심사",
      "양방향에서 어댑터가 자기 모델과 도메인 모델을 오가는 매핑",
      "완전 매핑에서 경계를 넘는 연산 전용 커맨드",
      "단방향에서 객체를 받은 계층만 매핑하는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "매핑하지 않기: 웹 계층도 Account를 넘긴다",
      "detail": [
        "첫 번째는 계층 간에 매핑을 하지 않는 전략입니다. 웹 컨트롤러가 `SendMoneyUseCase` 인터페이스를 호출해서 유스케이스를 실행하는데, 이 인터페이스는 Account 객체를 인자로 가집니다.",
        "즉, 웹 계층과 애플리케이션 계층 모두 Account 클래스에 접근해야 합니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "active",
            "items": [
              {
                "id": "ctrl-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": false
          },
          "adapter-account": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "usecase",
          "kind": "data",
          "label": "Account",
          "description": "`AccountController`가 Account 객체를 인자로 `SendMoneyUseCase`를 호출한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-8259n1",
                    "label": "Account",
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
          "from": "usecase",
          "to": "svc",
          "kind": "data",
          "label": "Account",
          "description": "서비스가 같은 Account를 그대로 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-8259n1",
                    "label": "Account",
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
      "title": "매핑하지 않기: 영속성 계층까지 같은 모델이다",
      "detail": [
        "반대쪽의 영속성 계층과 애플리케이션 계층도 같은 관계입니다. 모든 계층이 같은 모델을 사용하므로 계층 간 매핑을 전혀 할 필요가 없습니다."
      ],
      "note": "간단한 CRUD 유스케이스처럼 모든 계층이 정확히 같은 구조의, 정확히 같은 정보를 필요로 한다면 '매핑하지 않기' 전략은 완벽한 선택지입니다.",
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": [
              {
                "id": "ctrl-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": [
              {
                "id": "usecase-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": false
          },
          "adapter-account": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "update",
          "kind": "data",
          "label": "Account",
          "description": "서비스가 같은 Account를 `UpdateAccountStatePort`에 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "items": [
                  {
                    "id": "update-8259n1",
                    "label": "Account",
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
          "from": "update",
          "to": "adapter",
          "kind": "data",
          "label": "Account",
          "description": "`AccountPersistenceAdapter`도 Account를 그대로 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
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
      "title": "매핑하지 않기: Account가 세 계층의 이유로 바뀐다",
      "detail": [
        "웹 계층에서 REST로 모델을 노출시켰다면 JSON으로 직렬화하기 위한 애너테이션을 모델 클래스의 특정 필드에 붙여야 할 수도 있고, ORM 프레임워크를 사용한다면 데이터베이스 매핑을 위한 애너테이션이 필요합니다.",
        "이 경우 Account 클래스는 웹, 애플리케이션, 영속성 계층과 관련된 이유로 변경되어야 하기 때문에 단일 책임 원칙을 위반합니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": [
              {
                "id": "ctrl-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": [
              {
                "id": "adapter-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "account": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": false
          },
          "adapter-account": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "account",
          "kind": "control",
          "label": "JSON 애너테이션",
          "description": "웹 계층이 JSON 직렬화를 위한 애너테이션을 Account에 붙인다",
          "apply": {
            "nodes": {
              "account": {
                "items": [
                  {
                    "id": "account-irxx3k",
                    "label": "JSON 애너테이션",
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
          "from": "adapter",
          "to": "account",
          "kind": "control",
          "label": "ORM 애너테이션",
          "description": "영속성 계층이 데이터베이스 매핑을 위한 애너테이션을 Account에 붙인다",
          "apply": {
            "nodes": {
              "account": {
                "items": [
                  {
                    "id": "account-irxx3k",
                    "label": "JSON 애너테이션",
                    "tone": "warn"
                  },
                  {
                    "id": "account-og4bw2",
                    "label": "ORM 애너테이션",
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
          "from": "account",
          "to": "account",
          "kind": "error",
          "label": "SRP 위반",
          "description": "Account가 세 계층의 이유로 변경되어 단일 책임 원칙을 위반한다",
          "apply": {
            "nodes": {
              "account": {
                "status": "error"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s4",
      "title": "양방향: 웹 모델을 도메인 모델로 매핑해 넘긴다",
      "detail": [
        "두 번째는 각 어댑터가 전용 모델을 가지는 전략입니다. 각 어댑터는 해당 모델을 도메인 모델로, 도메인 모델을 해당 모델로 매핑할 책임을 가집니다.",
        "웹 계층에서는 웹 모델을 인커밍 포트에서 필요한 도메인 모델로 매핑합니다. 포트는 여전히 도메인 모델(Account)을 입력으로 사용합니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "active",
            "items": [
              {
                "id": "ctrl-p4dx07",
                "label": "웹 모델",
                "tone": "new"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "data",
          "label": "웹 모델 → Account",
          "description": "`AccountController`가 웹 모델을 도메인 모델 Account로 매핑한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-p4dx07",
                    "label": "웹 모델",
                    "tone": "new"
                  },
                  {
                    "id": "ctrl-8259n1",
                    "label": "Account",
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
          "from": "ctrl",
          "to": "usecase",
          "kind": "data",
          "label": "Account",
          "description": "웹 계층이 매핑한 Account로 `SendMoneyUseCase`를 호출한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-8259n1",
                    "label": "Account",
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
          "from": "usecase",
          "to": "svc",
          "kind": "data",
          "label": "Account",
          "description": "서비스가 도메인 모델 Account를 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-8259n1",
                    "label": "Account",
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
      "title": "양방향: 영속성 어댑터가 자기 모델로 매핑한다",
      "detail": [
        "영속성 계층은 아웃고잉 포트가 사용하는 도메인 모델과 영속성 모델 간의 매핑을 같은 방식으로 담당합니다.",
        "각 계층이 전용 모델을 가지고 있기 때문에 한 계층이 전용 모델을 변경하더라도 다른 계층에는 영향이 없고, JSON이나 ORM 매핑 애너테이션이 없는 깨끗한 도메인 모델을 유지할 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": [
              {
                "id": "ctrl-p4dx07",
                "label": "웹 모델",
                "tone": "new"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "update",
          "kind": "data",
          "label": "Account",
          "description": "서비스가 도메인 모델 Account를 `UpdateAccountStatePort`에 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "items": [
                  {
                    "id": "update-8259n1",
                    "label": "Account",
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
          "from": "update",
          "to": "adapter",
          "kind": "data",
          "label": "Account",
          "description": "영속성 어댑터가 포트에서 Account를 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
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
          "from": "adapter",
          "to": "adapter",
          "kind": "data",
          "label": "Account → 영속성 모델",
          "description": "영속성 어댑터가 Account를 영속성 모델로 매핑한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
                    "tone": "default"
                  },
                  {
                    "id": "adapter-1qbwdsb",
                    "label": "영속성 모델",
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
      "title": "양방향: 돌아온 도메인 객체를 다시 웹 모델로",
      "detail": [
        "웹 계층은 인커밍 포트가 반환한 도메인 객체를 다시 웹 모델로 매핑합니다. 두 계층 모두 양방향으로 매핑하기 때문에 '양방향' 매핑이라고 부릅니다.",
        "다만 보일러플레이트 코드가 많이 생기고, 인커밍 포트와 아웃고잉 포트가 도메인 객체를 입력 파라미터와 반환값으로 사용하기 때문에 도메인 모델이 바깥쪽 계층의 요구에 따른 변경에 취약해집니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": [
              {
                "id": "adapter-1qbwdsb",
                "label": "영속성 모델",
                "tone": "new"
              }
            ]
          },
          "account": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "usecase",
          "kind": "response",
          "label": "Account",
          "description": "서비스가 도메인 객체 Account를 반환한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-8259n1",
                    "label": "Account",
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
          "from": "usecase",
          "to": "ctrl",
          "kind": "response",
          "label": "Account",
          "description": "인커밍 포트가 반환한 Account가 웹 계층으로 돌아온다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-8259n1",
                    "label": "Account",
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
          "from": "ctrl",
          "to": "ctrl",
          "kind": "data",
          "label": "Account → 웹 모델",
          "description": "`AccountController`가 Account를 다시 웹 모델로 매핑한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-p4dx07",
                    "label": "웹 모델",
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
      "id": "s7",
      "title": "완전: 웹 계층이 입력을 커맨드로 매핑한다",
      "detail": [
        "세 번째는 각 연산마다 별도의 입출력 모델을 사용하는 전략입니다. 계층 경계를 넘어 통신할 때 도메인 모델 대신 `SendMoneyUseCase` 포트의 입력 모델로 동작하는 `SendMoneyCommand`처럼 각 작업에 특화된 모델을 사용합니다.",
        "웹 계층은 입력을 애플리케이션 계층의 커맨드 객체로 매핑할 책임을 가지고, 커맨드는 유스케이스마다 전용 필드와 유효성 검증 로직을 가집니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "active",
            "items": [
              {
                "id": "ctrl-p4dx07",
                "label": "웹 모델",
                "tone": "new"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "data",
          "label": "웹 모델 → 커맨드",
          "description": "`AccountController`가 입력을 `SendMoneyCommand`로 매핑한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-p4dx07",
                    "label": "웹 모델",
                    "tone": "new"
                  },
                  {
                    "id": "ctrl-1ofg4kz",
                    "label": "SendMoneyCommand",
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
          "from": "ctrl",
          "to": "usecase",
          "kind": "data",
          "label": "SendMoneyCommand",
          "description": "웹 계층이 `SendMoneyCommand`로 `SendMoneyUseCase`를 호출한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-1ofg4kz",
                    "label": "SendMoneyCommand",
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
          "from": "usecase",
          "to": "svc",
          "kind": "data",
          "label": "SendMoneyCommand",
          "description": "서비스가 도메인 모델 대신 연산 전용 커맨드를 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1ofg4kz",
                    "label": "SendMoneyCommand",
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
      "title": "완전: 애플리케이션 계층이 커맨드를 매핑한다",
      "detail": [
        "애플리케이션 계층은 커맨드 객체를 유스케이스에 따라 도메인 모델을 변경하기 위해 필요한 무언가로 매핑할 책임을 가집니다. 아웃고잉 포트 쪽도 `UpdateAccountStateCommand` 같은 연산 전용 모델을 입력으로 받습니다.",
        "한 계층을 여러 개의 커맨드로 매핑하려면 더 많은 코드가 필요하지만, 여러 유스케이스의 요구사항을 함께 다뤄야 하는 매핑에 비해 구현하고 유지보수하기 훨씬 쉽습니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1ofg4kz",
                "label": "SendMoneyCommand",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "account",
          "kind": "control",
          "label": "도메인 모델 변경",
          "description": "서비스가 커맨드를 도메인 모델을 변경하는 데 필요한 무언가로 매핑한다",
          "apply": {
            "nodes": {
              "account": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "update",
          "kind": "data",
          "label": "UpdateAccountStateCommand",
          "description": "서비스가 `UpdateAccountStatePort`에 `UpdateAccountStateCommand`를 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "items": [
                  {
                    "id": "update-1tjwplq",
                    "label": "UpdateAccountStateCommand",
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
          "from": "update",
          "to": "adapter",
          "kind": "data",
          "label": "UpdateAccountStateCommand",
          "description": "영속성 어댑터가 연산 전용 커맨드를 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-1tjwplq",
                    "label": "UpdateAccountStateCommand",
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
      "title": "완전: 출력은 도메인 객체를 그대로 써도 된다",
      "detail": [
        "책에서는 이 매핑 전략을 전역 패턴으로는 추천하지 않습니다. 연산의 입력 모델에 대해서만 이 매핑을 사용하고, 도메인 객체를 그대로 출력 모델로 사용하는 것도 좋습니다.",
        "`SendMoneyUseCase`가 업데이트된 잔고를 가진 Account 객체를 그대로 반환하는 경우가 이에 해당합니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "usecase",
          "kind": "response",
          "label": "Account",
          "description": "서비스가 업데이트된 잔고를 가진 Account를 그대로 반환한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-8259n1",
                    "label": "Account",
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
          "from": "usecase",
          "to": "ctrl",
          "kind": "response",
          "label": "Account",
          "description": "`SendMoneyUseCase`가 Account를 출력 모델로 웹 계층에 돌려준다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-8259n1",
                    "label": "Account",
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
      "title": "단방향: 모든 모델이 상태 인터페이스를 구현한다",
      "detail": [
        "네 번째는 모든 계층의 모델이 같은 인터페이스를 구현하는 전략입니다. 이 인터페이스는 관련 있는 특성에 대한 getter 메서드를 제공해서 도메인 모델의 상태를 캡슐화합니다.",
        "바깥 계층에서 애플리케이션 계층으로 전달하는 객체들도 이 상태 인터페이스를 구현하고 있습니다. 애플리케이션 계층에서는 이 객체를 실제 도메인 모델로 매핑해서 도메인 모델의 행동에 접근합니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "active",
            "items": [
              {
                "id": "ctrl-p4dx07",
                "label": "웹 모델",
                "tone": "new"
              }
            ]
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": [
              {
                "id": "account-1tj4hyl",
                "label": "상태 인터페이스 구현",
                "tone": "committed"
              }
            ]
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "usecase",
          "kind": "data",
          "label": "상태 인터페이스",
          "description": "웹 계층이 상태 인터페이스를 구현한 웹 모델을 넘긴다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-l50963",
                    "label": "상태 인터페이스",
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
          "from": "usecase",
          "to": "svc",
          "kind": "data",
          "label": "상태 인터페이스",
          "description": "서비스가 상태 인터페이스로 객체를 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-l50963",
                    "label": "상태 인터페이스",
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
          "from": "svc",
          "to": "account",
          "kind": "data",
          "label": "Account로 매핑",
          "description": "애플리케이션 계층이 받은 객체를 실제 도메인 모델로 매핑해 행동에 접근한다",
          "apply": {
            "nodes": {
              "account": {
                "status": "active"
              },
              "svc": {
                "items": [
                  {
                    "id": "svc-8259n1",
                    "label": "Account",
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
      "title": "단방향: 바깥으로는 매핑 없이 넘긴다",
      "detail": [
        "도메인 객체가 인커밍/아웃고잉 포트가 기대하는 상태 인터페이스를 구현하고 있기 때문에, 도메인 객체를 바깥 계층으로 전달할 때는 매핑 없이 전달할 수 있습니다.",
        "한 계층이 다른 계층으로부터 객체를 받으면 해당 계층에서 이용할 수 있도록 다른 무언가로 매핑합니다. 각 계층은 한 방향으로만 매핑하고, 그래서 '단방향' 매핑 전략이라고 부릅니다."
      ],
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": [
              {
                "id": "account-1tj4hyl",
                "label": "상태 인터페이스 구현",
                "tone": "committed"
              }
            ]
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "update",
          "kind": "data",
          "label": "Account",
          "description": "서비스가 상태 인터페이스를 구현한 Account를 매핑 없이 아웃고잉 포트에 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "items": [
                  {
                    "id": "update-l50963",
                    "label": "상태 인터페이스",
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
          "from": "update",
          "to": "adapter",
          "kind": "data",
          "label": "상태 인터페이스",
          "description": "영속성 어댑터가 상태 인터페이스로 객체를 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-l50963",
                    "label": "상태 인터페이스",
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
          "from": "adapter",
          "to": "adapter",
          "kind": "data",
          "label": "영속성 모델로",
          "description": "영속성 어댑터가 받은 객체를 자기가 쓸 영속성 모델로 매핑한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-1qbwdsb",
                    "label": "영속성 모델",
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
      "title": "단방향: 읽기 전용 연산은 웹 모델로 매핑하지 않는다",
      "detail": [
        "이 전략은 계층 간의 모델이 비슷할 때 가장 효과적입니다. 읽기 전용 연산은 상태 인터페이스가 필요한 모든 정보를 제공하기 때문에, 웹 계층에서 전용 모델로 매핑할 필요가 전혀 없습니다.",
        "다만 매핑이 계층을 넘나들며 퍼져 있기 때문에, 이 전략은 다른 전략에 비해 개념적으로 어렵습니다."
      ],
      "note": "책의 답은 '그때그때 다르다'입니다. 빠르게 코드를 짤 수 있는 간단한 전략으로 시작해서 계층 간 결합을 떼어 내는 데 도움이 되는 복잡한 전략으로 갈아타는 것도 괜찮은 방법입니다.",
      "enter": {
        "nodes": {
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "usecase": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "default"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "account": {
            "status": "idle",
            "items": [
              {
                "id": "account-1tj4hyl",
                "label": "상태 인터페이스 구현",
                "tone": "committed"
              }
            ]
          }
        },
        "edges": {
          "ctrl-account": {
            "hidden": true
          },
          "adapter-account": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "usecase",
          "kind": "response",
          "label": "상태 인터페이스",
          "description": "서비스가 상태 인터페이스를 구현한 Account를 반환한다",
          "apply": {
            "nodes": {
              "usecase": {
                "items": [
                  {
                    "id": "usecase-l50963",
                    "label": "상태 인터페이스",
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
          "from": "usecase",
          "to": "ctrl",
          "kind": "response",
          "label": "상태 인터페이스",
          "description": "웹 계층이 상태 인터페이스를 그대로 받는다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-l50963",
                    "label": "상태 인터페이스",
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
          "from": "ctrl",
          "to": "ctrl",
          "kind": "ack",
          "label": "매핑 없음",
          "description": "웹 계층이 전용 모델로 매핑하지 않고 필요한 정보를 바로 읽는다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-l50963",
                    "label": "상태 인터페이스",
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
      "매핑하지 않기는 모든 계층이 같은 Account를 쓰므로 매핑 코드가 없지만, JSON·ORM 애너테이션이 붙어 단일 책임 원칙을 위반합니다. 모든 계층이 같은 구조·같은 정보를 쓰면 완벽한 선택지입니다.",
      "양방향은 어댑터마다 전용 모델을 두고 도메인 모델과 서로 매핑해 깨끗한 도메인 모델을 지키지만, 포트에서 도메인 모델이 경계를 넘어 바깥 요구에 따른 변경에 취약합니다.",
      "완전 매핑은 `SendMoneyCommand` 같은 연산 전용 모델이 경계를 넘습니다. 매핑 코드가 더 필요해 전역 패턴으로는 추천하지 않고, 입력 모델에만 적용해도 됩니다.",
      "단방향은 모든 계층의 모델이 상태 인터페이스를 구현하고, 객체를 받은 계층만 한 방향으로 매핑합니다. 계층 간 모델이 비슷할 때 효과적이지만 개념적으로 어렵습니다.",
      "어느 전략도 철칙이 아니며, 유스케이스마다 좁은 포트를 쓰면 유스케이스마다 다른 매핑 전략을 고를 수 있습니다."
    ]
  }
}

export default lesson
