// 10장 Saga와 보상 트랜잭션 — 사실은 content/payment-saga-inventory/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-saga-inventory",
  "category": "payment",
  "order": 10,
  "title": "Saga와 보상 트랜잭션",
  "subtitle": "재고를 재고 서비스로 나눈 뒤, 재고 예약 → 카드사 승인 → 예약 확정 또는 해제(보상)로 결제와 재고를 함께 맞게 끝냅니다.",
  "section": "3부 서비스를 분리하면",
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
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 340,
      "y": 129,
      "sublabel": "카드사 승인"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 340,
      "y": 321,
      "sublabel": "PaymentHoldings"
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 340,
      "y": 495,
      "sublabel": "결제·payment_outbox",
      "w": 200
    },
    {
      "id": "kafka",
      "label": "Kafka",
      "kind": "broker",
      "x": 590,
      "y": 495,
      "sublabel": "재고 명령 토픽"
    },
    {
      "id": "inv",
      "label": "재고 서비스",
      "kind": "service",
      "x": 840,
      "y": 321,
      "sublabel": "inventory-service",
      "w": 200
    },
    {
      "id": "invdb",
      "label": "재고 DB",
      "kind": "db",
      "x": 840,
      "y": 129,
      "sublabel": "inventory_service"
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
      "id": "server-inv",
      "from": "server",
      "to": "inv"
    },
    {
      "id": "inv-invdb",
      "from": "inv",
      "to": "invdb"
    },
    {
      "id": "db-kafka",
      "from": "db",
      "to": "kafka"
    },
    {
      "id": "server-kafka",
      "from": "server",
      "to": "kafka",
      "hidden": true
    },
    {
      "id": "kafka-inv",
      "from": "kafka",
      "to": "inv",
      "hidden": true
    }
  ],
  "intro": {
    "problem": "재고가 다른 서비스로 나뉘면 재고 잡기와 결제 승인·취소를 한 트랜잭션으로 묶을 수 없습니다. 8장 방식을 HTTP 호출로 바꾸기만 하면 재고 서비스의 답이 늦거나 멈춘 동안 재고는 줄었는데 결제는 실패하고, 돌려주기가 사라집니다.",
    "why": [
      "결제 하나를 재고 예약 → 카드사 승인 → 예약 확정 또는 해제로 나눠 차례로 진행하고, 결제가 승인 없이 끝나거나 전액 취소되면 예약 해제(보상)를 보냅니다(Saga). 재고는 인증을 커밋한 뒤, 카드사 승인 전에 동기 HTTP로 예약합니다.",
      "진행은 결제 서버가 결제 상태로 쥡니다(오케스트레이션). 재고 서비스는 결제 번호로 예약 줄을 남기고 `RESERVED` → `CONFIRMED` / `RELEASED` 상태 전이로만 재고를 바꿔, 해제가 먼저 오거나 두 번 와도 한 번만 반영합니다.",
      "예약 답을 받지 못하면 결제를 닫고 해제를 보냅니다. 확정·해제는 상태를 바꾼 트랜잭션에서 9장 `payment_outbox`에 남겨 릴레이가 보내므로, 재고 서비스가 멈춰 있어도 명령은 남았다가 돌아온 뒤 갑니다."
    ],
    "goals": [
      "8장 방식을 HTTP로 바꿨을 때 재고가 새는 경우",
      "카드사 승인 전에 재고를 예약하는 순서",
      "오케스트레이션과 코레오그래피의 확정 흐름",
      "예약 줄과 상태 전이로 늦은 예약·먼저 온 해제 막기",
      "답이 없으면 닫고 해제, 확정·해제는 `payment_outbox`로"
    ]
  },
  "sources": [
    {
      "id": "clientStart",
      "title": "InventoryStockClient — 출발 구조, HTTP로 줄이고 늘림",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/inventory/InventoryStockClient.java (ch10-start)\n@Override\npublic boolean decrease(Long productId, int quantity) {\n    try {\n        return inventoryRestClient.post()\n                .uri(\"/stocks/{productId}/decrease\", productId)\n                .body(new StockChangeRequest(quantity))\n                .exchange((request, response) -> isDecreased(productId, response.getStatusCode().value()));\n    } catch (ResourceAccessException noResponse) {\n        throw new InventoryNoResponseException(\"product-\" + productId);\n    }\n}\n\n@Override\npublic void increase(Long productId, int quantity) {\n    try {\n        inventoryRestClient.post()\n                .uri(\"/stocks/{productId}/increase\", productId)\n                .body(new StockChangeRequest(quantity))\n                .retrieve()\n                .toBodilessEntity();\n    } catch (RestClientException notIncreased) {\n        log.warn(\"Could not return stock of product {}: {}.\", productId, notIncreased.getClass().getSimpleName());\n    }\n}"
    },
    {
      "id": "startResult",
      "title": "출발 코드에 10장 계약을 얹은 결과",
      "lang": "text",
      "code": "# 태그 ch10-start 의 코드(바꾸지 않음)에 ch10 의 10장 계약(SagaContract 21개 — 비교식 3개를 바꾸고 결정 4에서 1개를 더한 것)을 얹어 ./gradlew clean test — 전체 tests=692 failures=8 errors=0 time=484.526s\n## 결제와 나눈 재고를 함께 끝내기 — 운영 구현\nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 보정이 닫으면 재고는 처음으로 돌아온다 (1.194s)\nPASS 해제가 예약보다 먼저 도착해도 재고는 처음보다 늘지 않는다 (0.633s)\nPASS 결과를 모르던 결제를 보정이 승인 실패로 닫으면 재고는 처음으로 돌아온다 (1.7s)\nPASS 승인 결과를 모르는 동안은 재고 예약을 그대로 둔다 (1.153s)\nFAIL 재고 서비스가 예약을 처리하는 동안 시간 제한이 지나도 그 주문이 잡은 재고는 처음으로 돌아온다 (1.176s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 3\nPASS 승인된 결제를 전액 취소하면 재고는 처음으로 돌아온다 (0.174s)\nFAIL 재고 서비스가 멈춘 동안 승인 없이 끝난 주문의 재고는 재고 서비스가 돌아오면 처음으로 돌아온다 (0.235s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 3\nFAIL 해제보다 늦게 도착한 예약은 재고를 줄이지 않는다 (0.728s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 3\nFAIL 재고 서비스가 재고가 모자라다고 답한 결제는 승인 없이 실패로 끝난다 (0.052s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: APPROVAL_FAILED but was: READY\nPASS 재고 100개에 두 서버로 주문 300건이 한꺼번에 와도 승인된 주문은 100건을 넘지 않는다 (2.43s)\nFAIL 결과를 모르던 결제를 보정이 승인으로 닫으면 재고 예약은 확정된다 (2.648s) | org.springframework.jdbc.BadSqlGrammarException: org.springframework.jdbc.BadSqlGrammarException: PreparedStatementCallback; bad SQL grammar [select coalesce(sum(i.quantity), 0) from stock_reservation_item i join stock_reservation r on r.reservation_id = i.reservation_id where r.status = 'CONFIRMED' and i.product_id = ?]\nFAIL 승인된 주문의 재고 예약은 확정된다 (0.131s) | org.springframework.jdbc.BadSqlGrammarException: org.springframework.jdbc.BadSqlGrammarException: PreparedStatementCallback; bad SQL grammar [select coalesce(sum(i.quantity), 0) from stock_reservation_item i join stock_reservation r on r.reservation_id = i.reservation_id where r.status = 'CONFIRMED' and i.product_id = ?]\nPASS 재고가 모자라 받지 않은 주문은 재고를 그대로 둔다 (0.112s)\nPASS 재고 서비스가 재고가 모자라다고 답한 주문은 카드사에 승인을 요청하지 않는다 (0.043s)\nPASS 카드사가 승인을 거절한 주문의 재고는 처음으로 돌아온다 (0.13s)\nPASS 재고가 모자라 받지 않은 주문은 쓴 쿠폰·포인트를 돌려준다 (0.052s)\nPASS 재고 서비스의 답이 시간 제한보다 늦은 주문은 카드사에 승인을 요청하지 않는다 (0.555s)\nPASS 같은 해제가 두 번 와도 재고는 한 번만 돌아온다 (0.218s)\nFAIL 재고 서비스의 답이 시간 제한보다 늦어도 그 주문이 잡은 재고는 처음으로 돌아온다 (0.633s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 3\nPASS 재고 100개에 두 서버로 주문 300건이 몰린 뒤 일부를 취소해도 남은 재고와 승인이 남은 결제의 수량을 더하면 처음 재고다 (3.53s)\nPASS 같은 확정이 두 번 와도 재고는 승인된 수량만큼만 줄어 있다 (0.201s)\n## 잡지 못한 주문\nFAIL 포인트가 모자라 받지 않은 주문은 먼저 잡은 재고와 쿠폰도 남기지 않는다 (0.174s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: Expecting actual: [4, \"ISSUED\"] to contain exactly (and in same order): [5, \"ISSUED\"] but some elements were not found: [5] and others were not expected: [4]"
    },
    {
      "id": "confirm",
      "title": "PaymentConfirmService — 승인 전에 재고 예약",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentConfirmService.java\npublic PaymentResult confirm(ConfirmPaymentCommand command) {\n    ConfirmAttempt attempt = paymentRecorder.authenticate(command);\n    if (attempt.isRepeated()) {\n        return attempt.repeated();\n    }\n    reserveStock(attempt);\n    PaymentApproval approval = requestApproval(command.paymentKey(), attempt);\n    return paymentRecorder.recordApproval(command.orderId(), approval);\n}\n\n// 10장 결정 1: 카드사에 승인을 요청하기 전에 재고 서비스에 재고를 잡는다. 모자라면 결제를 승인 없이 닫고 재고 없음(409)으로 답한다.\n// 10장 결정 4: 답을 받지 못하면(시간 초과·연결 실패) 카드사에 승인을 요청하지 않고 결제를 승인 없이 닫은 뒤 해제를 보낸다(504).\n// 재고 서비스가 실제로 잡았든(답만 늦음), 아직 받지 못했든(요청이 늦게 도착), 아예 받지 못했든 결과가 같다 — 잡았으면 해제가 돌려주고,\n// 늦게 도착하면 먼저 남은 해제에 막히고, 받지 못했으면 해제가 빈 해제 줄만 남긴다\nprivate void reserveStock(ConfirmAttempt attempt) {\n    boolean reserved;\n    try {\n        reserved = paymentHoldings.reserveStock(attempt.paymentId(), attempt.orderId(), attempt.items());\n    } catch (InventoryNoResponseException noResponse) {\n        paymentRecorder.recordStockNoResponse(attempt.orderId());\n        throw noResponse;\n    }\n    if (reserved) {\n        return;\n    }\n    paymentRecorder.recordStockRefused(attempt.orderId());\n    throw new OutOfStockException(attempt.orderId());\n}"
    },
    {
      "id": "approveFirst",
      "title": "비교 구현 — 승인 먼저",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/ApproveFirstConfirmService.java\npublic PaymentResult confirm(ConfirmPaymentCommand command) {\n    PaymentResult result = paymentConfirmService.confirm(command);\n    if (result.status() == PaymentStatus.APPROVED) {\n        requestDecrease(command.orderId());\n    }\n    return result;\n}"
    },
    {
      "id": "settle",
      "title": "PaymentHoldings.settle — 확정·해제를 한 곳에서",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentHoldings.java\n// 10장 결정 3: 결제를 바꾸는 기록이 상태를 바꾼 바로 뒤에 부른다. 승인으로 닫았으면 재고 예약을 확정하고,\n// 승인 없이 끝냈거나 승인을 모두 취소했으면 잡아 둔 것을 돌려준다(재고 예약은 해제)\npublic void settle(Payment payment, PaymentStatus before) {\n    confirmIfApproved(payment, before);\n    releaseIfClosed(payment, before);\n}\n\nprivate void confirmIfApproved(Payment payment, PaymentStatus before) {\n    if (payment.confirmsHoldingsFrom(before) && payment.hasItems()) {\n        stockCommands.confirm(payment);\n    }\n}"
    },
    {
      "id": "choreo",
      "title": "비교 구현 — PaymentEventReactionListener",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/PaymentEventReactionListener.java\nprivate static final Set<String> CONFIRMING = Set.of(\"APPROVED\", \"CAPTURED\");\nprivate static final Set<String> RELEASING = Set.of(\"APPROVAL_FAILED\", \"EXPIRED\", \"APPROVAL_CANCELED\", \"CAPTURE_CANCELED\");\n\n@KafkaListener(topics = \"${inventory.payment-events.topic}\")\npublic void receive(ConsumerRecord<String, String> record) {\n    PaymentEventMessage event = jsonMapper.readValue(record.value(), PaymentEventMessage.class);\n    if (CONFIRMING.contains(event.status())) {\n        reservationService.confirm(event.paymentId());\n        return;\n    }\n    if (RELEASING.contains(event.status())) {\n        reservationService.release(event.paymentId());\n    }\n}"
    },
    {
      "id": "reservation",
      "title": "ReservationRecorder — 예약 줄과 해제 줄",
      "lang": "java",
      "code": "// inventory-service/src/main/java/com/example/inventory/application/reservation/ReservationRecorder.java\n// 예약 줄을 먼저 남기고 담긴 상품의 재고를 줄인다. 하나라도 모자라면 재고 없음으로 알려 예약 줄째 되돌린다.\n// 같은 번호의 줄이 이미 있으면: 해제된 줄(해제가 먼저 도착함)이면 받지 않고, 잡혀 있거나 확정된 줄이면 다시 온 예약으로 보고 그대로 둔다\n@Transactional\npublic void reserve(Long reservationId, List<StockLine> items) {\n    if (stockReservationRepository.claim(StockReservation.reserve(reservationId, items, clock.instant()))) {\n        sorted(items).forEach(this::decrease);\n        return;\n    }\n    StockReservation existing = stockReservationRepository.findForUpdate(reservationId).orElseThrow();\n    if (existing.isReleased()) {\n        throw new ReservationReleasedException(reservationId);\n    }\n}\n\n// 예약을 해제하고 잡은 재고를 돌려준다. 예약이 아직 없으면 해제된 줄을 먼저 남긴다(늦게 온 예약을 막는다).\n// 이미 해제된 예약이면 아무것도 바꾸지 않는다\n@Transactional\npublic void release(Long reservationId) {\n    Instant now = clock.instant();\n    if (stockReservationRepository.claim(StockReservation.releasedBeforeReserved(reservationId, now))) {\n        return;\n    }\n    stockReservationRepository.findForUpdate(reservationId)\n            .filter(reservation -> reservation.release(now))\n            .ifPresent(this::returnStock);\n}"
    },
    {
      "id": "quantityOnly",
      "title": "비교 구현(수량만)의 테스트 결과",
      "lang": "text",
      "code": "## 결제와 나눈 재고를 함께 끝내기 — 비교(결정 3): 예약 기록 없이 수량만 바로 줄이고 늘림\nFAIL 해제가 예약보다 먼저 도착해도 재고는 처음보다 늘지 않는다 (0.661s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 7\nFAIL 결과를 모르던 결제를 보정이 승인으로 닫으면 재고 예약은 확정된다 (5.298s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 2 but was: 0\nFAIL 승인된 주문의 재고 예약은 확정된다 (0.156s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 2 but was: 0\nFAIL 같은 해제가 두 번 와도 재고는 한 번만 돌아온다 (0.281s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 7"
    },
    {
      "id": "noResponse",
      "title": "PaymentRecorder.recordStockNoResponse — 닫고 해제",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentRecorder.java\n// 10장 결정 4: 재고 서비스의 답을 받지 못했다. 카드사에 승인을 요청하지 않았으니 승인 없이 실패로 닫고, 잡았을지 모르는 재고 예약을 해제하고\n// 쿠폰·포인트를 돌려준다(8장 결정 4와 같은 길). 그 사이 다른 길로 결과가 남은 결제는 건드리지 않는다\n@Transactional\npublic void recordStockNoResponse(String orderId) {\n    Payment payment = find(orderId);\n    PaymentStatus before = payment.getStatus();\n    if (payment.isAwaitingApprovalResult()) {\n        payment.failApproval();\n    }\n    paymentHoldings.settle(payment, before);\n    paymentEvents.publishIfChanged(payment, before);\n}"
    },
    {
      "id": "inquiring",
      "title": "비교 구현 — 답이 없으면 조회",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/InquiringHoldings.java\n@Override\npublic boolean reserveStock(Long paymentId, String orderId, List<PaymentItem> items) {\n    try {\n        return super.reserveStock(paymentId, orderId, items);\n    } catch (InventoryNoResponseException noResponse) {\n        return isHeld(paymentId, orderId);\n    }\n}"
    },
    {
      "id": "commands",
      "title": "StockCommands — payment_outbox에 확정·해제 남기기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/StockCommands.java\npublic void confirm(Payment payment) {\n    paymentOutboxRepository.save(PaymentOutbox.stockCommand(payment, OutboxType.STOCK_CONFIRM, clock.instant()));\n}\n\npublic void release(Payment payment) {\n    paymentOutboxRepository.save(PaymentOutbox.stockCommand(payment, OutboxType.STOCK_RELEASE, clock.instant()));\n}"
    },
    {
      "id": "httpResult",
      "title": "비교 구현(그 자리 HTTP)의 테스트 결과",
      "lang": "text",
      "code": "## 결제와 나눈 재고를 함께 끝내기 — 비교(결정 5): 상태를 바꾼 자리에서 바로 HTTP 로 확정·해제\nFAIL 재고 서비스가 멈춘 동안 승인 없이 끝난 주문의 재고는 재고 서비스가 돌아오면 처음으로 돌아온다 (0.25s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 5 but was: 3"
    },
    {
      "id": "result",
      "title": "10장 완성 코드의 테스트 결과",
      "lang": "text",
      "code": "tests=713 failures=0 errors=0 time=540.369s\n## 결제와 나눈 재고를 함께 끝내기 — 운영 구현\nPASS 승인 요청이 닿지 않아 카드사에서 만료된 결제를 보정이 닫으면 재고는 처음으로 돌아온다 (1.205s)\nPASS 해제가 예약보다 먼저 도착해도 재고는 처음보다 늘지 않는다 (0.644s)\nPASS 결과를 모르던 결제를 보정이 승인 실패로 닫으면 재고는 처음으로 돌아온다 (1.74s)\nPASS 승인 결과를 모르는 동안은 재고 예약을 그대로 둔다 (1.159s)\nPASS 재고 서비스가 예약을 처리하는 동안 시간 제한이 지나도 그 주문이 잡은 재고는 처음으로 돌아온다 (1.21s)\nPASS 승인된 결제를 전액 취소하면 재고는 처음으로 돌아온다 (0.186s)\nPASS 재고 서비스가 멈춘 동안 승인 없이 끝난 주문의 재고는 재고 서비스가 돌아오면 처음으로 돌아온다 (0.524s)\nPASS 해제보다 늦게 도착한 예약은 재고를 줄이지 않는다 (0.716s)\nPASS 재고 서비스가 재고가 모자라다고 답한 결제는 승인 없이 실패로 끝난다 (0.055s)\nPASS 재고 100개에 두 서버로 주문 300건이 한꺼번에 와도 승인된 주문은 100건을 넘지 않는다 (2.438s)\nPASS 결과를 모르던 결제를 보정이 승인으로 닫으면 재고 예약은 확정된다 (5.457s)\nPASS 승인된 주문의 재고 예약은 확정된다 (0.139s)\nPASS 재고가 모자라 받지 않은 주문은 재고를 그대로 둔다 (0.143s)\nPASS 재고 서비스가 재고가 모자라다고 답한 주문은 카드사에 승인을 요청하지 않는다 (0.056s)\nPASS 카드사가 승인을 거절한 주문의 재고는 처음으로 돌아온다 (0.154s)\nPASS 재고가 모자라 받지 않은 주문은 쓴 쿠폰·포인트를 돌려준다 (0.056s)\nPASS 재고 서비스의 답이 시간 제한보다 늦은 주문은 카드사에 승인을 요청하지 않는다 (0.57s)\nPASS 같은 해제가 두 번 와도 재고는 한 번만 돌아온다 (0.276s)\nPASS 재고 서비스의 답이 시간 제한보다 늦어도 그 주문이 잡은 재고는 처음으로 돌아온다 (0.67s)\nPASS 재고 100개에 두 서버로 주문 300건이 몰린 뒤 일부를 취소해도 남은 재고와 승인이 남은 결제의 수량을 더하면 처음 재고다 (6.346s)\nPASS 같은 확정이 두 번 와도 재고는 승인된 수량만큼만 줄어 있다 (0.256s)\n(나머지 통과한 테스트 목록 생략)\ncoverage (JaCoCo, PaymentChallengeApplication 제외)\nINSTRUCTION 4894/5024 97.4%\nBRANCH 287/303 94.7%\nLINE 1084/1118 97.0%\nCOMPLEXITY 510/536 95.1%\nMETHOD 371/382 97.1%\nCLASS 109/111 98.2%\n\n# inventory-service 모듈 테스트(커버리지 검사 없음)\ntests=7 failures=0 errors=0 time=0.075s\n## 재고 예약의 상태 전이\nPASS 이미 확정된 예약에 다시 온 확정은 아무것도 바꾸지 않는다 (0.047s)\nPASS 해제된 예약에 늦게 온 확정은 예약을 되살리지 않는다 (0.004s)\nPASS 잡아 둔 예약을 해제하면 잡은 재고를 돌려줄 때다 (0.0s)\nPASS 예약보다 먼저 온 해제가 남긴 줄은 잡은 재고 없이 해제된 상태다 (0.004s)\nPASS 잡아 둔 예약은 확정된다 (0.0s)\nPASS 확정된 예약도 결제가 취소되면 해제되고 잡은 재고를 돌려줄 때다 (0.001s)\nPASS 이미 해제된 예약에 다시 온 해제는 재고를 다시 돌려주지 않는다 (0.0s)"
    },
    {
      "id": "timeouts",
      "title": "application.properties — 재고 서비스 시간 제한",
      "lang": "properties",
      "code": "# src/main/resources/application.properties\n# 10장 결정 1: 카드사에 승인을 요청하기 전에 재고 서비스에 동기 HTTP 로 재고를 잡는다. 재고 서비스의 답을 기다리는 동안이 그대로 결제 응답에\n# 더해지므로 시간 제한을 짧게 둔다. 재고 잡기는 재고 서비스 DB 의 짧은 트랜잭션 하나다(측정은 docs/ch10/04).\n# 읽기 1s: 예약 300건 동시 최대 746ms. 연결 300ms: 새 연결 1000개 동시 최대 128ms(같은 머신 — 망을 건너는 시간은 재지 않음)\npayment.inventory.base-url=http://localhost:8091\npayment.inventory.connect-timeout=300ms\npayment.inventory.read-timeout=1s"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "clientStart", "lines": [[5, 8], [22, 24]], "caption": "인증 트랜잭션 안에서 상품마다 HTTP로 재고를 줄이고, 늘리기는 실패해도 로그만 남깁니다."},
      "title": "8장 방식을 그대로 HTTP 호출로 바꿨다",
      "detail": [
        "출발 코드는 8장에 결제 서버 안에 있던 재고 표를 재고 서비스로 옮기고, 재고 저장소를 HTTP 호출(`InventoryStockClient`)로 바꿨습니다. 인증 트랜잭션 안에서 상품마다 HTTP로 재고를 줄이고, 결제가 승인 없이 끝나면 상태를 바꾼 트랜잭션 안에서 HTTP로 늘립니다.",
        "재고 서비스는 상품마다 수량 한 줄만 있고, **어느 결제가 무엇을 잡았는지 남기지 않습니다.** 늘리기는 실패해도 로그만 남깁니다."
      ],
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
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
          "to": "inv",
          "kind": "request",
          "label": "POST /stocks/{id}/decrease",
          "description": "결제 서버가 인증 트랜잭션 안에서 상품마다 HTTP로 재고 줄이기를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "수량만 줄임",
          "description": "재고 서비스가 어느 결제가 잡았는지 남기지 않고 수량만 줄인다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 3",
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
          "from": "inv",
          "to": "server",
          "kind": "response",
          "label": "줄임",
          "description": "재고 서비스가 줄였다고 답한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "결제 서버가 결제를 AUTHENTICATED로 바꾸고 인증 트랜잭션을 커밋한다",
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
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인했다고 답한다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "결제 서버가 결제를 APPROVED로 기록한다",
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
      "id": "s2",
      "source": {"id": "startResult", "lines": [[1, 1], [21, 21]], "caption": "재고 서비스는 이미 줄여 두었기 때문에 **재고는 3(처음 5)**이었고, 출발 코드에서 **692개 중 8개**가 실패했습니다."},
      "title": "재고는 줄었는데 결제는 준비 상태로 남는다",
      "detail": [
        "재고 서비스의 답을 1.5초 붙잡자 결제 서버는 0.5초에 응답 없음으로 인증 트랜잭션째 롤백해 결제는 준비 상태로 남았습니다. 재고 서비스는 이미 줄여 두었기 때문에 **재고는 3(처음 5)**이었습니다.",
        "결제가 기다리다 그만둔 줄이기 요청이 나중에 도착해도, 재고 서비스가 멈춘 동안 늘리기가 연결에 실패해도 재고는 3으로 남았습니다. 출발 코드에서 **692개 중 8개**가 실패했습니다."
      ],
      "note": "계약에서는 재고 서비스 읽기 시간 제한을 0.5초로 줄이고, 늦은 재고 서비스는 1.5초 뒤에 답하게 했습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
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
          "to": "inv",
          "kind": "request",
          "label": "재고 줄이기",
          "description": "결제 서버가 인증 트랜잭션 안에서 재고 줄이기를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "줄임",
          "description": "재고 서비스가 재고를 줄여 3이 된다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 3",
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
          "from": "inv",
          "to": "server",
          "kind": "error",
          "label": "0.5초 안에 답 없음",
          "description": "재고 서비스의 답이 1.5초 붙잡혀 결제 서버는 0.5초 안에 답을 받지 못한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "READY",
          "description": "결제 서버가 응답 없음으로 인증 트랜잭션째 롤백해 결제는 READY로 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "READY",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "인증째 롤백",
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
          "from": "invdb",
          "to": "invdb",
          "kind": "control",
          "label": "재고 3",
          "description": "줄인 재고를 돌려주는 일이 없어 재고는 3(처음 5)으로 남는다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 3",
                    "tone": "expired"
                  },
                  {
                    "id": "invdb-n",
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
      "id": "s3",
      "source": {"id": "confirm", "lines": [[7, 8], [24, 28]], "caption": "재고가 모자라면 카드사에 요청하지 않고 결제를 `APPROVAL_FAILED`로 닫은 뒤 409 `OUT_OF_STOCK`으로 답합니다."},
      "title": "결정 1. 카드사 승인 전에 동기 HTTP로 재고를 예약한다",
      "detail": [
        "이 장에서는 인증(쿠폰·포인트)을 커밋한 뒤, 카드사에 승인을 요청하기 전에 재고 서비스에 동기 HTTP로 재고를 예약하고, 시간 제한을 **연결 300ms·읽기 1s**로 짧게 두기로 했습니다.",
        "재고가 모자라면 카드사에 요청하지 않고 결제를 `APPROVAL_FAILED`로 닫은 뒤 쿠폰·포인트를 돌려주고 409 `OUT_OF_STOCK`으로 답합니다. 재고를 인증 트랜잭션 밖으로 빼서 HTTP를 기다리는 동안 결제 줄 잠금을 쥐지 않습니다."
      ],
      "note": "비용: 재고 서비스가 느리면 결제도 느려집니다. 재고 서비스가 1.5초 늦게 답하는 동안 응답 중앙값은 18~21ms에서 1027~1038ms로 늘었고, 멈추면 결제를 받지 못합니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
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
          "label": "인증 커밋",
          "description": "결제 서버가 쿠폰·포인트 인증을 먼저 커밋한다",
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
          "to": "inv",
          "kind": "request",
          "label": "POST /reservations",
          "description": "결제 서버가 카드사 승인 전에 `POST /reservations`로 재고를 예약한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "예약 줄 + 재고 줄이기",
          "description": "재고 서비스가 한 트랜잭션에서 예약 줄을 남기고 상품 번호 순으로 재고를 줄인다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RESERVED",
                    "tone": "new"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 3",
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
          "from": "inv",
          "to": "server",
          "kind": "response",
          "label": "200",
          "description": "재고 서비스가 예약했다고 200으로 답한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "예약이 잡힌 뒤에야 결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인해 결제가 APPROVED가 된다",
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
          "id": "e8",
          "time": "8",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 클라이언트에 승인으로 답한다"
        }
      ]
    },
    {
      "id": "s4",
      "source": {"id": "approveFirst", "lines": [[3, 6]], "caption": "승인 먼저 비교는 카드사 승인을 먼저 받아 바로 답하고, Kafka로 재고 차감을 보냅니다."},
      "title": "비교. 승인을 먼저 받고 모자라면 카드사 취소로 보상",
      "detail": [
        "승인 먼저 비교는 카드사 승인을 먼저 받아 바로 답하고, Kafka로 재고 차감을 보냅니다. 재고 서비스가 줄이지 못했다고 답하면 `ApproveFirstReplyListener`가 카드사에 전액 취소를 보냅니다. **계약 21개 중 7개**가 실패했습니다.",
        "재고가 모자란 주문도 카드사에 승인을 한 번 요청했고 결제는 `APPROVAL_CANCELED`로 끝났습니다. 300건이 몰리자 고객은 승인 답을 300건 받았습니다. 대신 응답은 재고 서비스가 늦거나 멈춰도 늘지 않았습니다."
      ],
      "note": "측정(재고 20개 상품에 30건)에서 승인 답이 30건 나갔고, 그중 10건은 그 뒤 카드사 취소로 보상됐습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 모자람",
                "tone": "warn"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "kafka-inv": {
            "hidden": false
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
          "description": "재고가 모자란 주문으로 클라이언트가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 재고를 보지 않고 Mock PG에 먼저 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 승인해 결제가 APPROVED가 된다",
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
          "to": "client",
          "kind": "response",
          "label": "승인 답",
          "description": "결제 서버가 고객에게 바로 승인으로 답한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "kafka",
          "kind": "message",
          "label": "차감 요청",
          "description": "결제 서버가 Kafka로 재고 차감을 보낸다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "차감 요청",
          "description": "재고 서비스가 차감 요청을 받는다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "inv",
          "to": "kafka",
          "kind": "message",
          "label": "줄이지 못함",
          "description": "재고가 모자라 재고 서비스가 줄이지 못했다고 답한다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "kafka",
          "to": "server",
          "kind": "message",
          "label": "줄이지 못함",
          "description": "결제 서버 쪽 리스너가 줄이지 못했다는 답을 받는다"
        },
        {
          "id": "e9",
          "time": "9",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "전액 취소",
          "description": "결제 서버가 카드사에 전액 취소를 보내 보상하고, 고객 카드에는 승인과 취소가 함께 남는다",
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
              },
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "카드에 승인·취소",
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
      "source": {"id": "settle", "lines": [[4, 7]], "caption": "결제를 바꾸는 기록 다섯 곳이 상태를 바꾼 바로 뒤에 `PaymentHoldings.settle` 한 곳을 부르고, 승인이면 확정, 승인 없이 끝나거나 취소면 해제를 정합니다."},
      "title": "결정 2. Saga 진행을 결제 서버가 결제 상태로 쥔다",
      "detail": [
        "이 장에서는 Saga 진행을 결제 서버가 결제 상태로 쥐기로 했습니다(오케스트레이션). 결제를 바꾸는 기록 다섯 곳이 상태를 바꾼 바로 뒤에 `PaymentHoldings.settle` 한 곳을 부르고, 승인이면 확정, 승인 없이 끝나거나 취소면 해제를 정합니다.",
        "재고 서비스는 **결제 상태를 모른 채** 받은 명령대로 예약 상태만 바꿉니다. 결제 서버가 이미 상태 전이 표와 결과 모름 보정을 쥐고 있어서, 재고 단계도 같은 곳에서 정했습니다."
      ],
      "note": "비용: 결제 서버에 재고 확정·해제 규칙(`settle`)과 재고 명령 보내기가 생기고, `payment_outbox`에 결제 결과 말고 재고 명령 줄이 더 쌓입니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "active",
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "RESERVED",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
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
          "label": "승인됨",
          "description": "Mock PG가 기다리던 결제를 승인했다고 답한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "settle",
          "description": "결제 서버의 `PaymentHoldings.settle`이 바꾸기 전 상태와 지금 상태를 보고 확정으로 정한다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "settle",
                    "tone": "new"
                  },
                  {
                    "id": "server-n",
                    "label": "승인 → 확정",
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
          "to": "db",
          "kind": "data",
          "label": "APPROVED + STOCK_CONFIRM",
          "description": "결제 서버가 같은 트랜잭션에서 결제를 APPROVED로 바꾸고 `STOCK_CONFIRM` 줄을 남긴다",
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
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "STOCK_CONFIRM",
          "description": "릴레이가 `STOCK_CONFIRM`을 재고 명령 토픽에 보낸다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "확정 명령",
          "description": "재고 서비스가 결제 상태를 모른 채 확정 명령을 받는다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "CONFIRMED",
          "description": "재고 서비스가 예약을 CONFIRMED로 바꾼다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "CONFIRMED",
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
      "id": "s6",
      "source": {"id": "choreo", "lines": [[8, 14]], "caption": "재고 서비스의 `PaymentEventReactionListener`가 9장 결제 이벤트를 읽어 `APPROVED`·`CAPTURED`면 확정, 승인 실패·만료·취소면 해제합니다."},
      "title": "비교. 재고 서비스가 결제 이벤트를 읽고 스스로 정한다",
      "detail": [
        "코레오그래피 비교는 결제 서버가 쿠폰·포인트만 돌려주고, 재고 서비스의 `PaymentEventReactionListener`가 9장 결제 이벤트를 읽어 `APPROVED`·`CAPTURED`면 확정, 승인 실패·만료·취소면 해제합니다.",
        "결과는 계약으로 갈리지 않았습니다. **코레오그래피도 21개를 모두 통과**했고, 어긋난 재고는 6번 모두 0이었습니다. 재고가 맞춰지기까지 코레오그래피 243~752ms, 운영 352~716ms였습니다."
      ],
      "note": "차이는 코드에서 보았습니다. 재고 서비스가 결제 상태 이름 여섯 개와 그 뜻을 알아야 하고, 재고를 잡지 않은 결제의 실패 이벤트에도 빈 해제 줄을 남깁니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "active",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "RESERVED",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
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
          "label": "승인됨",
          "description": "Mock PG가 기다리던 결제를 승인했다고 답한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVED + PAYMENT_RESULT",
          "description": "결제 서버는 확정을 보내지 않고 APPROVED와 `PAYMENT_RESULT` 줄만 남긴다",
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
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "결제 이벤트",
          "description": "릴레이가 9장 결제 이벤트를 Kafka에 보낸다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "APPROVED",
          "description": "재고 서비스 쪽 리스너가 APPROVED를 읽고 `CONFIRMING` 목록의 상태라 확정으로 정한다",
          "apply": {
            "nodes": {
              "inv": {
                "items": [
                  {
                    "id": "inv-b",
                    "label": "CONFIRMING",
                    "tone": "warn"
                  },
                  {
                    "id": "inv-n",
                    "label": "결제 상태로 판단",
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
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "CONFIRMED",
          "description": "재고 서비스가 예약을 CONFIRMED로 바꾼다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "CONFIRMED",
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
      "source": {"id": "reservation", "lines": [[6, 6], [11, 13], [21, 22]], "caption": "해제가 예약보다 먼저 오면 상품 없는 해제 줄을 먼저 남기고, 늦게 온 예약은 **409 `RESERVATION_RELEASED`**로 받지 않습니다."},
      "title": "결정 3. 결제 번호로 예약 줄을 남기고 상태 전이로 바꾼다",
      "detail": [
        "이 장에서는 재고 서비스가 결제 번호를 예약 번호로 `stock_reservation` 줄을 남기고, 잡음(`RESERVED`) → 확정(`CONFIRMED`) / 해제(`RELEASED`) 상태 전이로 재고를 바꾸기로 했습니다.",
        "해제가 예약보다 먼저 오면 상품 없는 해제 줄을 먼저 남기고(`claim`, `insert ignore`), 늦게 온 예약은 **409 `RESERVATION_RELEASED`**로 받지 않습니다. 같은 해제가 두 번 와도 이미 해제된 예약은 바꾸지 않습니다."
      ],
      "note": "비용: 표가 두 개 늘고 결제마다 예약 줄이 남습니다. 빈 해제 줄도 지우지 않고, 해제가 먼저 남은 결제 번호로는 다시 예약할 수 없습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "active",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "해제(예약보다 먼저)",
          "description": "해제 명령이 예약보다 먼저 재고 서비스에 도착한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "빈 해제 줄 claim",
          "description": "재고 서비스가 `claim`으로 상품 없는 해제 줄을 먼저 남기고 재고는 그대로 둔다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RELEASED",
                    "tone": "default"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 5 그대로",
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
          "to": "inv",
          "kind": "request",
          "label": "늦게 도착한 예약",
          "description": "결제 서버가 그만둔 예약 요청이 늦게 도착한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "inv",
          "to": "invdb",
          "kind": "request",
          "label": "잠그고 읽기",
          "description": "재고 서비스가 이미 있는 예약 줄을 잠그고 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "inv",
          "to": "server",
          "kind": "error",
          "label": "409 RESERVATION_RELEASED",
          "description": "이미 해제된 번호라 재고 서비스가 409 `RESERVATION_RELEASED`로 받지 않는다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "invdb",
          "to": "invdb",
          "kind": "control",
          "label": "RELEASED",
          "description": "재고는 처음 5 그대로 남는다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RELEASED",
                    "tone": "committed"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 5",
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
      "source": {"id": "quantityOnly", "lines": [[2, 2], [5, 5]], "caption": "해제가 예약보다 먼저 도착하자 늘리기가 먼저 반영돼 재고가 7(처음 5)이 됐고, 같은 해제가 두 번 와도 두 번 늘려 7이었습니다."},
      "title": "비교. 예약 기록 없이 수량만 줄이고 늘리면",
      "detail": [
        "수량만 비교는 예약 기록 없이 수량만 줄이고 늘립니다. **계약 21개 중 4개**가 실패했습니다. 해제가 예약보다 먼저 도착하자 늘리기가 먼저 반영돼 재고가 7(처음 5)이 됐고, 늦게 온 줄이기는 그 뒤에 반영됐습니다.",
        "같은 해제가 두 번 와도 두 번 늘려 7이었습니다. 확정 계약 2개는 예약 기록이 없어 0이었습니다."
      ],
      "note": "측정에서도 6번 중 4번 어긋난 재고가 +10이었습니다. 재고 서비스가 멈춘 동안 닫은 결제의 해제가, 돌아온 뒤 줄인 적 없는 재고를 늘렸습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "해제(예약보다 먼저)",
          "description": "해제가 예약보다 먼저 재고 서비스에 도착한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "늘리기",
          "description": "재고 서비스가 예약 기록 없이 수량을 늘려 재고가 7(처음 5)이 된다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 7",
                    "tone": "expired"
                  },
                  {
                    "id": "invdb-n",
                    "label": "처음보다 늘어남",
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
          "to": "inv",
          "kind": "request",
          "label": "늦게 도착한 줄이기",
          "description": "결제 서버가 그만둔 줄이기 요청이 그 뒤에 도착한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "줄이기",
          "description": "재고 서비스가 수량을 줄여 5가 되지만 어느 결제가 잡았는지는 남지 않는다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 5",
                    "tone": "warn"
                  },
                  {
                    "id": "invdb-n",
                    "label": "누가 잡았는지 모름",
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
      "source": {"id": "noResponse", "lines": [[8, 11]], "caption": "카드사에 승인을 요청하지 않고 결제를 승인 없이 닫은 뒤 예약 해제를 보내고, 고객에게는 504 `INVENTORY_NO_RESPONSE`로 답합니다."},
      "title": "결정 4. 예약 답이 없으면 결제를 닫고 해제를 보낸다",
      "detail": [
        "이 장에서는 재고 서비스의 답을 받지 못하면(시간 초과·연결 실패) 카드사에 승인을 요청하지 않고 결제를 승인 없이 닫은 뒤, 예약 해제를 보내기로 했습니다. 고객에게는 504 `INVENTORY_NO_RESPONSE`로 답합니다.",
        "재고 서비스가 실제로 잡았으면 해제가 돌려주고, 처리 중이면 같은 예약 줄을 기다렸다 돌려주고, 요청이 늦게 도착하면 먼저 남은 해제 줄에 막히고, 받지 못했으면 빈 해제 줄만 남습니다. **네 경우 모두 결과가 같습니다.**"
      ],
      "note": "비용: 재고 서비스가 실제로 재고를 잡았고 답만 늦었어도 결제는 승인 없이 실패로 끝나 고객은 504를 받습니다. 요청을 받지 못한 재고 서비스에도 빈 해제 줄이 남습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "server",
          "to": "inv",
          "kind": "request",
          "label": "예약",
          "description": "결제 서버가 재고 서비스에 예약을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "예약 줄 + 줄이기",
          "description": "재고 서비스가 예약 줄을 남기고 재고를 줄인다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RESERVED",
                    "tone": "new"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 3",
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
          "from": "inv",
          "to": "server",
          "kind": "error",
          "label": "1s 안에 답 없음",
          "description": "결제 서버가 읽기 시간 제한 1s 안에 답을 받지 못한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "승인 실패 + STOCK_RELEASE",
          "description": "결제 서버가 카드사에 승인을 요청하지 않고 결제를 승인 실패로 닫으며 `STOCK_RELEASE` 줄을 남긴다",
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
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 쿠폰·포인트를 돌려주고 504 `INVENTORY_NO_RESPONSE`로 답한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "STOCK_RELEASE",
          "description": "릴레이가 `STOCK_RELEASE`를 재고 명령 토픽에 보낸다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "해제",
          "description": "재고 서비스가 해제 명령을 받는다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "RELEASED",
          "description": "재고 서비스가 예약을 RELEASED로 바꿔 재고가 5로 돌아온다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RELEASED",
                    "tone": "committed"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 5",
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
      "source": {"id": "inquiring", "lines": [[6, 8]], "caption": "답이 없으면 `GET /reservations/{id}`로 물어 잡혀 있으면 승인까지 가고, 없으면 해제 없이 닫습니다."},
      "title": "비교. 답이 없으면 예약을 조회하거나, 실패로만 보면",
      "detail": [
        "조회로 확인하는 비교는 답이 없으면 `GET /reservations/{id}`로 물어 잡혀 있으면 승인까지 가고, 없으면 해제 없이 닫습니다. 예약을 처리하는 중에 물었을 때 아직 커밋되지 않은 예약이 보이지 않아 없다고 닫았고, 그 뒤 예약이 커밋돼 **재고 3**이었습니다. 21개 중 1개가 실패했습니다.",
        "실패로만 보는 비교는 해제를 보내지 않아 답만 늦음·처리 중·늦게 도착한 경우 모두 재고 3으로, 21개 중 3개가 실패했습니다. 측정에서는 6번 모두 어긋난 재고가 −10이었습니다."
      ],
      "note": "조회로 확인하면 재고 서비스가 늦을 때 응답 중앙값이 2040~2045ms였습니다. 예약 1s에 조회도 1s 시간 제한에 걸렸기 때문입니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "재고 5",
                "tone": "new"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "server",
          "to": "inv",
          "kind": "request",
          "label": "예약",
          "description": "결제 서버가 재고 서비스에 예약을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "invdb",
          "to": "invdb",
          "kind": "control",
          "label": "처리 중",
          "description": "재고 줄이기가 트리거로 1초 붙잡혀 예약이 아직 커밋되지 않는다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "처리 중",
                    "tone": "warn"
                  },
                  {
                    "id": "invdb-n",
                    "label": "커밋 전(1초 붙잡힘)",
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
          "from": "inv",
          "to": "server",
          "kind": "error",
          "label": "시간 초과",
          "description": "결제 서버의 예약 요청이 시간 제한에 걸린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "inv",
          "kind": "request",
          "label": "GET /reservations/{id}",
          "description": "조회로 확인하는 비교가 `GET /reservations/{id}`로 예약을 묻는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "inv",
          "to": "server",
          "kind": "response",
          "label": "없음",
          "description": "커밋되지 않은 예약이 보이지 않아 재고 서비스가 없다고 답한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "해제 없이 닫음",
          "description": "결제 서버가 해제 없이 결제를 승인 실패로 닫는다",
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
          "id": "e7",
          "time": "7",
          "from": "invdb",
          "to": "invdb",
          "kind": "control",
          "label": "재고 3",
          "description": "그 뒤 예약이 커밋돼 재고는 3으로 남는다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 3",
                    "tone": "expired"
                  },
                  {
                    "id": "invdb-n",
                    "label": "그 뒤 예약이 커밋됨",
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
      "source": {"id": "commands", "lines": [[3, 3], [7, 7]], "caption": "예약 확정과 해제를 결제 상태를 바꾼 그 트랜잭션에서 9장 `payment_outbox`에 남겨, 재고 서비스가 멈춰 있어도 명령을 잃지 않습니다."},
      "title": "결정 5. 확정·해제는 상태를 바꾼 트랜잭션에서 payment_outbox에 남긴다",
      "detail": [
        "이 장에서는 예약 확정과 해제를 결제 상태를 바꾼 그 트랜잭션에서 9장 `payment_outbox`에 남기고, 9장 릴레이가 결제 번호를 키로 재고 명령 토픽(`stock-reservation-commands`)에 보내기로 했습니다.",
        "상태가 커밋되면 명령도 반드시 남아, 재고 서비스가 멈춰 있어도 명령을 잃지 않습니다. 재고 서비스가 돌아오면 **읽던 자리부터** 읽어 해제합니다. 결과 모름 결제는 보정이 결과를 정할 때까지 명령을 남기지 않습니다."
      ],
      "note": "비용: 재고가 바로 돌아오지 않습니다. 원복 시간은 중앙값 302~626ms, p95 1321~1553ms였습니다. 같은 명령이 두 번 갈 수 있고, 일반적인 중복 가리기와 재시도는 11장에서 다룹니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": [
              {
                "id": "inv-b",
                "label": "멈춤",
                "tone": "expired"
              }
            ]
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "RESERVED",
                "tone": "new"
              },
              {
                "id": "invdb-n",
                "label": "재고 3",
                "tone": "default"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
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
          "description": "재고 서비스가 멈춘 동안 결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "거절",
          "description": "Mock PG가 승인을 거절한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "승인 실패 + STOCK_RELEASE",
          "description": "결제 서버가 같은 트랜잭션에서 결제를 승인 실패로 바꾸고 `STOCK_RELEASE` 줄을 남긴다",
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
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "STOCK_RELEASE",
          "description": "릴레이가 해제 명령을 보내고, 재고 서비스가 멈춘 동안 명령은 토픽에 남아 있다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "명령이 남아 있음",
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
          "from": "inv",
          "to": "inv",
          "kind": "control",
          "label": "돌아옴",
          "description": "재고 서비스가 돌아온다",
          "apply": {
            "nodes": {
              "inv": {
                "items": [
                  {
                    "id": "inv-b",
                    "label": "돌아옴",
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
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "읽던 자리부터",
          "description": "재고 서비스가 읽던 자리부터 남은 해제 명령을 읽는다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e7",
          "time": "7",
          "from": "inv",
          "to": "invdb",
          "kind": "data",
          "label": "RELEASED",
          "description": "재고 서비스가 예약을 RELEASED로 바꿔 재고가 5로 돌아온다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "RELEASED",
                    "tone": "committed"
                  },
                  {
                    "id": "invdb-n",
                    "label": "재고 5",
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
      "source": {"id": "httpResult", "lines": [[2, 2]], "caption": "재고 서비스가 멈춘 동안 승인이 거절된 결제의 해제가 사라져, 돌아온 뒤에도 재고가 3(처음 5)이었습니다."},
      "title": "비교. 상태를 바꾼 자리에서 바로 HTTP로 보내면",
      "detail": [
        "그 자리에서 HTTP로 보내는 비교는 상태를 바꾼 트랜잭션 안에서 재고 서비스에 바로 확정·해제를 보내고, 실패하면 로그만 남깁니다. **계약 21개 중 1개**가 실패했습니다.",
        "재고 서비스가 멈춘 동안 승인이 거절된 결제의 해제가 사라져, 돌아온 뒤에도 재고가 3(처음 5)이었습니다. 측정에서도 6번 모두 어긋난 재고가 −5였습니다."
      ],
      "note": "결제 줄을 잠근 채 재고 서비스의 답을 기다려서, 재고 서비스가 늦을 때 응답 중앙값이 2042~2045ms였습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": [
              {
                "id": "inv-b",
                "label": "멈춤",
                "tone": "expired"
              }
            ]
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "RESERVED",
                "tone": "new"
              },
              {
                "id": "invdb-n",
                "label": "재고 3",
                "tone": "default"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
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
          "description": "재고 서비스가 멈춘 동안 결제 서버가 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "거절",
          "description": "Mock PG가 승인을 거절한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "inv",
          "kind": "error",
          "label": "해제 HTTP",
          "description": "결제 서버가 상태를 바꾼 트랜잭션 안에서 해제를 HTTP로 바로 보내다 실패한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "APPROVAL_FAILED",
          "description": "결제 서버는 로그만 남기고 결제를 APPROVAL_FAILED로 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_FAILED",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "로그만 남김",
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
          "from": "inv",
          "to": "inv",
          "kind": "control",
          "label": "돌아옴",
          "description": "재고 서비스가 돌아와도 해제가 사라져 재고는 3으로 남는다",
          "apply": {
            "nodes": {
              "inv": {
                "items": [
                  {
                    "id": "inv-b",
                    "label": "돌아옴",
                    "tone": "committed"
                  }
                ]
              },
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "재고 3",
                    "tone": "expired"
                  },
                  {
                    "id": "invdb-n",
                    "label": "해제가 사라짐",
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
      "source": {"id": "result", "lines": [[1, 1]], "caption": "전체 테스트 **713개가 모두 통과**했고, 출발 코드에서 실패하던 8개도 모두 통과했습니다."},
      "title": "계약 21개와 측정으로 잰 결과",
      "detail": [
        "10장 완성 코드에서 전체 테스트 **713개가 모두 통과**했고, 출발 코드에서 실패하던 8개(10장 7, 8장 1)도 모두 통과했습니다. 10장 계약 21개를 운영과 코레오그래피 비교로 돌려 42개가 늘었습니다.",
        "측정(재고 20개 상품에 30건)에서 운영은 6번 모두 어긋난 재고가 0이었고, 맞춰진 때는 352~716ms였습니다. 실패 수는 승인 먼저 7, 수량만 4, 실패로만 3, 조회로 확인 1, 그 자리 HTTP 1, 코레오그래피 0이었습니다."
      ],
      "note": "응답 중앙값은 보통 18~21ms, 재고 서비스가 늦을 때 1027~1038ms, 멈췄을 때 13~16ms였습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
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
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "invdb": {
            "status": "idle",
            "items": [
              {
                "id": "invdb-b",
                "label": "CONFIRMED",
                "tone": "committed"
              }
            ]
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "server",
          "to": "inv",
          "kind": "request",
          "label": "예약",
          "description": "결제 서버가 카드사 승인 전에 재고를 예약한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "예약이 잡힌 결제만 Mock PG에 승인을 요청한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "상태 + 재고 명령",
          "description": "결제 서버가 상태 전이와 재고 명령을 같은 트랜잭션에서 `payment_outbox`에 남긴다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "릴레이",
          "description": "9장 릴레이가 결제 번호를 키로 재고 명령을 보낸다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "확정 또는 해제",
          "description": "재고 서비스가 확정 또는 해제해 측정 6번 모두 어긋난 재고가 0이다",
          "apply": {
            "nodes": {
              "invdb": {
                "items": [
                  {
                    "id": "invdb-b",
                    "label": "어긋남 0",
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
      "source": {"id": "timeouts", "lines": [[7, 7]], "caption": "재고 서비스가 느리면 결제도 읽기 시간 제한(1s)만큼 느려지고, 멈추면 결제를 받지 못합니다."},
      "title": "아직 풀지 못한 것",
      "detail": [
        "재고 서비스가 느리면 결제도 읽기 시간 제한(1s)만큼 느려지고, 멈추면 결제를 받지 못합니다. 답이 늦었을 뿐 실제로 잡았어도 결제는 승인 없이 실패로 끝납니다. 예약 만료(TTL)도 없습니다.",
        "받는 쪽의 일반적인 중복 가리기·재시도·실패 모음이 없어, 처리에 실패한 명령은 Spring Kafka 기본 처리 그대로입니다. **11장에서 다룹니다.**"
      ],
      "note": "결정 2는 계약과 측정으로 갈리지 않았습니다. 시간 제한 근거는 같은 머신의 루프백에서 잰 값이고, `insert ignore`가 남기는 중인 트랜잭션을 기다린다는 것도 문서로 확인하지 못했습니다.",
      "enter": {
        "nodes": {
          "client": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "server": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": [
              {
                "id": "inv-b",
                "label": "같은 명령이 또 오면?",
                "tone": "warn"
              },
              {
                "id": "inv-n",
                "label": "11장에서 다룸",
                "tone": "default"
              }
            ]
          },
          "invdb": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "kafka-inv": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "db",
          "to": "kafka",
          "kind": "message",
          "label": "적어도 한 번",
          "description": "릴레이가 적어도 한 번 보내 같은 명령이 두 번 갈 수 있다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "같은 명령 두 번",
          "description": "재고 서비스가 같은 명령을 두 번 받는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "inv",
          "to": "inv",
          "kind": "control",
          "label": "상태 전이로만 흡수",
          "description": "재고 서비스는 예약 상태 전이로만 한 번 반영하고, 일반 중복 가리기는 11장에서 다룬다",
          "apply": {
            "nodes": {
              "inv": {
                "items": [
                  {
                    "id": "inv-b",
                    "label": "상태 전이로만 흡수",
                    "tone": "warn"
                  },
                  {
                    "id": "inv-n",
                    "label": "11장에서 다룸",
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
      "8장 방식을 HTTP 호출로 바꾼 출발 코드에서는 10장 계약 21개 중 7개가 실패했습니다. 답이 늦으면 재고는 줄었는데 결제는 준비 상태로 남았고, 늦게 도착한 요청이 재고를 줄였고, 재고 서비스가 멈춘 동안의 돌려주기가 사라졌습니다.",
      "재고는 인증을 커밋한 뒤 카드사 승인 전에 동기 HTTP로 예약합니다(연결 300ms·읽기 1s). 승인 먼저는 재고가 모자란 주문도 카드사에서 승인된 뒤 취소됐습니다.",
      "결제 서버가 결제 상태에 따라 예약 확정 또는 해제를 정해 보냅니다. 코레오그래피도 계약 21개를 모두 통과해 계약으로는 갈리지 않았습니다.",
      "재고 서비스는 결제 번호로 예약 줄을 남기고 잡음 → 확정 / 해제로 바꿉니다. 수량만 바꾸면 해제가 먼저 오거나 두 번 올 때 재고가 7(처음 5)로 늘었습니다.",
      "예약 답을 받지 못하면 카드사에 승인을 요청하지 않고 결제를 닫은 뒤 해제를 보냅니다. 조회로 확인하면 아직 커밋되지 않은 예약을 보지 못했습니다.",
      "확정·해제는 상태 전이 트랜잭션에서 `payment_outbox`에 남기고 9장 릴레이가 결제 번호 키로 보냅니다. 운영은 6번 모두 어긋난 재고가 0이었습니다."
    ],
    "commands": [
      "payment.inventory.base-url=http://localhost:8091",
      "payment.inventory.connect-timeout=300ms",
      "payment.inventory.read-timeout=1s"
    ]
  }
}

export default lesson
