---
title: "컨슈머의 멱등성"
tags: ["Kafka","컨슈머","멱등성","중복 처리","이벤트 ID"]
summary: "중복 컨슘을 완전히 피할 수 없는 이유와 멱등성 구현이 필수인 경우·아닌 경우, 이벤트 ID로 DB·Redis·3rd party API 로직을 멱등하게 만드는 방법을 쿠폰 발급 컨슈머 예제와 함께 정리합니다."
---

이전에 [Idempotent Producer의 중복 방지와 순서 보장](../kafka-idempotent-producer/)에 대해 작성하였습니다. 그 글에서는 프로듀서가 내부에서 재시도할 때 같은 레코드가 중복으로 적재되지 않게 하는 방법을 다뤘는데, Idempotent Producer를 쓰더라도 중복을 완전히 막을 수는 없습니다. 이번 글에서는 컨슈머가 멱등적으로 동작해야 하는 이유와, 이벤트 ID를 이용해 컨슈머 로직을 멱등하게 구현하는 방법을 정리하겠습니다.

다루는 내용은 아래와 같습니다.

- 멱등성이란 무엇인가
- 컨슈머의 멱등성 구현이 중요한 이유
- 멱등성 구현이 필수가 아닌 경우와 필수인 경우
- 이벤트 ID를 이용한 구현 방법과 이벤트 ID를 생성하는 지점
- 멱등성을 보장한 컨슈머 로직 구현
- 멱등성 기능이 없는 3rd party API를 사용해야 하는 경우
- 멱등성이 보장되지 않는 로직 예제

## 멱등성이란 무엇인가

강의에서는 아래 세 가지 정의 중 어떤 것이 멱등성을 가장 잘 설명하는지를 먼저 물었습니다.

1. 여러 번 실행해도 매번 같은 결과가 나오는 것
2. 여러 번 실행해도 매번 같은 효과를 내는 것
3. 여러 번 실행해도 한 번 실행한 것과 같은 효과를 내는 것

1번에는 "결과"를 리턴 값으로 오해할 여지가 있다는 설명이 붙어 있습니다. 함께 나온 예제 코드는 아래와 같습니다.

```java
class Account {
   private long balance = 0;
   public boolean add1() {
       balance += 1;
       return true;
   }
   public void add10() {
       balance += 10;
   }
   public void set100() {
       balance = 100;
   }
}
```

세 메서드를 각각 여러 번 호출했을 때 리턴 값과 `balance`가 어떻게 바뀌는지 그려 보면 아래와 같습니다.

![Account의 세 메서드를 세 번씩 호출했을 때 — 리턴 값과 balance](images/01_account-methods.svg)

`add1()`은 호출할 때마다 `true`를 돌려주기 때문에 리턴 값만 보면 매번 같은 결과가 나오지만, `balance`는 호출할 때마다 1씩 늘어납니다. 1번 정의에 붙은 "리턴 값으로 오해할 여지"가 이런 경우입니다. `add10()`도 호출할 때마다 `balance`가 10씩 늘어나고, `set100()`은 몇 번을 호출해도 `balance`가 100으로, 한 번 호출한 것과 같은 상태로 남습니다.

## 컨슈머의 멱등성 구현이 중요한 이유

대부분의 경우 카프카 컨슈머는 기본적으로 at-least-once로 동작합니다(e.g. Spring-Kafka). 여기에 [Idempotent Producer의 중복 방지와 순서 보장](../kafka-idempotent-producer/) 마지막에서 정리한 것처럼, Idempotent Producer를 써도 코너 케이스에서는 브로커에 중복 기록이 생길 수 있고 컨슈머도 offset commit 상황에 따라 리밸런싱 후 이미 처리한 레코드를 다시 컨슘할 수 있습니다. 결국 중복 컨슘 자체는 완벽히 피할 수 없습니다.

![중복 컨슘 — 커밋하기 전에 리밸런싱이 일어나면 처리한 레코드를 다시 읽는다](images/02_duplicate-consume.svg)

그림은 컨슈머 A가 레코드를 처리했지만 offset을 커밋하기 전에 리밸런싱이 일어나, 파티션을 넘겨받은 컨슈머 B가 마지막으로 커밋된 offset부터 다시 읽는 경우입니다. 어떤 offset까지 커밋되었는지는 예시입니다. 이렇게 같은 레코드가 두 번 컨슘될 수 있기 때문에, 컨슈머가 멱등적으로 동작하게 구현하는 것이 중요합니다.

## 멱등성 구현이 필수가 아닌 경우

컨슈머 로직의 성격에 따라 멱등성을 따로 구현하지 않아도 괜찮은 경우가 있습니다.

