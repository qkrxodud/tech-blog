// 5장 스프링 데이터 JPA를 이용한 조회 기능 — 사실은 content/ddd-spring-data-jpa-query/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "ddd-spring-data-jpa-query",
  "category": "ddd-start",
  "order": 5,
  "title": "[도메인 주도 개발 시작하기] 스프링 데이터 JPA를 이용한 조회 기능",
  "subtitle": "스펙이 Predicate가 되어 WHERE 절에 들어가는 흐름과 스펙 조합, 정렬·페이징, 동적 인스턴스, @Subselect 조회와 @Synchronize 플러시를 따라갑니다.",
  "nodes": [
    {
      "id": "caller",
      "label": "호출 코드",
      "kind": "app",
      "x": 130,
      "y": 100,
      "w": 185,
      "sublabel": "검색 요청"
    },
    {
      "id": "dao",
      "label": "OrderSummaryDao",
      "kind": "app",
      "x": 390,
      "y": 100,
      "w": 290,
      "sublabel": "Repository 상속"
    },
    {
      "id": "sdj",
      "label": "스프링 데이터 JPA",
      "kind": "app",
      "x": 650,
      "y": 100,
      "w": 190,
      "sublabel": "쿼리 생성·실행"
    },
    {
      "id": "db",
      "label": "DB",
      "kind": "db",
      "x": 880,
      "y": 210,
      "w": 225,
      "sublabel": "purchase_order 등"
    },
    {
      "id": "builder",
      "label": "SpecBuilder",
      "kind": "code",
      "x": 130,
      "y": 330,
      "w": 225,
      "sublabel": "조건별 스펙 모음"
    },
    {
      "id": "spec",
      "label": "Specification",
      "kind": "code",
      "x": 390,
      "y": 330,
      "w": 255,
      "sublabel": "검색 조건"
    },
    {
      "id": "pc",
      "label": "영속성 컨텍스트",
      "kind": "entity",
      "x": 650,
      "y": 330,
      "w": 205,
      "sublabel": "하이버네이트"
    },
    {
      "id": "mem",
      "label": "MemoryOrderRepository",
      "kind": "app",
      "x": 140,
      "y": 520,
      "w": 255,
      "sublabel": "메모리에 전체 주문"
    }
  ],
  "edges": [
    {
      "id": "caller-dao",
      "from": "caller",
      "to": "dao"
    },
    {
      "id": "dao-sdj",
      "from": "dao",
      "to": "sdj"
    },
    {
      "id": "sdj-db",
      "from": "sdj",
      "to": "db"
    },
    {
      "id": "sdj-spec",
      "from": "sdj",
      "to": "spec"
    },
    {
      "id": "sdj-pc",
      "from": "sdj",
      "to": "pc"
    },
    {
      "id": "pc-db",
      "from": "pc",
      "to": "db"
    },
    {
      "id": "caller-builder",
      "from": "caller",
      "to": "builder"
    },
    {
      "id": "builder-spec",
      "from": "builder",
      "to": "spec"
    },
    {
      "id": "caller-mem",
      "from": "caller",
      "to": "mem"
    },
    {
      "id": "mem-spec",
      "from": "mem",
      "to": "spec"
    },
    {
      "id": "caller-pc",
      "from": "caller",
      "to": "pc",
      "dashed": true
    },
    {
      "id": "caller-spec",
      "from": "caller",
      "to": "spec",
      "dashed": true
    }
  ],
  "intro": {
    "problem": "검색 조건이 고정되어 있으면 조건마다 find 메서드를 만들면 되지만, 검색 조건을 다양하게 조합해야 할 때는 조합마다 메서드를 만들 수 없습니다.",
    "why": [
      "스펙은 애그리거트가 특정 조건을 충족하는지 검사하는 인터페이스입니다. 스프링 데이터 JPA의 스펙은 조건을 Predicate로 만들고, 쿼리를 만들고 실행하는 일은 스프링 데이터 JPA가 맡습니다.",
      "스펙은 and·or·not·where로 조합하고, 정렬은 Sort로, 페이징은 Pageable로 넘깁니다. 화면에 보여 줄 조회 전용 모델은 동적 인스턴스나 하이버네이트의 @Subselect로 만듭니다."
    ],
    "goals": [
      "리포지터리가 스펙으로 대상을 걸러 내는 모습",
      "스펙이 만든 Predicate가 WHERE 절에 들어가는 흐름",
      "Sort·Pageable을 넘겼을 때 달라지는 쿼리와 COUNT 쿼리",
      "@Subselect 엔티티를 조회하기 전에 @Synchronize가 플러시하는 장면"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "메모리 리포지터리는 스펙으로 주문을 걸러 낸다",
      "detail": [
        "검색 조건을 다양하게 조합해야 할 때는 조합마다 메서드를 만들 수 없습니다. 이럴 때 사용할 수 있는 것이 스펙(Specification)이고, 스펙은 애그리거트가 특정 조건을 충족하는지를 검사할 때 사용하는 인터페이스입니다.",
        "메모리에 모든 애그리거트를 보관하고 있다면 리포지터리는 전체 주문 목록의 각 Order에 `isSatisfiedBy`를 호출해 조건을 충족하는 주문만 돌려줍니다."
      ],
      "code": "Specification<Order> ordererSpec = new OrdererSpec(\"madvirus\");\nList<Order> orders = orderRepository.findAll(ordererSpec);",
      "note": "어떤 조건으로 거를지는 스펙이 정하고, 리포지터리는 스펙을 만족하는 애그리거트만 돌려줍니다. 조건이 바뀌면 메서드를 추가하지 않고 다른 스펙을 넘기면 됩니다.",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "removed",
            "items": []
          },
          "sdj": {
            "status": "removed",
            "items": []
          },
          "db": {
            "status": "removed",
            "items": []
          },
          "builder": {
            "status": "hidden",
            "items": []
          },
          "spec": {
            "label": "OrdererSpec",
            "sublabel": "isSatisfiedBy",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "idle",
            "items": [
              {
                "id": "mem-1",
                "label": "전체 주문 목록",
                "tone": "default"
              }
            ]
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": false
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": true
          },
          "builder-spec": {
            "hidden": true
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "mem",
          "kind": "request",
          "label": "findAll(ordererSpec)",
          "description": "호출 코드가 OrdererSpec을 만들어 리포지터리의 findAll에 넘긴다",
          "apply": {
            "nodes": {
              "mem": {
                "status": "active",
                "items": [
                  {
                    "id": "mem-1",
                    "label": "전체 주문 목록",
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
          "from": "mem",
          "to": "spec",
          "kind": "request",
          "label": "isSatisfiedBy(order)",
          "description": "리포지터리가 주문마다 스펙의 isSatisfiedBy를 호출한다",
          "apply": {
            "nodes": {
              "spec": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "spec",
          "to": "mem",
          "kind": "response",
          "label": "madvirus만 true",
          "description": "스펙이 주문자가 madvirus인 주문에만 true를 돌려준다",
          "apply": {
            "nodes": {
              "mem": {
                "items": [
                  {
                    "id": "mem-1",
                    "label": "전체 주문 목록",
                    "tone": "default"
                  },
                  {
                    "id": "mem-2",
                    "label": "madvirus 주문만",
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
          "from": "mem",
          "to": "caller",
          "kind": "response",
          "label": "List<Order>",
          "description": "리포지터리가 스펙을 만족하는 주문만 돌려준다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "madvirus 주문",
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
      "title": "스프링 데이터 JPA의 스펙은 Predicate를 만든다",
      "detail": [
        "스프링 데이터 JPA는 검색 조건을 표현하는 Specification 인터페이스를 제공합니다. 메모리에서 객체를 검사하는 대신 JPA Criteria API의 Predicate, 즉 쿼리의 WHERE 조건을 만들어 돌려주는 방식입니다.",
        "스펙을 충족하는 엔티티를 검색하려면 스펙 인터페이스를 파라미터로 갖는 `findAll()` 메서드를 사용합니다. 스펙은 조건만 만들고, 쿼리 실행은 스프링 데이터 JPA가 맡습니다."
      ],
      "code": "Specification<OrderSummary> spec = new OrdererIdSpec(\"user1\");\nList<OrderSummary> results = orderSummaryDao.findAll(spec);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "OrdererIdSpec",
            "sublabel": "toPredicate",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findAll(spec)",
          "description": "호출 코드가 OrdererIdSpec을 만들어 findAll에 넘긴다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "dao",
          "to": "sdj",
          "kind": "request",
          "label": "spec 전달",
          "description": "DAO의 findAll이 스프링 데이터 JPA에서 실행된다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sdj",
          "to": "spec",
          "kind": "request",
          "label": "toPredicate(root, query, cb)",
          "description": "스프링 데이터 JPA가 스펙의 toPredicate를 호출한다",
          "apply": {
            "nodes": {
              "spec": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "spec",
          "to": "sdj",
          "kind": "response",
          "label": "Predicate",
          "description": "스펙이 ordererId가 user1인지 비교하는 Predicate를 돌려준다",
          "apply": {
            "nodes": {
              "sdj": {
                "items": [
                  {
                    "id": "sdj-1",
                    "label": "WHERE ordererId 조건",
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
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "WHERE 조건 쿼리",
          "description": "스프링 데이터 JPA가 Predicate를 WHERE 절에 넣어 쿼리를 실행한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e7",
          "time": "6",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "List<OrderSummary>",
          "description": "DB 조회 결과가 OrderSummary 목록으로 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "OrderSummary 목록",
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
      "title": "and()로 두 스펙을 하나로 묶는다",
      "detail": [
        "스프링 데이터 JPA의 스펙 인터페이스는 스펙을 조합할 수 있는 `and()`와 `or()` 두 메서드를 제공합니다. `and()`는 두 조건을 AND로, `or()`는 OR로 묶습니다.",
        "두 스펙을 각각 만든 뒤 `spec1.and(spec2)`로 묶을 수도 있고, 개별 스펙 변수를 두지 않고 바로 이어서 조합할 수도 있습니다."
      ],
      "code": "Specification<OrderSummary> spec = OrderSummarySpecs.orderId(\"user1\")\n\t\t\t\t\t\t\t.and(OrderSummarySpecs.orderDateBetween(from, to));",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "OrderSummarySpecs",
            "sublabel": "orderId · orderDateBetween",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "spec",
          "kind": "request",
          "label": "orderId(\"user1\")",
          "description": "호출 코드가 주문자 조건 스펙을 만든다",
          "apply": {
            "nodes": {
              "spec": {
                "status": "active",
                "items": [
                  {
                    "id": "spec-1",
                    "label": "orderId",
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
          "from": "caller",
          "to": "spec",
          "kind": "request",
          "label": "orderDateBetween(from, to)",
          "description": "호출 코드가 주문 일시 범위 스펙을 만든다",
          "apply": {
            "nodes": {
              "spec": {
                "items": [
                  {
                    "id": "spec-1",
                    "label": "orderId",
                    "tone": "new"
                  },
                  {
                    "id": "spec-2",
                    "label": "orderDateBetween",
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
          "from": "spec",
          "to": "spec",
          "kind": "control",
          "label": ".and()",
          "description": "두 스펙이 and로 묶여 하나의 스펙이 된다",
          "apply": {
            "nodes": {
              "spec": {
                "items": [
                  {
                    "id": "spec-1",
                    "label": "orderId AND orderDateBetween",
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
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findAll(spec)",
          "description": "호출 코드가 조합한 스펙으로 findAll을 호출한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "AND로 묶인 WHERE",
          "description": "스프링 데이터 JPA가 두 조건을 AND로 묶은 WHERE 절로 조회한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s4",
      "title": "not()은 조건을 뒤집고 where()는 null 스펙을 받아 준다",
      "detail": [
        "조건을 반대로 적용해야 할 때는 정적 메서드인 `not()`을 사용합니다.",
        "null 가능성이 있는 스펙과 다른 스펙을 조합할 때 null 여부를 매번 검사하는 것은 번거롭습니다. `where()`는 null을 전달하면 아무 조건도 생성하지 않는 스펙을 돌려주고, null이 아니면 전달받은 스펙을 그대로 돌려줍니다."
      ],
      "code": "Specification<OrderSummary> spec = \n\tSpecification.where(createNullableSpec()).and(createOtherSpec());",
      "note": "`where()`로 시작하면 첫 스펙이 null이어도 NullPointerException 없이 뒤의 조건만 적용됩니다.",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "removed",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "removed",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "not · where",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "spec",
          "kind": "request",
          "label": "not(orderId(\"user1\"))",
          "description": "호출 코드가 not으로 주문자 조건을 뒤집는다",
          "apply": {
            "nodes": {
              "spec": {
                "status": "active",
                "items": [
                  {
                    "id": "spec-1",
                    "label": "NOT orderId",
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
          "from": "caller",
          "to": "spec",
          "kind": "request",
          "label": "where(null)",
          "description": "호출 코드가 null일 수 있는 스펙을 where에 넘긴다",
          "apply": {
            "nodes": {
              "spec": {
                "items": [
                  {
                    "id": "spec-1",
                    "label": "NOT orderId",
                    "tone": "warn"
                  },
                  {
                    "id": "spec-2",
                    "label": "where(null): 조건 없음",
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
          "from": "spec",
          "to": "spec",
          "kind": "control",
          "label": ".and(other)",
          "description": "조건 없는 스펙에 and로 다른 스펙을 이어 붙인다",
          "apply": {
            "nodes": {
              "spec": {
                "items": [
                  {
                    "id": "spec-1",
                    "label": "NOT orderId",
                    "tone": "warn"
                  },
                  {
                    "id": "spec-2",
                    "label": "and로 붙인 조건만 남음",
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
          "from": "spec",
          "to": "sdj",
          "kind": "response",
          "label": "Predicate",
          "description": "조합한 스펙이 NullPointerException 없이 조건을 만든다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s5",
      "title": "정렬은 메서드 이름이나 Sort 파라미터로 정한다",
      "detail": [
        "조회하는 find 메서드는 이름 뒤에 OrderBy를 붙여 정렬 순서를 지정할 수 있습니다. 사용법은 간단하지만 정렬 프로퍼티가 2개 이상이면 메서드 이름이 길어지고, 정렬 순서가 메서드 이름에 고정됩니다.",
        "Sort 타입을 find 메서드의 마지막 파라미터로 받으면 호출하는 쪽에서 알맞은 Sort 객체를 만들어 넘기므로, 같은 메서드로 정렬 기준을 바꿀 수 있습니다."
      ],
      "code": "Sort sort = Sort.by(\"number\").ascending();\nList<OrderSummary> results = orderSummaryDao.findByOrdererId(\"user1\", sort);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": [
              {
                "id": "dao-1",
                "label": "findByOrdererIdOrderByNumberDesc",
                "tone": "warn"
              }
            ]
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "dao",
          "to": "dao",
          "kind": "control",
          "label": "OrderBy 고정",
          "description": "OrderBy를 붙인 메서드는 정렬 순서가 이름에 고정된다"
        },
        {
          "id": "e2",
          "time": "2",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findByOrdererId(\"user1\", sort)",
          "description": "호출 코드가 Sort 객체를 만들어 마지막 파라미터로 넘긴다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active",
                "items": [
                  {
                    "id": "dao-1",
                    "label": "findByOrdererIdOrderByNumberDesc",
                    "tone": "warn"
                  },
                  {
                    "id": "dao-2",
                    "label": "findByOrdererId(…, Sort)",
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
          "from": "dao",
          "to": "sdj",
          "kind": "request",
          "label": "Sort.by(\"number\")",
          "description": "DAO가 Sort를 스프링 데이터 JPA에 넘긴다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "ORDER BY number",
          "description": "스프링 데이터 JPA가 Sort 기준으로 ORDER BY를 만들어 조회한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "number 오름차순",
          "description": "정렬된 OrderSummary 목록이 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "number 오름차순",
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
      "title": "PageRequest.of(1, 10)은 두 번째 페이지를 가리킨다",
      "detail": [
        "스프링 데이터 JPA는 페이징 처리를 위해 Pageable 타입을 이용합니다. Pageable 객체는 PageRequest 클래스로 생성하고, `PageRequest.of()`의 첫 번째 인자는 페이지 번호, 두 번째 인자는 한 페이지의 개수입니다.",
        "페이지 번호는 0부터 시작하므로 `PageRequest.of(1, 10)`은 한 페이지에 10개씩 나눴을 때 두 번째 페이지, 즉 11번째부터 20번째까지를 조회합니다. `findByNameLike`처럼 프로퍼티를 비교하는 find 메서드는 반환 타입이 List이면 COUNT 쿼리를 실행하지 않습니다."
      ],
      "code": "PageRequest pageReq = PageRequest.of(1, 10);\nList<MemberData> user = memberDataDao.findByNameLike(\"사용자\", pageReq);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "MemberDataDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findByNameLike(…, pageReq)",
          "description": "호출 코드가 PageRequest를 Pageable 파라미터로 넘긴다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "dao",
          "to": "sdj",
          "kind": "request",
          "label": "PageRequest.of(1, 10)",
          "description": "DAO가 페이지 정보를 스프링 데이터 JPA에 넘긴다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active",
                "items": [
                  {
                    "id": "sdj-1",
                    "label": "두 번째 페이지",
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
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "목록 쿼리",
          "description": "스프링 데이터 JPA가 11번째부터 20번째 행을 구하는 목록 쿼리만 실행한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active",
                "items": [
                  {
                    "id": "db-1",
                    "label": "11번째~20번째",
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
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "List<MemberData>",
          "description": "List로 받으므로 목록만 돌아오고 COUNT 쿼리는 없다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "MemberData 목록",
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
      "title": "Page로 받으면 전체 개수를 구하는 COUNT 쿼리도 실행한다",
      "detail": [
        "반환 타입으로 Page를 사용하면 데이터 목록뿐만 아니라 조건에 해당하는 전체 개수도 구할 수 있습니다. 이때는 목록 쿼리와 함께 전체 개수를 구하는 COUNT 쿼리를 실행합니다.",
        "스펙을 사용하는 `findAll()`도 Pageable을 사용할 수 있고, 이 경우에는 반환 타입이 Page가 아니어도 COUNT 쿼리를 실행합니다."
      ],
      "code": "Page<MemberData> findByBlocked(boolean blocked, Pageable pageable);\nPage<MemberData> findAll(Specification<MemberData> spec, Pageable pageable);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "MemberDataDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findByBlocked(…, pageable)",
          "description": "호출 코드가 Page를 반환하는 메서드를 호출한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "목록 쿼리",
          "description": "스프링 데이터 JPA가 페이지 범위의 목록 쿼리를 실행한다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              },
              "db": {
                "status": "active",
                "items": [
                  {
                    "id": "db-1",
                    "label": "목록 쿼리",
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
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "COUNT 쿼리",
          "description": "스프링 데이터 JPA가 전체 개수를 구하는 COUNT 쿼리를 함께 실행한다",
          "apply": {
            "nodes": {
              "db": {
                "items": [
                  {
                    "id": "db-1",
                    "label": "목록 쿼리",
                    "tone": "new"
                  },
                  {
                    "id": "db-2",
                    "label": "COUNT 쿼리",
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
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "Page<MemberData>",
          "description": "목록과 전체 개수가 Page로 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "목록 + 전체 개수",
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
          "from": "dao",
          "to": "dao",
          "kind": "control",
          "label": "findAll(spec, pageable)",
          "description": "스펙을 쓰는 findAll은 Pageable만 받아도 COUNT 쿼리를 실행한다",
          "apply": {
            "nodes": {
              "dao": {
                "items": [
                  {
                    "id": "dao-1",
                    "label": "스펙 findAll: 항상 COUNT",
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
      "id": "s8",
      "title": "스펙 빌더가 조건에 맞는 스펙만 모아 합친다",
      "detail": [
        "검색 조건에 따라 if 문으로 스펙을 조합하면 조건 확인과 스펙 조합 코드가 섞여 실수하기 쉽고 구조가 복잡합니다. 스펙 빌더를 쓰면 조건과 스펙을 한 줄씩 나열할 수 있습니다.",
        "빌더의 `ifTrue`, `ifHasText`는 조건이 맞을 때만 스펙을 목록에 추가하고, `toSpec()`은 `Specification.where(null)`부터 시작해 모은 스펙을 and로 합칩니다."
      ],
      "code": "Specification<MemberData> spec = SpecBuilder.builder(MemberData.class)\n\t\t.ifTrue(searchRequest.isOnlyNotBlocked(),\n\t\t\t\t\t\t() -> MemberDataSpecs.nonBlocked())\n\t\t.ifHasText(searchRequest.getName(),\n\t\t\t\t\t\tname -> MemberDataSpecs.nameLike(searchRequest.getName()))\n\t\t.toSpec();",
      "note": "조건을 확인하는 코드는 빌더 안에 한 번만 있고, 사용하는 쪽은 어떤 조건에 어떤 스펙을 쓸지만 적으면 됩니다.",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "MemberDataDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "idle",
            "items": []
          },
          "spec": {
            "label": "MemberDataSpecs",
            "sublabel": "nonBlocked · nameLike",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "builder",
          "kind": "request",
          "label": "ifTrue(isOnlyNotBlocked)",
          "description": "호출 코드가 차단되지 않은 회원만 볼지 빌더에 넘긴다",
          "apply": {
            "nodes": {
              "builder": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "builder",
          "to": "spec",
          "kind": "request",
          "label": "nonBlocked()",
          "description": "조건이 true이면 빌더가 nonBlocked 스펙을 받아 목록에 추가한다",
          "apply": {
            "nodes": {
              "builder": {
                "items": [
                  {
                    "id": "builder-1",
                    "label": "nonBlocked",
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
          "from": "caller",
          "to": "builder",
          "kind": "request",
          "label": "ifHasText(name)",
          "description": "호출 코드가 검색할 이름을 빌더에 넘긴다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "builder",
          "to": "spec",
          "kind": "request",
          "label": "nameLike(name)",
          "description": "이름에 글자가 있으면 빌더가 nameLike 스펙을 목록에 추가한다",
          "apply": {
            "nodes": {
              "builder": {
                "items": [
                  {
                    "id": "builder-1",
                    "label": "nonBlocked",
                    "tone": "new"
                  },
                  {
                    "id": "builder-2",
                    "label": "nameLike",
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
          "from": "builder",
          "to": "caller",
          "kind": "response",
          "label": "toSpec()",
          "description": "빌더가 where(null)부터 모은 스펙을 and로 합쳐 돌려준다",
          "apply": {
            "nodes": {
              "builder": {
                "items": [
                  {
                    "id": "builder-1",
                    "label": "nonBlocked AND nameLike",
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
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findAll(spec, PageRequest)",
          "description": "호출 코드가 합친 스펙과 PageRequest로 findAll을 호출한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s9",
      "title": "select new로 쿼리 결과를 OrderView로 바로 만든다",
      "detail": [
        "JPA는 쿼리 결과에서 임의의 객체를 동적으로 생성할 수 있습니다. JPQL의 select 절에 new 키워드와 생성할 클래스의 이름, 생성자에 전달할 인자를 지정하면 됩니다.",
        "조회 전용 모델은 표현 영역을 통해 사용자에게 데이터를 보여 주기 위해 만듭니다. 많은 웹 프레임워크는 새로 추가한 밸류 타입을 알맞은 형식으로 출력하지 못하므로, `OrderView` 생성자에서 OrderNo, MemberId 같은 밸류를 기본 타입으로 변환해 두면 편리합니다."
      ],
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findOrderView(ordererId)",
          "description": "호출 코드가 @Query를 붙인 findOrderView를 호출한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "select new … OrderView",
          "description": "스프링 데이터 JPA가 Order, Member, Product를 조인하는 JPQL을 실행한다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              },
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "number, state, name…",
          "description": "DB가 생성자에 넘길 값을 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sdj",
          "to": "sdj",
          "kind": "control",
          "label": "new OrderView(…)",
          "description": "조회한 값으로 OrderView 생성자를 호출해 밸류를 기본 타입으로 바꾼다",
          "apply": {
            "nodes": {
              "sdj": {
                "items": [
                  {
                    "id": "sdj-1",
                    "label": "OrderNo → String",
                    "tone": "new"
                  },
                  {
                    "id": "sdj-2",
                    "label": "MemberId → String",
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
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "List<OrderView>",
          "description": "OrderView 목록이 호출 코드로 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "OrderView 목록",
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
      "title": "@Subselect는 쿼리 결과를 엔티티로 매핑한다",
      "detail": [
        "`@Subselect`는 쿼리 결과를 @Entity로 매핑할 수 있는 하이버네이트 전용 기능입니다. DBMS가 여러 테이블을 조인한 결과를 뷰로 보여 주는 것처럼, `@Subselect`를 사용하면 쿼리 실행 결과를 매핑할 테이블처럼 사용합니다.",
        "`@Subselect`의 값으로 지정한 쿼리는 from 절의 서브 쿼리로 들어가고, 이 엔티티는 일반 @Entity와 동일한 방법으로 스펙과 Pageable을 써서 조회할 수 있습니다."
      ],
      "code": "Specification<OrderSummary> spec = orderDateBetween(from, to);\nPageable pageable = PageRequest.of(1,10);\nList<OrderSummary> results = orderSummaryDao.findAll(spec, pageable);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-1",
                "label": "purchase_order",
                "tone": "default"
              },
              {
                "id": "db-2",
                "label": "order_line",
                "tone": "default"
              },
              {
                "id": "db-3",
                "label": "product",
                "tone": "default"
              }
            ]
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "OrderSummarySpecs",
            "sublabel": "orderDateBetween",
            "status": "idle",
            "items": []
          },
          "pc": {
            "status": "removed",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findAll(spec, pageable)",
          "description": "호출 코드가 @Subselect 엔티티인 OrderSummary를 일반 엔티티처럼 조회한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "dao",
          "to": "sdj",
          "kind": "request",
          "label": "OrderSummary 조회",
          "description": "DAO가 스펙과 페이지 정보를 스프링 데이터 JPA에 넘긴다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "from (서브 쿼리) osm",
          "description": "@Subselect 쿼리를 from 절의 서브 쿼리로 넣고 바깥에 조건을 붙여 실행한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active",
                "items": [
                  {
                    "id": "db-1",
                    "label": "purchase_order",
                    "tone": "default"
                  },
                  {
                    "id": "db-2",
                    "label": "order_line",
                    "tone": "default"
                  },
                  {
                    "id": "db-3",
                    "label": "product",
                    "tone": "default"
                  },
                  {
                    "id": "db-4",
                    "label": "서브 쿼리 결과 osm",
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
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e5",
          "time": "4",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "List<OrderSummary>",
          "description": "서브 쿼리 결과를 매핑한 OrderSummary 목록이 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "OrderSummary 목록",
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
      "id": "s11",
      "title": "@Immutable이면 필드를 바꿔도 update하지 않는다",
      "detail": [
        "뷰를 수정할 수 없듯이 `@Subselect`로 조회한 `@Entity` 역시 수정할 수 없습니다. 실수로 매핑 필드를 수정하면 하이버네이트는 update 쿼리를 실행하는데, 매핑한 테이블이 없으므로 오류가 발생합니다.",
        "`@Immutable`을 사용하면 하이버네이트는 해당 엔티티의 매핑 필드·프로퍼티가 변경되어도 DB에 반영하지 않고 무시합니다."
      ],
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "removed",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": []
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "idle",
            "items": [
              {
                "id": "pc-1",
                "label": "OrderSummary",
                "tone": "default"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": false
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "pc",
          "kind": "request",
          "label": "매핑 필드 수정",
          "description": "호출 코드가 실수로 OrderSummary의 매핑 필드를 바꾼다",
          "apply": {
            "nodes": {
              "pc": {
                "status": "active",
                "items": [
                  {
                    "id": "pc-1",
                    "label": "OrderSummary 필드 변경",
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
          "from": "pc",
          "to": "db",
          "kind": "error",
          "label": "update → 오류",
          "description": "@Immutable이 없으면 매핑한 테이블이 없는 update를 실행해 오류가 난다",
          "apply": {
            "nodes": {
              "db": {
                "status": "error"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pc",
          "to": "pc",
          "kind": "control",
          "label": "@Immutable: 무시",
          "description": "@Immutable을 붙이면 하이버네이트가 변경을 DB에 반영하지 않고 무시한다",
          "apply": {
            "nodes": {
              "pc": {
                "items": [
                  {
                    "id": "pc-1",
                    "label": "변경 무시",
                    "tone": "cached"
                  }
                ]
              },
              "db": {
                "status": "idle"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s12",
      "title": "@Synchronize가 없으면 변경 전 값을 읽는다",
      "detail": [
        "하이버네이트는 트랜잭션을 커밋하는 시점에 변경 사항을 DB에 반영합니다. Order의 상태를 바꾼 뒤 같은 트랜잭션에서 OrderSummary를 조회하면, 변경 내역이 아직 purchase_order 테이블에 반영되지 않은 상태에서 조회하게 됩니다.",
        "그래서 OrderSummary에는 최신 값이 아닌 이전 값이 담깁니다."
      ],
      "code": "Order order = orderRepostiory.findById(orderNumber);\norder.changeShipping(newInfo);//상태변경\n\nList<OrderSummary> summarises = orderSummaryRepository.findByOrdererId(userId);",
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-1",
                "label": "purchase_order: 이전 배송지",
                "tone": "default"
              }
            ]
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "idle",
            "items": []
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": false
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "pc",
          "kind": "request",
          "label": "findById(orderNumber)",
          "description": "호출 코드가 purchase_order에서 Order를 조회한다",
          "apply": {
            "nodes": {
              "pc": {
                "status": "active",
                "items": [
                  {
                    "id": "pc-1",
                    "label": "Order",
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
          "from": "caller",
          "to": "pc",
          "kind": "control",
          "label": "changeShipping",
          "description": "호출 코드가 배송지를 바꾸고 변경은 영속성 컨텍스트에만 남는다",
          "apply": {
            "nodes": {
              "pc": {
                "items": [
                  {
                    "id": "pc-1",
                    "label": "Order: 새 배송지",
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
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findByOrdererId",
          "description": "호출 코드가 같은 트랜잭션에서 OrderSummary를 조회한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "플러시 없음",
          "description": "플러시 없이 purchase_order를 읽는 서브 쿼리를 실행한다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              },
              "db": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "dao",
          "to": "caller",
          "kind": "error",
          "label": "이전 배송지",
          "description": "OrderSummary에 변경 전 배송지가 담겨 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "OrderSummary: 이전 값",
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
      "id": "s13",
      "title": "@Synchronize에 지정한 테이블이 바뀌었으면 먼저 플러시한다",
      "detail": [
        "`@Synchronize`는 해당 엔티티와 관련된 테이블 목록을 명시합니다. 하이버네이트는 엔티티를 로딩하기 전에 지정한 테이블과 관련된 변경이 발생하면 플러시를 먼저 합니다.",
        "OrderSummary에 `@Synchronize({\"purchase_order\", \"order_line\", \"product\"})`를 붙여 두면, OrderSummary를 로딩하는 시점에는 Order의 변경 내역이 반영되어 있습니다."
      ],
      "enter": {
        "nodes": {
          "caller": {
            "status": "idle",
            "items": []
          },
          "dao": {
            "label": "OrderSummaryDao",
            "sublabel": "Repository 상속",
            "status": "idle",
            "items": []
          },
          "sdj": {
            "status": "idle",
            "items": []
          },
          "db": {
            "status": "idle",
            "items": [
              {
                "id": "db-1",
                "label": "purchase_order: 이전 배송지",
                "tone": "default"
              }
            ]
          },
          "builder": {
            "status": "removed",
            "items": []
          },
          "spec": {
            "label": "Specification",
            "sublabel": "검색 조건",
            "status": "removed",
            "items": []
          },
          "pc": {
            "status": "idle",
            "items": [
              {
                "id": "pc-1",
                "label": "Order: 새 배송지",
                "tone": "new"
              }
            ]
          },
          "mem": {
            "status": "removed",
            "items": []
          }
        },
        "edges": {
          "caller-mem": {
            "hidden": true
          },
          "caller-pc": {
            "hidden": true
          },
          "caller-builder": {
            "hidden": false
          },
          "builder-spec": {
            "hidden": false
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "caller",
          "to": "dao",
          "kind": "request",
          "label": "findByOrdererId",
          "description": "호출 코드가 Order를 바꾼 뒤 OrderSummary를 조회한다",
          "apply": {
            "nodes": {
              "dao": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "sdj",
          "to": "pc",
          "kind": "control",
          "label": "@Synchronize 확인",
          "description": "하이버네이트가 purchase_order에 관련 변경이 있는지 확인한다",
          "apply": {
            "nodes": {
              "sdj": {
                "status": "active"
              },
              "pc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "pc",
          "to": "db",
          "kind": "data",
          "label": "flush",
          "description": "로딩 전에 영속성 컨텍스트의 변경을 DB에 먼저 플러시한다",
          "apply": {
            "nodes": {
              "db": {
                "status": "active",
                "items": [
                  {
                    "id": "db-1",
                    "label": "purchase_order: 새 배송지",
                    "tone": "committed"
                  }
                ]
              },
              "pc": {
                "items": [
                  {
                    "id": "pc-1",
                    "label": "Order: 반영됨",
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
          "from": "sdj",
          "to": "db",
          "kind": "request",
          "label": "서브 쿼리 실행",
          "description": "플러시가 끝난 뒤 OrderSummary 쿼리를 실행한다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "db",
          "to": "sdj",
          "kind": "data",
          "label": "조회 결과",
          "description": "DB가 조회 결과를 스프링 데이터 JPA에 돌려준다"
        },
        {
          "id": "e6",
          "time": "5",
          "from": "dao",
          "to": "caller",
          "kind": "response",
          "label": "새 배송지",
          "description": "OrderSummary에 변경된 배송지가 담겨 돌아온다",
          "apply": {
            "nodes": {
              "caller": {
                "items": [
                  {
                    "id": "caller-1",
                    "label": "OrderSummary: 새 값",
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
      "스펙은 검색 조건을 표현하고, 리포지터리는 스펙을 만족하는 애그리거트만 돌려줍니다. 조건이 바뀌면 메서드를 추가하지 않고 다른 스펙을 넘기면 됩니다.",
      "스프링 데이터 JPA의 스펙은 `toPredicate`로 Predicate를 만들고, 스프링 데이터 JPA가 이를 WHERE 절에 넣어 쿼리를 실행합니다.",
      "`and()`·`or()`로 스펙을 묶고, `not()`으로 뒤집으며, `where()`로 시작하면 null 스펙도 안전하게 조합할 수 있습니다.",
      "정렬은 Sort 파라미터로 넘기면 호출하는 쪽에서 바꿀 수 있고, 페이지 번호는 0부터 셉니다. Page로 받거나 스펙 `findAll()`에 Pageable을 쓰면 COUNT 쿼리도 실행합니다.",
      "`@Subselect`는 쿼리 결과를 엔티티로 매핑하고, `@Immutable`은 변경을 무시하며, `@Synchronize`는 지정한 테이블에 변경이 있으면 로딩 전에 플러시합니다."
    ]
  }
}

export default lesson
