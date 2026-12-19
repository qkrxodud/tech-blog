var e=[`client`,`docIn`,`analyzer`,`textIdx`,`kwIdx`,`numIdx`,`result`],t=(t={})=>({nodes:Object.fromEntries(e.map(e=>[e,{status:`idle`,items:[],...t[e]}]))}),n=(e,t,n=`default`)=>({id:e,label:t,tone:n}),r=0,i=(e,t,n,i,a,o,s)=>({id:`e${++r}`,time:e,from:t,to:n,kind:i,label:a,description:o,...s?{apply:{nodes:s}}:{}}),a=(e=!1)=>[n(`t1`,`편의점`,e?`committed`:`default`),n(`t2`,`과자`),n(`t3`,`내돈내산`),n(`t4`,`후기`,e?`committed`:`default`)],o=(e={})=>[n(`c1`,`자유 게시판`,e.c1??`default`),n(`c2`,`익명 게시판`,e.c2??`default`),n(`c3`,`광고 게시판`,e.c3??`default`)],s=(e=!1)=>[n(`b1`,`1`,e?`committed`:`default`),n(`b2`,`2`),n(`b3`,`3`)],c={id:`es-search`,category:`elasticsearch`,order:8,title:`검색 쿼리 기본`,subtitle:`match는 검색어를 토큰으로 나눠 찾고, term과 terms는 저장된 값과 정확히 비교하는 흐름을 예제 쿼리 하나씩 따라갑니다.`,nodes:[{id:`client`,label:`검색 요청`,kind:`client`,x:140,y:300,sublabel:`GET /boards/_search`},{id:`docIn`,label:`도큐먼트 삽입`,kind:`file`,x:140,y:110,w:210,sublabel:`POST /boards/_doc`},{id:`analyzer`,label:`Analyzer`,kind:`code`,x:400,y:110,sublabel:`토큰으로 나눔`},{id:`textIdx`,label:`title (text)`,kind:`index`,x:640,y:110,w:200,sublabel:`역인덱스의 토큰`},{id:`kwIdx`,label:`category (keyword)`,kind:`index`,x:640,y:300,w:200,sublabel:`전체가 하나의 값`},{id:`numIdx`,label:`board_id (long)`,kind:`index`,x:640,y:500,w:200,sublabel:`저장된 값`},{id:`result`,label:`조회 결과`,kind:`index`,x:880,y:300,w:210,sublabel:`도큐먼트`}],edges:[{id:`docIn-analyzer`,from:`docIn`,to:`analyzer`},{id:`analyzer-textIdx`,from:`analyzer`,to:`textIdx`},{id:`client-analyzer`,from:`client`,to:`analyzer`},{id:`docIn-kwIdx`,from:`docIn`,to:`kwIdx`,dashed:!0},{id:`docIn-numIdx`,from:`docIn`,to:`numIdx`,dashed:!0},{id:`client-kwIdx`,from:`client`,to:`kwIdx`},{id:`client-numIdx`,from:`client`,to:`numIdx`},{id:`textIdx-result`,from:`textIdx`,to:`result`},{id:`kwIdx-result`,from:`kwIdx`,to:`result`},{id:`numIdx-result`,from:`numIdx`,to:`result`}],intro:{problem:`매핑으로 필드의 타입을 정의했다면, 다음은 저장된 도큐먼트를 조회해야 합니다. 같은 검색어라도 필드 타입과 쿼리에 따라 조회되기도 하고 안 되기도 합니다.`,why:[`text 필드는 색인할 때 애널라이저가 문자열을 토큰으로 나눠 역인덱스에 저장하고, match 쿼리는 검색어도 같은 애널라이저로 나눈 뒤 검색합니다.`,`keyword나 숫자처럼 정확한 값을 비교해야 하는 필드는 term과 terms로 조회합니다. term은 특정 값과 정확히 일치하는 도큐먼트를, terms는 여러 값 중 하나와 정확히 일치하는 도큐먼트를 조회합니다.`],goals:[`match 쿼리가 검색어를 토큰으로 나눠 역인덱스의 토큰과 맞추는 흐름`,`term 쿼리가 keyword 값과 정확히 같을 때만 조회하는 모습`,`숫자 필드에서도 같은 값만 조회되는 모습`,`terms 쿼리가 여러 값 중 하나라도 같으면 조회하는 흐름`]},steps:[{id:`s1`,title:`text 필드는 색인할 때 토큰으로 나뉜다`,detail:["`title`을 text 타입으로 정의하고 도큐먼트를 넣습니다.","`title`은 text 타입이기 때문에 색인할 때 애널라이저가 문자열을 토큰으로 나눠 역인덱스에 저장합니다."],code:`### **인덱스 생성 및 매핑 정의하기**
PUT /boards
{
  "mappings": {
    "properties": {
      "title": {
        "type": "text"
      }
    }
  }
}

### **데이터 삽입하기**
POST /boards/_doc
{
  "title": "편의점 과자 내돈내산 후기"
}`,enter:t({docIn:{status:`active`,items:[n(`d`,`편의점 과자 내돈내산 후기`)]}}),events:[i(`1`,`docIn`,`analyzer`,`data`,`title 문자열`,`도큐먼트의 title 문자열이 애널라이저로 들어간다`,{analyzer:{status:`active`}}),i(`2`,`analyzer`,`textIdx`,`data`,`토큰 4개`,`애널라이저가 나눈 토큰을 역인덱스에 저장한다`,{textIdx:{status:`active`,items:a().map(e=>({...e,tone:`new`}))}})]},{id:`s2`,title:`match 쿼리는 검색어도 같은 애널라이저로 나눈다`,detail:[`특정 키워드가 포함된 도큐먼트를 조회할 때는 match 쿼리를 사용합니다. match 쿼리는 검색어도 같은 애널라이저로 나눈 뒤 검색합니다.`,"검색어 `편의점 후기`는 `편의점`, `후기`로 나뉩니다."],code:`### **도큐먼트 검색해보기**
GET /boards/_search
{
  "query": {
    "match": {
      "title": "편의점 후기" 
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`match`},textIdx:{status:`running`,items:a()}}),events:[i(`1`,`client`,`analyzer`,`request`,`편의점 후기`,`검색 요청이 match 쿼리의 검색어를 애널라이저로 보낸다`,{analyzer:{status:`active`}}),i(`2`,`analyzer`,`analyzer`,`control`,`편의점 · 후기`,`애널라이저가 검색어를 편의점과 후기로 나눈다`,{analyzer:{status:`active`,items:[n(`q1`,`편의점`,`new`),n(`q2`,`후기`,`new`)]}})]},{id:`s3`,title:`나뉜 토큰이 일치해 도큐먼트가 조회된다`,detail:["나뉜 토큰이 도큐먼트의 토큰과 일치하기 때문에 `편의점 과자 내돈내산 후기` 도큐먼트가 조회됩니다."],enter:t({client:{sublabel:`match`},analyzer:{status:`running`,items:[n(`q1`,`편의점`),n(`q2`,`후기`)]},textIdx:{status:`running`,items:a()}}),events:[i(`1`,`analyzer`,`textIdx`,`request`,`편의점 · 후기`,`애널라이저가 나눈 토큰으로 역인덱스를 찾는다`,{textIdx:{status:`active`,items:a(!0)}}),i(`2`,`textIdx`,`result`,`response`,`도큐먼트 조회`,`역인덱스가 토큰이 일치한 도큐먼트를 돌려준다`,{result:{status:`active`,items:[n(`r`,`편의점 과자 내돈내산 후기`,`committed`)]}})]},{id:`s4`,title:`keyword와 숫자 필드에 도큐먼트 세 개를 넣는다`,detail:[`term 쿼리는 특정 값과 정확히 일치하는 모든 도큐먼트를 조회하며, text를 제외한 모든 타입에서 사용합니다.`,"`board_id`를 long, `category`를 keyword로 정의하고 도큐먼트 세 개를 넣습니다. `category`는 keyword 타입이라 `자유 게시판` 전체가 하나의 값으로 저장됩니다."],code:`### 데이터 삽입
POST /boards/_doc
{
  "board_id": 1,
  "category": "자유 게시판"
}

POST /boards/_doc
{
  "board_id": 2,
  "category": "익명 게시판"
}

POST /boards/_doc
{
  "board_id": 3,
  "category": "광고 게시판"
}`,enter:t({docIn:{status:`active`,items:[n(`d`,`도큐먼트 3개`)]}}),events:[i(`1`,`docIn`,`kwIdx`,`data`,`category`,`도큐먼트의 category 값이 쪼개지지 않고 그대로 저장된다`,{kwIdx:{status:`active`,items:o({c1:`new`,c2:`new`,c3:`new`})}}),i(`2`,`docIn`,`numIdx`,`data`,`board_id`,`도큐먼트의 board_id 값이 숫자로 저장된다`,{numIdx:{status:`active`,items:s().map(e=>({...e,tone:`new`}))}})]},{id:`s5`,title:`일부만 같은 "자유"로는 조회되지 않는다`,detail:["`자유`처럼 일부만 같으면 조회되지 않습니다. keyword는 문자열 전체가 하나의 값으로 저장되어 있기 때문입니다."],code:`GET /boards/_search
{
  "query": {
    "term": {
      "category": "자유"
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`term`},kwIdx:{status:`running`,items:o()}}),events:[i(`1`,`client`,`kwIdx`,`request`,`"자유"`,`검색 요청이 term 쿼리로 category가 자유인 도큐먼트를 찾는다`,{kwIdx:{status:`active`,items:o()}}),i(`2`,`kwIdx`,`kwIdx`,`error`,`일부만 같음`,`category 필드에 자유와 똑같은 값이 없어 조회되지 않는다`,{kwIdx:{status:`error`,items:[...o(),n(`x`,`조회 안 됨`,`warn`)]}})]},{id:`s6`,title:`띄어쓰기가 다른 "자유게시판"도 조회되지 않는다`,detail:["`자유게시판`처럼 띄어쓰기가 다르면 조회되지 않습니다. 저장된 값은 `자유 게시판` 전체가 하나의 값이기 때문입니다."],code:`GET /boards/_search
{
  "query": {
    "term": {
      "category": "자유게시판"
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`term`},kwIdx:{status:`running`,items:o()}}),events:[i(`1`,`client`,`kwIdx`,`request`,`"자유게시판"`,`검색 요청이 term 쿼리로 category가 자유게시판인 도큐먼트를 찾는다`,{kwIdx:{status:`active`,items:o()}}),i(`2`,`kwIdx`,`kwIdx`,`error`,`띄어쓰기 다름`,`category 필드가 띄어쓰기가 다른 값과 맞지 않아 조회되지 않는다`,{kwIdx:{status:`error`,items:[...o(),n(`x`,`조회 안 됨`,`warn`)]}})]},{id:`s7`,title:`"자유 게시판"으로 정확히 같을 때만 조회된다`,detail:['`자유 게시판`으로 정확히 같을 때만 조회됩니다. SQL문으로 보면 `SELECT * FROM boards WHERE category = "자유 게시판"`과 같습니다.'],code:`GET /boards/_search
{
  "query": {
    "term": {
      "category": "자유 게시판"
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`term`},kwIdx:{status:`running`,items:o()}}),events:[i(`1`,`client`,`kwIdx`,`request`,`"자유 게시판"`,`검색 요청이 term 쿼리로 category가 자유 게시판인 도큐먼트를 찾는다`,{kwIdx:{status:`active`,items:o({c1:`committed`})}}),i(`2`,`kwIdx`,`result`,`response`,`1번 도큐먼트`,`category 필드가 값이 정확히 같은 1번 도큐먼트를 돌려준다`,{result:{status:`active`,items:[n(`r1`,`board_id 1 · 자유 게시판`,`committed`)]}})]},{id:`s8`,title:`숫자 필드도 저장된 값과 같을 때만 조회된다`,detail:["숫자 필드인 `board_id`도 마찬가지로 저장된 값과 같은 `1`일 때만 조회되고, 없는 값인 `13`으로는 조회되지 않습니다."],code:`GET /boards/_search
{
  "query": {
    "term": {
      "board_id": 13
    }
  }
}

GET /boards/_search
{
  "query": {
    "term": {
      "board_id": 1
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`term`},numIdx:{status:`running`,items:s()}}),events:[i(`1`,`client`,`numIdx`,`request`,`board_id: 13`,`검색 요청이 term 쿼리로 board_id가 13인 도큐먼트를 찾는다`,{numIdx:{status:`active`,items:s()}}),i(`2`,`numIdx`,`numIdx`,`error`,`13이 없음`,`board_id 필드에 13이 없어 조회되지 않는다`,{numIdx:{status:`error`,items:[...s(),n(`x`,`조회 안 됨`,`warn`)]}}),i(`3`,`client`,`numIdx`,`request`,`board_id: 1`,`검색 요청이 term 쿼리로 board_id가 1인 도큐먼트를 찾는다`,{numIdx:{status:`active`,items:s(!0)}}),i(`4`,`numIdx`,`result`,`response`,`1번 도큐먼트`,`board_id 필드가 값이 같은 1번 도큐먼트를 돌려준다`,{result:{status:`active`,items:[n(`r1`,`board_id 1`,`committed`)]}})]},{id:`s9`,title:`terms는 여러 값 중 하나라도 같으면 조회한다`,detail:['`SELECT * FROM boards WHERE category IN ("자유 게시판", "익명 게시판")`처럼 여러 값 중 하나라도 일치하는 도큐먼트를 조회할 때는 terms 쿼리를 사용합니다.',"terms 쿼리는 목록에 적은 값 중 하나와 정확히 일치하는 도큐먼트를 모두 조회합니다. 그래서 `자유 게시판`, `익명 게시판` 도큐먼트는 조회되고 `광고 게시판` 도큐먼트는 제외됩니다."],code:`GET /boards/_search
{
  "query": {
    "terms": {
      "category": ["자유 게시판", "익명 게시판"]
    }
  }
}`,enter:t({client:{status:`active`,sublabel:`terms`},kwIdx:{status:`running`,items:o()}}),events:[i(`1`,`client`,`kwIdx`,`request`,`자유 · 익명 게시판`,`검색 요청이 terms 쿼리로 두 값 중 하나와 같은 도큐먼트를 찾는다`,{kwIdx:{status:`active`,items:o({c1:`committed`,c2:`committed`,c3:`expired`})}}),i(`2`,`kwIdx`,`result`,`response`,`1 · 2 조회`,`category 필드가 목록의 값과 같은 두 도큐먼트를 돌려주고 광고 게시판은 뺀다`,{result:{status:`active`,items:[n(`r1`,`board_id 1 · 자유 게시판`,`committed`),n(`r2`,`board_id 2 · 익명 게시판`,`committed`),n(`r3`,`board_id 3 제외`,`expired`)]}})]}],summary:{points:[`match 쿼리는 검색어를 text 필드와 같은 애널라이저로 나눠, 나뉜 토큰이 역인덱스의 토큰과 일치하는 도큐먼트를 조회합니다.`,`term 쿼리는 text를 제외한 타입에서 특정 값과 정확히 일치하는 도큐먼트만 조회합니다. 일부만 같거나 띄어쓰기가 다르면 조회되지 않습니다.`,`숫자 필드도 저장된 값과 같은 값으로만 조회됩니다.`,`terms 쿼리는 목록의 값 중 하나와 정확히 일치하는 도큐먼트를 모두 조회합니다.`]}};export{c as default};