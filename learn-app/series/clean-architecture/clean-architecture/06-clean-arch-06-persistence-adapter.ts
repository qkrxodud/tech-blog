// 6장 영속성 어댑터 구현하기 — 사실은 content/clean-arch-06-persistence-adapter/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "clean-arch-06-persistence-adapter",
  "category": "clean-architecture",
  "order": 6,
  "title": "[만들면서 배우는 클린 아키텍처] 영속성 어댑터 구현하기",
  "subtitle": "서비스가 좁은 아웃고잉 포트를 호출하면 영속성 어댑터가 입력을 DB 포맷으로 바꿔 조회·저장하고 결과를 도메인 엔티티로 돌려주는 흐름과, 그 호출을 서비스의 트랜잭션 경계가 감싸는 모습을 따라갑니다.",
  "nodes": [
    {
      "id": "svc",
      "label": "SendMoneyService",
      "kind": "app",
      "x": 115,
      "y": 311,
      "w": 215,
      "sublabel": "애플리케이션 서비스"
    },
    {
      "id": "load",
      "label": "LoadAccountPort",
      "kind": "code",
      "x": 340,
      "y": 160,
      "w": 210,
      "sublabel": "아웃고잉 포트"
    },
    {
      "id": "update",
      "label": "UpdateAccountStatePort",
      "kind": "code",
      "x": 350,
      "y": 462,
      "w": 260,
      "sublabel": "아웃고잉 포트"
    },
    {
      "id": "adapter",
      "label": "AccountPersistenceAdapter",
      "kind": "app",
      "x": 565,
      "y": 311,
      "w": 290,
      "sublabel": "영속성 어댑터"
    },
    {
      "id": "accRepo",
      "label": "SpringDataAccountRepository",
      "kind": "bean",
      "x": 805,
      "y": 130,
      "w": 300,
      "sublabel": "스프링 데이터 리포지토리"
    },
    {
      "id": "actRepo",
      "label": "ActivityRepository",
      "kind": "bean",
      "x": 785,
      "y": 492,
      "w": 220,
      "sublabel": "스프링 데이터 리포지토리"
    },
    {
      "id": "db",
      "label": "데이터베이스",
      "kind": "db",
      "x": 915,
      "y": 311,
      "w": 150,
      "sublabel": "account · activity"
    }
  ],
  "edges": [
    {
      "id": "svc-load",
      "from": "svc",
      "to": "load"
    },
    {
      "id": "svc-update",
      "from": "svc",
      "to": "update"
    },
    {
      "id": "adapter-load",
      "from": "adapter",
      "to": "load",
      "dashed": true
    },
    {
      "id": "adapter-update",
      "from": "adapter",
      "to": "update",
      "dashed": true
    },
    {
      "id": "adapter-accRepo",
      "from": "adapter",
      "to": "accRepo"
    },
    {
      "id": "adapter-actRepo",
      "from": "adapter",
      "to": "actRepo"
    },
    {
      "id": "accRepo-db",
      "from": "accRepo",
      "to": "db"
    },
    {
      "id": "actRepo-db",
      "from": "actRepo",
      "to": "db"
    }
  ],
  "intro": {
    "problem": "도메인 코드가 영속성 코드에 직접 의존하면 영속성 문제를 신경 쓰면서 도메인 코드를 개발해야 하고, 모든 데이터베이스 연산을 리포지토리 인터페이스 하나에 모으면 서비스가 실제로는 필요하지 않은 메서드에도 의존하게 됩니다.",
    "why": [
      "영속성 어댑터는 의존성 역전 원칙을 적용해, 서비스는 포트를 호출하고 영속성 어댑터는 포트를 구현합니다. 포트의 입출력 모델은 애플리케이션 코어에 있기 때문에 영속성 어댑터 내부를 바꿔도 코어에는 영향이 없습니다.",
      "인터페이스 분리 원칙에 따라 포트를 `LoadAccountPort`, `UpdateAccountStatePort`처럼 좁게 나누면 각 서비스는 실제로 필요한 메서드에만 의존합니다. 트랜잭션 경계는 영속성 어댑터 호출을 관장하는 서비스가 정합니다."
    ],
    "goals": [
      "넓은 포트와 좁은 포트에 대한 서비스의 의존 차이",
      "영속성 어댑터가 계좌와 활동을 조회해 도메인 엔티티로 매핑하는 순서",
      "새 활동만 골라 JPA 엔티티로 저장하는 모습",
      "서비스가 트랜잭션을 열고 커밋하는 경계"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "서비스는 포트를 호출하고 어댑터는 포트를 구현한다",
      "detail": [
        "영속성 어댑터는 애플리케이션 서비스에 영속성 기능을 제공하기 위해 의존성 역전 원칙을 적용합니다. 서비스는 포트를 호출하고 영속성 어댑터는 포트를 구현하므로, 의존성은 모두 애플리케이션 코어를 향합니다.",
        "육각형 아키텍처에서 영속성 어댑터는 '주도되는' 혹은 '아웃고잉' 어댑터입니다. 애플리케이션에 의해 호출될 뿐, 애플리케이션을 호출하지는 않기 때문입니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "idle",
            "items": []
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
            "status": "active",
            "items": []
          },
          "update": {
            "status": "active",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "kind": "control",
          "label": "호출",
          "description": "`SendMoneyService`가 아웃고잉 포트를 호출하도록 의존한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "adapter",
          "to": "load",
          "kind": "control",
          "label": "구현",
          "description": "`AccountPersistenceAdapter`가 `LoadAccountPort`를 구현한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "adapter",
          "to": "update",
          "kind": "control",
          "label": "구현",
          "description": "`AccountPersistenceAdapter`가 `UpdateAccountStatePort`도 구현한다"
        }
      ]
    },
    {
      "id": "s2",
      "title": "넓은 포트에는 필요 없는 메서드까지 따라온다",
      "detail": [
        "일반적으로는 특정 엔티티가 필요로 하는 모든 데이터베이스 연산을 하나의 리포지토리 인터페이스에 넣어 둡니다. 이렇게 하나의 아웃고잉 포트 인터페이스에 모든 데이터베이스 연산을 모아 두면, 모든 서비스가 실제로는 필요하지 않은 메서드에도 의존하게 됩니다."
      ],
      "note": "필요 없는 화물을 운반하는 무언가에 의존하고 있으면 예상하지 못했던 문제가 생길 수 있습니다. (로버트 C. 마틴)",
      "enter": {
        "nodes": {
          "svc": {
            "status": "idle",
            "items": []
          },
          "load": {
            "label": "AccountRepository",
            "sublabel": "모든 연산을 담은 포트",
            "status": "active",
            "items": [
              {
                "id": "load-c8158a",
                "label": "모든 DB 연산",
                "tone": "warn"
              }
            ]
          },
          "update": {
            "status": "removed",
            "items": []
          },
          "adapter": {
            "status": "idle",
            "items": []
          },
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "label": "의존",
          "description": "`SendMoneyService`가 `AccountRepository` 하나에 의존한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "load",
          "to": "svc",
          "kind": "error",
          "label": "필요 없는 메서드",
          "description": "서비스가 쓰지 않는 메서드에도 함께 의존하게 된다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-m4ioxk",
                    "label": "불필요한 의존",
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
      "id": "s3",
      "title": "포트를 필요한 메서드만 가진 포트로 나눈다",
      "detail": [
        "인터페이스 분리 원칙(ISP)은 클라이언트가 오로지 자신이 필요로 하는 메서드만 알면 되도록, 넓은 인터페이스를 특화된 인터페이스로 분리하라고 합니다. 이 원칙을 적용하면 `SendMoneyService`는 `LoadAccountPort`와 `UpdateAccountStatePort`에만 의존합니다.",
        "포트의 이름만 보고도 역할을 알 수 있고, 서비스 코드를 작성할 때 필요한 포트만 연결하면 됩니다. 다만 응집성이 높고 함께 사용될 때가 많은 연산은 하나의 인터페이스에 묶고 싶을 수도 있습니다."
      ],
      "note": "포트뿐 아니라 영속성 어댑터도 나눌 수 있습니다. 애그리거트당 하나의 영속성 어댑터를 만들면 `AccountPersistenceAdapter`가 `LoadAccountPort`와 `UpdateAccountStatePort`를 구현합니다.",
      "enter": {
        "nodes": {
          "svc": {
            "status": "idle",
            "items": []
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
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
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "label": "계좌 로드",
          "description": "`SendMoneyService`가 계좌를 불러올 때 `LoadAccountPort`만 쓴다",
          "apply": {
            "nodes": {
              "load": {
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
          "kind": "request",
          "label": "활동 저장",
          "description": "`SendMoneyService`가 상태를 저장할 때 `UpdateAccountStatePort`만 쓴다",
          "apply": {
            "nodes": {
              "update": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s4",
      "title": "서비스가 트랜잭션을 연다",
      "detail": [
        "영속성 어댑터는 어떤 데이터베이스 연산이 같은 유스케이스에 포함되는지 알지 못하기 때문에, 언제 트랜잭션을 열고 닫을지 결정할 수 없습니다. 따라서 이 책임은 영속성 어댑터 호출을 관장하는 서비스에 위임해야 합니다.",
        "서비스에 `@Transactional`을 붙이면 서비스가 트랜잭션 경계를 엽니다. 서비스를 애너테이션 없이 깔끔하게 두고 싶다면 AspectJ 같은 도구로 관점 지향 프로그래밍을 이용해 트랜잭션 경계를 코드에 위빙할 수도 있습니다."
      ],
      "code": "@Transactional\npublic class SendMoneyService implements SendMoneyUseCase {\n\t...\n}",
      "enter": {
        "nodes": {
          "svc": {
            "status": "idle",
            "items": []
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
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
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "label": "트랜잭션 시작",
          "description": "`SendMoneyService`가 `@Transactional`로 트랜잭션을 연다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1yjvl1j",
                    "label": "트랜잭션 진행 중",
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
      "id": "s5",
      "title": "포트로 입력을 받는다",
      "detail": [
        "서비스가 `LoadAccountPort`의 `loadAccount()`를 호출하면, 영속성 어댑터는 포트 인터페이스를 통해 계좌 ID와 기준일을 입력으로 받습니다.",
        "이때 입력 모델은 영속성 어댑터 내부가 아니라 애플리케이션 코어에 있기 때문에, 영속성 어댑터 내부를 변경해도 코어에는 영향이 없습니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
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
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "label": "loadAccount",
          "description": "서비스가 `LoadAccountPort`에 계좌 ID와 기준일을 넘긴다",
          "apply": {
            "nodes": {
              "load": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "load",
          "to": "adapter",
          "kind": "request",
          "label": "accountId, baselineDate",
          "description": "`AccountPersistenceAdapter`가 포트를 통해 입력을 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-2xce88",
                    "label": "AccountId",
                    "tone": "default"
                  },
                  {
                    "id": "adapter-1q06w0j",
                    "label": "baselineDate",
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
      "title": "입력을 DB 포맷으로 바꿔 계좌를 조회한다",
      "detail": [
        "영속성 어댑터는 입력을 데이터베이스 포맷으로 매핑해 데이터베이스로 보냅니다. 먼저 `accountRepository.findById(accountId.getValue())`로 계좌를 찾고, 없으면 `EntityNotFoundException`을 던집니다.",
        "스프링 부트는 스프링 데이터 리포지토리 인터페이스를 자동으로 찾고, 스프링 데이터가 실제로 데이터베이스와 통신하는 구현체를 제공합니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "active",
            "items": [
              {
                "id": "adapter-2xce88",
                "label": "AccountId",
                "tone": "default"
              },
              {
                "id": "adapter-1q06w0j",
                "label": "baselineDate",
                "tone": "default"
              }
            ]
          },
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "to": "accRepo",
          "kind": "request",
          "label": "findById",
          "description": "어댑터가 `accountId.getValue()`로 계좌를 찾는다",
          "apply": {
            "nodes": {
              "accRepo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "accRepo",
          "to": "db",
          "kind": "request",
          "label": "account 조회",
          "description": "리포지토리가 account 테이블에서 계좌를 조회한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "accRepo",
          "kind": "response",
          "label": "결과",
          "description": "데이터베이스가 조회 결과를 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "accRepo",
          "to": "adapter",
          "kind": "data",
          "label": "AccountJpaEntity",
          "description": "리포지토리가 `AccountJpaEntity`를 어댑터에 돌려준다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-1q06w0j",
                    "label": "baselineDate",
                    "tone": "default"
                  },
                  {
                    "id": "adapter-1ld5tzl",
                    "label": "AccountJpaEntity",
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
      "title": "기준일로 활동과 합계를 조회한다",
      "detail": [
        "계좌를 찾은 뒤 `ActivityRepository`의 `findByOwnerSince`로 기준일 이후의 활동을 조회하고, `getWithdrawalBalanceUntil`과 `getDepositBalanceUntil`로 기준일 전까지의 출금·입금 합계를 구합니다. 이 커스텀 쿼리들은 리포지토리 인터페이스에 `@Query`로 정의되어 있습니다.",
        "합계가 `null`이면 `orZero`가 0으로 바꿉니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "active",
            "items": [
              {
                "id": "adapter-1q06w0j",
                "label": "baselineDate",
                "tone": "default"
              },
              {
                "id": "adapter-1ld5tzl",
                "label": "AccountJpaEntity",
                "tone": "new"
              }
            ]
          },
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "to": "actRepo",
          "kind": "request",
          "label": "findByOwnerSince",
          "description": "어댑터가 기준일 이후의 활동을 요청한다",
          "apply": {
            "nodes": {
              "actRepo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "actRepo",
          "to": "db",
          "kind": "request",
          "label": "activity 조회",
          "description": "리포지토리가 activity 테이블에서 활동을 조회한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "actRepo",
          "kind": "response",
          "label": "활동 목록",
          "description": "데이터베이스가 활동 목록을 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "actRepo",
          "to": "adapter",
          "kind": "data",
          "label": "ActivityJpaEntity 목록",
          "description": "리포지토리가 `ActivityJpaEntity` 목록을 어댑터에 돌려준다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-1ld5tzl",
                    "label": "AccountJpaEntity",
                    "tone": "new"
                  },
                  {
                    "id": "adapter-18ykm79",
                    "label": "ActivityJpaEntity 목록",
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
          "from": "adapter",
          "to": "actRepo",
          "kind": "request",
          "label": "출금·입금 합계",
          "description": "어댑터가 기준일 전까지의 출금 합계와 입금 합계를 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "actRepo",
          "to": "db",
          "kind": "request",
          "label": "합계 쿼리",
          "description": "리포지토리가 activity 테이블에서 금액 합계를 구한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "db",
          "to": "actRepo",
          "kind": "response",
          "label": "합계",
          "description": "데이터베이스가 합계를 돌려준다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "actRepo",
          "to": "adapter",
          "kind": "data",
          "label": "합계 2개",
          "description": "어댑터가 출금·입금 합계를 받고 `orZero`로 null을 0으로 바꾼다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-1ld5tzl",
                    "label": "AccountJpaEntity",
                    "tone": "new"
                  },
                  {
                    "id": "adapter-18ykm79",
                    "label": "ActivityJpaEntity 목록",
                    "tone": "new"
                  },
                  {
                    "id": "adapter-j28i0d",
                    "label": "출금·입금 합계",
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
      "title": "DB 결과를 도메인 엔티티로 매핑해 돌려준다",
      "detail": [
        "마지막으로 데이터베이스 응답을 포트에 정의된 출력 모델로 매핑해서 반환합니다. `accountMapper.mapToDomainEntity`가 계좌, 활동, 출금·입금 합계로 도메인 엔티티 `Account`를 만듭니다.",
        "출력 모델 역시 영속성 어댑터가 아니라 애플리케이션 코어에 위치하는 것이 중요합니다. 입출력 모델이 코어에 있다는 점을 제외하면, 책임은 전통적인 영속성 계층의 책임과 크게 다르지 않습니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
            "status": "idle",
            "items": []
          },
          "update": {
            "status": "idle",
            "items": []
          },
          "adapter": {
            "status": "active",
            "items": [
              {
                "id": "adapter-1ld5tzl",
                "label": "AccountJpaEntity",
                "tone": "new"
              },
              {
                "id": "adapter-18ykm79",
                "label": "ActivityJpaEntity 목록",
                "tone": "new"
              },
              {
                "id": "adapter-j28i0d",
                "label": "출금·입금 합계",
                "tone": "new"
              }
            ]
          },
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "to": "adapter",
          "kind": "data",
          "label": "mapToDomainEntity",
          "description": "어댑터가 조회 결과를 도메인 엔티티 `Account`로 매핑한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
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
          "from": "adapter",
          "to": "load",
          "kind": "response",
          "label": "Account",
          "description": "어댑터가 포트의 출력 모델인 `Account`를 반환한다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "idle",
                "items": []
              },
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
          "description": "서비스가 `LoadAccountPort`에서 `Account`를 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1yjvl1j",
                    "label": "트랜잭션 진행 중",
                    "tone": "new"
                  },
                  {
                    "id": "svc-8259n1",
                    "label": "Account",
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
      "title": "새 활동만 JPA 엔티티로 저장한다",
      "detail": [
        "서비스가 계좌 상태를 바꾼 뒤 `UpdateAccountStatePort`의 `updateActivities()`를 호출하면, 영속성 어댑터는 활동 중 ID가 없는 새 활동만 골라 JPA 엔티티로 매핑해 저장합니다."
      ],
      "code": "for (Activity activity : account.getActivityWindow().getActivities()) {\n\tif (activity.getId() == null) {\n\t\tactivityRepository.save(accountMapper.mapToJpaEntity(activity));\n\t}\n}",
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              },
              {
                "id": "svc-8259n1",
                "label": "Account",
                "tone": "committed"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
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
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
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
          "kind": "request",
          "label": "updateActivities",
          "description": "서비스가 `UpdateAccountStatePort`에 바뀐 `Account`를 넘긴다",
          "apply": {
            "nodes": {
              "update": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "update",
          "to": "adapter",
          "kind": "request",
          "label": "Account",
          "description": "`AccountPersistenceAdapter`가 포트를 통해 `Account`를 받는다",
          "apply": {
            "nodes": {
              "adapter": {
                "status": "active",
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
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
          "from": "adapter",
          "to": "adapter",
          "kind": "data",
          "label": "mapToJpaEntity",
          "description": "어댑터가 ID가 없는 새 활동만 `ActivityJpaEntity`로 매핑한다",
          "apply": {
            "nodes": {
              "adapter": {
                "items": [
                  {
                    "id": "adapter-8259n1",
                    "label": "Account",
                    "tone": "committed"
                  },
                  {
                    "id": "adapter-1wgjqaf",
                    "label": "새 ActivityJpaEntity",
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
          "from": "adapter",
          "to": "actRepo",
          "kind": "request",
          "label": "save",
          "description": "어댑터가 `activityRepository.save`로 새 활동을 저장한다",
          "apply": {
            "nodes": {
              "actRepo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "actRepo",
          "to": "db",
          "kind": "data",
          "label": "activity 저장",
          "description": "리포지토리가 activity 테이블에 새 활동을 넣는다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active",
                "items": [
                  {
                    "id": "db-ocekid",
                    "label": "새 활동",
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
      "id": "s10",
      "title": "같은 트랜잭션 안에서 커밋한다",
      "detail": [
        "계좌 로드와 활동 저장은 모두 서비스가 연 한 트랜잭션 안에서 일어나고, 서비스가 일을 마치면 커밋하며 경계를 닫습니다.",
        "좁은 포트를 사용하면 포트마다 다른 방식으로 구현할 수 있는 유연함이 생깁니다. 포트의 명세만 지켜진다면 영속성 계층 전체를 교체할 수도 있습니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "status": "active",
            "items": [
              {
                "id": "svc-1yjvl1j",
                "label": "트랜잭션 진행 중",
                "tone": "new"
              }
            ]
          },
          "load": {
            "label": "LoadAccountPort",
            "sublabel": "아웃고잉 포트",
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
          "accRepo": {
            "status": "idle",
            "items": []
          },
          "actRepo": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-ocekid",
                "label": "새 활동",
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
          "from": "svc",
          "to": "svc",
          "kind": "ack",
          "label": "커밋",
          "description": "`SendMoneyService`가 트랜잭션을 커밋하고 경계를 닫는다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-10813",
                    "label": "커밋",
                    "tone": "committed"
                  }
                ]
              },
              "db": {
                "items": [
                  {
                    "id": "db-ocekid",
                    "label": "새 활동",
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
      "영속성 어댑터는 애플리케이션에 의해 호출될 뿐인 아웃고잉 어댑터이고, 서비스는 포트를 호출하고 어댑터는 포트를 구현합니다.",
      "영속성 어댑터는 입력을 받아 데이터베이스 포맷으로 매핑하고, 데이터베이스로 보내고, 출력을 애플리케이션 포맷으로 매핑해 반환합니다. 입출력 모델은 애플리케이션 코어에 있습니다.",
      "인터페이스 분리 원칙에 따라 포트를 좁게 나누면 각 서비스는 실제로 필요한 메서드에만 의존하고, 포트 이름만 보고도 역할을 알 수 있습니다.",
      "`loadAccount()`는 계좌와 활동, 출금·입금 합계를 조회해 `Account`로 매핑하고, `updateActivities()`는 ID가 없는 새 활동만 저장합니다.",
      "영속성 어댑터는 어떤 연산이 같은 유스케이스에 포함되는지 모르므로, 트랜잭션 경계는 어댑터 호출을 관장하는 서비스가 정합니다."
    ]
  }
}

export default lesson
