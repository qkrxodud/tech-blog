// 7장 도메인 서비스 — 사실은 content/ddd-domain-service/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "ddd-domain-service",
  "category": "ddd-start",
  "order": 7,
  "title": "[도메인 주도 개발 시작하기] 도메인 서비스",
  "subtitle": "여러 애그리거트가 필요한 결제 금액 계산을 도메인 서비스로 꺼내, 응용 서비스가 전달하고 Order가 사용하는 흐름과 패키지 위치, 인터페이스 분리를 따라갑니다.",
  "nodes": [
    {
      "id": "svc",
      "label": "응용 서비스",
      "kind": "app",
      "x": 130,
      "y": 300,
      "sublabel": "application 패키지"
    },
    {
      "id": "order",
      "label": "Order",
      "kind": "entity",
      "x": 430,
      "y": 300,
      "w": 180,
      "sublabel": "주문 애그리거트"
    },
    {
      "id": "dcs",
      "label": "DiscountCalculationService",
      "kind": "app",
      "x": 770,
      "y": 300,
      "w": 280,
      "sublabel": "도메인 서비스"
    },
    {
      "id": "product",
      "label": "상품 애그리거트",
      "kind": "entity",
      "x": 430,
      "y": 90,
      "w": 180,
      "sublabel": "가격·배송비"
    },
    {
      "id": "coupon",
      "label": "할인 쿠폰 애그리거트",
      "kind": "entity",
      "x": 770,
      "y": 90,
      "w": 210,
      "sublabel": "할인 금액·비율"
    },
    {
      "id": "grade",
      "label": "회원 등급 애그리거트",
      "kind": "entity",
      "x": 430,
      "y": 510,
      "w": 210,
      "sublabel": "MemberGrade"
    },
    {
      "id": "impl",
      "label": "RuleBasedDiscountCalculationService",
      "kind": "app",
      "x": 770,
      "y": 510,
      "w": 365,
      "sublabel": "infra 패키지"
    }
  ],
  "edges": [
    {
      "id": "svc-order",
      "from": "svc",
      "to": "order"
    },
    {
      "id": "order-dcs",
      "from": "order",
      "to": "dcs"
    },
    {
      "id": "order-product",
      "from": "order",
      "to": "product"
    },
    {
      "id": "order-coupon",
      "from": "order",
      "to": "coupon"
    },
    {
      "id": "coupon-dcs",
      "from": "coupon",
      "to": "dcs",
      "dashed": true
    },
    {
      "id": "order-grade",
      "from": "order",
      "to": "grade"
    },
    {
      "id": "svc-grade",
      "from": "svc",
      "to": "grade"
    },
    {
      "id": "dcs-impl",
      "from": "dcs",
      "to": "impl",
      "dashed": true,
      "label": "구현"
    }
  ],
  "intro": {
    "problem": "결제 금액 계산처럼 상품, 주문, 할인 쿠폰, 회원 등급 애그리거트의 정보가 모두 필요한 기능을 한 애그리거트에 넣으면, 그 애그리거트가 책임 범위를 넘어서고 도메인 개념이 안에 숨어 버립니다.",
    "why": [
      "도메인 서비스는 한 애그리거트에 넣기 어려운 도메인 로직을 표현합니다. 할인 금액 계산을 DiscountCalculationService로 꺼내면 개념이 타입과 메서드 이름으로 드러납니다.",
      "응용 서비스가 도메인 서비스를 Order에 전달하고, Order는 도메인 서비스로 할인 금액을 받아 결제 금액을 정합니다. 구현이 외부 엔진에 기대면 도메인 서비스는 인터페이스로 추상화합니다."
    ],
    "goals": [
      "결제 금액에 필요한 네 애그리거트",
      "Order 안에 할인 계산을 넣었을 때의 모습",
      "응용 서비스 → Order → 도메인 서비스로 이어지는 호출",
      "domain 인터페이스와 infra 구현의 분리"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "결제 금액 계산에는 네 애그리거트의 정보가 필요하다",
      "detail": [
        "한 애그리거트로 기능을 구현할 수 없을 때가 있습니다. 대표적인 예가 결제 금액 계산으로, 실제 결제 금액을 계산하려면 상품, 주문, 할인 쿠폰, 회원 등급 애그리거트의 정보가 모두 필요합니다.",
        "상품 애그리거트에서는 가격과 배송비, 주문 애그리거트에서는 상품별 구매 개수, 할인 쿠폰 애그리거트에서는 쿠폰별 할인 금액이나 비율, 회원 등급 애그리거트에서는 등급에 따른 추가 할인이 필요합니다."
      ],
      "note": "할인 쿠폰을 조건에 따라 중복 사용할 수 있다거나 지정한 카테고리의 상품에만 적용할 수 있다는 제약이 있으면 할인 계산은 더 복잡해집니다.",
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "removed",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "product",
          "to": "order",
          "kind": "data",
          "label": "가격·배송비",
          "description": "결제 금액 계산에 상품 가격과 상품에 따른 배송비가 필요하다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "가격·배송비",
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
          "from": "order",
          "to": "order",
          "kind": "data",
          "label": "상품별 구매 개수",
          "description": "주문 애그리거트가 상품별 구매 개수를 갖고 있다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "가격·배송비",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "구매 개수",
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
          "from": "coupon",
          "to": "order",
          "kind": "data",
          "label": "할인 금액·비율",
          "description": "쿠폰별로 지정한 할인 금액이나 비율이 필요하다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "가격·배송비",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "구매 개수",
                    "tone": "new"
                  },
                  {
                    "id": "order-3",
                    "label": "쿠폰 할인",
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
          "from": "grade",
          "to": "order",
          "kind": "data",
          "label": "추가 할인",
          "description": "회원 등급에 따른 추가 할인이 필요하다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "가격·배송비",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "구매 개수",
                    "tone": "new"
                  },
                  {
                    "id": "order-3",
                    "label": "쿠폰 할인",
                    "tone": "new"
                  },
                  {
                    "id": "order-4",
                    "label": "등급 할인",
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
      "id": "s2",
      "title": "Order 안에서 할인까지 모두 계산하면",
      "detail": [
        "이 계산을 주문 애그리거트에 넣으면 Order가 `calculatePayAmounts`에서 총액을 구하고, 사용한 쿠폰마다 할인 금액을 더하고, 회원 등급에 따른 추가 할인을 구해 총액에서 뺍니다."
      ],
      "code": "Money totalAmounts = calculatetotalAmounts();\nMoney discount = \n\t\t\tusedCoupons.stream()\n\t\t\t\t\t\t\t\t .map(coupon -> calculateDiscount(coupon))\n\t\t\t\t\t\t\t   .reduce(new Money(0), (v1,v2) -> v1.add(v2));\nMoney membershipDiscount = \n\t\tcalculateDiscount(orderer.getMember().getGrade());\nreturn totalAmounts.minus(discount).minus(membershipDiscount);",
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "removed",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "calculatetotalAmounts()",
          "description": "Order가 주문 총액을 구한다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "총액",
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
          "from": "order",
          "to": "coupon",
          "kind": "request",
          "label": "calculateDiscount(coupon)",
          "description": "Order가 사용한 쿠폰마다 할인 금액을 계산한다",
          "apply": {
            "nodes": {
              "coupon": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "coupon",
          "to": "order",
          "kind": "response",
          "label": "discount",
          "description": "쿠폰 할인 금액을 모두 더한 값이 Order에 쌓인다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "총액",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "쿠폰 할인",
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
          "to": "grade",
          "kind": "request",
          "label": "orderer.getMember().getGrade()",
          "description": "Order가 주문자의 회원 등급을 구한다",
          "apply": {
            "nodes": {
              "grade": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "grade",
          "to": "order",
          "kind": "response",
          "label": "membershipDiscount",
          "description": "Order가 회원 등급에 따른 추가 할인을 구한다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "총액",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "쿠폰 할인",
                    "tone": "new"
                  },
                  {
                    "id": "order-3",
                    "label": "등급 할인",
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
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "minus · minus",
          "description": "Order가 총액에서 두 할인을 빼 결제 금액을 낸다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "결제 금액",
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
      "id": "s3",
      "title": "할인 로직이 Order에 숨으면 책임 범위를 넘는다",
      "detail": [
        "특별 감사 세일로 전 품목에 2% 추가 할인을 하기로 했다면, 이 할인 로직을 주문 애그리거트가 갖고 있는 것이 맞는지 고민하게 됩니다.",
        "한 애그리거트에 여러 애그리거트의 로직을 넣으면 코드가 길어지고 외부에 대한 의존이 높아지며 복잡도가 올라갑니다. 애그리거트의 범위를 넘어서는 도메인 개념이 애그리거트 안에 숨겨져 명시적으로 드러나지 않게 됩니다."
      ],
      "note": "이 문제를 해결하는 방법은 **도메인 기능을 별도 서비스로 구현하는 것**입니다.",
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": [
              {
                "id": "order-1",
                "label": "쿠폰 할인",
                "tone": "default"
              },
              {
                "id": "order-2",
                "label": "등급 할인",
                "tone": "default"
              }
            ]
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "removed",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "order",
          "kind": "error",
          "label": "2% 추가 할인?",
          "description": "특별 감사 세일 할인까지 Order에 들어갈지 애매해진다",
          "apply": {
            "nodes": {
              "order": {
                "status": "error",
                "items": [
                  {
                    "id": "order-1",
                    "label": "쿠폰 할인",
                    "tone": "default"
                  },
                  {
                    "id": "order-2",
                    "label": "등급 할인",
                    "tone": "default"
                  },
                  {
                    "id": "order-3",
                    "label": "감사 세일 할인",
                    "tone": "warn"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "order",
          "to": "coupon",
          "kind": "error",
          "label": "외부 의존 증가",
          "description": "Order가 다른 애그리거트에 기대는 코드가 늘어난다",
          "apply": {
            "nodes": {
              "coupon": {
                "status": "active"
              },
              "grade": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "order",
          "to": "order",
          "kind": "error",
          "label": "개념이 숨음",
          "description": "할인 계산이라는 도메인 개념이 Order 안에 숨는다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "쿠폰 할인",
                    "tone": "default"
                  },
                  {
                    "id": "order-2",
                    "label": "등급 할인",
                    "tone": "default"
                  },
                  {
                    "id": "order-3",
                    "label": "감사 세일 할인",
                    "tone": "warn"
                  },
                  {
                    "id": "order-4",
                    "label": "코드 길어짐·복잡도",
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
      "title": "할인 계산을 도메인 서비스로 꺼낸다",
      "detail": [
        "도메인 서비스는 도메인 영역에 위치한 도메인 로직을 표현할 때 사용합니다. 할인 금액 계산을 위한 도메인 서비스는 `DiscountCalculationService`처럼 도메인의 의미가 드러나는 용어를 타입과 메서드 이름으로 갖습니다.",
        "`calculateDiscountAmounts`는 주문 항목, 쿠폰, 회원 등급을 받아 쿠폰 할인과 회원 등급 할인을 계산합니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "removed",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "dcs",
          "kind": "control",
          "label": "할인 계산 분리",
          "description": "할인 금액 계산 로직이 Order에서 도메인 서비스로 옮겨 간다",
          "apply": {
            "nodes": {
              "dcs": {
                "status": "active",
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "calculateDiscountAmounts",
                    "tone": "new"
                  }
                ]
              },
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "할인 계산 없음",
                    "tone": "cached"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "coupon",
          "to": "dcs",
          "kind": "data",
          "label": "coupons",
          "description": "도메인 서비스가 쿠폰 목록을 파라미터로 받는다",
          "apply": {
            "nodes": {
              "dcs": {
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "calculateDiscountAmounts",
                    "tone": "new"
                  },
                  {
                    "id": "dcs-2",
                    "label": "orderLines, coupons, grade",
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
      "title": "응용 서비스가 도메인 서비스를 Order에 넘긴다",
      "detail": [
        "도메인 서비스를 애그리거트의 결제 금액 계산 기능에 전달하면, 도메인 서비스를 사용하는 주체는 애그리거트가 됩니다.",
        "이때 애그리거트에 도메인 서비스 객체를 전달하는 것은 응용 서비스의 책임입니다. 응용 서비스는 `calculateAmounts`에 도메인 서비스와 회원 등급을 넘깁니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "idle",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "order",
          "kind": "request",
          "label": "calculateAmounts(disCalSvc, grade)",
          "description": "응용 서비스가 도메인 서비스와 회원 등급을 Order에 전달한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "disCalSvc",
                    "tone": "new"
                  },
                  {
                    "id": "svc-2",
                    "label": "grade",
                    "tone": "default"
                  }
                ]
              },
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "disCalSvc 받음",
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
      "id": "s6",
      "title": "Order가 도메인 서비스로 할인액을 받는다",
      "detail": [
        "Order는 `getTotalAmounts()`로 총액을 구한 뒤, 전달받은 도메인 서비스의 `calculateDiscountAmounts`에 자신의 주문 항목과 쿠폰, 회원 등급을 넘깁니다.",
        "도메인 서비스는 쿠폰마다 할인 금액을 구해 더하고, 회원 등급에 따른 추가 할인을 구해 할인 금액을 돌려줍니다."
      ],
      "code": "Money totalAmounts  = getTotalAmounts();\nMoney discountAmounts = \n\t\tdisCalSvc.calculateDiscountAmounts(this.orderLines, this.coupons, grade);",
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": [
              {
                "id": "order-1",
                "label": "disCalSvc 받음",
                "tone": "default"
              }
            ]
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "idle",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "getTotalAmounts()",
          "description": "Order가 주문 총액을 구한다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "총액",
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
          "from": "order",
          "to": "dcs",
          "kind": "request",
          "label": "calculateDiscountAmounts(…)",
          "description": "Order가 주문 항목과 쿠폰, 회원 등급을 도메인 서비스에 넘긴다",
          "apply": {
            "nodes": {
              "dcs": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "dcs",
          "to": "dcs",
          "kind": "control",
          "label": "calculateDiscount(coupon)",
          "description": "도메인 서비스가 쿠폰마다 할인 금액을 구해 더한다",
          "apply": {
            "nodes": {
              "dcs": {
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "쿠폰 할인",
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
          "from": "dcs",
          "to": "dcs",
          "kind": "control",
          "label": "calculateDiscount(grade)",
          "description": "도메인 서비스가 회원 등급에 따른 추가 할인을 구한다",
          "apply": {
            "nodes": {
              "dcs": {
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "쿠폰 할인",
                    "tone": "new"
                  },
                  {
                    "id": "dcs-2",
                    "label": "등급 할인",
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
          "from": "dcs",
          "to": "order",
          "kind": "response",
          "label": "discountAmounts",
          "description": "도메인 서비스가 할인 금액을 Order에 돌려준다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "총액",
                    "tone": "new"
                  },
                  {
                    "id": "order-2",
                    "label": "할인 금액",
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
      "id": "s7",
      "title": "결제 금액을 정하는 것은 Order다",
      "detail": [
        "Order는 총액에서 도메인 서비스가 돌려준 할인 금액을 빼 `paymentAmounts`를 정합니다.",
        "할인 금액 계산은 도메인 서비스가 맡고, 그 결과로 결제 금액을 정하는 것은 Order 애그리거트입니다."
      ],
      "code": "this.paymentAmounts = totalAmounts.minus(discountAmounts);",
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": [
              {
                "id": "order-1",
                "label": "총액",
                "tone": "default"
              },
              {
                "id": "order-2",
                "label": "할인 금액",
                "tone": "default"
              }
            ]
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "idle",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "totalAmounts.minus(discountAmounts)",
          "description": "Order가 총액에서 할인 금액을 빼 결제 금액을 정한다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "paymentAmounts",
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
          "from": "order",
          "to": "svc",
          "kind": "response",
          "label": "계산 완료",
          "description": "Order의 결제 금액 계산이 끝나 응용 서비스로 돌아간다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s8",
      "title": "애그리거트 하나에 맞지 않으면 도메인 서비스다",
      "detail": [
        "특정 기능이 응용 서비스인지 도메인 서비스인지 감을 잡기 어려울 때는, 해당 로직이 애그리거트의 상태를 변경하거나 애그리거트의 상태 값을 계산하는지 검사해 보면 됩니다.",
        "할인 금액 계산은 Order의 상태 값인 결제 금액을 계산하는 도메인 로직이지만, **한 애그리거트에 넣기에 적합하지 않으므로** 도메인 서비스로 구현합니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "idle",
            "items": []
          },
          "product": {
            "status": "idle",
            "items": []
          },
          "coupon": {
            "status": "idle",
            "items": []
          },
          "grade": {
            "status": "idle",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "흐름 제어만",
          "description": "응용 서비스는 도메인 서비스를 전달하는 흐름만 맡는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "응용 서비스",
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
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "상태 값 계산",
          "description": "Order의 상태 값인 결제 금액을 계산하는 로직인지 검사한다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "paymentAmounts",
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
          "from": "dcs",
          "to": "dcs",
          "kind": "control",
          "label": "한 애그리거트에 부적합",
          "description": "여러 애그리거트가 필요한 할인 계산은 도메인 서비스가 맡는다",
          "apply": {
            "nodes": {
              "dcs": {
                "status": "active",
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "도메인 서비스",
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
      "title": "도메인 서비스는 domain 패키지에 둔다",
      "detail": [
        "도메인 서비스는 도메인 로직을 표현하므로 Order나 OrderRepository 같은 다른 도메인 구성요소와 같은 domain 패키지에 위치합니다.",
        "order 패키지 아래 application 패키지에는 OrderService가, domain 패키지에는 OrderRepository, Order, DiscountCalculationService가 함께 있습니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "label": "OrderService",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "도메인 서비스",
            "status": "idle",
            "items": []
          },
          "product": {
            "status": "removed",
            "items": []
          },
          "coupon": {
            "status": "removed",
            "items": []
          },
          "grade": {
            "status": "removed",
            "items": []
          },
          "impl": {
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "application",
          "description": "OrderService가 application 패키지에 놓인다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "order.application",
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
          "from": "order",
          "to": "order",
          "kind": "control",
          "label": "domain",
          "description": "Order가 domain 패키지에 놓인다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active",
                "items": [
                  {
                    "id": "order-1",
                    "label": "order.domain",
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
          "from": "dcs",
          "to": "dcs",
          "kind": "control",
          "label": "domain",
          "description": "도메인 서비스도 Order와 같은 domain 패키지에 놓인다",
          "apply": {
            "nodes": {
              "dcs": {
                "status": "active",
                "items": [
                  {
                    "id": "dcs-1",
                    "label": "order.domain",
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
      "title": "외부 엔진에 기대면 인터페이스로 추상화한다",
      "detail": [
        "도메인 로직을 외부 시스템이나 별도 엔진을 이용해서 구현할 때는 인터페이스와 클래스를 분리합니다. domain 패키지에는 `DiscountCalculationService` 인터페이스만 두고, infra 패키지의 `RuleBasedDiscountCalculationService`가 이를 구현합니다.",
        "도메인 서비스의 구현이 특정 구현 기술에 의존하거나 외부 시스템의 API를 실행한다면 도메인 영역의 도메인 서비스는 인터페이스로 추상화해야 합니다. 그러면 도메인 영역이 특정 구현에 종속되지 않고, 도메인 영역에 대한 테스트도 쉬워집니다."
      ],
      "enter": {
        "nodes": {
          "svc": {
            "label": "응용 서비스",
            "sublabel": "application 패키지",
            "status": "idle",
            "items": []
          },
          "order": {
            "status": "idle",
            "items": []
          },
          "dcs": {
            "label": "DiscountCalculationService",
            "sublabel": "인터페이스 · domain",
            "status": "idle",
            "items": [
              {
                "id": "dcs-1",
                "label": "인터페이스",
                "tone": "committed"
              }
            ]
          },
          "product": {
            "status": "removed",
            "items": []
          },
          "coupon": {
            "status": "removed",
            "items": []
          },
          "grade": {
            "status": "removed",
            "items": []
          },
          "impl": {
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "order",
          "to": "dcs",
          "kind": "request",
          "label": "calculateDiscountAmounts",
          "description": "Order는 domain 패키지의 인터페이스만 보고 호출한다",
          "apply": {
            "nodes": {
              "order": {
                "status": "active"
              },
              "dcs": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "dcs",
          "to": "impl",
          "kind": "request",
          "label": "구현 실행",
          "description": "infra 패키지의 구현 클래스가 실제 할인 계산을 실행한다",
          "apply": {
            "nodes": {
              "impl": {
                "status": "active",
                "items": [
                  {
                    "id": "impl-1",
                    "label": "외부 엔진 이용",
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
          "from": "impl",
          "to": "dcs",
          "kind": "response",
          "label": "discountAmounts",
          "description": "구현 클래스가 계산한 할인 금액이 인터페이스를 통해 돌아온다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "dcs",
          "to": "order",
          "kind": "response",
          "label": "discountAmounts",
          "description": "Order는 특정 구현에 종속되지 않은 채 할인 금액을 받는다",
          "apply": {
            "nodes": {
              "order": {
                "items": [
                  {
                    "id": "order-1",
                    "label": "구현 기술 모름",
                    "tone": "committed"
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
      "결제 금액 계산처럼 여러 애그리거트가 필요한 로직을 한 애그리거트에 넣으면 코드가 길어지고 외부 의존과 복잡도가 올라가며, 도메인 개념이 숨겨집니다.",
      "도메인 서비스는 도메인 영역에 위치한 도메인 로직을 표현하고, `DiscountCalculationService`처럼 도메인의 의미가 드러나는 이름을 갖습니다.",
      "도메인 서비스를 애그리거트에 전달하는 것은 응용 서비스의 책임이고, 할인 금액은 도메인 서비스가 계산하되 결제 금액을 정하는 것은 Order입니다.",
      "로직이 애그리거트의 상태를 바꾸거나 상태 값을 계산하는데 한 애그리거트에 맞지 않으면 도메인 서비스로 구현합니다. 도메인 서비스는 domain 패키지에 둡니다.",
      "구현이 특정 기술이나 외부 시스템에 의존하면 domain에는 인터페이스를 두고 infra에서 구현해, 도메인 영역이 구현에 종속되지 않고 테스트도 쉬워집니다."
    ]
  }
}

export default lesson
