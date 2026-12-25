// 2장 가장 단순한 결제 구현과 트랜잭션 경계 — 사실은 content/payment-transaction-boundary/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-transaction-boundary",
  "category": "payment",
  "order": 2,
  "title": "가장 단순한 결제 구현과 트랜잭션 경계",
  "subtitle": "PG 승인 호출을 트랜잭션 밖으로 빼고, 거절을 결과로 기록하며, PG를 기다리는 동안 DB 연결을 놓게 합니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 321,
      "sublabel": "승인·조회 요청"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 345,
      "y": 321,
      "sublabel": "confirm()",
      "w": 200
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 640,
      "y": 129,
      "sublabel": "mock-pg 모듈",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 640,
      "y": 495,
      "sublabel": "Hikari 연결",
      "w": 200
    }
  ],
  "edges": [
    {
      "id": "client-server",
      "from": "client",
      "to": "server"
    },
    {
      "id": "server-pg",
      "from": "server",
      "to": "pg"
    },
    {
      "id": "server-db",
      "from": "server",
      "to": "db"
    }
  ],
  "intro": {
    "problem": "PG 호출을 트랜잭션 안에 두면 PG가 답할 때까지 DB 연결을 쥐고 있어 다른 조회까지 실패하고, 거절을 예외로 알리면 거절 기록이 롤백되어 사라집니다.",
    "why": [
      "이 장에서는 인증 기록과 결과 기록을 짧은 트랜잭션으로 나누고, PG 승인 호출은 트랜잭션 밖에서 합니다. PG를 기다리는 동안에는 연결을 쓰지 않습니다.",
      "기록은 `PaymentRecorder` 빈에 맡겨 프록시를 거치게 하고, 거절도 결과로 기록해 200 응답의 `status`로 알립니다. Open Session In View를 끄고, PG 호출에는 연결 1초·읽기 5초 시간 제한을 둡니다."
    ],
    "goals": [
      "트랜잭션 하나가 PG 호출을 감쌀 때 연결이 묶이는 모습",
      "거절 예외가 인증 기록까지 롤백하는 흐름",
      "트랜잭션을 나눠 PG를 기다리는 동안 연결을 놓는 흐름",
      "시간 제한으로 끝난 요청이 PG에는 승인을 남기는 순간"
    ]
  },
  "sources": [
    {
      "id": "tx",
      "title": "PaymentConfirmService — 출발 코드, 트랜잭션 하나로 묶은 승인",
      "lang": "java",
      "code": "@Transactional\npublic PaymentResult confirm(ConfirmPaymentCommand command) {\n    Payment payment = paymentRepository.findByOrderId(command.orderId())\n            .orElseThrow(() -> new PaymentNotFoundException(command.orderId()));\n    payment.authenticate();\n\n    PaymentApproval approval = paymentGateway.approve(command.paymentKey(), payment.getOrderId(), payment.getAmount());\n    if (approval.isDeclined()) {\n        payment.failApproval();\n        throw new PaymentDeclinedException(command.orderId(), approval.getDeclineCode());\n    }\n    payment.approve();\n    return PaymentResult.from(payment);\n}"
    },
    {
      "id": "client0",
      "title": "PG RestClient 설정 — 출발 코드, 시간 제한 없음",
      "lang": "java",
      "code": "@Bean\nRestClient pgRestClient(PgProperties pgProperties) {\n    return RestClient.builder()\n            .baseUrl(pgProperties.getBaseUrl())\n            .requestFactory(new JdkClientHttpRequestFactory(HttpClient.newHttpClient()))\n            .build();\n}"
    },
    {
      "id": "mockpg",
      "title": "Mock PG 승인 API",
      "lang": "java",
      "code": "@PostMapping(\"/v1/payments/confirm\")\npublic ResponseEntity<Object> confirm(@RequestBody ConfirmRequest request) throws InterruptedException {\n    Scenario scenario = scenarioStore.current();\n    scenarioStore.enter(request.orderId());\n    try {\n        Thread.sleep(scenario.getDelay().toMillis());\n    } finally {\n        scenarioStore.leave(request.orderId());\n    }\n    if (scenario.getOutcome().isFail()) {\n        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)\n                .body(new ErrorResponse(\"FAILED_INTERNAL_SYSTEM_PROCESSING\", \"The gateway failed to process this request.\"));\n    }\n    if (scenario.getOutcome().isDecline()) {\n        return ResponseEntity.status(HttpStatus.BAD_REQUEST)\n                .body(new ErrorResponse(\"CARD_REJECTED\", \"The card company rejected this payment.\"));\n    }\n    // 결제 서버가 이미 기다리기를 그만뒀어도 PG 쪽 승인은 남는다\n    scenarioStore.recordApproval(request.orderId());\n    return ResponseEntity.ok(ConfirmResponse.done(request));\n}"
    },
    {
      "id": "fail",
      "title": "출발 코드의 테스트 결과",
      "lang": "text",
      "code": "tests=13 failures=6 errors=0 time=36.482s\n## 결제 승인 — 운영 구현\nFAIL 카드사 답을 기다리는 승인이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (1.913s) | org.opentest4j.AssertionFailedError: expected: null but was: org.springframework.transaction.CannotCreateTransactionException: Could not open JPA EntityManager for transaction\nFAIL 카드사 답이 정해진 시간 안에 오지 않으면 기다리지 않고 응답 없음을 알린다 (3.031s) | java.lang.AssertionError: Expecting actual not to be null\nPASS 카드사가 승인하면 결제는 승인 상태가 된다 (0.027s)\nFAIL 카드사가 승인을 거절하면 결제는 승인 거절 상태로 남는다 (0.026s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: READY\n## 결제 API\nFAIL 카드사가 정해진 시간 안에 답하지 않으면 결과를 알 수 없다고 답한다 (2.046s) | org.opentest4j.AssertionFailedError: expected: 504 but was: 200\nFAIL 카드사가 승인을 거절하면 승인 거절 상태로 답한다 (0.023s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 422\n(통과한 API 테스트 6개 생략)\n## 승인 대기 중 조회 — 운영 설정\nFAIL 카드사 답을 기다리는 승인 요청이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (0.853s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 500"
    },
    {
      "id": "osivlog",
      "title": "Open Session In View를 켰을 때 서버 로그",
      "lang": "text",
      "code": "Caused by: java.sql.SQLTransientConnectionException: HikariPool-4 - Connection is not available, request timed out after 260ms (total=2, active=2, idle=0, waiting=0)"
    },
    {
      "id": "split",
      "title": "PaymentConfirmService — 트랜잭션 밖에서 PG 호출",
      "lang": "java",
      "code": "@Service\n@RequiredArgsConstructor\npublic class PaymentConfirmService {\n\n    private final PaymentRecorder paymentRecorder;\n    private final PaymentGateway paymentGateway;\n\n    public PaymentResult confirm(ConfirmPaymentCommand command) {\n        Payment payment = paymentRecorder.authenticate(command.orderId());\n        PaymentApproval approval = paymentGateway.approve(command.paymentKey(), payment.getOrderId(), payment.getAmount());\n        return paymentRecorder.recordApproval(command.orderId(), approval);\n    }\n}"
    },
    {
      "id": "recorder",
      "title": "PaymentRecorder — 기록을 맡는 빈",
      "lang": "java",
      "code": "@Component\n@RequiredArgsConstructor\npublic class PaymentRecorder {\n\n    private final PaymentRepository paymentRepository;\n\n    @Transactional\n    public Payment authenticate(String orderId) {\n        Payment payment = find(orderId);\n        payment.authenticate();\n        return payment;\n    }\n\n    @Transactional\n    public PaymentResult recordApproval(String orderId, PaymentApproval approval) {\n        Payment payment = find(orderId);\n        if (approval.isDeclined()) {\n            payment.failApproval();\n            return PaymentResult.from(payment);\n        }\n        payment.approve();\n        return PaymentResult.from(payment);\n    }\n\n    private Payment find(String orderId) {\n        return paymentRepository.findByOrderId(orderId)\n                .orElseThrow(() -> new PaymentNotFoundException(orderId));\n    }\n}"
    },
    {
      "id": "props",
      "title": "application.properties — OSIV 끄기와 PG 시간 제한",
      "lang": "properties",
      "code": "# 웹 요청이 끝날 때까지 영속성 컨텍스트와 DB 연결을 붙잡지 않는다.\n# 켜 두면 트랜잭션을 나눠도 PG 답을 기다리는 동안 연결을 놓지 않는다.\nspring.jpa.open-in-view=false\n\npayment.pg.base-url=http://localhost:8090\n# 시간 제한은 Mock PG 기준으로 정한 값이다. 실제 값은 PG 가 안내하는 승인 처리 시간과\n# 이 서버가 고객에게 약속한 응답 시간을 보고 정한다.\npayment.pg.connect-timeout=1s\npayment.pg.read-timeout=5s"
    },
    {
      "id": "result",
      "title": "2장 완성 코드의 테스트 결과",
      "lang": "text",
      "code": "tests=241 failures=0 errors=0\n카드사 승인 뒤 승인 기록이 실패하면: tests=2 failures=0 errors=0\n카드사 답을 기다리다 그만두면: tests=1 failures=0 errors=0\n결제 승인 — 운영 구현: tests=4 failures=0 errors=0\n결제 승인 — 비교 B': TransactionTemplate 으로 나누기: tests=4 failures=0 errors=0\n결제 API: tests=11 failures=0 errors=0\n승인 대기 중 조회 — 운영 설정: tests=1 failures=0 errors=0\n(1장 테스트 218개 모두 통과)\ncoverage INSTRUCTION 99.6%, BRANCH 87.5%, LINE 98.9%, COMPLEXITY 97.3%, METHOD 100.0%, CLASS 100.0%"
    },
    {
      "id": "compare",
      "title": "비교 구현들의 테스트 결과",
      "lang": "text",
      "code": "tests=13 failures=6 errors=0 time=44.059s\n## 결제 승인 — 비교 A: 하나로 묶고 거절은 실패로 알림\nFAIL 카드사 답을 기다리는 승인이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (1.82s) | org.opentest4j.AssertionFailedError: expected: null but was: org.springframework.transaction.CannotCreateTransactionException: Could not open JPA EntityManager for transaction\nPASS 카드사 답이 정해진 시간 안에 오지 않으면 기다리지 않고 응답 없음을 알린다 (1.029s)\nPASS 카드사가 승인하면 결제는 승인 상태가 된다 (0.027s)\nFAIL 카드사가 승인을 거절하면 결제는 승인 거절 상태로 남는다 (0.02s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: READY\n## 결제 승인 — 비교 A': 하나로 묶되 거절로 실패해도 기록은 남김\nFAIL 카드사 답을 기다리는 승인이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (0.846s) | ... CannotCreateTransactionException ...\nPASS 카드사 답이 정해진 시간 안에 오지 않으면 기다리지 않고 응답 없음을 알린다 (1.024s)\nPASS 카드사가 승인하면 결제는 승인 상태가 된다 (0.02s)\nPASS 카드사가 승인을 거절하면 결제는 승인 거절 상태로 남는다 (0.019s)\n## 결제 승인 — 비교: 같은 클래스 안에서 기록 메서드 부르기\nPASS 카드사 답을 기다리는 승인이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (0.868s)\nPASS 카드사 답이 정해진 시간 안에 오지 않으면 기다리지 않고 응답 없음을 알린다 (1.025s)\nFAIL 카드사가 승인하면 결제는 승인 상태가 된다 (0.016s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot APPROVE a payment in READY status.\nFAIL 카드사가 승인을 거절하면 결제는 승인 거절 상태로 남는다 (0.021s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: READY\n## 승인 대기 중 조회 — 비교: Open Session In View 켬\nFAIL 카드사 답을 기다리는 승인 요청이 연결 수만큼 있어도 다른 결제를 조회할 수 있다 (0.876s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 500"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "tx", "lines": [[1, 2], [5, 12]], "caption": "결제를 읽어 인증을 기록하고, PG에 승인을 요청하고, 결과를 기록하는 일을 `@Transactional` 하나로 묶었습니다."},
      "title": "인증 기록, PG 호출, 결과 기록을 트랜잭션 하나로 묶었다",
      "detail": [
        "승인 API(`POST /api/v1/payments/{orderId}/confirm`)는 결제를 읽어 인증을 기록하고, PG에 승인을 요청하고, 결과를 기록하는 일을 `@Transactional` 하나로 묶었습니다. 거절이면 승인 거절로 바꾸고 예외를 던집니다.",
        "PG가 2xx로 답하면 승인, 4xx면 거절로 읽고, 그 밖의 상태 코드는 `PaymentGatewayFailedException`(502)으로, 입출력 실패는 `PaymentGatewayNoResponseException`으로 바꿉니다. Mock PG는 실제 HTTP로 답하는 별도 모듈입니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 요청",
          "description": "클라이언트가 결제 서버에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "결제 서버가 커밋하지 않은 채 연결을 쥐고 인증을 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "커밋 전, 연결을 쥔 채",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 같은 트랜잭션 안에서 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "200 승인",
          "description": "Mock PG가 200으로 승인을 알린다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 APPROVED를 기록하고 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "커밋",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 클라이언트에 200으로 답한다"
        }
      ]
    },
    {
      "id": "s2",
      "source": {"id": "tx", "lines": [[8, 11]], "caption": "거절이면 `failApproval()`로 승인 거절 상태로 바꾼 뒤 예외를 던지는데, 그 예외 때문에 트랜잭션이 롤백되면서 승인 거절 기록과 그 앞의 인증 기록까지 함께 사라집니다."},
      "title": "거절을 예외로 알리면 거절 기록이 롤백된다",
      "detail": [
        "거절이면 `failApproval()`로 승인 거절 상태로 바꾼 뒤 예외를 던지는데, 그 예외 때문에 트랜잭션이 롤백되면서 승인 거절 기록과 그 앞의 인증 기록까지 함께 사라집니다.",
        "그래서 결제는 `APPROVAL_FAILED`가 아니라 처음 상태인 `READY`로 남았습니다. API는 전역 예외 처리기를 거쳐 **422**로 거절을 알렸지만, DB에는 거절된 흔적이 없습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "READY",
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
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "결제 서버가 인증을 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "400 CARD_REJECTED",
          "description": "Mock PG가 400 CARD_REJECTED로 거절한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVAL_FAILED",
          "description": "결제 서버가 APPROVAL_FAILED로 바꾸고 예외를 던진다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "READY",
          "description": "예외로 트랜잭션이 롤백되어 결제가 READY로 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "READY",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "롤백으로 기록이 사라짐",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "422",
          "description": "전역 예외 처리기를 거쳐 422로 거절을 알린다"
        }
      ]
    },
    {
      "id": "s3",
      "source": {"id": "fail", "lines": [[3, 3], [12, 12]], "caption": "조회는 250ms 뒤 `CannotCreateTransactionException`으로 실패했고, API로 돌린 테스트에서는 **500** 응답이 되었습니다."},
      "title": "PG 답을 기다리는 동안 DB 연결이 바닥난다",
      "detail": [
        "트랜잭션이 PG 호출을 감싸고 있으므로, 승인 한 건은 PG가 답할 때까지 DB 연결 하나를 쥐고 있습니다. 연결이 2개뿐인데 승인 두 건이 모두 PG를 기다리면, PG와 상관없는 조회조차 연결을 얻지 못합니다.",
        "조회는 250ms 뒤 `CannotCreateTransactionException`으로 실패했고, API로 돌린 테스트에서는 **500** 응답이 되었습니다."
      ],
      "note": "계약 테스트는 DB 연결 2개, 연결 대기 250ms(HikariCP가 허용하는 최솟값)로 줄이고, Mock PG가 800ms 뒤에 답하게 해서 이 상황을 만듭니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 두 건",
          "description": "클라이언트가 승인 두 건을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "트랜잭션 두 개",
          "description": "두 트랜잭션이 DB 연결 2개를 모두 쥔다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "연결 2개 모두 쥠",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인 두 건",
          "description": "결제 서버가 Mock PG에 승인 두 건을 요청하고 800ms 뒤 답을 기다린다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "800ms 뒤 답",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다른 결제 조회",
          "description": "클라이언트가 다른 결제를 조회한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "250ms 기다림",
          "description": "조회가 연결을 얻지 못하고 250ms 뒤 실패한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "연결 2개 모두 쥠",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "남은 연결 없음",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "500",
          "description": "결제 서버가 500으로 답한다"
        }
      ]
    },
    {
      "id": "s4",
      "source": {"id": "client0", "lines": [[2, 5]], "caption": "출발 코드는 JDK `HttpClient`에 읽기 시간 제한을 주지 않았고, `PgProperties`에는 `baseUrl`만 있어 1초 설정도 읽지 않습니다."},
      "title": "시간 제한이 없어 느린 PG를 끝까지 기다린다",
      "detail": [
        "출발 코드는 JDK `HttpClient`에 읽기 시간 제한을 주지 않았고, PG 설정 클래스(`PgProperties`)에는 `baseUrl`만 있어 1초 설정도 읽지 않습니다. PG가 3초 뒤에 답하게 하자 테스트는 약 3초 뒤 승인으로 끝났습니다.",
        "그동안 DB 연결도 함께 붙잡혀 있습니다. 출발 코드에서 테스트 **13개 중 6개가 실패**했고, 원인은 거절 기록, 연결 바닥, 시간 제한 세 가지였습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "AUTHENTICATED",
                "tone": "new"
              },
              {
                "id": "db-n",
                "label": "연결을 쥔 채",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 읽기 시간 제한 없이 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "약 3초 뒤 승인",
          "description": "Mock PG가 약 3초 뒤 승인을 알린다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "APPROVED를 기록한 뒤에야 쥐고 있던 연결을 반납한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "이제야 연결 반납",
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
      "source": {"id": "split", "lines": [[8, 12]], "caption": "인증을 기록하고 커밋한 뒤, 트랜잭션 없이 PG를 호출하고, 새 트랜잭션에서 결과를 기록합니다. PG를 기다리는 동안에는 **연결을 쓰지 않습니다**."},
      "title": "결정 1. PG 승인 호출을 트랜잭션 밖에서 한다",
      "detail": [
        "이 장에서는 트랜잭션을 나눠 PG 승인 호출을 트랜잭션 밖에서 하기로 했습니다. 인증을 기록하고 커밋한 뒤, 트랜잭션 없이 PG를 호출하고, 새 트랜잭션에서 결과를 기록합니다. PG를 기다리는 동안에는 **연결을 쓰지 않습니다**.",
        "나눈 구현은 같은 계약 테스트를 모두 통과했고, k6로 잰 조회 p95도 1.4초에서 10ms 수준으로 줄었습니다. 커밋 뒤 비동기로 호출하는 방식은 API의 약속이 바뀌어 구현하지 않았습니다."
      ],
      "note": "비용: 커밋이 한 번에서 두 번으로 늘고, PG를 기다리는 동안 결제가 `AUTHENTICATED`로 밖에 보입니다. 결과 기록을 트리거로 막아 보니 두 구조 모두 Mock PG에 승인이 1건 남았고, 결제는 나눈 구조에서 `AUTHENTICATED`, 하나로 묶은 구조에서 `READY`였습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 요청",
          "description": "클라이언트가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED 커밋",
          "description": "결제 서버가 인증을 기록하고 커밋해 연결을 반납한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "연결 반납",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인(트랜잭션 밖)",
          "description": "결제 서버가 트랜잭션 밖에서 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "200 승인",
          "description": "Mock PG가 200으로 승인을 알린다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVED 커밋",
          "description": "결제 서버가 새 트랜잭션에서 APPROVED를 기록하고 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "연결 반납",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 200으로 답한다"
        }
      ]
    },
    {
      "id": "s6",
      "source": {"id": "recorder", "lines": [[7, 9], [14, 16]], "caption": "인증 기록과 결과 기록은 `PaymentRecorder`의 짧은 트랜잭션에 맡기고, 결과를 기록할 때는 결제를 다시 읽습니다."},
      "title": "결정 2. 기록을 맡는 빈을 따로 둔다",
      "detail": [
        "이 장에서는 기록을 맡는 빈(`PaymentRecorder`)을 따로 두기로 했습니다. 승인 서비스에는 `@Transactional`이 없고, 인증 기록과 결과 기록은 `PaymentRecorder`의 짧은 트랜잭션에 맡깁니다. 결과를 기록할 때는 결제를 다시 읽습니다.",
        "`TransactionTemplate`으로 경계를 직접 긋는 비교 B'도 계약 테스트 4개를 통과했습니다. 빈을 고른 것은 `PaymentPrepareService`, `PaymentQueryService`가 모두 `@Transactional` 메서드로 경계를 표시하고 있어서, **트랜잭션 경계가 곧 메서드 경계**로 보이는 방식을 이어 갈 수 있기 때문입니다."
      ],
      "note": "비용: 클래스가 하나 늘고, 누군가 두 기록 메서드를 승인 서비스 안으로 합치면 같은 클래스 안 호출 함정이 그대로 재현됩니다. 그래서 `PaymentRecorder`에 따로 둔 이유를 주석으로 남겼습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "authenticate()",
          "description": "PaymentRecorder의 authenticate()가 프록시를 거쳐 인증을 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "프록시를 거쳐 커밋",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "승인 서비스가 트랜잭션 없이 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "200 승인",
          "description": "Mock PG가 200으로 승인을 알린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "recordApproval",
          "description": "PaymentRecorder가 결제를 다시 읽고 APPROVED를 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "다시 읽고 커밋",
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
      "source": {"id": "compare", "lines": [[12, 16]], "caption": "승인 테스트는 `Cannot APPROVE a payment in READY status.`로, 거절 테스트는 `APPROVAL_FAILED` 대신 `READY`로 **실패**했습니다."},
      "title": "비교. 같은 클래스 안에서 부르면 트랜잭션이 걸리지 않는다",
      "detail": [
        "같은 클래스 안에 `@Transactional` 기록 메서드를 두고 `this`로 부르면 스프링의 트랜잭션 프록시를 거치지 않습니다. 인증 기록이 저장되지 않았고, 결과를 기록할 때 다시 읽은 결제는 여전히 `READY`라서 승인 전이가 거부되었습니다.",
        "승인 테스트는 `Cannot APPROVE a payment in READY status.`로, 거절 테스트는 `APPROVAL_FAILED` 대신 `READY`로 **실패**했습니다. 연결 대기와 시간 제한 테스트는 오래 열린 트랜잭션이 없어 통과했습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "READY",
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
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "this.authenticate",
          "description": "this로 부른 기록 메서드가 프록시를 거치지 않아 인증이 저장되지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "READY",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "트랜잭션 없음",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "200 승인",
          "description": "Mock PG가 200으로 승인을 알린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "다시 읽음",
          "description": "결과를 기록하려고 결제를 다시 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "server",
          "kind": "error",
          "label": "승인 전이 거부",
          "description": "다시 읽은 결제가 READY라 승인 전이가 거부된다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "승인 전이 거부",
                    "tone": "expired"
                  },
                  {
                    "id": "server-n",
                    "label": "READY에서 APPROVE",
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
      "source": {"id": "recorder", "lines": [[17, 20]], "caption": "거절도 결과로 기록하고 커밋한 뒤, 200 응답의 `status`에 담아 알립니다."},
      "title": "결정 3. 거절도 결과로 기록하고 200의 status로 알린다",
      "detail": [
        "이 장에서는 거절도 결과로 기록하고 커밋한 뒤, 200 응답의 `status`에 담아 알리기로 했습니다. 카드사의 거절은 요청이 잘못된 것이 아니라 결제가 정상적으로 처리된 결과라고 보았습니다.",
        "`noRollbackFor`를 붙인 비교 A'는 거절 기록은 남겼지만, 연결 대기 테스트는 출발 코드와 똑같이 실패했습니다. **거절 처리 방식만 바꿔서는** 결정 1의 문제가 그대로 남습니다."
      ],
      "note": "비용: API를 부르는 쪽은 HTTP 상태만 보고 성공으로 판단하면 안 되고 반드시 `status`를 봐야 합니다. 422로 답하면 HTTP 상태만으로 거절을 알 수 있었습니다. 거절을 기록한 뒤 422로 알리는 방식은 구현해 돌려 보지 않았습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "AUTHENTICATED",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "400 CARD_REJECTED",
          "description": "Mock PG가 400 CARD_REJECTED로 거절한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVAL_FAILED 커밋",
          "description": "결제 서버가 APPROVAL_FAILED를 기록하고 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "거절 기록이 남음",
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
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200 APPROVAL_FAILED",
          "description": "결제 서버가 200 응답의 status에 APPROVAL_FAILED를 담아 알린다"
        }
      ]
    },
    {
      "id": "s9",
      "source": {"id": "props", "lines": [[1, 3]], "caption": "끄면 인증 기록과 결과 기록 트랜잭션이 끝날 때마다 연결을 반납해, **PG를 기다리는 동안 다른 조회가 연결을 얻습니다**."},
      "title": "결정 4. Open Session In View를 끈다",
      "detail": [
        "이 장에서는 Open Session In View를 끄기로(`spring.jpa.open-in-view=false`) 했습니다. 이 설정은 웹 요청이 끝날 때까지 영속성 컨텍스트와 그 DB 연결을 요청에 묶어 두고, Spring Boot에서는 기본으로 켜져 있습니다.",
        "끄면 인증 기록과 결과 기록 트랜잭션이 끝날 때마다 연결을 반납해, **PG를 기다리는 동안 다른 조회가 연결을 얻습니다**."
      ],
      "note": "비용: 트랜잭션 밖(컨트롤러나 응답 변환)에서는 지연 로딩을 할 수 없습니다. 지금 결제 엔티티에는 연관관계가 없어 영향이 없지만, 연관관계가 생기면 필요한 데이터를 서비스의 트랜잭션 안에서 모두 읽어 와야 합니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 두 건",
          "description": "클라이언트가 승인 두 건을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED 커밋",
          "description": "인증 기록을 커밋하고 연결을 반납한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "연결 반납",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인 두 건",
          "description": "결제 서버가 Mock PG에 승인 두 건을 요청한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "800ms 뒤 답",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다른 결제 조회",
          "description": "클라이언트가 다른 결제를 조회한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "조회",
          "description": "PG를 기다리는 동안 반납된 연결로 조회한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 200으로 답한다"
        }
      ]
    },
    {
      "id": "s10",
      "source": {"id": "osivlog", "lines": [[1, 1]], "caption": "웹 요청이 끝날 때까지 연결이 요청에 묶여 있어, 서비스에서 트랜잭션을 나눠도 PG를 기다리는 동안 연결을 놓지 않은 것입니다."},
      "title": "비교. 켜 두면 트랜잭션을 나눠도 조회가 500으로 실패한다",
      "detail": [
        "트랜잭션을 나눈 구현에 Open Session In View만 다시 켜서 API 테스트를 돌리자 조회가 **500**으로 실패했습니다. 서버 로그에는 `Connection is not available, request timed out after 260ms`가 남았습니다.",
        "웹 요청이 끝날 때까지 연결이 요청에 묶여 있어, 서비스에서 트랜잭션을 나눠도 PG를 기다리는 동안 연결을 놓지 않은 것입니다. 서비스를 직접 부르는 계약 테스트는 웹 요청을 거치지 않아, 이 문제는 API로 돌린 테스트에서만 드러납니다."
      ],
      "note": "설정한 대기 시간은 250ms이고, 로그의 260ms는 실제로 기다린 시간이라 실행마다 조금씩 다릅니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 두 건",
          "description": "클라이언트가 승인 두 건을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED 커밋",
          "description": "커밋해도 연결이 웹 요청이 끝날 때까지 묶여 있다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "연결 2개 모두 쥠",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "요청이 끝날 때까지",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인 두 건",
          "description": "결제 서버가 Mock PG에 승인 두 건을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다른 결제 조회",
          "description": "클라이언트가 다른 결제를 조회한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "연결 없음",
          "description": "조회가 연결을 얻지 못한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "연결 2개 모두 쥠",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "요청이 끝날 때까지",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "500",
          "description": "결제 서버가 500으로 답한다"
        }
      ]
    },
    {
      "id": "s11",
      "source": {"id": "props", "lines": [[6, 9]], "caption": "연결 1초, 읽기 5초는 Mock PG를 기준으로 정한 값이고 근거가 있는 운영 값은 아닙니다."},
      "title": "결정 5. PG 호출에 연결 1초, 읽기 5초 시간 제한을 둔다",
      "detail": [
        "이 장에서는 PG 호출에 연결 1초, 읽기 5초 시간 제한을 두기로 했습니다. Mock PG를 기준으로 정한 값이고 근거가 있는 운영 값은 아닙니다. 시간 안에 답이 오지 않으면 결제를 `AUTHENTICATED`로 둔 채 **504와 `PAYMENT_GATEWAY_NO_RESPONSE`**로 답합니다.",
        "다만 시간 제한으로 끝난 요청은 실패가 아니라 결과를 모르는 상태입니다. Mock PG가 1.5초 뒤 승인하게 하고 읽기 시간 제한을 1초로 둔 테스트에서, 결제 서버는 응답 없음을 알렸지만 Mock PG에는 그 뒤에 승인이 1건 남았습니다."
      ],
      "note": "비용: 시간 제한을 두면 \"PG에는 승인, 우리는 인증 상태\"인 결제가 생길 수 있습니다. 이 결제를 어떻게 보정할지는 4장에서 다룹니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "AUTHENTICATED",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "1초 안에 답 없음",
          "description": "읽기 시간 제한 1초 안에 답이 오지 않는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 504로 응답 없음을 알린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "승인 1건",
          "description": "Mock PG는 1.5초 뒤 승인을 마쳐 승인 1건이 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인 1건",
                    "tone": "committed"
                  },
                  {
                    "id": "pg-n",
                    "label": "1.5초 뒤 승인을 마침",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제 서버의 결제는 AUTHENTICATED로 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "PG 승인·우리 인증",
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
      "source": {"id": "mockpg", "lines": [[1, 1], [6, 6], [10, 17]], "caption": "승인 API `POST /v1/payments/confirm`은 시나리오의 지연 시간만큼 기다렸다가 승인(200), 거절(400), 서버 오류(500) 중 하나로 답합니다."},
      "title": "결정 6. Mock PG를 실제 HTTP로 답하는 별도 모듈로 만든다",
      "detail": [
        "이 장에서는 Mock PG를 실제 HTTP로 답하는 별도 모듈로 직접 만들기로 했습니다. 읽기 시간 제한은 `JdkClientHttpRequestFactory`가 실제 HTTP 요청에서 거는 것이라, 인터페이스를 가짜로 대신하면 **시간 제한 설정을 지나가지 않습니다**.",
        "승인 API `POST /v1/payments/confirm`은 시나리오의 지연 시간만큼 기다렸다가 승인(200), 거절(400), 서버 오류(500) 중 하나로 답하고, 시나리오는 `PUT /control/scenario`로 바꿉니다. 6장 웹훅도 같은 Mock PG에 더합니다."
      ],
      "note": "비용: 빌드가 멀티 모듈이 되고 테스트마다 Mock PG를 띄우는 시간이 듭니다. WireMock은 비교 구현하지 않아 차이를 확인하지 못했습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "active",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "실제 HTTP 승인",
          "description": "결제 서버가 실제 HTTP로 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "시나리오 지연",
          "description": "Mock PG가 시나리오의 지연 시간만큼 기다린다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "시나리오 지연",
                    "tone": "new"
                  },
                  {
                    "id": "pg-n",
                    "label": "Thread.sleep 뒤 답",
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
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "200 DONE",
          "description": "Mock PG가 200으로 답한다"
        }
      ]
    },
    {
      "id": "s13",
      "source": {"id": "result", "lines": [[1, 1], [9, 9]], "caption": "전체 241개(1장 218개 + 2장 23개)가 통과했고, 라인 커버리지는 98.9%입니다."},
      "title": "241개 테스트 통과, k6 조회 p95 10.09ms",
      "detail": [
        "전체 241개(1장 218개 + 2장 23개)가 통과했고, 출발 코드에서 실패하던 6개도 모두 통과했습니다. 라인 커버리지는 98.9%입니다. 계약을 지키지 못하는 비교 구현은 `./gradlew knownFailingTest`로 따로 돌려 13개 중 6개 실패를 기록합니다.",
        "k6로 기본 설정(Hikari 연결 10개, 연결 대기 30초), 1초 뒤 승인하는 Mock PG에서 쟀습니다. **조회 p95는 1.4초·1.21초에서 10.09ms·10.46ms로**, 30초 동안 끝난 승인은 308건·307건에서 580건·600건으로 바뀌었습니다."
      ],
      "note": "두 코드 모두 실패한 요청은 없었습니다. 연결 대기 시간이 기본값 30초라서, 출발 코드에서도 조회가 실패하기 전에 연결을 얻었기 때문입니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 VU 20명",
          "description": "k6 승인 VU 20명이 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "1초 뒤 승인",
          "description": "결제 서버가 1초 뒤 답하는 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "조회 초당 20건",
          "description": "조회가 초당 20건 들어온다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "조회",
          "description": "PG를 기다리는 동안 놓인 연결로 조회한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "연결 10개",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "PG 대기 중엔 놓음",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "p95 10.09ms",
          "description": "조회 p95가 10.09ms로 끝난다"
        }
      ]
    },
    {
      "id": "s14",
      "title": "PG와 우리 기록이 어긋나는 순간은 남는다",
      "detail": [
        "승인 요청 금액을 검증하지 않고, 같은 주문번호로 다시 준비하면 500으로 끝나며, PG가 준 `paymentKey`를 저장하지 않습니다. 3장에서 다룹니다.",
        "PG가 승인한 뒤 결과 기록이 실패하거나 시간 제한으로 기다리기를 그만두면, Mock PG에는 승인이 남고 결제는 `AUTHENTICATED`로 남습니다. `AUTHENTICATED` 하나로는 \"승인 요청 전\"과 \"결과를 모름\"을 구분하지 못합니다. 4장에서 다룹니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "pg": {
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
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "승인 1건",
          "description": "Mock PG에는 승인 1건이 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인 1건",
                    "tone": "committed"
                  },
                  {
                    "id": "pg-n",
                    "label": "PG에는 승인이 남음",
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
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제는 AUTHENTICATED로 남아 승인 요청 전인지 결과를 모르는지 구분하지 못한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "요청 전? 결과 모름?",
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
      "PG 호출을 트랜잭션 안에 두면 PG를 기다리는 동안 DB 연결이 묶여, 연결이 바닥나면 다른 조회도 500으로 실패합니다.",
      "PG 승인 호출을 트랜잭션 밖으로 빼고, 인증과 결과는 `PaymentRecorder`의 짧은 트랜잭션으로 기록합니다. 같은 클래스 안에서 `this`로 부르면 트랜잭션이 걸리지 않습니다.",
      "카드사 거절은 정상 처리된 결과로 보고 기록한 뒤 200 응답의 `status`로 알립니다.",
      "Open Session In View를 켜 두면 트랜잭션을 나눠도 연결이 요청 끝까지 묶이므로 함께 끕니다.",
      "PG 호출에 연결 1초·읽기 5초 시간 제한을 둡니다. 시간 제한으로 끝난 결제는 PG에는 승인, 우리는 인증 상태로 남을 수 있고 4장에서 다룹니다.",
      "전체 241개 테스트가 통과했고, k6 조회 p95는 1.4초에서 10.09ms로 줄었습니다."
    ],
    "commands": [
      "spring.jpa.open-in-view=false",
      "./gradlew knownFailingTest"
    ]
  }
}

export default lesson
