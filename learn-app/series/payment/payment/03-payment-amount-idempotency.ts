// 3장 결제 금액 검증과 멱등성 — 사실은 content/payment-amount-idempotency/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-amount-idempotency",
  "category": "payment",
  "order": 3,
  "title": "결제 금액 검증과 멱등성",
  "subtitle": "승인 요청 금액을 저장한 금액과 비교하고, 같은 요청이 다시 오면 PG를 다시 부르지 않고 기록된 결과로 답합니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 321,
      "sublabel": "준비·승인 요청"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 360,
      "y": 321,
      "sublabel": "confirm()",
      "w": 200
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 700,
      "y": 139,
      "sublabel": "받은 금액 승인",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 700,
      "y": 493,
      "sublabel": "결제 상태",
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
    "problem": "승인 요청으로 받은 금액을 그대로 PG에 보내면 15000원 결제가 100원으로 승인되고, 같은 승인 요청을 다시 보낸 클라이언트는 409만 받아 결제가 승인됐는지 알 수 없습니다.",
    "why": [
      "이 장에서는 받은 금액을 저장한 금액과 `compareTo`로 비교하고, 다르면 PG를 부르지 않고 상태를 그대로 둔 채 400으로 거부합니다. 비교를 통과하면 PG에는 저장한 금액을 보냅니다.",
      "결제에 `paymentKey`를 저장해 같은 키로 다시 온 요청에는 PG를 다시 부르지 않고 기록된 결과로 답합니다. 같은 주문번호·같은 금액의 준비는 있는 결제를 돌려주고, 0 이하 금액은 `Payment.create`에서 막습니다."
    ],
    "goals": [
      "받은 금액이 그대로 PG에 가 100원으로 승인되는 흐름",
      "저장한 금액과 비교해 PG를 부르기 전에 거부하는 흐름",
      "같은 paymentKey로 다시 온 요청에 기록된 결과로 답하는 흐름",
      "같은 주문번호 준비와 0원 준비를 가르는 흐름"
    ]
  },
  "sources": [
    {
      "id": "confirm0",
      "title": "PaymentConfirmService — 출발 코드, 받은 금액을 그대로 보냄",
      "lang": "java",
      "code": "public PaymentResult confirm(ConfirmPaymentCommand command) {\n    Payment payment = paymentRecorder.authenticate(command.orderId());\n    PaymentApproval approval = paymentGateway.approve(command.paymentKey(), payment.getOrderId(), command.amount());\n    return paymentRecorder.recordApproval(command.orderId(), approval);\n}"
    },
    {
      "id": "fail",
      "title": "출발 코드의 3장 테스트 결과",
      "lang": "text",
      "code": "tests=23 failures=10 errors=0 time=16.627s\n## 승인 요청 확인 — 운영 구현\nPASS 승인된 결제에 다른 결제 키로 승인 요청이 오면 받아들이지 않는다 (0.033s)\nFAIL 승인이 거절된 결제에 같은 승인 요청이 다시 오면 카드사에 묻지 않고 거절로 답한다 (0.031s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot AUTHENTICATE a payment in APPROVAL_FAILED status.\nPASS 소수 자릿수만 다르게 적은 같은 금액이면 승인한다 (0.037s)\nFAIL 요청 금액이 준비한 금액과 다르면 결제는 준비 상태 그대로다 (0.036s) | org.opentest4j.AssertionFailedError: expected: READY but was: APPROVED\nFAIL 요청 금액이 준비한 금액과 다르면 카드사에 승인을 요청하지 않는다 (0.027s) | java.lang.AssertionError: Expecting empty but was: [100]\nPASS 승인된 결제에 같은 승인 요청이 다시 와도 카드사에는 한 번만 승인을 요청한다 (0.025s)\nFAIL 승인된 결제에 같은 승인 요청이 다시 오면 승인으로 답한다 (0.027s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot AUTHENTICATE a payment in APPROVED status.\n## 결제 API\nFAIL 같은 주문번호와 금액으로 다시 준비하면 처음과 같은 준비 응답을 받는다 (0.045s) | org.opentest4j.AssertionFailedError: expected: 201 but was: 500\nFAIL 금액이 0원인 결제는 준비하지 않는다 (0.01s) | org.opentest4j.AssertionFailedError: expected: 400 but was: 201\nFAIL 승인 요청 금액이 준비한 금액과 다르면 금액이 맞지 않는다고 답한다 (0.037s) | org.opentest4j.AssertionFailedError: expected: 400 but was: 200\nFAIL 금액 없이 승인을 요청하면 금액이 올바르지 않다고 답한다 (0.025s) | org.opentest4j.AssertionFailedError: expected: 400 but was: 200\nFAIL 같은 주문번호로 다른 금액을 준비하면 이미 있는 주문이라고 답한다 (0.015s) | org.opentest4j.AssertionFailedError: expected: 409 but was: 500\nFAIL 같은 승인 요청을 다시 보내면 처음과 같은 승인 응답을 받는다 (0.029s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 409\n(통과한 API 테스트 10개 생략)"
    },
    {
      "id": "entity",
      "title": "Payment 엔티티 — 금액 확인과 결제 키",
      "lang": "java",
      "code": "// 결제창 인증 때 PG 가 준 키. 다시 온 승인 요청이 같은 요청인지 이것으로 가린다\n@Column(name = \"payment_key\", length = 200)\nprivate String paymentKey;\n\npublic static Payment create(String orderId, BigDecimal amount) {\n    if (isNotPositive(amount)) {\n        throw new InvalidAmountException(orderId);\n    }\n    return Payment.builder()\n            .orderId(orderId)\n            .amount(amount)\n            .status(PaymentStatus.READY)\n            .build();\n}\n\npublic void authenticate(String paymentKey) {\n    changeStatus(PaymentAction.AUTHENTICATE);\n    this.paymentKey = paymentKey;\n}\n\n// 금액은 값만 비교한다. DB 에서 읽은 15000.00 과 요청의 15000 은 같은 금액이다\npublic void verifyAmount(BigDecimal requested) {\n    if (Objects.isNull(requested)) {\n        throw new InvalidAmountException(orderId);\n    }\n    if (isDifferentAmount(requested)) {\n        throw new AmountMismatchException(orderId);\n    }\n}\n\n// 같은 주문번호로 다시 온 준비 요청. 금액 자체가 틀리면 새 결제를 만들 때와 같이 거부한다\npublic void verifyPreparedAmount(BigDecimal requested) {\n    if (isNotPositive(requested)) {\n        throw new InvalidAmountException(orderId);\n    }\n    if (isDifferentAmount(requested)) {\n        throw new DuplicateOrderException(orderId);\n    }\n}\n\n// 이 결제 키로 승인을 요청해 카드사 답까지 기록한 결제인가. 답을 기록하기 전(AUTHENTICATED)은 아니다\npublic boolean isConfirmedWith(String requestedKey) {\n    return Objects.nonNull(paymentKey)\n            && paymentKey.equals(requestedKey)\n            && status != PaymentStatus.AUTHENTICATED;\n}\n\nprivate boolean isDifferentAmount(BigDecimal requested) {\n    return amount.compareTo(requested) != 0;\n}\n\nprivate static boolean isNotPositive(BigDecimal amount) {\n    return Objects.isNull(amount) || amount.signum() <= 0;\n}"
    },
    {
      "id": "confirm",
      "title": "PaymentConfirmService — 같은 요청이면 PG를 부르지 않음",
      "lang": "java",
      "code": "public PaymentResult confirm(ConfirmPaymentCommand command) {\n    Payment payment = paymentRecorder.authenticate(command);\n    if (payment.isConfirmedWith(command.paymentKey())) {\n        return PaymentResult.from(payment);\n    }\n    PaymentApproval approval = paymentGateway.approve(command.paymentKey(), payment.getOrderId(), payment.getAmount());\n    return paymentRecorder.recordApproval(command.orderId(), approval);\n}"
    },
    {
      "id": "prepare",
      "title": "PaymentPrepareService — 같은 주문번호로 다시 온 준비",
      "lang": "java",
      "code": "// 같은 주문번호가 같은 금액으로 다시 오면 이미 있는 결제를 지금 상태 그대로 돌려준다. 금액이 다르면 거부한다\n@Transactional\npublic PaymentResult prepare(PreparePaymentCommand command) {\n    return paymentRepository.findByOrderId(command.orderId())\n            .map(existing -> repeat(existing, command))\n            .orElseGet(() -> PaymentResult.from(\n                    paymentRepository.save(Payment.create(command.orderId(), command.amount()))));\n}\n\nprivate static PaymentResult repeat(Payment existing, PreparePaymentCommand command) {\n    existing.verifyPreparedAmount(command.amount());\n    return PaymentResult.from(existing);\n}"
    },
    {
      "id": "result",
      "title": "3장 완성 코드의 테스트 결과",
      "lang": "text",
      "code": "승인 요청 확인 — 운영 구현: tests=7 failures=0 errors=0\n결제 금액과 승인 요청 확인: tests=16 failures=0 errors=0\n결제 API: tests=16 failures=0 errors=0\n오류 응답: tests=1 failures=0 errors=0\n결제 승인 — 운영 구현: tests=4 failures=0 errors=0\n(그 밖의 1·2장 테스트 모두 통과)\ntests=270 failures=0 errors=0\ncoverage INSTRUCTION 99.9%, BRANCH 97.6%, LINE 99.5%, COMPLEXITY 99.0%, METHOD 100.0%, CLASS 100.0%"
    },
    {
      "id": "cmpB",
      "title": "비교 B — 금액을 equals로 비교한 결과",
      "lang": "text",
      "code": "FAIL 승인된 결제에 다른 결제 키로 승인 요청이 오면 받아들이지 않는다 (0.709s) | com.example.payment.global.error.exception.AmountMismatchException: Requested amount does not match the prepared amount of order order-….\nFAIL 승인이 거절된 결제에 같은 승인 요청이 다시 오면 카드사에 묻지 않고 거절로 답한다 (0.057s) | com.example.payment.global.error.exception.AmountMismatchException: ...\nFAIL 소수 자릿수만 다르게 적은 같은 금액이면 승인한다 (0.012s) | com.example.payment.global.error.exception.AmountMismatchException: ...\nPASS 요청 금액이 준비한 금액과 다르면 결제는 준비 상태 그대로다 (0.03s)\nPASS 요청 금액이 준비한 금액과 다르면 카드사에 승인을 요청하지 않는다 (0.017s)\nFAIL 승인된 결제에 같은 승인 요청이 다시 와도 카드사에는 한 번만 승인을 요청한다 (0.01s) | com.example.payment.global.error.exception.AmountMismatchException: ...\nFAIL 승인된 결제에 같은 승인 요청이 다시 오면 승인으로 답한다 (0.01s) | com.example.payment.global.error.exception.AmountMismatchException: ..."
    },
    {
      "id": "cmpD",
      "title": "비교 D — 상태만으로 가린 결과",
      "lang": "text",
      "code": "FAIL 승인된 결제에 다른 결제 키로 승인 요청이 오면 받아들이지 않는다 (0.031s) | java.lang.AssertionError: Expecting actual not to be null\n(나머지 6개 통과)"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "confirm0", "lines": [[3, 3]], "caption": "3장 출발 코드는 승인 요청에 금액을 더하고, **받은 금액을 그대로 PG에 보내도록** 바꿨습니다."},
      "title": "받은 금액을 그대로 PG에 보낸다",
      "detail": [
        "결제창에서 인증을 마친 고객이 돌아올 때 `paymentKey`, `orderId`, `amount`를 함께 받습니다. 3장 출발 코드는 승인 요청에 금액을 더하고, **받은 금액을 그대로 PG에 보내도록** 바꿨습니다.",
        "결제 준비(`POST /api/v1/payments`)는 2장과 같습니다. 주문번호와 금액을 받아 `READY` 결제를 저장하고, 금액은 검사하지 않습니다."
      ],
      "note": "Mock PG는 받은 금액을 그대로 승인하고, 승인한 금액을 주문별로 기록해 테스트에서 볼 수 있게 했습니다.",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "paymentKey · amount",
          "description": "클라이언트가 paymentKey와 amount로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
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
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "받은 금액으로 승인",
          "description": "결제 서버가 받은 금액 그대로 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 받은 금액으로 승인한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인",
                    "tone": "committed"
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
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 APPROVED를 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "committed"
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
      "id": "s2",
      "source": {"id": "fail", "lines": [[6, 7], [13, 14]], "caption": "15000원으로 준비한 결제에 100원으로 승인을 요청하자, 결제는 `APPROVED`가 되었고 Mock PG에는 **100원 승인**이 남았습니다(`Expecting empty but was: [100]`)."},
      "title": "15000원 결제가 100원으로 승인된다",
      "detail": [
        "15000원으로 준비한 결제에 100원으로 승인을 요청하자, 결제는 `APPROVED`가 되었고 Mock PG에는 **100원 승인**이 남았습니다(`Expecting empty but was: [100]`).",
        "금액 없이 승인을 요청한 API 테스트도 200으로 승인되었습니다. 우리 기록으로는 15000원 결제가 승인된 것처럼 보이지만, 실제로 카드사에 승인된 금액은 100원이거나 비어 있습니다."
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "100원으로 승인",
          "description": "클라이언트가 15000원 결제에 100원으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "100원 승인",
          "description": "결제 서버가 100원으로 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG에 100원 승인이 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "100원 승인",
                    "tone": "expired"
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
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "우리 기록에는 15000원 결제가 APPROVED로 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "15000원 결제로 기록",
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
          "label": "200",
          "description": "결제 서버가 200으로 답한다"
        }
      ]
    },
    {
      "id": "s3",
      "source": {"id": "fail", "lines": [[4, 4], [9, 9], [16, 16]], "caption": "첫 요청에서 이미 `APPROVED`가 된 결제에 인증 전이를 다시 시도하므로, 상태 머신이 `Cannot AUTHENTICATE a payment in APPROVED status.`로 거부하고 API는 **409**로 답했습니다."},
      "title": "같은 승인 요청을 다시 보내면 409로 끝난다",
      "detail": [
        "첫 요청에서 이미 `APPROVED`가 된 결제에 인증 전이를 다시 시도하므로, 상태 머신이 `Cannot AUTHENTICATE a payment in APPROVED status.`로 거부하고 API는 **409**로 답했습니다.",
        "첫 응답을 받지 못해 다시 보낸 클라이언트는 이 409만 보고는 결제가 승인됐는지 알 수 없습니다. 거절된 결제도 같은 이유로 거절 결과 대신 409를 받았습니다."
      ],
      "note": "\"카드사에는 한 번만 승인을 요청한다\"는 출발 코드에서도 통과했습니다. PG를 부르기 전에 상태 전이에서 막혔기 때문입니다. PG를 두 번 부르지 않는 것과 같은 결과로 답하는 것은 다른 규칙입니다.",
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
            "items": [
              {
                "id": "pg-b",
                "label": "승인 1번",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVED",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 요청 다시",
          "description": "클라이언트가 같은 승인 요청을 다시 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "authenticate()",
          "description": "결제 서버가 인증 전이를 다시 시도한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "APPROVED",
          "description": "이미 APPROVED라 상태 머신이 인증 전이를 거부한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "인증 전이 거부",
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
          "kind": "error",
          "label": "409",
          "description": "결제 서버가 409로 답한다"
        }
      ]
    },
    {
      "id": "s4",
      "source": {"id": "fail", "lines": [[1, 1], [11, 11], [15, 15]], "caption": "같은 주문번호로 다시 준비하면 `order_id`의 고유 키에 걸려 저장이 실패하고, 이 오류를 처리하는 곳이 없어서 **500**이 됩니다."},
      "title": "같은 주문번호로 다시 준비하면 500",
      "detail": [
        "같은 주문번호로 다시 준비하면 `order_id`의 고유 키에 걸려 저장이 실패하고, 이 오류를 처리하는 곳이 없어서 **500**이 됩니다. 금액이 같든 다르든 똑같습니다.",
        "3장 테스트 23개 중 **10개가 실패**했습니다. 계약 7개 중 4개, 결제 API 16개 중 6개입니다. 출발 코드 전체로는 253개 중 10개가 실패했습니다."
      ],
      "note": "실패 10개는 금액을 바꾼 승인 4개, 같은 승인 요청 다시 보내기 3개, 같은 주문번호로 다시 준비 2개, 0원 준비 1개입니다.",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 주문번호로 준비",
          "description": "클라이언트가 같은 주문번호로 다시 준비한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "order_id 고유 키",
          "description": "order_id 고유 키에 걸려 저장이 실패한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "READY",
          "description": "결제는 저장되지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "READY",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "저장 실패",
                    "tone": "expired"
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
          "kind": "error",
          "label": "500",
          "description": "처리하는 곳이 없어 500이 된다"
        }
      ]
    },
    {
      "id": "s5",
      "source": {"id": "confirm", "lines": [[2, 2], [6, 6]], "caption": "받은 금액을 저장한 금액과 비교하고, 통과하면 PG에는 요청 금액이 아니라 **저장한 금액**을 보냅니다."},
      "title": "결정 1. 저장한 금액과 비교하고, 다르면 PG를 부르지 않는다",
      "detail": [
        "이 장에서는 승인 요청으로 받은 금액을 저장한 금액과 비교하고, 다르면 PG를 부르지 않고 거부하기로 했습니다. 인증된 금액이 준비한 금액과 다르다는 사실을 우리 서버가 알 수 있는 곳은 돌아온 요청의 `amount`뿐입니다.",
        "비교를 통과하면 PG에는 요청 금액이 아니라 **저장한 금액**을 보냅니다. 두 값은 같은 금액이지만, 소수 자릿수까지 같다는 보장은 없기 때문입니다."
      ],
      "note": "비용: 요청 항목이 하나 늘고, 금액이 없는 요청이나 다른 요청에 어떻게 답할지 정해야 합니다(결정 3).",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "100원으로 승인",
          "description": "클라이언트가 100원으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "저장한 15000.00",
          "description": "결제 서버가 저장한 금액 15000.00을 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "금액 다름",
          "description": "요청 금액이 저장한 금액과 다르다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "금액 다름",
                    "tone": "expired"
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
          "kind": "error",
          "label": "400 AMOUNT_MISMATCH",
          "description": "결제 서버가 400 AMOUNT_MISMATCH로 거부한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "호출 0건",
          "description": "Mock PG는 한 번도 호출되지 않는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "호출 0건",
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
      "source": {"id": "entity", "lines": [[21, 22], [26, 28], [48, 50]], "caption": "DB에서 다시 읽으면 `15000.00`이 되고 요청 JSON의 금액은 `15000`이지만, `compareTo`로 비교하면 0이라 금액 확인을 통과합니다."},
      "title": "결정 2. 금액은 값만 비교하는 compareTo로",
      "detail": [
        "이 장에서는 금액을 값만 비교하는 `compareTo`로 비교하기로 했습니다. DB 컬럼이 `decimal(19, 2)`라서 다시 읽으면 `15000.00`이 되고, 요청 JSON의 금액은 `15000`입니다.",
        "`compareTo`로 비교하면 0이라 금액 확인을 통과하고, 저장한 금액으로 PG에 승인을 요청합니다."
      ],
      "note": "비용: 거의 없습니다. `compareTo(...) != 0`이 한눈에 덜 읽혀서 `Payment` 안의 `isDifferentAmount`로 감쌌습니다.",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "15000으로 승인",
          "description": "클라이언트가 15000으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "15000.00",
          "description": "결제 서버가 저장한 15000.00을 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "compareTo = 0",
          "description": "compareTo가 0이라 금액 확인을 통과한다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "compareTo = 0",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "저장한 금액으로 승인",
          "description": "결제 서버가 저장한 금액으로 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인",
                    "tone": "committed"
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
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 APPROVED를 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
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
      "source": {"id": "cmpB", "lines": [[1, 3], [6, 7]], "caption": "`equals`는 DB에서 읽은 `15000.00`과 요청의 `15000`을 다른 금액으로 보고 거부해, 비교 B는 **계약 7개 중 5개가 실패**했습니다."},
      "title": "비교 B. equals로 비교하면 정상 승인까지 거부한다",
      "detail": [
        "`equals`는 수치와 소수 자릿수가 모두 같아야 같다고 봅니다. 그래서 DB에서 읽은 `15000.00`과 요청의 `15000`을 다른 금액으로 보고 `AMOUNT_MISMATCH`로 거부합니다.",
        "`equals`로 비교한 비교 B는 **계약 7개 중 5개가 실패**했습니다. 실패하지 않은 2개는 금액이 다를 때 거부하는 테스트로, 모든 요청을 거부하니 통과한 것입니다."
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "15000으로 승인",
          "description": "클라이언트가 15000으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "15000.00",
          "description": "결제 서버가 저장한 15000.00을 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "equals = false",
          "description": "equals가 소수 자릿수 차이로 false가 된다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "equals = false",
                    "tone": "expired"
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
          "kind": "error",
          "label": "400 AMOUNT_MISMATCH",
          "description": "정상 승인인데 400 AMOUNT_MISMATCH로 거부한다"
        }
      ]
    },
    {
      "id": "s8",
      "source": {"id": "entity", "lines": [[22, 28]], "caption": "금액이 다르면 `AMOUNT_MISMATCH`, 금액이 아예 없으면 `INVALID_AMOUNT`로 구분해 400으로 거부합니다."},
      "title": "결정 3. 금액이 다르면 상태를 바꾸지 않고 400으로 거부한다",
      "detail": [
        "이 장에서는 금액이 다르면 결제 상태를 바꾸지 않고 400으로 거부하기로 했습니다. PG에 승인을 요청하지 않았으니 정리할 것이 없고, 클라이언트 버그로 잘못된 금액이 올 수도 있어 **같은 결제로 다시 시도**할 수 있게 둡니다.",
        "응답은 400과 `AMOUNT_MISMATCH`입니다. 금액이 아예 없으면 `INVALID_AMOUNT`로 구분하고, 0원이나 음수는 준비한 금액과 다르므로 `AMOUNT_MISMATCH`입니다."
      ],
      "note": "비용: 조작 시도가 DB에 남지 않고 로그에만 남습니다. 인증 실패(`AUTH_FAILED`)로 닫는 쪽은 구현하지 않았습니다.",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "100원으로 승인",
          "description": "클라이언트가 100원으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "400 AMOUNT_MISMATCH",
          "description": "결제 서버가 상태를 바꾸지 않고 400으로 거부한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "READY",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "상태 그대로",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "올바른 금액으로 다시",
          "description": "클라이언트가 같은 결제에 올바른 금액으로 다시 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인",
                    "tone": "committed"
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
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 APPROVED를 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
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
      "source": {"id": "confirm", "lines": [[3, 5]], "caption": "같은 키로 다시 온 요청에는 PG를 다시 부르지 않고 기록된 결과로 답합니다."},
      "title": "결정 4. paymentKey를 저장해 같은 요청에는 기록된 결과로 답한다",
      "detail": [
        "이 장에서는 결제에 `paymentKey`를 저장해, 같은 키로 다시 온 요청에는 PG를 다시 부르지 않고 기록된 결과로 답하기로 했습니다. 응답에 담기는 주문번호, 금액, 상태는 결제 한 행에서 언제든 다시 만들 수 있습니다.",
        "같은 키가 `APPROVED` 결제에 오면 승인으로, `APPROVAL_FAILED` 결제에 오면 거절로 답합니다. 다른 키로 오면 상태 전이를 시도해 **409**로 거부됩니다."
      ],
      "note": "비용: `payment_key` 컬럼이 생기고 인증 메서드가 `authenticate(paymentKey)`로 바뀌어 1·2장 테스트 호출부도 고쳤습니다. 응답을 지금 상태로 다시 만들어, 첫 응답 뒤 매입이나 취소가 있었다면 지금 상태를 받습니다.",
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
            "items": [
              {
                "id": "pg-b",
                "label": "승인 1번",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVED",
                "tone": "committed"
              },
              {
                "id": "db-n",
                "label": "payment_key 저장",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 paymentKey로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "키·상태 확인",
          "description": "결제 서버가 저장한 키와 상태를 확인한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200 승인",
          "description": "PG를 다시 부르지 않고 기록된 승인 결과로 200을 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다른 키로",
          "description": "클라이언트가 다른 키로 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "409",
          "description": "상태 전이가 거부되어 409로 답한다"
        }
      ]
    },
    {
      "id": "s10",
      "source": {"id": "cmpD", "lines": [[1, 1]], "caption": "재시도 테스트는 모두 통과했지만 **다른 결제 키로 온 요청까지 승인으로** 답해 계약 7개 중 1개가 실패했습니다."},
      "title": "비교 D. 결제 키 없이 상태만으로 가리면",
      "detail": [
        "비교 D는 결제가 `APPROVED`나 `APPROVAL_FAILED`이면 누가 보냈든 그 결과로 답합니다. 재시도 테스트는 모두 통과했지만 **다른 결제 키로 온 요청까지 승인으로** 답해 계약 7개 중 1개가 실패했습니다.",
        "그 요청을 보낸 쪽은 자기 결제창의 결제가 승인됐다고 받아들이지만, PG에는 그 결제 키로 승인된 것이 없습니다. 다시 온 요청을 가리지 않는 비교 C는 같은 요청에도 409로 답해 2개가 실패했습니다."
      ],
      "note": "세 방식 모두 다시 온 요청에서는 PG를 부르지 않아 PG 호출은 첫 요청의 한 번뿐입니다. 갈리는 것은 응답입니다.",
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
            "items": [
              {
                "id": "pg-b",
                "label": "승인 1번",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVED",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다른 키로",
          "description": "다른 결제 키로 요청이 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "상태만 확인",
          "description": "결제 서버가 키 없이 상태만 확인한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200 승인",
          "description": "그 키로는 PG 승인이 없는데 200 승인으로 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "그 키로는 승인 없음",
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
      "id": "s11",
      "source": {"id": "prepare", "lines": [[4, 5], [10, 12]], "caption": "같은 주문번호가 같은 금액으로 다시 오면 이미 있는 결제를 지금 상태로 돌려주고, 금액이 다르면 409로 거부합니다."},
      "title": "결정 5. 같은 주문번호·같은 금액이면 있는 결제를 돌려준다",
      "detail": [
        "이 장에서는 같은 주문번호가 같은 금액으로 다시 오면 이미 있는 결제를 지금 상태로 돌려주고, 금액이 다르면 409로 거부하기로 했습니다. 준비를 재시도한 클라이언트는 처음 요청이 저장됐는지와 상관없이 **201**을 받습니다.",
        "금액이 다르면 같은 주문번호로 다른 주문을 만들려는 것이라 409와 `DUPLICATE_ORDER`로 답합니다. 금액이 없거나 0 이하이면 400과 `INVALID_AMOUNT`입니다."
      ],
      "note": "비용: 실수로 두 번 보낸 준비도 성공으로 처리됩니다. 준비 요청 두 개가 동시에 들어오면 여전히 500이 될 수 있고, 7장에서 다룹니다.",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 주문 · 같은 금액",
          "description": "같은 주문번호·같은 금액으로 준비 요청이 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "주문번호로 찾기",
          "description": "결제 서버가 주문번호로 있는 결제를 찾는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "201 READY",
          "description": "있는 결제를 201로 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 주문 · 다른 금액",
          "description": "같은 주문번호·다른 금액으로 준비 요청이 온다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "주문번호로 찾기",
          "description": "결제 서버가 주문번호로 있는 결제를 찾는다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "409 DUPLICATE_ORDER",
          "description": "409 DUPLICATE_ORDER로 거부한다"
        }
      ]
    },
    {
      "id": "s12",
      "source": {"id": "entity", "lines": [[5, 8], [52, 54]], "caption": "금액이 0 이하인 준비를 `Payment.create`에서 막아, API가 아닌 경로로 결제를 만들어도 같은 규칙이 적용됩니다."},
      "title": "결정 6. 0 이하 금액은 Payment.create에서 막는다",
      "detail": [
        "이 장에서는 금액이 0 이하인 준비를 `Payment.create`에서 막기로 했습니다. 1장에서 상태 전이 규칙을 `Payment` 안에 둔 것과 같은 이유로, API가 아닌 경로로 결제를 만들어도 같은 규칙이 적용됩니다.",
        "출발 코드에서는 0원 준비가 **201**로 저장됐습니다. 이제는 저장하기 전에 막혀 400과 `INVALID_AMOUNT`로 답합니다."
      ],
      "note": "비용: Bean Validation처럼 필드 오류를 모아 알리지 못하고 첫 오류 하나만 알립니다. 요청 DTO의 `@Positive`와 `@Valid`는 구현하지 않았습니다.",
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
          "label": "0원 준비",
          "description": "클라이언트가 0원으로 준비를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "Payment.create",
          "description": "Payment.create가 0 이하 금액을 막는다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "Payment.create",
                    "tone": "expired"
                  },
                  {
                    "id": "server-n",
                    "label": "양수만 존재",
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
          "to": "client",
          "kind": "error",
          "label": "400 INVALID_AMOUNT",
          "description": "결제 서버가 400 INVALID_AMOUNT로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "저장 안 함",
          "description": "결제는 저장되지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "저장 안 함",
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
      "source": {"id": "result", "lines": [[7, 8]], "caption": "전체 270개(2장까지 241개 + 3장 29개)가 통과했고, 라인 커버리지는 **99.5%**(214줄 중 213줄)입니다."},
      "title": "270개 통과, 비교 구현 4개의 실패",
      "detail": [
        "출발 코드에서 실패하던 10개가 모두 통과했고, 전체 270개(2장까지 241개 + 3장 29개)가 통과했습니다. 라인 커버리지는 **99.5%**(214줄 중 213줄)입니다.",
        "비교 구현 4개를 같은 계약 7개로 돌리자 비교 A 2개, B 5개, C 2개, D 1개가 실패했습니다. `knownFailingTest` 전체는 41개 중 16개 실패입니다."
      ],
      "note": "이번 장에는 처리량·지연·경합에 대한 주장이 없어서 k6는 돌리지 않았습니다.",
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
            "items": [
              {
                "id": "pg-b",
                "label": "승인 1번",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVED",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "100원으로 승인",
          "description": "클라이언트가 100원으로 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "400",
          "description": "결제 서버가 400으로 거부한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 키로 다시 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200 승인",
          "description": "결제 서버가 기록된 승인 결과로 200을 답한다"
        }
      ]
    },
    {
      "id": "s14",
      "title": "아직 풀지 못한 것",
      "detail": [
        "같은 결제 키로 다시 왔는데 결제가 `AUTHENTICATED`이면 여전히 409입니다. PG 답을 기다리는 중인지, 결과를 모르는지, 502로 끝났는지 구분하지 못하고, 4장에서 다룹니다.",
        "같은 요청이 동시에 들어오는 경우는 확인하지 않았습니다(7장). 다시 온 요청에 지금 상태로 답하는 방식은 부분 취소에 쓸 수 없어서, 5장에서 `Idempotency-Key`를 다룹니다."
      ],
      "note": "금액 조작 시도는 로그에만 남고 결제 기록에는 남지 않습니다.",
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
                "tone": "warn"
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 키로 다시",
          "description": "응답 전에 같은 키로 요청이 다시 온다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "409",
          "description": "결제가 AUTHENTICATED라 여전히 409로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제는 결과가 아직 없는 AUTHENTICATED로 남는다",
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
                    "label": "결과가 아직 없음",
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
      "승인 요청의 금액을 저장한 금액과 비교하고, 다르면 PG를 부르지 않고 400 `AMOUNT_MISMATCH`로 거부합니다. PG에는 저장한 금액을 보냅니다.",
      "금액은 값만 비교하는 `compareTo`로 비교합니다. `equals`는 `15000.00`과 `15000`을 다르게 봐 정상 승인까지 거부했습니다.",
      "`paymentKey`를 저장해 같은 키의 재요청에는 기록된 결과로 답하고, 다른 키는 409로 거부합니다.",
      "같은 주문번호·같은 금액의 준비는 있는 결제를 201로 돌려주고, 금액이 다르면 409 `DUPLICATE_ORDER`입니다.",
      "0 이하 금액은 `Payment.create`에서 막아 400 `INVALID_AMOUNT`로 답합니다.",
      "전체 270개 테스트가 통과했습니다. `AUTHENTICATED` 결제의 재요청과 동시 요청은 뒤 장에서 다룹니다."
    ]
  }
}

export default lesson