- 컨슈머 로직 자체가 멱등적일 때
  - 캐싱된 데이터를 삭제하는 로직
  - 컨슘한 ID를 가지고 3rd party API를 호출하여 우리 쪽 DB로 동기화하는 로직
- 정확한 계산이나 처리가 필요하지 않은 경우
  - 페이지뷰 대시보드에 사용될 통계 계산(정확성보다 경향성이 중요한 경우에는 중복 컨슘이 되어도 문제가 없다고 판단할 수 있습니다)
  - 서버 로그를 S3 같은 곳에 백업 용도로 저장

멱등성을 구현하지 않으면 멱등성을 위한 중복 체크 로직이 없기 때문에 처리량이 더 좋아지고 처리 속도도 더 빨라지는 장점이 있습니다.

## 멱등성 구현이 필수인 경우

반대로 정확한 계산을 요구하거나 반드시 한 번만 처리되어야 할 때는 멱등성을 구현해야 합니다.

- 결제/정산
- 포인트 적립/차감
- 쿠폰 발급
- 이메일/메시지 발송
- 오차 없는 통계 계산

![멱등성 구현이 필수가 아닌 경우와 필수인 경우](images/03_when-needed.svg)

그림의 왼쪽은 같은 레코드를 두 번 처리해도 결과가 달라지지 않거나 조금 달라져도 괜찮은 로직이고, 오른쪽은 두 번 처리되면 포인트가 두 번 적립되거나 메시지가 두 번 나가는 것처럼 결과가 틀어지는 로직입니다. 왼쪽에서 중복 체크를 빼면 그만큼 처리량과 처리 속도를 얻습니다.

## 컨슈머의 멱등성 구현 방법

구현의 출발점은 이벤트마다 고유한 ID를 붙이는 것입니다.

- 각각의 독립된 이벤트에 대하여 고유한 ID를 부여합니다. 예를 들어,
  - 결제 요청이 발생했을 때 고유한 이벤트 ID를 부여합니다.
  - 쿠폰 발급 이벤트가 발생했을 때 고유한 이벤트 ID를 부여합니다.
- producer에서 카프카에 적재할 때 해당 이벤트 ID도 레코드에 포함하여 적재합니다.
- consumer에서는 이 이벤트 ID를 통해 로직이 멱등적으로 동작할 수 있도록 구현합니다.

![이벤트 ID로 중복을 거른다 — 같은 ID가 다시 오면 처리하지 않고 넘어간다](images/04_event-id-flow.svg)

그림에서 처음 온 레코드는 이벤트 ID가 기록되어 있지 않아 로직을 수행하고 ID를 남깁니다. 같은 레코드가 한 번 더 컨슘되면 이미 기록된 이벤트 ID에 걸려 로직을 수행하지 않고 다음 레코드로 넘어갑니다. 이벤트 ID를 어디에 어떻게 기록하는지는 컨슈머 로직이 무엇을 하는지에 따라 달라집니다.

### DB에 저장하는 로직이라면

DB 처리 로직을 transaction으로 감싸고, 이벤트 ID를 저장하는 컬럼에는 unique constraint를 겁니다. 이벤트 ID가 중복되면 트랜잭션을 롤백시키거나, DB 처리 로직을 수행하지 않은 채로 해당 레코드 컨슘을 정상적으로 종료시키고 다음 레코드를 컨슘합니다.

### Redis에 저장하는 로직이라면

로직을 lua script로 원자적으로 동작하게 구현합니다. 이때 이벤트 ID를 Redis에서 먼저 조회해서 있으면 바로 리턴하고, 없으면 로직을 처리한 뒤 저장합니다.

### 3rd party API를 호출해 새로운 행동이나 결과를 만든다면

보통 잘 구현된 3rd party API는 멱등키를 request 파라미터로 받습니다. 이때 이벤트 ID를 API의 멱등키 파라미터로 전달하여 3rd party가 중복 처리하지 않게 합니다.

![컨슈머 로직에 따라 이벤트 ID를 쓰는 방법 — DB, Redis, 3rd party API](images/05_store-patterns.svg)

세 방법 모두 이벤트 ID로 "이미 처리했는가"를 확인한다는 점은 같고, 그 확인을 누가 맡는지가 다릅니다. DB는 unique constraint가, Redis는 lua script 안의 조회가, 3rd party API는 상대 쪽의 멱등키 처리가 중복을 걸러 냅니다.

## 이벤트 ID를 생성하는 지점

이벤트 ID를 프론트에서 만들지 백엔드에서 만들지는 이벤트가 어디서 시작되는지에 따라 나뉩니다.

