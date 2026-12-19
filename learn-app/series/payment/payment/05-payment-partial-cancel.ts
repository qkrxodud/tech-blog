// 5장 결제 취소와 부분 취소 — 사실은 content/payment-partial-cancel/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-partial-cancel",
  "category": "payment",
  "order": 5,
  "title": "결제 취소와 부분 취소",
  "subtitle": "취소마다 한 줄을 남겨 남은 금액 안에서 여러 번 취소하고, 같은 취소 요청은 Idempotency-Key로 가립니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "client",
      "label": "클라이언트",
      "kind": "client",
      "x": 95,
      "y": 321,
      "sublabel": "취소 요청"
    },
    {
      "id": "server",
      "label": "결제 서버",
      "kind": "app",
      "x": 345,
      "y": 321,
      "sublabel": "cancel",
      "w": 200
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 640,
      "y": 129,
      "sublabel": "부분 취소·멱등키",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 640,
      "y": 495,
      "sublabel": "결제·취소 기록",
      "w": 200
    },
    {
      "id": "sched",
      "label": "주기 보정",
      "kind": "scheduler",
      "x": 905,
      "y": 321,
      "sublabel": "4장 보정을 넓힘"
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
    }
  ],
  "intro": {
    "problem": "취소 이력과 남은 금액을 남기지 않으면 5000원만 취소해도 결제가 닫히고, 같은 취소 요청을 다시 보내면 PG에서 두 번 취소되어 우리 기록과 카드사 잔액이 어긋납니다.",
    "why": [
      "이 장에서는 취소마다 `payment_cancel`에 한 줄을 남기고, 남은 금액은 끝난 취소의 합으로 계산합니다. 결제 상태는 그대로 두고, 남은 금액이 0원이 되면 기존 `CANCEL` 전이로 닫습니다.",
      "취소 요청에는 `Idempotency-Key`를 반드시 받아 재시도와 새 취소를 가리고, 같은 키를 PG에도 넘깁니다. 취소 요청을 먼저 `REQUESTED`로 기록해 두어, PG 답을 받지 못한 취소는 결과 모름으로 남겨 4장 보정이 맞춥니다."
    ],
    "goals": [
      "부분 취소 뒤에도 결제가 승인 상태로 남고 남은 금액이 줄어드는 흐름",
      "같은 Idempotency-Key로 다시 온 취소에 처음 답을 돌려주는 흐름",
      "취소를 먼저 기록하고 결과 모름을 보정으로 닫는 흐름",
      "PG에 멱등키를 넘기지 않을 때 두 번 취소되는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "받은 금액으로 PG에 취소를 보내고 상태만 바꾼다",
      "detail": [
        "5장 출발 코드의 취소 API는 결제를 읽고, 받은 금액으로 PG에 취소를 보내고, PG가 취소하면 1장부터 있던 `cancel()` 전이를 부릅니다. 2장처럼 PG 호출은 트랜잭션 밖에서 합니다.",
        "취소 이력과 남은 금액은 어디에도 남기지 않고, `Idempotency-Key` 헤더도 받지만 쓰지는 않습니다. 계약은 **결제 금액 15000원, 부분 취소 5000원**으로 돌립니다."
      ],
      "note": "Mock PG는 `cancelAmount`로 부분 취소하고 `balanceAmount`와 `cancels`를 돌려줍니다. 잔액이 0원이 되면 `CANCELED`, 남으면 `PARTIAL_CANCELED`입니다.",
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
                "label": "APPROVED",
                "tone": "committed"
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
          "label": "취소 요청",
          "description": "클라이언트가 결제 서버에 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "결제 읽기",
          "description": "결제 서버가 결제를 읽는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "받은 금액으로 취소",
          "description": "결제 서버가 받은 금액으로 PG에 취소를 보낸다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 취소됐다고 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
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
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "cancel()",
          "description": "결제 서버가 cancel() 전이로 상태만 바꾼다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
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
          "to": "client",
          "kind": "response",
          "label": "200",
          "description": "결제 서버가 200으로 답한다"
        }
      ]
    },
    {
      "id": "s2",
      "title": "5000원만 취소해도 결제가 닫힌다",
      "detail": [
        "출발 코드는 금액과 상관없이 `cancel()` 전이를 부르므로, 5000원만 취소해도 결제는 `APPROVAL_CANCELED`가 됩니다. 두 번째 부분 취소는 PG에서 취소된 뒤 우리 쪽 전이가 막혀, **PG에는 취소가 두 건인데 우리는 409**로 답합니다.",
        "남은 금액을 모르니 PG에 보내기 전에 막을 수도 없습니다. 남은 금액보다 큰 취소는 PG가 거절한 뒤에야 502로 끝났고, 승인 결과를 모르는 결제는 PG에 취소가 나간 뒤 전이에서 막혔습니다."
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
                "label": "APPROVED",
                "tone": "committed"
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
          "label": "5000원 취소",
          "description": "클라이언트가 15000원 결제에 5000원 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "결제 서버가 PG에 5000원 취소를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 부분 취소로 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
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
          "to": "db",
          "kind": "data",
          "label": "cancel()",
          "description": "5000원만 취소했는데 결제가 APPROVAL_CANCELED로 닫힌다",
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
                    "label": "5000원만 취소했는데",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "두 번째 5000원",
          "description": "클라이언트가 두 번째 5000원 취소를 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "PG에서는 두 번째 취소도 이루어진다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "취소 2건",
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
          "from": "server",
          "to": "db",
          "kind": "error",
          "label": "cancel() 거부",
          "description": "우리 쪽 cancel() 전이가 거부된다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "409",
          "description": "PG에는 취소가 두 건인데 결제 서버는 409로 답한다"
        }
      ]
    },
    {
      "id": "s3",
      "title": "같은 취소 요청을 가리지 못한다",
      "detail": [
        "같은 Idempotency-Key로 다시 온 취소가 **PG에 두 번** 갔습니다. 시간 제한을 넘긴 취소를 같은 키로 다시 보내면 PG에서 두 번 취소되어, PG 잔액은 5000원인데 우리는 10000원으로 답했습니다.",
        "출발 코드에서 5장 테스트 37개 중 **29개**(계약 19개, API 10개)가 실패했습니다. API 쪽에서는 키가 없거나 300자를 넘어도 200으로 받았습니다."
      ],
      "note": "결과를 모르는 취소와 기록에 실패한 취소는 남을 곳이 없었습니다. 기록 실패 테스트는 `payment_cancel` 테이블이 없어 트리거를 만드는 단계에서 실패했습니다.",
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
                "label": "APPROVED",
                "tone": "committed"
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
          "label": "5000원 취소",
          "description": "클라이언트가 5000원 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "결제 서버가 PG에 5000원 취소를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "1초 시간 초과",
          "description": "1초 시간 초과가 나지만 PG 잔액은 10000원이 된다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 10000원",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 키로 다시 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "같은 취소가 PG에 한 번 더 가 잔액이 5000원이 된다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 5000원",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "두 번 취소",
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
          "label": "남은 10000원",
          "description": "결제 서버는 남은 금액을 10000원으로 답한다"
        }
      ]
    },
    {
      "id": "s4",
      "title": "결정 1. 취소마다 payment_cancel에 한 줄을 남긴다",
      "detail": [
        "이 장에서는 취소마다 한 줄을 남기는 `payment_cancel` 테이블에 PG 취소를 기록하고, 남은 금액은 끝난 취소의 합으로 계산하기로 했습니다. 같은 요청 가리기, 결과 모름 보정, PG의 `transactionKey` 짝짓기가 모두 **취소 한 건 단위**로 값을 들고 있어야 하기 때문입니다.",
        "취소(`PaymentCancel`)는 결제(`Payment`)에 딸린 기록이라 결제를 거쳐서만 만들고 바꿉니다. 결제 행에 합계만 두는 방식은 구현하지 않았습니다."
      ],
      "note": "비용: 외래 키 때문에 4장 보정 테스트의 `delete from payment` 정리가 실패해 고쳤습니다. 결제 조회 API(`GET /api/v1/payments/{orderId}`)로는 남은 금액을 볼 수 없습니다.",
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
                "label": "APPROVED",
                "tone": "committed"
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
          "label": "5000원 취소",
          "description": "클라이언트가 5000원 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "payment_cancel 한 줄",
          "description": "결제 서버가 payment_cancel에 취소 한 줄을 남긴다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "결제 서버가 PG에 5000원 취소를 보낸다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "transactionKey",
          "description": "PG가 transactionKey와 함께 부분 취소를 알린다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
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
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "취소 줄을 DONE으로 바꾸고 남은 금액은 10000원이 된다",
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
                    "label": "남은 10000원",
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
      "id": "s5",
      "title": "결정 2. 상태는 그대로, 남은 금액 0원이면 cancel()",
      "detail": [
        "이 장에서는 결제 상태는 그대로 두고 남은 금액 안에서 취소를 받으며, 남은 금액이 0원이 되면 기존 `CANCEL` 전이로 닫기로 했습니다. 새 상태를 두면 승인 후와 매입 후 두 개로 늘어나기 때문입니다.",
        "취소를 받을지는 **PG에 보내기 전에** 결제가 판단합니다. 전이 표에 `CANCEL`이 없는 상태면 409 `INVALID_PAYMENT_TRANSITION`, 0원 이하면 400 `INVALID_AMOUNT`, 받을 수 있는 금액을 넘으면 409 `CANCEL_AMOUNT_EXCEEDS_BALANCE`입니다."
      ],
      "note": "비용: 부분 취소된 결제도 `APPROVED`로 보여 상태만으로는 구별할 수 없고, 남은 금액을 보려면 취소 기록을 읽어야 합니다.",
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
                "label": "APPROVED",
                "tone": "committed"
              },
              {
                "id": "db-n",
                "label": "남은 15000원",
                "tone": "default"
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
          "label": "5000원 취소",
          "description": "클라이언트가 5000원 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "결제 서버가 PG에 5000원 취소를 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 부분 취소로 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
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
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "결제는 APPROVED 그대로, 남은 금액은 10000원이 된다",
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
                    "label": "남은 10000원",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "10000원 취소",
          "description": "클라이언트가 남은 10000원 취소를 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "10000원",
          "description": "결제 서버가 PG에 10000원 취소를 보낸다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 전액 취소로 답한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "CANCELED",
                    "tone": "new"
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
          "to": "db",
          "kind": "data",
          "label": "cancel()",
          "description": "남은 금액이 0원이 되어 cancel() 전이로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_CANCELED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "남은 0원",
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
      "title": "결정 3. Idempotency-Key를 반드시 받고, 같은 키에 다른 내용이면 422",
      "detail": [
        "이 장에서는 취소 요청에 `Idempotency-Key`를 반드시 받고, 같은 키로 같은 내용이 다시 오면 PG를 부르지 않고 남긴 결과로 답하며, 같은 키에 다른 내용이 오면 422로 답하기로 했습니다. 같은 금액의 정상 부분 취소가 여러 번 있을 수 있어 **키 없이는 재시도와 새 취소를 가릴 수 없습니다.**",
        "같은 내용인지는 금액과 사유를 SHA-256으로 줄인 `request_digest`로 비교합니다. 다시 온 요청에는 그 취소가 끝났을 때 남은 금액 `balance_after`로 처음과 같은 답을 줍니다."
      ],
      "note": "비용: 클라이언트가 취소마다 키를 만들어 보관해야 하고, 키 없는 취소는 400 `INVALID_IDEMPOTENCY_KEY`로 막힙니다. 토스페이먼츠·Stripe는 키를 선택으로 받아 약속이 다릅니다.",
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
              },
              {
                "id": "db-n",
                "label": "cancel-1·2 DONE",
                "tone": "default"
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
          "label": "cancel-1 다시",
          "description": "클라이언트가 같은 키 cancel-1로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "같은 키·request_digest",
          "description": "결제 서버가 같은 키와 request_digest를 확인한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "처음 답 10000원",
          "description": "PG를 부르지 않고 처음 답(남은 10000원)을 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "cancel-1 다른 금액",
          "description": "클라이언트가 같은 키에 다른 금액으로 요청한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "digest 다름",
          "description": "request_digest가 달라 다른 내용으로 본다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "422",
          "description": "결제 서버가 422로 답한다"
        }
      ]
    },
    {
      "id": "s7",
      "title": "비교 A. 같은 금액·사유를 같은 요청으로 보면",
      "detail": [
        "비교 A는 키 자리에 금액·사유로 만든 값을 넣습니다. 키를 바꾼 **같은 금액의 두 번째 부분 취소**를 첫 취소의 재요청으로 보고 처음 답을 돌려줘서, PG에는 취소가 한 건만 남았습니다.",
        "같은 키에 다른 금액이 온 경우는 다른 자연 키가 되어 새 취소로 받았습니다. 비교 A는 계약 24개 중 2개가 실패했습니다."
      ],
      "note": "같은 취소 묶음에서 비교 A는 실제 취소 12건, 덜 취소된 결제 2건이었습니다.",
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
              },
              {
                "id": "db-n",
                "label": "5000원 취소 DONE",
                "tone": "default"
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
          "label": "새 키 · 5000원",
          "description": "클라이언트가 새 키로 같은 금액 5000원 취소를 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "같은 금액·사유?",
          "description": "결제 서버가 같은 금액·사유인지 본다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "client",
          "kind": "response",
          "label": "처음 답",
          "description": "새 취소를 재요청으로 보고 처음 답을 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "pg",
          "kind": "error",
          "label": "취소 1건",
          "description": "두 번째 취소가 PG에 가지 않아 취소가 1건만 남는다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "취소 1건",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "두 번째 취소가 안 감",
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
      "title": "비교 B. 키를 쓰지 않고 지금 결제 상태로 답하면",
      "detail": [
        "비교 B는 3장 승인 재요청 방식입니다. 부분 취소 뒤에는 결제가 아직 승인 상태라 **재요청을 새 취소로** 보내고, 전액 취소 뒤에는 새 취소까지 재요청으로 봤습니다. 계약 24개 중 6개가 실패했습니다.",
        "같은 취소 묶음에서 PG가 실제로 취소한 건은 18건으로 뜻한 14건보다 많았습니다. 그런데 우리 기록에도 새 줄로 남겨, 남은 금액과 카드사 잔액이 다른 결제는 0건으로 보였습니다."
      ],
      "note": "우리 기록과 PG 잔액이 함께 더 줄어서 둘을 비교하면 같아 보입니다. 기록이 PG와 맞는지만 봐서는 부족한 경우입니다.",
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
              },
              {
                "id": "db-n",
                "label": "남은 10000원",
                "tone": "default"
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
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 키로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "아직 APPROVED",
          "description": "결제 서버가 결제가 아직 APPROVED인 것을 본다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "새 취소로 5000원",
          "description": "재요청을 새 취소로 보내 PG에서 한 번 더 취소된다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "한 번 더 취소",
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
          "label": "새 줄",
          "description": "우리 기록에도 새 줄이 생겨 PG와 같아 보인다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "PG와 같아 보임",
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
      "title": "결정 4. REQUESTED를 먼저 기록하고, 결과 모름은 보정으로 맞춘다",
      "detail": [
        "이 장에서는 취소 요청을 먼저 기록하고(`REQUESTED`), PG 호출은 트랜잭션 밖에서 한 뒤 결과를 따로 기록하며, PG 답을 받지 못한 취소는 결과 모름(`UNKNOWN`)으로 남겨 4장 보정을 넓혀 맞추기로 했습니다. PG를 부르기 전에 남긴 줄이 있어야 **보정이 맞출 대상이 생기기** 때문입니다.",
        "보정은 대기 시간이 지난 취소가 있는 결제를 골라 주문번호로 PG에 조회하고, `cancels` 가운데 같은 금액의 `DONE` 취소가 있으면 `DONE`, 없으면 `FAILED`로 닫습니다."
      ],
      "note": "비용: 취소마다 트랜잭션이 두 번 돌고, 결과 모름 확정까지 대기 시간과 보정 주기(기본 1분, 1분)가 걸립니다. 금액으로 짝을 지어, 같은 금액의 결과 모름 취소가 여럿이면 어느 키가 `DONE`이 되는지는 실제와 바뀔 수 있습니다.",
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
                "label": "APPROVED",
                "tone": "committed"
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
          "to": "db",
          "kind": "data",
          "label": "REQUESTED 커밋",
          "description": "결제 서버가 취소 요청을 REQUESTED로 먼저 커밋한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "REQUESTED",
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
          "label": "5000원",
          "description": "결제 서버가 PG에 5000원 취소를 보낸다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "PARTIAL_CANCELED",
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
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "시간 초과",
          "description": "PG 답이 시간 안에 오지 않는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "UNKNOWN",
          "description": "결제 서버가 취소를 UNKNOWN으로 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "UNKNOWN",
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
          "description": "결제 서버가 504로 답한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "대기 시간 지난 취소",
          "description": "주기 보정이 대기 시간이 지난 취소를 고른다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "주문번호로 조회",
          "description": "주기 보정이 PG에 주문번호로 조회한다"
        },
        {
          "id": "e8",
          "time": "8",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "cancels DONE",
          "description": "PG가 cancels에 DONE 취소를 담아 답한다"
        },
        {
          "id": "e9",
          "time": "9",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "주기 보정이 취소를 DONE으로 닫아 남은 금액이 10000원이 된다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "DONE",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "남은 10000원",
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
      "title": "비교 C. PG를 먼저 부르고 답을 받은 뒤에 기록하면",
      "detail": [
        "비교 C는 확인만 하고 아무것도 남기지 않은 채 PG를 부릅니다. 시간 초과로 끝난 취소는 **우리 쪽에 남은 것이 없어** 보정이 그 결제를 대상으로 고르지 않고, 남은 금액 15000원이 PG 잔액 10000원과 어긋났습니다.",
        "계약 24개 중 3개가 실패했고, 메시지는 모두 `[결제에 남은 취소] Expecting actual not to be empty`였습니다. 시간 초과 뒤 같은 키로 다시 온 테스트는 PG가 멱등키로 첫 응답을 돌려줘 통과했습니다."
      ],
      "note": "같은 취소 묶음에서 비교 C는 PG가 뜻한 만큼 14건을 취소했지만, 잔액이 다른 결제가 4건이었습니다.",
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
                "label": "APPROVED",
                "tone": "committed"
              },
              {
                "id": "db-n",
                "label": "남은 15000원",
                "tone": "default"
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
          "to": "pg",
          "kind": "request",
          "label": "5000원",
          "description": "결제 서버가 아무것도 남기지 않고 PG에 5000원 취소를 보낸다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 10000원",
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
          "to": "client",
          "kind": "error",
          "label": "504",
          "description": "결제 서버가 504로 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "기다리는 취소 없음",
          "description": "주기 보정은 기다리는 취소가 없어 이 결제를 고르지 않는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "db",
          "kind": "error",
          "label": "APPROVED",
          "description": "남은 금액 15000원이 PG 잔액 10000원과 어긋난다",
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
                    "label": "15000 ≠ PG 10000",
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
      "title": "결정 5. 고객의 Idempotency-Key를 PG에도 넘긴다",
      "detail": [
        "이 장에서는 고객이 보낸 `Idempotency-Key`를 PG 취소 요청 헤더에도 그대로 넘기고, 결과를 남기지 못한 취소에 같은 키로 다시 오면 PG에 같은 키로 다시 보내 **PG의 첫 응답으로 닫기로** 했습니다.",
        "PG가 409 `IDEMPOTENT_REQUEST_PROCESSING`으로 답하면 취소를 그대로 두고 202로 답합니다. 202는 4장의 결과 모름 승인 재요청과 같은 뜻으로 씁니다."
      ],
      "note": "비용: 고객의 키가 그대로 PG로 나가고, 키 길이 상한을 PG(300자)와 맞춰야 합니다. 토스페이먼츠 멱등키의 15일 유효 기간은 Mock PG가 흉내 내지 않아 확인하지 못했습니다.",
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
                "label": "UNKNOWN",
                "tone": "warn"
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
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 키로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "결과 기다리는 취소",
          "description": "결제 서버가 결과를 기다리는 취소를 찾는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "같은 Idempotency-Key",
          "description": "결제 서버가 같은 Idempotency-Key로 PG에 다시 보낸다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "첫 응답",
          "description": "PG가 첫 응답을 돌려준다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "결제 서버가 취소를 DONE으로 닫는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "DONE",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "남은 10000원",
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
      "id": "s12",
      "title": "비교 D. PG에 멱등키를 넘기지 않으면",
      "detail": [
        "비교 D는 멱등키 헤더를 붙이지 않는 PG 클라이언트만 바꿔 끼웠습니다. 시간 초과 뒤 같은 키로 다시 온 취소를 PG가 **새 취소로 받아 두 번 취소**했고(`expected: 1 but was: 2`), 우리는 10000원으로 답했지만 PG 잔액은 5000원이었습니다.",
        "계약 24개 중 2개가 실패했습니다. 두 번째 PG 취소는 우리 기록 어디에도 남지 않습니다."
      ],
      "note": "같은 취소 묶음에서 비교 D는 실제 취소 16건, 더 취소된 결제 2건, 잔액이 다른 결제 2건이었습니다.",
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
                "label": "잔액 10000원",
                "tone": "new"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-b",
                "label": "UNKNOWN",
                "tone": "warn"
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
          "label": "같은 키로 다시",
          "description": "클라이언트가 같은 키로 다시 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "헤더 없이 5000원",
          "description": "결제 서버가 멱등키 헤더 없이 PG에 5000원 취소를 보낸다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "잔액 5000원",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "한 번 더 취소",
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
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "취소됨",
          "description": "PG가 새 취소로 받아 취소됐다고 답한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "DONE",
          "description": "결제 서버는 취소를 DONE으로 기록한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "DONE",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "남은 10000원",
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
          "label": "남은 10000원",
          "description": "결제 서버는 10000원으로 답하지만 PG 잔액은 5000원이다"
        }
      ]
    },
    {
      "id": "s13",
      "title": "같은 취소 묶음 12건으로 잰 결과",
      "detail": [
        "결제 12건(모두 15000원 승인, 부분 취소 5000원)을 여섯 경우에 2건씩 두고, 고객이 뜻한 PG 취소는 14건입니다. 운영 구현은 PG가 **14건을 취소**해 뜻한 수와 같았고, 잔액이 다른 결제는 0건이었습니다.",
        "전체 테스트는 4장의 373개에 5장 87개를 더해 **460개가 모두 통과**했습니다. 라인 커버리지는 99.3%(567줄 중 563줄)입니다."
      ],
      "note": "받은 요청 16건 가운데 2건은 시간 초과 뒤 같은 키로 다시 보내 PG가 첫 응답을 돌려준 요청입니다. 비교 구현은 `knownFailingTest`에서 164개 중 39개가 실패했습니다.",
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
                "label": "APPROVED",
                "tone": "committed"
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
          "label": "12건 묶음",
          "description": "클라이언트가 결제 12건에 취소 묶음을 보낸다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "요청 16건",
          "description": "결제 서버가 PG에 요청 16건을 보내고 PG는 14건을 취소한다",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "취소 14건",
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
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "보정 조회",
          "description": "주기 보정이 PG에 조회한다"
        },
        {
          "id": "e4",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "기다리는 취소",
          "description": "주기 보정이 기다리는 취소를 고른다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "어긋남 0건",
          "description": "PG와 잔액이 다른 결제가 0건이다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVED 10 · 취소 2",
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
        "같은 결제에 같은 금액의 결과 모름 취소가 여럿이면, 보정이 금액으로 짝을 지어 **어느 키가 `DONE`이 될지는 실제와 바뀔 수 있습니다.** 끝난 취소의 금액 합은 맞습니다. PG 취소 응답의 `cancels` 마지막 칸을 이번 취소로 읽는데, 순서를 보장한다는 문구는 찾지 못했습니다.",
        "같은 키의 취소나 같은 결제의 다른 취소가 동시에 들어오는 경우는 다루지 않았고, 7장 동시성 제어에서 다룹니다."
      ],
      "note": "결제 조회 API에 남은 금액이 없고 취소 목록 API도 없어서, 클라이언트는 취소 응답의 `balanceAmount`로만 남은 금액을 압니다.",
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
                "label": "UNKNOWN 2개",
                "tone": "warn"
              },
              {
                "id": "db-n",
                "label": "같은 5000원",
                "tone": "default"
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
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "주문번호로 조회",
          "description": "주기 보정이 PG에 주문번호로 조회한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "5000원 취소",
          "description": "PG가 5000원 취소가 끝났다고 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "control",
          "label": "금액으로 짝짓기",
          "description": "같은 금액의 결과 모름 취소가 여럿이면 어느 키가 DONE이 될지 바뀔 수 있다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "어느 키가 DONE?",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "금액 합은 맞음",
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
      "취소마다 `payment_cancel`에 한 줄을 남기고, 남은 금액은 끝난 취소의 합으로 계산합니다.",
      "결제 상태는 그대로 두고 남은 금액 안에서 취소를 받으며, 남은 금액이 0원이 되면 `CANCEL` 전이로 닫습니다. 받을지는 PG에 보내기 전에 결제가 판단합니다.",
      "`Idempotency-Key`를 반드시 받고, 같은 키·같은 내용이면 남긴 결과로 답하고, 같은 키에 다른 내용이면 422로 답합니다.",
      "취소를 `REQUESTED`로 먼저 기록하고, PG 답을 받지 못한 취소는 `UNKNOWN`으로 남겨 주기 보정이 PG 조회로 맞춥니다.",
      "고객의 `Idempotency-Key`를 PG에도 넘겨, 결과를 남기지 못한 취소의 재요청은 PG의 첫 응답으로 닫습니다.",
      "같은 취소 묶음 12건에서 PG가 뜻한 대로 14건을 취소했고 잔액이 다른 결제는 0건이었으며, 전체 460개 테스트가 통과했습니다."
    ]
  }
}

export default lesson
