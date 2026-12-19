// 5장 웹 어댑터 구현하기 — 사실은 content/clean-arch-05-web-adapter/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "clean-arch-05-web-adapter",
  "category": "clean-architecture",
  "order": 5,
  "title": "[만들면서 배우는 클린 아키텍처] 웹 어댑터 구현하기",
  "subtitle": "HTTP 요청이 웹 어댑터에서 자바 객체로 매핑되고 검증을 거쳐 입력 모델로 바뀐 뒤 입력 포트로 유스케이스를 호출하고, 출력이 HTTP 응답으로 돌아가는 흐름을 따라갑니다.",
  "nodes": [
    {
      "id": "client",
      "label": "호출자",
      "kind": "browser",
      "x": 90,
      "y": 311,
      "w": 150,
      "sublabel": "HTTP 요청"
    },
    {
      "id": "ctrl",
      "label": "SendMoneyController",
      "kind": "app",
      "x": 325,
      "y": 311,
      "w": 250,
      "sublabel": "웹 어댑터"
    },
    {
      "id": "cmd",
      "label": "SendMoneyCommand",
      "kind": "code",
      "x": 325,
      "y": 505,
      "w": 235,
      "sublabel": "유스케이스의 입력 모델"
    },
    {
      "id": "port",
      "label": "SendMoneyUseCase",
      "kind": "code",
      "x": 610,
      "y": 311,
      "w": 225,
      "sublabel": "입력 포트"
    },
    {
      "id": "svc",
      "label": "SendMoneyService",
      "kind": "app",
      "x": 875,
      "y": 311,
      "w": 215,
      "sublabel": "포트 뒤의 구현체"
    }
  ],
  "edges": [
    {
      "id": "client-ctrl",
      "from": "client",
      "to": "ctrl"
    },
    {
      "id": "ctrl-cmd",
      "from": "ctrl",
      "to": "cmd"
    },
    {
      "id": "ctrl-port",
      "from": "ctrl",
      "to": "port"
    },
    {
      "id": "svc-port",
      "from": "svc",
      "to": "port",
      "dashed": true
    }
  ],
  "intro": {
    "problem": "웹 어댑터와 애플리케이션 코어 사이의 경계가 흐려지면 HTTP와 관련된 것이 애플리케이션 계층으로 스며들고, 계좌 연산을 하나의 컨트롤러에 모으면 클래스와 테스트 코드가 함께 커지고 모델을 공유하게 됩니다.",
    "why": [
      "애플리케이션 계층은 웹 어댑터가 통신할 수 있는 입력 포트를 제공합니다. 서비스는 이 포트를 구현하고 웹 어댑터는 이 포트를 호출하므로, 두 쪽 모두 애플리케이션 계층의 포트를 바라봅니다.",
      "웹 어댑터는 HTTP 요청을 자바 객체로 매핑하고, 권한 검사와 입력 유효성 검증을 거쳐 유스케이스의 입력 모델로 바꾼 뒤 유스케이스를 호출합니다. HTTP는 웹 어댑터 안에서만 다루고, 애플리케이션 코어에는 입력 포트를 통한 호출만 전달됩니다."
    ],
    "goals": [
      "웹 어댑터와 서비스가 모두 입력 포트를 향하는 의존성",
      "HTTP 요청에서 입력 모델까지 웹 어댑터가 하는 일",
      "중간에 실패했을 때 에러 메시지로 바꾸는 경로",
      "출력을 HTTP 응답으로 돌려보내는 마지막 단계",
      "하나의 컨트롤러와 연산별 컨트롤러의 차이"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "웹 어댑터와 서비스가 모두 포트를 바라본다",
      "detail": [
        "송금하기 예제에서 웹 어댑터의 `SendMoneyController`는 입력 포트 `SendMoneyUseCase`를 호출하고, 애플리케이션 서비스 `SendMoneyService`는 같은 포트를 구현합니다. 웹 어댑터와 서비스가 모두 애플리케이션 계층에 있는 포트를 바라보므로 의존성 역전 원칙이 적용된 것입니다.",
        "어댑터와 유스케이스 사이에 간접 계층을 넣는 이유는 포트가 애플리케이션 코어가 외부 세계와 통신할 수 있는 곳에 대한 명세이기 때문입니다. 포트를 적절한 곳에 위치시키면 외부와 어떤 통신이 일어나고 있는지 정확히 알 수 있습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "active",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "port",
          "kind": "control",
          "label": "호출",
          "description": "`SendMoneyController`가 입력 포트 `SendMoneyUseCase`를 호출하도록 의존한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "port",
          "kind": "control",
          "label": "구현",
          "description": "`SendMoneyService`가 같은 입력 포트를 구현한다",
          "apply": {
            "nodes": {
              "port": {
                "items": [
                  {
                    "id": "port-12rulz1",
                    "label": "두 쪽 모두 포트에 의존",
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
      "title": "HTTP 요청을 받아 자바 객체로 매핑한다",
      "detail": [
        "웹 어댑터는 먼저 URL, 경로, HTTP 메서드, 콘텐츠 타입처럼 특정 기준을 만족하는 HTTP 요청을 수신하고, 요청의 파라미터와 콘텐츠를 객체로 역직렬화합니다.",
        "송금하기 컨트롤러는 `@PostMapping`으로 송금 경로를 받고, 경로 변수 `sourceAccountId`, `targetAccountId`, `amount`를 `Long` 값으로 받습니다."
      ],
      "code": "@PostMapping(path = \"/accounts/send/{sourceAccountId}/{targetAccountId}/{amount}\")\nvoid sendMoney(\n\t\t@PathVariable(\"sourceAccountId\") Long sourceAccountId,\n\t\t@PathVariable(\"targetAccountId\") Long targetAccountId,\n\t\t@PathVariable(\"amount\") Long amount) {",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "active",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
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
          "to": "ctrl",
          "kind": "request",
          "label": "POST 송금 요청",
          "description": "호출자가 송금 경로로 POST 요청을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "data",
          "label": "경로 변수 3개",
          "description": "`SendMoneyController`가 경로 변수 세 개를 `Long` 값으로 받는다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-1g2qfd9",
                    "label": "sourceAccountId",
                    "tone": "default"
                  },
                  {
                    "id": "ctrl-5x3qfr",
                    "label": "targetAccountId",
                    "tone": "default"
                  },
                  {
                    "id": "ctrl-1bnc9y0",
                    "label": "amount",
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
      "title": "권한을 검사하고 입력을 검증한다",
      "detail": [
        "다음으로 권한을 검사하고, 웹 어댑터의 입력 모델을 유스케이스의 입력 모델로 변환할 수 있는지 검증합니다. 이 변환을 방해하는 모든 것이 유효성 검증 에러입니다.",
        "검증을 통과하면 변환된 입력 모델로 특정 유스케이스를 호출하는 다음 책임으로 이어집니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "active",
            "items": [
              {
                "id": "ctrl-1g2qfd9",
                "label": "sourceAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-5x3qfr",
                "label": "targetAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-1bnc9y0",
                "label": "amount",
                "tone": "default"
              }
            ]
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "control",
          "label": "권한 검사",
          "description": "웹 어댑터가 요청의 권한을 검사한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "control",
          "label": "입력 유효성 검증",
          "description": "웹 어댑터가 입력을 유스케이스의 입력 모델로 변환할 수 있는지 확인한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-1g2qfd9",
                    "label": "sourceAccountId",
                    "tone": "default"
                  },
                  {
                    "id": "ctrl-5x3qfr",
                    "label": "targetAccountId",
                    "tone": "default"
                  },
                  {
                    "id": "ctrl-1bnc9y0",
                    "label": "amount",
                    "tone": "default"
                  },
                  {
                    "id": "ctrl-1onfh6y",
                    "label": "검증 통과",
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
      "title": "실패하면 에러 메시지로 바꿔 돌려준다",
      "detail": [
        "이 과정에서 한 군데서라도 문제가 생기면 예외를 던지고, 웹 어댑터는 이 에러를 호출자에게 보여 줄 메시지로 변환해야 합니다.",
        "실패한 요청은 입력 포트를 거치지 않으므로 애플리케이션 코어까지 가지 않습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "active",
            "items": [
              {
                "id": "ctrl-1g2qfd9",
                "label": "sourceAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-5x3qfr",
                "label": "targetAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-1bnc9y0",
                "label": "amount",
                "tone": "default"
              }
            ]
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "error",
          "label": "예외",
          "description": "웹 어댑터의 한 단계에서 문제가 생겨 예외가 발생한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "error"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "client",
          "kind": "error",
          "label": "에러 메시지",
          "description": "웹 어댑터가 에러를 호출자에게 보여 줄 메시지로 변환해 돌려준다",
          "apply": {
            "nodes": {
              "client": {
                "items": [
                  {
                    "id": "client-1cx4e5w",
                    "label": "에러 메시지",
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
      "title": "입력을 유스케이스의 입력 모델로 매핑한다",
      "detail": [
        "검증을 통과한 값은 유스케이스의 입력 모델로 매핑합니다. `SendMoneyController`는 경로 변수를 `new AccountId(sourceAccountId)`, `new AccountId(targetAccountId)`, `Money.of(amount)`로 바꿔 `SendMoneyCommand`를 만듭니다.",
        "각 컨트롤러는 이렇게 원시값을 받아도 되고, `CreateAccountResource`나 `UpdateAccountResource`처럼 컨트롤러 자체의 모델을 가져도 됩니다."
      ],
      "code": "SendMoneyCommand command = new SendMoneyCommand(\n\t\tnew AccountId(sourceAccountId),\n\t\tnew AccountId(targetAccountId),\n\t\tMoney.of(amount));",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "active",
            "items": [
              {
                "id": "ctrl-1g2qfd9",
                "label": "sourceAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-5x3qfr",
                "label": "targetAccountId",
                "tone": "default"
              },
              {
                "id": "ctrl-1bnc9y0",
                "label": "amount",
                "tone": "default"
              },
              {
                "id": "ctrl-1onfh6y",
                "label": "검증 통과",
                "tone": "committed"
              }
            ]
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "cmd",
          "kind": "data",
          "label": "값 객체로 변환",
          "description": "`SendMoneyController`가 경로 변수를 `AccountId`와 `Money`로 바꿔 `SendMoneyCommand`를 만든다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": []
              },
              "cmd": {
                "status": "active",
                "items": [
                  {
                    "id": "cmd-17upk9g",
                    "label": "출금 AccountId",
                    "tone": "new"
                  },
                  {
                    "id": "cmd-1i5xf0r",
                    "label": "입금 AccountId",
                    "tone": "new"
                  },
                  {
                    "id": "cmd-18ddb4",
                    "label": "Money",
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
      "title": "입력 포트로 유스케이스를 호출한다",
      "detail": [
        "컨트롤러는 `sendMoneyUseCase.sendMoney(command)`로 입력 포트만 호출합니다. 서비스 구현체는 컨트롤러가 직접 알지 못하고, 포트 뒤의 `SendMoneyService`가 유스케이스를 실행합니다.",
        "이때 HTTP와 관련된 것은 애플리케이션 계층으로 침투해서는 안 됩니다. 애플리케이션 코어가 HTTP를 알게 되면, HTTP를 사용하지 않는 다른 인커밍 어댑터의 요청에 대해 같은 도메인 로직을 수행할 수 있는 선택지를 잃게 됩니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "active",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": [
              {
                "id": "cmd-17upk9g",
                "label": "출금 AccountId",
                "tone": "new"
              },
              {
                "id": "cmd-1i5xf0r",
                "label": "입금 AccountId",
                "tone": "new"
              },
              {
                "id": "cmd-18ddb4",
                "label": "Money",
                "tone": "new"
              }
            ]
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "port",
          "kind": "request",
          "label": "sendMoney(command)",
          "description": "`SendMoneyController`가 입력 포트 `SendMoneyUseCase`에 `SendMoneyCommand`를 넘긴다",
          "apply": {
            "nodes": {
              "cmd": {
                "items": []
              },
              "port": {
                "status": "active",
                "items": [
                  {
                    "id": "port-1ofg4kz",
                    "label": "SendMoneyCommand",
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
          "from": "port",
          "to": "svc",
          "kind": "request",
          "label": "유스케이스 실행",
          "description": "입력 포트 뒤의 `SendMoneyService`가 유스케이스를 실행한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-y4wbd4",
                    "label": "HTTP를 모름",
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
      "title": "출력을 HTTP로 매핑해 응답한다",
      "detail": [
        "유스케이스가 끝나면 웹 어댑터는 유스케이스의 출력을 HTTP로 매핑하고 HTTP 응답을 반환합니다.",
        "요청 매핑부터 입력 모델 매핑까지, 그리고 출력 매핑과 응답 반환은 모두 웹 어댑터 안에서 끝납니다. 애플리케이션 코어에는 입력 포트를 통한 호출만 전달됩니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "웹 어댑터",
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": [
              {
                "id": "port-1ofg4kz",
                "label": "SendMoneyCommand",
                "tone": "new"
              }
            ]
          },
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-y4wbd4",
                "label": "HTTP를 모름",
                "tone": "committed"
              }
            ]
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "port",
          "kind": "response",
          "label": "출력",
          "description": "`SendMoneyService`가 유스케이스의 출력을 돌려준다",
          "apply": {
            "nodes": {
              "port": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "port",
          "to": "ctrl",
          "kind": "response",
          "label": "출력",
          "description": "입력 포트를 거쳐 출력이 웹 어댑터로 돌아온다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active"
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
          "label": "출력을 HTTP로",
          "description": "웹 어댑터가 유스케이스의 출력을 HTTP로 매핑한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "ctrl",
          "to": "client",
          "kind": "response",
          "label": "HTTP 응답",
          "description": "웹 어댑터가 호출자에게 HTTP 응답을 반환한다",
          "apply": {
            "nodes": {
              "client": {
                "items": [
                  {
                    "id": "client-wg97x8",
                    "label": "HTTP 응답",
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
      "id": "s8",
      "title": "연산을 하나의 컨트롤러에 모으면 커진다",
      "detail": [
        "계좌와 관련된 연산을 하나의 `AccountController`에 모으면 `GetAccountBalanceQuery`, `ListAccountsQuery`, `LoadAccountQuery`, `SendMoneyUseCase`, `CreateAccountUseCase`를 모두 가지게 됩니다. 계좌 리소스와 관련된 모든 것이 한 클래스에 있어 괜찮아 보이지만, 클래스는 시간이 지나면서 커지기 쉽고 그에 해당하는 테스트 코드도 많아집니다.",
        "또 모든 연산을 하나의 컨트롤러에 넣으면 데이터 구조의 재활용을 촉진합니다. 많은 연산이 `AccountResource` 모델 클래스를 공유하는데, id는 create 연산에서는 필요 없기 때문에 도움이 되기보다는 헷갈릴 수 있습니다."
      ],
      "note": "컨트롤러가 200줄만 되어도 50줄짜리 컨트롤러를 파악하는 것보다 어렵습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "AccountController",
            "sublabel": "계좌 연산을 한 클래스에",
            "status": "active",
            "items": [
              {
                "id": "ctrl-6iuxhf",
                "label": "GetAccountBalanceQuery",
                "tone": "default"
              },
              {
                "id": "ctrl-q1ceas",
                "label": "ListAccountsQuery",
                "tone": "default"
              },
              {
                "id": "ctrl-1wqleip",
                "label": "LoadAccountQuery",
                "tone": "default"
              },
              {
                "id": "ctrl-1696c73",
                "label": "SendMoneyUseCase",
                "tone": "default"
              },
              {
                "id": "ctrl-1qzoz3a",
                "label": "CreateAccountUseCase",
                "tone": "default"
              }
            ]
          },
          "cmd": {
            "status": "removed",
            "items": []
          },
          "port": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "client",
          "to": "ctrl",
          "kind": "request",
          "label": "GET /accounts",
          "description": "호출자가 계좌 목록을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "client",
          "to": "ctrl",
          "kind": "request",
          "label": "GET 계좌 하나",
          "description": "호출자가 계좌 하나를 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "client",
          "to": "ctrl",
          "kind": "request",
          "label": "GET 잔고",
          "description": "호출자가 계좌 잔고를 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "error",
          "label": "AccountResource 공유",
          "description": "`AccountController`의 여러 연산이 `AccountResource` 모델을 공유한다"
        }
      ]
    },
    {
      "id": "s9",
      "title": "연산마다 작은 컨트롤러를 둔다",
      "detail": [
        "그래서 책에서는 각 연산에 대해 가급적 별도의 패키지 안에 별도의 컨트롤러를 만드는 방식을 선호합니다. 송금하기만 맡는 `SendMoneyController`는 `SendMoneyUseCase` 하나만 가지고, 전용 모델 클래스는 컨트롤러의 패키지에 대해 private으로 선언할 수 있어 실수로 다른 곳에서 재사용될 일이 없습니다.",
        "작은 클래스들은 더 파악하기 쉽고, 더 테스트하기 쉬우며, 두 명의 개발자가 서로 다른 연산에 대한 코드를 작성해도 병합 충돌이 일어나지 않습니다."
      ],
      "note": "컨트롤러명과 서비스명도 잘 생각해 봐야 합니다. 예를 들어 `CreateAccount`보다는 `RegisterAccount`가 더 나은 이름일 수 있습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "label": "SendMoneyController",
            "sublabel": "송금 연산만",
            "status": "active",
            "items": [
              {
                "id": "ctrl-1696c73",
                "label": "SendMoneyUseCase",
                "tone": "committed"
              }
            ]
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "port": {
            "status": "idle",
            "items": []
          },
          "svc": {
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
          "to": "ctrl",
          "kind": "request",
          "label": "POST 송금 요청",
          "description": "호출자가 송금 경로로 POST 요청을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "port",
          "kind": "request",
          "label": "sendMoney",
          "description": "`SendMoneyController`가 자기 포트 `SendMoneyUseCase` 하나만 호출한다",
          "apply": {
            "nodes": {
              "port": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "port",
          "to": "svc",
          "kind": "request",
          "label": "유스케이스 실행",
          "description": "`SendMoneyService`가 송금 유스케이스를 실행한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "웹 어댑터는 입력 포트를 호출하고 서비스는 같은 포트를 구현해, 두 쪽 모두 애플리케이션 계층의 포트를 바라봅니다.",
      "웹 어댑터는 HTTP 요청을 자바 객체로 매핑하고, 권한 검사와 입력 유효성 검증을 거쳐 입력 모델로 바꾼 뒤 유스케이스를 호출하고, 출력을 HTTP로 매핑해 응답합니다.",
      "한 군데서라도 문제가 생기면 예외를 던지고, 웹 어댑터가 호출자에게 보여 줄 에러 메시지로 변환합니다.",
      "HTTP와 관련된 것은 애플리케이션 계층으로 침투해서는 안 됩니다. 그래야 HTTP를 쓰지 않는 다른 인커밍 어댑터도 같은 도메인 로직을 쓸 수 있습니다.",
      "연산마다 별도 패키지의 작은 컨트롤러를 두면 파악과 테스트가 쉬워지고, 전용 모델이 다른 곳에서 재사용될 일이 없으며 동시 작업도 쉬워집니다."
    ]
  }
}

export default lesson