- 주문 결제, 프로필 변경 등 사용자의 액션이 카프카에 적재할 이벤트를 만든다면 프론트에서 이벤트 ID를 고유하게 생성해야 합니다.
  - e.g.) 주문 결제 화면에서 이벤트 ID를 생성해서 백엔드 API를 호출할 때 같이 전달
- 백엔드 자체적인 이벤트를 카프카에 적재해야 하는 경우에는 백엔드에서 이벤트 ID를 고유하게 생성합니다.
  - e.g.) 배치 작업 수행 결과를 카프카에 적재해야 할 때, 특정 타입의 백엔드 로그를 카프카에 적재해야 할 때

![이벤트 ID를 생성하는 지점 — 사용자 액션은 프론트, 백엔드 자체 이벤트는 백엔드](images/06_event-id-origin.svg)

강의에서는 여기서 퀴즈를 하나 더 냈습니다. 백엔드 API에 timeout이 발생해서 같은 결제 화면에서 사용자가 재시도하거나 프론트 코드가 자체적으로 재시도할 경우, 새로운 이벤트 ID를 전달해야 할지 기존에 생성한 이벤트 ID를 재사용해야 할지입니다. 그림의 점선이 이 재시도 요청이고, 앞에서 본 멱등성의 정의와 이벤트 ID의 역할을 함께 떠올려 보면 좋을 것 같습니다.

## 멱등성을 보장한 컨슈머 로직 구현

앞의 DB 방식을 쿠폰 발급 컨슈머로 구현한 예제입니다. 리스너는 `order-events` 토픽에서 컨슘한 이벤트를 `CouponIssuingService`에 넘깁니다.

```java
@KafkaListener(topics = "order-events", groupId = "order-consumer")
public void consume(OrderEvent event) {
   couponIssuingService.process(event);
}
```

`CouponIssuingService`는 하나의 트랜잭션 안에서 이벤트 ID를 먼저 기록하고, 기록에 성공했을 때만 쿠폰을 발급합니다.

```java
@Service
public class CouponIssuingService {
   @Transactional
   public void process(OrderEvent event) {
       String eventId = event.eventId();
       if (!StringUtils.hasText(eventId)) {
           throw new IllegalArgumentException("eventId blank");
       }
       try {
           processedEventRepository.insertDedup(eventId);
       } catch (DataIntegrityViolationException e) {
           if (!isDuplicateKey(e)) throw e;
           // UnexpectedRollbackException 없이 롤백만 하고 메서드는 정상 종료
           TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
           return;
       }
       couponService.issueCoupon(event);   // Transaction.REQUIRED로 DB 레코드 생성 코드
   }
}
```

이벤트 ID는 `insertDedup()`이 native query로 `processed_events` 테이블에 넣습니다.

```java
public interface ProcessedEventRepository
       extends JpaRepository<ProcessedEvent, String> {
   @Modifying
   @Query(value = "INSERT INTO processed_events (event_id, processed_at) "
                  + "VALUES (:eventId, NOW())",
           nativeQuery = true)
   int insertDedup(String eventId);
}
```

슬라이드에 함께 그려진 Processed_Events 테이블은 아래와 같습니다. `event_id`에 밑줄이 그어져 있어 이 컬럼이 키입니다.

| event_id | created_at |
|---|---|
| … | … |

테이블 그림의 두 번째 컬럼은 `created_at`이고 쿼리는 `processed_at`에 `NOW()`를 넣는데, 슬라이드 그대로 옮겼습니다.

![쿠폰 발급 컨슈머 — insertDedup이 성공하면 쿠폰을 발급하고, 중복 키면 롤백만 하고 정상 종료한다](images/07_coupon-consumer-flow.svg)

그림의 순서는 코드와 같습니다. 1단계에서 `eventId`가 비어 있으면 `IllegalArgumentException`을 던지고, 2단계에서 `insertDedup()`으로 이벤트 ID를 넣습니다. 처음 온 이벤트는 4단계 `issueCoupon()`까지 같은 트랜잭션에서 실행된 뒤 커밋됩니다. 같은 이벤트가 다시 오면 2단계에서 `DataIntegrityViolationException`이 나고, 3단계에서 중복 키로 판단되면 `setRollbackOnly()`로 롤백만 표시한 뒤 `return`합니다. 메서드가 예외 없이 끝나기 때문에 리스너도 이 레코드의 컨슘을 정상적으로 마치고 다음 레코드로 넘어갑니다. 중복 키가 아닌 다른 무결성 오류는 그대로 다시 던집니다.

## 멱등성 기능이 없는 3rd party API를 사용해야 하는 경우

