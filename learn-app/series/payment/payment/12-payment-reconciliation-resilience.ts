// 12장 대사와 장애 대응 — 사실은 content/payment-reconciliation-resilience/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-reconciliation-resilience",
  "category": "payment",
  "order": 12,
  "title": "대사와 장애 대응",
  "subtitle": "카드사 거래 내역으로 하루치 결제를 맞추고, 상태 이력과 승인 차단기, 운영 지표와 정리를 둡니다.",
  "section": "4부 운영",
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
      "sublabel": "confirm()"
    },
    {
      "id": "ops",
      "label": "운영 지표",
      "kind": "monitor",
      "x": 345,
      "y": 129,
      "sublabel": "Micrometer"
    },
    {
      "id": "pg",
      "label": "Mock PG",
      "kind": "host",
      "x": 640,
      "y": 129,
      "sublabel": "카드사",
      "w": 200
    },
    {
      "id": "db",
      "label": "MySQL",
      "kind": "db",
      "x": 640,
      "y": 495,
      "sublabel": "결제·이력·대사 결과",
      "w": 200
    },
    {
      "id": "sched",
      "label": "매일 작업",
      "kind": "scheduler",
      "x": 905,
      "y": 321,
      "sublabel": "대사 · 정리"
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
      "id": "server-ops",
      "from": "server",
      "to": "ops"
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
    "problem": "카드사에서만 취소되고 알림이 닿지 않은 결제는 4·5·6장 맞추기를 모두 돌려도 승인으로 남고, 어긋난 결제와 상태 이력을 남길 곳이 없습니다. 카드사 장애 동안에는 승인이 읽기 시간 제한까지 기다려 결과 모름이 되고, 실패 모음이나 릴레이가 밀려도 밖에서 볼 수 없습니다.",
    "why": [
      "하루치 카드사 거래 내역을 `GET /v1/transactions`로 5000건씩 읽어 결제 키로 우리 결제와 맞추고, 어긋남을 대사 결과 표에 남깁니다. 우리 기록이 뒤처진 결제만 카드사에 다시 조회해 6장 따라가기로 고치고, 나머지는 운영자 확인으로 남깁니다.",
      "상태를 바꾼 트랜잭션에서 이력을 한 줄씩 남기고, 승인 요청 앞에 Resilience4j 차단기를 두어 실패가 기준을 넘으면 카드사에 보내지 않고 바로 실패시킵니다(503).",
      "실패 모음 수·릴레이 밀림·대사 어긋남·차단기 상태를 Micrometer 지표로 내고, 보존 기간이 지난 보낸 `payment_outbox` 줄과 받은 기록·처리한 명령을 매일 지웁니다."
    ],
    "goals": [
      "카드사에서만 취소된 결제가 승인으로 남는 모습",
      "거래 내역을 결제 키로 맞춰 뒤처진 결제만 따라가는 과정",
      "상태 전이마다 이력이 한 줄씩 쌓이는 모습",
      "열린 차단기가 승인을 보내지 않고 503으로 끝내는 흐름",
      "지표 읽기와 보존 기간 정리"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "승인은 시간 제한만 거치고, 맞추기는 4·5·6장뿐이다",
      "detail": [
        "출발 코드(`ch12-start`)의 운영 코드는 11장 그대로입니다. 결제 서버가 가진 맞추기는 4장 보정, 5장 취소 보정, 6장 받은 알림 처리뿐이고, 상태 이력·대사 결과·운영 지표는 없습니다. 보낸 결과와 받은 기록을 지우는 일도 없습니다.",
        "카드사 승인 요청은 2장의 시간 제한(연결 1초·읽기 5초)만 거칩니다. 답을 받지 못하면 `PaymentGatewayNoResponseException`이 되고, 그 결제는 결과 모름(`APPROVAL_UNKNOWN`)으로 남습니다."
      ],
      "note": "이 글의 카드사는 이 연재에서 PG(Mock PG)를 가리킵니다.",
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
          "ops": {
            "status": "removed",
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
          "description": "결제 서버가 결제를 인증 상태로 남긴다",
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
          "description": "결제 서버가 2장의 시간 제한(연결 1초·읽기 5초)만 두고 카드사에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "response",
          "label": "승인됨",
          "description": "카드사가 승인했다고 답한다",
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
          "description": "결제 서버가 결제를 `APPROVED`로 바꾼다",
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
          "label": "승인 결과",
          "description": "결제 서버가 클라이언트에 승인 결과를 돌려준다"
        }
      ]
    },
    {
      "id": "s2",
      "title": "카드사에서만 취소된 결제가 승인으로 남는다",
      "detail": [
        "가맹점 관리 화면에서 카드사만 결제를 취소하고(`cancelAtCardCompany`), 그 알림은 처음 전송과 재전송 7번이 모두 닿지 않게 했습니다. 4장 보정, 5장 취소 보정, 6장 알림 처리를 모두 돌려도 전액 취소된 결제는 `APPROVED`였습니다(기대 `APPROVAL_CANCELED`).",
        "부분 취소된 결제의 남은 금액은 **15000원**이었습니다(카드사 10000원). 4장 보정은 결과 모름·인증 상태만 보고 6장은 받은 알림만 보는데, 이 결제는 승인 상태이고 알림이 하나도 닿지 않았습니다."
      ],
      "note": "알림은 받는 곳이 없는 주소(`http://localhost:1/…`)로 보내 닿지 않게 만듭니다.",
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
          "ops": {
            "status": "removed",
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
          "from": "pg",
          "to": "pg",
          "kind": "control",
          "label": "CANCELED",
          "description": "가맹점 관리 화면에서 카드사만 결제를 취소한다(`cancelAtCardCompany`)",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "CANCELED",
                    "tone": "expired"
                  },
                  {
                    "id": "pg-n",
                    "label": "관리 화면 취소",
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
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "알림 닿지 않음",
          "description": "취소 알림은 처음 전송과 재전송 7번이 모두 닿지 않는다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "4·5·6장 맞추기",
          "description": "결제 서버가 4장 보정, 5장 취소 보정, 6장 알림 처리를 모두 돌려도 결제는 그대로다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "4·5·6장 맞추기",
                    "tone": "default"
                  },
                  {
                    "id": "server-n",
                    "label": "모두 돌려도 그대로",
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
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "APPROVED",
          "description": "우리 기록은 기대한 `APPROVAL_CANCELED`가 아니라 `APPROVED`로 남는다",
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
                    "label": "기대는 전액 취소",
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
      "title": "어긋남도, 이력도, 지표도 남길 곳이 없다",
      "detail": [
        "금액이 다른 결제, 우리에게만 있는 결제, 카드사에만 있는 결제, 우리 쪽만 취소된 결제 모두 대사 결과가 0줄이었습니다. 이력 계약은 9개 중 8개가 실패해, 결제가 언제 어떤 길로 지금 상태가 됐는지 되짚을 곳이 없습니다.",
        "운영 신호 계약에서는 지표 6개가 값이 없어 실패했고, 보존 기간이 지난 보낸 결과·받은 기록·처리한 명령을 지우는 계약 3개가 실패했습니다. 통과한 11개는 고치지 않음·남지 않음·지우지 않음·막지 않음 쪽 계약이라 출발 코드에서도 맞았습니다."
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
          "ops": {
            "status": "removed",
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
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "대사 결과·이력",
          "description": "결제 서버가 어긋난 결제의 대사 결과와 상태 이력을 찾는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "db",
          "to": "server",
          "kind": "response",
          "label": "0줄",
          "description": "남길 곳이 없어 0줄이 돌아온다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "남길 곳 없음",
          "description": "어긋남·이력을 남길 곳이 없고, 보낸 결과와 받은 기록은 지우지 않고 쌓인다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "남길 곳 없음",
                    "tone": "expired"
                  },
                  {
                    "id": "db-n",
                    "label": "지우지 않고 쌓임",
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
      "title": "카드사 장애 동안 승인이 시간 제한까지 기다린다",
      "detail": [
        "카드사가 답하지 않는 승인이 기준 횟수만큼 쌓인 뒤에도 다음 승인을 카드사에 보냈고(기대 0번, 실제 1번), 그 승인은 계약의 읽기 시간 제한 1초를 기다린 뒤(**1.02초**) 결과 모름으로 남았습니다.",
        "장애 동안 DB 연결도 붙잡는지 봤는데, 재현되지 않았습니다. 2장에서 승인 요청을 트랜잭션 밖으로 뺐기 때문입니다. 운영 읽기 시간 제한 5초로 잰 측정에서는 승인 응답이 중앙 5036~5040ms였고, 60건이 모두 결과 모름이었습니다."
      ],
      "note": "카드사 장애는 Mock PG가 승인 요청을 받고 답하지 않다가 아무것도 남기지 않는 방식(LOST)으로 만들었습니다.",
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
          "ops": {
            "status": "removed",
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
          "description": "클라이언트가 카드사 장애 동안 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "실패가 기준 횟수만큼 쌓인 뒤에도 결제 서버가 카드사에 승인을 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "1초 안에 답 없음",
          "description": "카드사가 답하지 않아 결제 서버가 읽기 시간 제한까지 기다린다(계약 1초 제한에서 1.02초)",
          "apply": {
            "nodes": {
              "pg": {
                "items": [
                  {
                    "id": "pg-b",
                    "label": "LOST",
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
          "label": "APPROVAL_UNKNOWN",
          "description": "결제 서버가 결제를 결과 모름(`APPROVAL_UNKNOWN`)으로 남긴다",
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
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "답 없음",
          "description": "클라이언트가 승인 결과를 받지 못한다"
        }
      ]
    },
    {
      "id": "s5",
      "title": "결정 1. 하루치 거래 내역을 읽어 결제 키로 맞춘다",
      "detail": [
        "이 장에서는 하루치 카드사 거래 내역을 모두 읽어 결제 키로 묶고, 우리 결제와 결제 키로 맞춰 본 뒤 어긋난 결제를 대사 결과 표(`reconciliation_result`)에 남기기로 했습니다.",
        "대사는 작업 잠금(`payment-daily-reconciliation`)을 맡은 서버 한 대만 매일 4시(Asia/Seoul)에 어제를 돕니다. `GET /v1/transactions`로 그날 0시부터 23:59:59까지를 **5000건씩** 묻고, 어긋남은 `STATUS_BEHIND`·`STATUS_MISMATCH`·`AMOUNT_MISMATCH`·`OURS_ONLY`·`PG_ONLY` 다섯 종류로 나눕니다."
      ],
      "note": "비용: 거래 상태의 뜻, 취소 거래의 금액, 거절·만료 거래, 날짜의 시간대와 끝 초는 문서로 확인하지 못한 가정이고, 대사 시각 4시도 가정입니다. 대사는 하루에 한 번이라 알림이 닿지 않은 카드사 쪽 취소는 다음 날 4시 대사 전까지 승인으로 남습니다.",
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
          "ops": {
            "status": "removed",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "CANCELED",
                "tone": "expired"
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
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "GET /v1/transactions",
          "description": "작업 잠금을 맡은 서버 한 대가 매일 4시에 어제 거래 내역을 `GET /v1/transactions`로 묻는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "5000건씩 쪽마다",
          "description": "카드사가 그날 0시부터 23:59:59까지의 거래를 5000건씩 쪽마다 돌려준다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "request",
          "label": "그날 인증한 결제",
          "description": "매일 작업이 그날 인증한 우리 결제를 JDBC 한 문장으로 잠그지 않고 읽는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "sched",
          "kind": "control",
          "label": "결제 키로 견줌",
          "description": "거래 내역을 결제 키로 묶어 우리 결제와 금액, 단계, 남은 금액 순서로 견준다",
          "apply": {
            "nodes": {
              "sched": {
                "items": [
                  {
                    "id": "sched-b",
                    "label": "결제 키로 견줌",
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
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "대사 결과 한 줄",
          "description": "어긋남을 `reconciliation_result`에 (날짜, 결제 키, 종류)마다 한 줄로 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "STATUS_BEHIND",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "종류마다 한 줄",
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
      "title": "비교. 결제마다 카드사 단건 조회",
      "detail": [
        "결제마다 단건 조회하는 비교는 그날 인증한 우리 결제마다 카드사 결제를 조회해 6장 따라가기를 돌립니다. 카드사에서만 취소된 결제는 운영 구현과 같이 모두 맞췄지만, 금액 다름·카드사에만·우리 쪽만 취소를 남기지 못해 대사 계약 13개 중 4개가 실패했습니다.",
        "측정(두 번 실행)에서 결제 1천 건은 운영 306~434ms, 결제마다 조회 4783~4984ms였습니다. 1만 건은 운영 **995~1033ms**(거래 조회 3번, 결제 조회 100번), 결제마다 조회 **35263~36130ms**(결제 조회 1만 번)였습니다."
      ],
      "note": "측정은 우리 결제 N건과 카드사 결제 N건을 만들고 1%를 카드사에서만 전액 취소한 뒤(알림 끔) 대사를 한 번 부른 시간입니다. 두 방식 모두 카드사에서만 취소된 10건·100건을 모두 맞췄습니다.",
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
          "ops": {
            "status": "removed",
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
          "to": "db",
          "kind": "request",
          "label": "그날 인증한 결제",
          "description": "비교 구현이 그날 인증한 우리 결제를 읽는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "결제마다 조회",
          "description": "비교 구현이 결제마다 카드사 결제를 단건 조회한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "카드사 결제",
          "description": "카드사가 결제마다 답하고, 비교 구현이 6장 따라가기를 돌린다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sched",
          "to": "sched",
          "kind": "control",
          "label": "조회 1만 번",
          "description": "1만 건이면 조회가 1만 번 생기고, 카드사에만 있는 결제는 찾지 못한다",
          "apply": {
            "nodes": {
              "sched": {
                "items": [
                  {
                    "id": "sched-b",
                    "label": "조회 1만 번",
                    "tone": "expired"
                  },
                  {
                    "id": "sched-n",
                    "label": "카드사에만은 못 찾음",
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
      "title": "결정 2. 뒤처진 결제만 따라가고 나머지는 운영자 확인",
      "detail": [
        "이 장에서는 우리 기록이 카드사보다 뒤처진 결제만 6장 따라가기로 고치고, 금액이 다르거나 한쪽에만 있거나 우리가 앞선 결제는 고치지 않고 운영자 확인으로 남기기로 했습니다.",
        "뒤처진 결제는 거래 내역 값을 그대로 쓰지 않고 카드사에 다시 조회해, 6장 웹훅과 같은 `PaymentWebhookRecorder.follow`로 따라갑니다. 대사 결과는 `FOLLOWED`, 나머지는 `NEEDS_REVIEW`입니다. 기록만 하는 비교는 3개, 모두 카드사에 맞추는 비교는 7개가 실패했습니다."
      ],
      "note": "비용: 운영자 확인으로 남은 줄을 닫는 길(API·명령)은 만들지 않았습니다. 뒤처진 결제마다 카드사 조회가 한 번씩 생겨, 측정에서 1천 건 중 10건, 1만 건 중 100건이 뒤처졌고 조회도 10번·100번이었습니다.",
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
          "ops": {
            "status": "removed",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "CANCELED",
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
                "tone": "warn"
              },
              {
                "id": "db-n",
                "label": "STATUS_BEHIND",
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
          "label": "카드사에 다시 조회",
          "description": "`STATUS_BEHIND`인 결제는 거래 내역 값을 그대로 쓰지 않고 카드사에 다시 조회한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "pg",
          "to": "sched",
          "kind": "response",
          "label": "CANCELED",
          "description": "카드사가 취소된 결제라고 답한다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "follow",
          "description": "`PaymentWebhookRecorder.follow`가 계기 `DAILY_RECONCILIATION`으로 결제를 `APPROVAL_CANCELED`로 따라간다",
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
          "time": "4",
          "from": "sched",
          "to": "sched",
          "kind": "control",
          "label": "FOLLOWED",
          "description": "따라간 결제는 `FOLLOWED`, 금액이 다른 결제 등 나머지는 `NEEDS_REVIEW`로 남긴다",
          "apply": {
            "nodes": {
              "sched": {
                "items": [
                  {
                    "id": "sched-b",
                    "label": "FOLLOWED",
                    "tone": "committed"
                  },
                  {
                    "id": "sched-n",
                    "label": "나머지는 운영자 확인",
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
      "title": "결정 3. 상태를 바꾼 트랜잭션에서 이력을 한 줄씩 남긴다",
      "detail": [
        "이 장에서는 결제 상태가 바뀔 때마다 그 트랜잭션에서 `payment_status_history`에 이전 상태·다음 상태·행위·계기·바뀐 때를 한 줄씩 남기기로 했습니다. 상태가 롤백되면 이력도 남지 않습니다.",
        "계기는 `CONFIRM`·`APPROVAL_RECONCILIATION`·`WEBHOOK`·`CANCEL`·`CANCEL_RECONCILIATION`·`DAILY_RECONCILIATION` 여섯 가지입니다. 9장 결제 결과 기록(`payment_outbox`)으로 대신하는 비교는 `null -> APPROVED` 한 줄만 남아 9개 중 7개가 실패했습니다."
      ],
      "note": "비용: 상태 전이마다 한 줄이 쌓이고, 이력을 지우는 코드는 없습니다. 12장 이전에 만든 결제에는 이력이 없습니다.",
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
          "ops": {
            "status": "removed",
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
          "to": "db",
          "kind": "data",
          "label": "인증 + 이력 CONFIRM",
          "description": "결제 서버가 인증과 함께 계기 `CONFIRM` 이력을 같은 트랜잭션에서 한 줄 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "AUTHENTICATED",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "이력 1줄",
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
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 카드사에 승인을 요청한다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "답 없음",
          "description": "카드사가 답하지 않는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "결과 모름 + 이력",
          "description": "결과 모름으로 바꾼 트랜잭션에서 이력이 한 줄 더 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "APPROVAL_UNKNOWN",
                    "tone": "warn"
                  },
                  {
                    "id": "db-n",
                    "label": "이력 2줄",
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
          "to": "db",
          "kind": "data",
          "label": "보정 승인 + 이력",
          "description": "4장 보정이 승인으로 맞추며 계기 `APPROVAL_RECONCILIATION` 이력을 남긴다",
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
                    "label": "이력 3줄",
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
      "title": "결정 4. 승인 요청 앞에 차단기를 둔다",
      "detail": [
        "이 장에서는 카드사 승인 요청에 Resilience4j 서킷 브레이커(이하 차단기)를 두어, 답 없음·카드사 오류가 기준을 넘으면 정한 시간 동안 승인을 요청하지 않고 바로 실패시키기로 했습니다.",
        "열려 있으면 카드사에 보내지 않고 `PaymentGatewayUnavailableException`(**503**, `PAYMENT_GATEWAY_UNAVAILABLE`)을 던지고, `recordApprovalNotRequested`가 결제를 승인 없이 닫고 잡아 둔 재고·쿠폰·포인트를 돌려줍니다. 카드사에 보내지 않았으니 결과 모름이 생기지 않습니다."
      ],
      "note": "비용: 운영 값(최근 20번 중 50%, 최소 10번, 열린 시간 30초)은 운영 기준이 없어 둔 가정입니다. 차단기는 승인에만 두고 취소·조회·보정·대사는 거치지 않으며, 열린 동안에도 재고는 잡았다가 돌려줍니다. 거절(4xx)은 성공으로 셉니다.",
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
          "ops": {
            "status": "removed",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "답 없음",
                "tone": "expired"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": []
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
          "label": "승인 요청",
          "description": "클라이언트가 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "OPEN",
          "description": "답 없음·카드사 오류가 기준을 넘어 차단기가 열려 있다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "OPEN",
                    "tone": "expired"
                  },
                  {
                    "id": "server-n",
                    "label": "실패가 기준을 넘음",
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
          "to": "pg",
          "kind": "error",
          "label": "보내지 않음",
          "description": "차단기가 `CallNotPermittedException`으로 막아 카드사에 승인을 보내지 않는다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "승인 없이 닫음",
          "description": "`recordApprovalNotRequested`가 결제를 승인 없이 닫고 잡아 둔 재고·쿠폰·포인트를 돌려준다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "결과 모름 아님",
                    "tone": "committed"
                  },
                  {
                    "id": "db-n",
                    "label": "재고·쿠폰·포인트 반환",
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
          "label": "503",
          "description": "결제 서버가 `PaymentGatewayUnavailableException`으로 503을 돌려준다"
        }
      ]
    },
    {
      "id": "s10",
      "title": "비교. 장애 15초 동안 고객 20명이 승인을 요청하면",
      "detail": [
        "장애 15초 동안 고객 20명이 쉬지 않고 승인을 요청했습니다(두 번 실행). 시간 제한만은 승인 60건이 모두 5초를 기다리고(중앙 5036~5040ms) 모두 결과 모름이 됐습니다. 다시 시도는 20건이 한 건에 15초씩 걸려 모두 결과 모름이었고, 카드사는 같은 결제의 승인을 세 번씩, 모두 60번 받았습니다.",
        "차단기는 처음 20건만 결과 모름이 되고, 나머지 3600여 건은 승인 요청 없이 바로 실패했습니다. 처음 20건을 포함한 **승인 요청 전체(3710건·3643건)의 응답 중앙값이 33ms**였습니다."
      ],
      "note": "처음 20건은 최소 10번이 차기 전에 이미 보낸 요청이라 읽기 시간 제한 5초를 기다렸습니다. 승인 실패는 3690건·3623건이었고, 고객은 결제를 다시 해야 합니다. 계약에서는 시간 제한만과 다시 시도가 각각 6개 중 4개 실패했습니다.",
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
          "ops": {
            "status": "removed",
            "items": []
          },
          "pg": {
            "status": "idle",
            "items": [
              {
                "id": "pg-b",
                "label": "LOST",
                "tone": "expired"
              }
            ]
          },
          "db": {
            "status": "idle",
            "items": []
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
          "label": "처음 20건",
          "description": "장애 15초 동안 고객 20명이 쉬지 않고 승인을 요청한다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "승인",
          "description": "결제 서버가 처음 20건을 카드사에 보낸다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pg",
          "to": "server",
          "kind": "error",
          "label": "5초 답 없음",
          "description": "카드사가 답하지 않아 처음 20건은 읽기 시간 제한 5초를 기다려 결과 모름이 된다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "server",
          "to": "server",
          "kind": "control",
          "label": "OPEN",
          "description": "실패가 기준(최근 20번 중 50%, 최소 10번)을 넘어 차단기가 열린다",
          "apply": {
            "nodes": {
              "server": {
                "items": [
                  {
                    "id": "server-b",
                    "label": "OPEN",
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
          "from": "client",
          "to": "server",
          "kind": "request",
          "label": "다음 승인",
          "description": "고객들이 이어서 다음 승인을 요청한다"
        },
        {
          "id": "e6",
          "time": "6",
          "from": "server",
          "to": "pg",
          "kind": "error",
          "label": "보내지 않음",
          "description": "열린 차단기가 카드사에 승인을 보내지 않는다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "server",
          "to": "client",
          "kind": "error",
          "label": "503 바로 실패",
          "description": "나머지 3600여 건은 바로 실패하고, 승인 요청 전체의 응답 중앙값은 33ms다"
        }
      ]
    },
    {
      "id": "s11",
      "title": "결정 5. 밀리고 쌓이는 것을 지표로 낸다",
      "detail": [
        "이 장에서는 실패 모음 수·릴레이 밀림·대사 어긋남·차단기 상태를 Micrometer 지표로 내고, 보존 기간이 지난 보낸 `payment_outbox` 줄과 받은 기록·처리한 명령을 매일 지우기로 했습니다.",
        "지표 여섯 개는 모두 게이지라 읽을 때마다 DB 집계 한 문장이나 브로커 조회로 값을 새로 셉니다. 결제 서버는 `payment.outbox.unsent`·`payment.outbox.oldest-unsent-age`·`payment.reconciliation.open-mismatches`·`payment.pg.circuit.state`를, 주문·재고 서비스는 `order.dead-letter.pending`·`inventory.dead-letter.pending`을 냅니다."
      ],
      "note": "비용: 지표를 읽을 때마다 DB 집계나 브로커 조회가 생깁니다. 주문 서비스는 웹 서버가 없어 지표를 밖에서 볼 수 없고, Prometheus 같은 수집기는 붙이지 않았습니다.",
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
          "ops": {
            "status": "active",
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
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ops",
          "to": "server",
          "kind": "request",
          "label": "/actuator/metrics",
          "description": "운영 지표가 `/actuator/metrics/{이름}`으로 결제 서버의 게이지를 읽는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "집계 한 문장",
          "description": "게이지가 읽을 때마다 DB 집계 한 문장으로 값을 새로 센다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "ops",
          "kind": "response",
          "label": "outbox.unsent",
          "description": "`payment.outbox.unsent`가 보내지 않은 결제 결과 수로 릴레이가 밀린 정도를 알린다",
          "apply": {
            "nodes": {
              "ops": {
                "items": [
                  {
                    "id": "ops-b",
                    "label": "릴레이 밀림",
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
          "from": "ops",
          "to": "server",
          "kind": "request",
          "label": "circuit.state",
          "description": "운영 지표가 `payment.pg.circuit.state`를 읽는다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "server",
          "to": "ops",
          "kind": "response",
          "label": "0 닫힘 · 1 열림",
          "description": "결제 서버가 차단기 상태를 0 닫힘·1 열림 같은 숫자로 돌려준다",
          "apply": {
            "nodes": {
              "ops": {
                "items": [
                  {
                    "id": "ops-b",
                    "label": "차단기 상태",
                    "tone": "new"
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
      "title": "결정 5. 보존 기간이 지난 줄을 매일 지운다",
      "detail": [
        "이 장에서는 정리를 매일 4시 30분에 돌리기로 했습니다. 결제 서버는 7일 전에 보낸 `payment_outbox` 줄을 지우고 보내지 않은 줄은 지우지 않습니다. 주문 서비스는 14일 전에 받은 `received_payment_event`, 재고 서비스는 14일 전에 처리한 `processed_stock_command`를 지웁니다.",
        "한 문장으로 오래 잠그지 않도록 `delete … order by id limit 1000`을 되풀이합니다. 지운 뒤 같은 메시지가 다시 와도 11장 결정 2(마지막으로 반영한 번호)가 주문과 예약을 바꾸지 않습니다. 지우지 않음 비교는 정리 계약 3개가 실패했습니다."
      ],
      "note": "가정: 보낸 결과 7일은 Kafka 문서의 `log.retention.hours` 기본값 168시간(7일)에 맞춘 가정이고, 받은 기록·처리한 명령의 14일은 그 두 배로 둔 가정입니다. 운영 기준은 없습니다.",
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
          "ops": {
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
          "to": "sched",
          "kind": "control",
          "label": "4시 30분 정리",
          "description": "정리 작업이 매일 4시 30분에 돈다",
          "apply": {
            "nodes": {
              "sched": {
                "items": [
                  {
                    "id": "sched-b",
                    "label": "4시 30분 정리",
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
          "from": "sched",
          "to": "db",
          "kind": "data",
          "label": "보낸 지 7일 지난 줄",
          "description": "결제 서버 정리가 7일 전에 보낸 `payment_outbox` 줄을 지운다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "db",
          "kind": "control",
          "label": "1000건씩 지움",
          "description": "`delete … order by id limit 1000`을 되풀이해 지우고, 보내지 않은 줄은 남긴다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "1000건씩 지움",
                    "tone": "new"
                  },
                  {
                    "id": "db-n",
                    "label": "보내지 않은 줄은 남김",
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
      "title": "출발 코드에서 실패하던 30개가 모두 통과했다",
      "detail": [
        "12장 완성 코드의 `./gradlew clean check`는 **825개 모두 통과**했습니다. 출발 코드에서 실패하던 30개가 모두 통과했고, 12장 운영 계약 41개를 포함해 11장의 761개에서 64개가 늘었습니다.",
        "계약 네 묶음에서 운영 구현은 모두 0개 실패였습니다. 비교는 결제마다 단건 조회 4개, 기록만 3개, 모두 카드사에 맞춤 7개, 결제 결과 기록으로 대신함 7개, 시간 제한만·다시 시도 각 4개, 지표 없음 6개, 지우지 않음 3개가 실패했습니다."
      ],
      "note": "같은 코드의 첫 `clean check`에서는 결제 API·결제 취소 API 33개가 모든 요청에 404를 받아 실패했고, 다시 돌린 실행에서는 재현되지 않았습니다. 원인은 찾지 못했습니다.",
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
          "ops": {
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
          "label": "거래 내역",
          "description": "매일 작업이 하루치 거래 내역을 읽어 대사한다"
        },
        {
          "id": "e2",
          "time": "1",
          "from": "ops",
          "to": "server",
          "kind": "request",
          "label": "지표 읽기",
          "description": "운영 지표가 결제 서버의 지표를 읽는다"
        },
        {
          "id": "e3",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "상태 + 이력",
          "description": "결제 서버가 상태와 이력을 함께 남기고, 어긋남은 대사 결과에 남는다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-b",
                    "label": "어긋남 남김",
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
        "운영자가 확인할 대사 어긋남을 닫는 길(API·명령)이 없어, 사람이 본 뒤에도 그 줄은 그대로 남습니다. 매입 흐름도 없습니다. 운영 코드에 `capture()`를 부르는 흐름이 없고, 이 장에서도 만들지 않았습니다.",
        "차단기 기준값(최근 20번 중 50%, 최소 10번, 30초)과 보존 기간(보낸 `payment_outbox` 7일, 받은 기록·처리한 명령 14일)은 운영 기준 없이 둔 가정입니다. 실패 모음의 수는 지표로 보이지만, 다시 넣기는 여전히 운영자가 명령을 돌려야 합니다."
      ],
      "note": "비정상 종료 뒤 MySQL이 지운 `payment_outbox` 번호를 다시 쓸 수 있다고 문서에 적혀 있고, 그때 받는 쪽이 새 메시지를 버릴 수 있습니다. 재현하지 않았습니다.",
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
          "ops": {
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
                "label": "NEEDS_REVIEW",
                "tone": "warn"
              },
              {
                "id": "db-n",
                "label": "닫는 길 없음",
                "tone": "default"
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
          "from": "ops",
          "to": "server",
          "kind": "request",
          "label": "대사 어긋남 수",
          "description": "운영 지표가 `payment.reconciliation.open-mismatches`로 대사 어긋남 수를 읽는다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "server",
          "to": "db",
          "kind": "request",
          "label": "NEEDS_REVIEW",
          "description": "결제 서버가 `NEEDS_REVIEW`로 남은 대사 결과를 센다"
        },
        {
          "id": "e3",
          "time": "3",
          "from": "server",
          "to": "ops",
          "kind": "response",
          "label": "그대로 남음",
          "description": "닫는 길(API·명령)이 없어 사람이 본 뒤에도 그 줄이 그대로 남는다",
          "apply": {
            "nodes": {
              "ops": {
                "items": [
                  {
                    "id": "ops-b",
                    "label": "사람이 확인",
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
      "id": "s15",
      "title": "1장부터 12장까지 쌓인 것",
      "detail": [
        "11장까지 결제 서버가 카드사와 결제를 맞추는 길은 세 가지였습니다. 결과 모름·인증 상태는 4장 보정이 카드사에 조회해 닫고, 결과를 기다리는 취소는 5장 취소 보정이 맞추고, 받은 알림은 6장이 신호로 삼아 카드사 결제를 다시 읽어 따라갑니다. 12장은 여기에 하루치 대사, 상태 이력, 승인 차단기, 운영 지표와 정리를 더했습니다.",
        "이번 글로 결제 시스템 챌린지 연재를 마칩니다. 다음 장은 없습니다. 해결하지 못한 것은 남은 한계에 모아 두었고, 매입 흐름, 운영자가 확인한 대사 어긋남을 닫는 길, 차단기 기준값과 보존 기간의 운영 기준이 그 가운데 남아 있습니다."
      ],
      "note": "1장이 남긴 \"상태가 언제 어떻게 바뀌었는지 이력이 남지 않습니다\"는 결정 3으로, 9장·10장·11장이 남긴 보낸 `payment_outbox` 줄 문제는 결정 5로 닫았습니다. 1장의 매입 상태 질문에는 \"이 대사에는 매입 상태가 필요하지 않았습니다\"로 답했습니다.",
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
          "ops": {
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
          "time": "1",
          "from": "sched",
          "to": "pg",
          "kind": "request",
          "label": "하루치 대사",
          "description": "매일 작업이 카드사 거래 내역으로 하루치 대사를 돈다"
        },
        {
          "id": "e3",
          "time": "1",
          "from": "ops",
          "to": "server",
          "kind": "request",
          "label": "운영 지표",
          "description": "운영 지표가 실패 모음 수·릴레이 밀림·대사 어긋남·차단기 상태를 읽는다"
        },
        {
          "id": "e4",
          "time": "2",
          "from": "server",
          "to": "pg",
          "kind": "request",
          "label": "차단기를 거쳐 승인",
          "description": "결제 서버가 차단기를 거쳐 카드사에 승인을 요청한다"
        },
        {
          "id": "e5",
          "time": "3",
          "from": "server",
          "to": "db",
          "kind": "data",
          "label": "상태 + 이력",
          "description": "결제 서버가 상태를 바꾼 트랜잭션에서 이력을 함께 남긴다",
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
                    "label": "이력이 남음",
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
      "출발 코드에서는 12장 계약 41개 중 30개가 실패했습니다. 카드사에서만 취소된 결제는 승인으로 남았고, 어긋남과 이력을 남길 곳이 없었고, 장애 중 승인은 읽기 시간 제한까지 기다려 결과 모름이 됐습니다.",
      "대사는 그날 카드사 거래 내역을 5000건씩 읽어 결제 키로 맞추고, 어긋남을 (날짜, 결제 키, 종류)마다 한 줄씩 남깁니다. 결제마다 단건 조회는 1만 건에 35263~36130ms(운영 995~1033ms)가 걸렸습니다.",
      "대사가 고치는 것은 우리 기록이 뒤처진 결제뿐이고, 카드사에 다시 조회해 6장 따라가기로 맞춥니다. 나머지는 운영자 확인으로 남기는데, 확인한 줄을 닫는 길은 아직 없습니다.",
      "상태 이력은 상태를 바꾼 트랜잭션에서 이전·다음 상태, 행위, 계기, 바뀐 때를 남깁니다. 결제 결과 기록으로 대신하면 인증·결과 모름과 계기가 남지 않았습니다.",
      "승인 요청은 Resilience4j 차단기를 거칩니다. 15초 장애 측정에서 차단기는 처음 20건만 결과 모름이 되고 나머지는 승인 요청 없이 바로 실패했습니다. 기준값은 가정입니다.",
      "지표 여섯 개를 Micrometer 게이지로 내고, 보낸 `payment_outbox` 줄은 7일, 받은 기록·처리한 명령은 14일 뒤 지웁니다. 7일·14일은 가정입니다."
    ],
    "commands": [
      "payment.pg.circuit-breaker.enabled=true",
      "payment.pg.circuit-breaker.failure-rate-threshold=50",
      "payment.pg.circuit-breaker.sliding-window-size=20",
      "payment.pg.circuit-breaker.minimum-number-of-calls=10",
      "payment.pg.circuit-breaker.wait-duration-in-open-state=30s",
      "payment.pg.circuit-breaker.permitted-calls-in-half-open-state=3",
      "management.endpoints.web.exposure.include=health,metrics"
    ]
  }
}

export default lesson
