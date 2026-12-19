// 4장 유스케이스 구현하기 — 사실은 content/clean-arch-04-usecase/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "clean-arch-04-usecase",
  "category": "clean-architecture",
  "order": 4,
  "title": "[만들면서 배우는 클린 아키텍처] 유스케이스 구현하기",
  "subtitle": "송금하기 유스케이스가 입력 모델을 받아 검증하고, 계좌를 불러와 출금·입금으로 모델 상태를 바꾼 뒤 아웃고잉 포트로 저장하고 결과를 돌려주는 흐름을 따라갑니다.",
  "nodes": [
    {
      "id": "adapter",
      "label": "인커밍 어댑터",
      "kind": "app",
      "x": 100,
      "y": 311,
      "w": 160,
      "sublabel": "입력을 넘기는 쪽"
    },
    {
      "id": "cmd",
      "label": "SendMoneyCommand",
      "kind": "code",
      "x": 270,
      "y": 110,
      "w": 235,
      "sublabel": "입력 모델"
    },
    {
      "id": "svc",
      "label": "SendMoneyService",
      "kind": "app",
      "x": 430,
      "y": 311,
      "w": 275,
      "sublabel": "SendMoneyUseCase 구현"
    },
    {
      "id": "src",
      "label": "출금 계좌",
      "kind": "entity",
      "x": 610,
      "y": 110,
      "w": 170,
      "sublabel": "Account"
    },
    {
      "id": "tgt",
      "label": "입금 계좌",
      "kind": "entity",
      "x": 610,
      "y": 510,
      "w": 170,
      "sublabel": "Account"
    },
    {
      "id": "load",
      "label": "LoadAccountPort",
      "kind": "code",
      "x": 870,
      "y": 110,
      "w": 200,
      "sublabel": "아웃고잉 포트"
    },
    {
      "id": "lock",
      "label": "AccountLock",
      "kind": "code",
      "x": 870,
      "y": 311,
      "w": 180,
      "sublabel": "아웃고잉 포트"
    },
    {
      "id": "update",
      "label": "UpdateAccountStatePort",
      "kind": "code",
      "x": 860,
      "y": 510,
      "w": 260,
      "sublabel": "아웃고잉 포트"
    }
  ],
  "edges": [
    {
      "id": "adapter-cmd",
      "from": "adapter",
      "to": "cmd"
    },
    {
      "id": "cmd-svc",
      "from": "cmd",
      "to": "svc"
    },
    {
      "id": "adapter-svc",
      "from": "adapter",
      "to": "svc"
    },
    {
      "id": "svc-src",
      "from": "svc",
      "to": "src"
    },
    {
      "id": "svc-tgt",
      "from": "svc",
      "to": "tgt"
    },
    {
      "id": "svc-load",
      "from": "svc",
      "to": "load"
    },
    {
      "id": "svc-lock",
      "from": "svc",
      "to": "lock"
    },
    {
      "id": "svc-update",
      "from": "svc",
      "to": "update"
    }
  ],
  "intro": {
    "problem": "모든 유스케이스를 한 서비스 클래스에 넣으면 넓은 서비스가 되고, 입력 검증을 호출하는 어댑터에만 맡기면 유효하지 않은 입력값이 코어로 들어와 모델의 상태를 해칠 수 있습니다.",
    "why": [
      "유스케이스는 입력을 받고, 비즈니스 규칙을 검증하고, 모델 상태를 조작하고, 출력을 반환하는 단계를 따릅니다. 송금하기는 이 단계를 유스케이스별로 분리된 `SendMoneyService`가 맡고, 이 서비스는 인커밍 포트 `SendMoneyUseCase`를 구현합니다.",
      "입력 유효성은 입력 모델 `SendMoneyCommand`가 만들어지는 순간 검사하고, \"출금 계좌는 초과 출금되어서는 안 된다.\" 같은 비즈니스 규칙은 도메인 엔티티 `Account` 안에서 검증합니다."
    ],
    "goals": [
      "입력 모델이 생성자에서 스스로 검증하는 모습",
      "아웃고잉 포트로 계좌를 불러오고 잠그는 순서",
      "출금이 비즈니스 규칙에 걸려 false를 돌려줄 때의 흐름",
      "바뀐 활동을 저장하고 출력을 반환하는 마지막 단계",
      "읽기 전용 쿼리 서비스가 아웃고잉 포트만 거치는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "유스케이스는 네 단계를 따른다",
      "detail": [
        "유스케이스는 인커밍 어댑터로부터 입력을 받고, 비즈니스 규칙을 검증할 책임이 있습니다. 비즈니스 규칙을 충족하면 입력을 기반으로 모델의 상태를 변경하고, 영속성 어댑터가 구현한 포트로 이 상태를 전달해서 저장될 수 있게 합니다.",
        "넓은 서비스 문제를 피하기 위해 송금하기는 유스케이스별로 분리된 서비스인 `SendMoneyService`로 만듭니다. 이 서비스는 인커밍 포트 인터페이스인 `SendMoneyUseCase`를 구현합니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "adapter",
          "to": "svc",
          "kind": "request",
          "label": "1단계 입력",
          "description": "인커밍 어댑터가 유스케이스에 입력을 넘긴다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "src",
          "kind": "control",
          "label": "2단계 규칙 검증",
          "description": "유스케이스가 도메인 모델의 현재 상태로 비즈니스 규칙을 검증한다",
          "apply": {
            "nodes": {
              "src": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "svc",
          "to": "update",
          "kind": "request",
          "label": "3단계 상태 저장",
          "description": "유스케이스가 도메인 객체를 바꾸고 아웃고잉 포트로 저장되게 한다",
          "apply": {
            "nodes": {
              "update": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "adapter",
          "kind": "response",
          "label": "4단계 출력",
          "description": "유스케이스가 호출자에게 출력을 반환한다"
        }
      ]
    },
    {
      "id": "s2",
      "title": "입력 모델이 생성자에서 스스로 검증한다",
      "detail": [
        "송금하기 유스케이스의 입력 모델은 `SendMoneyCommand` 클래스이고, 필드에 `final`을 지정해 불변 필드로 만들었습니다. 유스케이스 API의 일부이기 때문에 인커밍 포트 패키지에 위치합니다.",
        "필드에는 Bean Validation의 `@NotNull`을 붙이고, 생성자 마지막에서 `validateSelf()`를 호출해 이 규칙을 검사합니다. 통과한 입력 모델만 `SendMoneyUseCase`로 전달됩니다."
      ],
      "code": "public SendMoneyCommand(\n        AccountId sourceAccountId,\n        AccountId targetAccountId,\n        Money money) {\n    this.sourceAccountId = sourceAccountId;\n    this.targetAccountId = targetAccountId;\n    this.money = money;\n    this.validateSelf();\n}",
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "active",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "idle",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "adapter",
          "to": "cmd",
          "kind": "data",
          "label": "값을 넘김",
          "description": "인커밍 어댑터가 출금 계좌·입금 계좌·금액으로 `SendMoneyCommand`를 생성한다",
          "apply": {
            "nodes": {
              "cmd": {
                "items": [
                  {
                    "id": "cmd-1g2qfd9",
                    "label": "sourceAccountId",
                    "tone": "new"
                  },
                  {
                    "id": "cmd-5x3qfr",
                    "label": "targetAccountId",
                    "tone": "new"
                  },
                  {
                    "id": "cmd-1pysao",
                    "label": "money",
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
          "from": "cmd",
          "to": "cmd",
          "kind": "control",
          "label": "validateSelf",
          "description": "`SendMoneyCommand` 생성자가 `validateSelf()`로 `@NotNull` 규칙을 검사한다",
          "apply": {
            "nodes": {
              "cmd": {
                "items": [
                  {
                    "id": "cmd-1onfh6y",
                    "label": "검증 통과",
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
          "from": "cmd",
          "to": "svc",
          "kind": "request",
          "label": "sendMoney",
          "description": "통과한 입력 모델이 `SendMoneyUseCase`를 거쳐 `SendMoneyService`에 전달된다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1ofg4kz",
                    "label": "SendMoneyCommand",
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
      "id": "s3",
      "title": "검증에 실패하면 유스케이스에 닿지 않는다",
      "detail": [
        "입력 유효성 검증을 호출하는 어댑터에서 하고 유스케이스에 넘기는 방법도 생각할 수 있지만, 유스케이스에서 필요로 하는 것을 호출자가 모두 검증했다고 믿기는 어렵습니다.",
        "그래서 입력 모델에 있는 유효성 검증 코드로 유스케이스 구현체 주위에 사실상 오류 방지 계층을 만듭니다. 규칙을 위반하면 생성자에서 예외가 발생하고, 유스케이스에는 닿지 않습니다."
      ],
      "note": "입력 유효성 검증은 구문상의 유효성을 검증하므로 모델의 현재 상태에 접근할 필요가 없습니다. \"송금되는 금액은 0보다 커야 한다.\"가 이런 규칙입니다.",
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "active",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "idle",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "adapter",
          "to": "cmd",
          "kind": "data",
          "label": "비어 있는 값",
          "description": "인커밍 어댑터가 비어 있는 값으로 `SendMoneyCommand`를 생성한다",
          "apply": {
            "nodes": {
              "cmd": {
                "items": [
                  {
                    "id": "cmd-168od4s",
                    "label": "비어 있는 필드",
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
          "from": "cmd",
          "to": "cmd",
          "kind": "error",
          "label": "NotNull 위반",
          "description": "`validateSelf()`가 `@NotNull` 규칙 위반을 찾는다",
          "apply": {
            "nodes": {
              "cmd": {
                "status": "error",
                "items": [
                  {
                    "id": "cmd-1uk81av",
                    "label": "규칙 위반",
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
          "from": "cmd",
          "to": "adapter",
          "kind": "error",
          "label": "예외",
          "description": "생성자에서 예외가 발생해 입력 모델이 유스케이스로 전달되지 않는다"
        }
      ]
    },
    {
      "id": "s4",
      "title": "송금 한도를 넘는지 먼저 확인한다",
      "detail": [
        "입력 모델을 받은 서비스는 가장 먼저 `checkThreshold(command)`를 호출합니다. 송금 금액이 `moneyTransferProperties`의 `getMaximumTransferThreshold()`보다 크면 `ThresholdExceededException`을 던집니다.",
        "한도를 넘지 않으면 계좌를 불러오는 다음 단계로 넘어갑니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": [
              {
                "id": "svc-1ofg4kz",
                "label": "SendMoneyCommand",
                "tone": "new"
              }
            ]
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "checkThreshold",
          "description": "`SendMoneyService`가 송금 금액을 최대 송금 한도와 비교한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1ofg4kz",
                    "label": "SendMoneyCommand",
                    "tone": "new"
                  },
                  {
                    "id": "svc-4k6a60",
                    "label": "한도 이내",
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
          "from": "svc",
          "to": "adapter",
          "kind": "error",
          "label": "한도를 넘으면 예외",
          "description": "금액이 한도보다 크면 서비스가 `ThresholdExceededException`을 던진다"
        }
      ]
    },
    {
      "id": "s5",
      "title": "아웃고잉 포트로 두 계좌를 불러온다",
      "detail": [
        "다음으로 계좌를 불러오기 위해 아웃고잉 포트 인터페이스 `LoadAccountPort`를 호출합니다. 기준일 `baselineDate`는 `LocalDateTime.now().minusDays(10)`으로 정하고, 출금 계좌와 입금 계좌를 차례로 불러옵니다.",
        "불러온 `Account`는 실제 계좌의 현재 스냅숏입니다. 모든 활동을 메모리에 올리지 않고 `ActivityWindow` 값 객체에 지난 며칠 혹은 몇 주간의 활동만 보관하며, 총 잔고는 기준 잔고 `baselineBalance`에 활동창의 모든 활동 잔고를 더한 값입니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "active",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "load",
          "kind": "request",
          "label": "loadAccount(출금)",
          "description": "서비스가 `LoadAccountPort`에 출금 계좌를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "load",
          "to": "svc",
          "kind": "response",
          "label": "sourceAccount",
          "description": "`LoadAccountPort`가 출금 계좌 `Account`를 돌려준다",
          "apply": {
            "nodes": {
              "src": {
                "status": "active",
                "items": [
                  {
                    "id": "src-c5szpz",
                    "label": "baselineBalance",
                    "tone": "default"
                  },
                  {
                    "id": "src-gia327",
                    "label": "ActivityWindow",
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
          "to": "load",
          "kind": "request",
          "label": "loadAccount(입금)",
          "description": "서비스가 같은 기준일로 입금 계좌를 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "load",
          "to": "svc",
          "kind": "response",
          "label": "targetAccount",
          "description": "`LoadAccountPort`가 입금 계좌 `Account`를 돌려준다",
          "apply": {
            "nodes": {
              "tgt": {
                "status": "active",
                "items": [
                  {
                    "id": "tgt-c5szpz",
                    "label": "baselineBalance",
                    "tone": "default"
                  },
                  {
                    "id": "tgt-gia327",
                    "label": "ActivityWindow",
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
      "title": "출금 계좌를 잠그고 withdraw()로 규칙을 검증한다",
      "detail": [
        "서비스는 `accountLock.lockAccount(sourceAccountId)`로 출금 계좌를 잠근 뒤 `withdraw()`를 호출합니다. \"출금 계좌는 초과 출금되어서는 안 된다.\"는 비즈니스 규칙은 엔티티 안의 `mayWithdraw(money)`가 검증합니다.",
        "`mayWithdraw(money)`는 현재 잔고에서 출금액을 뺀 값이 `isPositiveOrZero()`인지 봅니다. 통과하면 출금 `Activity`를 만들어 활동창에 추가하고 `true`를 돌려줍니다."
      ],
      "note": "비즈니스 규칙 검증은 도메인 모델의 현재 상태에 접근해야 하고, 입력 유효성 검증은 그럴 필요가 없습니다. 그래서 이 규칙은 입력 모델이 아니라 도메인 엔티티 안에 넣습니다.",
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": [
              {
                "id": "src-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "src-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              }
            ]
          },
          "tgt": {
            "status": "idle",
            "items": [
              {
                "id": "tgt-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "tgt-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              }
            ]
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "lock",
          "kind": "request",
          "label": "lockAccount",
          "description": "서비스가 `AccountLock`으로 출금 계좌를 잠근다",
          "apply": {
            "nodes": {
              "lock": {
                "status": "active",
                "items": [
                  {
                    "id": "lock-1ne8t8s",
                    "label": "출금 계좌 잠금",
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
          "from": "svc",
          "to": "src",
          "kind": "request",
          "label": "withdraw",
          "description": "서비스가 출금 계좌에 `withdraw()`를 호출한다",
          "apply": {
            "nodes": {
              "src": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "src",
          "to": "src",
          "kind": "control",
          "label": "mayWithdraw",
          "description": "출금 계좌가 잔고로 초과 출금 여부를 검증한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "src",
          "to": "src",
          "kind": "data",
          "label": "출금 Activity",
          "description": "출금 계좌가 출금 `Activity`를 만들어 활동창에 추가한다",
          "apply": {
            "nodes": {
              "src": {
                "items": [
                  {
                    "id": "src-c5szpz",
                    "label": "baselineBalance",
                    "tone": "default"
                  },
                  {
                    "id": "src-gia327",
                    "label": "ActivityWindow",
                    "tone": "default"
                  },
                  {
                    "id": "src-15g8e03",
                    "label": "출금 Activity",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "src",
          "to": "svc",
          "kind": "response",
          "label": "true",
          "description": "출금 계좌가 서비스에 `true`를 돌려준다"
        }
      ]
    },
    {
      "id": "s7",
      "title": "규칙에 걸리면 잠금을 풀고 false를 돌려준다",
      "detail": [
        "`withdraw()`가 `false`를 돌려주면 서비스는 `accountLock.releaseAccount(sourceAccountId)`로 출금 계좌의 잠금을 풀고 곧바로 `false`를 반환합니다.",
        "이 경우 출금 활동은 추가되지 않고, 입금이나 아웃고잉 포트로 저장하는 단계까지 가지 않습니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "active",
            "items": [
              {
                "id": "src-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "src-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              }
            ]
          },
          "tgt": {
            "status": "idle",
            "items": [
              {
                "id": "tgt-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "tgt-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              }
            ]
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "active",
            "items": [
              {
                "id": "lock-1ne8t8s",
                "label": "출금 계좌 잠금",
                "tone": "warn"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "src",
          "to": "src",
          "kind": "error",
          "label": "초과 출금",
          "description": "출금 계좌가 초과 출금이라 활동을 추가하지 않는다",
          "apply": {
            "nodes": {
              "src": {
                "status": "error"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "src",
          "to": "svc",
          "kind": "error",
          "label": "false",
          "description": "출금 계좌가 서비스에 `false`를 돌려준다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "svc",
          "to": "lock",
          "kind": "control",
          "label": "releaseAccount",
          "description": "서비스가 출금 계좌의 잠금을 푼다",
          "apply": {
            "nodes": {
              "lock": {
                "status": "idle",
                "items": []
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "adapter",
          "kind": "response",
          "label": "false",
          "description": "서비스가 호출자에게 `false`를 반환한다"
        }
      ]
    },
    {
      "id": "s8",
      "title": "입금 계좌를 잠그고 deposit()을 호출한다",
      "detail": [
        "출금이 통과하면 `accountLock.lockAccount(targetAccountId)`로 입금 계좌를 잠그고 `deposit()`을 호출합니다. `deposit()`은 입금 `Activity`를 만들어 활동창에 추가하고 `true`를 돌려줍니다.",
        "입금이 실패하면 두 계좌의 잠금을 모두 풀고 `false`를 반환합니다. 이 모델 덕분에 입금과 출금은 새로운 활동을 활동창에 추가하는 것에 불과합니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": [
              {
                "id": "src-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "src-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              },
              {
                "id": "src-15g8e03",
                "label": "출금 Activity",
                "tone": "new"
              }
            ]
          },
          "tgt": {
            "status": "idle",
            "items": [
              {
                "id": "tgt-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "tgt-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              }
            ]
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "active",
            "items": [
              {
                "id": "lock-1ne8t8s",
                "label": "출금 계좌 잠금",
                "tone": "warn"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "lock",
          "kind": "request",
          "label": "lockAccount",
          "description": "서비스가 `AccountLock`으로 입금 계좌를 잠근다",
          "apply": {
            "nodes": {
              "lock": {
                "items": [
                  {
                    "id": "lock-1ne8t8s",
                    "label": "출금 계좌 잠금",
                    "tone": "warn"
                  },
                  {
                    "id": "lock-g16nlv",
                    "label": "입금 계좌 잠금",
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
          "from": "svc",
          "to": "tgt",
          "kind": "request",
          "label": "deposit",
          "description": "서비스가 입금 계좌에 `deposit()`을 호출한다",
          "apply": {
            "nodes": {
              "tgt": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "tgt",
          "to": "tgt",
          "kind": "data",
          "label": "입금 Activity",
          "description": "입금 계좌가 입금 `Activity`를 만들어 활동창에 추가한다",
          "apply": {
            "nodes": {
              "tgt": {
                "items": [
                  {
                    "id": "tgt-c5szpz",
                    "label": "baselineBalance",
                    "tone": "default"
                  },
                  {
                    "id": "tgt-gia327",
                    "label": "ActivityWindow",
                    "tone": "default"
                  },
                  {
                    "id": "tgt-1o43vrg",
                    "label": "입금 Activity",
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
          "from": "tgt",
          "to": "svc",
          "kind": "response",
          "label": "true",
          "description": "입금 계좌가 서비스에 `true`를 돌려준다"
        }
      ]
    },
    {
      "id": "s9",
      "title": "바뀐 활동을 아웃고잉 포트로 저장한다",
      "detail": [
        "두 계좌의 상태를 바꿨으면 데이터베이스의 계좌 상태를 변경하기 위해 `UpdateAccountStatePort`를 호출합니다. `updateAccountStatePort.updateActivities(sourceAccount)`와 `updateAccountStatePort.updateActivities(targetAccount)`로 두 계좌를 차례로 넘깁니다.",
        "하나의 서비스가 하나의 유스케이스를 구현하고, 도메인 모델을 변경하고, 변경된 상태를 저장하기 위해 아웃고잉 포트를 호출합니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": [
              {
                "id": "src-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "src-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              },
              {
                "id": "src-15g8e03",
                "label": "출금 Activity",
                "tone": "new"
              }
            ]
          },
          "tgt": {
            "status": "idle",
            "items": [
              {
                "id": "tgt-c5szpz",
                "label": "baselineBalance",
                "tone": "default"
              },
              {
                "id": "tgt-gia327",
                "label": "ActivityWindow",
                "tone": "default"
              },
              {
                "id": "tgt-1o43vrg",
                "label": "입금 Activity",
                "tone": "new"
              }
            ]
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "active",
            "items": [
              {
                "id": "lock-1ne8t8s",
                "label": "출금 계좌 잠금",
                "tone": "warn"
              },
              {
                "id": "lock-g16nlv",
                "label": "입금 계좌 잠금",
                "tone": "warn"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": []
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
          "label": "sourceAccount",
          "description": "서비스가 출금 계좌를 `UpdateAccountStatePort`에 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "status": "active",
                "items": [
                  {
                    "id": "update-1nebcm9",
                    "label": "출금 계좌 활동",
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
          "from": "svc",
          "to": "update",
          "kind": "data",
          "label": "targetAccount",
          "description": "서비스가 입금 계좌도 `UpdateAccountStatePort`에 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "items": [
                  {
                    "id": "update-1nebcm9",
                    "label": "출금 계좌 활동",
                    "tone": "committed"
                  },
                  {
                    "id": "update-g196zc",
                    "label": "입금 계좌 활동",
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
      "title": "잠금을 풀고 출력을 반환한다",
      "detail": [
        "저장을 마치면 `accountLock.releaseAccount(sourceAccountId)`와 `accountLock.releaseAccount(targetAccountId)`로 두 계좌의 잠금을 풀고 `true`를 반환합니다.",
        "출력은 호출자에게 꼭 필요한 데이터만 들고 있어야 합니다. 유스케이스들 간에 같은 출력 모델을 공유하면 유스케이스들도 강하게 결합되기 때문에, 확실하지 않다면 가능한 한 적게 반환하는 편이 좋습니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "SendMoneyService",
            "sublabel": "SendMoneyUseCase 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "출금 계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "idle",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "active",
            "items": [
              {
                "id": "lock-1ne8t8s",
                "label": "출금 계좌 잠금",
                "tone": "warn"
              },
              {
                "id": "lock-g16nlv",
                "label": "입금 계좌 잠금",
                "tone": "warn"
              }
            ]
          },
          "update": {
            "status": "idle",
            "items": [
              {
                "id": "update-1nebcm9",
                "label": "출금 계좌 활동",
                "tone": "committed"
              },
              {
                "id": "update-g196zc",
                "label": "입금 계좌 활동",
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
          "to": "lock",
          "kind": "control",
          "label": "releaseAccount",
          "description": "서비스가 두 계좌의 잠금을 푼다",
          "apply": {
            "nodes": {
              "lock": {
                "status": "idle",
                "items": []
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "adapter",
          "kind": "response",
          "label": "true",
          "description": "서비스가 호출자에게 `true`를 반환한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-1wr42m9",
                    "label": "송금 완료",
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
      "title": "읽기 전용 쿼리는 아웃고잉 포트만 거친다",
      "detail": [
        "UI에서 계좌의 잔액을 표시하는 것처럼 프로젝트 맥락에서 유스케이스로 간주되지 않는다면, 실제 유스케이스와 구분하기 위해 쿼리로 구현할 수 있습니다. 쿼리를 위한 인커밍 전용 포트 `GetAccountBalanceQuery`를 만들고, 이를 쿼리 서비스 `GetAccountBalanceService`에 구현합니다.",
        "서비스는 `loadAccountPort.loadAccount(accountId, LocalDateTime.now())`로 계좌를 불러와 `calculateBalance()`를 호출할 뿐, 아웃고잉 포트로 쿼리를 전달하는 것 외에 다른 일을 하지 않습니다."
      ],
      "enter": {
        "nodes": {
          "adapter": {
            "status": "idle",
            "items": []
          },
          "cmd": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "GetAccountBalanceService",
            "sublabel": "GetAccountBalanceQuery 구현",
            "status": "active",
            "items": []
          },
          "src": {
            "label": "계좌",
            "sublabel": "Account",
            "status": "idle",
            "items": []
          },
          "tgt": {
            "status": "removed",
            "items": []
          },
          "load": {
            "status": "idle",
            "items": []
          },
          "lock": {
            "status": "removed",
            "items": []
          },
          "update": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "adapter",
          "to": "svc",
          "kind": "request",
          "label": "getAccountBalance",
          "description": "인커밍 어댑터가 `GetAccountBalanceQuery`로 잔액을 묻는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "load",
          "kind": "request",
          "label": "loadAccount",
          "description": "쿼리 서비스가 `LoadAccountPort`로 계좌를 불러온다",
          "apply": {
            "nodes": {
              "load": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "load",
          "to": "svc",
          "kind": "response",
          "label": "Account",
          "description": "`LoadAccountPort`가 계좌를 돌려준다",
          "apply": {
            "nodes": {
              "src": {
                "status": "active",
                "items": [
                  {
                    "id": "src-c5szpz",
                    "label": "baselineBalance",
                    "tone": "default"
                  },
                  {
                    "id": "src-gia327",
                    "label": "ActivityWindow",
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
          "from": "svc",
          "to": "src",
          "kind": "request",
          "label": "calculateBalance",
          "description": "쿼리 서비스가 계좌에 `calculateBalance()`를 호출한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "src",
          "to": "svc",
          "kind": "response",
          "label": "Money",
          "description": "계좌가 기준 잔고에 활동 잔고를 더한 `Money`를 돌려준다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "svc",
          "to": "adapter",
          "kind": "response",
          "label": "잔액",
          "description": "쿼리 서비스가 잔액을 호출자에게 반환한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-z13h",
                    "label": "잔액",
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
      "유스케이스는 입력을 받고, 비즈니스 규칙을 검증하고, 모델 상태를 조작하고, 출력을 반환합니다. 송금하기는 이 단계를 유스케이스별로 분리된 `SendMoneyService`가 맡습니다.",
      "입력 유효성은 입력 모델 `SendMoneyCommand`가 생성자에서 `validateSelf()`로 검사해, 유스케이스 구현체 주위에 오류 방지 계층을 만듭니다.",
      "비즈니스 규칙 검증은 도메인 모델의 현재 상태에 접근해야 하므로 \"출금 계좌는 초과 출금되어서는 안 된다.\"처럼 도메인 엔티티 안에 넣는 것이 가장 좋습니다.",
      "모델 상태 조작은 `withdraw()`와 `deposit()`이 활동창에 새 활동을 추가하는 것이고, 바뀐 상태는 `UpdateAccountStatePort`로 넘겨 저장합니다.",
      "출력은 호출자에게 꼭 필요한 데이터만 담고, 유스케이스마다 입출력 모델을 따로 두면 유스케이스 사이의 결합을 줄일 수 있습니다."
    ]
  }
}

export default lesson
