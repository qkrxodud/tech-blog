// 9장 Transactional Outbox와 Kafka — 사실은 content/payment-outbox-kafka/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-outbox-kafka",
  "category": "payment",
  "order": 9,
  "title": "Transactional Outbox와 Kafka",
  "subtitle": "결제 결과를 상태를 바꾼 트랜잭션에 남기고, 릴레이 한 대가 결제 번호를 키로 Kafka에 보내 주문 서비스가 받게 합니다.",
  "section": "3부 서비스를 분리하면",
  "nodes": [
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 321,
      "sublabel": "승인·취소 요청"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 330,
      "y": 139,
      "sublabel": "PaymentRecorder"
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 330,
      "y": 471,
      "sublabel": "payment_outbox",
      "w": 200
    },
    {
      "id": "relay",
      "label": "릴레이",
      "kind": "scheduler",
      "x": 580,
      "y": 321,
      "sublabel": "PaymentOutboxScheduler"
    },
    {
      "id": "relay2",
      "label": "서버 B 릴레이",
      "kind": "scheduler",
      "x": 580,
      "y": 504,
      "sublabel": "OtherPaymentServer"
    },
    {
      "id": "kafka",
      "label": "Kafka",
      "kind": "broker",
      "x": 830,
      "y": 139,
      "sublabel": "payment-events · 파티션 2"
    },
    {
      "id": "order",
      "label": "주문 서비스",
      "kind": "service",
      "x": 830,
      "y": 471,
      "sublabel": "order-service"
    }
  ],
  "edges": [
    {
      "id": "client-server",
      "from": "client",
      "to": "server"
    },
    {
      "id": "server-db",
      "from": "server",
      "to": "db"
    },
    {
      "id": "db-relay",
      "from": "db",
      "to": "relay"
    },
    {
      "id": "relay-kafka",
      "from": "relay",
      "to": "kafka"
    },
    {
      "id": "kafka-order",
      "from": "kafka",
      "to": "order"
    },
    {
      "id": "server-kafka",
      "from": "server",
      "to": "kafka",
      "hidden": true
    },
    {
      "id": "db-relay2",
      "from": "db",
      "to": "relay2",
      "hidden": true
    },
    {
      "id": "relay2-kafka",
      "from": "relay2",
      "to": "kafka",
      "hidden": true
    }
  ],
  "intro": {
    "problem": "서비스를 나누면 결제 서버는 주문 서비스의 DB를 트랜잭션에 넣을 수 없습니다. 결제는 승인으로 커밋됐는데 알림이 가지 않거나, 결제 기록은 실패했는데 알림만 가면 두 서비스의 데이터가 서로 다른 결과를 말하게 됩니다.",
    "why": [
      "결제 결과를 결제 상태를 바꾼 그 트랜잭션에서 `payment_outbox`에 한 줄 남기고, 브로커에 보내는 일은 그 자리에서 하지 않습니다(Transactional Outbox). 상태가 커밋되면 알릴 결과도 반드시 남고, 커밋이 실패하면 함께 남지 않습니다. 브로커가 끊기거나 느려도 결제 응답은 기다리지 않습니다.",
      "남긴 결과는 7장 작업 잠금을 맡은 서버 한 대의 폴링 릴레이가 번호 순으로 읽어, 결제 번호를 키로 Kafka에 보냅니다. 같은 결제의 이벤트는 같은 파티션에 만든 순서대로 실리고, 보내지 못한 결제의 다음 이벤트는 기다립니다.",
      "릴레이는 보내고 받았다는 답이 온 뒤에 보낸 때를 남기는 **적어도 한 번**입니다. 결과를 잃지는 않지만 같은 이벤트가 두 번 갈 수 있고, 가리는 일은 11장 몫입니다."
    ],
    "goals": [
      "트랜잭션 안에서 바로 보낼 때의 유실·유령·순서 뒤바뀜·응답 지연",
      "같은 트랜잭션에 `payment_outbox` 한 줄 남기기",
      "작업 잠금을 맡은 릴레이 한 대가 번호 순으로 보내기",
      "결제 번호 키로 같은 결제를 같은 파티션에 싣기",
      "보낸 뒤 남기기 전에 죽으면 생기는 중복"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "상태를 바꾼 트랜잭션 안에서 바로 보낸다",
      "detail": [
        "출발 코드는 결제가 결과 상태로 바뀐 바로 그 자리, 같은 트랜잭션 안에서 Kafka에 **키 없이** 보내고 `join()`으로 브로커의 답을 기다립니다. 보내지 못하면 로그만 남기고 결제 기록을 롤백하지는 않습니다.",
        "주문 서비스는 결제 이벤트 토픽을 파티션마다 따로 읽고, 받은 이벤트를 그대로 남긴 뒤 `Order.follow`로 주문 상태를 바꿉니다. 승인·매입은 `PAID`, 승인 실패·만료는 `PAYMENT_FAILED`, 취소는 `CANCELED`가 됩니다."
      ],
      "note": "시험의 프로듀서 시간 제한은 `delivery.timeout.ms=3000`, `request.timeout.ms=2000`, `max.block.ms=3000`으로 줄였습니다. 브로커는 시험 JVM 안의 TCP 중계(`BrokerLink`)로 끊거나 늦춥니다.",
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "label": "APPROVED",
          "description": "결제 서버가 트랜잭션 안에서 결제를 APPROVED로 바꾸고 아직 커밋하지 않는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "미커밋 APPROVED",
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
          "to": "kafka",
          "kind": "message",
          "label": "키 없이 send",
          "description": "결제 서버가 커밋 전에 Kafka에 키 없이 결제 이벤트를 보낸다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "kafka",
          "to": "server",
          "kind": "response",
          "label": "join() 답",
          "description": "결제 서버가 `join()`으로 브로커의 답을 기다려 받는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "APPROVED",
          "description": "답을 받은 뒤에야 트랜잭션이 커밋되어 APPROVED가 반영된다",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "결제 이벤트",
          "description": "주문 서비스가 결제 이벤트를 받아 주문을 PAID로 바꾼다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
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
      "title": "브로커가 끊긴 동안 승인한 결제의 이벤트를 잃는다",
      "detail": [
        "결제 직전에 브로커를 끊고 4초 뒤에 되돌렸습니다. 트랜잭션 안의 보내기가 3초 뒤 실패하자 로그만 남기고 결제는 승인으로 커밋됐습니다.",
        "브로커를 되돌린 뒤 15초를 기다려도 승인은 오지 않았습니다. **다시 보낼 곳에 아무것도 남지 않았기** 때문입니다."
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": [
              {
                "id": "kafka-b",
                "label": "끊김",
                "tone": "expired"
              }
            ]
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "description": "브로커가 끊긴 동안 클라이언트가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "kafka",
          "kind": "error",
          "label": "3초 뒤 실패",
          "description": "결제 서버의 보내기가 3초 뒤 실패하고 로그만 남는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "그대로 커밋",
          "description": "결제 서버가 이벤트 실패와 상관없이 결제를 승인으로 커밋한다",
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
          "from": "kafka",
          "to": "kafka",
          "kind": "control",
          "label": "되돌림",
          "description": "끊은 때부터 4초 뒤에 브로커를 되돌린다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "되돌림",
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
          "to": "order",
          "kind": "control",
          "label": "승인 안 옴",
          "description": "다시 보낼 것이 남지 않아 주문 서비스는 15초를 기다려도 승인을 받지 못한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "승인 안 옴",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "15초를 기다려도",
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
      "title": "커밋이 실패한 결제의 승인이 간다",
      "detail": [
        "결제를 승인 상태로 바꾸는 UPDATE를 트리거로 막아 커밋이 실패했고, 결제는 인증 상태로 남았습니다. 그런데 승인 이벤트는 주문 서비스에 도착했습니다. **커밋 전에 이미 보냈기** 때문입니다.",
        "이 결제는 4장의 보정이 나중에 PG 기록대로 승인으로 맞출 수 있지만, 이벤트가 도착한 때에는 결제 서버에 없는 승인이었습니다."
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
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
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
          "label": "승인 send",
          "description": "결제 서버가 커밋 전에 승인 이벤트를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "승인",
          "description": "주문 서비스가 승인을 받아 주문을 PAID로 바꾼다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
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
          "label": "커밋 실패",
          "description": "트리거가 승인 UPDATE를 막아 커밋이 실패한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "AUTHENTICATED",
          "description": "결제는 인증 상태로 남아 주문 서비스가 받은 승인은 결제 서버에 없는 승인이 된다",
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
                    "label": "결제는 승인이 아님",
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
      "title": "같은 결제의 승인과 취소가 거꾸로 처리된다",
      "detail": [
        "주문 서비스가 승인 이벤트를 남기는 기록을 트리거로 1초 붙잡은 사이 결제를 전액 취소했습니다. 키가 없어 취소 이벤트가 다른 파티션으로 갔고, 다른 소비자가 먼저 처리했습니다.",
        "받은 순서는 **[취소, 승인]**이었고, 결제는 승인 취소인데 주문은 결제 완료(`PAID`)로 남았습니다. `Order.follow`는 앞서 받은 결과보다 오래된 결과인지 보지 않습니다."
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "APPROVAL_CANCELED",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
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
          "label": "승인 → 파티션 0",
          "description": "결제 서버가 키 없이 보낸 승인이 파티션 0에 실린다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "승인",
          "description": "주문 서비스가 승인을 받아 남기는 기록이 트리거로 1초 붙잡힌다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "1초 붙잡힘",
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
          "to": "kafka",
          "kind": "message",
          "label": "취소 → 파티션 1",
          "description": "결제 서버가 보낸 전액 취소는 다른 파티션 1에 실린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "취소 먼저",
          "description": "다른 소비자가 취소를 먼저 처리해 주문이 CANCELED가 된다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "CANCELED",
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
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "PAID",
          "description": "늦게 처리된 승인이 덮어써 결제는 승인 취소인데 주문은 PAID로 남는다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "늦은 승인이 덮어씀",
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
      "title": "브로커가 느리면 결제 응답이 느려진다",
      "detail": [
        "브로커 답을 1.5초 붙잡자 결제 승인이 3.05초 걸렸고, 그동안 트랜잭션은 7장의 **결제 줄 잠금을 쥐고** 있었습니다.",
        "이 값은 컨텍스트가 뜬 뒤 첫 승인을 잰 것이라, 시험을 한 번 승인해 둔 뒤 재게 고쳤습니다. 고친 시험에서 출발 구조는 1.53초였고, 어느 쪽이든 1초 계약을 넘었습니다."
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "to": "kafka",
          "kind": "message",
          "label": "send",
          "description": "결제 서버가 트랜잭션 안에서 Kafka에 이벤트를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "kafka",
          "to": "server",
          "kind": "response",
          "label": "답 1.5초 늦음",
          "description": "브로커의 답이 1.5초 늦게 온다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "결제 줄 잠금",
          "description": "답을 기다리는 동안 트랜잭션이 결제 줄 잠금을 쥐고 있다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "결제 줄 잠금",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "답을 기다리는 동안",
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
          "kind": "error",
          "label": "1.53초 뒤 응답",
          "description": "결제 승인 응답이 1.53초 걸려 1초 계약을 넘는다"
        }
      ]
    },
    {
      "id": "s6",
      "title": "결정 1. 같은 트랜잭션에 남기고, 그 자리에서 보내지 않는다",
      "detail": [
        "이 장에서는 결제 결과를 결제 상태를 바꾼 그 트랜잭션에서 `payment_outbox`에 한 줄 남기고, 브로커에 보내는 일은 그 자리에서 하지 않기로 했습니다. 이 방식을 Transactional Outbox라고 부릅니다.",
        "상태가 커밋되면 알릴 결과도 반드시 남고, 커밋이 실패하면 함께 남지 않습니다. 보내지 않으므로 브로커가 끊기거나 느려도 결제 응답이 기다리지 않습니다. 줄 번호(`id`)는 남긴 순서대로 커져 이벤트의 고유 번호가 됩니다."
      ],
      "note": "비용: 표가 하나 늘고 따로 보내는 일이 있어야 합니다. 브로커를 4초 끊은 측정에서 도착 지연 중앙값이 바로 보냄은 9~14ms, 남겨 두고 보냄은 3340~4551ms였습니다.",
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "label": "APPROVED + outbox",
          "description": "결제 서버가 같은 트랜잭션에서 결제를 APPROVED로 바꾸고 `payment_outbox`에 `sent_at`이 빈 줄을 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "sent_at 빈 줄",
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
          "to": "client",
          "kind": "response",
          "label": "바로 응답",
          "description": "결제 서버가 브로커를 기다리지 않고 바로 응답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "kafka",
          "to": "kafka",
          "kind": "control",
          "label": "아직 보내지 않음",
          "description": "브로커에 보내는 일은 이 자리에서 하지 않는다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "아직 보내지 않음",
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
      "title": "비교. 커밋 뒤에 보내면 유령은 막지만 유실은 남는다",
      "detail": [
        "커밋 뒤 보내기(`@TransactionalEventListener(AFTER_COMMIT)`)는 계약 7개 중 4개가 실패했습니다. 커밋이 실패하면 보내지 않아 **유령은 막았습니다**.",
        "대신 커밋 뒤 보내기가 3초 뒤 실패하면 다시 보낼 것이 남아 있지 않습니다. 응답도 1.53초로 늘었습니다. 커밋 뒤에도 같은 요청 스레드에서 답을 기다린 것으로 보입니다."
      ],
      "note": "커밋 뒤 리스너가 같은 스레드에서 돈다는 문서 문장은 찾지 못해, 실행 결과로만 압니다.",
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "removed",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": [
              {
                "id": "kafka-b",
                "label": "끊김",
                "tone": "expired"
              }
            ]
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": false
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "description": "브로커가 끊긴 동안 클라이언트가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "커밋",
          "description": "결제 서버가 먼저 승인을 커밋한다",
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
          "from": "server",
          "to": "kafka",
          "kind": "error",
          "label": "커밋 뒤 send",
          "description": "커밋 뒤 리스너가 끊긴 브로커로 보내다 3초 뒤 실패한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "기다린 뒤 응답",
          "description": "같은 요청 스레드에서 답을 기다려 결제 응답이 늦어진다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "승인 안 옴",
          "description": "남겨 둔 것이 없어 주문 서비스에 승인이 오지 않는다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "승인 안 옴",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "다시 보낼 것이 없음",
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
      "title": "결정 2. 릴레이가 번호 순으로 읽어 보낸다",
      "detail": [
        "이 장에서는 남긴 결제 결과를 주기 폴링 릴레이가 번호 순으로 읽어 보내고, 브로커가 받았다고 답하면 보낸 때를 남기기로 했습니다. 500ms마다 `sent_at`이 빈 줄을 50건까지 읽어 하나씩 보냅니다.",
        "이 결정을 넣은 커밋에서 운영 계약 7개 중 5개가 통과했습니다. 끊긴 동안 승인한 결제의 승인이 돌아온 뒤 도착했고, 브로커가 1.5초 늦어도 승인은 **약 17ms**에 답했습니다. 남은 2개는 아직 키가 없어 실패한 순서 계약입니다."
      ],
      "note": "비용: 결과는 길게는 한 주기만큼 늦게 나가고, 보낼 것이 없어도 주기마다 DB를 읽습니다(측정하지 않음). binlog를 읽는 CDC는 Kafka Connect를 따로 운영해야 해 구현하지 않았습니다.",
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "sent_at 빈 줄",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "active",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "relay",
          "to": "db",
          "kind": "request",
          "label": "findUnsent(50)",
          "description": "릴레이가 `findUnsent(50)`으로 `sent_at`이 빈 줄을 번호 순으로 읽는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "번호 순 send",
          "description": "릴레이가 읽은 줄을 번호 순으로 하나씩 Kafka에 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "kafka",
          "to": "relay",
          "kind": "response",
          "label": "받았다는 답",
          "description": "브로커가 받았다고 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "relay",
          "to": "db",
          "kind": "data",
          "label": "markSent",
          "description": "릴레이가 답을 받은 줄에 `markSent`로 보낸 때를 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "sent_at 남김",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "승인",
          "description": "주문 서비스가 승인을 받아 주문을 PAID로 바꾼다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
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
      "title": "결정 3. 작업 잠금을 맡은 한 대만 릴레이한다",
      "detail": [
        "이 장에서는 서버가 여러 대여도 결제 결과 릴레이는 7장 작업 잠금(`job_lock`)을 맡은 한 대만 돌기로 했습니다. 맡지 못한 서버는 기다리지 않고 이번 주기를 넘깁니다.",
        "한 대가 번호 순으로 보내야 같은 결제의 이벤트가 만든 순서대로 나가고, 같은 결과를 서버마다 한 번씩 보내지 않습니다. 7장의 보정·알림 처리와 같은 주기 작업 방식을 이어 쓸 수 있다는 점도 있었습니다."
      ],
      "note": "비용: 보내는 양을 서버 수만큼 늘릴 수 없습니다(측정 88~98건/초). 맡은 서버가 죽으면 `payment.job-lock.lease`(15분)가 지날 때까지 릴레이가 멈춥니다.",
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "승인 n·취소 n+1",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "active",
            "items": []
          },
          "relay2": {
            "status": "active",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": false
          },
          "relay2-kafka": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "relay",
          "to": "db",
          "kind": "request",
          "label": "job_lock 맡음",
          "description": "릴레이가 `job_lock`의 `payment-outbox-relay` 줄을 맡는다",
          "apply": {
            "nodes": {
              "relay": {
                "items": [
                  {
                    "id": "relay-b",
                    "label": "맡음",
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
          "from": "relay2",
          "to": "db",
          "kind": "request",
          "label": "job_lock 못 맡음",
          "description": "서버 B 릴레이는 작업 잠금을 맡지 못해 기다리지 않고 이번 주기를 넘긴다",
          "apply": {
            "nodes": {
              "relay2": {
                "items": [
                  {
                    "id": "relay2-b",
                    "label": "이번 주기 넘김",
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
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "n, n+1 번호 순",
          "description": "맡은 릴레이 한 대가 승인 n과 취소 n+1을 번호 순으로 보낸다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "[n, n+1]",
          "description": "주문 서비스가 승인 뒤 취소를 받아 주문이 CANCELED로 끝난다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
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
      "id": "s10",
      "title": "비교. 잠그지 않으면 중복, 한 줄씩 나누면 순서가 어긋난다",
      "detail": [
        "잠그지 않으면 두 서버가 같은 두 결과를 저마다 보내 받은 번호가 **[6, 7, 6, 7]**, 중복 2건이었습니다. 200건 측정에서 처리량은 77~86건/초로 늘지 않았고 중복이 198~200건이었습니다.",
        "한 줄씩 `select … for update skip locked`로 나누면 중복은 없었지만, 한 서버가 승인을 붙잡힌 채 보내는 사이 다른 서버가 취소를 먼저 보냈습니다. 받은 번호는 [7, 6], 주문은 결제 완료로 남았습니다. 처리량은 146~159건/초였습니다."
      ],
      "note": "받는 쪽이 늦게 온 옛 이벤트를 걸러 낼 수 있다면 한 줄씩 나눠 보내는 방식이 맞을 수 있습니다. 이 장의 주문 서비스는 거르지 않습니다(11장).",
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "승인 6 · 취소 7",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "active",
            "items": []
          },
          "relay2": {
            "status": "active",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": false
          },
          "relay2-kafka": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "잠금 없이 6, 7",
          "description": "잠그지 않으면 릴레이가 아직 보내지 않은 두 결과 6, 7을 보낸다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "relay2",
          "to": "kafka",
          "kind": "message",
          "label": "잠금 없이 6, 7",
          "description": "서버 B 릴레이도 같은 두 결과 6, 7을 저마다 보낸다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "[6, 7, 6, 7]",
          "description": "주문 서비스가 [6, 7, 6, 7]을 받아 중복이 2건 생긴다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "중복 2",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "3",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "6 잠가 보냄 · 1초",
          "description": "한 줄씩 나눠 보내면 릴레이가 승인 줄 6을 잠가 보내다 1초 붙잡힌다"
        },
        {
          "id": "e5",
          "time": "3",
          "from": "relay2",
          "to": "kafka",
          "kind": "message",
          "label": "7 먼저 보냄",
          "description": "그사이 서버 B 릴레이가 다음 줄인 취소 7을 맡아 먼저 보낸다"
        },
        {
          "id": "e6",
          "time": "4",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "[7, 6]",
          "description": "주문 서비스가 [7, 6] 순으로 받아 주문이 결제 완료로 남는다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
                    "tone": "expired"
                  },
                  {
                    "id": "order-n",
                    "label": "취소가 먼저",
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
      "title": "결정 4. 결제 번호를 키로, 못 보낸 결제는 기다린다",
      "detail": [
        "이 장에서는 메시지 키를 결제 번호로 하고, 프로듀서를 `acks=all`, `enable.idempotence=true`로 두고, 한 결제의 이벤트를 보내지 못하면 그 결제의 다음 이벤트는 보내지 않고 기다리기로 했습니다.",
        "키가 같으면 같은 파티션에 실려 받는 쪽이 보낸 순서대로 읽습니다. 보내지 못한 결제는 그 주기 동안 `waiting`에 모아 다음 결과를 건너뛰고, 다른 결제의 결과는 이어서 보냅니다. 키 없이 보내는 비교는 계약 7개 중 2개가 실패했습니다."
      ],
      "note": "비용: 못 보낸 결제의 다음 이벤트도 다음 주기까지 늦고, 한 결제의 이벤트는 소비자 하나가 처리합니다. 브로커가 한 대·복제본 1이라 `acks=all`이 여러 복제본을 기다리는 경우는 시험하지 못했습니다.",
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "승인 n·취소 n+1",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "active",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "키 = 결제 번호",
          "description": "릴레이가 결제 번호를 키로 보내 같은 결제의 이벤트가 같은 파티션에 실린다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "같은 파티션",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "승인 n",
          "description": "주문 서비스가 승인 n을 먼저 처리해 주문이 PAID가 된다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "PAID",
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
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "취소 n+1",
          "description": "같은 소비자가 승인 처리 뒤에 취소 n+1을 처리해 주문이 CANCELED로 끝난다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "CANCELED",
                    "tone": "committed"
                  },
                  {
                    "id": "order-n",
                    "label": "승인 처리 뒤에 취소",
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
      "title": "결정 5. 보내고, 답이 오면 남긴다",
      "detail": [
        "이 장에서는 릴레이의 보장을 적어도 한 번으로 하기로 했습니다. 먼저 보내고 받았다는 답이 온 뒤에 보낸 것을 남기며, 이벤트의 고유 번호로 받는 쪽이 같은 이벤트를 가릴 수 있게 합니다.",
        "보낸 것을 남기는 UPDATE를 막아 두 걸음 사이에서 죽게 하자, 승인이 같은 고유 번호로 **두 번 도착**했습니다(중복 1). 먼저 남기는 최대 한 번 비교는 8개 중 3개가 실패했습니다. 남긴 뒤 죽으면 그 승인은 다시 보내지 않아 15초 안에 도착하지 않았습니다."
      ],
      "note": "비용: 같은 이벤트가 두 번 갈 수 있고, 받는 쪽이 중복을 가려야 합니다. 이 장의 주문 서비스는 몇 번 왔는지 셀 수만 있고, 가리는 일은 11장에서 합니다.",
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
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "sent_at 빈 승인",
                "tone": "new"
              }
            ]
          },
          "relay": {
            "status": "active",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "승인 send",
          "description": "릴레이가 승인 결과를 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "kafka",
          "to": "relay",
          "kind": "response",
          "label": "받았다는 답",
          "description": "브로커가 받았다고 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "relay",
          "to": "db",
          "kind": "error",
          "label": "markSent 전에 죽음",
          "description": "보낸 것을 남기는 UPDATE를 트리거로 막아 릴레이가 `markSent` 전에 죽는다",
          "apply": {
            "nodes": {
              "relay": {
                "items": [
                  {
                    "id": "relay-b",
                    "label": "다시 한 주기",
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
          "from": "relay",
          "to": "db",
          "kind": "request",
          "label": "sent_at 빈 줄 다시",
          "description": "다음 주기에 릴레이가 `sent_at`이 빈 그 줄을 다시 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "같은 번호 다시",
          "description": "릴레이가 같은 고유 번호의 승인을 다시 보낸다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "승인 두 번",
          "description": "주문 서비스가 같은 승인을 두 번 받아 중복 1건, 유실 0건이 된다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "중복 1 · 유실 0",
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
      "id": "s13",
      "title": "브로커를 4초 끊어도 잃지 않고, 응답은 기다리지 않는다",
      "detail": [
        "결제 60건을 승인하고 바로 전액 취소해 이벤트 120건을 만들고, 그사이 브로커를 4초 끊었습니다. 바로 보냄과 커밋 뒤 보냄은 6번 모두 3건을 잃었고, 남겨 두고 릴레이(운영)는 **유실·중복·순서 위반이 0**, 승인 응답 최대는 20~56ms였습니다.",
        "대신 운영의 도착 지연은 중앙값 3340~4551ms였습니다. 끊긴 동안 남은 결과가 브로커가 돌아온 뒤 나가기 때문입니다. 전체 테스트는 8장의 648개에서 671개가 되었고 모두 통과했습니다."
      ],
      "note": "출발 코드에서 실패하던 5개가 모두 통과했고, 라인 커버리지는 97.1%였습니다. 서비스를 시험 JVM 안에서 바로 불러 쟀고 k6는 돌리지 않았습니다.",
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "idle",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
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
          "label": "60건 승인·취소",
          "description": "결제 60건을 승인하고 바로 전액 취소한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "outbox에 남김",
          "description": "결제 서버가 승인·취소 이벤트 120건을 `payment_outbox`에 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "이벤트 120건",
                    "tone": "new"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "20~56ms",
          "description": "브로커를 기다리지 않아 승인 응답 최대가 20~56ms에 그친다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "kafka",
          "to": "kafka",
          "kind": "control",
          "label": "4초 끊김",
          "description": "시작 1초 뒤부터 4초 동안 브로커를 끊는다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "4초 끊김",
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
          "from": "relay",
          "to": "kafka",
          "kind": "error",
          "label": "끊긴 동안 실패",
          "description": "끊긴 동안 릴레이의 보내기가 실패하고 줄은 그대로 남는다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "kafka",
          "to": "kafka",
          "kind": "control",
          "label": "되돌림",
          "description": "4초 뒤 브로커를 되돌린다",
          "apply": {
            "nodes": {
              "kafka": {
                "items": [
                  {
                    "id": "kafka-b",
                    "label": "되돌림",
                    "tone": "committed"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e7",
          "time": "6",
          "from": "relay",
          "to": "kafka",
          "kind": "message",
          "label": "돌아온 뒤 보냄",
          "description": "릴레이가 남아 있던 결과를 브로커가 돌아온 뒤 보낸다"
        },
        {
          "id": "e8",
          "time": "7",
          "from": "kafka",
          "to": "order",
          "kind": "message",
          "label": "120건",
          "description": "주문 서비스가 120건을 받아 유실·중복·순서 위반이 모두 0이다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "유실·중복·순서 0",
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
      "title": "받는 쪽은 중복과 옛 이벤트를 가리지 않는다",
      "detail": [
        "적어도 한 번이라 같은 이벤트가 두 번 올 수 있고, 주문 서비스는 받은 순서대로 마지막 이벤트를 따릅니다. 중복 가리기·재시도·실패 모음은 **11장**에서 다룹니다.",
        "보낸 `payment_outbox` 줄을 지우지 않아 계속 쌓이고, 릴레이 한 대가 처리량의 상한(88~98건/초)입니다. 부분 취소와 결과 모름은 알리지 않습니다."
      ],
      "note": "운영 프로듀서 시간 제한(10초·5초·10초)과 한 주기 50건은 계산으로만 정했고 실행으로 확인하지 않았습니다. 브로커는 한 대·복제본 1이라 장애 조치도 시험하지 않았습니다.",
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
          "db": {
            "status": "idle",
            "items": []
          },
          "relay": {
            "status": "idle",
            "items": []
          },
          "relay2": {
            "status": "removed",
            "items": []
          },
          "kafka": {
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "server-kafka": {
            "hidden": true
          },
          "db-relay2": {
            "hidden": true
          },
          "relay2-kafka": {
            "hidden": true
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
          "label": "같은 이벤트 두 번",
          "description": "같은 이벤트가 두 번 오면 주문 서비스는 그대로 두 줄 남기고, 가리는 일은 11장에서 한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-b",
                    "label": "그대로 두 줄",
                    "tone": "warn"
                  },
                  {
                    "id": "order-n",
                    "label": "11장에서 가림",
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
          "label": "outbox 줄이 계속 쌓임",
          "description": "보낸 `payment_outbox` 줄을 지우지 않아 결과 상태 전이마다 계속 쌓인다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "outbox 줄 쌓임",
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
          "from": "relay",
          "to": "relay",
          "kind": "control",
          "label": "한 대가 상한",
          "description": "릴레이 한 대의 88~98건/초가 처리량의 상한이다",
          "apply": {
            "nodes": {
              "relay": {
                "items": [
                  {
                    "id": "relay-b",
                    "label": "한 대가 상한",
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
      "상태를 바꾼 트랜잭션 안에서 키 없이 바로 보내면 브로커가 끊긴 동안 승인을 잃고, 커밋이 실패한 결제의 승인이 가고, 승인과 취소가 거꾸로 처리되고, 브로커가 늦으면 결제 응답도 늦어집니다.",
      "결제 결과는 상태를 바꾼 그 트랜잭션에서 `payment_outbox`에 한 줄 남기고 그 자리에서 보내지 않습니다. 커밋 뒤에 보내면 유령은 막지만 유실과 응답 지연(1.53초)은 남습니다.",
      "주기 폴링 릴레이가 `sent_at`이 빈 줄을 번호 순으로 읽어 보내고, 브로커가 받았다고 답하면 보낸 때를 남깁니다.",
      "릴레이는 7장 작업 잠금을 맡은 서버 한 대만 돕니다. 잠그지 않으면 중복이, 한 줄씩 나눠 보내면 순서 어긋남이 생깁니다.",
      "메시지 키는 결제 번호, 프로듀서는 `acks=all`·`enable.idempotence=true`이고, 보내지 못한 결제의 다음 이벤트는 기다립니다.",
      "릴레이의 보장은 적어도 한 번입니다. 브로커를 4초 끊어도 유실·중복·순서 위반이 0이고 승인 응답 최대는 20~56ms였지만, 도착 지연 중앙값은 3340~4551ms로 늘었습니다."
    ],
    "commands": [
      "spring.kafka.producer.acks=all",
      "spring.kafka.producer.properties.enable.idempotence=true",
      "spring.kafka.producer.properties.delivery.timeout.ms=10000",
      "spring.kafka.producer.properties.request.timeout.ms=5000",
      "spring.kafka.producer.properties.max.block.ms=10000"
    ]
  }
}

export default lesson