멱등키를 받지 않는 3rd party API를 호출해야 한다면, 결론부터 말해 100% 멱등성을 보장하게 컨슈머 로직을 구현하는 것은 불가능합니다. 그럼에도 중복 처리를 최소화하는 방향으로 컨슈머 로직을 구현할 필요가 있습니다. 이때 쓰는 Processed_Events 테이블에는 상태와 수정 시각 컬럼이 더해집니다.

| event_id | status | created_at | updated_at | … |
|---|---|---|---|---|
| … | … | … | … | … |

테이블 그림의 컬럼 이름은 `status`이고 아래 쿼리에서는 `state`를 쓰는데, 이 역시 슬라이드 그대로 옮겼습니다.

로직의 흐름은 아래와 같습니다.

1. 컨슈머에서는 우선 `processed_events` 테이블에 `(event_id, READY, NOW(), NOW())`를 저장합니다. 중복 컨슘은 여기서 걸러집니다.
2. 3rd party API 결과가 성공이면 state를 SENT로, 실패면 FAILED로 변경합니다.
3. 3rd party API 호출에 timeout이 발생하는 등으로 상태가 변경되지 않아 READY 상태로 오래 머문 경우에는 재시도 로직으로 처리합니다. 3rd party에 조회 API가 있다면, 조회를 통해 발송되지 않은 이벤트만 처리하도록 보완할 수 있습니다.

2단계의 상태 변경 쿼리는 아래와 같습니다.

```sql
UPDATE processed_events SET state = 'SENT', updated_at=NOW() WHERE event_id = ? AND state = 'READY';
```

![READY 저장 후 3rd party API 호출 — 결과에 따라 SENT나 FAILED로, 응답이 없으면 READY에 남아 재시도](images/08_ready-sent-failed.svg)

그림에서 봉투는 READY로 저장된 뒤 3rd party API를 호출하고, 응답에 따라 SENT로 바뀌는 경로를 따라갑니다. timeout처럼 응답을 받지 못하면 상태가 READY에 머물고, 재시도 로직이 이런 이벤트를 다시 처리합니다. `WHERE` 절에 `state = 'READY'`를 함께 걸어 두었기 때문에 이미 SENT나 FAILED로 바뀐 이벤트는 다시 바뀌지 않습니다. 다만 호출은 나갔는데 응답만 받지 못한 경우에는 재시도에서 한 번 더 호출될 수 있어서, 100% 멱등성은 보장할 수 없다고 한 것입니다.

## 멱등성이 보장되지 않는 로직 예제

마지막으로 멱등성이 보장되지 않는 로직의 예제입니다.

```java
public OrderResponse createOrder(CreateOrderRequest req, String key) {
   String cacheKey = "idem:" + key;
   OrderResponse cached = redisTemplate.opsForValue().get(cacheKey);
   if (cached != null) {
       return cached;
   }
   OrderResponse response = doCreateOrder(req);     // 멱등적이지 않음
   redisTemplate.opsForValue()
       .set(cacheKey, response, Duration.ofMinutes(10));
   return response;
}
```

멱등키로 Redis를 먼저 조회하고, 없으면 주문을 만든 뒤 응답을 10분 동안 저장하는 코드입니다. 슬라이드에는 `doCreateOrder(req)`에 "멱등적이지 않음"이라는 주석만 붙어 있고, 어떤 경로로 중복이 생기는지는 따로 적혀 있지 않습니다. 앞에서 Redis에 저장하는 로직은 lua script로 원자적으로 동작하게 구현한다고 했는데, 이 코드는 조회, `doCreateOrder()`, 저장이 각각 따로 실행됩니다. 예를 들어 같은 key의 요청이 저장되기 전에 한 번 더 들어온다면, 조회에서 `cached`가 `null`이라 `doCreateOrder()`가 다시 실행될 수 있습니다.

오늘은 중복 컨슘을 완벽히 피할 수 없는 이유와 컨슈머의 멱등성 구현이 필수인 경우와 아닌 경우, 이벤트 ID로 DB·Redis·3rd party API 로직을 멱등하게 만드는 방법, 그리고 쿠폰 발급 컨슈머와 멱등성 기능이 없는 3rd party API 예제에 대해 정리하였습니다. 프로듀서 쪽에서 Idempotent Producer를 쓰더라도 결국 마지막에 중복을 걸러 내는 것은 컨슈머 로직이라, 이벤트 ID를 어디서 만들고 어디에 기록할지를 처음 설계할 때부터 정해 두는 것이 중요할 것 같습니다.

참고 영상: [Kafka 16부: 컨슈머의 멱등성 (마지막 에피소드)](https://youtube.com/live/RH7ZH7pd43Y?feature=share)
