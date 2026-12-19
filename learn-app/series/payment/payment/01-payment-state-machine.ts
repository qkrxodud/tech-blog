// 1장 결제 기초: 인증, 승인, 매입, 취소와 상태 머신 — 사실은 content/payment-state-machine/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "payment-state-machine",
  "category": "payment",
  "order": 1,
  "title": "결제 기초: 인증, 승인, 매입, 취소와 상태 머신",
  "subtitle": "결제 단계를 상태 9개로 나누고, 허용 전이 표를 거쳐서만 상태가 바뀌게 합니다.",
  "section": "1부 단일 서버",
  "nodes": [
    {
      "id": "ready",
      "label": "결제 생성",
      "kind": "service",
      "x": 110,
      "y": 129,
      "sublabel": "READY",
      "w": 200
    },
    {
      "id": "auth",
      "label": "인증 완료",
      "kind": "service",
      "x": 110,
      "y": 471,
      "sublabel": "AUTHENTICATED",
      "w": 200
    },
    {
      "id": "approved",
      "label": "승인 완료",
      "kind": "service",
      "x": 480,
      "y": 471,
      "sublabel": "APPROVED",
      "w": 200
    },
    {
      "id": "captured",
      "label": "매입 완료",
      "kind": "service",
      "x": 480,
      "y": 129,
      "sublabel": "CAPTURED",
      "w": 200
    },
    {
      "id": "apcancel",
      "label": "승인 취소",
      "kind": "app",
      "x": 870,
      "y": 471,
      "sublabel": "APPROVAL_CANCELED",
      "w": 200
    },
    {
      "id": "cpcancel",
      "label": "매입 취소",
      "kind": "app",
      "x": 870,
      "y": 129,
      "sublabel": "CAPTURE_CANCELED",
      "w": 200
    },
    {
      "id": "failed",
      "label": "실패·만료",
      "kind": "monitor",
      "x": 300,
      "y": 300,
      "sublabel": "AUTH_FAILED 외 2개",
      "w": 200
    }
  ],
  "edges": [
    {
      "id": "ready-auth",
      "from": "ready",
      "to": "auth"
    },
    {
      "id": "auth-approved",
      "from": "auth",
      "to": "approved"
    },
    {
      "id": "approved-captured",
      "from": "approved",
      "to": "captured"
    },
    {
      "id": "approved-apcancel",
      "from": "approved",
      "to": "apcancel"
    },
    {
      "id": "captured-cpcancel",
      "from": "captured",
      "to": "cpcancel"
    },
    {
      "id": "ready-failed",
      "from": "ready",
      "to": "failed"
    },
    {
      "id": "auth-failed",
      "from": "auth",
      "to": "failed"
    },
    {
      "id": "ready-captured",
      "from": "ready",
      "to": "captured",
      "hidden": true,
      "dashed": true
    },
    {
      "id": "captured-apcancel",
      "from": "captured",
      "to": "apcancel",
      "hidden": true,
      "dashed": true
    }
  ],
  "intro": {
    "problem": "결제 상태를 바꾸는 메서드가 지금 상태를 보지 않으면, 승인 전 결제가 매입되거나 취소한 결제가 다시 승인되는 잘못된 전이가 예외 없이 일어납니다. 출발 코드에서는 전이 규칙 테스트 70개 중 61개가 실패했습니다.",
    "why": [
      "결제는 인증, 승인, 매입, 취소로 나뉩니다. 이 장에서는 상태 9개를 하나의 상태 필드에 두어, 취소가 매입 여부에 따라 두 갈래로 나뉘는 분기도 전이 표 한 곳에 모읍니다.",
      "변경 메서드는 enum의 허용 전이 표를 거쳐서만 상태를 바꾸고, 표에 없는 조합은 예외로 알립니다. 상태는 `varchar(30)` 컬럼에 enum 이름으로 저장합니다."
    ],
    "goals": [
      "결제 상태가 인증에서 매입 취소까지 옮겨 가는 길",
      "검사하지 않는 변경 메서드가 놓치는 잘못된 전이",
      "허용 전이 표가 잘못된 전이를 거부하는 모습",
      "ORDINAL로 저장했을 때 상태의 뜻이 바뀌는 모습"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "결제는 인증, 승인, 매입, 취소로 나뉜다",
      "detail": [
        "카드 결제는 고객, 가맹점 서버, PG(결제대행사), 카드사 사이에서 몇 단계로 나뉘어 진행됩니다. **인증**은 카드사가 이 거래를 허용해도 되는지 확인하는 과정이고, 고객이 결제창에서 카드사 인증을 마치면 `AUTHENTICATED`가 됩니다. **승인**은 가맹점 서버가 승인을 요청해 최종 결제 결과를 받는 단계이고, 끝나면 `APPROVED`입니다.",
        "승인만으로는 대금이 오가지 않습니다. **매입**은 승인한 건의 대금을 지급하라고 카드사에 청구하는 절차입니다. 토스페이먼츠 블로그 기준으로 카드 승인은 매일 23:59:59에 마감되고 24:00부터 전날 승인 건의 매입이 시작되며, 매입이 끝나면 `CAPTURED`가 됩니다.",
        "취소는 매입 전이면 승인 취소(`APPROVAL_CANCELED`), 매입 후면 매입 취소(`CAPTURE_CANCELED`)로 갈라집니다. 인증 실패, 승인 요청 없이 유효 시간이 지난 경우, 승인 거절은 각각 `AUTH_FAILED`, `EXPIRED`, `APPROVAL_FAILED`로 끝납니다. 이 셋은 더 갈 곳이 없는 끝 상태입니다."
      ],
      "note": "1장 코드가 구현한 것은 결제 상태의 전이뿐이고, 가맹점 서버의 API와 PG 호출은 2장부터 만듭니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "auth",
          "kind": "control",
          "label": "AUTHENTICATE",
          "description": "AUTHENTICATE로 결제가 READY에서 AUTHENTICATED가 된다",
          "apply": {
            "nodes": {
              "ready": {
                "items": []
              },
              "auth": {
                "items": [
                  {
                    "id": "auth-b",
                    "label": "지금",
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
          "from": "auth",
          "to": "approved",
          "kind": "control",
          "label": "APPROVE",
          "description": "APPROVE로 승인 완료(APPROVED)가 된다",
          "apply": {
            "nodes": {
              "auth": {
                "items": []
              },
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "지금",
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
          "from": "approved",
          "to": "captured",
          "kind": "control",
          "label": "CAPTURE",
          "description": "CAPTURE로 매입 완료(CAPTURED)가 된다",
          "apply": {
            "nodes": {
              "approved": {
                "items": []
              },
              "captured": {
                "items": [
                  {
                    "id": "captured-b",
                    "label": "지금",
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
          "from": "approved",
          "to": "apcancel",
          "kind": "control",
          "label": "CANCEL",
          "description": "매입 전에 취소하면 승인 취소(APPROVAL_CANCELED)가 된다",
          "apply": {
            "nodes": {
              "apcancel": {
                "items": [
                  {
                    "id": "apcancel-b",
                    "label": "매입 전 취소",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "4",
          "from": "captured",
          "to": "cpcancel",
          "kind": "control",
          "label": "CANCEL",
          "description": "매입 후에 취소하면 매입 취소(CAPTURE_CANCELED)가 된다",
          "apply": {
            "nodes": {
              "cpcancel": {
                "items": [
                  {
                    "id": "cpcancel-b",
                    "label": "매입 후 취소",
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
          "from": "ready",
          "to": "failed",
          "kind": "control",
          "label": "인증 실패·만료",
          "description": "인증 실패나 승인 요청 없이 만료되면 끝 상태가 된다",
          "apply": {
            "nodes": {
              "failed": {
                "items": [
                  {
                    "id": "failed-b",
                    "label": "끝 상태",
                    "tone": "default"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e7",
          "time": "5",
          "from": "auth",
          "to": "failed",
          "kind": "control",
          "label": "승인 실패·만료",
          "description": "승인 거절이나 만료로 끝 상태가 된다"
        }
      ]
    },
    {
      "id": "s2",
      "title": "변경 메서드는 지금 상태를 보지 않는다",
      "detail": [
        "출발 코드는 결제 상태를 enum 하나로 두고, 결제는 `Payment.create()`로 만들며, 상태는 setter가 아니라 `approve()`, `capture()`, `cancel()`처럼 의도가 드러나는 메서드로만 바꿉니다.",
        "어떤 일이 일어났는지는 메서드 이름으로 드러납니다. 다만 각 메서드는 지금 상태가 무엇인지 보지 않고 **목표 상태를 그대로 대입**합니다."
      ],
      "note": "행위는 `AUTHENTICATE`, `FAIL_AUTHENTICATION`, `EXPIRE`, `APPROVE`, `FAIL_APPROVAL`, `CAPTURE`, `CANCEL` 7개입니다. 그림의 \"실패·만료\" 상자는 더 갈 곳이 없는 끝 상태 셋(`AUTH_FAILED`, `EXPIRED`, `APPROVAL_FAILED`)을 묶은 것이라, 선 7개가 허용 전이 9개를 나타냅니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "auth",
          "kind": "control",
          "label": "authenticate()",
          "description": "authenticate()가 상태를 AUTHENTICATED로 바꾼다",
          "apply": {
            "nodes": {
              "ready": {
                "items": []
              },
              "auth": {
                "items": [
                  {
                    "id": "auth-b",
                    "label": "지금",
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
          "from": "auth",
          "to": "approved",
          "kind": "control",
          "label": "approve()",
          "description": "approve()가 지금 상태를 보지 않고 APPROVED를 대입한다",
          "apply": {
            "nodes": {
              "auth": {
                "items": []
              },
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "지금",
                    "tone": "new"
                  },
                  {
                    "id": "approved-n",
                    "label": "상태 안 보고 대입",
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
      "title": "승인 전 결제에 매입을 요청해도 매입된다",
      "detail": [
        "테스트는 결제를 `perform(action)`과 `status()`로만 다루는 `PaymentTransitionContract`로 만들고, 허용되는 전이만 적은 표(`ALLOWED`)에 없는 조합은 모두 거부되어야 한다고 적었습니다.",
        "개별 테스트 7개와 상태 9개 × 행위 7개 = 63개 조합, 모두 70개를 출발 코드에서 돌리자 **61개가 실패**했습니다. 통과한 9개는 허용 표에 있는 전이 9개 중 `CAPTURED`에서의 취소를 뺀 8개와, 승인만 된 결제를 취소하는 테스트였습니다.",
        "실패한 예로, 승인 전 결제(`READY`)에 매입을 요청해도 예외 없이 `CAPTURED`가 되었습니다."
      ],
      "note": "테스트의 `paymentIn(from)`은 상태를 직접 넣지 않고 `READY`에서 행위를 차례로 호출해 출발 상태를 만듭니다. 기대 규칙도 운영 코드의 표를 가져다 쓰지 않고 따로 적습니다. 운영 코드의 표가 틀리면 테스트도 함께 틀리게 되기 때문입니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": false
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "captured",
          "kind": "error",
          "label": "capture()",
          "description": "승인 전 결제에 capture()를 불러도 예외 없이 CAPTURED가 된다",
          "apply": {
            "nodes": {
              "ready": {
                "items": []
              },
              "captured": {
                "items": [
                  {
                    "id": "captured-b",
                    "label": "지금",
                    "tone": "expired"
                  },
                  {
                    "id": "captured-n",
                    "label": "승인 전인데 매입됨",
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
      "title": "거부되어야 할 조합이 예외 없이 실행된다",
      "detail": [
        "63개 조합 기준으로 실패는 두 종류로 나뉩니다. 첫째, 거부되어야 할 54개 조합 중 **47개가 예외 없이 실행**되었습니다. 40개는 상태가 바뀌었고(승인 전 매입, 취소 후 재승인, 인증 실패 후 승인 등), 7개는 `APPROVED`에서 다시 승인하는 경우처럼 같은 상태를 다시 대입했습니다.",
        "나머지 7개는 `CAPTURE_CANCELED`에서 출발하는 조합입니다. 출발 구조의 `cancel()`이 매입 취소를 만들지 못해, `paymentIn(from)`이 그 상태까지 가지도 못하고 실패했습니다. 둘째 종류인 취소 방향은 다음 단계에서 봅니다."
      ],
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": [
              {
                "id": "apcancel-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "apcancel",
          "to": "approved",
          "kind": "error",
          "label": "approve()",
          "description": "승인 취소된 결제에 approve()를 불러도 다시 승인된다",
          "apply": {
            "nodes": {
              "apcancel": {
                "items": []
              },
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "지금",
                    "tone": "expired"
                  },
                  {
                    "id": "approved-n",
                    "label": "취소 후 재승인",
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
      "title": "매입이 끝난 결제를 취소해도 승인 취소가 된다",
      "detail": [
        "출발 구조의 `cancel()`은 언제나 `APPROVAL_CANCELED`를 대입합니다. 그래서 매입까지 끝난 결제를 취소해도 `CAPTURE_CANCELED`가 아니라 `APPROVAL_CANCELED`가 되었습니다. 승인만 된 결제를 취소하는 테스트는 이 때문에 우연히 맞았습니다.",
        "토스페이먼츠 블로그에 따르면 매입 전 취소는 기록도 남지 않고 간단하지만, 매입 후 취소는 보통 카드사에서 D+3일가량 걸립니다. 이후 **대사**(가맹점의 결제 기록을 PG·카드사 기록과 맞춰 보는 작업)에서 맞춰 볼 대상도 다른데, 상태만 보면 매입 전 취소와 구분할 수 없습니다."
      ],
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": [
              {
                "id": "captured-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "captured",
          "to": "apcancel",
          "kind": "error",
          "label": "cancel()",
          "description": "매입이 끝난 결제를 cancel()해도 APPROVAL_CANCELED가 된다",
          "apply": {
            "nodes": {
              "captured": {
                "items": []
              },
              "apcancel": {
                "items": [
                  {
                    "id": "apcancel-b",
                    "label": "지금",
                    "tone": "expired"
                  },
                  {
                    "id": "apcancel-n",
                    "label": "매입 취소여야 함",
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
      "id": "s6",
      "title": "결정 1. 인증·승인·매입을 상태 필드 하나에 둔다",
      "detail": [
        "이 장에서는 인증·승인·매입을 하나의 상태 필드에 모두 두기로 했습니다. 취소가 매입 여부에 따라 `APPROVAL_CANCELED`와 `CAPTURE_CANCELED`로 갈라져야 하는데, 상태가 한 필드에 있으면 **이 분기가 전이 표 한 곳에** 모입니다.",
        "승인 하나로 묶으면 매입 전인지 후인지 알 수 없어 두 취소를 가를 수 없습니다. 토스페이먼츠처럼 결제 상태(`status`)와 매입 상태(`acquireStatus`)를 나누면 두 필드를 함께 봐야 취소 방향이 정해집니다."
      ],
      "note": "비용: 매입 요청됨(`REQUESTED`)·매입 취소 요청됨(`CANCEL_REQUESTED`) 같은 매입의 중간 단계를 표현하지 못하고, 매입을 한 번에 `CAPTURED`가 되는 일로 취급합니다. 인증 실패와 승인 실패를 다른 상태로 두면서 상태가 9개로 늘었습니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": [
              {
                "id": "approved-b",
                "label": "매입 전",
                "tone": "new"
              }
            ]
          },
          "captured": {
            "status": "idle",
            "items": [
              {
                "id": "captured-b",
                "label": "매입 후",
                "tone": "new"
              }
            ]
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "approved",
          "to": "apcancel",
          "kind": "control",
          "label": "CANCEL",
          "description": "매입 전 결제의 CANCEL은 APPROVAL_CANCELED로 간다",
          "apply": {
            "nodes": {
              "apcancel": {
                "items": [
                  {
                    "id": "apcancel-b",
                    "label": "APPROVAL_CANCELED",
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
          "from": "captured",
          "to": "cpcancel",
          "kind": "control",
          "label": "CANCEL",
          "description": "매입 후 결제의 CANCEL은 CAPTURE_CANCELED로 간다",
          "apply": {
            "nodes": {
              "cpcancel": {
                "items": [
                  {
                    "id": "cpcancel-b",
                    "label": "CAPTURE_CANCELED",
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
      "title": "결정 2. 변경 메서드가 허용 전이 표를 거친다",
      "detail": [
        "이 장에서는 enum에 허용 전이 표를 두고, 엔티티의 변경 메서드가 그 표를 거쳐서만 상태를 바꾸기로 했습니다. `capture()`는 `changeStatus()`를 거쳐 `next()`에 묻고, 표에 없는 조합이면 `InvalidPaymentTransitionException`이 납니다.",
        "허용 전이 표, State 패턴, Spring Statemachine 세 방식을 모두 구현해 보니 **같은 70개 테스트를 통과**했기 때문에 기준은 읽고 고치는 비용과 의존성이었습니다. 표는 전이 9개가 한 화면에 모이고, 추가 의존성 없이 JPA 엔티티의 상태 컬럼과 그대로 맞물립니다. `PaymentStatus`는 상태 선언을 포함해 34줄입니다.",
        "`cancel()`은 메서드 하나지만 현재 상태가 `APPROVED`면 `APPROVAL_CANCELED`로, `CAPTURED`면 `CAPTURE_CANCELED`로 갑니다. 호출하는 쪽은 매입 여부를 몰라도 되고, 취소 방향은 전이 표가 정합니다. 완성 코드에서는 실패·만료·취소 5개 상태가 들어오는 행위를 모두 예외로 거부합니다."
      ],
      "note": "비용: 표는 \"이 상태에서 이 행위를 하면 저 상태가 된다\"만 표현합니다. \"취소 금액이 남은 금액보다 크면 거부한다\" 같은 조건은 엔티티 메서드 안에 따로 써야 해서, 조건이 늘수록 규칙이 표와 메서드 두 곳으로 나뉩니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": false
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "captured",
          "kind": "error",
          "label": "capture()",
          "description": "승인 전 결제의 capture()가 next()에서 거부된다",
          "apply": {
            "nodes": {
              "ready": {
                "items": [
                  {
                    "id": "ready-b",
                    "label": "지금",
                    "tone": "committed"
                  },
                  {
                    "id": "ready-n",
                    "label": "next()에서 거부",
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
      "title": "비교. State 패턴은 기본 구현이 모두 거부한다",
      "detail": [
        "State 패턴은 기본 구현이 모든 행위를 거부하고, 상태 클래스가 허용되는 행위만 재정의합니다. 승인 전 결제에 매입을 요청하면 기본 구현의 `reject()`에서 걸려 `READY`가 그대로 남습니다.",
        "같은 70개 테스트를 통과했고 코드는 **72줄**이었습니다. 규칙이 상태 클래스마다 흩어져 있어, 전체 전이를 보려면 클래스를 하나씩 열어 봐야 합니다."
      ],
      "note": "상태마다 하는 일이 크게 다르고 조건 붙은 전이가 많아진다면, 상태별 행동을 한 클래스에 모으는 State 패턴이 더 읽기 쉬울 것 같습니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": false
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "captured",
          "kind": "error",
          "label": "capture()",
          "description": "승인 전 결제의 capture()가 기본 구현의 reject()에서 거부된다",
          "apply": {
            "nodes": {
              "ready": {
                "items": [
                  {
                    "id": "ready-b",
                    "label": "지금",
                    "tone": "committed"
                  },
                  {
                    "id": "ready-n",
                    "label": "reject()에서 거부",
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
      "title": "비교. Spring Statemachine은 거부를 예외로 바꿔야 한다",
      "detail": [
        "Spring Statemachine은 상태·이벤트·전이를 빌더로 선언합니다. 이벤트가 거부되어도 예외가 나지 않고 결과 타입이 `DENIED`로 돌아와서, 예외로 바꾸는 코드를 직접 붙여야 했습니다. 같은 70개 테스트를 통과했고 **47줄**이었습니다.",
        "저장소 README에는 \"Spring Statemachine is no longer maintained\"라고 적혀 있고, 2026-07-05에 보관 처리되었습니다. 이번 구현은 메모리에서만 돌렸고, DB에 저장된 상태로 머신을 다시 세우는 코드는 만들지 않았습니다."
      ],
      "note": "마지막 버전 4.0.2는 Spring Framework 6.2.19 기준입니다. 이번에는 Spring Framework 7.0.10 위에서도 동작했지만, 버전을 올릴 때 계속 동작한다는 보장은 없습니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": false
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "captured",
          "kind": "error",
          "label": "CAPTURE 이벤트",
          "description": "CAPTURE 이벤트가 DENIED로 돌아와 예외로 바꾼다",
          "apply": {
            "nodes": {
              "ready": {
                "items": [
                  {
                    "id": "ready-b",
                    "label": "지금",
                    "tone": "committed"
                  },
                  {
                    "id": "ready-n",
                    "label": "DENIED → 예외",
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
      "title": "결정 3. 허용되지 않은 전이는 예외로 알린다",
      "detail": [
        "이 장에서는 허용되지 않은 전이를 예외로 알리기로 했습니다. 성공 여부를 반환하면 호출하는 쪽이 반환값을 확인하지 않을 때 잘못된 전이가 그대로 지나가고, 아무 일도 하지 않으면 조용히 넘어갑니다. 예외는 확인을 빠뜨려도 **호출이 그 자리에서 멈춥니다**.",
        "`InvalidPaymentTransitionException`은 여러 도메인이 함께 쓰는 `global/error`에 두고, 원래 상태와 시도한 행위를 이름(`String`)으로 받아 로그용 문장에 담습니다."
      ],
      "note": "비용: 같은 취소 요청이 네트워크 문제로 두 번 들어오면 두 번째는 `Cannot CANCEL a payment in APPROVAL_CANCELED status.`로 실패합니다. 같은 요청인지 판단하는 일은 3장 멱등성에서 다룹니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": [
              {
                "id": "apcancel-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "apcancel",
          "to": "captured",
          "kind": "error",
          "label": "capture()",
          "description": "승인 취소된 결제의 capture()가 예외로 멈춘다",
          "apply": {
            "nodes": {
              "apcancel": {
                "items": [
                  {
                    "id": "apcancel-b",
                    "label": "지금",
                    "tone": "committed"
                  },
                  {
                    "id": "apcancel-n",
                    "label": "예외로 멈춤",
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
          "from": "apcancel",
          "to": "apcancel",
          "kind": "error",
          "label": "지금",
          "description": "같은 취소가 두 번 오면 두 번째 cancel()도 예외가 난다",
          "apply": {
            "nodes": {
              "apcancel": {
                "items": [
                  {
                    "id": "apcancel-b",
                    "label": "지금",
                    "tone": "warn"
                  },
                  {
                    "id": "apcancel-n",
                    "label": "두 번째도 예외",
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
      "title": "비교. ORDINAL로 저장하면 상태를 더했을 때 뜻이 바뀐다",
      "detail": [
        "ORDINAL은 enum의 순서 번호를 숫자로 저장합니다. MySQL 8.4(Testcontainers)에서 V1 코드(`READY, APPROVED, CAPTURED, CANCELED`)가 저장한 행을, `READY`와 `APPROVED` 사이에 `AUTHENTICATED`를 끼운 V2 코드가 읽게 했습니다.",
        "ORDINAL은 V1이 `APPROVED`를 저장하면 숫자 1이 들어가고, V2에서는 1번이 `AUTHENTICATED`라서 **승인된 결제가 오류 없이 인증만 끝난 결제로** 읽혔습니다. MySQL enum 컬럼은 정의에 없는 새 상태를 `Data truncated for column 'enum_status'`로 거부했습니다."
      ],
      "note": "그림의 빨간 흐름은 결제 상태가 바뀐 것이 아니라, 저장된 같은 숫자를 V2가 다르게 읽은 것입니다. MySQL enum 컬럼에 새 상태를 쓰려면 애플리케이션 배포 전에 `ALTER TABLE`로 컬럼 정의를 먼저 바꿔야 합니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": [
              {
                "id": "approved-b",
                "label": "V1이 저장",
                "tone": "new"
              }
            ]
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "approved",
          "to": "auth",
          "kind": "error",
          "label": "숫자 1을 V2가 읽음",
          "description": "V1이 저장한 숫자 1을 V2가 AUTHENTICATED로 읽는다",
          "apply": {
            "nodes": {
              "approved": {
                "items": []
              },
              "auth": {
                "items": [
                  {
                    "id": "auth-b",
                    "label": "V2가 읽음",
                    "tone": "expired"
                  },
                  {
                    "id": "auth-n",
                    "label": "승인이 인증으로 읽힘",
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
      "title": "결정 4. 상태는 varchar(30)에 이름으로, 스키마는 직접 관리한다",
      "detail": [
        "이 장에서는 상태를 `varchar(30)` 컬럼에 enum 이름으로 저장하고, 스키마는 `schema.sql`로 직접 관리하기로 했습니다. `'APPROVED'`로 저장되어 V2에서도 `APPROVED`로 읽혔고, 새 상태도 그대로 저장되었습니다.",
        "스키마를 Hibernate(7.4.13)에게 맡기면 `length = 30`을 지정해도 상태 컬럼이 MySQL `enum` 타입으로 만들어졌습니다. 그래서 `spring.jpa.hibernate.ddl-auto=none`으로 두었습니다."
      ],
      "note": "비용: DB가 값을 검사하지 않아 `'APROVED'` 같은 오타도 그대로 들어가고, 상태 이름을 바꾸면 기존 행을 함께 바꾸는 마이그레이션이 필요합니다.",
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": [
              {
                "id": "approved-b",
                "label": "V1이 저장",
                "tone": "new"
              }
            ]
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "approved",
          "to": "approved",
          "kind": "data",
          "label": "'APPROVED'",
          "description": "상태를 'APPROVED' 이름으로 저장해 V2도 APPROVED로 읽는다",
          "apply": {
            "nodes": {
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "'APPROVED'",
                    "tone": "committed"
                  },
                  {
                    "id": "approved-n",
                    "label": "V2도 APPROVED",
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
      "title": "1장 완성 코드의 테스트 218개",
      "detail": [
        "출발 구조에서 61개가 실패하던 전이 규칙 테스트가 허용 전이 표 방식에서 **70개 모두 통과**했고, 비교 구현인 State 패턴과 Spring Statemachine도 같은 70개를 통과했습니다.",
        "전이 규칙 테스트 210개를 뺀 8개는 Testcontainers로 띄운 MySQL 8.4에서 돌렸습니다. 전체 218개가 통과했고, JaCoCo로 잰 커버리지는 100%였습니다(애플리케이션 시작 클래스 제외)."
      ],
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": [
              {
                "id": "ready-b",
                "label": "지금",
                "tone": "new"
              }
            ]
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ready",
          "to": "auth",
          "kind": "control",
          "label": "AUTHENTICATE",
          "description": "AUTHENTICATE로 인증 완료가 된다",
          "apply": {
            "nodes": {
              "ready": {
                "items": []
              },
              "auth": {
                "items": [
                  {
                    "id": "auth-b",
                    "label": "지금",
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
          "from": "auth",
          "to": "approved",
          "kind": "control",
          "label": "APPROVE",
          "description": "APPROVE로 승인 완료가 된다",
          "apply": {
            "nodes": {
              "auth": {
                "items": []
              },
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "지금",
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
          "from": "approved",
          "to": "captured",
          "kind": "control",
          "label": "CAPTURE",
          "description": "CAPTURE로 매입 완료가 된다",
          "apply": {
            "nodes": {
              "approved": {
                "items": []
              },
              "captured": {
                "items": [
                  {
                    "id": "captured-b",
                    "label": "지금",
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
          "from": "captured",
          "to": "cpcancel",
          "kind": "control",
          "label": "CANCEL",
          "description": "매입 후 CANCEL로 매입 취소가 된다",
          "apply": {
            "nodes": {
              "captured": {
                "items": []
              },
              "cpcancel": {
                "items": [
                  {
                    "id": "cpcancel-b",
                    "label": "지금",
                    "tone": "committed"
                  },
                  {
                    "id": "cpcancel-n",
                    "label": "매입 후 취소",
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
      "id": "s14",
      "title": "한 객체 안의 잘못된 전이만 막는다",
      "detail": [
        "실제 PG를 호출하지 않습니다(2장). 같은 요청이 두 번 들어오면 두 번째는 예외로 실패합니다(3장). 승인 요청의 응답을 받지 못하면 승인이 됐는지 표현할 방법이 없고(4장), 취소는 전액만 가능합니다(5장).",
        "두 요청이 같은 결제를 동시에 읽어 각각 전이하면 객체 안의 검사만으로는 막을 수 없습니다. 7장 동시성 제어에서 다룹니다. 상태가 언제 어떻게 바뀌었는지 이력도 남지 않습니다(12장)."
      ],
      "enter": {
        "nodes": {
          "ready": {
            "status": "idle",
            "items": []
          },
          "auth": {
            "status": "idle",
            "items": []
          },
          "approved": {
            "status": "idle",
            "items": []
          },
          "captured": {
            "status": "idle",
            "items": []
          },
          "apcancel": {
            "status": "idle",
            "items": []
          },
          "cpcancel": {
            "status": "idle",
            "items": []
          },
          "failed": {
            "status": "idle",
            "items": []
          }
        },
        "edges": {
          "ready-captured": {
            "hidden": true
          },
          "captured-apcancel": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "auth",
          "to": "auth",
          "kind": "control",
          "label": "응답을 못 받으면?",
          "description": "승인 응답을 받지 못한 경우는 4장에서 다룬다",
          "apply": {
            "nodes": {
              "auth": {
                "items": [
                  {
                    "id": "auth-b",
                    "label": "응답을 못 받으면?",
                    "tone": "warn"
                  },
                  {
                    "id": "auth-n",
                    "label": "4장에서 다룸",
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
          "from": "approved",
          "to": "approved",
          "kind": "control",
          "label": "동시에 두 요청?",
          "description": "같은 결제에 두 요청이 동시에 오는 경우는 7장에서 다룬다",
          "apply": {
            "nodes": {
              "approved": {
                "items": [
                  {
                    "id": "approved-b",
                    "label": "동시에 두 요청?",
                    "tone": "warn"
                  },
                  {
                    "id": "approved-n",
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
      "결제는 인증·승인·매입·취소로 나뉘고, 취소는 매입 전이면 `APPROVAL_CANCELED`, 매입 후면 `CAPTURE_CANCELED`입니다.",
      "상태를 한 필드에 두면 취소 방향을 가르는 분기가 전이 표 한 곳에 모입니다.",
      "변경 메서드는 허용 전이 표를 거쳐서만 상태를 바꾸고, 허용되지 않은 전이는 `InvalidPaymentTransitionException`으로 알립니다.",
      "허용 전이 표, State 패턴, Spring Statemachine 모두 같은 70개 테스트를 통과했고, 표는 추가 의존성 없이 가장 짧았습니다.",
      "ORDINAL은 상태를 끼워 넣으면 뜻이 바뀌어, 상태는 `varchar(30)`에 이름으로 저장하고 스키마는 `schema.sql`로 직접 관리합니다.",
      "전체 218개 테스트가 통과했습니다. 응답을 받지 못한 승인과 동시 요청은 뒤 장에서 다룹니다."
    ],
    "commands": [
      "spring.jpa.hibernate.ddl-auto=none"
    ]
  }
}

export default lesson
