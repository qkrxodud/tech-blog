// 11장 컨슈머 멱등성·재시도·DLQ — 사실은 content/payment-consumer-idempotency/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-consumer-idempotency",
  "category": "payment",
  "order": 11,
  "title": "컨슈머 멱등성·재시도·DLQ",
  "subtitle": "메시지를 받는 주문 서비스·재고 서비스에서 같은 메시지와 늦게 온 옛 메시지를 가리고, 실패한 메시지를 다시 시도해 실패 모음(DLT)에 모읍니다.",
  "section": "3부 서비스를 분리하면",
  "nodes": [
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 95,
      "y": 321,
      "sublabel": "payment_outbox"
    },
    {
      "id": "kafka",
      "label": "Kafka",
      "kind": "broker",
      "x": 340,
      "y": 321,
      "sublabel": "원래 토픽"
    },
    {
      "id": "order",
      "label": "주문 서비스",
      "kind": "service",
      "x": 600,
      "y": 193,
      "sublabel": "결제 결과 소비자"
    },
    {
      "id": "inv",
      "label": "재고 서비스",
      "kind": "service",
      "x": 600,
      "y": 450,
      "sublabel": "재고 명령 소비자"
    },
    {
      "id": "odb",
      "label": "주문 DB",
      "kind": "db",
      "x": 860,
      "y": 129,
      "sublabel": "주문·받은 기록"
    },
    {
      "id": "dlt",
      "label": "실패 모음",
      "kind": "broker",
      "x": 860,
      "y": 321,
      "sublabel": "<토픽>.DLT"
    },
    {
      "id": "idb",
      "label": "재고 DB",
      "kind": "db",
      "x": 860,
      "y": 504,
      "sublabel": "예약"
    }
  ],
  "edges": [
    {
      "id": "server-kafka",
      "from": "server",
      "to": "kafka"
    },
    {
      "id": "kafka-order",
      "from": "kafka",
      "to": "order"
    },
    {
      "id": "kafka-inv",
      "from": "kafka",
      "to": "inv"
    },
    {
      "id": "order-odb",
      "from": "order",
      "to": "odb"
    },
    {
      "id": "inv-idb",
      "from": "inv",
      "to": "idb"
    },
    {
      "id": "order-dlt",
      "from": "order",
      "to": "dlt"
    },
    {
      "id": "inv-dlt",
      "from": "inv",
      "to": "dlt"
    },
    {
      "id": "dlt-kafka",
      "from": "dlt",
      "to": "kafka"
    }
  ],
  "intro": {
    "problem": "결제 서버가 결제 결과를 적어도 한 번 보내면 받는 쪽은 같은 메시지를 두 번 반영하고, 늦게 온 옛 승인이 취소된 주문을 결제 완료로 되돌립니다. 처리할 수 없는 메시지는 로그만 남고 사라지고, 일시 장애 동안 온 메시지도 잃습니다.",
    "why": [
      "받는 쪽은 처리한 `payment_outbox` 번호를 상태 변경과 같은 트랜잭션에서 고유 키가 있는 표에 `insert ignore`로 남겨, 같은 메시지를 한 번만 반영합니다. 주문·예약마다 마지막으로 반영한 번호를 쥐고, 그보다 크지 않은 옛 메시지는 반영하지 않습니다.",
      "일시 오류는 같은 자리에서 1·2·4·8초 다시 시도해 같은 결제의 순서를 지키고, 영구 오류는 다시 시도하지 않습니다. 다시 시도를 다 쓴 메시지와 영구 오류는 `<토픽>.DLT`에 원인 머리와 함께 모으고, 운영자가 원래 토픽으로 다시 넣습니다."
    ],
    "goals": [
      "같은 결과가 다시 와도 `insert ignore`가 0줄이라 바뀌지 않는 모습",
      "번호가 작은 옛 승인을 마지막 번호로 거르는 과정",
      "일시 오류를 같은 자리에서 다시 시도해 순서를 지키는 모습",
      "다시 시도 토픽에서 순서가 바뀌는 비교",
      "실패 모음에 모으고 원래 토픽에 다시 넣는 흐름"
    ]
  },
  "sources": [
    {
      "id": "applyStart",
      "title": "OrderPaymentService — 출발 코드의 결제 결과 반영",
      "lang": "java",
      "code": "// order-service/src/main/java/com/example/order/application/order/OrderPaymentService.java (ch11-start)\n@Transactional\npublic void apply(PaymentEventCommand command) {\n    Instant now = clock.instant();\n    receivedPaymentEventRepository.save(ReceivedPaymentEvent.of(command.eventId(), command.orderId(),\n            command.paymentStatus(), command.occurredAt(), command.partition(), command.offset(), now));\n    PaymentOutcome outcome = PaymentOutcome.valueOf(command.paymentStatus());\n    orderRepository.findByOrderId(command.orderId())\n            .ifPresentOrElse(order -> order.follow(outcome, now),\n                    () -> orderRepository.save(Order.paidWith(command.orderId(), outcome, now)));\n}"
    },
    {
      "id": "contract",
      "title": "PaymentEventConsumerContract — 다시 읽기·옛 승인 계약",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/PaymentEventConsumerContract.java\n@Test\n@DisplayName(\"같은 결제 결과를 다시 읽어도 주문은 다시 바뀌지 않는다\")\nvoid rereadResultDoesNotChangeOrderAgain() {\n    Event approved = Event.approved(newPayment());\n    send(approved);\n    awaitStatus(approved.orderId(), \"PAID\");\n    Instant firstChange = orderServer.updatedAtOf(approved.orderId());\n\n    send(approved);\n    orderServer.awaitCaughtUp(ARRIVAL);\n\n    assertThat(orderServer.updatedAtOf(approved.orderId())).isEqualTo(firstChange);\n}\n\n@Test\n@DisplayName(\"취소 뒤에 그보다 먼저 만든 승인이 늦게 와도 주문은 취소 상태로 남는다\")\nvoid lateOlderApprovalDoesNotRevertCanceledOrder() {\n    Event approved = Event.approved(newPayment());\n    Event canceled = approved.next(\"APPROVAL_CANCELED\", Duration.ofMillis(200));\n\n    send(canceled);\n    awaitStatus(approved.orderId(), \"CANCELED\");\n    send(approved);\n    orderServer.awaitCaughtUp(ARRIVAL);\n\n    assertThat(orderServer.statusOf(approved.orderId())).isEqualTo(\"CANCELED\");\n}"
    },
    {
      "id": "startResult",
      "title": "출발 코드의 테스트 결과",
      "lang": "text",
      "code": "# 태그 ch11-start 의 코드(운영 코드는 10장 그대로)에서 ./gradlew clean test — 전체 tests=737 failures=18 errors=0 time=1076.124s\n## 결제 결과 받기(주문 서비스) — 운영 구현\nFAIL 모르는 결제 상태가 실린 결과는 실패 모음에 남는다 (30.3s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 실패 모음에서 다시 넣은 결과는 아직 반영되지 않았으면 반영된다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 주문 서비스의 저장소가 잠시 쓰기를 거부한 동안 온 결과도 저장소가 돌아오면 반영된다 (36.1s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Condition with Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract was not fulfilled within 30 seconds.\nFAIL 취소 뒤에 그보다 먼저 만든 승인이 늦게 와도 주문은 취소 상태로 남는다 (0.18s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: \"CANCELED\" but was: \"PAID\"\nFAIL 처리할 수 없는 결과가 있어도 같은 자리의 뒤 결과는 첫 다시 시도 간격 안에 반영된다 (4.63s) | java.lang.AssertionError: java.lang.AssertionError: Expecting actual: 4.600917125S to be less than: 2S \nFAIL 읽을 수 없는 결과는 실패 모음에 남는다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 다시 시도를 다 쓴 결과는 실패 모음에 그 원인과 함께 남는다 (30.1s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 같은 주문의 결과는 앞 결과를 다시 시도하는 동안에도 보낸 순서대로 받는다 (36.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Condition with Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract was not fulfilled within 30 seconds.\nPASS 결제 서버 시계가 서로 달라 새 결과의 만든 시각이 앞선 결과보다 이르게 찍혀도 새 결과가 반영된다 (0.165s)\nFAIL 같은 결제 결과를 다시 읽어도 주문은 다시 바뀌지 않는다 (0.173s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 2026-11-21T04:54:55.521497Z but was: 2026-11-21T04:54:55.571885Z\nFAIL 실패 모음에서 다시 넣은 결과는 그사이 더 새 결과가 반영됐으면 무시된다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 결제 서버가 같은 결제 결과를 다시 보내도 주문 서비스는 받은 결과를 한 번만 남긴다 (0.322s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 1 but was: 2\n## 재고 명령 받기(재고 서비스) — 운영 구현\nFAIL 모르는 재고 명령은 실패 모음에 남는다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 실패 모음에서 다시 넣은 명령은 아직 반영되지 않았으면 반영된다 (30.3s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nPASS 같은 해제를 다시 읽어도 재고는 한 번만 돌아온다 (0.217s)\nFAIL 모르는 재고 명령은 예약을 바꾸지 않는다 (0.195s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: \"RESERVED\" but was: \"RELEASED\"\nFAIL 읽을 수 없는 재고 명령은 실패 모음에 남는다 (30.1s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 실패 모음에서 다시 넣은 명령은 그사이 더 새 명령이 반영됐으면 무시된다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 다시 시도를 다 쓴 명령은 실패 모음에 그 원인과 함께 남는다 (30.3s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 재고 서비스의 저장소가 잠시 쓰기를 거부한 동안 온 명령도 저장소가 돌아오면 반영된다 (36.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Condition with Lambda expression in com.example.payment.application.payment.StockCommandConsumerContract was not fulfilled within 30 seconds.\nPASS 같은 예약의 확정을 다시 시도하는 동안 해제가 와도 예약은 해제로 끝나고 재고는 돌아온다 (6.24s)\nPASS 처리할 수 없는 명령이 있어도 같은 자리의 뒤 명령은 첫 다시 시도 간격 안에 반영된다 (0.159s)\nPASS 해제 뒤에 그보다 먼저 만든 확정이 늦게 와도 예약은 해제 상태로 남는다 (0.185s)\nPASS 같은 확정을 다시 읽어도 예약이 잡은 재고는 한 번만 줄어 있다 (0.204s)"
    },
    {
      "id": "apply",
      "title": "OrderPaymentService — 남겨졌을 때만 주문을 바꾸는 apply",
      "lang": "java",
      "code": "// order-service/src/main/java/com/example/order/application/order/OrderPaymentService.java\n@Transactional\npublic void apply(PaymentEventCommand command) {\n    Instant now = clock.instant();\n    // 11장 결정 3: 영구 오류(모르는 상태, 빠진 값)는 기록을 남기기 전에 알린다 — 다시 시도하지 않는다\n    PaymentOutcome outcome = PaymentOutcome.from(command.paymentStatus(), command.eventId());\n    long eventNumber = command.eventNumber();\n    command.requireComplete();\n    if (receivedPaymentEventRepository.claim(ReceivedPaymentEvent.of(command.eventId(), command.orderId(),\n            command.paymentStatus(), command.occurredAt(), command.partition(), command.offset(), now))) {\n        follow(command.orderId(), outcome, eventNumber, now);\n    }\n}"
    },
    {
      "id": "cmp1",
      "title": "결정 1 비교의 테스트 결과",
      "lang": "text",
      "code": "## 결제 결과 받기(주문 서비스) — 비교(결정 1): 가리지 않음\nFAIL 결제 서버가 같은 결제 결과를 다시 보내도 주문 서비스는 받은 결과를 한 번만 남긴다 (0.552s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 1 but was: 2\n## 결제 결과 받기(주문 서비스) — 비교(결정 1): 상태 전이 규칙만으로 흡수\nFAIL 결제 서버가 같은 결제 결과를 다시 보내도 주문 서비스는 받은 결과를 한 번만 남긴다 (0.254s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: 1 but was: 2"
    },
    {
      "id": "followNewer",
      "title": "OrderPaymentService — 잠그고 읽어 번호 비교",
      "lang": "java",
      "code": "// order-service/src/main/java/com/example/order/application/order/OrderPaymentService.java\nprivate void follow(String orderId, PaymentOutcome outcome, long eventId, Instant now) {\n    orderRepository.findByOrderIdForUpdate(orderId)\n            .ifPresentOrElse(order -> followIfNewer(order, outcome, eventId, now),\n                    () -> orderRepository.save(Order.paidWith(orderId, outcome, eventId, now)));\n}\n\nprivate static void followIfNewer(Order order, PaymentOutcome outcome, long eventId, Instant now) {\n    if (order.isAfterLastApplied(eventId)) {\n        order.follow(outcome, eventId, now);\n    }\n}"
    },
    {
      "id": "cmp2",
      "title": "결정 2 비교의 테스트 결과",
      "lang": "text",
      "code": "## 결제 결과 받기(주문 서비스) — 비교(결정 2): 옛 결과를 거르지 않음\nFAIL 취소 뒤에 그보다 먼저 만든 승인이 늦게 와도 주문은 취소 상태로 남는다 (0.174s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: \"CANCELED\" but was: \"PAID\"\nFAIL 실패 모음에서 다시 넣은 결과는 그사이 더 새 결과가 반영됐으면 무시된다 (16.6s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: \"CANCELED\" but was: \"PAID\"\n## 결제 결과 받기(주문 서비스) — 비교(결정 2): 만든 시각으로 비교\nFAIL 결제 서버 시계가 서로 달라 새 결과의 만든 시각이 앞선 결과보다 이르게 찍혀도 새 결과가 반영된다 (0.159s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: expected: \"CANCELED\" but was: \"PAID\""
    },
    {
      "id": "dlt",
      "title": "KafkaConsumerConfig — 실패 모음과 다시 시도 처리",
      "lang": "java",
      "code": "// order-service/src/main/java/com/example/order/infrastructure/kafka/KafkaConsumerConfig.java\n@Bean\nDefaultErrorHandler paymentEventErrorHandler(RetryProperties retryProperties, DeadLetterProperties deadLetterProperties,\n                                             KafkaTemplate<String, String> kafkaTemplate) {\n    DeadLetterPublishingRecoverer recoverer = new DeadLetterPublishingRecoverer(kafkaTemplate,\n            (record, failure) -> new TopicPartition(deadLetterProperties.getTopic(), record.partition()));\n    DefaultErrorHandler handler = new DefaultErrorHandler(recoverer, backOff(retryProperties));\n    handler.addNotRetryableExceptions(JacksonException.class, UnknownPaymentStatusException.class,\n            InvalidPaymentEventException.class);\n    return handler;\n}"
    },
    {
      "id": "retry",
      "title": "order-service.properties — 다시 시도 1·2·4·8초",
      "lang": "properties",
      "code": "# order-service/src/main/resources/order-service.properties\n# 11장 결정 3: 일시 오류(DB 가 쓰기를 거부함 등)는 같은 자리에서 1·2·4·8초 뒤에 다시 시도한다(4번, 기다림 합 15초).\n# 근거: 이 머신에서 MySQL 8.4 컨테이너를 다시 띄워 쿼리를 받기까지 2.6~3.0초(5번, docs/ch11/04) — 15초는 그 5배다(5배 여유는 가정).\n# 한 번 기다리는 가장 긴 시간(8초)은 소비자가 그룹에서 빠지는 max.poll.interval.ms(기본 5분)보다 훨씬 짧다.\n# 비용: 다시 시도를 다 쓸 때까지 같은 파티션의 뒤 이벤트가 기다린다(docs/ch11/04 의 막는 시간)\norder.retry.initial-interval=1s\norder.retry.multiplier=2\norder.retry.max-interval=8s\norder.retry.max-retries=4"
    },
    {
      "id": "cmp3",
      "title": "결정 3 비교(다시 시도 토픽)의 테스트 결과",
      "lang": "text",
      "code": "## 결제 결과 받기(주문 서비스) — 비교(결정 3): 다시 시도 토픽(non-blocking)\nFAIL 다시 시도를 다 쓴 결과는 실패 모음에 그 원인과 함께 남는다 (15.4s) | java.lang.AssertionError: java.lang.AssertionError: Expecting not blank but was: \"\"\nFAIL 같은 주문의 결과는 앞 결과를 다시 시도하는 동안에도 보낸 순서대로 받는다 (6.27s) | org.opentest4j.AssertionFailedError: org.opentest4j.AssertionFailedError: Expecting actual: [\"APPROVAL_CANCELED\", \"APPROVED\"] to contain exactly (and in same order): [\"APPROVED\", \"APPROVAL_CANCELED\"] but there were differences at these indexes: - element at index 0: expected \"APPROVED\" but was \"APPR\n## 재고 명령 받기(재고 서비스) — 비교(결정 3): 다시 시도 토픽(non-blocking)\nFAIL 다시 시도를 다 쓴 명령은 실패 모음에 그 원인과 함께 남는다 (15.5s) | java.lang.AssertionError: java.lang.AssertionError: Expecting not blank but was: \"\""
    },
    {
      "id": "cmp4",
      "title": "결정 4 비교(DB 실패 표)의 테스트 결과",
      "lang": "text",
      "code": "## 결제 결과 받기(주문 서비스) — 비교(결정 4): 다시 시도를 다 쓰면 받는 쪽 저장소의 실패 표에 남김\nFAIL 실패 모음에서 다시 넣은 결과는 아직 반영되지 않았으면 반영된다 (30.1s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 다시 시도를 다 쓴 결과는 실패 모음에 그 원인과 함께 남는다 (30.2s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds.\nFAIL 실패 모음에서 다시 넣은 결과는 그사이 더 새 결과가 반영됐으면 무시된다 (30.1s) | org.awaitility.core.ConditionTimeoutException: org.awaitility.core.ConditionTimeoutException: Lambda expression in com.example.payment.application.payment.PaymentEventConsumerContract expected the predicate to return <true> but it returned <false> for input of <Optional.empty> within 30 seconds."
    },
    {
      "id": "result",
      "title": "11장 완성 코드의 테스트 결과",
      "lang": "text",
      "code": "# 11장 마무리 코드(570f3f5 — 태그 ch11 과 코드가 같다)에서 ./gradlew clean check — tests=761 failures=0 errors=0 time=895.610s, BUILD SUCCESSFUL in 15m 10s (2026-11-22)\n# 커버리지(JaCoCo, 결제 서버 — PaymentChallengeApplication 제외, 기준 90%): INSTRUCTION 4884/5024 97.2%, BRANCH 287/303 94.7%, LINE 1082/1118 96.8%, COMPLEXITY 510/536 95.1%, METHOD 371/382 97.1%, CLASS 109/111 98.2%\n# 주문 서비스·재고 서비스 모듈에는 커버리지 검사를 걸지 않았다(mock-pg 와 같다) — 11장 소비자 코드는 결제 서버 시험(11장 계약)이 같은 JVM 에서 돌리지만 이 수치에 들어 있지 않다.\n## 결제 결과 받기(주문 서비스) — 운영 구현\nPASS 모르는 결제 상태가 실린 결과는 실패 모음에 남는다 (1.33s)\nPASS 실패 모음에서 다시 넣은 결과는 아직 반영되지 않았으면 반영된다 (16.4s)\nPASS 주문 서비스의 저장소가 잠시 쓰기를 거부한 동안 온 결과도 저장소가 돌아오면 반영된다 (6.16s)\nPASS 취소 뒤에 그보다 먼저 만든 승인이 늦게 와도 주문은 취소 상태로 남는다 (0.144s)\nPASS 처리할 수 없는 결과가 있어도 같은 자리의 뒤 결과는 첫 다시 시도 간격 안에 반영된다 (0.073s)\nPASS 읽을 수 없는 결과는 실패 모음에 남는다 (1.32s)\nPASS 다시 시도를 다 쓴 결과는 실패 모음에 그 원인과 함께 남는다 (15.6s)\nPASS 같은 주문의 결과는 앞 결과를 다시 시도하는 동안에도 보낸 순서대로 받는다 (6.3s)\nPASS 결제 서버 시계가 서로 달라 새 결과의 만든 시각이 앞선 결과보다 이르게 찍혀도 새 결과가 반영된다 (0.208s)\nPASS 같은 결제 결과를 다시 읽어도 주문은 다시 바뀌지 않는다 (0.177s)\nPASS 실패 모음에서 다시 넣은 결과는 그사이 더 새 결과가 반영됐으면 무시된다 (16.6s)\nPASS 결제 서버가 같은 결제 결과를 다시 보내도 주문 서비스는 받은 결과를 한 번만 남긴다 (0.285s)\n## 재고 명령 받기(재고 서비스) — 운영 구현\nPASS 모르는 재고 명령은 실패 모음에 남는다 (1.36s)\nPASS 실패 모음에서 다시 넣은 명령은 아직 반영되지 않았으면 반영된다 (16s)\nPASS 같은 해제를 다시 읽어도 재고는 한 번만 돌아온다 (0.218s)\nPASS 모르는 재고 명령은 예약을 바꾸지 않는다 (0.656s)\nPASS 읽을 수 없는 재고 명령은 실패 모음에 남는다 (1.37s)\nPASS 실패 모음에서 다시 넣은 명령은 그사이 더 새 명령이 반영됐으면 무시된다 (16.5s)\nPASS 다시 시도를 다 쓴 명령은 실패 모음에 그 원인과 함께 남는다 (15.6s)\nPASS 재고 서비스의 저장소가 잠시 쓰기를 거부한 동안 온 명령도 저장소가 돌아오면 반영된다 (6.37s)\nPASS 같은 예약의 확정을 다시 시도하는 동안 해제가 와도 예약은 해제로 끝나고 재고는 돌아온다 (6.26s)\nPASS 처리할 수 없는 명령이 있어도 같은 자리의 뒤 명령은 첫 다시 시도 간격 안에 반영된다 (0.131s)\nPASS 해제 뒤에 그보다 먼저 만든 확정이 늦게 와도 예약은 해제 상태로 남는다 (0.22s)\nPASS 같은 확정을 다시 읽어도 예약이 잡은 재고는 한 번만 줄어 있다 (0.234s)"
    },
    {
      "id": "measure",
      "title": "저장소 장애 측정 결과",
      "lang": "text",
      "code": "## 두 번째 실행(후속 작업)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 10초 | #1 | 보냄 20 | 반영 17 | 실패 모음 0 | 잃음 3 | 반영 지연 ms 중앙 4557·p95 8529·최대 8529 (17건)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 10초 | #2 | 보냄 20 | 반영 17 | 실패 모음 0 | 잃음 3 | 반영 지연 ms 중앙 5077·p95 9030·최대 9030 (17건)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 10초 | #3 | 보냄 20 | 반영 17 | 실패 모음 0 | 잃음 3 | 반영 지연 ms 중앙 4573·p95 8522·최대 8522 (17건)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 30초 | #1 | 보냄 60 | 반영 49 | 실패 모음 0 | 잃음 11 | 반영 지연 ms 중앙 13113·p95 23587·최대 24561 (49건)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 30초 | #2 | 보냄 60 | 반영 49 | 실패 모음 0 | 잃음 11 | 반영 지연 ms 중앙 12643·p95 23531·최대 25032 (49건)\n결정 3 비교 — Spring Kafka 기본 처리 | 가. 장애 30초 | #3 | 보냄 60 | 반영 49 | 실패 모음 0 | 잃음 11 | 반영 지연 ms 중앙 12630·p95 24071·최대 25031 (49건)\n결정 3 비교 — Spring Kafka 기본 처리 | 나. 막는 시간 | #1 | 일시 오류 뒤 4599ms / 영구 오류 뒤 4572ms\n결정 3 비교 — Spring Kafka 기본 처리 | 나. 막는 시간 | #2 | 일시 오류 뒤 4576ms / 영구 오류 뒤 4605ms\n결정 3 비교 — Spring Kafka 기본 처리 | 나. 막는 시간 | #3 | 일시 오류 뒤 4572ms / 영구 오류 뒤 4594ms\n결정 4 비교 — DB 실패 표 | 가. 장애 10초 | #1 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10723·p95 15203·최대 15226 (20건)\n결정 4 비교 — DB 실패 표 | 가. 장애 10초 | #2 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10744·p95 15221·최대 15233 (20건)\n결정 4 비교 — DB 실패 표 | 가. 장애 10초 | #3 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 11270·p95 15214·최대 15250 (20건)\n결정 4 비교 — DB 실패 표 | 가. 장애 30초 | #1 | 보냄 60 | 반영 60 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 16841·p95 30036·최대 31010 (60건)\n결정 4 비교 — DB 실패 표 | 가. 장애 30초 | #2 | 보냄 60 | 반영 60 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 16329·p95 29263·최대 30760 (60건)\n결정 4 비교 — DB 실패 표 | 가. 장애 30초 | #3 | 보냄 60 | 반영 60 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 16568·p95 30018·최대 31012 (60건)\n결정 4 비교 — DB 실패 표 | 나. 막는 시간 | #1 | 일시 오류 뒤 15708ms / 영구 오류 뒤 45ms\n결정 4 비교 — DB 실패 표 | 나. 막는 시간 | #2 | 일시 오류 뒤 15794ms / 영구 오류 뒤 45ms\n결정 4 비교 — DB 실패 표 | 나. 막는 시간 | #3 | 일시 오류 뒤 15775ms / 영구 오류 뒤 52ms\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 10초 | #1 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10290·p95 15234·최대 15247 (20건)\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 10초 | #2 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10301·p95 15249·최대 15259 (20건)\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 10초 | #3 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10778·p95 15219·최대 15229 (20건)\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 30초 | #1 | 보냄 60 | 반영 58 | 실패 모음 0 | 잃음 2 | 반영 지연 ms 중앙 15298·p95 29173·최대 29699 (58건)\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 30초 | #2 | 보냄 60 | 반영 58 | 실패 모음 0 | 잃음 2 | 반영 지연 ms 중앙 15457·p95 29188·최대 29733 (58건)\n결정 4 비교 — 다 쓰면 로그만 | 가. 장애 30초 | #3 | 보냄 60 | 반영 58 | 실패 모음 0 | 잃음 2 | 반영 지연 ms 중앙 15806·p95 29732·최대 30217 (58건)\n결정 4 비교 — 다 쓰면 로그만 | 나. 막는 시간 | #1 | 일시 오류 뒤 15753ms / 영구 오류 뒤 53ms\n결정 4 비교 — 다 쓰면 로그만 | 나. 막는 시간 | #2 | 일시 오류 뒤 15737ms / 영구 오류 뒤 55ms\n결정 4 비교 — 다 쓰면 로그만 | 나. 막는 시간 | #3 | 일시 오류 뒤 15700ms / 영구 오류 뒤 46ms\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 10초 | #1 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10705·p95 15181·최대 15204 (20건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 10초 | #2 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10762·p95 15201·최대 15220 (20건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 10초 | #3 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 10210·p95 15192·최대 15206 (20건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 30초 | #1 | 보냄 60 | 반영 58 | 실패 모음 2 | 잃음 0 | 반영 지연 ms 중앙 15352·p95 29311·최대 29798 (58건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 30초 | #2 | 보냄 60 | 반영 58 | 실패 모음 2 | 잃음 0 | 반영 지연 ms 중앙 15373·p95 28781·최대 30264 (58건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 가. 장애 30초 | #3 | 보냄 60 | 반영 58 | 실패 모음 2 | 잃음 0 | 반영 지연 ms 중앙 16312·p95 29455·최대 30451 (58건)\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 나. 막는 시간 | #1 | 일시 오류 뒤 15736ms / 영구 오류 뒤 46ms\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 나. 막는 시간 | #2 | 일시 오류 뒤 15755ms / 영구 오류 뒤 45ms\n운영 — blocking 다시 시도(1·2·4·8초) + DLT | 나. 막는 시간 | #3 | 일시 오류 뒤 15759ms / 영구 오류 뒤 42ms\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 10초 | #1 | 보냄 20 | 반영 19 | 실패 모음 1 | 잃음 0 | 반영 지연 ms 중앙 7057·p95 15546·최대 15546 (19건)\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 10초 | #2 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 7049·p95 15549·최대 15553 (20건)\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 10초 | #3 | 보냄 20 | 반영 20 | 실패 모음 0 | 잃음 0 | 반영 지연 ms 중앙 7079·p95 15106·최대 15544 (20건)\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 30초 | #1 | 보냄 60 | 반영 31 | 실패 모음 29 | 잃음 0 | 반영 지연 ms 중앙 15041·p95 15562·최대 15584 (31건)\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 30초 | #2 | 보냄 60 | 반영 31 | 실패 모음 29 | 잃음 0 | 반영 지연 ms 중앙 15051·p95 15567·최대 15610 (31건)\n결정 3 비교 — 다시 시도 토픽 | 가. 장애 30초 | #3 | 보냄 60 | 반영 30 | 실패 모음 30 | 잃음 0 | 반영 지연 ms 중앙 15049·p95 15605·최대 16066 (30건)\n결정 3 비교 — 다시 시도 토픽 | 나. 막는 시간 | #1 | 일시 오류 뒤 41ms / 영구 오류 뒤 46ms\n결정 3 비교 — 다시 시도 토픽 | 나. 막는 시간 | #2 | 일시 오류 뒤 47ms / 영구 오류 뒤 49ms\n결정 3 비교 — 다시 시도 토픽 | 나. 막는 시간 | #3 | 일시 오류 뒤 50ms / 영구 오류 뒤 51ms"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "applyStart", "lines": [[5, 6], [8, 10]], "caption": "주문 서비스는 결제 결과를 받을 때마다 받은 기록에 한 줄을 남기고 주문 상태를 그 결과대로 바꿉니다."},
      "title": "받은 순서대로 따르고, 실패하면 기본 처리에 맡긴다",
      "detail": [
        "9장부터 결제 서버는 결제 결과를 **적어도 한 번** 보냅니다. 주문 서비스는 결제 결과를 받을 때마다 받은 기록에 한 줄을 남기고 주문 상태를 그 결과대로 바꾸며, 재고 서비스는 확정 명령이면 확정하고 그 밖의 명령은 모두 해제로 처리합니다.",
        "처리에 실패하면 둘 다 Spring Kafka 기본 처리(`FixedBackOff(0L, 9)`)를 씁니다. 처음 1번에 간격 없이 9번 더, 모두 10번 읽은 뒤 ERROR 로그를 남기고 넘어갑니다."
      ],
      "note": "받는 쪽이 가릴 번호는 이미 메시지에 실려 있습니다. 결제 이벤트의 `eventId`와 재고 명령의 `commandId` 모두 `payment_outbox`의 번호(auto_increment)입니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": []
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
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
          "to": "kafka",
          "kind": "message",
          "label": "릴레이",
          "description": "결제 서버 릴레이가 `payment_outbox` 번호를 단 메시지를 Kafka에 적어도 한 번 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "결제 결과",
          "description": "주문 서비스가 결제 결과 이벤트를 읽는다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "확정·해제",
          "description": "재고 서비스가 확정·해제 명령을 읽는다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "받은 기록 + 주문",
          "description": "주문 서비스가 받은 기록에 한 줄을 남기고 주문 상태를 그 결과대로 바꾼다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "3",
          "from": "inv",
          "to": "idb",
          "kind": "data",
          "label": "예약 상태 전이",
          "description": "재고 서비스가 확정이면 확정하고 그 밖의 명령은 모두 해제로 처리한다",
          "apply": {
            "nodes": {
              "idb": {
                "items": [
                  {
                    "id": "idb-b",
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
      "id": "s2",
      "source": {"id": "contract", "lines": [[10, 13], [22, 27]], "caption": "같은 결과를 다시 읽자 주문 상태는 같았지만 `updated_at`이 다시 바뀌었고, 취소 뒤 늦게 온 승인에 주문이 `PAID`로 돌아갔습니다(기대 `CANCELED`)."},
      "title": "같은 결과를 두 번 남기고, 옛 승인이 취소를 되돌린다",
      "detail": [
        "결제 서버가 같은 결과를 다시 보내자 받은 기록이 **2줄**(기대 1) 남았고, 같은 결과를 다시 읽자 주문 상태는 같았지만 `updated_at`이 다시 바뀌었습니다.",
        "취소를 먼저 반영한 뒤 그보다 0.2초 먼저 만든 승인이 늦게 오자 주문이 `PAID`로 돌아갔습니다(기대 `CANCELED`). 재고 서비스에서는 10장 예약 상태 전이가 막아 두 문제 모두 재현되지 않았습니다."
      ],
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "PAID",
                "tone": "committed"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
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
          "to": "kafka",
          "kind": "message",
          "label": "같은 결과 다시",
          "description": "결제 서버가 같은 결과를 다시 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 같은 승인 결과를 한 번 더 받는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "받은 기록 한 줄 더",
          "description": "고유 키가 없는 받은 기록에 같은 번호가 한 줄 더 남고 `updated_at`도 다시 바뀐다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "받은 기록 2줄",
                    "tone": "expired"
                  },
                  {
                    "id": "odb-n",
                    "label": "변경 시각 바뀜",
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
          "from": "odb",
          "to": "odb",
          "kind": "control",
          "label": "CANCELED",
          "description": "다른 결제에서는 취소를 먼저 반영해 주문이 `CANCELED`가 된다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "CANCELED",
                    "tone": "committed"
                  },
                  {
                    "id": "odb-n",
                    "label": "취소 먼저 반영",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "옛 승인(늦게)",
          "description": "취소보다 0.2초 먼저 만든 승인이 늦게 도착한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "받은 순서대로 따름",
          "description": "주문 서비스가 받은 순서대로 따라 주문을 `PAID`로 되돌린다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "expired"
                  },
                  {
                    "id": "odb-n",
                    "label": "기대 CANCELED",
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
      "source": {"id": "startResult", "lines": [[3, 3], [5, 5], [7, 8], [19, 19]], "caption": "모르는 결제 상태와 읽을 수 없는 본문은 30초 동안 실패 모음에 나타나지 않았고, 모르는 상태 바로 뒤의 결과는 4.60초 뒤에 반영됐습니다(기대 2초 안)."},
      "title": "처리할 수 없는 메시지가 사라지고, 장애 동안 온 메시지를 잃는다",
      "detail": [
        "모르는 결제 상태와 읽을 수 없는 본문은 기본 처리 10번 뒤 로그만 남고 넘어가, 30초 동안 실패 모음에 나타나지 않았습니다. 재고 서비스는 모르는 명령(\"HOLD\")을 해제로 처리해 예약을 풀었습니다(기대 `RESERVED`).",
        "받는 쪽 저장소를 6초 읽기 전용으로 돌린 동안 온 메시지는 **기본 처리 10번을 장애 중에 다 써** 반영되지 않았습니다. 모르는 상태 바로 뒤에 같은 파티션으로 보낸 결과는 4.60초 뒤에 반영됐습니다(기대 2초 안)."
      ],
      "note": "기본 처리 10번은 이 환경에서 다시 읽을 때마다 약 0.5초씩, 모두 약 4.6초 걸렸습니다. 그래서 계약의 장애를 그보다 긴 6초로 두었습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": []
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": [
              {
                "id": "idb-b",
                "label": "RESERVED",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "모르는 상태",
          "description": "모르는 결제 상태가 실린 결과가 주문 서비스에 온다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "HOLD",
          "description": "모르는 명령 HOLD가 재고 서비스에 온다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "간격 없이 10번",
          "description": "주문 서비스가 간격 없이 10번 읽는 동안 같은 파티션의 뒤 결과가 기다린다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "간격 없이 10번",
                    "tone": "warn"
                  },
                  {
                    "id": "order-n",
                    "label": "뒤 결과가 기다림",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "2",
          "from": "inv",
          "to": "idb",
          "kind": "data",
          "label": "해제로 처리",
          "description": "재고 서비스가 확정이 아닌 명령을 해제로 처리해 예약이 `RELEASED`가 된다",
          "apply": {
            "nodes": {
              "idb": {
                "items": [
                  {
                    "id": "idb-b",
                    "label": "RELEASED",
                    "tone": "expired"
                  },
                  {
                    "id": "idb-n",
                    "label": "기대 RESERVED",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "3",
          "from": "order",
          "to": "order",
          "kind": "error",
          "label": "ERROR 로그",
          "description": "기본 처리가 ERROR 로그만 남기고 넘어가 메시지가 사라진다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "ERROR 로그",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "메시지가 사라짐",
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
      "id": "s4",
      "source": {"id": "apply", "lines": [[2, 2], [9, 12]], "caption": "`insert ignore`로 남겨 남겨졌을 때만 주문을 바꾸고, 같은 트랜잭션이라 롤백되면 번호도 남지 않아 다시 시도할 수 있습니다."},
      "title": "결정 1. 처리한 번호를 고유 키 표에 같은 트랜잭션으로 남긴다",
      "detail": [
        "이 장에서는 처리한 메시지 번호를 받는 쪽 상태 변경과 같은 트랜잭션에서 두 번 오를 수 없는 표에 남기고, 이미 있으면 아무것도 바꾸지 않기로 했습니다. 주문 서비스는 `event_id`에 고유 키를 더하고 `insert ignore`로 남겨, 남겨졌을 때만 주문을 바꿉니다.",
        "같은 트랜잭션이라 주문이 바뀌면 번호도 반드시 남고, 롤백되면 번호도 남지 않아 다시 시도할 수 있습니다. 재고 서비스도 `processed_stock_command`에 같은 방식으로 남깁니다."
      ],
      "note": "비용: 받는 쪽마다 번호 표에 메시지마다 한 줄이 쌓이고, 지우는 코드는 없습니다. 이미 쓰는 DB를 옮기는 스크립트도 만들지 않았습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "active",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": []
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 승인 결과를 받는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "insert ignore → 1줄",
          "description": "한 트랜잭션에서 `insert ignore`로 번호가 1줄 남아 주문을 바꾸고 함께 커밋한다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "committed"
                  },
                  {
                    "id": "odb-n",
                    "label": "번호·주문 함께 커밋",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "같은 결과 다시",
          "description": "같은 결과가 다시 온다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "insert ignore → 0줄",
          "description": "`insert ignore`가 0줄이라 아무것도 바꾸지 않고 커밋한다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "committed"
                  },
                  {
                    "id": "odb-n",
                    "label": "아무것도 바꾸지 않음",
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
      "source": {"id": "cmp1", "lines": [[2, 2], [4, 4]], "caption": "가리지 않음과 상태 전이만은 각각 **1개**가 실패했습니다. 둘 다 결제 서버가 다시 보낸 결과를 받은 기록에 2줄 남겼습니다."},
      "title": "비교. 가리지 않거나 상태 전이 규칙만으로 흡수하면",
      "detail": [
        "가리지 않음과 상태 전이만은 각각 **1개**가 실패했습니다. 둘 다 결제 서버가 다시 보낸 결과를 받은 기록에 2줄 남겼습니다. 상태 전이만은 같은 상태로는 갈 수 없어 주문을 바꾸지 않지만, 받은 기록은 한 줄 더 남습니다.",
        "재고 서비스에서 명령 번호로 가리지 않는 비교는 운영과 같이 12개를 모두 통과했습니다. 재고 서비스에도 같은 규칙을 넣었지만, 이 장의 계약으로는 넣기 전후의 차이가 없었습니다."
      ],
      "note": "Kafka 트랜잭션(exactly-once)은 받는 쪽 DB 반영까지 묶지 못해 구현하지 않았습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "PAID",
                "tone": "committed"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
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
          "to": "kafka",
          "kind": "message",
          "label": "같은 결과 다시",
          "description": "결제 서버가 같은 결과를 다시 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 같은 승인 결과를 한 번 더 받는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "받은 기록 한 줄 더",
          "description": "가리지 않음과 상태 전이만은 받은 기록을 한 줄 더 남기고, 주문은 그대로 둔다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "받은 기록 2줄",
                    "tone": "expired"
                  },
                  {
                    "id": "odb-n",
                    "label": "주문은 그대로",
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
      "source": {"id": "followNewer", "lines": [[3, 3], [8, 10]], "caption": "주문 줄은 잠그고 읽어, 마지막으로 반영한 번호보다 번호가 크지 않은 메시지는 반영하지 않습니다."},
      "title": "결정 2. 마지막으로 반영한 번호보다 크지 않으면 반영하지 않는다",
      "detail": [
        "이 장에서는 주문(재고 서비스는 예약)마다 마지막으로 반영한 `payment_outbox` 번호를 남기고, 그보다 번호가 크지 않은 메시지는 반영하지 않기로 했습니다. 주문 서비스는 `orders.last_event_id`를, 재고 서비스는 `stock_reservation.last_command_id`를 쥡니다.",
        "같은 결제의 기록은 결제 줄을 잠근 트랜잭션에서 남기므로 뒤 기록의 번호가 더 큽니다. 주문 줄은 `select … for update`로 잠그고 읽어 번호 비교가 어긋나지 않게 합니다."
      ],
      "note": "비용: 받는 쪽이 `payment_outbox` 번호 순서에 기댑니다. 그 순서가 커밋 순서라는 것은 잠금 구조에서 끌어낸 가정이고, MySQL 문서로 확인하지 않았습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "active",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "CANCELED",
                "tone": "committed"
              },
              {
                "id": "odb-n",
                "label": "마지막 = 취소 번호",
                "tone": "default"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "옛 승인(번호 작음)",
          "description": "취소보다 번호가 작은 옛 승인이 늦게 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "request",
          "label": "주문 줄 잠그고 읽기",
          "description": "주문 서비스가 `select … for update`로 주문 줄을 잠그고 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "번호가 크지 않음",
          "description": "`isAfterLastApplied`가 번호가 `last_event_id`보다 크지 않다고 본다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "번호가 크지 않음",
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
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "받은 기록만 남김",
          "description": "주문 서비스가 받은 기록에만 남기고 주문은 취소 그대로 둔다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "CANCELED",
                    "tone": "committed"
                  },
                  {
                    "id": "odb-n",
                    "label": "주문은 그대로",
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
      "source": {"id": "cmp2", "lines": [[2, 3], [5, 5]], "caption": "거르지 않음은 늦게 온 옛 승인과 실패 모음에서 다시 넣은 옛 승인으로 2개가, 만든 시각 비교는 시계가 늦은 서버가 남긴 취소를 무시해 **1개**가 실패했습니다."},
      "title": "비교. 만든 시각으로 비교하거나 거르지 않으면",
      "detail": [
        "만든 시각(`occurredAt`)으로 비교하면 옛 승인은 막았지만 **1개**가 실패했습니다. 승인을 남긴 서버보다 시계가 0.3초 늦은 서버가 0.2초 뒤에 남긴 취소를 옛 결과로 보고 무시해, 주문이 결제 완료로 남았습니다.",
        "거르지 않음은 2개가 실패했습니다. 취소 뒤 늦게 온 옛 승인과, 실패 모음에서 다시 넣은 옛 승인이 더 새 취소 뒤에 반영돼 주문이 결제 완료로 돌아갔습니다."
      ],
      "note": "재고 명령에는 만든 시각이 실리지 않아 재고 쪽 시각 비교는 만들지 않았습니다. 옛 명령을 거르지 않는 재고 비교는 12개를 모두 통과했습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "PAID",
                "tone": "committed"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "취소(시계 0.3초 늦음)",
          "description": "시계가 0.3초 늦은 서버가 0.2초 뒤에 남긴 취소가 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "옛 결과로 봄",
          "description": "만든 시각으로 비교하는 주문 서비스가 취소를 옛 결과로 보고 무시한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "옛 결과로 봄",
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
          "from": "odb",
          "to": "odb",
          "kind": "control",
          "label": "PAID",
          "description": "주문이 기대한 `CANCELED`가 아니라 `PAID`로 남는다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "expired"
                  },
                  {
                    "id": "odb-n",
                    "label": "기대 CANCELED",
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
      "source": {"id": "retry", "lines": [[6, 9]], "caption": "1·2·4·8초(합 15초)는 이 머신에서 MySQL 8.4 컨테이너를 다시 띄워 쿼리를 받기까지 잰 **2.62~3.04초**의 약 5배입니다."},
      "title": "결정 3. 일시 오류는 같은 자리에서 1·2·4·8초 다시 시도한다",
      "detail": [
        "이 장에서는 일시 오류는 같은 자리에서 간격을 늘려 가며 다시 시도해 같은 키의 순서를 지키고(blocking), 영구 오류는 다시 시도하지 않기로 했습니다. 모르는 상태·명령, 읽을 수 없는 본문, 빠진 값은 영구 오류입니다.",
        "1·2·4·8초(합 15초)는 이 머신에서 MySQL 8.4 컨테이너를 다시 띄워 쿼리를 받기까지 잰 **2.62~3.04초**의 약 5배입니다. 재고 서비스는 이제 `RELEASE`만 해제하고 그 밖의 명령은 영구 오류로 알립니다."
      ],
      "note": "비용: 다시 시도를 다 쓸 때까지 같은 파티션의 뒤 메시지가 기다립니다. 측정에서 일시 오류 하나가 뒤 결과를 15736~15933ms 막았습니다. 5배 여유는 가정입니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "active",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "읽기 전용",
                "tone": "warn"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 승인 결과를 받는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "error",
          "label": "쓰기 거부",
          "description": "저장소가 읽기 전용이라 쓰기를 거부한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "같은 자리 다시 시도",
          "description": "일시 오류라 같은 자리에서 1·2·4·8초 뒤에 다시 시도하고, 같은 결제의 취소는 뒤에서 기다린다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "같은 자리 다시 시도",
                    "tone": "warn"
                  },
                  {
                    "id": "order-n",
                    "label": "1·2·4·8초",
                    "tone": "default"
                  }
                ]
              },
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "취소가 뒤에서 기다림",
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
          "from": "odb",
          "to": "odb",
          "kind": "control",
          "label": "돌아옴",
          "description": "저장소가 쓰기를 다시 받는다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "돌아옴",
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
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "승인 반영",
          "description": "다시 시도한 승인이 반영되어 주문이 `PAID`가 된다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "PAID",
                    "tone": "committed"
                  }
                ]
              },
              "order": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "취소",
          "description": "주문 서비스가 그다음 취소를 읽는다",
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
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "보낸 순서대로",
          "description": "보낸 순서대로 취소가 반영되어 주문이 `CANCELED`가 된다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "CANCELED",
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
      "source": {"id": "cmp3", "lines": [[2, 3], [5, 5]], "caption": "같은 주문의 결과가 `[APPROVAL_CANCELED, APPROVED]` 순서로 받아져, **주문 서비스 2개, 재고 서비스 1개**가 실패했습니다."},
      "title": "비교. 다시 시도 토픽으로 넘기면 순서가 바뀐다",
      "detail": [
        "다시 시도 토픽(non-blocking)은 실패한 메시지를 `<토픽>-retry-…`로 넘기고 원래 토픽의 뒤 메시지를 이어서 처리합니다. 같은 주문의 결과가 `[APPROVAL_CANCELED, APPROVED]` 순서로 받아져, **주문 서비스 2개, 재고 서비스 1개**가 실패했습니다.",
        "뒤 메시지를 막는 시간은 41~50ms로 짧았습니다. 대신 30초 읽기 전용 장애에서는 메시지마다 따로 15초를 다 써, 실패 모음으로 간 수가 28~30건으로 운영(2건)보다 많았습니다."
      ],
      "note": "Spring Kafka 기본 처리 비교는 주문 서비스 8개, 재고 서비스 7개가 실패했습니다. 6초 장애에 메시지를 잃었고, 실패 모음이 없습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "읽기 전용",
                "tone": "warn"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 승인 결과를 받는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "error",
          "label": "쓰기 거부",
          "description": "저장소가 읽기 전용이라 쓰기를 거부한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "kafka",
          "kind": "message",
          "label": "다시 시도 토픽으로",
          "description": "주문 서비스가 승인을 다시 시도 토픽(`<토픽>-retry-…`)으로 넘기고 뒤 메시지를 이어서 처리한다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "돌아옴",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "취소 먼저",
          "description": "뒤에 보낸 취소를 먼저 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "APPROVAL_CANCELED",
          "description": "취소가 먼저 반영되어 주문이 `CANCELED`가 된다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "CANCELED",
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
          "to": "order",
          "kind": "message",
          "label": "승인(다시 시도)",
          "description": "다시 시도 토픽의 승인이 늦게 온다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "순서가 바뀜",
          "description": "결과가 `[APPROVAL_CANCELED, APPROVED]` 순서로 받아지고, 늦은 승인은 결정 2가 거른다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "순서가 바뀜",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "결정 2가 거름",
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
      "source": {"id": "dlt", "lines": [[5, 7]], "caption": "`DeadLetterPublishingRecoverer`가 같은 번호 파티션에 원래 키·본문 그대로 싣고, 실린 뒤에야 그 자리를 넘어갑니다."},
      "title": "결정 4. 다 쓴 메시지와 영구 오류는 <토픽>.DLT에 모은다",
      "detail": [
        "이 장에서는 다시 시도를 다 쓴 메시지와 영구 오류 메시지를 `<토픽>.DLT`에 원인 머리와 함께 모으고, 운영자가 원래 토픽으로 다시 넣는 명령을 두기로 했습니다. `DeadLetterPublishingRecoverer`가 같은 번호 파티션에 원래 키·본문 그대로 싣고, 실린 뒤에야 그 자리를 넘어갑니다.",
        "다시 넣기는 같은 서비스를 리스너 없이 다시 넣기 모드로 한 번 띄우는 명령입니다. 다시 넣은 메시지는 **처음 온 메시지와 같은 규칙(결정 1·2)**으로 처리돼, 아직 반영 전이면 반영되고 더 새 것이 반영됐으면 무시됩니다."
      ],
      "note": "비용: 실패 모음에 간 메시지는 운영자가 명령을 돌려야 원래 토픽으로 돌아갑니다. 받는 쪽 토픽마다 실패 모음 토픽이 늘고, 파티션 수를 원래 토픽과 맞춰야 합니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": []
          },
          "dlt": {
            "status": "active",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "모르는 상태",
          "description": "모르는 상태가 실린 결과가 주문 서비스에 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "dlt",
          "kind": "message",
          "label": "원인 머리 kafka_dlt-*",
          "description": "영구 오류라 다시 시도하지 않고 `DeadLetterPublishingRecoverer`가 같은 번호 파티션에 원인 머리 `kafka_dlt-*`와 함께 싣는다",
          "apply": {
            "nodes": {
              "dlt": {
                "items": [
                  {
                    "id": "dlt-b",
                    "label": "1건",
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
          "from": "dlt",
          "to": "dlt",
          "kind": "control",
          "label": "1건",
          "description": "운영자가 다시 넣기 모드로 서비스를 한 번 띄운다",
          "apply": {
            "nodes": {
              "dlt": {
                "items": [
                  {
                    "id": "dlt-b",
                    "label": "1건",
                    "tone": "warn"
                  },
                  {
                    "id": "dlt-n",
                    "label": "다시 넣기 명령",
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
          "from": "dlt",
          "to": "kafka",
          "kind": "message",
          "label": "같은 파티션에 다시 넣기",
          "description": "실패 모음의 메시지를 원래 토픽의 같은 파티션에 같은 키·본문으로 다시 넣는다",
          "apply": {
            "nodes": {
              "dlt": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "결정 1·2 그대로",
          "description": "떠 있는 주문 서비스가 다시 넣은 메시지를 결정 1·2 그대로 처리한다"
        }
      ]
    },
    {
      "id": "s11",
      "source": {"id": "cmp4", "lines": [[2, 4]], "caption": "DB 실패 표(`failed_message`)는 3개가 실패했습니다. 다시 시도를 다 쓴 메시지는 **실패 표에도 남지 못해** 계속 다시 시도했습니다."},
      "title": "비교. 로그만 남기거나 자기 DB 실패 표에 남기면",
      "detail": [
        "로그만은 두 서비스 모두 **5개**가 실패했습니다. 실패 모음 계약 3개와 다시 넣기 2개입니다. 측정의 30초 장애에서는 운영이 실패 모음에 남긴 2건을 잃었습니다.",
        "DB 실패 표(`failed_message`)는 두 서비스 모두 3개가 실패했습니다. 영구 오류는 남았지만, 저장소가 쓰기를 거부하는 동안 다시 시도를 다 쓴 메시지는 **실패 표에도 남지 못해** 그 자리를 넘어가지 않고 계속 다시 시도했습니다."
      ],
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "읽기 전용",
                "tone": "warn"
              }
            ]
          },
          "dlt": {
            "status": "removed",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "APPROVED",
          "description": "주문 서비스가 승인 결과를 받는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "error",
          "label": "쓰기 거부",
          "description": "저장소가 읽기 전용이라 쓰기를 거부한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "odb",
          "kind": "error",
          "label": "failed_message 기록",
          "description": "다시 시도를 다 쓴 메시지를 실패 표(`failed_message`)에 남기려 하지만 같은 저장소라 실패한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "계속 다시 시도",
          "description": "Spring Kafka가 그 자리를 넘어가지 않고 계속 다시 시도한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "계속 다시 시도",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "실패 표도 같은 저장소",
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
      "source": {"id": "result", "lines": [[1, 1]], "caption": "11장 완성 코드에서 전체 테스트 **761개가 모두 통과**했고, 출발 코드에서 실패하던 18개도 모두 통과했습니다."},
      "title": "출발 코드에서 실패하던 18개가 모두 통과했다",
      "detail": [
        "11장 완성 코드에서 전체 테스트 **761개가 모두 통과**했고, 출발 코드에서 실패하던 18개(주문 서비스 11, 재고 서비스 7)도 모두 통과했습니다. 11장 운영 계약 24개와, 운영과 같은 결과라 기본 시험에 둔 재고 서비스 결정 1·2 비교 24개로 48개가 늘었습니다.",
        "결정 커밋마다 주문 서비스 계약 실패는 11 → 9 → 8 → 5 → 0개, 재고 서비스는 7 → 7 → 7 → 5 → 0개로 줄었습니다."
      ],
      "note": "11장 비교는 144개(계약 12개 × 열두 구현) 중 39개가 실패했습니다. 기본 시험 48개를 3번 다시 돌려 3번 모두 통과했습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "PAID",
                "tone": "committed"
              }
            ]
          },
          "dlt": {
            "status": "idle",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": [
              {
                "id": "idb-b",
                "label": "CONFIRMED",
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
          "from": "server",
          "to": "kafka",
          "kind": "message",
          "label": "적어도 한 번",
          "description": "결제 서버가 결제 결과와 재고 명령을 적어도 한 번 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "같은 결과 · 옛 결과",
          "description": "주문 서비스에 같은 결과와 옛 결과가 온다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "kafka",
          "to": "inv",
          "kind": "message",
          "label": "같은 명령 · 옛 명령",
          "description": "재고 서비스에 같은 명령과 옛 명령이 온다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "한 번만 반영",
          "description": "주문 서비스가 받은 기록의 고유 키와 마지막 번호로 한 번만 반영한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "한 번만 반영",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "3",
          "from": "inv",
          "to": "inv",
          "kind": "control",
          "label": "한 번만 반영",
          "description": "재고 서비스가 처리한 명령 표와 마지막 명령 번호로 한 번만 반영한다",
          "apply": {
            "nodes": {
              "inv": {
                "items": [
                  {
                    "id": "inv-b",
                    "label": "한 번만 반영",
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
      "id": "s13",
      "source": {"id": "measure", "lines": [[5, 7], [23, 25], [32, 34], [41, 43]], "caption": "30초 장애에서 운영은 **반영 58·실패 모음 2·잃음 0**이었고, 기본 처리는 11건을 잃었고 다시 시도 토픽은 실패 모음이 28~30건, 로그만은 2건을 잃었습니다."},
      "title": "받는 쪽 저장소를 30초 막은 동안의 측정",
      "detail": [
        "MySQL을 30초 읽기 전용으로 돌리고 0.5초마다 새 결제의 승인 결과를 실어 60건을 보냈습니다. 운영은 6번 모두 **반영 58·실패 모음 2·잃음 0**이었습니다. 파티션마다 맨 앞 1건이 15초를 다 써 실패 모음으로 가고, 나머지는 기다렸다 반영됐습니다.",
        "같은 장애에서 기본 처리는 11~12건을 잃었고, 다시 시도 토픽은 실패 모음이 28~30건, 로그만은 2건을 잃었습니다. 10초 장애에서는 운영이 20건을 모두 반영했습니다."
      ],
      "note": "다시 시도 간격·횟수는 운영 값(1·2·4·8초)이고 주문 서비스에서만 쟀습니다. k6는 돌리지 않았습니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": [
              {
                "id": "odb-b",
                "label": "읽기 전용 30초",
                "tone": "warn"
              }
            ]
          },
          "dlt": {
            "status": "active",
            "items": []
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "0.5초마다 60건",
          "description": "MySQL을 30초 읽기 전용으로 돌린 동안 0.5초마다 새 결제의 승인 결과를 실어 60건을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "odb",
          "kind": "error",
          "label": "쓰기 거부",
          "description": "저장소가 쓰기를 거부한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "dlt",
          "kind": "message",
          "label": "파티션마다 맨 앞 1건",
          "description": "파티션마다 맨 앞 1건이 15초를 다 써 실패 모음으로 간다",
          "apply": {
            "nodes": {
              "dlt": {
                "items": [
                  {
                    "id": "dlt-b",
                    "label": "2건",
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
          "from": "odb",
          "to": "odb",
          "kind": "control",
          "label": "돌아옴",
          "description": "저장소가 쓰기를 다시 받는다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "돌아옴",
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
          "from": "order",
          "to": "odb",
          "kind": "data",
          "label": "나머지 58건 반영",
          "description": "기다리던 나머지 58건이 반영되고 잃은 메시지는 없다",
          "apply": {
            "nodes": {
              "odb": {
                "items": [
                  {
                    "id": "odb-b",
                    "label": "잃음 0",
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
        "일시 오류 메시지 하나가 다시 시도를 다 쓸 때까지 같은 파티션의 뒤 메시지가 기다립니다(15736~15933ms). 실패 모음에 간 메시지는 운영자가 다시 넣기 명령을 돌려야 반영되고, 다시 넣기는 자동으로 돌지 않습니다.",
        "받은 기록, 처리한 명령 기록, 보낸 `payment_outbox` 줄을 지우지 않고 예약 만료(TTL)도 없습니다. 저장소 장애는 `read_only`로만 만들었고, 연결이 끊기는 장애는 만들지 않았습니다."
      ],
      "note": "다시 시도 15초의 5배 여유, `payment_outbox` 번호가 커밋 순서대로 커진다는 것, `insert ignore`가 남기는 중인 트랜잭션을 기다린다는 것은 문서로 확인하지 않은 가정입니다.",
      "enter": {
        "nodes": {
          "server": {
            "status": "idle",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "inv": {
            "status": "idle",
            "items": []
          },
          "odb": {
            "status": "idle",
            "items": []
          },
          "dlt": {
            "status": "idle",
            "items": [
              {
                "id": "dlt-b",
                "label": "2건 대기",
                "tone": "warn"
              },
              {
                "id": "dlt-n",
                "label": "운영자가 돌려야 함",
                "tone": "default"
              }
            ]
          },
          "idb": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "일시 오류",
          "description": "일시 오류 메시지가 주문 서비스에 온다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "15초 다시 시도",
          "description": "주문 서비스가 15초 동안 같은 자리에서 다시 시도하고, 같은 파티션의 뒤 메시지는 기다린다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "15초 다시 시도",
                    "tone": "warn"
                  }
                ]
              },
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "뒤 메시지 대기",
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
          "from": "order",
          "to": "dlt",
          "kind": "message",
          "label": "다 씀",
          "description": "다시 시도를 다 쓴 메시지가 실패 모음에 남고, 운영자가 다시 넣기 명령을 돌려야 반영된다"
        }
      ]
    }
  ],
  "summary": {
    "points": [
      "출발 코드에서는 11장 계약 24개 중 18개(주문 서비스 11, 재고 서비스 7)가 실패했습니다. 같은 결과가 두 번 남고, 늦게 온 옛 승인이 취소를 되돌리고, 처리할 수 없는 메시지와 장애 동안 온 메시지를 잃었습니다.",
      "같은 메시지는 `payment_outbox` 번호를 상태 변경과 같은 트랜잭션에서 고유 키가 있는 표에 `insert ignore`로 남겨 가립니다. 가리지 않음과 상태 전이만은 받은 기록을 2줄 남겼습니다.",
      "옛 메시지는 주문·예약마다 마지막으로 반영한 번호보다 크지 않으면 반영하지 않습니다. 만든 시각으로 비교하면 시계가 늦은 서버의 취소를 무시했습니다.",
      "일시 오류는 같은 자리에서 1·2·4·8초(합 15초) 다시 시도하고, 영구 오류는 다시 시도하지 않습니다. 대신 일시 오류 하나가 같은 파티션을 약 15.7~15.9초 막습니다.",
      "다 쓴 메시지와 영구 오류는 `<토픽>.DLT`에 원인 머리와 함께 모으고, 운영자가 다시 넣기 모드로 서비스를 띄워 원래 토픽에 다시 넣습니다. 30초 장애(60건)에서 운영은 잃음 0·실패 모음 2였습니다."
    ],
    "commands": [
      "order.retry.initial-interval=1s",
      "order.retry.multiplier=2",
      "order.retry.max-interval=8s",
      "order.retry.max-retries=4",
      "java -jar order-service.jar --spring.config.name=order-service --order.dead-letter.replay=true --spring.kafka.listener.auto-startup=false"
    ]
  }
}

export default lesson
