// 4장 PG 응답을 받지 못한 결제와 보정 — 사실은 content/payment-approval-unknown/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-approval-unknown",
  "category": "payment",
  "order": 4,
  "title": "PG 응답을 받지 못한 결제와 보정",
  "subtitle": "PG 답을 받지 못한 결제를 결과 모름으로 표시하고, 대기 시간 뒤 PG에 조회해 맞춥니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 321,
      "sublabel": "승인 요청"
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
      "sublabel": "카드사 승인",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 640,
      "y": 495,
      "sublabel": "결제 상태",
      "w": 200
    },
    {
      "id": "sched",
      "label": "주기 보정",
      "kind": "scheduler",
      "x": 905,
      "y": 321,
      "sublabel": "@Scheduled"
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
    },
    {
      "id": "sched-pg",
      "from": "sched",
      "to": "pg"
    },
    {
      "id": "sched-db",
      "from": "sched",
      "to": "db"
    },
    {
      "id": "server-sched",
      "from": "server",
      "to": "sched",
      "hidden": true,
      "dashed": true
    }
  ],
  "intro": {
    "problem": "PG 답이 시간 제한 안에 오지 않거나 승인 뒤 결과 기록이 실패하면, PG에는 승인이 남았는데 결제는 `AUTHENTICATED`로 남습니다. 이 상태만으로는 재요청에도 보정에도 결과를 모르는 결제를 가려낼 수 없습니다.",
    "why": [
      "이 장에서는 PG 답을 받지 못한 결제를 새 상태 `APPROVAL_UNKNOWN`(결과 모름)으로 남기고, 따로 도는 주기 보정이 PG에 주문번호로 조회해 승인이나 승인 실패로 닫습니다.",
      "보정은 승인을 요청한 지 대기 시간이 지난 결제만 조회해, PG가 처리를 마치기 전에 \"기록 없음\"을 \"승인 없음\"으로 읽는 일을 피합니다. 결과 모름조차 기록하지 못한 `AUTHENTICATED` 결제도 보정 대상에 넣습니다."
    ],
    "goals": [
      "PG 답이 늦어 결제가 인증 상태에 머무는 흐름",
      "결과 모름으로 남긴 결제를 주기 보정이 PG 조회로 닫는 흐름",
      "망취소와 바로 조회가 조회 보정과 다르게 끝나는 모습",
      "결과 모름 결제의 재요청에 202로 답하는 흐름"
    ]
  },
  "sources": [
    {
      "id": "confirm0",
      "title": "PaymentConfirmService — 출발 코드",
      "lang": "java",
      "code": "public PaymentResult confirm(ConfirmPaymentCommand command) {\n    Payment payment = paymentRecorder.authenticate(command);\n    if (payment.isConfirmedWith(command.paymentKey())) {\n        return PaymentResult.from(payment);\n    }\n    PaymentApproval approval = paymentGateway.approve(command.paymentKey(), payment.getOrderId(), payment.getAmount());\n    return paymentRecorder.recordApproval(command.orderId(), approval);\n}"
    },
    {
      "id": "fail",
      "title": "출발 코드의 4장 테스트 결과",
      "lang": "text",
      "code": "tests=320 failures=51 errors=0 time=35.594s\n## 결과 모름 보정 — 운영 구현\nPASS 이미 승인된 결제는 보정해도 승인 상태 그대로다 (1.088s)\nFAIL 카드사 승인 뒤 결과 기록이 실패해도, 보정 뒤 결제 기록이 카드사와 어긋나지 않는다 (0.097s) | org.opentest4j.AssertionFailedError: [카드사 상태 DONE 와 짝] expected: APPROVED but was: AUTHENTICATED\nFAIL 카드사가 거절했지만 답을 받지 못하면, 보정 뒤 승인 실패로 닫힌다 (1.57s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: AUTHENTICATED\nFAIL 카드사가 승인했지만 답이 시간 제한을 넘기면, 보정 뒤 결제 기록이 카드사와 어긋나지 않는다 (1.563s) | org.opentest4j.AssertionFailedError: [카드사 상태 DONE 와 짝] expected: APPROVED but was: AUTHENTICATED\nFAIL 결과를 모르는 결제에 같은 결제 키로 다시 오면 확인 중이라고 답한다 (1.034s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot AUTHENTICATE a payment in AUTHENTICATED status.\nPASS 결과를 모르는 결제에 같은 결제 키로 다시 오면 카드사에 다시 승인을 요청하지 않는다 (1.04s)\nPASS 보정 중 카드사에 보낸 확인 요청에도 답이 없으면 결제 상태를 바꾸지 않는다 (1.552s)\nFAIL 확인 요청에 답이 없던 결제는 다음 보정에서 다시 확인해 카드사와 맞춘다 (1.559s) | org.opentest4j.AssertionFailedError: [카드사 상태 DONE 와 짝] expected: APPROVED but was: AUTHENTICATED\nFAIL 승인 요청이 카드사에 닿지 않았으면, 보정 뒤 승인 실패로 닫힌다 (1.561s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: AUTHENTICATED\n## 결제 금액과 승인 요청 확인\nFAIL 결과를 모르는 결제는 같은 결제 키의 요청을 이미 카드사에 보낸 요청으로 본다 (0.0s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot MARK_APPROVAL_UNKNOWN a payment in AUTHENTICATED status.\n## 결제 상태 바꾸기 — 허용 전이 표\nFAIL 승인을 요청했지만 카드사 답을 받지 못한 결제는 결과 모름 상태가 된다 (0.001s) | com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot MARK_APPROVAL_UNKNOWN a payment in AUTHENTICATED status.\n(같은 이유로 14개 실패. State 패턴, Spring Statemachine 비교 구현도 각 14개 실패)\n## 결제 API\nFAIL 카드사 답을 받지 못한 결제는 다시 조회하면 결과 모름 상태다 (0.536s) | org.opentest4j.AssertionFailedError: expected: \"APPROVAL_UNKNOWN\" but was: \"AUTHENTICATED\"\nFAIL 결과를 모르는 결제에 같은 승인 요청을 다시 보내면 확인 중이라고 답한다 (0.538s) | org.opentest4j.AssertionFailedError: expected: 202 but was: 409\n(통과한 API 테스트 16개 생략)"
    },
    {
      "id": "transition",
      "title": "PaymentStatus — 결과 모름 전이",
      "lang": "java",
      "code": "allow(AUTHENTICATED, MARK_APPROVAL_UNKNOWN, APPROVAL_UNKNOWN);\nallow(AUTHENTICATED, EXPIRE, EXPIRED);\n\n// 결과 모름은 카드사에 확인한 결과로만 닫는다. 승인이 남았을 수 있어 만료로 닫지 않는다\nallow(APPROVAL_UNKNOWN, APPROVE, APPROVED);\nallow(APPROVAL_UNKNOWN, FAIL_APPROVAL, APPROVAL_FAILED);"
    },
    {
      "id": "cmpC",
      "title": "비교 C — 시간 초과 직후 바로 조회한 결과",
      "lang": "text",
      "code": "FAIL 카드사가 승인했지만 답이 시간 제한을 넘기면, 보정 뒤 결제 기록이 카드사와 어긋나지 않는다 (1.604s) | org.opentest4j.AssertionFailedError: [카드사 상태 DONE 와 짝] expected: APPROVED but was: APPROVAL_FAILED"
    },
    {
      "id": "targets",
      "title": "PaymentReconciler — 보정 대상 상태",
      "lang": "java",
      "code": "// 보정 대상 상태. 카드사 승인 뒤 결과 기록이 실패하면 결과 모름조차 남지 않고 인증 상태에 머무르므로 함께 본다.\n// 비교 구현(망취소)도 같은 대상을 본다\npublic static final Set<PaymentStatus> TARGETS = Set.of(PaymentStatus.APPROVAL_UNKNOWN, PaymentStatus.AUTHENTICATED);"
    },
    {
      "id": "inquire",
      "title": "PG 조회 응답 읽기 — toInquiry",
      "lang": "java",
      "code": "private static PaymentInquiry toInquiry(String orderId, RestClient.RequestHeadersSpec.ConvertibleClientHttpResponse response)\n        throws IOException {\n    if (response.getStatusCode().is2xxSuccessful()) {\n        return PgPaymentStatus.inquiryOf(response.bodyTo(PgPaymentResponse.class).status());\n    }\n    if (isPaymentNotFound(response)) {\n        return PaymentInquiry.NOT_APPROVED;\n    }\n    throw new PaymentGatewayFailedException(orderId, response.getStatusCode().value());\n}\n\n// 404 라도 결제가 없다는 답일 때만 기록 없음으로 읽는다. 주소를 잘못 부른 404 를 승인 없음으로 읽으면 안 된다\nprivate static boolean isPaymentNotFound(RestClient.RequestHeadersSpec.ConvertibleClientHttpResponse response)\n        throws IOException {\n    return response.getStatusCode().value() == 404\n            && PAYMENT_NOT_FOUND.equals(response.bodyTo(PgErrorResponse.class).code());\n}"
    },
    {
      "id": "controller",
      "title": "PaymentController — 결과 모름이면 202",
      "lang": "java",
      "code": "// 결과를 모르는 결제에 다시 온 승인 요청: 카드사에 다시 묻지 않고 확인 중이라는 뜻으로 202 를 준다(4장).\n// 처음 요청이 시간 초과로 끝날 때는 504(PAYMENT_GATEWAY_NO_RESPONSE)를 그대로 준다\nprivate static HttpStatus statusOf(PaymentResult result) {\n    if (result.status().isApprovalUnknown()) {\n        return HttpStatus.ACCEPTED;\n    }\n    return HttpStatus.OK;\n}"
    },
    {
      "id": "config",
      "title": "application.properties — 보정 대기 시간과 주기",
      "lang": "properties",
      "code": "# 결과 모름 보정(4장). 승인을 요청한 지 wait-after-request 가 지난 결과 모름 결제를 interval 마다 카드사에 조회해 맞춘다.\n# wait-after-request 는 PG 연결·읽기 시간 제한(1s + 5s)보다 길게, 카드사가 늦게라도 처리를 마쳤을 만큼으로 둔다.\npayment.reconciliation.wait-after-request=1m\npayment.reconciliation.interval=1m"
    },
    {
      "id": "batch",
      "title": "같은 결제 12건 보정 결과",
      "lang": "text",
      "code": "## 운영 구현(조회 보정) / 보정 때 카드사가 바로 답함\n결제 12건\n카드사 승인 처리 6건, 카드사 취소 0건\n카드사 최종 상태 {ABORTED=3, DONE=6, NONE=3}\n승인 응답 직후 결제 상태 {APPROVAL_UNKNOWN=10, AUTHENTICATED=2}\n보정 뒤 결제 상태 {APPROVAL_FAILED=6, APPROVED=6}\n보정 뒤에도 승인 결과를 남기지 못한 결제(인증·결과 모름) 0건\n카드사와 어긋난 결제 0건\n카드사 승인이 남고 결제도 승인인 건(매출로 남는 결제) 6건\n보정 횟수 1번, 첫 보정부터 끝까지 1403ms\n\n## 비교 A 망취소 / 보정 때 카드사가 바로 답함\n결제 12건\n카드사 승인 처리 6건, 카드사 취소 6건\n카드사 최종 상태 {ABORTED=3, CANCELED=6, NONE=3}\n승인 응답 직후 결제 상태 {APPROVAL_UNKNOWN=10, AUTHENTICATED=2}\n보정 뒤 결제 상태 {APPROVAL_FAILED=12}\n보정 뒤에도 승인 결과를 남기지 못한 결제(인증·결과 모름) 0건\n카드사와 어긋난 결제 0건\n카드사 승인이 남고 결제도 승인인 건(매출로 남는 결제) 0건\n보정 횟수 1번, 첫 보정부터 끝까지 1424ms"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "confirm0", "lines": [[2, 2], [6, 7]], "caption": "인증을 기록한 뒤 PG에 승인을 요청하고, 답을 받으면 결과를 기록합니다."},
      "title": "인증을 기록하고 PG에 승인을 요청한다",
      "detail": [
        "4장 출발 코드의 승인 서비스는 3장 완성 코드와 같습니다. 인증을 기록한 뒤 PG에 승인을 요청하고, 답을 받으면 결과를 기록합니다.",
        "PG 클라이언트의 시간 제한은 2장에서 정한 **연결 1초, 읽기 5초**입니다."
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
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인을 알린다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "DONE",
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
      "source": {"id": "fail", "lines": [[6, 6]], "caption": "결제는 인증 기록 트랜잭션이 남긴 `AUTHENTICATED`에 머물지만, PG는 늦게라도 승인을 마칠 수 있습니다."},
      "title": "PG 답이 늦으면 결제는 인증 상태에 머문다",
      "detail": [
        "PG 답이 읽기 시간 제한 안에 오지 않으면 `PaymentGatewayNoResponseException`이 올라가 **504와 `PAYMENT_GATEWAY_NO_RESPONSE`**로 답합니다.",
        "결제는 인증 기록 트랜잭션이 남긴 `AUTHENTICATED`에 머뭅니다. 그런데 PG는 늦게라도 승인을 마칠 수 있습니다."
      ],
      "note": "계약 테스트는 읽기 시간 제한을 1초로 줄이고 Mock PG가 1.5초 뒤에 답하게 해서 이 상황을 만듭니다.",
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
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "kind": "error",
          "label": "1초 안에 답 없음",
          "description": "읽기 시간 제한 1초 안에 답이 오지 않는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 504로 응답 없음을 알린다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "DONE",
          "description": "Mock PG는 0.5초 뒤 승인을 마친다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "DONE",
                    "tone": "committed"
                  },
                  {
                    "id": "pg-n",
                    "label": "0.5초 뒤 승인을 마침",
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
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제는 AUTHENTICATED에 머문다",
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
      "source": {"id": "fail", "lines": [[4, 4]], "caption": "PG 승인 뒤 결과 기록이 실패해도 결제는 `AUTHENTICATED`로 남습니다."},
      "title": "PG가 승인했는데 결과 기록이 실패한다",
      "detail": [
        "2장에서 확인한 것처럼, PG 승인 뒤 결과 기록이 실패해도 결제는 `AUTHENTICATED`로 남습니다.",
        "PG가 승인도 거절도 아닌 서버 오류로 답하면 **502**로 답하고, 이때도 결제는 `AUTHENTICATED`입니다."
      ],
      "note": "기록 실패는 2장과 같이 승인 상태로 바꾸는 저장을 MySQL 트리거로 막아서 만듭니다.",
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
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "승인됨",
          "description": "Mock PG가 승인을 알린다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "DONE",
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
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "APPROVED 저장",
          "description": "트리거가 APPROVED 저장을 막는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제는 AUTHENTICATED로 남는다",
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
                    "label": "트리거가 저장을 막음",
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
      "id": "s4",
      "source": {"id": "fail", "lines": [[1, 1], [7, 7], [19, 19]], "caption": "같은 결제 키로 다시 왔는데 결제가 `AUTHENTICATED`이면 409로 답해, 앞 요청이 PG 답을 기다리는 중인지, 시간 제한으로 결과를 모르는지, 502로 끝났는지 구분하지 못합니다."},
      "title": "다시 보내면 409, 이유를 구분하지 못한다",
      "detail": [
        "같은 결제 키로 다시 왔는데 결제가 `AUTHENTICATED`이면 409로 답합니다. 앞 요청이 PG 답을 기다리는 중인지, 시간 제한으로 결과를 모르는지, 502로 끝났는지 구분하지 못합니다.",
        "출발 코드에서 4장 테스트 320개 중 **51개가 실패**했습니다. 보정 계약 9개 중 6개가 실패했고, 대표적으로 PG는 `DONE`인데 결제는 `AUTHENTICATED`였습니다."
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
            "items": [
              {
                "id": "pg-b",
                "label": "DONE",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "AUTHENTICATED",
                "tone": "expired"
              }
            ]
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "같은 결제 키로 다시",
          "description": "클라이언트가 같은 결제 키로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "상태 확인",
          "description": "결제 서버가 결제 상태를 확인한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "409",
          "description": "AUTHENTICATED라 이유를 구분하지 못하고 409로 답한다"
        }
      ]
    },
    {
      "id": "s5",
      "source": {"id": "transition", "lines": [[1, 1], [4, 6]], "caption": "결과 모름은 승인이 남았을 수 있으므로 **PG에 확인한 결과로만** 승인이나 승인 실패로 닫고, 만료나 매입으로는 닫지 않습니다."},
      "title": "결정 1. 결과 모름 상태를 새로 둔다",
      "detail": [
        "이 장에서는 PG 답을 받지 못한 결제를 새 상태 `APPROVAL_UNKNOWN`(결과 모름)으로 남기기로 했습니다.",
        "`AUTHENTICATED`만으로는 재요청에도 보정에도 결과 모름 결제를 가려낼 수 없었기 때문입니다. 결과 모름은 승인이 남았을 수 있으므로 **PG에 확인한 결과로만** 승인이나 승인 실패로 닫고, 만료나 매입으로는 닫지 않습니다."
      ],
      "note": "비용: 전이 조합 테스트가 상태 9개 × 행위 7개에서 10개 × 8개로 커졌고, State 패턴과 Spring Statemachine 비교 구현에도 같은 전이를 넣어야 했습니다. 승인 시도마다 행을 남기는 별도 테이블은 구현하지 않았습니다.",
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
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "시간 초과",
          "description": "PG 답이 시간 안에 오지 않는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "MARK_APPROVAL_UNKNOWN",
          "description": "결제 서버가 결제를 APPROVAL_UNKNOWN으로 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_UNKNOWN",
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
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 504로 답한다"
        }
      ]
    },
    {
      "id": "s6",
      "source": {"id": "inquire", "lines": [[3, 8], [15, 16]], "caption": "404는 본문 코드가 `NOT_FOUND_PAYMENT`일 때만 \"승인 없음\"으로 읽습니다."},
      "title": "결정 2. PG에 주문번호로 조회해 맞춘다",
      "detail": [
        "결과 모름 결제를 PG에 **주문번호로 조회**해, 조회 결과대로 승인이나 승인 실패로 닫기로 했습니다. 주문번호는 결제 서버가 만들어 준비 때부터 결제 행에 늘 있는 키입니다.",
        "응답은 세 가지로 읽습니다. `DONE`·`PARTIAL_CANCELED`는 승인이 남음, `ABORTED`·`CANCELED`·`EXPIRED`와 404 `NOT_FOUND_PAYMENT`는 승인이 없음, `READY`·`IN_PROGRESS` 같은 값은 아직 정할 수 없어 그대로 둡니다."
      ],
      "note": "404는 본문 코드가 `NOT_FOUND_PAYMENT`일 때만 \"승인 없음\"으로 읽습니다. 주소를 잘못 부른 404를 승인 없음으로 읽으면 승인된 결제를 실패로 닫게 됩니다.",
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
                "label": "DONE",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVAL_UNKNOWN",
                "tone": "warn"
              }
            ]
          },
          "sched": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "결과 모름 결제 고르기",
          "description": "주기 보정이 결과 모름 결제를 고른다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "주문번호로 조회",
          "description": "주기 보정이 PG에 주문번호로 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "DONE",
          "description": "PG가 DONE으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "APPROVE",
          "description": "주기 보정이 결제를 APPROVED로 닫는다",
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
      "source": {"id": "batch", "lines": [[9, 9], [14, 14], [20, 20]], "caption": "PG가 승인한 6건을 조회 보정은 모두 `APPROVED`로 남겼고, 망취소는 6건 모두 취소해 **승인으로 남은 결제가 0건**이었습니다."},
      "title": "비교 A. 묻지 않고 취소를 보내는 망취소",
      "detail": [
        "망취소는 결과를 묻지 않고 PG에 취소를 보낸 뒤 승인 실패로 닫습니다. 망취소도 **보정 계약 9개를 모두 통과**했습니다. 계약은 PG 취소와 우리 쪽 승인 실패를 짝이 맞는 것으로 보기 때문입니다.",
        "차이는 같은 결제 묶음에서 드러났습니다. PG가 승인한 6건을 조회 보정은 모두 `APPROVED`로 남겼고, 망취소는 6건 모두 취소해 **승인으로 남은 결제가 0건**이었습니다."
      ],
      "note": "PG에 조회 API가 없거나 조회 답을 믿기 어려운 연동이라면 망취소가 맞습니다.",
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
                "label": "DONE",
                "tone": "committed"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVAL_UNKNOWN",
                "tone": "warn"
              }
            ]
          },
          "sched": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "결제 키로 취소",
          "description": "망취소가 결과를 묻지 않고 PG에 결제 키로 취소를 보낸다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "CANCELED",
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
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 취소됐다고 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "FAIL_APPROVAL",
          "description": "PG에서 끝난 승인을 되돌리고 결제를 APPROVAL_FAILED로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "끝난 승인을 되돌림",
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
      "source": {"id": "cmpC", "lines": [[1, 1]], "caption": "1초 시간 초과 직후에 조회하면 PG에는 아직 기록이 없어 404 `NOT_FOUND_PAYMENT`를 받고 승인 실패로 닫습니다."},
      "title": "비교 C. 시간 초과 직후 바로 조회하면",
      "detail": [
        "Mock PG가 1.5초 뒤 승인하는 결제를 1초 시간 초과 직후에 조회하면, PG에는 아직 기록이 없어 404 `NOT_FOUND_PAYMENT`를 받고 승인 실패로 닫습니다.",
        "그 뒤 0.5초 만에 PG에는 승인이 남습니다. 바로 조회하는 비교 C는 **계약 9개 중 4개가 실패**했습니다."
      ],
      "note": "PG가 처리를 마치기 전에 조회하면 \"기록 없음\"을 \"승인 없음\"과 구분할 수 없습니다.",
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
          },
          "sched": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "1초 시간 초과",
          "description": "1초 시간 초과가 난다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "바로 조회",
          "description": "결제 서버가 시간 초과 직후 바로 조회한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "404 NOT_FOUND_PAYMENT",
          "description": "PG가 아직 기록이 없어 404 NOT_FOUND_PAYMENT로 답한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVAL_FAILED",
          "description": "결제 서버가 결제를 APPROVAL_FAILED로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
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
          "from": "pg",
          "to": "pg",
          "kind": "error",
          "label": "DONE",
          "description": "0.5초 뒤 PG에는 승인이 남아 서로 어긋난다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "DONE",
                    "tone": "committed"
                  },
                  {
                    "id": "pg-n",
                    "label": "0.5초 뒤 승인이 남음",
                    "tone": "expired"
                  }
                ]
              },
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "PG 승인·우리 실패",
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
      "source": {"id": "config", "lines": [[3, 4]], "caption": "승인을 요청한 지 `wait-after-request`가 지난 결제만 조회하고, 앞 보정이 끝난 뒤 `interval`만큼 쉬고 다시 돌며, 기본값은 둘 다 1분입니다."},
      "title": "결정 3. 대기 시간이 지난 결제만 주기 보정에서 조회한다",
      "detail": [
        "승인을 요청한 지 `wait-after-request`가 지난 결제만, 따로 도는 주기 보정에서 조회하기로 했습니다. 대기 시간을 재려고 결제에 `authenticated_at` 컬럼을 더했습니다.",
        "보정은 오래된 것부터 **100건씩** 고르고, 앞 보정이 끝난 뒤 `interval`만큼 쉬고 다시 돕니다(`fixedDelayString`). 기본값은 둘 다 1분입니다."
      ],
      "note": "비용: 결과 모름이 확정되기까지 기본값이면 1분에서 2분 사이가 걸리고, 그동안 고객은 \"확인 중\"을 봅니다. PG가 첫 보정의 조회에만 늦게 답하게 하자 확정까지 보정 2번, 16322ms가 걸렸습니다.",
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
                "label": "DONE",
                "tone": "committed"
              },
              {
                "id": "pg-n",
                "label": "처리를 마친 뒤",
                "tone": "default"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVAL_UNKNOWN",
                "tone": "warn"
              },
              {
                "id": "db-n",
                "label": "인증 뒤 1분이 지남",
                "tone": "default"
              }
            ]
          },
          "sched": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "인증한 지 1분 지난 것 100건",
          "description": "주기 보정이 인증한 지 1분 지난 결제를 100건씩 고른다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "조회",
          "description": "주기 보정이 PG에 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "DONE",
          "description": "PG가 DONE으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "APPROVE",
          "description": "주기 보정이 결제를 APPROVED로 닫는다",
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
      "id": "s10",
      "source": {"id": "targets", "lines": [[3, 3]], "caption": "기록을 막는 DB 실패가 일어난 순간에는 결과 모름조차 기록할 수 없어서, 대기 시간이 지난 `AUTHENTICATED` 결제도 결과 모름과 같은 보정 대상에 넣었습니다."},
      "title": "결정 4. 인증 상태에 남은 결제도 보정 대상에 넣는다",
      "detail": [
        "기록을 막는 DB 실패가 일어난 순간에는 결과 모름조차 기록할 수 없습니다. 그래서 대기 시간이 지난 `AUTHENTICATED` 결제도 결과 모름과 같은 보정 대상에 넣기로 했습니다.",
        "요청 안에서 0.1초씩 쉬며 세 번까지 기록해 보는 비교 D는 **계약 9개 중 1개**, 기록 실패 테스트가 실패했습니다. 재시도가 모두 실패한 결제가 보정 대상이 아니라서 그대로 남았습니다."
      ],
      "note": "이 대상에는 PG가 5xx로 답해 502로 끝난 결제도 들어갑니다. Mock PG에 기록이 없어 조회가 404를 받고 `APPROVAL_FAILED`로 닫혔습니다.",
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
                "label": "DONE",
                "tone": "committed"
              }
            ]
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
                "label": "기록 실패로 남은 결제",
                "tone": "default"
              }
            ]
          },
          "sched": {
            "status": "active",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "오래된 AUTHENTICATED도",
          "description": "주기 보정이 오래된 AUTHENTICATED 결제도 고른다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "조회",
          "description": "주기 보정이 PG에 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "DONE",
          "description": "PG가 DONE으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "APPROVE",
          "description": "주기 보정이 결제를 APPROVED로 닫는다",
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
      "id": "s11",
      "source": {"id": "controller", "lines": [[1, 5]], "caption": "결과 모름 결제에 같은 결제 키로 다시 온 요청에는 PG를 부르지 않고 **202와 `APPROVAL_UNKNOWN`**으로 답합니다."},
      "title": "결정 5. 결과 모름 결제의 재요청에는 202로 답한다",
      "detail": [
        "첫 요청의 시간 초과는 지금처럼 **504**로 답합니다. 그 요청은 실제로 PG 답을 받지 못했고, 오류 응답 모양을 2장부터 전역 예외 처리기 한 곳에서 정해 왔기 때문입니다.",
        "결과 모름 결제에 같은 결제 키로 다시 온 요청에는 PG를 부르지 않고 **202와 `APPROVAL_UNKNOWN`**으로 답합니다. 클라이언트는 결제 조회 API로 상태가 바뀌었는지 다시 확인합니다."
      ],
      "note": "비용: 202 응답에는 언제 다시 확인하라는 정보를 담지 않았습니다. 결제가 `AUTHENTICATED`이면 재요청은 여전히 409입니다.",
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
                "label": "APPROVAL_UNKNOWN",
                "tone": "warn"
              }
            ]
          },
          "sched": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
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
          "label": "같은 결제 키로 다시",
          "description": "클라이언트가 같은 결제 키로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "상태 확인",
          "description": "결제 서버가 결제 상태를 확인한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "202 APPROVAL_UNKNOWN",
          "description": "PG를 부르지 않고 202 APPROVAL_UNKNOWN으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "결제 조회 GET",
          "description": "클라이언트가 결제 조회 API를 부른다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "지금 상태",
          "description": "결제 서버가 지금 상태를 돌려준다"
        }
      ]
    },
    {
      "id": "s12",
      "source": {"id": "batch", "lines": [[2, 2], [8, 10], [19, 21]], "caption": "조회 보정과 망취소 모두 **PG와 어긋난 결제 0건, 보정 1번**에 끝났고, 매출로 남는 결제는 조회 보정 6건, 망취소 0건이었습니다."},
      "title": "같은 결제 12건으로 잰 결과",
      "detail": [
        "늦은 승인 4건, 늦은 거절 3건, 닿지 않은 요청 3건, 기록 실패 2건으로 이루어진 같은 12건을 구현마다 보정했습니다.",
        "조회 보정과 망취소 모두 **PG와 어긋난 결제 0건, 보정 1번**에 끝났습니다. 매출로 남는 결제는 조회 보정 6건, 망취소 0건이었습니다. 비교 B(아무것도 안 함)는 12건, 비교 C는 6건, 비교 D는 2건이 어긋났습니다."
      ],
      "note": "4장 완성 코드의 전체 테스트는 373개 모두 통과했고, 출발 코드에서 실패하던 51개가 모두 통과했습니다.",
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
                "label": "승인 6 · 없음 6",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVED 6·FAILED 6",
                "tone": "committed"
              }
            ]
          },
          "sched": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-sched": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "12건 조회",
          "description": "주기 보정이 12건을 PG에 조회한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "결과 모름 10 · 인증 2",
          "description": "결과 모름 10건과 인증 상태 2건을 고른다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "승인 6 · 없음 6",
          "description": "PG가 승인 6건, 승인 없음 6건으로 답한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "어긋남 0건",
          "description": "조회 보정 뒤 PG와 어긋난 결제가 0건이다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED 6·FAILED 6",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "조회 보정",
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
      "title": "아직 풀지 못한 것",
      "detail": [
        "결제 서버가 여러 대면 보정 작업이 서버마다 돌아, 같은 결과 모름 결제를 여러 서버가 동시에 조회하고 기록합니다. 7장 동시성 제어에서 다룹니다.",
        "닫히지 않는 결제가 100건 넘게 쌓이면 그 뒤 결제는 보정되지 않습니다. 보정 대기 시간을 PG 시간 제한보다 짧게 설정해도 서버를 시작할 때 막는 검사가 없습니다."
      ],
      "note": "실제 PG가 5xx로 답하면서 승인을 남기는지는 확인하지 못했습니다. Mock PG는 남기지 않는다고 가정했습니다.",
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
          },
          "sched": {
            "status": "idle",
            "items": [
              {
                "id": "sched-b",
                "label": "서버마다 돌면?",
                "tone": "warn"
              },
              {
                "id": "sched-n",
                "label": "7장에서 다룸",
                "tone": "default"
              }
            ]
          }
        },
        "edges": {
          "server-sched": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "서버 A 조회",
          "description": "서버 A의 보정이 같은 결제를 조회한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "서버 B 조회",
          "description": "서버 B의 보정도 같은 결제를 조회한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "pg",
          "to": "pg",
          "kind": "error",
          "label": "같은 결제를 두 번",
          "description": "같은 결과 모름 결제를 두 서버가 동시에 조회한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "같은 결제를 두 번",
                    "tone": "warn"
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
      "PG 답을 받지 못한 결제는 `APPROVAL_UNKNOWN`으로 남기고, PG에 확인한 결과로만 승인이나 승인 실패로 닫습니다.",
      "주기 보정은 PG에 주문번호로 조회해 `DONE`이면 승인, 승인 없음이면 승인 실패로 닫고, 아직 정할 수 없는 값이면 그대로 둡니다.",
      "시간 초과 직후 바로 조회하면 PG가 처리를 마치기 전이라 승인을 실패로 닫을 수 있어, 대기 시간이 지난 결제만 조회합니다.",
      "기록 실패로 `AUTHENTICATED`에 남은 결제도 대기 시간이 지나면 보정 대상에 넣습니다.",
      "첫 요청의 시간 초과는 504로, 결과 모름 결제의 재요청은 PG를 부르지 않고 202 `APPROVAL_UNKNOWN`으로 답합니다.",
      "같은 12건으로 재 보니 조회 보정과 망취소 모두 어긋남 0건이었고, 매출로 남는 결제는 조회 보정 6건, 망취소 0건이었습니다."
    ]
  }
}

export default lesson
