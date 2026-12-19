// 6장 표현 영역과 응용 영역 — 사실은 content/ddd-presentation-application/index.md에서만 가져온다.
import type { Lesson } from '../../../src/lessons/types'

const lesson: Lesson = {
  "id": "ddd-presentation-application",
  "category": "ddd-start",
  "order": 6,
  "title": "[도메인 주도 개발 시작하기] 표현 영역과 응용 영역",
  "subtitle": "요청이 표현 영역에서 응용 서비스를 거쳐 도메인으로 가는 흐름과 트랜잭션, 도메인 로직의 자리, 값 검증과 권한 검사의 위치를 따라갑니다.",
  "nodes": [
    {
      "id": "user",
      "label": "사용자",
      "kind": "browser",
      "x": 100,
      "y": 300,
      "sublabel": "HTTP 요청"
    },
    {
      "id": "ctrl",
      "label": "컨트롤러",
      "kind": "app",
      "x": 330,
      "y": 300,
      "w": 215,
      "sublabel": "표현 영역"
    },
    {
      "id": "validator",
      "label": "JoinRequestValidator",
      "kind": "app",
      "x": 330,
      "y": 100,
      "w": 230,
      "sublabel": "표현 영역 검증"
    },
    {
      "id": "aop",
      "label": "AOP 권한 검사",
      "kind": "bean",
      "x": 600,
      "y": 100,
      "w": 180,
      "sublabel": "@PreAuthorize"
    },
    {
      "id": "svc",
      "label": "응용 서비스",
      "kind": "app",
      "x": 600,
      "y": 300,
      "w": 255,
      "sublabel": "응용 영역"
    },
    {
      "id": "perm",
      "label": "permissionService",
      "kind": "app",
      "x": 600,
      "y": 500,
      "w": 205,
      "sublabel": "도메인 객체 권한"
    },
    {
      "id": "repo",
      "label": "리포지터리",
      "kind": "app",
      "x": 860,
      "y": 160,
      "w": 210,
      "sublabel": "애그리거트 조회·저장"
    },
    {
      "id": "agg",
      "label": "애그리거트",
      "kind": "entity",
      "x": 860,
      "y": 450,
      "w": 190,
      "sublabel": "도메인 영역"
    }
  ],
  "edges": [
    {
      "id": "user-ctrl",
      "from": "user",
      "to": "ctrl"
    },
    {
      "id": "ctrl-validator",
      "from": "ctrl",
      "to": "validator"
    },
    {
      "id": "ctrl-svc",
      "from": "ctrl",
      "to": "svc"
    },
    {
      "id": "ctrl-aop",
      "from": "ctrl",
      "to": "aop",
      "dashed": true
    },
    {
      "id": "aop-svc",
      "from": "aop",
      "to": "svc"
    },
    {
      "id": "svc-repo",
      "from": "svc",
      "to": "repo"
    },
    {
      "id": "svc-agg",
      "from": "svc",
      "to": "agg"
    },
    {
      "id": "repo-agg",
      "from": "repo",
      "to": "agg",
      "dashed": true
    },
    {
      "id": "svc-perm",
      "from": "svc",
      "to": "perm"
    }
  ],
  "intro": {
    "problem": "도메인이 제 기능을 하려면 사용자와 도메인을 연결해 주는 매개체가 필요합니다. 이 매개체가 도메인 로직이나 표현 영역의 기술까지 떠안으면 응집도가 떨어지고 코드 변경이 어려워집니다.",
    "why": [
      "표현 영역은 사용자의 요청을 해석해 응용 서비스가 요구하는 형식으로 바꾸고, 응용 서비스는 도메인 객체 간의 흐름을 제어하며 트랜잭션을 담당합니다. 실제 판단은 애그리거트의 도메인 기능이 합니다.",
      "값 검증은 원칙적으로 응용 서비스가 하되 형식 검사는 표현 영역이 먼저 맡을 수 있고, 권한 검사는 AOP로 메서드 단위로 하거나 도메인 객체를 로딩한 뒤 검사합니다."
    ],
    "goals": [
      "요청이 표현 → 응용 → 도메인으로 흐르는 모습",
      "응용 서비스가 리포지터리와 애그리거트를 부르는 순서",
      "암호 검사가 Member에 있을 때와 응용 서비스에 있을 때",
      "값 검증과 권한 검사가 일어나는 자리"
    ]
  },
  "steps": [
    {
      "id": "s1",
      "title": "표현 영역이 요청을 해석해 응용 서비스를 실행한다",
      "detail": [
        "도메인이 제 기능을 하려면 사용자와 도메인을 연결해 주는 매개체가 필요하고, 이 역할을 표현 영역과 응용 영역이 맡습니다. 표현 영역은 사용자의 요청을 해석하고, 실제 사용자가 원하는 기능은 응용 영역에서 제공합니다.",
        "회원 가입 컨트롤러는 요청 파라미터에서 email과 password를 꺼내 응용 서비스가 요구하는 `JoinRequest`로 바꾼 뒤 `joinService.join(joinReq)`를 실행합니다."
      ],
      "code": "String email = request.getParameter(\"email\");\nString password = request.getParameter(\"password\");\nJoinRequest joinReq = new JoinRequest(email, password);\njoinService.join(joinReq);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "JoinService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "리포지터리",
            "sublabel": "애그리거트 조회·저장",
            "status": "removed",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "user",
          "to": "ctrl",
          "kind": "request",
          "label": "POST /member/join",
          "description": "사용자가 email과 password를 담아 가입 요청을 보낸다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "control",
          "label": "new JoinRequest",
          "description": "컨트롤러가 요청 파라미터를 JoinRequest로 바꾼다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "JoinRequest",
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
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "join(joinReq)",
          "description": "컨트롤러가 변환한 객체로 응용 서비스를 실행한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "도메인 객체 사용",
          "description": "응용 서비스가 도메인 영역의 객체를 사용해 기능을 실행한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active"
              }
            }
          }
        }
      ]
    },
    {
      "id": "s2",
      "title": "응용 서비스는 애그리거트를 구해 도메인 기능을 실행한다",
      "detail": [
        "응용 서비스는 도메인 객체를 사용해 사용자의 요청을 처리하고, 주로 도메인 객체 간의 흐름을 제어합니다. 리포지터리에서 애그리거트를 구하고, 애그리거트의 도메인 기능을 실행한 뒤, 결과를 리턴합니다.",
        "응용 서비스는 순서를 제어할 뿐이고 실제 판단은 애그리거트의 도메인 기능이 합니다. 응용 서비스가 복잡하다면 도메인 로직의 일부를 구현하고 있을 가능성이 높습니다."
      ],
      "code": "SomeAgg agg = someAggRepository.findById(req.getId());\ncheckNull(agg);\nagg.doFunc(req.getValue());\nreturn createSuccessResult(agg);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "응용 서비스",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "리포지터리",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "SomeAgg",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "doSomeFunc(req)",
          "description": "표현 영역이 응용 서비스의 기능을 호출한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findById",
          "description": "응용 서비스가 리포지터리에서 애그리거트를 구한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "repo",
          "to": "svc",
          "kind": "response",
          "label": "SomeAgg",
          "description": "리포지터리가 애그리거트를 돌려준다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "checkNull(agg)",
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
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "doFunc",
          "description": "응용 서비스가 애그리거트의 도메인 기능을 실행한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "도메인 판단",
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
          "from": "svc",
          "to": "ctrl",
          "kind": "response",
          "label": "Result",
          "description": "응용 서비스가 결과를 리턴한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "결과",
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
      "title": "새 애그리거트는 검사하고 생성해 저장한다",
      "detail": [
        "새로운 애그리거트를 생성하는 응용 서비스도 비슷한 흐름을 가집니다. 데이터 중복 등 데이터가 유효한지 검사하고, 애그리거트를 생성하고, 리포지터리에 저장한 뒤 결과를 리턴합니다."
      ],
      "code": "validate(req);\nSomeAgg newAgg = createSome(req);\nsomeAggRepository.save(newAgg);\nreturn createSuccessResult(newAgg);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "응용 서비스",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "리포지터리",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "SomeAgg",
            "sublabel": "도메인 영역",
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "doSomeCreation(req)",
          "description": "표현 영역이 생성 기능을 호출한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "validate(req)",
          "description": "응용 서비스가 데이터 중복 등 값이 유효한지 검사한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "유효성 검사 통과",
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
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "createSome(req)",
          "description": "응용 서비스가 새 애그리거트를 생성한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "newAgg",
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
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "save(newAgg)",
          "description": "응용 서비스가 리포지터리에 애그리거트를 저장한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active",
                "items": [
                  {
                    "id": "repo-1",
                    "label": "newAgg 저장",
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
          "from": "svc",
          "to": "ctrl",
          "kind": "response",
          "label": "Result",
          "description": "응용 서비스가 결과를 리턴한다"
        }
      ]
    },
    {
      "id": "s4",
      "title": "여러 회원 차단은 트랜잭션 범위에서 실행한다",
      "detail": [
        "응용 서비스는 트랜잭션 처리도 담당합니다. 여러 회원을 한 번에 차단하는 `blockMembers()`는 리포지터리에서 회원 목록을 구한 뒤 회원마다 `member.block()`을 호출합니다.",
        "이 메서드가 트랜잭션 범위에서 실행되지 않으면, 반영 도중 문제가 생겼을 때 일부 Member만 차단 상태가 되어 데이터 일관성이 깨집니다."
      ],
      "code": "List<Member> members = memberRepostiory.findByIdIn(blockingIds);\nfor (Member member : members) {\n\t\tmember.block();\n}",
      "note": "여러 애그리거트를 바꾸는 메서드는 응용 서비스의 트랜잭션 범위에서 실행해야 데이터 일관성이 지켜집니다.",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "응용 서비스",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": [
              {
                "id": "svc-1",
                "label": "트랜잭션 범위",
                "tone": "new"
              }
            ]
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "blockMembers(ids)",
          "description": "표현 영역이 여러 회원 차단을 요청한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findByIdIn",
          "description": "응용 서비스가 차단할 회원들을 리포지터리에서 구한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "repo",
          "to": "svc",
          "kind": "response",
          "label": "List<Member>",
          "description": "리포지터리가 회원 목록을 돌려준다"
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "member.block()",
          "description": "응용 서비스가 회원마다 block을 호출한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "차단",
                    "tone": "committed"
                  },
                  {
                    "id": "agg-2",
                    "label": "차단",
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
          "from": "agg",
          "to": "agg",
          "kind": "error",
          "label": "트랜잭션 밖이면",
          "description": "트랜잭션 없이 도중에 문제가 생기면 일부 Member만 차단된다",
          "apply": {
            "nodes": {
              "agg": {
                "items": [
                  {
                    "id": "agg-1",
                    "label": "차단",
                    "tone": "committed"
                  },
                  {
                    "id": "agg-2",
                    "label": "차단 안 됨",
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
      "title": "암호 검사는 Member 애그리거트가 한다",
      "detail": [
        "도메인 로직은 도메인 영역에 위치하고, 응용 서비스는 도메인 로직을 구현하지 않습니다. 암호 변경 응용 서비스는 Member를 구해 `changePassword`를 호출하기만 합니다.",
        "Member는 암호를 바꾸기 전에 `matchPassword`로 기존 암호를 올바르게 입력했는지 확인하고, 일치하지 않으면 `BadPasswordException`을 던집니다."
      ],
      "code": "Member member = memberRepository.findById(memberId);\ncheckMemberExists(member);\nmember.changePassword(oldPw, newPw);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "ChangePasswordService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "changePassword",
          "description": "표현 영역이 암호 변경을 요청한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findById",
          "description": "응용 서비스가 회원을 조회한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "repo",
          "to": "svc",
          "kind": "response",
          "label": "Member",
          "description": "리포지터리가 Member를 돌려준다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "checkMemberExists",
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
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "changePassword(oldPw, newPw)",
          "description": "응용 서비스가 Member의 암호 변경 기능을 호출한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "agg",
          "to": "agg",
          "kind": "control",
          "label": "matchPassword",
          "description": "Member가 기존 암호가 맞는지 검사하고 새 암호를 설정한다",
          "apply": {
            "nodes": {
              "agg": {
                "items": [
                  {
                    "id": "agg-1",
                    "label": "matchPassword",
                    "tone": "committed"
                  },
                  {
                    "id": "agg-2",
                    "label": "setPassword",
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
      "title": "응용 서비스가 암호를 검사하면 로직이 흩어진다",
      "detail": [
        "기존 암호를 올바르게 입력했는지 확인하는 것은 도메인의 핵심 기능이므로 응용 서비스에 구현하면 안 됩니다. 응용 서비스가 `passwordEncoder.matches`로 직접 검사하는 코드가 잘못된 예입니다.",
        "도메인 로직을 응용 서비스에 구현하면 코드의 응집성이 떨어지고, 여러 응용 서비스에 동일한 도메인 로직을 구현할 가능성이 높아집니다. 결과적으로 코드 변경이 어려워집니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "ChangePasswordService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findById",
          "description": "응용 서비스가 회원을 조회한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              },
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "svc",
          "kind": "error",
          "label": "passwordEncoder.matches",
          "description": "응용 서비스가 암호 일치 검사를 직접 한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "error",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "암호 검사 직접 구현",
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
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "setPassword(newPw)",
          "description": "응용 서비스가 검사를 마친 뒤 Member의 암호만 바꾼다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "setPassword만",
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
          "from": "svc",
          "to": "svc",
          "kind": "error",
          "label": "같은 검사 중복",
          "description": "같은 검사가 여러 응용 서비스에 흩어진다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "암호 검사 직접 구현",
                    "tone": "expired"
                  },
                  {
                    "id": "svc-2",
                    "label": "응집성 저하·중복",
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
      "id": "s7",
      "title": "표현 영역이 ChangePasswordRequest를 만들고 결과를 응답으로 바꾼다",
      "detail": [
        "표현 영역은 사용자의 요청을 알맞은 응용 서비스에 전달하고 결과를 사용자에게 제공합니다. 컨트롤러는 요청에서 curPw와 newPw를, `SecurityContext`에서 회원 ID를 꺼내 `ChangePasswordRequest`를 만듭니다.",
        "응용 서비스는 `findExistingMember`로 회원을 구해 암호를 바꾸고, 컨트롤러는 `BadPasswordException`이나 `NoMemberException`을 받으면 `errors.reject(\"idPasswordNotMatch\")` 후 폼을 다시 보여 줍니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "ChangePasswordService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "user",
          "to": "ctrl",
          "kind": "request",
          "label": "curPw, newPw",
          "description": "사용자가 현재 암호와 새 암호를 보낸다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "ctrl",
          "to": "ctrl",
          "kind": "control",
          "label": "new ChangePasswordRequest",
          "description": "컨트롤러가 SecurityContext의 회원 ID와 함께 요청 객체를 만든다",
          "apply": {
            "nodes": {
              "ctrl": {
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "ChangePasswordRequest",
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
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "changePassword(chPwdReq)",
          "description": "컨트롤러가 요청 객체로 응용 서비스를 실행한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findExistingMember",
          "description": "응용 서비스가 회원이 있는지 확인하며 구한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "changePassword",
          "description": "응용 서비스가 Member의 암호 변경을 호출한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "error",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "암호 불일치",
                    "tone": "expired"
                  }
                ]
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "svc",
          "to": "ctrl",
          "kind": "error",
          "label": "BadPasswordException",
          "description": "암호가 맞지 않으면 익셉션이 컨트롤러로 올라온다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "ctrl",
          "to": "user",
          "kind": "response",
          "label": "formView",
          "description": "컨트롤러가 idPasswordNotMatch 오류를 담아 폼을 다시 보여 준다",
          "apply": {
            "nodes": {
              "user": {
                "items": [
                  {
                    "id": "user-1",
                    "label": "idPasswordNotMatch",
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
      "title": "응용 서비스는 표현 영역의 타입을 받지 않는다",
      "detail": [
        "응용 서비스의 파라미터에 `HttpServletRequest` 같은 표현 영역 타입을 쓰면 응용 서비스 단독으로 테스트하기 어렵고, 표현 영역이 바뀌면 응용 영역도 바꿔야 합니다.",
        "응용 서비스가 `HttpSession`처럼 표현 영역의 상태까지 처리하면 표현 영역의 상태가 어떻게 바뀌는지 코드만으로 추적하기 어려워지고 표현 영역의 응집도가 깨집니다. 표현 영역이 요청을 `ChangePasswordRequest`로 변환해 넘기면 응용 서비스는 표현 영역의 기술을 모른 채 동작합니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "ChangePasswordService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "리포지터리",
            "sublabel": "애그리거트 조회·저장",
            "status": "removed",
            "items": []
          },
          "agg": {
            "label": "애그리거트",
            "sublabel": "도메인 영역",
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "error",
          "label": "changePassword(request)",
          "description": "컨트롤러가 HttpServletRequest를 응용 서비스에 그대로 넘긴다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "error",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "표현 영역에 의존",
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
          "from": "svc",
          "to": "svc",
          "kind": "error",
          "label": "request.getSession()",
          "description": "응용 서비스가 표현 영역의 상태인 세션까지 처리한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "표현 영역에 의존",
                    "tone": "expired"
                  },
                  {
                    "id": "svc-2",
                    "label": "세션 처리",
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
          "from": "ctrl",
          "to": "ctrl",
          "kind": "control",
          "label": "ChangePasswordRequest",
          "description": "컨트롤러가 요청을 응용 서비스용 객체로 변환한다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "ChangePasswordRequest",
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
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "changePassword(req)",
          "description": "응용 서비스는 표현 영역의 기술을 모른 채 요청 객체만 받는다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active",
                "items": [
                  {
                    "id": "svc-1",
                    "label": "표현 영역 기술 모름",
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
      "title": "응용 서비스가 값 형식과 중복 ID를 검사한다",
      "detail": [
        "값 검증은 표현 영역과 응용 서비스 두 곳에서 모두 할 수 있지만, 원칙적으로 모든 값에 대한 검증은 응용 서비스에서 처리합니다. `JoinService`는 `checkEmpty`로 값 형식을, `checkDuplicateId`로 중복 ID를 검사합니다.",
        "이렇게 값을 하나씩 검사하면 첫 번째 오류에서 익셉션이 발생해 나머지 항목의 오류를 알 수 없습니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "JoinService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "애그리거트",
            "sublabel": "도메인 영역",
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "join(joinReq)",
          "description": "표현 영역이 가입 요청을 응용 서비스에 넘긴다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "checkEmpty",
          "description": "응용 서비스가 값 형식을 검사한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "형식 검사",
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
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "countsById(id)",
          "description": "응용 서비스가 같은 ID의 회원 수를 리포지터리에 묻는다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "repo",
          "to": "svc",
          "kind": "response",
          "label": "count",
          "description": "리포지터리가 회원 수를 돌려준다"
        },
        {
          "id": "e5",
          "time": "5",
          "from": "svc",
          "to": "ctrl",
          "kind": "error",
          "label": "DuplicationException",
          "description": "count가 0보다 크면 응용 서비스가 DuplicationException을 던진다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "형식 검사",
                    "tone": "committed"
                  },
                  {
                    "id": "svc-2",
                    "label": "중복 ID",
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
      "id": "s10",
      "title": "입력 오류를 모아 하나의 익셉션으로 던진다",
      "detail": [
        "첫 번째 오류에서 멈추지 않으려면 응용 서비스가 검사 결과를 `ValidationError` 목록에 모은 뒤, 목록이 비어 있지 않을 때 `ValidationErrorException` 하나로 던집니다.",
        "표현 영역은 이 익셉션에서 오류 목록을 꺼내 항목마다 오류를 보여 줄 수 있습니다."
      ],
      "code": "if (!errors.isEmpty()) throw new ValidationErrorException(errors);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "응용 서비스",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "리포지터리",
            "sublabel": "애그리거트 조회·저장",
            "status": "removed",
            "items": []
          },
          "agg": {
            "label": "애그리거트",
            "sublabel": "도메인 영역",
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "placeOrder(orderRequest)",
          "description": "표현 영역이 주문 요청을 응용 서비스에 넘긴다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "ordererMemberId 검사",
          "description": "응용 서비스가 주문자 ID가 비었으면 오류를 목록에 추가한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "ordererMemberId: emtpy",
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
          "from": "svc",
          "to": "svc",
          "kind": "control",
          "label": "getOrderProducts 검사",
          "description": "응용 서비스가 주문 상품이 비었으면 오류를 목록에 추가한다",
          "apply": {
            "nodes": {
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "ordererMemberId: emtpy",
                    "tone": "warn"
                  },
                  {
                    "id": "svc-2",
                    "label": "getOrderProducts: emtpy",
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
          "from": "svc",
          "to": "ctrl",
          "kind": "error",
          "label": "ValidationErrorException",
          "description": "응용 서비스가 모은 오류를 하나의 익셉션으로 던진다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "오류 목록",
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
      "id": "s11",
      "title": "형식은 표현 영역이, 논리적 오류는 응용 서비스가 검사한다",
      "detail": [
        "필수 값과 값의 형식은 표현 영역에서 먼저 검사할 수도 있습니다. 이 경우 표현 영역은 필수 값, 값의 형식, 범위 등을 검증하고, 응용 서비스는 데이터의 존재 유무와 같은 논리적 오류를 검증합니다.",
        "컨트롤러는 `JoinRequestValidator`로 먼저 검사해 오류가 있으면 폼을 돌려주고, 통과하면 응용 서비스를 실행한 뒤 `DuplicatedIdException`을 받으면 `errors.rejectValue`로 폼에 오류를 보여 줍니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "idle",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "JoinService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "애그리거트",
            "sublabel": "도메인 영역",
            "status": "removed",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "user",
          "to": "ctrl",
          "kind": "request",
          "label": "가입 요청",
          "description": "사용자가 가입 요청을 보낸다",
          "apply": {
            "nodes": {
              "ctrl": {
                "status": "active",
                "items": [
                  {
                    "id": "ctrl-1",
                    "label": "JoinRequest",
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
          "from": "ctrl",
          "to": "validator",
          "kind": "request",
          "label": "validate(joinRequest, errors)",
          "description": "컨트롤러가 JoinRequestValidator로 필수 값과 형식을 검사한다",
          "apply": {
            "nodes": {
              "validator": {
                "status": "active",
                "items": [
                  {
                    "id": "validator-1",
                    "label": "필수 값·형식·범위",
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
          "from": "validator",
          "to": "ctrl",
          "kind": "response",
          "label": "hasErrors() 아님",
          "description": "형식 오류가 없어 컨트롤러가 계속 진행한다",
          "apply": {
            "nodes": {
              "validator": {
                "items": [
                  {
                    "id": "validator-1",
                    "label": "필수 값·형식·범위",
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
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "join(joinRequest)",
          "description": "컨트롤러가 응용 서비스를 실행한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "중복 ID 확인",
          "description": "응용 서비스가 리포지터리로 중복 ID 같은 논리적 오류를 검사한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e6",
          "time": "6",
          "from": "svc",
          "to": "ctrl",
          "kind": "error",
          "label": "DuplicatedIdException",
          "description": "응용 서비스가 중복 ID면 DuplicatedIdException을 던진다"
        },
        {
          "id": "e7",
          "time": "7",
          "from": "ctrl",
          "to": "user",
          "kind": "response",
          "label": "formView",
          "description": "컨트롤러가 rejectValue로 duplicate 오류를 담아 폼을 보여 준다",
          "apply": {
            "nodes": {
              "user": {
                "items": [
                  {
                    "id": "user-1",
                    "label": "duplicate",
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
      "id": "s12",
      "title": "AOP가 메서드 실행 전에 ADMIN 역할을 검사한다",
      "detail": [
        "권한 검사의 첫 번째 방식은 AOP를 활용해 응용 서비스의 메서드 단위로 권한을 검사하는 것입니다. `BlockMemberService`의 block 메서드에 `@PreAuthorize(\"hasRole('ADMIN')\")`를 붙이면 실행 전에 역할을 검사합니다.",
        "검사를 통과해야 응용 서비스가 회원을 구해 `member.block()`을 실행합니다."
      ],
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "idle",
            "items": []
          },
          "svc": {
            "label": "BlockMemberService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "removed",
            "items": []
          },
          "repo": {
            "label": "MemberRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Member",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "aop",
          "kind": "request",
          "label": "block(memberId)",
          "description": "컨트롤러의 호출이 메서드 실행 전에 AOP를 먼저 거친다",
          "apply": {
            "nodes": {
              "aop": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "aop",
          "to": "aop",
          "kind": "control",
          "label": "hasRole('ADMIN')",
          "description": "AOP가 사용자에게 ADMIN 역할이 있는지 검사한다",
          "apply": {
            "nodes": {
              "aop": {
                "items": [
                  {
                    "id": "aop-1",
                    "label": "ADMIN 확인",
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
          "from": "aop",
          "to": "svc",
          "kind": "request",
          "label": "block 실행",
          "description": "검사를 통과하면 응용 서비스의 block이 실행된다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e4",
          "time": "4",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findById",
          "description": "응용 서비스가 회원을 조회한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e5",
          "time": "5",
          "from": "svc",
          "to": "agg",
          "kind": "request",
          "label": "member.block()",
          "description": "응용 서비스가 회원을 차단한다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active",
                "items": [
                  {
                    "id": "agg-1",
                    "label": "차단",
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
      "title": "도메인 객체 단위 권한은 객체를 먼저 로딩한 뒤 검사한다",
      "detail": [
        "두 번째 방식은 개별 도메인 객체 단위로 권한을 검사하는 것입니다. 이 경우 도메인 객체를 먼저 로딩해야 권한을 판단할 수 있으므로, 게시글을 조회한 뒤 `checkDeletePermission`을 호출합니다.",
        "도메인 객체 수준의 권한 검사 로직은 도메인별로 다르므로, 보안 프레임워크를 도메인에 맞게 확장할 만큼 이해도가 높지 않다면 직접 구현하는 것이 코드 유지보수에 유리합니다."
      ],
      "code": "Article article = articleRepository.findById(articleId);\ncheckArticleExistence(article);\npermissionService.checkDeletePermission(userId, articleId);",
      "enter": {
        "nodes": {
          "user": {
            "status": "idle",
            "items": []
          },
          "ctrl": {
            "status": "idle",
            "items": []
          },
          "validator": {
            "status": "removed",
            "items": []
          },
          "aop": {
            "status": "removed",
            "items": []
          },
          "svc": {
            "label": "DeletedArticleService",
            "sublabel": "응용 영역",
            "status": "idle",
            "items": []
          },
          "perm": {
            "status": "idle",
            "items": []
          },
          "repo": {
            "label": "articleRepository",
            "sublabel": "애그리거트 조회·저장",
            "status": "idle",
            "items": []
          },
          "agg": {
            "label": "Article",
            "sublabel": "도메인 영역",
            "status": "idle",
            "items": []
          }
        }
      },
      "events": [
        {
          "id": "e1",
          "time": "1",
          "from": "ctrl",
          "to": "svc",
          "kind": "request",
          "label": "delete(userId, articleId)",
          "description": "표현 영역이 게시글 삭제를 요청한다",
          "apply": {
            "nodes": {
              "svc": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e2",
          "time": "2",
          "from": "svc",
          "to": "repo",
          "kind": "request",
          "label": "findById(articleId)",
          "description": "응용 서비스가 게시글을 먼저 조회한다",
          "apply": {
            "nodes": {
              "repo": {
                "status": "active"
              }
            }
          }
        },
        {
          "id": "e3",
          "time": "3",
          "from": "repo",
          "to": "svc",
          "kind": "response",
          "label": "Article",
          "description": "리포지터리가 Article을 돌려준다",
          "apply": {
            "nodes": {
              "agg": {
                "status": "active"
              },
              "svc": {
                "items": [
                  {
                    "id": "svc-1",
                    "label": "checkArticleExistence",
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
          "from": "svc",
          "to": "perm",
          "kind": "request",
          "label": "checkDeletePermission",
          "description": "응용 서비스가 permissionService로 삭제 권한을 검사한다",
          "apply": {
            "nodes": {
              "perm": {
                "status": "active",
                "items": [
                  {
                    "id": "perm-1",
                    "label": "삭제 권한 확인",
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
      "표현 영역은 사용자의 요청을 해석해 응용 서비스가 요구하는 형식으로 바꾸고, 응용 서비스의 결과를 알맞은 응답으로 바꿉니다.",
      "응용 서비스는 리포지터리에서 애그리거트를 구해 도메인 기능을 실행하고 결과를 리턴하며, 여러 애그리거트를 바꾸는 일은 트랜잭션 범위에서 실행합니다.",
      "기존 암호 확인 같은 도메인 로직은 애그리거트에 두고, 응용 서비스는 호출만 합니다. 응용 서비스에 두면 응집성이 떨어지고 로직이 중복됩니다.",
      "응용 서비스는 `HttpServletRequest`나 `HttpSession` 같은 표현 영역의 타입에 의존하지 않습니다.",
      "형식 검사는 표현 영역이 먼저 할 수 있고 논리적 오류는 응용 서비스가 검사합니다. 권한은 AOP로 메서드 단위로 검사하거나, 도메인 객체를 로딩한 뒤 검사합니다."
    ]
  }
}

export default lesson
