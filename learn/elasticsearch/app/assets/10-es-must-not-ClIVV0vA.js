var e=[`client`,`docs`,`bool`,`must`,`filter`,`mustNot`,`result`],t=(t={})=>({nodes:Object.fromEntries(e.map(e=>[e,{status:`idle`,items:[],...t[e]}]))}),n=(e,t,n=`default`)=>({id:e,label:t,tone:n}),r=0,i=(e,t,n,i,a,o,s)=>({id:`e${++r}`,time:e,from:t,to:n,kind:i,label:a,description:o,...s?{apply:{nodes:s}}:{}}),a=(e={})=>[n(`p1`,`게시글 1 · 자유 · 공지 아님`,e.p1??`default`),n(`p2`,`게시글 2 · 광고 · 공지 아님`,e.p2??`default`),n(`p3`,`게시글 3 · 익명 · 공지`,e.p3??`default`)],o=(e=`default`)=>n(`m`,`match title "검색엔진"`,e),s=(e=`default`)=>n(`f`,`term is_notice false`,e),c=(e=`default`)=>n(`na`,`term category "광고 게시판"`,e),l=(e=`default`)=>n(`nn`,`term is_notice true`,e),u={client:{sublabel:`방법 1`},docs:{status:`running`,items:a()},bool:{status:`running`,items:[n(`w`,`방법 1`)]},must:{items:[o()]},filter:{items:[s()]},mustNot:{items:[c()]}},d={id:`es-must-not`,category:`elasticsearch`,order:10,title:`특정 조건을 제외하고 조회하기 — must_not`,subtitle:`must_not으로 조건에 해당하는 게시글을 결과에서 빼는 흐름과, 공지 글 조건을 filter에 두는 방법과 must_not에 두는 방법을 게시글 3건으로 따라갑니다.`,nodes:[{id:`client`,label:`검색 요청`,kind:`client`,x:140,y:300,sublabel:`GET /boards/_search`},{id:`docs`,label:`boards 인덱스`,kind:`index`,x:140,y:500,w:220,sublabel:`게시글 3건`},{id:`bool`,label:`bool 쿼리`,kind:`app`,x:400,y:300,sublabel:`조건 조합`},{id:`must`,label:`must`,kind:`code`,x:640,y:110,w:200,sublabel:`SQL의 AND`},{id:`filter`,label:`filter`,kind:`code`,x:640,y:300,w:200,sublabel:`SQL의 AND`},{id:`mustNot`,label:`must_not`,kind:`code`,x:640,y:500,w:220,sublabel:`SQL의 NOT`},{id:`result`,label:`결과`,kind:`index`,x:880,y:300,sublabel:`조회된 게시글`}],edges:[{id:`client-bool`,from:`client`,to:`bool`},{id:`client-docs`,from:`client`,to:`docs`},{id:`docs-bool`,from:`docs`,to:`bool`,dashed:!0,label:`검색 대상`},{id:`bool-must`,from:`bool`,to:`must`},{id:`bool-filter`,from:`bool`,to:`filter`},{id:`bool-mustNot`,from:`bool`,to:`mustNot`},{id:`must-result`,from:`must`,to:`result`},{id:`filter-result`,from:`filter`,to:`result`},{id:`mustNot-result`,from:`mustNot`,to:`result`}],intro:{problem:`광고 게시판의 글이나 공지 글처럼 특정 조건에 해당하는 데이터를 결과에서 빼고 조회해야 할 때가 있습니다.`,why:["must_not은 bool 쿼리 안에서 SQL문의 `NOT` 역할을 하며, 조건에 해당하는 도큐먼트를 결과에서 제외할 때 사용합니다.",`같은 조건이라도 filter로 포함할 값을 지정할 수도 있고, must_not으로 제외할 값을 지정할 수도 있습니다.`],goals:[`must_not 조건 하나가 해당하는 게시글만 빼는 흐름`,`게시글 3건에 must·filter·must_not 세 조건을 하나씩 적용하는 흐름`,`공지 글 조건을 filter에 두는 방법 1과 must_not에 두는 방법 2의 차이`]},steps:[{id:`s1`,title:`boards 인덱스를 다시 만든다`,detail:[`예제로 boards 인덱스를 다시 만듭니다. title은 text(nori 애널라이저), category는 keyword, is_notice는 boolean입니다.`],code:`// 기존 인덱스 삭제
DELETE /boards

// 인덱스 생성
PUT /boards
{
  "mappings": {
    "properties": {
      "board_id": {
        "type": "long"
      },
      "title": {
        "type": "text", // 유연한 검색이 필요하므로 text 타입으로 선언
        "analyzer": "nori" // 한글 데이터를 토큰으로 정확하게 나누기 위해
      },
      "category": {
        "type": "keyword" // 유연한 검색이 필요없으므로 keyword 타입으로 선언
      },
      "is_notice": { // (공지글 여부)
        "type": "boolean"
      },
      "created_at": {
        "type": "date"
      }
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`DELETE · PUT /boards`}}),events:[i(`1`,`client`,`docs`,`command`,`DELETE /boards`,`검색 요청이 기존 boards 인덱스를 삭제한다`,{docs:{status:`removed`}}),i(`2`,`client`,`docs`,`command`,`PUT /boards`,`검색 요청이 boards 인덱스를 새로 만든다`,{docs:{status:`active`,items:[n(`t`,`title: text (nori)`,`new`),n(`c`,`category: keyword`,`new`),n(`n`,`is_notice: boolean`,`new`)]}})]},{id:`s2`,title:`카테고리와 공지 여부가 다른 게시글 3건을 넣는다`,detail:[`게시글 1은 자유 게시판의 일반 글, 게시글 2는 광고 게시판의 일반 글, 게시글 3은 익명 게시판의 공지 글입니다.`,"title은 각각 `엘라스틱서치는 정말 강력한 검색엔진이에요`, `이벤트 참여 방법 안내드립니다`, `익명으로 질문하고 답변 받을 수 있어요`입니다."],code:`// 데이터 삽입
POST /boards/_doc
{
  "board_id": 1,
  "title": "엘라스틱서치는 정말 강력한 검색엔진이에요",
  "category": "자유 게시판",
  "is_notice": false,
  "created_at": "2025-05-01T12:00:00"
}

POST /boards/_doc
{
  "board_id": 2,
  "title": "이벤트 참여 방법 안내드립니다",
  "category": "광고 게시판",
  "is_notice": false,
  "created_at": "2025-05-02T10:30:00"
}

POST /boards/_doc
{
  "board_id": 3,
  "title": "익명으로 질문하고 답변 받을 수 있어요",
  "category": "익명 게시판",
  "is_notice": true,
  "created_at": "2025-05-03T08:20:00"
}`,enter:t({client:{status:`active`,sublabel:`POST /boards/_doc`},docs:{status:`running`}}),events:[i(`1`,`client`,`docs`,`data`,`게시글 1`,`검색 요청이 자유 게시판의 일반 글을 넣는다`,{docs:{status:`active`,items:[a({p1:`new`})[0]]}}),i(`2`,`client`,`docs`,`data`,`게시글 2`,`검색 요청이 광고 게시판의 일반 글을 넣는다`,{docs:{status:`active`,items:a({p2:`new`}).slice(0,2)}}),i(`3`,`client`,`docs`,`data`,`게시글 3`,`검색 요청이 익명 게시판의 공지 글을 넣는다`,{docs:{status:`active`,items:a({p3:`new`})}})]},{id:`s3`,title:`must_not 조건 하나를 적용한다`,detail:[`must_not은 bool 쿼리 안에서 조건에 해당하는 도큐먼트를 결과에서 제외할 때 사용합니다.`,"3건에 must_not 조건 하나(category가 `광고 게시판`)만 적용해 봅니다."],enter:t({client:{status:`active`},docs:{status:`running`,items:a()}}),events:[i(`1`,`client`,`bool`,`request`,`must_not 하나`,`검색 요청이 must_not 조건 하나만 담은 bool 쿼리를 보낸다`,{bool:{status:`active`}}),i(`2`,`bool`,`mustNot`,`control`,`광고 게시판`,`bool 쿼리가 category가 광고 게시판이면 제외하는 조건을 must_not에 둔다`,{mustNot:{status:`active`,items:[c(`new`)]}}),i(`3`,`docs`,`bool`,`data`,`게시글 3건`,`게시글 3건이 검색 대상으로 들어간다`,{docs:{status:`active`,items:a()}})]},{id:`s4`,title:`조건에 해당하는 게시글 2만 빠진다`,detail:[`조건에 해당하는 게시글 2만 결과에서 빠지고, 해당하지 않는 게시글 1과 3은 남습니다.`],enter:t({docs:{status:`running`,items:a()},bool:{status:`running`},mustNot:{status:`running`,items:[c()]}}),events:[i(`1`,`mustNot`,`mustNot`,`control`,`게시글 2 해당`,`must_not이 광고 게시판인 게시글 2를 찾는다`,{mustNot:{status:`active`,items:[c(),n(`hit`,`게시글 2 해당 → 제외`,`warn`)]}}),i(`2`,`mustNot`,`result`,`response`,`1 · 3 남음`,`must_not이 해당하지 않는 게시글 1과 3을 결과로 남긴다`,{result:{status:`active`,items:[n(`r1`,`게시글 1`,`committed`),n(`r3`,`게시글 3`,`committed`),n(`r2`,`게시글 2 제외`,`expired`)]}})]},{id:`s5`,title:`방법 1: 공지 글이 아닌 조건을 filter에 둔다`,detail:["`광고 게시판`의 글이 아니면서, `공지 글`이 아니면서, `검색엔진`이라는 키워드와 관련된 게시글을 조회합니다.","방법 1은 title을 must에, 공지 글이 아닌 조건(`is_notice: false`)을 filter에, 광고 게시판 조건을 must_not에 둡니다."],code:`// 방법 1
GET /boards/_search
{
  "query": {
    "bool": {
      "must": [
        { "match": { "title": "검색엔진" } } // 유연한 검색이 필요 (must)
      ],
      "filter": [
        { "term": { "is_notice": false } } // 정확한 검색이 필요 (filter)
      ],
      "must_not": [
        { "term": { "category": "광고 게시판" } }
      ]
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`방법 1`},docs:{status:`running`,items:a()}}),events:[i(`1`,`client`,`bool`,`request`,`방법 1`,`검색 요청이 방법 1의 bool 쿼리를 보낸다`,{bool:{status:`active`,items:[n(`w`,`방법 1`,`new`)]}}),i(`2`,`bool`,`must`,`control`,`match title`,`bool 쿼리가 title 검색엔진 조건을 must에 둔다`,{must:{status:`active`,items:[o(`new`)]}}),i(`3`,`bool`,`filter`,`control`,`is_notice false`,`bool 쿼리가 공지 글이 아닌 조건을 filter에 둔다`,{filter:{status:`active`,items:[s(`new`)]}}),i(`4`,`bool`,`mustNot`,`control`,`광고 게시판`,`bool 쿼리가 광고 게시판 조건을 must_not에 둔다`,{mustNot:{status:`active`,items:[c(`new`)]}})]},{id:`s6`,title:`must: title에 검색엔진이 있는 건 게시글 1뿐이다`,detail:["게시글 1의 title에는 `검색엔진`이 들어 있지만, 게시글 2와 3은 title에 `검색엔진`이 들어 있지 않아 must 조건을 만족하지 않습니다."],enter:t(u),events:[i(`1`,`docs`,`bool`,`data`,`게시글 3건`,`게시글 3건이 검색 대상으로 들어간다`,{bool:{status:`active`,items:[n(`w`,`방법 1`)]}}),i(`2`,`bool`,`must`,`request`,`title 검사`,`must가 세 게시글의 title에서 검색엔진을 찾는다`,{must:{status:`active`,items:[o(),n(`ok`,`게시글 1 일치`,`committed`),n(`ng`,`게시글 2 · 3 불일치`,`warn`)]}})]},{id:`s7`,title:`filter: 공지 글인 게시글 3이 걸러진다`,detail:["방법 1의 filter는 `is_notice: false`인 게시글만 남깁니다. 게시글 3은 공지 글이라 제외됩니다."],enter:t({...u,must:{status:`running`,items:[o(),n(`ok`,`게시글 1 일치`,`committed`),n(`ng`,`게시글 2 · 3 불일치`,`warn`)]}}),events:[i(`1`,`bool`,`filter`,`request`,`is_notice 검사`,`filter가 세 게시글의 is_notice가 false인지 확인한다`,{filter:{status:`active`,items:[s(),n(`ok`,`게시글 1 · 2 통과`,`committed`),n(`ng`,`게시글 3 공지 → 제외`,`warn`)]}})]},{id:`s8`,title:`must_not: 광고 게시판인 게시글 2가 빠진다`,detail:["게시글 2는 `광고 게시판`이라 must_not에 해당해 제외됩니다."],enter:t({...u,must:{status:`running`,items:[o(),n(`ok`,`게시글 1 일치`,`committed`),n(`ng`,`게시글 2 · 3 불일치`,`warn`)]},filter:{status:`running`,items:[s(),n(`ok`,`게시글 1 · 2 통과`,`committed`),n(`ng`,`게시글 3 공지 → 제외`,`warn`)]}}),events:[i(`1`,`bool`,`mustNot`,`request`,`category 검사`,`must_not이 세 게시글의 category가 광고 게시판인지 확인한다`,{mustNot:{status:`active`,items:[c(),n(`hit`,`게시글 2 해당 → 제외`,`warn`)]}})]},{id:`s9`,title:`세 조건을 모두 통과한 게시글 1만 조회된다`,detail:[`결과적으로 세 조건을 모두 통과하는 게시글 1만 조회됩니다.`],enter:t({...u,must:{status:`running`,items:[o(`committed`)]},filter:{status:`running`,items:[s(`committed`)]},mustNot:{status:`running`,items:[c(`committed`)]}}),events:[i(`1`,`must`,`result`,`response`,`게시글 1 일치`,`must를 만족한 게시글 1이 결과로 넘어간다`,{result:{status:`active`,items:[n(`r1`,`게시글 1`,`new`)]}}),i(`2`,`filter`,`result`,`response`,`공지 아님`,`filter도 게시글 1을 통과시킨다`),i(`3`,`mustNot`,`result`,`response`,`해당 없음`,`must_not에 해당하지 않는 게시글 1이 결과에 남는다`,{result:{status:`active`,items:[n(`r1`,`게시글 1 조회`,`committed`)]}})]},{id:`s10`,title:`방법 2: 공지 글인 조건을 must_not에 둔다`,detail:["방법 2는 filter를 쓰지 않고, 공지 글인 조건(`is_notice: true`)을 광고 게시판 조건과 함께 must_not에 두었습니다.",`must_not에 두 조건이 있으므로 광고 게시판인 게시글 2와 공지 글인 게시글 3이 제외되고, must 조건도 게시글 1만 만족합니다.`],code:`// 방법 2
GET /boards/_search
{
  "query": {
    "bool": {
      "must": [
        { "match": { "title": "검색엔진" } } // 유연한 검색이 필요 (must)
      ],
      "must_not": [
        { "term": { "category": "광고 게시판" } },
        { "term": { "is_notice": true } }
      ]
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`방법 2`},docs:{status:`running`,items:a()}}),events:[i(`1`,`client`,`bool`,`request`,`방법 2`,`검색 요청이 방법 2의 bool 쿼리를 보낸다`,{bool:{status:`active`,items:[n(`w`,`방법 2`,`new`)]}}),i(`2`,`bool`,`must`,`control`,`match title`,`bool 쿼리가 title 검색엔진 조건을 must에 둔다`,{must:{status:`active`,items:[o(`new`)]}}),i(`3`,`bool`,`mustNot`,`control`,`광고 · 공지`,`bool 쿼리가 광고 게시판 조건과 공지 글 조건을 must_not에 둔다`,{mustNot:{status:`active`,items:[c(`new`),l(`new`)]}}),i(`4`,`mustNot`,`mustNot`,`control`,`게시글 2 · 3 해당`,`must_not이 광고 게시판인 게시글 2와 공지 글인 게시글 3을 제외한다`,{mustNot:{status:`active`,items:[c(),l(),n(`hit`,`게시글 2 · 3 → 제외`,`warn`)]}}),i(`5`,`mustNot`,`result`,`response`,`게시글 1`,`must_not에 해당하지 않고 must를 만족한 게시글 1이 조회된다`,{result:{status:`active`,items:[n(`r1`,`게시글 1 조회`,`committed`)]}})]},{id:`s11`,title:`포함할 값을 지정할지, 제외할 값을 지정할지`,detail:["방법 1과 방법 2는 공지 글을 제외하는 조건을 어디에 두었는지가 다릅니다. 방법 1은 `is_notice: false`를 filter에, 방법 2는 `is_notice: true`를 must_not에 두었습니다.",`예제 데이터에서는 두 방법 모두 게시글 1만 조회됩니다. 같은 조건이라도 filter로 포함할 값을 지정할 수도 있고, must_not으로 제외할 값을 지정할 수도 있어서 상황에 맞게 골라 쓰면 됩니다.`],enter:t({docs:{status:`running`,items:a()},bool:{status:`running`,items:[n(`w1`,`방법 1`),n(`w2`,`방법 2`)]},must:{status:`running`,items:[o()]},filter:{status:`running`,items:[n(`f`,`방법 1: is_notice false`,`cached`)]},mustNot:{status:`running`,items:[c(),n(`nn`,`방법 2: is_notice true`,`cached`)]}}),events:[i(`1`,`filter`,`result`,`response`,`방법 1`,`방법 1이 filter로 공지 아닌 글만 포함해 게시글 1을 조회한다`,{result:{status:`active`,items:[n(`r1`,`방법 1 → 게시글 1`,`committed`)]}}),i(`2`,`mustNot`,`result`,`response`,`방법 2`,`방법 2가 must_not으로 공지 글을 제외해 같은 게시글 1을 조회한다`,{result:{status:`active`,items:[n(`r1`,`방법 1 → 게시글 1`,`committed`),n(`r2`,`방법 2 → 게시글 1`,`committed`)]}})]}],summary:{points:["must_not은 bool 쿼리 안에서 SQL의 `NOT` 역할을 하며, 조건에 해당하는 도큐먼트를 결과에서 제외합니다.","조건 하나(category가 `광고 게시판`)만 적용하면 게시글 2만 빠지고 게시글 1과 3은 남습니다.",`세 조건을 함께 적용하면 게시글 2는 광고 게시판이라, 게시글 3은 공지 글이라 제외되어 게시글 1만 조회됩니다.`,"공지 글 조건은 방법 1처럼 filter에 `is_notice: false`로 둘 수도, 방법 2처럼 must_not에 `is_notice: true`로 둘 수도 있습니다."]}};export{d as default};