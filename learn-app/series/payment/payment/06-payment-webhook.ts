// 6장 PG 웹훅 처리 — 사실은 content/payment-webhook/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-webhook",
  "category": "payment",
  "order": 6,
  "title": "PG 웹훅 처리",
  "subtitle": "PG가 보내는 결제 상태 알림을 신호로만 쓰고, PG에 다시 조회한 상태를 따라가 결제를 PG와 맞춥니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "fake",
      "label": "위조 알림",
      "kind": "monitor",
      "x": 95,
      "y": 129,
      "sublabel": "인증 없는 주소"
    },
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 495,
      "sublabel": "승인 요청"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 345,
      "y": 321,
      "sublabel": "웹훅 받기",
      "w": 200
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 640,
      "y": 129,
      "sublabel": "알림 보내기",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 640,
      "y": 495,
      "sublabel": "결제 · 받은 알림",
      "w": 200
    },
    {
      "id": "proc",
      "label": "주기 작업",
      "kind": "scheduler",
      "x": 905,
      "y": 321,
      "sublabel": "알림 처리 · 보정"
    }
  ],
  "edges": [
    {
      "id": "fake-server",
      "from": "fake",
      "to": "server"
    },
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
      "id": "proc-pg",
      "from": "proc",
      "to": "pg"
    },
    {
      "id": "proc-db",
      "from": "proc",
      "to": "db"
    }
  ],
  "intro": {
    "problem": "알림 본문의 상태를 그대로 옮기면 위조 알림으로 결제가 취소되고, 승인 답보다 먼저 온 알림 뒤에 답 기록이 막히며, PG에서만 일어난 부분 취소는 우리 기록에 들어오지 않습니다.",
    "why": [
      "이 장에서는 알림을 \"이 결제를 다시 보라\"는 신호로만 쓰고, PG 결제 조회로 지금 상태와 취소 이력을 다시 읽어 맞춥니다. 다시 읽은 상태가 갈 수 있는 방향이면 따라가고, 이미 지난 상태면 아무것도 하지 않습니다.",
      "PG 취소 이력은 `transactionKey`로 맞춰 처리 자체를 멱등으로 합니다. 받은 알림은 `payment_webhook`에 남기고 바로 200으로 답하며, PG 조회와 반영은 주기 처리기가 맡습니다."
    ],
    "goals": [
      "알림 본문을 그대로 믿을 때 위조 알림이 반영되는 모습",
      "알림을 신호로만 받고 PG에 다시 조회해 따라가는 흐름",
      "PG 취소 이력을 transactionKey로 맞춰 새 취소만 들여오는 흐름",
      "알림을 남기고 바로 200으로 답한 뒤 처리기가 반영하는 흐름"
    ]
  },
  "sources": [
    {
      "id": "start",
      "title": "PaymentWebhookService — 출발 코드의 알림 받기",
      "lang": "java",
      "code": "@Transactional\npublic void receive(ReceiveWebhookCommand command) {\n    if (command.isPaymentStatusChange()) {\n        find(command.orderId()).report(GatewayStatus.of(command.reportedStatus()));\n    }\n}"
    },
    {
      "id": "startFail",
      "title": "출발 구조의 6장 테스트 결과",
      "lang": "text",
      "code": "tests=20 failures=14 errors=0 time=39.454s\n## 카드사 웹훅 받기 API\nFAIL 승인된 결제의 승인 알림을 받으면 받았다고 답한다 (0.996s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 409\nPASS 결제 상태 알림이 아닌 알림에도 받았다고 답한다 (0.038s)\nFAIL 주문번호가 없는 결제 상태 알림에도 받았다고 답한다 (0.016s) | org.opentest4j.AssertionFailedError: expected: 200 but was: 404\nPASS 읽을 수 없는 알림 본문에는 요청을 읽을 수 없다고 답한다 (0.007s)\n## 카드사 웹훅 처리 — 운영 구현\nFAIL 같은 상태의 알림이 다른 때에 다시 와도 취소 기록은 하나만 생긴다 (0.3s) | java.lang.AssertionError: Expected size: 1 but was: 0 in: []\nFAIL 결과 모름 취소에 알림이 오면 보정 대기 시간 전에 그 취소가 끝난 취소로 닫힌다 (1.736s) | org.opentest4j.AssertionFailedError: expected: DONE but was: UNKNOWN\nPASS 결과 모름 결제에 승인 알림이 오면 보정 대기 시간 전에 승인으로 맞춰진다 (1.697s)\nFAIL 취소 알림이 승인 알림보다 먼저 와도 결제는 카드사와 같아진다 (1.79s) | org.opentest4j.AssertionFailedError: [카드사 잔액] expected: 0.00 but was: 15000\nFAIL 승인 알림이 승인 응답보다 먼저 와도 결제는 승인 하나로 맞는다 (0.124s) | java.util.concurrent.CompletionException: com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot APPROVE a payment in APPROVED status.\nPASS 결과 모름 취소에 알림이 와도 카드사 취소를 따로 한 번 더 기록하지 않는다 (1.687s)\nFAIL 모르는 주문의 알림에도 받았다고 답한다 (0.874s) | org.opentest4j.AssertionFailedError: Expecting actual: [404] to contain exactly (and in same order): [200] but some elements were not found: [200] and others were not expected: [404]\nFAIL 카드사에서만 일어난 부분 취소 알림이 오면 남은 금액이 카드사 잔액과 같아진다 (0.145s) | org.opentest4j.AssertionFailedError: expected: 10000.00 but was: 15000\nFAIL 같은 취소 알림이 두 번 와도 취소 기록은 하나만 생긴다 (0.146s) | java.lang.AssertionError: Expected size: 1 but was: 0 in: []\nPASS 모르는 주문의 알림으로 결제를 만들지 않는다 (0.849s)\nPASS 카드사 조회가 늦어도 알림에는 10초 안에 받았다고 답한다 (0.137s)\nFAIL 카드사 기록과 다른 취소 알림이 와도 결제를 취소하지 않는다 (0.137s) | org.opentest4j.AssertionFailedError: expected: APPROVED but was: APPROVAL_CANCELED\nFAIL 같은 알림이 두 번 와도 두 번 모두 받았다고 답한다 (0.883s) | org.opentest4j.AssertionFailedError: Expecting actual: [409, 409] to contain exactly (and in same order): [200, 200] but some elements were not found: [200, 200] and others were not expected: [409, 40\nFAIL 카드사에 승인이 없는 결과 모름 결제에 승인 알림이 와도 승인으로 바꾸지 않는다 (1.675s) | org.opentest4j.AssertionFailedError: expected: APPROVAL_UNKNOWN but was: APPROVED\nFAIL 결과 모름 취소에 알림이 오면 보정 대기 시간 전에 남은 금액이 카드사 잔액과 같아진다 (1.718s) | org.opentest4j.AssertionFailedError: expected: 10000.00 but was: 15000\nFAIL 카드사 조회에 실패한 알림은 다음 처리 때 다시 확인해 카드사 잔액과 맞춘다 (0.146s) | org.opentest4j.AssertionFailedError: expected: 10000.00 but was: 15000"
    },
    {
      "id": "trustBody",
      "title": "비교 B — 표에 없는 전이는 409",
      "lang": "java",
      "code": "GatewayPayment gatewayPayment = paymentGateway.findPayment(command.orderId());\nPaymentAction action = actionOf(gatewayPayment.getStatus());\nif (Objects.nonNull(action) && payment.getStatus().refuses(action)) {\n    throw new InvalidPaymentTransitionException(payment.getStatus().name(), action.name());\n}\npaymentWebhookRecorder.follow(command.orderId(), gatewayPayment);"
    },
    {
      "id": "known",
      "title": "Payment.isUnknownTransaction — 아는 취소 키 거르기",
      "lang": "java",
      "code": "private boolean isUnknownTransaction(GatewayCancel gatewayCancel) {\n    return cancels.stream().noneMatch(cancel -> cancel.hasTransactionKey(gatewayCancel.getTransactionKey()));\n}"
    },
    {
      "id": "bodyHash",
      "title": "비교 D — 본문 해시로 거르기",
      "lang": "java",
      "code": "@PostMapping(PATH)\npublic void receive(@RequestBody String body) {\n    if (received.add(sha256(body))) {\n        service.receive(jsonMapper.readValue(body, PaymentWebhookRequest.class).toCommand());\n    }\n}"
    },
    {
      "id": "inRequest",
      "title": "비교 E — 요청 안에서 조회·반영",
      "lang": "java",
      "code": "public void receive(ReceiveWebhookCommand command) {\n    if (isNothingToFollow(command)) {\n        return;\n    }\n    GatewayPayment gatewayPayment = paymentGateway.findPayment(command.orderId());\n    paymentWebhookRecorder.follow(command.orderId(), gatewayPayment);\n}"
    },
    {
      "id": "followCancels",
      "title": "Payment.followCancels — 우리 취소와 먼저 짝짓기",
      "lang": "java",
      "code": "private void followCancels(List<GatewayCancel> gatewayCancels, Instant now) {\n    List<GatewayCancel> unknown = new ArrayList<>(gatewayCancels.stream()\n            .filter(this::isUnknownTransaction)\n            .toList());\n    cancels.stream()\n            .filter(PaymentCancel::isAwaitingResult)\n            .forEach(cancel -> completeIfMatched(cancel, unknown));\n    unknown.forEach(gatewayCancel -> recordGatewayCancel(gatewayCancel, now));\n}\n\nprivate void completeIfMatched(PaymentCancel cancel, List<GatewayCancel> unmatched) {\n    GatewayCancel matched = sameAmountOf(cancel, unmatched);\n    if (Objects.nonNull(matched)) {\n        unmatched.remove(matched);\n        complete(cancel, matched.getTransactionKey());\n    }\n}"
    },
    {
      "id": "reconcileOnly",
      "title": "비교 F — 주기 보정만 돌리기",
      "lang": "java",
      "code": "// 알림 대신 4·5장 주기 보정을 지금 시각으로 한 번 돌린다. 보정 대기 시간(10초)이 지나지 않은 결제·취소는 보지 않는다\n@Override\nvoid process() {\n    paymentReconciler.reconcile(Instant.now());\n    paymentCancelReconciler.reconcile(Instant.now());\n}"
    },
    {
      "id": "receive",
      "title": "PaymentWebhookService.receive — 남기고 바로 답하기",
      "lang": "java",
      "code": "@Transactional\npublic void receive(ReceiveWebhookCommand command) {\n    if (isNothingToFollow(command)) {\n        log.info(\"A webhook with nothing to follow was received and left as is.\");\n        return;\n    }\n    paymentWebhookRepository.save(PaymentWebhook.received(command.orderId(), command.eventType(),\n            command.reportedStatus(), command.reportedCreatedAt(), clock.instant()));\n}\n\nprivate static boolean isNothingToFollow(ReceiveWebhookCommand command) {\n    if (command.isPaymentStatusChange()) {\n        return Objects.isNull(command.orderId());\n    }\n    return true;\n}"
    },
    {
      "id": "processor",
      "title": "PaymentWebhookProcessor — 주문마다 PG 조회",
      "lang": "java",
      "code": "public void process() {\n    Map<String, List<Long>> byOrder = paymentWebhookRepository.findReceived().stream()\n            .collect(Collectors.groupingBy(PaymentWebhook::getOrderId, LinkedHashMap::new,\n                    Collectors.mapping(PaymentWebhook::getId, Collectors.toList())));\n    byOrder.forEach(this::process);\n}\n\nprivate void process(String orderId, List<Long> webhookIds) {\n    if (paymentRepository.findByOrderId(orderId).isEmpty()) {\n        paymentWebhookRecorder.ignore(webhookIds);\n        return;\n    }\n    try {\n        GatewayPayment gatewayPayment = paymentGateway.findPayment(orderId);\n        paymentWebhookRecorder.follow(orderId, webhookIds, gatewayPayment);\n    } catch (PaymentGatewayNoResponseException | PaymentGatewayFailedException unanswered) {\n        paymentWebhookRecorder.recordFailedLookup(webhookIds);\n        log.warn(\"Could not look up a payment for a webhook ({}). It will be processed again next time.\",\n                unanswered.getClass().getSimpleName());\n    }\n}"
    },
    {
      "id": "follow",
      "title": "Payment.follow — 갈 수 있는 방향만 따라가기",
      "lang": "java",
      "code": "public void follow(GatewayPayment gatewayPayment, Instant now) {\n    if (status.isAwaitingApprovalResult()) {\n        followApproval(gatewayPayment.getStatus());\n    }\n    if (status.holdsApproval()) {\n        followCancels(gatewayPayment.getCancels(), now);\n    }\n}\n\nprivate void followApproval(GatewayStatus gatewayStatus) {\n    if (gatewayStatus.hasApproval()) {\n        approve();\n        return;\n    }\n    if (gatewayStatus.isDeclined()) {\n        failApproval();\n    }\n}"
    },
    {
      "id": "batch",
      "title": "같은 알림 묶음 측정 결과",
      "lang": "text",
      "code": "## 운영 구현\n결제 18건, 카드사와 어긋난 결제(25초 뒤) 0건\n알림 36건, 첫 전송에 200 을 받지 못한 알림 0건, 재전송 0번, 재전송을 다 써도 200 을 받지 못한 알림 0건, 가장 늦은 첫 답 12ms\n묶음을 보내는 데 14746ms\n- 순서 바뀜(취소 알림이 승인 알림보다 먼저): 211ms, 103ms\n- 승인 알림이 승인 답보다 먼저: 104ms, 11ms\n- 같은 알림 두 번: 107ms, 216ms\n- 같은 상태를 다른 때에 다시: 194ms, 301ms\n- 위조 알림(전액 취소): 98ms, 87ms\n- 카드사 조회가 늦음(1.5초): 3163ms, 1885ms\n- 결과 모름 결제: 74ms, 3683ms\n- 결과 모름 취소: 1876ms, 336ms\n- 카드사에서만 일어난 부분 취소: 556ms, 648ms\n\n## 비교 B 표에 없는 전이는 오류로 답함\n결제 18건, 카드사와 어긋난 결제(25초 뒤) 0건\n알림 36건, 첫 전송에 200 을 받지 못한 알림 12건, 재전송 52번, 재전송을 다 써도 200 을 받지 못한 알림 6건, 가장 늦은 첫 답 1009ms\n묶음을 보내는 데 14750ms\n- 순서 바뀜(취소 알림이 승인 알림보다 먼저): 8636ms, 8616ms\n- 승인 알림이 승인 답보다 먼저: 79ms, 21ms\n- 같은 알림 두 번: 46ms, 35ms\n- 같은 상태를 다른 때에 다시: 14ms, 55ms\n- 위조 알림(전액 취소): 90ms, 66ms\n- 카드사 조회가 늦음(1.5초): 3445ms, 2275ms\n- 결과 모름 결제: 114ms, 100ms\n- 결과 모름 취소: 2313ms, 1100ms\n- 카드사에서만 일어난 부분 취소: 17ms, 121ms"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "start", "lines": [[3, 4]], "caption": "결제 상태 알림이면 주문번호로 결제를 찾고, 본문에 적힌 상태를 허용 전이 표대로 그 자리에서 옮깁니다."},
      "title": "알림 본문의 상태를 그 자리에서 옮긴다",
      "detail": [
        "6장 출발 코드의 `POST /api/v1/webhooks/tosspayments`는 결제 상태 알림이면 주문번호로 결제를 찾고, 본문에 적힌 상태를 허용 전이 표대로 그 자리에서 옮깁니다. 결제가 없으면 404, 표에 없는 행위면 409 `INVALID_PAYMENT_TRANSITION`으로 답합니다.",
        "Mock PG는 승인(`DONE`), 거절(`ABORTED`), 취소(`PARTIAL_CANCELED`, `CANCELED`)로 상태가 바뀌면 `PAYMENT_STATUS_CHANGED`를 보냅니다. **10초 안에 200**을 받지 못하면 같은 본문으로 **7번까지** 다시 보냅니다."
      ],
      "note": "본문에는 `eventId`가 없습니다. 우리는 `data.orderId`와 `data.status`만 읽습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "removed",
            "items": []
          },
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
              }
            ]
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PAYMENT_STATUS_CHANGED",
          "description": "PG가 PAYMENT_STATUS_CHANGED 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "주문번호로 찾기",
          "description": "결제 서버가 주문번호로 결제를 찾는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "본문 상태대로 전이",
          "description": "결제 서버가 본문에 적힌 상태대로 전이한다",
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
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "pg",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 PG에 200으로 답한다"
        }
      ]
    },
    {
      "id": "s2",
      "source": {"id": "startFail", "lines": [[1, 1], [3, 3], [12, 12]], "caption": "늦게 온 승인 답을 기록하는 쪽이 `Cannot APPROVE a payment in APPROVED status.`로 막혔고, 출발 코드에서 6장 테스트 20개 중 **14개가 실패**했습니다."},
      "title": "승인 답보다 먼저 온 알림 뒤에 답 기록이 막힌다",
      "detail": [
        "승인 답보다 먼저 온 승인 알림이 결제를 승인한 뒤, 늦게 온 승인 답을 기록하는 쪽이 `Cannot APPROVE a payment in APPROVED status.`로 막혔습니다. 승인된 결제에 같은 승인 알림이 오면 409로 답했고, 409를 받은 PG는 같은 알림을 다시 보냅니다.",
        "출발 코드에서 6장 테스트 20개 중 **14개가 실패**했습니다(계약 11개, 운영 전용 1개, API 2개). 원인은 전이 표의 거부, 본문을 그대로 믿기, 부분 취소와 취소 이력을 옮기지 않기, 모르는 주문에 404 네 가지입니다."
      ],
      "note": "Mock PG의 시험용 조작으로 승인을 기록하고 알린 뒤 승인 답만 붙잡아 두어 이 순서를 만듭니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "removed",
            "items": []
          },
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
          "proc": {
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
          "description": "결제 서버가 PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "DONE",
          "description": "PG가 승인을 기록하고 승인 답만 붙잡아 둔다",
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
                    "label": "승인 답을 붙잡아 둠",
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
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "DONE 알림",
          "description": "승인 답보다 먼저 온 DONE 알림이 결제를 승인한다",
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
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "늦게 온 승인 답",
          "description": "늦게 온 승인 답이 결제 서버에 도착한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "APPROVE",
          "description": "이미 APPROVED라 승인 답 기록이 막힌다",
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
                    "label": "답 기록이 막힘",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "같은 DONE 알림",
          "description": "PG가 같은 DONE 알림을 보낸다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "server",
          "to": "pg",
          "kind": "error",
          "label": "409",
          "description": "결제 서버가 409로 답해 PG가 같은 알림을 다시 보낸다",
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
                    "label": "같은 알림을 다시 보냄",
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
      "source": {"id": "startFail", "lines": [[15, 15], [19, 19], [21, 21]], "caption": "본문을 그대로 믿어서 위조 취소 알림으로 승인된 결제가 `APPROVAL_CANCELED`가 되었고, PG에서만 일어난 부분 취소 알림은 무시해 우리 남은 금액은 15000원, PG 잔액은 10000원이었습니다."},
      "title": "위조 알림은 반영하고, PG 쪽 부분 취소는 무시한다",
      "detail": [
        "본문을 그대로 믿어서, PG 기록과 다른 위조 취소 알림으로 승인된 결제가 `APPROVAL_CANCELED`가 되었습니다. PG에 기록이 없는 결과 모름 결제도 위조 승인 알림으로 `APPROVED`가 되었습니다. 알림 주소에는 인증이 없어서 누구나 보낼 수 있습니다.",
        "부분 취소는 옮기지 않아서, PG에서만 일어난 부분 취소 알림을 무시했습니다. 우리 남은 금액은 15000원, PG 잔액은 10000원이었습니다. 모르는 주문의 알림에는 404로 답해, PG는 받지 못한 알림으로 보고 다시 보냅니다."
      ],
      "note": "PG에서만 일어난 취소는 가맹점 관리 화면에서 한 취소처럼 우리 서버를 거치지 않은 취소입니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "APPROVED",
                "tone": "committed"
              }
            ]
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "fake",
          "to": "server",
          "kind": "message",
          "label": "CANCELED 위조",
          "description": "위조된 CANCELED 알림이 들어온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "본문 상태대로 전이",
          "description": "본문대로 전이해 PG는 DONE인데 결제가 APPROVAL_CANCELED가 된다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "PG는 DONE",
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
          "to": "pg",
          "kind": "control",
          "label": "PARTIAL_CANCELED",
          "description": "PG에서만 부분 취소가 일어난다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
                    "tone": "new"
                  },
                  {
                    "id": "pg-n",
                    "label": "PG 쪽 부분 취소",
                    "tone": "default"
                  }
                ]
              },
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
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PARTIAL_CANCELED",
          "description": "PG가 PARTIAL_CANCELED 알림을 보낸다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "APPROVED",
          "description": "부분 취소를 옮기지 않아 남은 금액이 15000원 그대로다",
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
                    "label": "15000원 그대로",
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
      "source": {"id": "processor", "lines": [[14, 15]], "caption": "알림을 \"이 결제를 다시 보라\"는 신호로만 쓰고, PG 결제 조회로 지금 상태와 취소 이력을 다시 읽어 맞춥니다."},
      "title": "결정 1. 알림은 신호로만 쓰고 PG에 다시 조회한다",
      "detail": [
        "이 장에서는 알림을 \"이 결제를 다시 보라\"는 신호로만 쓰고, PG 결제 조회(`GET /v1/payments/orders/{orderId}`)로 지금 상태와 취소 이력을 다시 읽어 맞추기로 했습니다. 알림이 PG가 보낸 것인지 확인할 방법이 PG에 다시 묻는 것밖에 없었기 때문입니다.",
        "본문을 그대로 믿는 비교 A는 계약 15개 중 **2개가 실패**했습니다. 위조 취소 알림으로 승인된 결제가 승인 취소가 되었고, 위조 승인 알림으로 결과 모름 결제가 승인되었습니다. 서명 헤더는 결제 상태 알림에 붙는지 판단하지 못해 구현하지 않았습니다."
      ],
      "note": "비용: 알림마다 PG 조회가 한 번 생기고, 조회가 실패하면 반영이 늦어집니다. 우리가 아는 주문번호로 알림을 보내면 그때마다 PG 조회가 생기는데, 이 부하는 실행해 보지 않았습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "active",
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
                "label": "APPROVED",
                "tone": "committed"
              }
            ]
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "fake",
          "to": "server",
          "kind": "message",
          "label": "CANCELED 위조",
          "description": "위조된 CANCELED 알림이 들어온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "주문번호로 조회",
          "description": "결제 서버가 PG에 주문번호로 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "DONE",
          "description": "PG가 DONE으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "APPROVED",
          "description": "PG와 같아 결제를 APPROVED 그대로 둔다",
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
                    "label": "PG와 같아 그대로 둠",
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
          "to": "fake",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 알림에 200으로 답한다"
        }
      ]
    },
    {
      "id": "s5",
      "source": {"id": "follow", "lines": [[2, 7], [11, 13]], "caption": "결과 모름 결제에 취소 알림이 먼저 오면 다시 조회해 승인한 뒤 PG 취소를 들여와 `APPROVAL_CANCELED`가 되고, 늦게 온 승인 알림은 지난 상태라 아무것도 하지 않습니다."},
      "title": "결정 2. 갈 수 있는 방향이면 따라가고, 지난 상태는 무시한다",
      "detail": [
        "이 장에서는 PG에서 다시 읽은 상태가 지금 상태에서 갈 수 있는 방향이면 따라가고, 이미 지난 상태면 거부하지 않고 아무것도 하지 않기로 했습니다. 지금 상태를 PG에서 다시 읽으면 알림이 어떤 순서로 오든 같은 곳에 도착하기 때문입니다.",
        "결정은 결제(`Payment.follow`)가 합니다. 결과 모름 결제에 취소 알림이 먼저 오면 다시 조회해 승인한 뒤 PG 취소를 들여와 `APPROVAL_CANCELED`가 되고, 늦게 온 승인 알림은 지난 상태라 아무것도 하지 않습니다."
      ],
      "note": "비용: PG 상태와 짝이 맞지 않는 지난 상태를 알림으로 고치지 못합니다. 우리가 승인 실패로 닫은 결제를 PG에서 `DONE`으로 읽어도 그대로 두고, 로그로도 남기지 않습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "active",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "CANCELED",
                "tone": "new"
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
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "취소 알림이 먼저",
          "description": "결과 모름 결제에 취소 알림이 먼저 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "CANCELED",
          "description": "PG가 CANCELED로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "승인 뒤 취소 들여옴",
          "description": "결제를 승인한 뒤 PG 취소를 들여와 APPROVAL_CANCELED로 맞춘다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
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
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "늦게 온 승인 알림",
          "description": "늦게 온 승인 알림이 들어온다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "CANCELED",
          "description": "PG가 CANCELED로 답한다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "APPROVAL_CANCELED",
          "description": "이미 지난 상태라 아무것도 하지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "지난 상태라 그대로",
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
      "source": {"id": "trustBody", "lines": [[1, 5]], "caption": "비교 B는 PG에 조회하지만, PG 상태를 행위 하나로 바꿔 지금 상태에서 표에 없으면 거부합니다."},
      "title": "비교 B. 표에 없는 전이는 409로 거부한다",
      "detail": [
        "비교 B는 PG에 조회하지만, PG 상태를 행위 하나로 바꿔 지금 상태에서 표에 없으면 거부합니다. 취소 알림이 먼저 온 결과 모름 결제는 조회 결과가 `CANCELED`라 취소 행위가 되는데, 결과 모름에서는 표에 없어서 두 알림 모두 409로 답했고 결제는 결과 모름으로 남았습니다.",
        "비교 B는 계약 15개 중 **3개가 실패**했습니다. 같은 알림 묶음 측정에서는 첫 전송에 200을 받지 못한 알림이 12건, 재전송이 **52번**, 재전송을 다 써도 200을 받지 못한 알림이 6건이었습니다."
      ],
      "note": "시각으로 거르는 비교 C는 본문을 믿을 때만 뜻이 있어 비교 A 위에 얹었고, A와 같은 위조 2개가 실패했습니다. 시각 비교가 더 막아 준 경우는 이번 시험과 측정에 없었습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "CANCELED",
                "tone": "new"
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
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "취소 알림이 먼저",
          "description": "결과 모름 결제에 취소 알림이 먼저 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "CANCELED",
          "description": "PG가 CANCELED로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "pg",
          "kind": "error",
          "label": "409",
          "description": "결과 모름에서 취소는 표에 없어 409로 답한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_UNKNOWN",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "표에 없는 전이",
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
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "같은 알림 다시",
          "description": "PG가 같은 알림을 다시 보낸다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "error",
          "label": "409",
          "description": "재전송을 다 쓸 때까지 409로 답하고 결제는 결과 모름으로 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "CANCELED",
                    "tone": "new"
                  },
                  {
                    "id": "pg-n",
                    "label": "재전송을 다 쓸 때까지",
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
      "source": {"id": "known", "lines": [[1, 3]], "caption": "PG 취소 이력 가운데 우리 기록에 없는 키만 끝난 취소로 들여오고, 아는 키는 건너뜁니다."},
      "title": "결정 3. PG 취소 이력을 transactionKey로 맞춘다",
      "detail": [
        "이 장에서는 중복 알림을 거르는 표를 따로 두지 않고, PG 취소 이력을 `transactionKey`로 맞춰 처리 자체를 멱등으로 하기로 했습니다. PG 취소 이력 가운데 우리 기록에 없는 키만 끝난 취소로 들여오고, 아는 키는 건너뜁니다.",
        "우리 기록에 없는 PG 취소는 PG에서만 일어난 취소입니다. 이 취소를 담으려고 `payment_cancel`의 `idempotency_key`와 `request_digest`를 비워 둘 수 있게 하고, `unique(payment_id, transaction_key)`를 더했습니다."
      ],
      "note": "비용: 우리 표에 없는 PG 취소를 모두 PG에서만 일어난 취소로 들여옵니다. 우리가 요청한 취소의 결과를 아직 모를 때 알림이 오면 같은 취소가 두 번 남을 수 있었고, 결정 5에서 먼저 짝짓기로 막았습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
          "client": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "active",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "PARTIAL_CANCELED",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "취소 tx-1",
                "tone": "committed"
              }
            ]
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PARTIAL_CANCELED",
          "description": "PG가 PARTIAL_CANCELED 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "cancels tx-1 · tx-2",
          "description": "PG가 취소 이력 tx-1과 tx-2를 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "모르는 tx-2만 들여옴",
          "description": "우리 기록에 없는 tx-2만 끝난 취소로 들여온다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "취소 tx-1 · tx-2",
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
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "같은 상태 다시",
          "description": "같은 상태 알림이 다시 온다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "cancels tx-1 · tx-2",
          "description": "PG가 같은 취소 이력을 돌려준다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "취소 tx-1 · tx-2",
          "description": "아는 키라 새 줄을 남기지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "취소 tx-1 · tx-2",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "아는 키라 새 줄 없음",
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
      "source": {"id": "bodyHash", "lines": [[3, 4]], "caption": "비교 D는 받은 본문의 SHA-256을 남겨 같은 본문을 거르기 때문에, 같은 상태가 다른 `createdAt`으로 다시 오면 걸러지지 않았습니다."},
      "title": "비교 D. 본문 해시로 같은 알림을 거른다",
      "detail": [
        "비교 D는 받은 본문의 SHA-256을 남겨 같은 본문을 거르고, 처리할 때 PG에서 읽은 마지막 취소 하나를 이번 알림이 알린 새 취소로 봅니다. 거르기를 믿기 때문에 처리 자체는 멱등이 아닙니다.",
        "같은 상태가 다른 `createdAt`으로 다시 오면 본문이 달라 걸러지지 않았고, 같은 취소가 두 번 남아 `Expected size: 1 but was: 2`로 실패했습니다. 계약 15개 중 1개가 실패했고, 측정에서는 3건이 어긋났습니다."
      ],
      "note": "결제 상태 알림에는 `eventId`가 없어서, 거르는 표를 둔다면 키로 쓸 값이 본문밖에 없습니다. 전송 헤더는 보낼 때마다 새로 발급되어 쓸 수 없었습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "PARTIAL_CANCELED",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "취소 기록 1건",
                "tone": "committed"
              }
            ]
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "같은 상태, 새 createdAt",
          "description": "같은 상태가 새 createdAt으로 다시 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "본문 해시 비교",
          "description": "결제 서버가 본문 해시를 비교한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "본문이 달라 통과",
          "description": "본문이 달라 거르지 못하고 통과시킨다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "본문이 달라 통과",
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
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "결제 서버가 PG에 다시 조회한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "마지막 취소",
          "description": "PG가 취소 이력을 돌려준다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "마지막 취소를 새 취소로",
          "description": "마지막 취소를 새 취소로 보고 같은 취소를 두 번 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "취소 기록 2건",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "같은 취소가 두 번",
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
      "source": {"id": "receive", "lines": [[2, 2], [7, 8]], "caption": "받은 알림을 `payment_webhook`에 남기고 바로 200으로 답하며, PG 조회와 반영은 주기 처리기가 합니다."},
      "title": "결정 4. 받은 알림을 남기고 바로 200으로 답한다",
      "detail": [
        "이 장에서는 받은 알림을 `payment_webhook`에 남기고 바로 200으로 답하며, PG 조회와 반영은 주기 처리기가 하기로 했습니다. 받는 쪽이 PG 조회를 기다리지 않으면 조회의 지연이나 실패가 알림의 답에 섞이지 않습니다.",
        "처리기는 처리 전 알림을 받은 순서대로 100건까지 읽어 주문마다 묶고, 주문마다 PG 조회를 한 번 합니다. 결제를 맞춘 것과 알림을 `PROCESSED`로 닫은 것은 같은 트랜잭션에서 반영되고, 조회에 실패하면 `RECEIVED`로 남겨 다음 처리 때 다시 봅니다."
      ],
      "note": "비용: 알림부터 반영까지 처리 주기만큼 늦고, `payment_webhook`이 계속 자랍니다. 조회가 계속 실패하면 주기마다 다시 조회하고, 재처리 횟수에 상한이 없습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "PARTIAL_CANCELED",
                "tone": "new"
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
          },
          "proc": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PAYMENT_STATUS_CHANGED",
          "description": "PG가 PAYMENT_STATUS_CHANGED 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "RECEIVED",
          "description": "결제 서버가 알림을 RECEIVED로 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "알림 RECEIVED",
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
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 바로 200으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "proc",
          "to": "db",
          "kind": "request",
          "label": "처리 전 알림 100건까지",
          "description": "주기 처리기가 처리 전 알림을 100건까지 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "proc",
          "to": "pg",
          "kind": "request",
          "label": "주문마다 조회 한 번",
          "description": "주기 처리기가 주문마다 PG 조회를 한 번 한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "pg",
          "to": "proc",
          "kind": "response",
          "label": "PARTIAL_CANCELED",
          "description": "PG가 PARTIAL_CANCELED로 답한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "proc",
          "to": "db",
          "kind": "data",
          "label": "따라가기 + PROCESSED",
          "description": "결제를 맞추고 알림을 PROCESSED로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "알림 PROCESSED",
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
      "source": {"id": "inRequest", "lines": [[5, 6]], "caption": "비교 E는 받은 요청 안에서 PG 조회와 반영까지 끝내고 답해서, PG 조회가 늦게(1.5초) 답하자 **504**로 답했습니다."},
      "title": "비교 E. 요청 안에서 조회까지 끝내고 답하면",
      "detail": [
        "비교 E는 결정 3 시점의 운영 구현 그대로, 받은 요청 안에서 PG 조회와 반영까지 끝내고 답합니다. PG 조회가 읽기 시간 제한(1초)보다 늦게(1.5초) 답하자 조회가 시간 초과로 끝나 **504**로 답했고, 계약 15개 중 1개가 실패했습니다.",
        "측정에서는 첫 전송에 200을 받지 못한 알림이 6건, 재전송이 10번, 가장 늦은 첫 답이 1012ms였습니다. 결제는 재전송이 결국 맞춰서 25초 뒤 어긋난 결제는 0건이었습니다."
      ],
      "note": "PG 조회가 늘 읽기 제한 안에 답하고 재전송을 받는 것이 문제가 되지 않는다면, 요청 안에서 반영해도 결제는 맞습니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "PARTIAL_CANCELED",
                "tone": "new"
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
          },
          "proc": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PAYMENT_STATUS_CHANGED",
          "description": "PG가 PAYMENT_STATUS_CHANGED 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "요청 안에서 조회",
          "description": "결제 서버가 요청 안에서 PG에 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "1초 안에 답 없음",
          "description": "조회가 읽기 시간 제한 1초 안에 답하지 않는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "pg",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 504로 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
                    "tone": "new"
                  },
                  {
                    "id": "pg-n",
                    "label": "같은 알림을 다시 보냄",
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
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "재전송",
          "description": "PG가 같은 알림을 다시 보낸다"
        }
      ]
    },
    {
      "id": "s11",
      "source": {"id": "followCancels", "lines": [[5, 7], [11, 15]], "caption": "결과를 기다리는 우리 취소는 PG 취소와 먼저 짝지어 닫고, 짝짓기는 5장 보정과 같은 함수(`sameAmountOf`)를 씁니다."},
      "title": "결정 5. 결과 모름 결제·취소는 알림으로 바로 맞춘다",
      "detail": [
        "이 장에서는 결과 모름 결제·취소에 알림이 오면 보정 대기 시간을 기다리지 않고 그 결제만 바로 맞추고, 결과를 기다리는 우리 취소는 PG 취소와 먼저 짝지어 닫기로 했습니다. 알림을 받은 결제는 PG가 이미 상태를 바꾼 결제이기 때문입니다.",
        "짝짓기는 5장 보정과 같은 함수(`sameAmountOf`)를 씁니다. 우리 5000원 취소가 결과 모름이고 PG가 그 취소를 tx-9로 끝냈다면, 모르는 키 tx-9를 같은 금액의 우리 취소와 짝지어 `DONE`으로 닫습니다. 짝이 없는 우리 취소를 실패로 닫는 일은 대기 시간이 지난 주기 보정에 남겼습니다."
      ],
      "note": "비용: 금액으로 짝을 지어, 같은 금액의 우리 요청 취소(PG가 처리 중)와 PG에서만 일어난 취소가 함께 있으면 잘못 짝지어질 수 있습니다. 실행해 보지는 않았습니다. 처리기가 한 스레드라 늦게 답하는 조회가 있으면 같은 주기의 다른 주문도 기다립니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "PARTIAL_CANCELED",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "취소 UNKNOWN 5000원",
                "tone": "warn"
              }
            ]
          },
          "proc": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "취소 알림",
          "description": "PG가 취소 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "RECEIVED",
          "description": "결제 서버가 알림을 RECEIVED로 남긴다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 바로 200으로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "proc",
          "to": "pg",
          "kind": "request",
          "label": "다시 조회",
          "description": "주기 처리기가 대기 시간을 기다리지 않고 PG에 다시 조회한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "proc",
          "kind": "response",
          "label": "모르는 키 tx-9",
          "description": "PG가 모르는 키 tx-9를 돌려준다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "proc",
          "to": "db",
          "kind": "data",
          "label": "같은 금액과 짝지어 DONE",
          "description": "tx-9를 같은 금액의 우리 취소와 짝지어 DONE으로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "남은 10000원",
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
      "id": "s12",
      "source": {"id": "reconcileOnly", "lines": [[1, 1], [3, 6]], "caption": "비교 F는 알림에 받았다고만 답하고 4·5장 보정만 돌려, 보정 대기 시간(10초)이 지나지 않은 결제·취소는 보지 않습니다."},
      "title": "비교 F. 알림을 무시하고 주기 보정만 하면",
      "detail": [
        "비교 F는 알림에 받았다고만 답하고 4·5장 보정만 돌립니다. 보정 대기 시간(10초)이 지나지 않은 결제·취소는 보지 않아서 계약 15개 중 **7개가 실패**했습니다. 5장 보정은 우리가 요청한 취소만 보기 때문에, PG에서만 일어난 취소는 대기 시간과 상관없이 끝내 맞춰지지 않았습니다.",
        "측정에서는 25초 뒤 어긋난 결제가 **8건**이었고, 모두 PG에서만 일어난 취소가 있는 시나리오입니다. 결과 모름 결제·취소는 8.6~8.8초 뒤에야 맞았습니다."
      ],
      "note": "PG에서만 일어나는 취소가 없고 결과 모름이 대기 시간만큼 이어져도 괜찮은 서비스라면, 주기 보정만으로도 결과 모름은 결국 맞춰집니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "PARTIAL_CANCELED",
                "tone": "new"
              },
              {
                "id": "pg-n",
                "label": "PG에서만 일어난 취소",
                "tone": "default"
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
          },
          "proc": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "pg",
          "to": "server",
          "kind": "message",
          "label": "PARTIAL_CANCELED",
          "description": "PG가 PARTIAL_CANCELED 알림을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "response",
          "label": "200만 답함",
          "description": "결제 서버가 받았다고만 200으로 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "proc",
          "to": "db",
          "kind": "request",
          "label": "우리가 요청한 취소만",
          "description": "주기 보정은 우리가 요청한 취소만 본다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "APPROVED",
          "description": "PG에서만 일어난 취소를 들여오지 못해 결제가 APPROVED로 남는다",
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
                    "label": "PG 취소 못 들여옴",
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
      "source": {"id": "batch", "lines": [[1, 3]], "caption": "운영 구현은 **18건이 모두 PG와 맞았고**, 36개 알림 모두 첫 전송에 200을 받았습니다."},
      "title": "같은 알림 묶음 18건으로 잰 결과",
      "detail": [
        "출발 코드에서 실패하던 14개가 모두 통과했고, 전체 테스트는 5장의 460개에서 **511개**가 되었습니다. 4장 보정도 웹훅과 같은 `follow`로 닫게 바꿔, 4장 비교 구현 망취소는 보정 계약 9개 중 3개를 지키지 못하게 되었습니다.",
        "9개 시나리오를 2건씩 보낸 같은 알림 묶음 18건에서 운영 구현은 **18건이 모두 PG와 맞았고**, 36개 알림 모두 첫 전송에 200을 받았습니다. 비교 A·C는 위조 2건, D는 3건, F는 8건이 어긋났습니다."
      ],
      "note": "측정은 받은 알림 처리와 4·5장 주기 보정을 0.2초마다 함께 돌리고, 묶음을 다 보낸 뒤 25초까지 봤습니다. 한 번 실행한 값입니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "시나리오 9개 × 2건",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "결제 18건",
                "tone": "new"
              }
            ]
          },
          "proc": {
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
          "to": "server",
          "kind": "message",
          "label": "알림 36개",
          "description": "PG가 알림 36개를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "response",
          "label": "모두 첫 전송에 200",
          "description": "결제 서버가 모두 첫 전송에 200으로 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "proc",
          "to": "pg",
          "kind": "request",
          "label": "주문마다 조회",
          "description": "주기 처리기가 주문마다 PG에 조회한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "proc",
          "to": "db",
          "kind": "data",
          "label": "따라가기",
          "description": "결제 18건이 모두 PG와 같아진다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "18건 모두 PG와 같음",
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
      "id": "s14",
      "title": "아직 풀지 못한 것",
      "detail": [
        "서명 검증을 구현하지 않아 위조 알림은 PG 조회로만 막고, 알림 주소에는 인증이 없습니다. PG 조회 실패의 재처리에 상한이 없고, 따라갈 수 없는 어긋남은 로그로도 남기지 않습니다.",
        "처리기의 반영과 승인·취소 API의 기록이 같은 결제를 동시에 바꾸는 경우를 막지 않습니다. 결제 서버가 여러 대면 처리기가 서버마다 돌아 같은 알림을 여러 서버가 함께 처리합니다. 둘 다 7장 동시성 제어에서 다룹니다."
      ],
      "note": "5장 취소 API는 지금도 PG 취소 응답의 `cancels` 마지막 칸을 이번 취소로 읽습니다. 알림을 따라갈 때만 목록 전체를 `transactionKey`로 맞춥니다.",
      "enter": {
        "nodes": {
          "fake": {
            "status": "idle",
            "items": []
          },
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
                "label": "APPROVED",
                "tone": "committed"
              }
            ]
          },
          "proc": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "proc",
          "to": "db",
          "kind": "data",
          "label": "알림 반영",
          "description": "처리기가 알림을 반영한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "승인·취소 기록",
          "description": "승인·취소 API도 같은 결제를 기록한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "같은 결제를 동시에",
          "description": "같은 결제를 동시에 바꾸는 경우는 7장에서 다룬다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "같은 결제를 동시에",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "7장에서 다룸",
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
      "알림은 신호로만 쓰고, PG 결제 조회로 지금 상태와 취소 이력을 다시 읽어 맞춥니다. 위조 알림도 PG 조회로 막습니다.",
      "PG에서 다시 읽은 상태가 갈 수 있는 방향이면 따라가고, 지난 상태면 거부하지 않고 아무것도 하지 않아 알림 순서와 상관없이 같은 곳에 도착합니다.",
      "중복 알림을 거르는 표 대신, PG 취소 이력을 `transactionKey`로 맞춰 우리 기록에 없는 키만 들여옵니다.",
      "받은 알림은 `payment_webhook`에 남기고 바로 200으로 답하고, 주기 처리기가 주문마다 한 번 조회해 반영합니다.",
      "결과 모름 결제·취소에 알림이 오면 대기 시간을 기다리지 않고 그 결제만 바로 맞춥니다.",
      "같은 알림 묶음 18건이 모두 PG와 맞았고, 36개 알림 모두 첫 전송에 200을 받았으며, 전체 511개 테스트가 통과했습니다."
    ]
  }
}

export default lesson
