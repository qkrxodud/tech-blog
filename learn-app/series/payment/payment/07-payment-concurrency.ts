// 7장 결제 동시성 제어 — 사실은 content/payment-concurrency/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-concurrency",
  "category": "payment",
  "order": 7,
  "title": "결제 동시성 제어",
  "subtitle": "같은 결제·주문에 겹친 요청과 서버마다 도는 주기 작업을 결제 줄 잠금과 작업 잠금으로 가립니다.",
  "section": "2부 서버가 여러 대가 되면",
  "nodes": [
    {
      "id": "c1",
      "label": "클라이언트 A",
      "kind": "client",
      "x": 95,
      "y": 129,
      "sublabel": "요청 1"
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 95,
      "y": 321,
      "sublabel": "잔액 검사"
    },
    {
      "id": "c2",
      "label": "클라이언트 B",
      "kind": "client",
      "x": 95,
      "y": 504,
      "sublabel": "요청 2"
    },
    {
      "id": "srvA",
      "label": "서버 A",
      "kind": "app",
      "x": 345,
      "y": 129,
      "sublabel": "결제 서버"
    },
    {
      "id": "srvB",
      "label": "서버 B",
      "kind": "app",
      "x": 345,
      "y": 504,
      "sublabel": "OtherPaymentServer"
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 680,
      "y": 321,
      "sublabel": "결제 줄 · job_lock",
      "w": 200
    }
  ],
  "edges": [
    {
      "id": "c1-srvA",
      "from": "c1",
      "to": "srvA"
    },
    {
      "id": "c2-srvB",
      "from": "c2",
      "to": "srvB"
    },
    {
      "id": "srvA-pg",
      "from": "srvA",
      "to": "pg"
    },
    {
      "id": "srvB-pg",
      "from": "srvB",
      "to": "pg"
    },
    {
      "id": "srvA-db",
      "from": "srvA",
      "to": "db"
    },
    {
      "id": "srvB-db",
      "from": "srvB",
      "to": "db"
    }
  ],
  "intro": {
    "problem": "결제를 주문번호로 그냥 읽어 바꾸면 같은 결제에 겹친 기록이 서로를 보지 못해, 남은 금액을 넘는 취소가 PG까지 가고 승인 답 기록이 알림 반영을 덮어씁니다. 주기 작업은 서버마다 돌아 결제마다 PG 조회가 두 번씩 갑니다.",
    "why": [
      "결제를 바꾸는 기록(승인 앞뒤, 취소, 보정, 알림 반영)은 결제 줄을 `select … for update`로 잠그고 읽습니다. PG 호출은 2장에서 이미 트랜잭션 밖으로 나가 있어서 잠금은 기록하는 짧은 트랜잭션 동안만 쥐고, 결제 줄 하나를 잠그면 그 결제에 취소 줄을 더하려는 기록도 함께 기다립니다.",
      "잠글 줄이 아직 없는 동시 준비는 주문번호 중복 거부를 잡아 새 트랜잭션에서 다시 읽고, PG 답을 기다리는 결제에 같은 결제 키로 다시 온 승인은 PG를 부르지 않고 202 확인 중으로 답합니다. 같은 키 동시 취소는 코드를 바꾸지 않고 잠금 뒤 5장 규칙으로 풀립니다.",
      "주기 작업은 작업 잠금 테이블(`job_lock`)로 한 번에 서버 한 대만 돕니다. 맡지 못한 서버는 기다리지 않고 이번 주기를 넘깁니다."
    ],
    "goals": [
      "잠그지 않고 읽은 두 기록이 서로를 못 보는 순간",
      "결제 줄 잠금에서 기다린 나중 취소가 409를 받는 흐름",
      "무엇이 번호를 올리느냐에 따라 갈리는 변경 번호 비교와 `@Version`",
      "다시 온 승인은 202, 동시 준비는 중복 거부를 잡아 201",
      "`job_lock`을 맡은 서버 한 대만 PG를 조회하는 모습"
    ]
  },
  "sources": [
    {
      "id": "find",
      "title": "PaymentRecorder.find — 출발 코드의 잠그지 않는 읽기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentRecorder.java (ch07-start)\nprivate Payment find(String orderId) {\n    return paymentRepository.findByOrderId(orderId)\n            .orElseThrow(() -> new PaymentNotFoundException(orderId));\n}"
    },
    {
      "id": "overTest",
      "title": "PaymentLockContract — 남은 금액을 넘는 동시 취소",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/PaymentLockContract.java\n@Test\n@DisplayName(\"남은 금액을 함께 넘는 취소 두 건이 동시에 오면 나중 취소는 남은 금액보다 크다고 받지 않는다\")\nvoid laterCancelOverBalanceIsRefused() {\n    String orderId = approvedOrder();\n\n    Attempt<CancelResult> later = cancelTogether(orderId, \"cancel-1\", \"cancel-2\");\n\n    assertThat(later.errorCode()).isEqualTo(ErrorCode.CANCEL_AMOUNT_EXCEEDS_BALANCE);\n}\n\n// 먼저 보낸 10000원 취소가 요청을 남기다 붙잡힌 동안 두 번째 10000원 취소를 보낸다. 두 번째 취소의 결과를 돌려준다\nAttempt<CancelResult> cancelTogether(String orderId, String firstKey, String laterKey) {\n    slowWrites.holdNewCancel();\n    CompletableFuture<Attempt<CancelResult>> first = Attempt.start(\n            () -> paymentCancelService.cancel(cancelRequest(orderId, firstKey)));\n    slowWrites.awaitHeld();\n    Attempt<CancelResult> later = Attempt.of(() -> paymentCancelService.cancel(cancelRequest(orderId, laterKey)));\n    assertThat(first.join().isAnswered()).as(\"먼저 보낸 취소의 답: %s\", first.join().failure()).isTrue();\n    return later;\n}"
    },
    {
      "id": "startFail",
      "title": "출발 구조의 7장 테스트 결과",
      "lang": "text",
      "code": "tests=27 failures=15 errors=0 time=73.712s\n## 서버 여러 대의 주기 작업 — 운영 구현\nFAIL 서버 두 대가 같은 때 망취소 보정을 돌려도 결과 모름 결제마다 카드사에 취소는 한 번만 보낸다 (4.718s) | java.lang.AssertionError: [결제마다 카드사에 보낸 취소 횟수] Expecting ArrayList: [2, 2, 2] to contain only: [1] element(s) not found: [1] and element(s) not expected: [2, 2, 2]\nPASS 서버 두 대가 같은 때 받은 알림을 처리해도 남은 금액은 카드사 잔액과 같다 (1.765s)\nFAIL 서버 두 대가 같은 때 보정을 돌려도 결과 모름 취소가 있는 결제마다 카드사 조회는 한 번이다 (3.43s) | java.lang.AssertionError: [결제마다 카드사 조회 횟수] Expecting ArrayList: [2, 2, 2] to contain only: [1] element(s) not found: [1] and element(s) not expected: [2, 2, 2]\nPASS 서버 두 대가 같은 때 보정을 돌려도 결과 모름 결제는 카드사와 같은 승인으로 맞춰진다 (3.385s)\nFAIL 서버 두 대가 같은 때 받은 알림을 처리해도 알림이 온 결제마다 카드사 조회는 한 번이다 (1.681s) | java.lang.AssertionError: [결제마다 카드사 조회 횟수] Expecting ArrayList: [2, 1, 1] to contain only: [1] but the following element(s) were unexpected: [2]\nFAIL 서버 두 대가 같은 때 보정을 돌려도 결과 모름 결제마다 카드사 조회는 한 번이다 (3.362s) | java.lang.AssertionError: [결제마다 카드사 조회 횟수] Expecting ArrayList: [2, 2, 2] to contain only: [1] element(s) not found: [1] and element(s) not expected: [2, 2, 2]\n## 카드사 답을 기다리는 결제에 다시 온 승인 — 운영 구현\nPASS 카드사 답을 기다리는 결제에 다른 결제 키로 승인이 오면 지금 상태에서는 할 수 없다고 답한다 (0.846s)\nPASS 카드사 답을 기다리는 결제에 다른 결제 키로 승인이 와도 카드사에 요청하지 않는다 (0.844s)\nPASS 카드사 답을 기다리는 결제에 같은 결제 키로 승인이 다시 오면 카드사에 다시 요청하지 않는다 (0.836s)\nFAIL 카드사 답을 기다리는 결제에 같은 결제 키로 승인이 다시 와도 할 수 없다고 답하지 않는다 (0.836s) | org.opentest4j.AssertionFailedError: [다시 온 승인의 답: com.example.payment.global.error.exception.InvalidPaymentTransitionException: Cannot AUTHENTICATE a payment in AUTHENTICATED status.] expected: null but was: INVALID_PAYMENT_TRANSITION\n## 같은 결제를 바꾸는 동시 기록 — 운영 구현\nFAIL 다른 결제 키로 승인 두 건이 동시에 오면 카드사에는 한 건만 승인된다 (1.055s) | org.opentest4j.AssertionFailedError: expected: 1 but was: 2\nFAIL 남은 금액을 함께 넘는 취소 두 건이 동시에 오면 나중 취소는 남은 금액보다 크다고 받지 않는다 (1.083s) | org.opentest4j.AssertionFailedError: expected: CANCEL_AMOUNT_EXCEEDS_BALANCE but was: null\nPASS 부분 취소 두 건의 기록이 겹쳐도 보정 없이 우리 남은 금액이 카드사 잔액과 같다 (2.405s)\nFAIL 같은 결제 키로 승인 두 건이 동시에 와도 카드사에는 승인을 한 번만 요청한다 (1.048s) | org.opentest4j.AssertionFailedError: expected: 1 but was: 2\nPASS 같은 Idempotency-Key 로 취소 두 건이 동시에 와도 카드사에서는 한 번만 취소된다 (1.065s)\nPASS 같은 Idempotency-Key 로 취소 두 건이 동시에 와도 취소 기록은 하나만 남는다 (1.075s)\nFAIL 알림 반영이 끝나기 전에 승인 답 기록이 겹쳐도 결제는 카드사와 같다 (1.175s) | java.lang.AssertionError: [카드사 상태 CANCELED 와 짝] Expecting Set12: [CAPTURE_CANCELED, APPROVAL_CANCELED] to contain: [APPROVED] but could not find the following element(s): [APPROVED]\nPASS 같은 결제 키로 승인 두 건이 동시에 와도 서버 오류로 답하지 않는다 (1.053s)\nFAIL 남은 금액을 함께 넘는 취소 두 건이 동시에 오면 카드사에는 한 건만 보낸다 (1.071s) | org.opentest4j.AssertionFailedError: expected: 1 but was: 2\nPASS 남은 금액을 함께 넘는 취소 두 건이 동시에 와도 카드사에서 취소된 금액은 결제 금액을 넘지 않는다 (1.074s)\n## 같은 주문의 동시 준비 — 운영 구현\nPASS 같은 주문을 다른 금액으로 동시에 준비해도 결제 금액은 먼저 준비한 금액이다 (1.039s)\nPASS 같은 주문을 같은 금액으로 동시에 두 번 준비해도 결제는 하나만 생긴다 (1.034s)\nFAIL 같은 주문을 다른 금액으로 동시에 준비하면 나중 준비는 이미 있는 주문이라고 받지 않는다 (1.023s) | org.opentest4j.AssertionFailedError: expected: DUPLICATE_ORDER but was: INTERNAL_ERROR\n## 겹쳐 온 요청 — 결제 API\nFAIL 같은 주문을 같은 금액으로 동시에 두 번 준비하면 나중 준비도 준비 응답을 받는다 (1.059s) | org.opentest4j.AssertionFailedError: expected: 201 but was: 500\nFAIL 카드사 답을 기다리는 결제에 같은 승인 요청을 다시 보내면 확인 중이라고 답한다 (0.857s) | org.opentest4j.AssertionFailedError: expected: 202 but was: 409"
    },
    {
      "id": "version",
      "title": "비교 — 변경 번호 비교",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/infrastructure/persistence/payment/comparison/VersionCheckPaymentRepository.java\nprivate void checkVersionBeforeCommit(Payment payment) {\n    Long readVersion = jdbcTemplate.queryForObject(\"select version from payment where id = ?\", Long.class, payment.getId());\n    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {\n        @Override\n        public void beforeCommit(boolean readOnly) {\n            int changed = jdbcTemplate.update(\"update payment set version = version + 1 where id = ? and version = ?\",\n                    payment.getId(), readVersion);\n            if (changed == 0) {\n                throw new InvalidPaymentTransitionException(payment.getStatus().name(), \"CHANGE_CONCURRENTLY\");\n            }\n        }\n    });\n}"
    },
    {
      "id": "versionFail",
      "title": "비교 — @Version 그대로의 실패",
      "lang": "text",
      "code": "FAIL 남은 금액을 함께 넘는 취소 두 건이 동시에 오면 나중 취소는 남은 금액보다 크다고 받지 않는다 (1.122s) | org.opentest4j.AssertionFailedError: expected: CANCEL_AMOUNT_EXCEEDS_BALANCE but was: null\nFAIL 남은 금액을 함께 넘는 취소 두 건이 동시에 오면 카드사에는 한 건만 보낸다 (1.084s) | org.opentest4j.AssertionFailedError: expected: 1 but was: 2\nFAIL 같은 결제 키로 승인 두 건이 동시에 와도 서버 오류로 답하지 않는다 (1.051s) | org.opentest4j.AssertionFailedError: [나중 승인의 답: org.springframework.orm.ObjectOptimisticLockingFailureException: Unexpected row count (expected row count 1 but was 0) [update payment set authenticated_at=?,payment_key=?,status=?,version=? where id=? and version=?] for entity [com.example.payment.domain.payment.Payment with id '9']] Expecting value to be false but\n(나머지 7개 통과)"
    },
    {
      "id": "lock",
      "title": "SpringDataPaymentRepository — 결제 줄 잠금",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/persistence/payment/SpringDataPaymentRepository.java\n// 7장: MySQL 에서는 select … for update 로 읽는다\n@Lock(LockModeType.PESSIMISTIC_WRITE)\n@Query(\"select p from Payment p where p.orderId = :orderId\")\nOptional<Payment> findLockedByOrderId(@Param(\"orderId\") String orderId);"
    },
    {
      "id": "claim",
      "title": "비교 — 결제마다 점유",
      "lang": "java",
      "code": "// src/test/java/com/example/payment/application/payment/comparison/RowClaimJobs.java\nprivate List<String> claimApprovalTargets(Instant requestedBefore) {\n    String claim = newClaim();\n    Instant now = clock.instant();\n    jdbcTemplate.update(\"update payment set claimed_by = ?, claimed_until = ? where \" + APPROVAL_TARGETS\n            + \" and (claimed_until is null or claimed_until <= ?) order by authenticated_at limit 100\",\n            claim, Timestamp.from(now.plus(CLAIM)), Timestamp.from(requestedBefore), Timestamp.from(now));\n    return claimedOrders(claim);\n}"
    },
    {
      "id": "tryLock",
      "title": "JobLockRepositoryAdapter — 작업 잠금 맡기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/infrastructure/persistence/job/JobLockRepositoryAdapter.java\n@Override\npublic boolean tryLock(String job, String owner, Instant now, Instant lockedUntil) {\n    int locked = jdbcTemplate.update(\n            \"update job_lock set locked_by = ?, locked_until = ? where name = ? and locked_until <= ?\",\n            owner, Timestamp.from(lockedUntil), job, Timestamp.from(now));\n    return locked == 1;\n}\n\n@Override\npublic void unlock(String job, String owner, Instant now) {\n    jdbcTemplate.update(\"update job_lock set locked_until = ? where name = ? and locked_by = ?\",\n            Timestamp.from(now), job, owner);\n}"
    },
    {
      "id": "prepare",
      "title": "PaymentPrepareService — 중복 거부 뒤 다시 읽기",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentPrepareService.java\npublic PaymentResult prepare(PreparePaymentCommand command) {\n    try {\n        return paymentPrepareRecorder.prepare(command);\n    } catch (DataIntegrityViolationException duplicated) {\n        return paymentPrepareRecorder.prepareAgain(command)\n                .orElseThrow(() -> duplicated);\n    }\n}"
    },
    {
      "id": "sameKey",
      "title": "PaymentCancelRecorder.request — 같은 키 취소",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentCancelRecorder.java\n// 같은 Idempotency-Key 로 이미 받은 취소가 결과를 남겼으면 그 결과를 돌려준다.\n// 아직 카드사 답을 남기지 못한 취소면 같은 키로 카드사에 다시 보낸다(5장 결정 5 — 카드사도 같은 키에는 다시 취소하지 않는다).\n// 새 취소면 받을 수 있는지 보고 카드사 답을 기다리는 취소로 남긴다\n@Transactional\npublic CancelAttempt request(CancelPaymentCommand command) {\n    Payment payment = find(command.orderId());\n    CancelRequest request = requestOf(command);\n    PaymentCancel repeated = payment.findRepeatedCancel(request).orElse(null);\n    if (Objects.isNull(repeated)) {\n        PaymentCancel cancel = payment.requestCancel(request, clock.instant());\n        return CancelAttempt.send(payment.getPaymentKey(), cancel.getAmount());\n    }\n    if (repeated.isAwaitingResult()) {\n        return CancelAttempt.send(payment.getPaymentKey(), repeated.getAmount());\n    }\n    return CancelAttempt.repeat(CancelResults.of(payment, repeated));\n}"
    },
    {
      "id": "authenticate",
      "title": "PaymentRecorder.authenticate — 같은 결제 키 승인",
      "lang": "java",
      "code": "// src/main/java/com/example/payment/application/payment/PaymentRecorder.java\n@Transactional\npublic ConfirmAttempt authenticate(ConfirmPaymentCommand command) {\n    Payment payment = find(command.orderId());\n    payment.verifyAmount(command.amount());\n    if (payment.isRequestedWith(command.paymentKey())) {\n        return ConfirmAttempt.repeat(PaymentResult.from(payment));\n    }\n    payment.authenticate(command.paymentKey(), clock.instant());\n    return ConfirmAttempt.send(payment.getOrderId(), payment.getAmount());\n}"
    },
    {
      "id": "measure",
      "title": "취소 N=30 측정 결과",
      "lang": "text",
      "code": "운영 구현(결제 줄 잠금) | 취소 N=30 #1 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=15, DONE=15} | 응답 ms 중앙 90, 최대 145 | 카드사 취소 요청 15, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n운영 구현(결제 줄 잠금) | 취소 N=30 #2 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=15, DONE=15} | 응답 ms 중앙 90, 최대 146 | 카드사 취소 요청 15, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n운영 구현(결제 줄 잠금) | 취소 N=30 #3 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=15, DONE=15} | 응답 ms 중앙 88, 최대 138 | 카드사 취소 요청 15, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n잠그지 않음 | 취소 N=30 #1 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=9, DONE=15, FAILED=6} | 응답 ms 중앙 65, 최대 77 | 카드사 취소 요청 21, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n잠그지 않음 | 취소 N=30 #2 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=10, DONE=15, FAILED=5} | 응답 ms 중앙 42, 최대 52 | 카드사 취소 요청 20, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n잠그지 않음 | 취소 N=30 #3 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=9, DONE=15, FAILED=6} | 응답 ms 중앙 51, 최대 63 | 카드사 취소 요청 21, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n상태 조건 UPDATE, 어긋나면 409 | 취소 N=30 #1 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=6, DONE=15, FAILED=9} | 응답 ms 중앙 118, 최대 162 | 카드사 취소 요청 24, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n상태 조건 UPDATE, 어긋나면 409 | 취소 N=30 #2 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=6, DONE=15, FAILED=9} | 응답 ms 중앙 105, 최대 136 | 카드사 취소 요청 24, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n상태 조건 UPDATE, 어긋나면 409 | 취소 N=30 #3 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=6, DONE=15, FAILED=9} | 응답 ms 중앙 106, 최대 139 | 카드사 취소 요청 24, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n변경 번호 비교, 어긋나면 409 | 취소 N=30 #1 | {DONE=1, INVALID_PAYMENT_TRANSITION=29} | 응답 ms 중앙 77, 최대 103 | 카드사 취소 요청 3, 취소 3, 카드사 잔액 12000, 우리 남은 금액 14000\n변경 번호 비교, 어긋나면 409 | 취소 N=30 #2 | {DONE=1, INVALID_PAYMENT_TRANSITION=29} | 응답 ms 중앙 39, 최대 55 | 카드사 취소 요청 3, 취소 3, 카드사 잔액 12000, 우리 남은 금액 14000\n변경 번호 비교, 어긋나면 409 | 취소 N=30 #3 | {DONE=2, INVALID_PAYMENT_TRANSITION=28} | 응답 ms 중앙 24, 최대 50 | 카드사 취소 요청 3, 취소 3, 카드사 잔액 12000, 우리 남은 금액 13000\n@Version 그대로, 어긋나면 그대로 오류 | 취소 N=30 #1 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=7, DONE=15, FAILED=8} | 응답 ms 중앙 97, 최대 136 | 카드사 취소 요청 23, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n@Version 그대로, 어긋나면 그대로 오류 | 취소 N=30 #2 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=10, DONE=15, FAILED=5} | 응답 ms 중앙 96, 최대 113 | 카드사 취소 요청 20, 취소 15, 카드사 잔액 0, 우리 남은 금액 0\n@Version 그대로, 어긋나면 그대로 오류 | 취소 N=30 #3 | {CANCEL_AMOUNT_EXCEEDS_BALANCE=10, DONE=15, FAILED=5} | 응답 ms 중앙 65, 최대 81 | 카드사 취소 요청 20, 취소 15, 카드사 잔액 0, 우리 남은 금액 0"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "source": {"id": "find", "lines": [[2, 4]], "caption": "승인 기록(`PaymentRecorder`), 취소 기록(`PaymentCancelRecorder`), 알림 반영(`PaymentWebhookRecorder`) 셋 모두 결제를 주문번호로 그냥 읽어서 바꿉니다."},
      "title": "결제를 잠그지 않고 읽어 바꾼다",
      "detail": [
        "7장 출발 코드는 6장 완성 코드 그대로입니다. 승인 기록(`PaymentRecorder`), 취소 기록(`PaymentCancelRecorder`), 알림 반영(`PaymentWebhookRecorder`)이 짧은 트랜잭션이고, 셋 모두 결제를 주문번호로 그냥 읽어서 바꿉니다.",
        "취소는 받을 수 있는 금액을 결제가 가진 취소 줄들의 합으로 계산합니다. 주기 작업(승인 보정, 취소 보정, 받은 알림 처리)은 서버마다 `@Scheduled`로 돌고, 서버끼리 나누는 장치는 없습니다."
      ],
      "note": "이 장에서 \"서버가 여러 대\"는 시험 JVM 안에 결제 서버를 한 대 더 띄워 재현합니다. 두 서버는 같은 MySQL과 같은 Mock PG를 씁니다. 그림은 겹친 두 요청을 서버 A·B로 나눠 그렸습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "10000원 취소",
          "description": "클라이언트 A가 서버 A에 10000원 취소를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "request",
          "label": "주문번호로 그냥 읽기",
          "description": "서버 A가 결제를 잠그지 않고 주문번호로 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "REQUESTED 10000원",
          "description": "서버 A가 10000원 요청 줄을 남기고 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "요청 줄 10000원",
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
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "취소",
          "description": "서버 A가 트랜잭션 밖에서 Mock PG에 취소를 보낸다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "취소됨",
          "description": "Mock PG가 취소됐다고 답한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "서버 A가 끝난 취소로 기록해 남은 금액이 5000원이 된다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "남은 금액 5000원",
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
          "from": "srvA",
          "to": "c1",
          "kind": "response",
          "label": "200",
          "description": "서버 A가 클라이언트 A에 200으로 답한다"
        }
      ]
    },
    {
      "id": "s2",
      "source": {"id": "overTest", "lines": [[12, 12], [14, 18]], "caption": "취소 A가 요청 줄을 남기다 붙잡힌 사이 취소 B도 A의 요청 줄을 보지 못하고 같은 줄을 남겨, B는 \"남은 금액보다 큼\"을 받지 않고 PG까지 갑니다."},
      "title": "남은 금액을 함께 넘는 취소 두 건이 모두 PG로 간다",
      "detail": [
        "15000원 결제에 10000원 취소 두 건이 겹치면, 취소 A가 요청 줄을 남기다 붙잡힌 사이 취소 B도 A의 요청 줄을 보지 못하고 같은 줄을 남깁니다. B는 \"남은 금액보다 큼\"을 받지 않고 PG까지 갑니다.",
        "결제 금액을 넘는 취소를 막은 것은 Mock PG의 잔액 검사입니다. PG가 B를 403 `NOT_CANCELABLE_AMOUNT`로 거절해 A는 `DONE`, B는 `FAILED`로 기록되고 둘 다 200을 받습니다."
      ],
      "note": "겹치는 순간은 MySQL 트리거로 고정했습니다. 트리거가 먼저 보낸 요청의 기록 한 건을 그 줄의 잠금을 쥔 채 `do sleep(1)`로 1초 붙잡습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "취소 A 10000원",
          "description": "클라이언트 A가 서버 A에 10000원 취소 A를 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "취소 B 10000원",
          "description": "클라이언트 B가 같은 결제의 10000원 취소 B를 서버 B에 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "REQUESTED 10000원",
          "description": "서버 A가 요청 줄을 남기다 트리거에 1초 붙잡힌다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "A 요청 줄",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "트리거가 1초 붙잡음",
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
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "잠그지 않고 읽기",
          "description": "서버 B가 A의 커밋 전에 결제를 잠그지 않고 읽는다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "REQUESTED 10000원",
          "description": "서버 B가 A의 요청 줄을 보지 못해 자기 요청 줄을 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "요청 줄 두 개",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "B는 A의 줄을 못 봄",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "5",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "취소 A",
          "description": "서버 A가 Mock PG에 취소 A를 보낸다"
        },
        {
          "id": "e7",
          "time": "5",
          "from": "srvB",
          "to": "pg",
          "kind": "request",
          "label": "취소 B",
          "description": "서버 B도 \"남은 금액보다 큼\" 없이 Mock PG에 취소 B를 보낸다"
        },
        {
          "id": "e8",
          "time": "6",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "취소됨",
          "description": "Mock PG가 취소 A를 취소한다"
        },
        {
          "id": "e9",
          "time": "7",
          "from": "pg",
          "to": "srvB",
          "kind": "error",
          "label": "403 NOT_CANCELABLE_AMOUNT",
          "description": "Mock PG의 잔액 검사가 취소 B를 `NOT_CANCELABLE_AMOUNT`로 거절한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 검사가 막음",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e10",
          "time": "8",
          "from": "srvA",
          "to": "c1",
          "kind": "response",
          "label": "200",
          "description": "서버 A가 클라이언트 A에 200으로 답한다"
        },
        {
          "id": "e11",
          "time": "8",
          "from": "srvB",
          "to": "c2",
          "kind": "response",
          "label": "200",
          "description": "서버 B도 \"남은 금액보다 큼\" 대신 답을 돌려준다"
        },
        {
          "id": "e12",
          "time": "9",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "A DONE · B FAILED",
          "description": "결제에는 끝난 취소 A와 실패한 취소 B가 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "A 끝남·B 실패",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "PG까지 감",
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
      "source": {"id": "startFail", "lines": [[15, 15], [18, 18], [21, 21]], "caption": "PG는 `CANCELED`인데 결제는 `APPROVED`로 남았고, 같은 결제 키로 승인 두 건이 겹치면 PG 승인 요청이 2번 갔습니다."},
      "title": "승인 답 기록이 알림 반영을 덮어쓴다",
      "detail": [
        "승인 답을 붙잡은 사이 가맹점 관리 화면의 전액 취소 알림을 반영하던 기록이 있었는데, 그 반영이 커밋되기 전에 읽은 승인 답 기록이 뒤에 커밋되면서 결제를 승인으로 덮어썼습니다. PG는 `CANCELED`인데 결제는 `APPROVED`로 남았습니다.",
        "같은 결제 키로 승인 두 건이 겹치면 PG 승인 요청이 2번 갔고, 다른 결제 키 둘이면 PG에 승인이 2건 남았습니다. 같은 결제를 바꾸는 동시 기록 계약 11개 중 6개가 실패했습니다."
      ],
      "note": "승인 답 붙잡기는 6장에서 만든 Mock PG의 시험용 조작입니다.",
      "enter": {
        "nodes": {
          "c1": {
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
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          "from": "srvA",
          "to": "db",
          "kind": "request",
          "label": "알림 반영이 읽음",
          "description": "알림 반영이 전액 취소 알림을 반영하려고 결제를 읽는다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "승인 답 기록이 읽음",
          "description": "승인 답 기록도 커밋 전의 결제를 잠그지 않고 읽는다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "승인 취소로",
          "description": "알림 반영이 결제를 승인 취소로 바꿔 커밋한다",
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
          "id": "e4",
          "time": "3",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "승인 답 기록이 뒤에 커밋하며 결제를 `APPROVED`로 덮어쓴다",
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
                    "label": "PG는 CANCELED",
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
      "source": {"id": "startFail", "lines": [[3, 3], [5, 5], [8, 8]], "caption": "서버 두 대가 같은 때 주기 작업을 돌리자, 승인 보정과 취소 보정에서 결제마다 PG 조회가 2번씩([2, 2, 2]) 갔습니다."},
      "title": "서버 두 대가 같은 주기 작업을 함께 돈다",
      "detail": [
        "서버 두 대가 같은 때 주기 작업을 돌리자, 결과 모름 결제 세 건의 승인 보정과 결과 모름 취소 세 건의 취소 보정에서 결제마다 PG 조회가 2번씩([2, 2, 2]) 갔습니다. 4장 비교 구현 망취소는 결제마다 PG 취소를 2번 보냈습니다. 결과(승인, 남은 금액)는 모두 PG와 맞았습니다.",
        "PG 답을 기다리는 결제에 같은 결제 키로 다시 온 승인은 409였고, 같은 주문의 준비가 동시에 오면 나중 준비가 주문번호 중복 거부를 그대로 받아 500으로 끝났습니다."
      ],
      "note": "두 서버는 래치로 같은 때 주기 작업을 시작하고, PG는 조회와 취소에 0.5초 늦게 답해서 한 서버가 끝나기 전에 다른 서버도 시작하게 했습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "srvA",
          "to": "db",
          "kind": "request",
          "label": "결과 모름 결제 고르기",
          "description": "서버 A가 결과 모름 결제를 골라 보정을 시작한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "결과 모름 결제 고르기",
          "description": "서버 B도 같은 때 같은 결과 모름 결제를 고른다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "조회",
          "description": "서버 A가 Mock PG에 결제를 조회한다"
        },
        {
          "id": "e4",
          "time": "2",
          "from": "srvB",
          "to": "pg",
          "kind": "request",
          "label": "조회",
          "description": "서버 B도 같은 결제를 Mock PG에 조회한다"
        },
        {
          "id": "e5",
          "time": "3",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "같은 결제를 두 번",
          "description": "Mock PG가 같은 결제의 조회를 두 번 받는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "같은 결제를 두 번",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "4",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "DONE",
          "description": "Mock PG가 서버 A에 `DONE`으로 답한다"
        },
        {
          "id": "e7",
          "time": "4",
          "from": "pg",
          "to": "srvB",
          "kind": "response",
          "label": "DONE",
          "description": "Mock PG가 서버 B에도 `DONE`으로 답한다"
        },
        {
          "id": "e8",
          "time": "5",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "APPROVE",
          "description": "서버 A가 승인으로 보정해 결과는 PG와 맞는다",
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
                    "label": "결과는 PG와 맞음",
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
      "source": {"id": "lock", "lines": [[2, 5]], "caption": "같은 결제를 바꾸는 기록(승인 앞뒤, 취소, 보정, 알림 반영)이 결제 줄을 `select … for update`로 잠그고 읽습니다."},
      "title": "결정 1. 결제를 바꾸는 기록은 결제 줄을 잠그고 읽는다",
      "detail": [
        "이 장에서는 같은 결제를 바꾸는 기록(승인 앞뒤, 취소, 보정, 알림 반영)이 결제 줄을 `select … for update`로 잠그고 읽기로 했습니다. PG 호출은 2장에서 트랜잭션 밖으로 나가 있어서, 잠금은 기록하는 짧은 트랜잭션 동안만 쥡니다.",
        "취소 B는 `findByOrderIdForUpdate`에서 A의 커밋을 기다렸다가 취소 목록을 읽습니다. 받을 수 있는 금액은 15000 − 10000 = 5000원이라 `CancelAmountExceedsBalanceException`으로 거부되고, PG에는 가지 않습니다."
      ],
      "note": "비용: 같은 결제에 겹친 요청이 순서대로 기다립니다. 1000원 부분 취소 30개를 한꺼번에 보낸 측정에서 응답 중앙값이 잠그지 않을 때의 약 두 배가 되었습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "active",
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
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "취소 A 10000원",
          "description": "클라이언트 A가 서버 A에 10000원 취소 A를 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "취소 B 10000원",
          "description": "클라이언트 B가 서버 B에 10000원 취소 B를 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "request",
          "label": "for update",
          "description": "서버 A가 `findByOrderIdForUpdate`로 결제 줄을 잠근다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "A가 잠금",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "2",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "for update",
          "description": "서버 B는 같은 결제 줄에서 A의 커밋을 기다린다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "잠금 대기",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "3",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "REQUESTED 10000원",
          "description": "서버 A가 10000원 요청 줄을 남기고 커밋해 잠금을 푼다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "커밋, 잠금 풀림",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "4",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "취소",
          "description": "서버 A가 잠금 없이 Mock PG에 취소를 보낸다"
        },
        {
          "id": "e7",
          "time": "4",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "취소 목록 읽기",
          "description": "서버 B가 잠금을 얻고 A의 요청 줄까지 든 취소 목록을 읽는다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "5000원만 남음",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e8",
          "time": "5",
          "from": "srvB",
          "to": "c2",
          "kind": "error",
          "label": "409 남은 금액보다 큼",
          "description": "서버 B가 PG에 보내기 전에 409 남은 금액보다 큼으로 답한다"
        },
        {
          "id": "e9",
          "time": "6",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "취소됨",
          "description": "Mock PG가 취소 A를 취소한다"
        },
        {
          "id": "e10",
          "time": "7",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "다시 잠그고 DONE",
          "description": "서버 A가 결제 줄을 다시 잠그고 끝난 취소로 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "남은 금액 5000원",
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
      "source": {"id": "version", "lines": [[7, 11]], "caption": "변경 번호 비교는 커밋 직전에 `update … where version = 읽은 번호`로 번호가 같을 때만 올리고, 어긋나면 409로 답합니다."},
      "title": "비교. 변경 번호 비교는 PG에 보낸 뒤의 답 기록을 되돌린다",
      "detail": [
        "변경 번호 비교는 커밋 직전에 `update … where version = 읽은 번호`로 번호가 같을 때만 올리고, 어긋나면 409로 답합니다. 취소 줄만 더하는 기록에서도 번호를 올리는 `OPTIMISTIC_FORCE_INCREMENT`와 같은 동작이고, 11개 중 **2개가 실패**했습니다.",
        "첫 5000원 취소가 PG 답(0.3초 뒤)을 기다리는 동안 두 번째 5000원 취소가 요청 줄을 남기다 1초 붙잡히고, 그사이 온 첫 취소의 답 기록이 번호 충돌로 409가 되어 되돌려졌습니다. 우리 남은 금액 10000원과 PG 잔액 5000원이 어긋났습니다."
      ],
      "note": "상태 조건 UPDATE는 결제 상태가 그대로인 취소 요청에서 조건이 늘 맞아 11개 중 3개가 실패했습니다. 두 비교 모두 충돌을 그대로 드러내려고 재시도를 넣지 않았습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "첫 5000원 취소",
          "description": "클라이언트 A가 첫 5000원 취소를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "요청 줄 · 번호 올림",
          "description": "서버 A가 요청 줄을 남기며 변경 번호를 올린다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "취소",
          "description": "서버 A가 Mock PG에 취소를 보내고 답을 기다린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "두 번째 5000원 취소",
          "description": "그사이 클라이언트 B가 두 번째 5000원 취소를 보낸다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "요청 줄 · 번호 올림",
          "description": "서버 B가 번호를 올린 요청 줄을 남기다 1초 붙잡힌다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "두 번째 기록",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "트리거가 1초 붙잡음",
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
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "취소됨",
          "description": "Mock PG가 첫 취소를 마쳐 PG 잔액이 5000원이 된다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 5000원",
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
          "from": "srvA",
          "to": "db",
          "kind": "error",
          "label": "답 기록 번호 충돌",
          "description": "서버 A의 답 기록이 번호 충돌로 되돌려져 취소가 요청 상태로 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "요청 상태로 남음",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "PG와 어긋남",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e8",
          "time": "8",
          "from": "srvA",
          "to": "c1",
          "kind": "error",
          "label": "409",
          "description": "PG는 취소했는데 클라이언트 A는 409를 받는다"
        }
      ]
    },
    {
      "id": "s7",
      "source": {"id": "versionFail", "lines": [[1, 3]], "caption": "취소 요청은 `payment_cancel`에 줄을 더할 뿐 결제 줄을 바꾸지 않아서 버전이 오르지 않고, 같은 결제 키 승인 둘에서는 나중 승인이 `ObjectOptimisticLockingFailureException`으로 500을 받았습니다."},
      "title": "비교. @Version 그대로는 취소 줄을 보지 못한다",
      "detail": [
        "결제에 JPA `@Version`을 그대로 둔 비교는 11개 중 **4개가 실패**했습니다. 취소 요청은 `payment_cancel`에 줄을 더할 뿐 결제 줄을 바꾸지 않아서 버전이 오르지 않고, 남은 금액을 함께 넘는 취소 둘이 모두 PG로 갔습니다.",
        "같은 결제 키 승인 둘은 PG 요청은 한 번이었지만, 나중 승인이 `ObjectOptimisticLockingFailureException`으로 500을 받았습니다. 변경 번호 비교는 충돌을 409로 바꿔 답하고, `@Version` 그대로는 그 예외를 그대로 둡니다."
      ],
      "note": "Hibernate 문서도 버전이 \"automatically incremented or updated each time the entity is updated\"라고 적고 있습니다. Redis 분산 잠금은 연재 목차에 Redis를 쓰는 장이 없어 구현하지 않았습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "취소 A 10000원",
          "description": "클라이언트 A가 10000원 취소 A를 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "취소 B 10000원",
          "description": "클라이언트 B가 10000원 취소 B를 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "취소 줄만 더함",
          "description": "서버 A가 `payment_cancel`에 취소 줄만 더한다"
        },
        {
          "id": "e4",
          "time": "2",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "취소 줄만 더함",
          "description": "서버 B도 취소 줄만 더한다"
        },
        {
          "id": "e5",
          "time": "3",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "버전 그대로",
          "description": "결제 줄이 바뀌지 않아 `@Version`이 오르지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "버전 그대로",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "결제 줄은 안 바뀜",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "4",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "취소 A",
          "description": "서버 A가 Mock PG에 취소 A를 보낸다"
        },
        {
          "id": "e7",
          "time": "4",
          "from": "srvB",
          "to": "pg",
          "kind": "request",
          "label": "취소 B",
          "description": "서버 B도 충돌 없이 Mock PG에 취소 B를 보낸다"
        },
        {
          "id": "e8",
          "time": "5",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "넘는 취소가 도착",
          "description": "남은 금액을 넘는 취소가 PG에 도착한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "넘는 취소가 도착",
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
      "source": {"id": "authenticate", "lines": [[6, 8]], "caption": "운영 구현은 결과를 남긴 결제뿐 아니라 PG 답을 기다리는 결제도 포함하는 `isRequestedWith`로 판단해, 같은 결제 키로 다시 온 승인은 PG를 부르지 않습니다."},
      "title": "결정 2. PG 답을 기다리는 결제에 다시 온 같은 승인은 202",
      "detail": [
        "이 장에서는 PG 답을 기다리는 결제(`AUTHENTICATED`)에 같은 결제 키로 승인이 다시 오면, PG를 부르지 않고 4장의 결과 모름처럼 202 확인 중으로 답하기로 했습니다. 다른 결제 키는 지금처럼 409입니다.",
        "같은 결제 키는 이미 PG에 보낸 요청이라 결과를 모르는 결제와 클라이언트에게 같은 뜻이기 때문입니다. 운영 구현은 결과를 남긴 결제뿐 아니라 PG 답을 기다리는 결제도 포함하는 `isRequestedWith`로 판단합니다."
      ],
      "note": "비용: 202 응답에는 승인 결과가 없어 클라이언트가 결제 조회(`GET /api/v1/payments/{orderId}`)로 다시 확인해야 합니다. 첫 요청을 기다리는 비교도 계약 4개를 모두 통과했지만, 요청 하나가 PG 연결과 읽기 시간 제한까지 붙잡힙니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "승인",
          "description": "클라이언트 A가 서버 A에 승인을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "AUTHENTICATED",
          "description": "서버 A가 결제를 `AUTHENTICATED`로 남긴다",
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
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "서버 A가 Mock PG에 승인을 보내고 PG는 0.8초 뒤에 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "처리 중",
                    "tone": "new"
                  },
                  {
                    "id": "pg-n",
                    "label": "0.8초 뒤 답",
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
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "같은 결제 키로 다시",
          "description": "PG가 처리 중일 때 클라이언트 B가 같은 결제 키로 승인을 다시 보낸다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "이미 요청한 결제?",
          "description": "서버 B가 이 결제 키로 이미 승인을 요청한 결제인지 본다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "srvB",
          "to": "c2",
          "kind": "response",
          "label": "202 확인 중",
          "description": "서버 B가 PG를 부르지 않고 202 확인 중으로 답한다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "승인됨",
          "description": "Mock PG가 서버 A에 승인됐다고 답한다",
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
          "id": "e8",
          "time": "8",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "APPROVED",
          "description": "서버 A가 결제를 `APPROVED`로 기록한다",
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
      "source": {"id": "prepare", "lines": [[3, 8]], "caption": "같은 주문의 준비가 동시에 오면 주문번호 중복 거부를 잡아, 새 트랜잭션에서 먼저 남은 결제를 다시 읽고 3장 규칙대로 답합니다."},
      "title": "결정 3. 같은 주문의 동시 준비는 중복 거부를 잡아 다시 읽는다",
      "detail": [
        "이 장에서는 같은 주문의 준비가 동시에 오면 주문번호 중복 거부(`uk_payment_order_id`)를 잡아, 새 트랜잭션에서 먼저 남은 결제를 다시 읽고 3장 규칙대로 답하기로 했습니다. 금액이 같으면 그 결제(201), 다르면 이미 있는 주문(409)입니다.",
        "결정 1의 잠금으로는 막을 수 없습니다. 준비가 동시에 올 때는 잠글 결제 줄이 아직 없기 때문입니다. 중복 거부가 난 트랜잭션은 이미 되돌리기로 표시되어서, 준비 기록을 `PaymentPrepareRecorder`라는 다른 빈으로 옮겼습니다."
      ],
      "note": "비용: 겹친 나중 준비가 저장에 실패하고 되돌린 뒤 한 번 더 읽습니다. MySQL 이름 잠금(`GET_LOCK`) 비교도 계약 4개를 모두 통과했지만, 준비 한 건에 연결이 둘 듭니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "결제 없음",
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
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "준비 A",
          "description": "클라이언트 A가 서버 A에 준비 A를 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "준비 B",
          "description": "클라이언트 B가 같은 주문번호로 서버 B에 준비 B를 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "새 결제 저장",
          "description": "서버 A가 새 결제를 남기다 트리거에 1초 붙잡힌다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "A 저장 중",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "트리거가 1초 붙잡음",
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
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "주문번호로 찾기: 없음",
          "description": "서버 B가 주문번호로 찾지만 첫 결제가 아직 보이지 않는다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "srvB",
          "to": "db",
          "kind": "error",
          "label": "uk_payment_order_id 중복",
          "description": "서버 B의 저장이 `uk_payment_order_id` 중복으로 거부돼 트랜잭션이 되돌려진다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "트랜잭션 1 되돌림",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "5",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "새 트랜잭션에서 다시 읽기",
          "description": "서버 B가 새 트랜잭션에서 먼저 남은 결제를 다시 읽는다"
        },
        {
          "id": "e7",
          "time": "6",
          "from": "srvA",
          "to": "c1",
          "kind": "response",
          "label": "201",
          "description": "서버 A가 클라이언트 A에 201로 답한다"
        },
        {
          "id": "e8",
          "time": "6",
          "from": "srvB",
          "to": "c2",
          "kind": "response",
          "label": "201 같은 금액",
          "description": "금액이 같아 서버 B도 그 결제로 201을 답한다"
        },
        {
          "id": "e9",
          "time": "7",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "결제 하나",
          "description": "결제는 하나만 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "결제 하나",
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
      "source": {"id": "sameKey", "lines": [[7, 9], [14, 15]], "caption": "나중 취소는 결제 줄에서 기다렸다가 앞 취소가 남긴 요청 줄을 찾고, 아직 PG 답을 남기지 못한 취소면 같은 키로 PG에 다시 보냅니다."},
      "title": "결정 4. 같은 키 동시 취소는 잠금 뒤 5장 규칙으로",
      "detail": [
        "이 장에서는 같은 `Idempotency-Key`로 동시에 온 취소를 결정 1의 잠금 뒤 5장 규칙(같은 키로 다시 온 요청)대로 처리하기로 했습니다. 코드는 바꾸지 않았고, 테스트로 확인했습니다.",
        "출발 코드에서는 나중 취소가 `uk_payment_cancel_idempotency_key` 중복으로 내부 오류를 받았습니다. 잠금이 들어가면 나중 취소는 결제 줄에서 기다렸다가 앞 취소가 남긴 요청 줄을 찾고, 아직 PG 답을 남기지 못한 취소면 같은 키로 PG에 다시 보냅니다."
      ],
      "note": "비용: 8번 반복에서 매번 PG 취소 요청은 2번, 실제 취소는 1번이었습니다. PG가 같은 키에 다시 취소하지 않는다는 5장의 가정에 기댑니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "같은 키 취소",
          "description": "클라이언트 A가 서버 A에 취소를 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "c2",
          "to": "srvB",
          "kind": "request",
          "label": "같은 키 취소",
          "description": "클라이언트 B가 같은 `Idempotency-Key`로 서버 B에 취소를 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "잠그고 요청 줄",
          "description": "서버 A가 결제 줄을 잠그고 요청 줄을 남기는 동안 서버 B가 기다린다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "잠금 대기",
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
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "같은 키로 취소",
          "description": "서버 A가 Mock PG에 같은 키로 취소를 보낸다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "srvB",
          "to": "db",
          "kind": "request",
          "label": "같은 키 요청 줄 찾음",
          "description": "서버 B가 잠금을 얻고 같은 키의 요청 줄을 찾는다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": []
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "5",
          "from": "srvB",
          "to": "pg",
          "kind": "request",
          "label": "같은 키로 다시",
          "description": "서버 B가 5장 규칙대로 같은 키로 PG에 다시 보낸다"
        },
        {
          "id": "e7",
          "time": "6",
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "실제 취소 1번",
          "description": "Mock PG는 같은 키를 실제로 한 번만 취소한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "실제 취소 1번",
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
          "from": "srvB",
          "to": "c2",
          "kind": "response",
          "label": "끝난 10000원 취소",
          "description": "서버 B가 끝난 10000원 취소로 답한다"
        }
      ]
    },
    {
      "id": "s11",
      "source": {"id": "tryLock", "lines": [[3, 7]], "caption": "맡기는 \"맡은 시간이 지났을 때만 바꾼다\"는 UPDATE 한 문장이라, 나중 문장은 이미 바뀐 줄을 다시 보고 0줄을 바꿉니다."},
      "title": "결정 5. 주기 작업은 작업 잠금으로 서버 한 대만 돈다",
      "detail": [
        "이 장에서는 주기 작업(승인·취소 보정, 받은 알림 처리)을 작업 잠금 테이블(`job_lock`)로 한 번에 서버 한 대만 돌리기로 했습니다. 맡기는 \"맡은 시간이 지났을 때만 바꾼다\"는 UPDATE 한 문장이라, 나중 문장은 이미 바뀐 줄을 다시 보고 0줄을 바꿉니다.",
        "못 맡은 서버는 기다리지 않고 이번 주기를 넘깁니다. 다 돌면, 도중에 실패해도 `locked_until`을 그때로 당겨 다음 주기에 아무 서버나 맡게 합니다."
      ],
      "note": "비용: 한 작업을 서버끼리 나눠 돌릴 수 없고, 작업을 맡은 서버가 죽으면 `locked_until`까지 그 작업이 멈춥니다. 맡는 시간(`payment.job-lock.lease`)은 15분입니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "active",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVAL_UNKNOWN",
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
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "job_lock 맡기",
          "description": "서버 A가 `job_lock` 줄을 맡아 1줄을 바꾼다",
          "apply": {
            "nodes": {
              "srvA": {
                "items": [
                  {
                    "id": "srvA-b",
                    "label": "1줄 바꿈",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "1",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "job_lock 맡기",
          "description": "서버 B는 0줄을 바꿔 기다리지 않고 이번 주기를 넘긴다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "0줄, 이번 주기 넘김",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "결제마다 조회",
          "description": "서버 A만 결과 모름 결제마다 Mock PG에 조회한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "DONE",
          "description": "Mock PG가 `DONE`으로 답한다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "APPROVE",
          "description": "서버 A가 결제를 승인으로 보정한다",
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
          "time": "5",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "locked_until 당김",
          "description": "서버 A가 다 돌고 `locked_until`을 그때로 당긴다",
          "apply": {
            "nodes": {
              "srvA": {
                "items": []
              }
            }
          }
        }
      ]
    },
    {
      "id": "s12",
      "source": {"id": "claim", "lines": [[5, 8]], "caption": "결제·알림마다 점유 시각을 두는 비교는 대상 줄에 `claimed_by`, `claimed_until`을 조건부 UPDATE로 먼저 적고 자기가 맡은 줄만 처리합니다."},
      "title": "비교. 결제마다 점유해도 더 빠르지 않았다",
      "detail": [
        "결제·알림마다 점유 시각을 두는 비교는 대상 줄에 `claimed_by`, `claimed_until`을 조건부 UPDATE로 먼저 적고 자기가 맡은 줄만 처리합니다. 계약 6개를 모두 통과했습니다.",
        "결과 모름 결제 20건을 서버 1·2·3대가 같은 때 보정한 측정에서 PG 조회 횟수는 작업 잠금 20/20/20, 나누지 않음 20/40/60, 결제마다 점유 20/20/20이었습니다. 주기 한 번에 걸린 시간은 구현과 서버 수에 상관없이 2263~2584ms였습니다."
      ],
      "note": "점유 비교는 첫 서버가 한 번에 100건까지 맡아 20건을 모두 가져갔을 것입니다(서버별로 맡은 건수는 기록하지 않았습니다). 나눠 갖는 효과는 대상이 맡는 단위보다 많아야 나옵니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "결과 모름 20건",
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
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "claimed_by 적기",
          "description": "서버 A가 대상 결제 줄에 `claimed_by`를 조건부 UPDATE로 적는다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "claimed_by 적기",
          "description": "서버 B도 같은 때 `claimed_by`를 적으려 한다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "맡은 줄만 처리",
          "description": "서버마다 자기가 맡은 줄만 처리한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "맡은 줄만 처리",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "맡은 결제 조회",
          "description": "서버 A가 맡은 결제를 Mock PG에 조회한다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "pg",
          "to": "srvA",
          "kind": "response",
          "label": "결과",
          "description": "Mock PG가 조회 결과로 답한다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "srvA",
          "to": "db",
          "kind": "data",
          "label": "보정 기록",
          "description": "서버 A가 보정을 기록하고 PG 조회는 20번으로 작업 잠금과 같다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "PG 조회 20번",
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
      "source": {"id": "measure", "lines": [[1, 6], [13, 15]], "caption": "1000원 부분 취소 30개를 한꺼번에 보내자 결제 줄 잠금만 PG 취소 요청이 정확히 **15**였고, 잠그지 않음과 `@Version` 그대로는 20~23이 PG로 갔습니다."},
      "title": "같은 결제에 1000원 취소 30개를 보낸 측정",
      "detail": [
        "출발 코드에서 실패하던 15개가 모두 통과했고, 전체 테스트는 6장의 511개에서 **561개**가 되었습니다. 기본 테스트에 둔 비교 셋(첫 요청 기다리기, 이름 잠금, 결제마다 점유)도 계약을 모두 통과했습니다.",
        "승인된 15000원 결제에 1000원 부분 취소 30개를 한꺼번에 보내자, 결제 줄 잠금만 PG 취소 요청이 정확히 **15**였습니다. 잠그지 않음과 `@Version` 그대로는 20~23이 PG로 가서 넘친 5~8개를 PG가 거절했습니다. 응답 중앙값은 결제 줄 잠금 88~90ms, 잠그지 않음 42~65ms였습니다."
      ],
      "note": "연결 풀은 기본값 10개라 N=30이어도 한 번에 기록하는 요청은 10개까지입니다. 트리거로 겹침을 고정하지 않고 PG는 바로 답하며, 전체를 한 번 실행한 값입니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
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
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "c1",
          "to": "srvA",
          "kind": "request",
          "label": "1000원 취소 30개",
          "description": "15000원 결제에 1000원 취소 30개를 한꺼번에 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "srvA",
          "to": "db",
          "kind": "request",
          "label": "for update 차례로",
          "description": "취소들이 `for update`로 결제 줄에서 차례로 기다린다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "결제 줄에서 순서대로",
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
          "from": "srvA",
          "to": "pg",
          "kind": "request",
          "label": "남은 금액 안의 15개",
          "description": "남은 금액 안의 15개만 Mock PG로 간다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "srvA",
          "to": "c1",
          "kind": "error",
          "label": "15개는 보내기 전에 거부",
          "description": "나머지 15개는 PG에 보내기 전에 거부된다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "남은 금액 = PG 잔액",
          "description": "우리 남은 금액이 PG 잔액과 같다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "남은 금액=PG",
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
        "잠금 대기 시간을 정하지 않았습니다. MySQL `innodb_lock_wait_timeout`은 기본값 50초라, 같은 결제에 겹친 기록은 최대 50초까지 기다린 뒤 오류를 받을 수 있습니다. 교착 상태도 시험하지 않았습니다.",
        "작업을 맡은 서버가 죽으면 맡는 시간(15분)이 지날 때까지 보정과 알림 처리가 멈춥니다. 보정 한 주기는 최악이면 20분으로 맡는 시간보다 길어, 그때는 두 서버가 같은 작업을 함께 돌 수 있습니다."
      ],
      "note": "서버 여러 대는 한 JVM 안의 두 앱으로만 재현했습니다. 서버 사이 네트워크나 DB 연결이 끊기는 경우는 다루지 않았습니다.",
      "enter": {
        "nodes": {
          "c1": {
            "status": "idle",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": []
          },
          "c2": {
            "status": "idle",
            "items": []
          },
          "srvA": {
            "status": "idle",
            "items": []
          },
          "srvB": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "job_lock: 서버 A",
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
          "from": "srvA",
          "to": "srvA",
          "kind": "control",
          "label": "맡은 채 죽으면?",
          "description": "작업을 맡은 서버 A가 죽으면 `locked_until`까지 작업이 멈춘다",
          "apply": {
            "nodes": {
              "srvA": {
                "items": [
                  {
                    "id": "srvA-b",
                    "label": "맡은 채 죽으면?",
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
          "from": "srvB",
          "to": "db",
          "kind": "data",
          "label": "job_lock 맡기",
          "description": "서버 B는 맡는 시간 15분이 지날 때까지 `job_lock`을 맡지 못한다",
          "apply": {
            "nodes": {
              "srvB": {
                "items": [
                  {
                    "id": "srvB-b",
                    "label": "0줄, 못 맡음",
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
      "잠그지 않고 읽어 바꾸고 주기 작업이 서버마다 도는 출발 코드에서는 7장 테스트 27개 중 15개가 실패했습니다.",
      "같은 결제를 바꾸는 기록은 결제 줄을 `select … for update`로 잠급니다. `@Version` 그대로는 취소 줄을 더하는 기록을 보지 못했고, 강제로 번호를 올린 비교는 PG에 보낸 뒤의 답 기록을 409로 되돌려 남은 금액이 PG와 어긋났습니다.",
      "PG 답을 기다리는 결제에 같은 결제 키로 다시 온 승인은 PG를 부르지 않고 202 확인 중으로 답합니다. 4장의 결과 모름과 같은 답입니다.",
      "같은 주문의 동시 준비는 주문번호 중복 거부를 잡아 새 트랜잭션에서 다시 읽고 201 또는 409로 답합니다. 아직 없는 줄은 잠글 수 없기 때문입니다.",
      "같은 키 동시 취소는 코드를 바꾸지 않고 결제 줄 잠금 뒤 5장 규칙으로 풀렸습니다.",
      "주기 작업은 작업 잠금 테이블로 한 번에 서버 한 대만 돕니다. 서버 3대에서 나누지 않으면 PG 조회가 60번이었고, 작업 잠금은 20번이었습니다."
    ],
    "commands": [
      "update job_lock set locked_by = ?, locked_until = ? where name = ? and locked_until <= ?",
      "./gradlew clean check",
      "./gradlew knownFailingTest",
      "./gradlew concurrencyMeasurement"
    ]
  }
}

export default lesson
