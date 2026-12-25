// 8장 결제와 재고·포인트·쿠폰 — 사실은 content/payment-stock-point-coupon/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-stock-point-coupon",
  "category": "payment",
  "order": 8,
  "title": "결제와 재고·포인트·쿠폰",
  "subtitle": "결제 금액을 서버가 정하고, 재고·쿠폰·포인트를 승인 요청 전에 잡았다가 결제가 승인 없이 끝나면 한 번 돌려줍니다.",
  "section": "2부 서버가 여러 대가 되면",
  "nodes": [
    {
      "id": "client",
      "label": "주문 A",
      "kind": "client",
      "x": 95,
      "y": 182,
      "sublabel": "준비·승인 요청"
    },
    {
      "id": "client2",
      "label": "주문 B",
      "kind": "client",
      "x": 95,
      "y": 450,
      "sublabel": "겹친 주문"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 345,
      "y": 316,
      "sublabel": "PaymentRecorder"
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 640,
      "y": 129,
      "sublabel": "카드사 승인"
    },
    {
      "id": "pay",
      "label": "결제 줄",
      "kind": "db",
      "x": 640,
      "y": 316,
      "sublabel": "payment",
      "w": 200
    },
    {
      "id": "hold",
      "label": "재고·쿠폰·포인트",
      "kind": "db",
      "x": 640,
      "y": 498,
      "sublabel": "같은 MySQL",
      "w": 200
    },
    {
      "id": "sched",
      "label": "보정·알림",
      "kind": "scheduler",
      "x": 905,
      "y": 316,
      "sublabel": "결제를 닫는 다른 길"
    }
  ],
  "edges": [
    {
      "id": "client-server",
      "from": "client",
      "to": "server"
    },
    {
      "id": "client2-server",
      "from": "client2",
      "to": "server"
    },
    {
      "id": "server-pg",
      "from": "server",
      "to": "pg"
    },
    {
      "id": "server-pay",
      "from": "server",
      "to": "pay"
    },
    {
      "id": "server-hold",
      "from": "server",
      "to": "hold"
    },
    {
      "id": "sched-pg",
      "from": "sched",
      "to": "pg"
    },
    {
      "id": "sched-pay",
      "from": "sched",
      "to": "pay"
    },
    {
      "id": "sched-hold",
      "from": "sched",
      "to": "hold"
    }
  ],
  "intro": {
    "problem": "고객이 보낸 금액을 믿고 재고·쿠폰·포인트를 승인 뒤에 읽어 줄이면, 17000원 주문을 1000원으로 낮춰도 승인되고 겹친 주문이 재고와 쿠폰을 함께 씁니다. 결제가 거절되거나 전액 취소돼도 줄인 것은 돌아오지 않습니다.",
    "why": [
      "상품을 담은 준비의 금액은 서버가 상품가 합 − 쿠폰 할인 − 쓴 포인트로 정하고, 고객 금액이 다르면 400 `AMOUNT_MISMATCH`로 받지 않습니다.",
      "재고·쿠폰·포인트는 PG에 승인을 요청하기 직전 인증 트랜잭션에서 조건부 UPDATE 한 문장으로 잡고, 바뀐 줄이 없으면 409로 받지 않아 PG까지 가지 않습니다. 겹친 나중 주문은 앞 주문의 커밋까지 기다린 뒤 줄어든 수량으로 조건을 봅니다.",
      "잡아 둔 것은 결제 상태가 승인 실패·만료·승인 취소·매입 취소로 바뀌는 그 트랜잭션에서 한 번 돌려줍니다. 7장의 결제 줄 잠금 덕분에 거절을 세 곳이 겹쳐 닫아도 상태를 바꾼 기록 하나만 돌려줍니다."
    ],
    "goals": [
      "1000원으로 낮춘 주문이 서버 계산에서 400으로 막히는 모습",
      "인증 트랜잭션에서 잡은 뒤에야 PG에 승인을 요청하는 순서",
      "재고 1개에 겹친 두 주문 중 나중 주문이 0줄을 바꾸는 순간",
      "거절을 닫는 기록 하나만 `releaseIfClosed`로 돌려주는 흐름",
      "쿠폰을 `ISSUED`일 때만 `USED`로 바꾸는 조건부 UPDATE"
    ]
  },
  "sources": [
    {
      "id": "settleStart",
      "title": "PaymentRecorder.settleWith — 출발 구조, 승인 뒤에 잡기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentRecorder.java (ch08-start)\nprivate void settleWith(Payment payment, PaymentApproval approval) {\n    if (approval.isDeclined()) {\n        payment.failApproval();\n        return;\n    }\n    payment.approve();\n    paymentHoldings.hold(payment);\n}"
    },
    {
      "id": "ordersStart",
      "title": "PaymentOrders.order — 출발 구조, 고객 금액 그대로",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentOrders.java (ch08-start)\npublic Payment order(PreparePaymentCommand command) {\n    List<PaymentItem> items = itemsOf(command);\n    checkCoupon(command);\n    return Payment.order(command.orderId(), command.memberId(), items, command.couponId(), command.usePoint(),\n            command.amount());\n}"
    },
    {
      "id": "stockStart",
      "title": "StockRepositoryAdapter — 출발 구조, 읽고 뺀 값 쓰기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/persistence/stock/StockRepositoryAdapter.java (ch08-start)\n// 출발 구조: 지금 재고를 읽고, 거기서 수량을 뺀 값을 쓴다\n@Override\npublic void decrease(Long productId, int quantity) {\n    Integer current = jdbcTemplate.queryForObject(\"select quantity from stock where product_id = ?\", Integer.class,\n            productId);\n    jdbcTemplate.update(\"update stock set quantity = ? where product_id = ?\", current - quantity, productId);\n}"
    },
    {
      "id": "startResult",
      "title": "출발 코드의 테스트 결과",
      "lang": "text",
      "code": "tests=42 failures=21 errors=0 time=57.562s\n## 쿠폰 한 장을 두 주문에 — 운영 구현\nFAIL 다른 결제에 이미 쓴 쿠폰을 담은 주문은 카드사에 승인을 요청하지 않는다 (1.06s) | org.opentest4j.AssertionFailedError:  expected: 0  but was: 1\nFAIL 같은 쿠폰을 담은 두 주문이 겹치면 한 주문만 승인된다 (1.126s) | org.opentest4j.AssertionFailedError:  expected: 1L  but was: 2L\nFAIL 같은 쿠폰을 담은 두 주문이 겹치면 나중 주문은 쓸 수 없는 쿠폰이라고 받지 않는다 (1.117s) | org.opentest4j.AssertionFailedError:  expected: COUPON_NOT_AVAILABLE  but was: null\n## 재고를 줄이는 때 — 운영 구현\nFAIL 재고가 없는 상품의 주문은 재고가 없다고 받지 않는다 (0.047s) | org.opentest4j.AssertionFailedError:  expected: OUT_OF_STOCK  but was: null\nFAIL 재고가 없는 상품의 주문은 카드사에 승인을 요청하지 않는다 (0.051s) | org.opentest4j.AssertionFailedError:  expected: 0  but was: 1\nPASS 준비만 하고 승인을 요청하지 않은 주문은 재고를 줄이지 않는다 (0.024s)\nPASS 재고가 없는 상품의 주문은 카드사에서 승인된 뒤 취소되는 일이 없다 (0.045s)\nFAIL 카드사 답을 기다리는 주문이 잡은 재고는 다른 주문이 가져가지 못한다 (3.134s) | org.awaitility.core.ConditionTimeoutException: Condition with Lambda expression in com.example.payment.application.payment.HoldTimingContract was not fulfilled within 3 seconds.\nPASS 승인된 주문은 담은 수량만큼 재고를 줄여 둔다 (0.045s)\n## 상품을 담은 결제 준비\nPASS 수량이 0 인 상품을 담은 준비는 받지 않는다 (0.021s)\nPASS 없는 쿠폰으로는 준비할 수 없다 (0.02s)\nPASS 없는 상품을 담은 준비는 받지 않는다 (0.015s)\nPASS 이미 결제에 쓴 쿠폰으로는 준비할 수 없다 (0.058s)\nPASS 다른 회원의 쿠폰으로는 준비할 수 없다 (0.029s)\n## 같은 회원이 겹쳐 쓰는 포인트 — 운영 구현\nFAIL 포인트 1000원인 회원의 두 주문이 겹치면 나중 주문은 포인트가 모자라다고 받지 않는다 (1.083s) | org.opentest4j.AssertionFailedError:  expected: INSUFFICIENT_POINT  but was: null\nPASS 포인트 1000원인 회원의 두 주문이 겹쳐도 포인트 잔액은 0 아래로 내려가지 않는다 (1.11s)\nFAIL 포인트 1000원인 회원의 두 주문이 겹쳐 각각 1000원을 쓰면 한 주문만 승인된다 (1.08s) | org.opentest4j.AssertionFailedError:  expected: 1L  but was: 2L\n## 승인 없이 끝난 결제가 잡아 둔 재고·포인트·쿠폰 — 운영 구현\nFAIL 승인된 결제를 전액 취소하면 잡아 둔 재고·포인트·쿠폰이 돌아온다 (0.129s) | org.opentest4j.AssertionFailedError:  Expecting actual:   [3, \"2000\", \"USED\"] to contain exactly (and in same order):   [5, \"3000\", \"ISSUED\"] but some elements were not found:   [5, \"3000\", \"ISSUED\"] and others were not expected:   [3, \"2000\", \"USED\"] \nFAIL 부분 취소가 쌓여 남은 금액이 0원이 되면 잡아 둔 재고·포인트·쿠폰이 돌아온다 (0.115s) | org.opentest4j.AssertionFailedError:  Expecting actual:   [3, \"2000\", \"USED\"] to contain exactly (and in same order):   [5, \"3000\", \"ISSUED\"] but some elements were not found:   [5, \"3000\", \"ISSUED\"] and others were not expected:   [3, \"2000\", \"USED\"] \nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 보정이 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.105s)\nPASS 승인 거절의 기록·보정·알림 처리가 겹쳐도 포인트는 한 번만 돌아온다 (1.173s)\nFAIL 결과를 모르던 결제를 보정이 승인으로 닫으면 잡아 둔 재고·포인트·쿠폰은 그대로다 (1.604s) | org.opentest4j.AssertionFailedError:  Expecting actual:   [5, \"3000\", \"ISSUED\"] to contain exactly (and in same order):   [3, \"2000\", \"USED\"] but some elements were not found:   [3, \"2000\", \"USED\"] and others were not expected:   [5, \"3000\", \"ISSUED\"] \nFAIL 승인 결과를 모르는 동안은 잡아 둔 재고·포인트·쿠폰을 그대로 둔다 (1.057s) | org.opentest4j.AssertionFailedError:  Expecting actual:   [5, \"3000\", \"ISSUED\"] to contain exactly (and in same order):   [3, \"2000\", \"USED\"] but some elements were not found:   [3, \"2000\", \"USED\"] and others were not expected:   [5, \"3000\", \"ISSUED\"] \nPASS 승인이 거절되면 잡아 둔 재고·포인트·쿠폰이 처음으로 돌아온다 (0.05s)\nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 알림 처리가 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.075s)\nPASS 결과를 모르던 결제를 보정이 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.594s)\nPASS 승인된 결제를 부분 취소하면 재고·포인트·쿠폰은 그대로다 (0.066s)\nPASS 승인 거절의 기록·보정·알림 처리가 겹쳐도 재고는 한 번만 돌아온다 (1.156s)\n## 결제 금액 — 운영 구현\nFAIL 금액을 낮춰 보낸 주문으로 승인을 요청해도 카드사에서 낮춘 금액이 승인되지 않는다 (0.053s) | java.lang.AssertionError:  Expecting   [1000.00] not to contain   [1000] but found   [1000] when comparing values using ServerPriceContract$$Lambda$3271/0x000000700217f6a0\nFAIL 고객이 보낸 금액이 상품가·쿠폰·포인트로 계산한 금액과 다르면 준비를 받지 않는다 (0.028s) | org.opentest4j.AssertionFailedError:  expected: AMOUNT_MISMATCH  but was: null\nPASS 상품을 담아 준비하면 결제 금액은 상품가 합에서 쿠폰 할인과 쓴 포인트를 뺀 금액이다 (0.026s)\nPASS 상품을 담지 않고 금액만 보낸 준비는 보낸 금액으로 준비된다 (0.025s)\n## 같은 상품에 몰린 주문의 재고 — 운영 구현\nPASS 재고 10개에 주문 30건이 한꺼번에 와도 재고는 0 아래로 내려가지 않는다 (0.471s)\nFAIL 재고 10개에 주문 30건이 한꺼번에 와도 남은 재고는 승인된 주문 수만큼만 줄어 있다 (0.478s) | org.opentest4j.AssertionFailedError:  expected: -20L  but was: 6L\nFAIL 재고 1개에 두 주문이 겹치면 나중 주문은 재고가 없다고 받지 않는다 (1.081s) | org.opentest4j.AssertionFailedError:  expected: OUT_OF_STOCK  but was: null\nFAIL 재고 10개에 주문 30건이 한꺼번에 와도 10건만 승인된다 (0.41s) | org.opentest4j.AssertionFailedError:  expected: 10L  but was: 30L\nFAIL 재고 1개에 두 주문이 겹쳐도 카드사 승인은 한 건이다 (1.073s) | org.opentest4j.AssertionFailedError:  expected: 1  but was: 2\nFAIL 재고 1개에 두 주문이 겹치면 한 주문만 승인된다 (1.071s) | org.opentest4j.AssertionFailedError:  expected: 1L  but was: 2L\n## 결제 API — 상품을 담은 주문(8장)\nFAIL 재고가 없는 상품의 승인 요청은 재고가 없다고 409 로 답한다 (0.085s) | org.opentest4j.AssertionFailedError:  expected: 409  but was: 200\nPASS 상품을 담아 맞는 금액으로 준비하면 그 금액의 준비 응답을 받는다 (0.024s)\nFAIL 상품가로 계산한 금액과 다른 금액으로 준비하면 금액이 맞지 않는다고 400 으로 답한다 (0.022s) | org.opentest4j.AssertionFailedError:  expected: 400  but was: 201\nPASS 쓸 수 없는 쿠폰을 담아 준비하면 409 로 답한다 (0.027s)"
    },
    {
      "id": "orders",
      "title": "PaymentOrders.order — 서버가 계산한 금액과 비교",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentOrders.java\npublic Payment order(PreparePaymentCommand command) {\n    List<PaymentItem> items = itemsOf(command);\n    Payment payment = Payment.order(command.orderId(), command.memberId(), items, command.couponId(),\n            discountOf(command), command.usePoint());\n    payment.verifyAmount(command.amount());\n    return payment;\n}"
    },
    {
      "id": "authenticate",
      "title": "PaymentRecorder.authenticate — 인증 트랜잭션에서 잡기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentRecorder.java\n@Transactional\npublic ConfirmAttempt authenticate(ConfirmPaymentCommand command) {\n    Payment payment = find(command.orderId());\n    payment.verifyAmount(command.amount());\n    if (payment.isRequestedWith(command.paymentKey())) {\n        return ConfirmAttempt.repeat(PaymentResult.from(payment));\n    }\n    payment.authenticate(command.paymentKey(), clock.instant());\n    paymentHoldings.hold(payment);\n    return ConfirmAttempt.send(payment.getOrderId(), payment.getAmount());\n}"
    },
    {
      "id": "holdAfter",
      "title": "비교 구현 — 승인 뒤 잡기",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/HoldAfterApprovalConfirmService.java\npublic PaymentResult confirm(ConfirmPaymentCommand command) {\n    PaymentResult result = paymentConfirmService.confirm(command);\n    if (result.status() != PaymentStatus.APPROVED) {\n        return result;\n    }\n    try {\n        deferredHoldRecorder.hold(command.orderId());\n        return result;\n    } catch (PaymentChallengeException notHeld) {\n        paymentCancelService.cancel(new CancelPaymentCommand(command.orderId(), \"not-held-\" + command.orderId(), null,\n                \"Could not hold the order\"));\n        throw notHeld;\n    }\n}"
    },
    {
      "id": "stockUpdate",
      "title": "StockRepositoryAdapter — 조건부 UPDATE",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/persistence/stock/StockRepositoryAdapter.java\n@Override\npublic boolean decrease(Long productId, int quantity) {\n    return jdbcTemplate.update(\"update stock set quantity = quantity - ? where product_id = ? and quantity >= ?\",\n            quantity, productId, quantity) == 1;\n}"
    },
    {
      "id": "measure",
      "title": "재고 100개에 300건, 네 방식 측정",
      "lang": "text",
      "code": "조건부 UPDATE(운영) | #1 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 590 · p95 721 · 최대 736 | 전체 739ms · 처리량 406건/초\n조건부 UPDATE(운영) | #2 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 517 · p95 653 · 최대 666 | 전체 668ms · 처리량 449건/초\n조건부 UPDATE(운영) | #3 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 464 · p95 606 · 최대 614 | 전체 617ms · 처리량 486건/초\nselect … for update | #1 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 521 · p95 650 · 최대 668 | 전체 673ms · 처리량 446건/초\nselect … for update | #2 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 629 · p95 736 · 최대 748 | 전체 750ms · 처리량 400건/초\nselect … for update | #3 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 503 · p95 622 · 최대 640 | 전체 642ms · 처리량 467건/초\n잠그지 않음 | #1 | 재고 100 · 주문 300 | 승인 300 | 과판매 200 | 남은 재고 69(처음 − 승인 = -200) | 카드사 승인 300 | 답 {APPROVED=300} | 응답 ms 중앙 1407 · p95 1511 · 최대 1527 | 전체 1528ms · 처리량 196건/초\n잠그지 않음 | #2 | 재고 100 · 주문 300 | 승인 300 | 과판매 200 | 남은 재고 70(처음 − 승인 = -200) | 카드사 승인 300 | 답 {APPROVED=300} | 응답 ms 중앙 1062 · p95 1161 · 최대 1177 | 전체 1177ms · 처리량 255건/초\n잠그지 않음 | #3 | 재고 100 · 주문 300 | 승인 300 | 과판매 200 | 남은 재고 68(처음 − 승인 = -200) | 카드사 승인 300 | 답 {APPROVED=300} | 응답 ms 중앙 1097 · p95 1191 · 최대 1203 | 전체 1205ms · 처리량 249건/초\n변경 번호 + 다시 시도(최대 30번) | #1 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 987 · p95 1063 · 최대 1067 | 전체 1070ms · 처리량 280건/초 | 다시 시도 849번\n변경 번호 + 다시 시도(최대 30번) | #2 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 953 · p95 1015 · 최대 1021 | 전체 1023ms · 처리량 293건/초 | 다시 시도 842번\n변경 번호 + 다시 시도(최대 30번) | #3 | 재고 100 · 주문 300 | 승인 100 | 과판매 0 | 남은 재고 0(처음 − 승인 = 0) | 카드사 승인 100 | 답 {APPROVED=100, OUT_OF_STOCK=200} | 응답 ms 중앙 1327 · p95 1409 · 최대 1417 | 전체 1418ms · 처리량 212건/초 | 다시 시도 851번"
    },
    {
      "id": "releases",
      "title": "Payment.releasesHoldingsFrom — 돌려줄 때",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/domain/payment/Payment.java\n// 8장 결정 4: 이 상태(before)에서 지금 상태로 오며 잡아 둔 재고·포인트·쿠폰을 돌려줄 때가 됐는가.\n// 쥐고 있던 상태에서 승인 없이 끝나거나(승인 실패·만료) 승인이 모두 취소된 상태로 온 한 번만 맞다. 결과 모름은 쥔 채로 둔다 —\n// 카드사에 승인이 남았을 수 있다(4장 보정이 정한다). 이미 끝난 결제를 다시 보면(before 도 끝난 상태) 아니다\npublic boolean releasesHoldingsFrom(PaymentStatus before) {\n    return before.keepsHoldings() && status.dropsHoldings();\n}"
    },
    {
      "id": "separate",
      "title": "비교 구현 — 곳마다 따로 되돌리기",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/SeparateReleaseHoldings.java\n@Override\npublic void releaseIfClosed(Payment payment, PaymentStatus before) {\n    if (payment.getStatus().dropsHoldings()) {\n        release(payment);\n    }\n}"
    },
    {
      "id": "coupon",
      "title": "CouponRepositoryAdapter — ISSUED일 때만 USED",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/persistence/coupon/CouponRepositoryAdapter.java\n// 8장 결정 5: 쿠폰은 조건부 UPDATE 한 문장으로 쓴다 — 아직 쓰지 않은(ISSUED) 때만 바뀐다. 바뀐 줄이 없으면 이미 다른 결제에 쓰였다(409).\n// 읽고 확인한 뒤 쓰면(결정 2) 겹친 두 주문이 둘 다 쓸 수 있는 쿠폰으로 읽어 둘 다 썼다. 이 문장은 쿠폰 줄을 잠그고 최신 상태로 조건을 본다\n@Override\npublic boolean use(Long couponId, Long paymentId) {\n    return jdbcTemplate.update(\"update coupon set status = 'USED', payment_id = ? where id = ? and status = 'ISSUED'\",\n            paymentId, couponId) == 1;\n}\n\n@Override\npublic void restore(Long couponId, Long paymentId) {\n    jdbcTemplate.update(\"update coupon set status = 'ISSUED', payment_id = null where id = ? and payment_id = ? and status = 'USED'\",\n            couponId, paymentId);\n}"
    },
    {
      "id": "result",
      "title": "8장 완성 코드의 테스트 결과",
      "lang": "text",
      "code": "tests=648 failures=0 errors=0 time=383.128s\n## 승인 없이 끝난 결제가 잡아 둔 재고·포인트·쿠폰 — 비교: 포인트 이력 없이 잔액만 고치기(되돌리는 때는 운영과 같음)\n(11개 모두 PASS, 목록 생략)\n## 쿠폰 한 장을 두 주문에 — 운영 구현\nPASS 다른 결제에 이미 쓴 쿠폰을 담은 주문은 카드사에 승인을 요청하지 않는다 (0.083s)\nPASS 같은 쿠폰을 담은 두 주문이 겹치면 한 주문만 승인된다 (1.077s)\nPASS 같은 쿠폰을 담은 두 주문이 겹치면 나중 주문은 쓸 수 없는 쿠폰이라고 받지 않는다 (1.08s)\n## 같은 상품에 몰린 주문의 재고 — 비교: select … for update\n(6개 모두 PASS, 목록 생략)\n## 잡지 못한 주문\nPASS 받지 않은 주문의 결제는 인증도 남지 않고 준비 상태 그대로다 (0.045s)\nPASS 포인트가 모자라 받지 않은 주문은 먼저 잡은 재고와 쿠폰도 남기지 않는다 (0.033s)\nPASS 포인트가 모자란 주문은 포인트가 모자라다고 받지 않는다 (0.027s)\nPASS 포인트가 모자라 받지 않은 주문은 카드사에 승인을 요청하지 않는다 (0.029s)\n## 재고를 줄이는 때 — 운영 구현\nPASS 재고가 없는 상품의 주문은 재고가 없다고 받지 않는다 (0.025s)\nPASS 재고가 없는 상품의 주문은 카드사에 승인을 요청하지 않는다 (0.022s)\nPASS 준비만 하고 승인을 요청하지 않은 주문은 재고를 줄이지 않는다 (0.019s)\nPASS 재고가 없는 상품의 주문은 카드사에서 승인된 뒤 취소되는 일이 없다 (0.024s)\nPASS 카드사 답을 기다리는 주문이 잡은 재고는 다른 주문이 가져가지 못한다 (0.228s)\nPASS 승인된 주문은 담은 수량만큼 재고를 줄여 둔다 (0.035s)\n## 상품을 담은 결제 준비\nPASS 같은 주문을 같은 상품으로 다시 준비하면 처음 결제를 그대로 받는다 (0.029s)\nPASS 수량이 0 인 상품을 담은 준비는 받지 않는다 (0.016s)\nPASS 없는 쿠폰으로는 준비할 수 없다 (0.016s)\nPASS 없는 상품을 담은 준비는 받지 않는다 (0.01s)\nPASS 같은 주문을 다른 수량으로 다시 준비하면 이미 있는 주문이라고 받지 않는다 (0.026s)\nPASS 이미 결제에 쓴 쿠폰으로는 준비할 수 없다 (0.047s)\nPASS 다른 회원의 쿠폰으로는 준비할 수 없다 (0.02s)\n## 같은 회원이 겹쳐 쓰는 포인트 — 운영 구현\nPASS 포인트 1000원인 회원의 두 주문이 겹치면 나중 주문은 포인트가 모자라다고 받지 않는다 (1.071s)\nPASS 포인트 1000원인 회원의 두 주문이 겹쳐도 포인트 잔액은 0 아래로 내려가지 않는다 (1.069s)\nPASS 포인트 1000원인 회원의 두 주문이 겹쳐 각각 1000원을 쓰면 한 주문만 승인된다 (1.059s)\n## 승인 없이 끝난 결제가 잡아 둔 재고·포인트·쿠폰 — 운영 구현\nPASS 승인된 결제를 전액 취소하면 잡아 둔 재고·포인트·쿠폰이 돌아온다 (0.082s)\nPASS 부분 취소가 쌓여 남은 금액이 0원이 되면 잡아 둔 재고·포인트·쿠폰이 돌아온다 (0.081s)\nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 보정이 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.063s)\nPASS 승인 거절의 기록·보정·알림 처리가 겹쳐도 포인트는 한 번만 돌아온다 (1.169s)\nPASS 결과를 모르던 결제를 보정이 승인으로 닫으면 잡아 둔 재고·포인트·쿠폰은 그대로다 (1.607s)\nPASS 승인 결과를 모르는 동안은 잡아 둔 재고·포인트·쿠폰을 그대로 둔다 (1.047s)\nPASS 승인이 거절되면 잡아 둔 재고·포인트·쿠폰이 처음으로 돌아온다 (0.045s)\nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 알림 처리가 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.086s)\nPASS 결과를 모르던 결제를 보정이 승인 실패로 닫으면 잡아 둔 것이 돌아온다 (1.624s)\nPASS 승인된 결제를 부분 취소하면 재고·포인트·쿠폰은 그대로다 (0.063s)\nPASS 승인 거절의 기록·보정·알림 처리가 겹쳐도 재고는 한 번만 돌아온다 (1.173s)\n## 결제 금액 — 운영 구현\nPASS 금액을 낮춰 보낸 주문으로 승인을 요청해도 카드사에서 낮춘 금액이 승인되지 않는다 (0.024s)\nPASS 고객이 보낸 금액이 상품가·쿠폰·포인트로 계산한 금액과 다르면 준비를 받지 않는다 (0.016s)\nPASS 상품을 담아 준비하면 결제 금액은 상품가 합에서 쿠폰 할인과 쓴 포인트를 뺀 금액이다 (0.022s)\nPASS 상품을 담지 않고 금액만 보낸 준비는 보낸 금액으로 준비된다 (0.018s)\n## 같은 상품에 몰린 주문의 재고 — 운영 구현\nPASS 재고 10개에 주문 30건이 한꺼번에 와도 재고는 0 아래로 내려가지 않는다 (0.324s)\nPASS 재고 10개에 주문 30건이 한꺼번에 와도 남은 재고는 승인된 주문 수만큼만 줄어 있다 (0.292s)\nPASS 재고 1개에 두 주문이 겹치면 나중 주문은 재고가 없다고 받지 않는다 (1.057s)\nPASS 재고 10개에 주문 30건이 한꺼번에 와도 10건만 승인된다 (0.278s)\nPASS 재고 1개에 두 주문이 겹쳐도 카드사 승인은 한 건이다 (1.049s)\nPASS 재고 1개에 두 주문이 겹치면 한 주문만 승인된다 (1.06s)\n## 쿠폰 한 장을 두 주문에 — 비교: 사용 기록에 두 번 올라갈 수 없게\n(3개 모두 PASS, 목록 생략)\n## 같은 상품에 몰린 주문의 재고 — 비교: 변경 번호 + 처음부터 다시 시도\n(6개 모두 PASS, 목록 생략)\n## 상품을 담은 주문의 결제 금액(8장)\nPASS 고객이 보낸 금액이 계산한 금액과 다르면 금액이 맞지 않는다 (0.0s)\nPASS 쓴 포인트가 0 보다 작으면 주문을 받지 않는다 (0.0s)\nPASS 할인과 포인트를 빼고 남는 금액이 없으면 주문을 받지 않는다 (0.0s)\nPASS 쿠폰도 포인트도 쓰지 않으면 결제 금액은 상품가 합이다 (0.0s)\nPASS 결제 금액은 상품가 × 수량의 합에서 쿠폰 할인과 쓴 포인트를 뺀 금액이다 (0.0s)\n## 잡아 둔 재고·포인트·쿠폰을 돌려줄 때(8장)\nPASS 승인된 결제가 취소 상태가 되면 돌려줄 때다 (0.0s)\nPASS 승인되면 돌려줄 때가 아니다 (0.0s)\nPASS 인증한 결제의 승인이 거절되면 돌려줄 때다 (0.0s)\nPASS 승인 결과를 모르게 되면 카드사에 승인이 남았을 수 있어 돌려줄 때가 아니다 (0.001s)\nPASS 결과를 모르던 결제가 승인 실패로 닫히면 돌려줄 때다 (0.0s)\nPASS 인증한 결제가 승인 요청 없이 유효 시간이 지나 만료되면 돌려줄 때다 (0.0s)\nPASS 준비만 한 결제가 만료되면 잡은 것이 없어 돌려줄 때가 아니다 (0.0s)\nPASS 이미 승인 실패로 닫힌 결제를 다시 보면 돌려줄 때가 아니다 (0.001s)\n## 결제 API — 상품을 담은 주문(8장)\nPASS 재고가 없는 상품의 승인 요청은 재고가 없다고 409 로 답한다 (0.051s)\nPASS 상품을 담아 맞는 금액으로 준비하면 그 금액의 준비 응답을 받는다 (0.02s)\nPASS 상품가로 계산한 금액과 다른 금액으로 준비하면 금액이 맞지 않는다고 400 으로 답한다 (0.014s)\nPASS 쓸 수 없는 쿠폰을 담아 준비하면 409 로 답한다 (0.021s)\n(나머지 통과한 테스트 목록 생략)\ncoverage (JaCoCo, PaymentChallengeApplication 제외)\nINSTRUCTION 4155/4240 98.0%\nBRANCH 246/257 95.7%\nLINE 899/925 97.2%\nCOMPLEXITY 438/457 95.8%\nMETHOD 317/326 97.2%\nCLASS 89/90 98.9%"
    },
    {
      "id": "hold",
      "title": "PaymentHoldings.hold — 상품 번호 순으로 잡기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentHoldings.java\npublic void hold(Payment payment) {\n    payment.getItems().stream()\n            .sorted(Comparator.comparing(PaymentItem::getProductId))\n            .forEach(item -> holdStock(payment, item));\n    if (payment.usesCoupon()) {\n        holdCoupon(payment);\n    }\n    if (payment.usesPoint()) {\n        holdPoint(payment);\n    }\n}\n\nprivate void holdStock(Payment payment, PaymentItem item) {\n    if (stockRepository.decrease(item.getProductId(), item.getQuantity())) {\n        return;\n    }\n    throw new OutOfStockException(payment.getOrderId());\n}"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "settleStart", "lines": [[3, 5], [7, 8]], "caption": "재고·쿠폰·포인트는 PG가 승인했다는 답을 기록하는 트랜잭션에서 줄이고, 거절에는 **아무것도 하지 않습니다**."},
      "title": "고객 금액을 믿고, 승인 뒤에 읽어 줄인다",
      "detail": [
        "출발 코드는 상품·재고·포인트·쿠폰을 가장 먼저 떠오르는 방법으로 넣었습니다. 준비는 고객이 보낸 금액을 그대로 결제에 남기고, 재고·쿠폰·포인트는 PG가 승인했다는 답을 기록하는 트랜잭션에서 줄입니다.",
        "재고는 지금 수량을 읽고 거기서 수량을 뺀 값을 씁니다. 포인트 잔액도 같은 모양이고, 쿠폰은 준비 때 확인했으니 쓴 것으로 바꾸기만 합니다. 거절·결과 모름·취소에는 **아무것도 하지 않습니다**."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고5·3000원·ISSUED",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "준비(고객 금액)",
          "description": "주문 A가 고객이 정한 금액으로 준비를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "READY",
          "description": "결제 서버가 고객 금액 그대로 결제를 `READY`로 남긴다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "READY",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "승인 요청",
          "description": "주문 A가 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "결제 서버가 결제를 `AUTHENTICATED`로 바꾼다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "AUTHENTICATED",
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
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 트랜잭션 밖에서 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인됐다고 답한다",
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
          "id": "e7",
          "time": "7",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 승인 답 기록에서 결제를 `APPROVED`로 바꾼다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "APPROVED",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e8",
          "time": "7",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "읽은 값에서 빼서 씀",
          "description": "같은 승인 답 기록이 재고·포인트를 읽은 값에서 빼서 쓰고 쿠폰을 쓴 것으로 바꾼다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고3·2000원·USED",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e9",
          "time": "8",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 주문 A에 200으로 답한다"
        }
      ]
    },
    {
      "id": "s2",
      "source": {"id": "ordersStart", "lines": [[5, 6]], "caption": "3장에서 승인 때 결제에 남은 금액과 비교하도록 했지만, 남은 금액이 처음부터 고객이 보낸 금액이라 아무것도 막지 못했습니다."},
      "title": "17000원 주문을 1000원으로 낮춰도 승인된다",
      "detail": [
        "상품 2개(10000원 × 2) − 쿠폰 2000원 − 포인트 1000원 = 17000원인 주문을 1000원으로 낮춰 보내도 준비됐고(**API 201**), PG에서 **1000.00원이 승인**됐습니다.",
        "3장에서 승인 때 결제에 남은 금액과 비교하도록 했지만, 남은 금액이 처음부터 고객이 보낸 금액이라 아무것도 막지 못했습니다."
      ],
      "note": "처음 작성한 \"낮춘 금액이 승인되지 않는다\" 테스트는 PG가 받은 `1000.00`과 `1000`을 `equals`로 비교해 잘못 통과했습니다. 값으로 비교하도록 고쳤습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": []
          },
          "sched": {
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
          "label": "1000원으로 준비",
          "description": "17000원 주문을 1000원으로 낮춰 준비를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "금액 1000원",
          "description": "결제 서버가 받은 1000원을 결제 금액으로 남긴다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "READY·1000원",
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
          "to": "client",
          "kind": "response",
          "label": "201",
          "description": "결제 서버가 준비됐다고 201로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "1000원 승인 요청",
          "description": "주문 A가 1000원으로 승인을 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "pay",
          "kind": "request",
          "label": "남은 금액과 비교",
          "description": "결제 서버가 결제에 남은 1000원과 비교해 통과시킨다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "1000원 승인",
          "description": "결제 서버가 Mock PG에 1000원 승인을 요청한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "1000.00원 승인",
          "description": "Mock PG에서 17000원 주문이 1000.00원으로 승인된다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "1000.00원 승인",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "17000원 주문인데",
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
      "source": {"id": "stockStart", "lines": [[5, 7]], "caption": "재고는 지금 수량을 읽고 거기서 수량을 뺀 값을 써서, 읽고 뺀 값을 쓰는 사이에 서로 덮어썼습니다."},
      "title": "겹친 두 주문이 같은 재고·쿠폰·포인트를 쓴다",
      "detail": [
        "재고 1개에 두 주문이 겹치면 둘 다 승인되고 PG 승인도 2건 남았습니다. 재고 10개에 30건이 한꺼번에 오면 30건이 모두 승인됐는데, 남은 재고는 −20이 아니라 **6**이었습니다. 읽고 뺀 값을 쓰는 사이에 서로 덮어썼기 때문입니다.",
        "같은 쿠폰을 담은 두 주문도, 포인트 1000원인 회원이 각각 1000원을 쓰는 두 주문도 둘 다 승인됐습니다. 쿠폰 확인이 준비 때 한 번뿐이었고, 두 기록이 같은 1000원을 읽고 0을 썼습니다."
      ],
      "note": "겹침은 먼저 보낸 주문의 인증 기록을 트리거로 1초 붙잡고, 잠든 것을 확인한 뒤 두 번째 주문의 승인을 보내 고정했습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고 1",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "A 승인 요청",
          "description": "주문 A가 재고 1개 상품의 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "client2",
          "to": "server",
          "kind": "request",
          "label": "B 승인 요청",
          "description": "주문 B도 같은 상품의 승인을 함께 요청한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "A·B 승인",
          "description": "결제 서버가 재고를 보지 않고 A·B 모두 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "둘 다 승인됨",
          "description": "Mock PG가 두 주문 모두 승인한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인 2건",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "4",
          "from": "server",
          "to": "hold",
          "kind": "request",
          "label": "둘 다 1을 읽음",
          "description": "두 승인 답 기록이 잠그지 않고 같은 재고 1을 읽는다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "둘 다 0을 씀",
          "description": "두 기록이 1에서 뺀 0을 써서 재고 1개를 두 주문에 판다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고 0 · 승인 2건",
                    "tone": "expired"
                  },
                  {
                    "id": "hold-n",
                    "label": "재고 1개를 둘에게 팖",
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
      "source": {"id": "startResult", "lines": [[24, 25]], "caption": "전액 취소한 뒤에도, 부분 취소가 쌓여 남은 금액이 0원이 된 뒤에도 **재고 3·포인트 2000원·쿠폰 쓰임** 그대로였습니다."},
      "title": "전액 취소해도 줄인 것이 돌아오지 않는다",
      "detail": [
        "되돌리기 계약의 처음 값은 재고 5, 포인트 3000원, 쿠폰 쓸 수 있음입니다. 전액 취소한 뒤에도, 부분 취소가 쌓여 남은 금액이 0원이 된 뒤에도 **재고 3·포인트 2000원·쿠폰 쓰임** 그대로였습니다.",
        "거절·PG 쪽 만료·결과 모름 뒤 승인 실패의 되돌리기 계약 6개는 출발 코드에서 통과했습니다. 승인 뒤에만 줄이므로 줄어든 것이 없었기 때문입니다. 이 6개는 결정 2로 인증 때 잡게 바꾼 뒤 실패로 바뀌었습니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": [
              {
                "id": "pay-b",
                "label": "APPROVED",
                "tone": "committed"
              }
            ]
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고3·2000원·USED",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "전액 취소",
          "description": "주문 A가 승인된 결제의 전액 취소를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "취소",
          "description": "결제 서버가 Mock PG에 취소를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "Mock PG가 취소됐다고 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "취소",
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
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "APPROVAL_CANCELED",
          "description": "결제 서버가 결제를 `APPROVAL_CANCELED`로 바꾼다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "APPROVAL_CANCELED",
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
          "from": "hold",
          "to": "hold",
          "kind": "control",
          "label": "재고 3 · 2000원 · USED",
          "description": "재고 3·포인트 2000원·쿠폰 쓰임이 처음 값으로 돌아오지 않는다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고3·2000원·USED",
                    "tone": "expired"
                  },
                  {
                    "id": "hold-n",
                    "label": "처음 값이어야 함",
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
      "source": {"id": "orders", "lines": [[4, 6]], "caption": "결제 금액을 서버가 **상품가 합 − 쿠폰 할인 − 쓴 포인트**로 계산해 결제에 남기고, 고객 금액이 다르면 400 `AMOUNT_MISMATCH`로 받지 않습니다."},
      "title": "결정 1. 결제 금액은 서버가 계산한다",
      "detail": [
        "이 장에서는 상품을 담은 준비의 결제 금액을 서버가 **상품가 합 − 쿠폰 할인 − 쓴 포인트**로 계산해 결제에 남기고, 고객 금액이 다르면 400 `AMOUNT_MISMATCH`로 받지 않기로 했습니다.",
        "승인 때의 비교가 결제에 남은 금액을 기준으로 하기 때문입니다. 고객 금액을 믿는 비교는 계약 4개 중 2개가 실패했고, 1000원으로 낮춘 주문이 PG에서 1000.00원으로 승인됐습니다."
      ],
      "note": "비용: 준비 요청마다 상품과 쿠폰을 읽어야 합니다(측정하지 않음). 상품 없이 금액만 보낸 준비는 앞 장 계약을 지키려고 지금도 받은 금액으로 준비됩니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": []
          },
          "sched": {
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
          "label": "1000원으로 준비",
          "description": "주문 A가 1000원으로 낮춘 금액으로 준비를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "hold",
          "kind": "request",
          "label": "상품가·쿠폰 읽기",
          "description": "결제 서버가 상품가와 쿠폰 할인을 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "17000원 계산",
          "description": "결제 서버가 상품가 합 − 쿠폰 할인 − 쓴 포인트로 17000원을 계산한다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "17000원 계산",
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
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "400 AMOUNT_MISMATCH",
          "description": "고객 금액이 달라 400 `AMOUNT_MISMATCH`로 준비를 받지 않는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pay",
          "to": "pay",
          "kind": "control",
          "label": "결제 남지 않음",
          "description": "결제는 남지 않는다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "결제 남지 않음",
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
      "source": {"id": "authenticate", "lines": [[9, 10]], "caption": "재고·쿠폰·포인트를 PG에 승인을 요청하기 직전, 인증을 남기는 트랜잭션 안에서 잡고, 하나라도 모자라면 409로 받지 않습니다."},
      "title": "결정 2. 승인 요청 직전, 인증 트랜잭션에서 잡는다",
      "detail": [
        "이 장에서는 재고·쿠폰·포인트를 PG에 승인을 요청하기 직전, 인증을 남기는 트랜잭션 안에서 잡기로 했습니다. 하나라도 모자라면 409로 받지 않고 PG에 승인을 요청하지 않습니다.",
        "모자라면 인증 트랜잭션이 통째로 롤백됩니다. 포인트가 500원인 회원이 1000원을 쓰는 주문은 `INSUFFICIENT_POINT`를 받았고, 재고 5·쿠폰 `ISSUED` 그대로, PG 승인 요청 0, 결제는 `READY`였습니다."
      ],
      "note": "비용: 거절·결과 모름·만료 때 잡은 것을 돌려줘야 합니다(결정 4). PG 답을 기다리는 동안 재고가 묶이고, 결과 모름이면 보정이 닫을 때까지 묶입니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고5·3000원·ISSUED",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "description": "주문 A가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "결제 서버가 결제 줄을 잠그고 인증 전이를 한다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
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
          "to": "hold",
          "kind": "data",
          "label": "PaymentHoldings.hold",
          "description": "같은 트랜잭션에서 `PaymentHoldings.hold`가 재고·쿠폰·포인트를 잡는다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고3·2000원·USED",
                    "tone": "warn"
                  },
                  {
                    "id": "hold-n",
                    "label": "같은 트랜잭션에서 잡음",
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
          "to": "server",
          "kind": "control",
          "label": "커밋",
          "description": "결제 서버가 인증과 잡은 것을 함께 커밋한다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "커밋",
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
          "to": "pg",
          "kind": "request",
          "label": "그다음 승인",
          "description": "잡은 뒤에야 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인됐다고 답한다",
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
        }
      ]
    },
    {
      "id": "s7",
      "source": {"id": "holdAfter", "lines": [[3, 3], [7, 13]], "caption": "재고 0개 상품의 주문도 PG에 승인을 요청했고, 승인된 뒤 취소돼 PG에는 **승인 1건과 취소 1건**이 남았습니다."},
      "title": "비교. 승인 뒤에 잡으면 PG에 승인과 취소가 남는다",
      "detail": [
        "승인 뒤 잡기는 계약 6개 중 3개가 실패했습니다. 재고 0개 상품의 주문도 PG에 승인을 요청했고, 승인된 뒤 취소됐습니다. 고객이 받는 답은 `OUT_OF_STOCK`으로 같지만 그 사이 PG에는 **승인 1건과 취소 1건**이 남았습니다.",
        "준비 때 잡기는 6개 중 1개가 실패했습니다. 준비만 하고 승인을 요청하지 않은 주문이 재고를 3에서 2로 줄였습니다."
      ],
      "note": "재고가 모자라는 일이 드물고 카드에 승인과 취소가 함께 남아도 괜찮다면 승인 뒤 잡기가 맞을 수 있습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고 0",
                "tone": "warn"
              }
            ]
          },
          "sched": {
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
          "description": "주문 A가 재고 0개 상품의 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 잡지 않고 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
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
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "hold",
          "kind": "error",
          "label": "재고 0이라 못 잡음",
          "description": "승인 뒤에 재고를 잡으려다 재고가 없어 못 잡는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "전액 취소",
          "description": "결제 서버가 받은 승인을 전액 취소해 PG에 승인 1건과 취소 1건이 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인 1 · 취소 1",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "고객 카드에 남음",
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
          "label": "409 OUT_OF_STOCK",
          "description": "주문 A는 409 `OUT_OF_STOCK`을 받는다"
        }
      ]
    },
    {
      "id": "s8",
      "source": {"id": "stockUpdate", "lines": [[3, 5]], "caption": "재고를 조건부 UPDATE 한 문장으로 줄이고, 바뀐 줄이 없으면 재고가 모자란 것으로 봅니다."},
      "title": "결정 3. 재고를 조건부 UPDATE 한 문장으로 줄인다",
      "detail": [
        "이 장에서는 재고를 조건부 UPDATE 한 문장(`… where product_id = ? and quantity >= ?`)으로 줄이고, 바뀐 줄이 없으면 재고가 모자란 것으로 보기로 했습니다. 포인트 잔액도 같은 방법으로 씁니다.",
        "나중 주문의 UPDATE는 앞 주문의 커밋까지 기다린 뒤, 앞 주문이 줄인 수량으로 조건을 보고 0줄을 바꿨습니다(`OUT_OF_STOCK`). 5번 반복해 같은 결과였습니다."
      ],
      "note": "비용: 같은 상품의 주문이 재고 줄에서 차례로 기다립니다. 잠금은 인증 트랜잭션이 끝날 때까지 이어져, 쿠폰·포인트를 잡고 인증을 남기는 시간도 기다립니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고 1",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "A 승인 요청",
          "description": "주문 A가 재고 1개 상품의 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "client2",
          "to": "server",
          "kind": "request",
          "label": "B 승인 요청",
          "description": "주문 B도 같은 상품의 승인을 함께 요청한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "A: 1줄 바꿈",
          "description": "A의 조건부 UPDATE가 1줄을 바꾸고 커밋까지 재고 줄을 잠근다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고 0",
                    "tone": "warn"
                  },
                  {
                    "id": "hold-n",
                    "label": "A 커밋까지 잠금",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "server",
          "to": "hold",
          "kind": "error",
          "label": "B: 기다린 뒤 0줄",
          "description": "B는 A의 커밋까지 기다린 뒤 줄어든 수량으로 조건을 보고 0줄을 바꾼다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "server",
          "to": "client2",
          "kind": "error",
          "label": "409 OUT_OF_STOCK",
          "description": "결제 서버가 PG에 보내지 않고 주문 B에 409 `OUT_OF_STOCK`으로 답한다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "A만 승인",
          "description": "A만 Mock PG에 승인을 요청한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "승인 1건",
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
      "source": {"id": "measure", "lines": [[10, 12]], "caption": "변경 번호는 다시 시도가 **841~851번** 일어났고 응답 중앙값은 906~1327ms로 조건부 UPDATE의 두 배 정도였습니다."},
      "title": "비교. 재고 100개에 300건, 네 방식의 측정",
      "detail": [
        "`select … for update`와 변경 번호 + 다시 시도도 계약 6개를 모두 통과했습니다. 그래서 재고 100개 상품에 승인 요청 300건을 한꺼번에 보내 쟀습니다. 변경 번호는 다시 시도가 **841~851번** 일어났고 응답 중앙값은 906~1327ms로 조건부 UPDATE의 두 배 정도였습니다.",
        "`select … for update`와의 차이는 보이지 않았습니다. 응답 중앙값 범위가 461~590ms와 437~629ms로 겹쳤습니다. 잠그지 않음은 300건이 모두 승인돼 과판매가 200이었습니다."
      ],
      "note": "DB 연결은 HikariCP 기본 10개이고 Mock PG는 바로 답합니다. 이 두 조건이 결과의 모양을 정했을 수 있습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고 100",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "승인 300건 한꺼번에",
          "description": "재고 100개 상품에 승인 요청 300건을 한꺼번에 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "version 어긋남",
          "description": "변경 번호 + 다시 시도는 읽은 번호가 어긋나 줄이지 못한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "hold",
          "to": "server",
          "kind": "error",
          "label": "처음부터 다시",
          "description": "어긋난 요청은 인증 트랜잭션을 처음부터 다시 하고 300건에 841~851번 다시 시도한다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재시도 841~851번",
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
          "from": "hold",
          "to": "hold",
          "kind": "control",
          "label": "승인 100 · 재고 0",
          "description": "조건부 UPDATE·`for update`·변경 번호 모두 승인 100, 과판매 0으로 끝난다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "승인 100·재고 0",
                    "tone": "committed"
                  },
                  {
                    "id": "hold-n",
                    "label": "세 방식 모두",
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
      "source": {"id": "releases", "lines": [[5, 6]], "caption": "같은 거절을 겹쳐 닫아도 나중 기록은 이미 승인 실패가 된 결제를 읽어 `releasesHoldingsFrom`이 거짓이 되고, 상태를 바꾼 먼저 기록만 돌려줍니다."},
      "title": "결정 4. 상태가 바뀌는 그 트랜잭션에서 한 번 돌려준다",
      "detail": [
        "이 장에서는 잡아 둔 재고·포인트·쿠폰을 결제 상태가 승인 실패·만료·승인 취소·매입 취소로 바뀌는 그 트랜잭션에서 한 번 돌려주기로 했습니다. 결과 모름은 보정이 정할 때까지 쥔 채로 둡니다.",
        "기록들은 모두 7장의 결제 줄 잠금(`findByOrderIdForUpdate`) 안에서 결제를 읽습니다. 같은 거절을 겹쳐 닫아도 나중 기록은 이미 승인 실패가 된 결제를 읽어 `releasesHoldingsFrom`이 거짓이 되고, 상태를 바꾼 먼저 기록만 돌려줍니다."
      ],
      "note": "비용: 결과 모름 동안 재고·포인트·쿠폰이 묶이고, 포인트 이력 테이블(`point_history`)이 하나 늘어납니다. 부분 취소에서는 돌아오지 않습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": [
              {
                "id": "pay-b",
                "label": "AUTHENTICATED",
                "tone": "new"
              }
            ]
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고3·2000원·USED",
                "tone": "warn"
              }
            ]
          },
          "sched": {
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
          "kind": "response",
          "label": "거절",
          "description": "Mock PG가 승인을 거절한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "거절",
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
          "to": "pay",
          "kind": "data",
          "label": "APPROVAL_FAILED",
          "description": "승인 답 기록이 결제를 `APPROVAL_FAILED`로 바꾼다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "APPROVAL_FAILED",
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
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "releaseIfClosed",
          "description": "같은 트랜잭션에서 `releaseIfClosed`가 재고·쿠폰·포인트를 한 번 돌려준다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고5·3000원·ISSUED",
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
          "from": "sched",
          "to": "pay",
          "kind": "request",
          "label": "줄 잠금 뒤 읽음",
          "description": "보정·알림 처리가 결제 줄 잠금을 기다린 뒤 결제를 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "sched",
          "to": "sched",
          "kind": "control",
          "label": "이미 APPROVAL_FAILED",
          "description": "이미 승인 실패가 된 결제라 보정·알림 처리는 돌려주지 않는다",
          "apply": {
            "nodes": {
              "sched": {
                "items": [
                  {
                    "id": "sched-b",
                    "label": "이미 승인 실패",
                    "tone": "default"
                  },
                  {
                    "id": "sched-n",
                    "label": "돌려주지 않음",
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
      "source": {"id": "separate", "lines": [[3, 6]], "caption": "기록이 상태를 바꿨는지 보지 않고 결제가 끝난 상태면 돌려줘, **재고가 9(처음 5)**가 됐습니다."},
      "title": "비교. 실패를 기록하는 곳마다 따로 돌려주면",
      "detail": [
        "곳마다 따로 되돌리는 비교는 기록이 상태를 바꿨는지 보지 않고, 결제가 끝난 상태면 돌려줍니다. 거절 답 기록·보정·알림 처리가 저마다 재고 2개씩을 돌려줘 **재고가 9(처음 5)**가 됐습니다. 포인트는 이력이 두 번째부터 막아 3000원이었습니다.",
        "이력까지 없으면 포인트도 5000원이 됐습니다. 이력 없이 잔액만 고친 비교는 계약을 모두 지켰습니다. 한 번만 돌려주는 것은 상태 전이와 결제 줄 잠금이 하는 일이고, 이력은 포인트만 지킵니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": [
              {
                "id": "pay-b",
                "label": "APPROVAL_FAILED",
                "tone": "expired"
              }
            ]
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고 3 · 2000원",
                "tone": "warn"
              }
            ]
          },
          "sched": {
            "status": "active",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "거절 답 기록이 돌려줌",
          "description": "거절 답 기록이 재고와 포인트를 돌려준다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고 5 · 3000원",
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
          "from": "sched",
          "to": "hold",
          "kind": "data",
          "label": "보정이 또 돌려줌",
          "description": "보정이 결제가 끝난 상태를 보고 재고를 또 돌려준다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고 7 · 3000원",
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
          "from": "sched",
          "to": "hold",
          "kind": "data",
          "label": "알림 처리도",
          "description": "알림 처리도 돌려줘 재고는 9가 되고 포인트는 이력이 막는다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고 9 · 3000원",
                    "tone": "expired"
                  },
                  {
                    "id": "hold-n",
                    "label": "포인트는 이력이 막음",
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
      "id": "s12",
      "source": {"id": "coupon", "lines": [[5, 8]], "caption": "쿠폰을 조건부 UPDATE로 쓰고, 바뀐 줄이 없으면 409 `COUPON_NOT_AVAILABLE`로 받지 않습니다."},
      "title": "결정 5. 쿠폰은 ISSUED일 때만 USED로 바꾼다",
      "detail": [
        "이 장에서는 쿠폰을 조건부 UPDATE(`… where id = ? and status = 'ISSUED'`)로 쓰고, 바뀐 줄이 없으면 409 `COUPON_NOT_AVAILABLE`로 받지 않기로 했습니다.",
        "읽고 확인한 뒤 저장은 계약 3개 중 2개가 실패해 겹친 두 주문이 모두 승인됐습니다. 사용 기록 테이블(`coupon_usage`)도 3개를 모두 통과했지만, 쿠폰 줄이 `ISSUED` 그대로라 준비 때의 쿠폰 확인이 그 기록을 보지 않습니다."
      ],
      "note": "비용: 쿠폰을 쓴 이력이 쿠폰 줄의 지금 상태와 `payment_id` 하나로만 남습니다. 돌려주면 `payment_id`가 지워집니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "쿠폰 ISSUED",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "A 같은 쿠폰",
          "description": "주문 A가 쿠폰을 담아 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "client2",
          "to": "server",
          "kind": "request",
          "label": "B 같은 쿠폰",
          "description": "주문 B도 같은 쿠폰으로 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "A: ISSUED → USED",
          "description": "A가 `ISSUED`일 때만 바꾸는 조건부 UPDATE로 쿠폰을 `USED`로 바꾼다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "쿠폰 USED",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "server",
          "to": "hold",
          "kind": "error",
          "label": "B: 0줄",
          "description": "B의 조건부 UPDATE는 A의 커밋 뒤 0줄을 바꾼다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "server",
          "to": "client2",
          "kind": "error",
          "label": "409 COUPON_NOT_AVAILABLE",
          "description": "결제 서버가 주문 B에 409 `COUPON_NOT_AVAILABLE`로 답한다"
        }
      ]
    },
    {
      "id": "s13",
      "source": {"id": "result", "lines": [[1, 1], [86, 86]], "caption": "전체 테스트는 7장의 561개에서 **648개**가 되었고 모두 통과했으며, 라인 커버리지는 97.2%였습니다."},
      "title": "648개 통과, 출발에서 실패하던 21개도 통과",
      "detail": [
        "8장 완성 코드에서 전체 테스트는 7장의 561개에서 **648개**가 되었고 모두 통과했습니다. 출발 코드에서 실패하던 21개가 모두 통과했고, 라인 커버리지는 97.2%였습니다.",
        "되돌리기 계약 11개 가운데 겹쳐 닫는 두 계약을 뺀 9개는 네 구현 모두 통과했습니다. 한 기록만 결제를 닫는 경우에는 어디서 되돌려도 결과가 같았습니다."
      ],
      "note": "계약을 지키지 못하는 비교는 `./gradlew knownFailingTest`로 돌렸고, 8장 비교는 47개 중 16개가 실패했습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": [
              {
                "id": "hold-b",
                "label": "재고5·3000원·ISSUED",
                "tone": "new"
              }
            ]
          },
          "sched": {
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
          "label": "서버가 17000원",
          "description": "준비에서 서버가 17000원을 계산해 결제에 남긴다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "hold",
          "kind": "data",
          "label": "인증 때 조건부로 잡음",
          "description": "인증 트랜잭션에서 재고·쿠폰·포인트를 조건부 UPDATE로 잡는다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고3·2000원·USED",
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
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "거절",
          "description": "Mock PG가 거절한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "거절",
                    "tone": "expired"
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
          "to": "hold",
          "kind": "data",
          "label": "한 번 돌려줌",
          "description": "결제를 닫는 트랜잭션에서 잡은 것을 한 번 돌려줘 처음 값으로 돌아온다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "재고5·3000원·ISSUED",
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
      "source": {"id": "hold", "lines": [[3, 5]], "caption": "재고는 상품 번호 순으로 잡도록 했을 뿐 **교착 상태는 시험하지 않았습니다**."},
      "title": "인증 트랜잭션이 여러 줄을 잠근다",
      "detail": [
        "인증 트랜잭션이 결제 줄 하나가 아니라 결제·재고·쿠폰·포인트 여러 줄을 잠그게 되었습니다. 재고는 상품 번호 순으로 잡도록 했을 뿐 **교착 상태는 시험하지 않았습니다**.",
        "`memberId`는 고객이 보낸 값을 믿고, 우리 쪽 결제를 `EXPIRED`로 만드는 길이 없습니다. 재고나 포인트가 다른 서비스로 나뉘는 경우는 9장으로 넘깁니다."
      ],
      "note": "조건부 UPDATE를 `select … for update`보다 앞에 둔 이유를 이번 측정은 뒷받침하지 않았습니다. 대기는 300건까지만 재었습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "client2": {
            "status": "removed",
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
          "pay": {
            "status": "idle",
            "items": []
          },
          "hold": {
            "status": "idle",
            "items": []
          },
          "sched": {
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
          "description": "주문 A가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pay",
          "kind": "data",
          "label": "결제 줄 잠금",
          "description": "인증 트랜잭션이 결제 줄을 잠근다",
          "apply": {
            "nodes": {
              "pay": {
                "items": [
                  {
                    "id": "pay-b",
                    "label": "잠금",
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
          "to": "hold",
          "kind": "data",
          "label": "재고·쿠폰·포인트 줄",
          "description": "같은 트랜잭션이 재고·쿠폰·포인트 줄도 커밋까지 잠그고 교착 상태는 시험하지 않았다",
          "apply": {
            "nodes": {
              "hold": {
                "items": [
                  {
                    "id": "hold-b",
                    "label": "커밋까지 잠금",
                    "tone": "warn"
                  },
                  {
                    "id": "hold-n",
                    "label": "교착 시험 안 함",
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
      "고객 금액을 믿고 승인 뒤에 잠그지 않고 읽어 줄이고 실패해도 돌려주지 않는 출발 코드에서는 8장 테스트 42개 중 21개가 실패했습니다.",
      "상품을 담은 준비의 금액은 서버가 상품가 합 − 쿠폰 할인 − 쓴 포인트로 정하고, 고객 금액이 다르면 400 `AMOUNT_MISMATCH`로 받지 않습니다.",
      "재고·쿠폰·포인트는 PG에 승인을 요청하기 직전 인증 트랜잭션에서 잡고, 모자라면 409로 받지 않아 PG까지 가지 않습니다.",
      "재고·포인트·쿠폰은 조건부 UPDATE 한 문장으로 줄입니다. 재고 100개에 300건을 보낸 측정에서 과판매는 0이었고, `for update`와의 응답 시간 차이는 측정 범위 안에서 보이지 않았습니다.",
      "잡아 둔 것은 결제 상태가 승인 실패·만료·전액 취소로 바뀌는 그 트랜잭션에서 한 번 돌려줍니다. 곳마다 따로 되돌리면 재고가 9(처음 5)가 됐고, 포인트 이력은 포인트만 지킵니다.",
      "같은 쿠폰은 `ISSUED`일 때만 `USED`로 바꾸는 조건부 UPDATE로 가려, 겹친 나중 주문은 409로 받지 않습니다."
    ],
    "commands": [
      "update stock set quantity = quantity - ? where product_id = ? and quantity >= ?",
      "update point_wallet set balance = balance - ? where member_id = ? and balance >= ?",
      "update coupon set status = 'USED', payment_id = ? where id = ? and status = 'ISSUED'",
      "payment.reconciliation.wait-after-request=1m",
      "./gradlew stockMeasurement"
    ]
  }
}

export default lesson
