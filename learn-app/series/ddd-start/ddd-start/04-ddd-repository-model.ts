// 4편 리포지터리와 모델 구현 — 사실은 content/ddd-repository-model/index.md에서만 가져온다.
import type { Lesson, NodePatch, FlowEvent, EventKind, NodeItem } from '../../../src/lessons/types'

const IDS = ['svc', 'idsvc', 'root', 'value', 'conv', 'jpa', 't1', 't2'] as const
type Id = (typeof IDS)[number]
// 노드 이름은 단계마다 그 단계의 예제(Order·Article·Product)로 바꾼다. 처음 이름을 기본값으로 둔다.
const BASE: Record<Id, NodePatch> = {
  svc: { label: '응용 서비스', sublabel: '@Transactional' },
  idsvc: { label: 'ProductIdService', sublabel: '도메인 서비스', status: 'removed' },
  root: { label: 'Order', sublabel: '@Entity · 애그리거트 루트' },
  value: { label: 'Orderer · ShippingInfo', sublabel: '@Embeddable 밸류' },
  conv: { label: 'AttributeConverter', sublabel: '밸류 ↔ 칼럼 값', status: 'removed' },
  jpa: { label: 'JPA', sublabel: '하이버네이트' },
  t1: { label: 'purchase_order', sublabel: '테이블' },
  t2: { label: 'order_line', sublabel: '테이블', status: 'removed' },
}
// 단계마다 모든 노드를 기본 상태로 돌린 뒤 바꿀 것만 덮어쓴다(단계를 건너뛰어도 화면이 같게).
const enter = (p: Partial<Record<Id, NodePatch>> = {}) => ({
  nodes: Object.fromEntries(IDS.map((id) => [id, { status: 'idle', items: [], ...BASE[id], ...p[id] }])) as Record<string, NodePatch>,
})
const chip = (id: string, label: string, tone: NodeItem['tone'] = 'default'): NodeItem => ({ id, label, tone })
let n = 0
const ev = (time: string, from: Id, to: Id, kind: EventKind, label: string, description: string, nodes?: Partial<Record<Id, NodePatch>>): FlowEvent => ({
  id: `e${++n}`, time, from, to, kind, label, description, ...(nodes ? { apply: { nodes: nodes as Record<string, NodePatch> } } : {}),
})

const lesson: Lesson = {
  id: 'ddd-repository-model',
  category: 'ddd-start',
  order: 4,
  title: '[도메인 주도 개발 시작하기] 리포지터리와 모델 구현',
  subtitle: '밸류 타입이 JPA로 테이블에 매핑되는 길과 AttributeConverter의 변환, 컬렉션 clear()의 쿼리, 즉시·지연 로딩, 영속성 전파, 식별자 생성을 따라갑니다.',
  nodes: [
    { id: 'svc', label: '응용 서비스', kind: 'app', x: 130, y: 80, w: 235, sublabel: '@Transactional' },
    { id: 'idsvc', label: 'ProductIdService', kind: 'app', x: 120, y: 330, w: 195, sublabel: '도메인 서비스', status: 'removed' },
    { id: 'root', label: 'Order', kind: 'entity', x: 340, y: 230, w: 190, sublabel: '@Entity · 애그리거트 루트' },
    { id: 'value', label: 'Orderer · ShippingInfo', kind: 'entity', x: 340, y: 460, w: 235, sublabel: '@Embeddable 밸류' },
    { id: 'conv', label: 'AttributeConverter', kind: 'code', x: 620, y: 480, w: 210, sublabel: '밸류 ↔ 칼럼 값', status: 'removed' },
    { id: 'jpa', label: 'JPA', kind: 'entity', x: 620, y: 200, sublabel: '하이버네이트' },
    { id: 't1', label: 'purchase_order', kind: 'db', x: 870, y: 130, w: 195, sublabel: '테이블' },
    { id: 't2', label: 'order_line', kind: 'db', x: 870, y: 390, w: 245, sublabel: '테이블', status: 'removed' },
  ],
  edges: [
    { id: 'svc-root', from: 'svc', to: 'root' },
    { id: 'svc-jpa', from: 'svc', to: 'jpa' },
    { id: 'svc-idsvc', from: 'svc', to: 'idsvc' },
    { id: 'root-value', from: 'root', to: 'value' },
    { id: 'root-jpa', from: 'root', to: 'jpa' },
    { id: 'value-conv', from: 'value', to: 'conv' },
    { id: 'conv-jpa', from: 'conv', to: 'jpa' },
    { id: 'jpa-t1', from: 'jpa', to: 't1' },
    { id: 'jpa-t2', from: 'jpa', to: 't2' },
  ],
  intro: {
    problem: '애그리거트는 엔티티와 여러 밸류로 이루어지는데, 테이블은 칼럼과 행으로만 데이터를 담습니다. 밸류를 어떻게 칼럼에 옮기고, 애그리거트에 속한 객체를 어떻게 한 번에 읽고 저장할지 정하지 않으면 리포지터리가 완전한 애그리거트를 돌려줄 수 없습니다.',
    why: [
      '한 테이블에 함께 있는 밸류는 `@Embeddable`로, 칼럼 하나에 담을 밸류는 AttributeConverter로, 별도 테이블에 담을 밸류 컬렉션은 `@ElementCollection`으로 매핑합니다.',
      '애그리거트는 조회·저장·삭제 모두 하나로 처리해야 합니다. 그래서 컬렉션의 로딩 전략과 cascade 속성, 식별자를 만드는 주체를 애그리거트의 특성에 맞춰 고릅니다.',
    ],
    goals: [
      '밸류의 프로퍼티가 테이블 칼럼으로 옮겨지는 모습',
      'MoneyConverter가 저장·조회 때 값을 바꾸는 방향',
      '@Entity 컬렉션과 @Embeddable 컬렉션의 clear() 쿼리 차이',
      '두 컬렉션 즉시 로딩의 카타시안 조인과 지연 로딩',
      'cascade로 함께 저장되는 구성요소와 식별자 생성 흐름',
    ],
  },
  steps: [
    {
      id: 's1',
      title: '엔티티와 밸류가 한 테이블의 칼럼으로 들어간다',
      detail: [
        '애그리거트 루트는 엔티티이므로 `@Entity`로 매핑하고, 한 테이블에 엔티티와 밸류 데이터가 같이 있으면 밸류는 `@Embeddable`로 매핑합니다. 주문 애그리거트는 엔티티인 Order와 밸류인 Orderer, ShippingInfo가 `purchase_order` 테이블 하나에 매핑됩니다.',
        '루트 엔티티인 Order 클래스는 `@Embedded`를 이용해서 밸류 타입 프로퍼티를 설정하고, 밸류 객체의 프로퍼티는 각각 테이블의 칼럼 하나씩에 대응합니다.',
      ],
      code: '@Entity\npublic class Order {\n    @Embedded\n    private Orderer orderer;\n\n    @Embedded\n    private ShippingInfo shippingInfo;\n}',
      enter: enter({ root: { status: 'active' } }),
      events: [
        ev('1', 'value', 'root', 'data', '@Embedded', 'Order가 @Embedded로 Orderer와 ShippingInfo 밸류를 프로퍼티로 갖는다', {
          root: { status: 'active', items: [chip('r-o', 'orderer', 'default'), chip('r-s', 'shippingInfo', 'default')] },
        }),
        ev('2', 'root', 'jpa', 'data', 'Order 저장', 'Order를 저장하면 JPA가 엔티티와 밸류의 프로퍼티를 모아 한 행으로 만든다', { jpa: { status: 'active' } }),
        ev('3', 'jpa', 't1', 'data', '칼럼 하나씩', 'JPA가 밸류의 프로퍼티를 purchase_order 테이블의 칼럼 하나씩에 넣는다', {
          t1: { status: 'active', items: [chip('t-1', 'orderer_name', 'new'), chip('t-2', 'shipping_zipcode', 'new'), chip('t-3', 'receiver_name', 'new')] },
        }),
      ],
    },
    {
      id: 's2',
      title: '칼럼 이름이 다르면 @AttributeOverrides로 바꾼다',
      detail: [
        'Orderer의 memberId는 Member 애그리거트를 ID로 참조합니다. MemberId에는 칼럼 이름이 `member_id`로 설정되어 있는데, Orderer의 `memberId` 프로퍼티와 매핑되는 칼럼 이름은 `orderer_id`라서 둘이 다릅니다.',
        '이처럼 `@Embeddable` 타입에 설정한 칼럼 이름과 실제 칼럼 이름이 다를 때는 `@AttributeOverrides` 애너테이션을 이용해 매핑할 칼럼 이름을 변경합니다. ShippingInfo도 Address의 칼럼 이름을 같은 방식으로 바꿉니다.',
      ],
      enter: enter({ value: { label: 'Orderer', status: 'active', items: [chip('v-m', 'MemberId: member_id', 'default')] } }),
      events: [
        ev('1', 'value', 'value', 'control', '@AttributeOverrides', 'Orderer가 MemberId의 칼럼 이름을 @AttributeOverrides로 덮어쓴다', {
          value: { label: 'Orderer', status: 'active', items: [chip('v-m', 'memberId → orderer_id', 'committed')] },
        }),
        ev('2', 'root', 'jpa', 'data', 'Order 저장', 'Order를 저장하면 JPA가 바뀐 칼럼 이름으로 매핑한다', { jpa: { status: 'active' } }),
        ev('3', 'jpa', 't1', 'data', 'orderer_id', 'JPA가 memberId 값을 orderer_id 칼럼에 넣는다', {
          t1: { status: 'active', items: [chip('t-1', 'orderer_id', 'new')] },
        }),
      ],
    },
    {
      id: 's3',
      title: 'DB에서 읽을 때는 기본 생성자로 객체를 만든다',
      detail: [
        'JPA에서 `@Entity`와 `@Embeddable`로 클래스를 매핑하려면 기본 생성자를 제공해야 합니다. DB에서 데이터를 읽어 와 매핑된 객체를 생성할 때 기본 생성자를 사용하기 때문입니다.',
        '그래서 Receiver 같은 불변 타입도 기술적인 제약으로 기본 생성자를 추가해야 합니다. 다만 다른 코드에서 기본 생성자를 쓰면 값이 없는 온전하지 못한 객체가 만들어지므로 `protected`로 선언합니다.',
      ],
      code: 'protected Receiver() {}\n\npublic Receiver(String name, String phone) {\n    this.name = name;\n    this.phone = phone;\n}',
      enter: enter({ value: { label: 'Receiver', items: [chip('v-c', 'protected Receiver()', 'cached')] }, t1: { items: [chip('t-1', 'receiver_name', 'committed'), chip('t-2', 'receiver_phone', 'committed')] } }),
      events: [
        ev('1', 't1', 'jpa', 'data', '행 읽기', 'JPA가 purchase_order 테이블에서 데이터를 읽어 온다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 'value', 'control', '기본 생성자', 'JPA가 기본 생성자로 Receiver 객체를 만든다', {
          value: { label: 'Receiver', status: 'active', items: [chip('v-c', 'protected Receiver()', 'cached')] },
        }),
        ev('3', 'jpa', 'value', 'data', 'name · phone', 'JPA가 읽어 온 칼럼 값을 Receiver의 필드에 채운다', {
          value: { label: 'Receiver', status: 'active', items: [chip('v-c', 'protected Receiver()', 'cached'), chip('v-f', 'name · phone', 'committed')] },
        }),
      ],
    },
    {
      id: 's4',
      title: '저장할 때 MoneyConverter가 Money를 Integer로 바꾼다',
      detail: [
        '두 개 이상의 프로퍼티를 가진 밸류 타입을 칼럼 한 개에 매핑하는 것은 `@Embeddable` 애너테이션으로는 처리할 수 없습니다. 이럴 때 AttributeConverter를 사용합니다. `convertToDatabaseColumn()`은 밸류 타입을 DB 칼럼 값으로 변환합니다.',
        '`@Converter`의 `autoApply` 속성을 `true`로 지정하면 모델에 나오는 모든 Money 타입 프로퍼티에 MoneyConverter가 자동으로 적용됩니다. `false`로 지정하면 `@Convert`로 사용할 컨버터를 직접 지정해야 합니다.',
      ],
      code: '@Converter(autoApply = true)\npublic class MoneyConverter implements AttributeConverter<Money, Integer> {\n    @Override\n    public Integer convertToDatabaseColumn(Money money) {\n        return money == null ? null : money.getValue();\n    }\n}',
      enter: enter({
        value: { label: 'Money', sublabel: 'totalAmounts', items: [chip('v-m', 'Money', 'default')] },
        conv: { label: 'MoneyConverter', sublabel: 'autoApply = true', status: 'idle' },
        t1: { items: [] },
      }),
      events: [
        ev('1', 'value', 'conv', 'data', 'Money', 'Order의 totalAmounts인 Money가 MoneyConverter로 넘어간다', { conv: { status: 'active' } }),
        ev('2', 'conv', 'conv', 'control', 'convertToDatabaseColumn()', 'MoneyConverter가 money.getValue()로 Integer 값을 꺼낸다', {
          conv: { status: 'active', items: [chip('c-v', 'Integer', 'new')] },
        }),
        ev('3', 'conv', 'jpa', 'data', 'Integer', 'MoneyConverter가 바꾼 Integer 값을 JPA에 넘긴다', { jpa: { status: 'active' } }),
        ev('4', 'jpa', 't1', 'data', 'total_amounts', 'JPA가 Integer 값을 total_amounts 칼럼에 저장한다', {
          t1: { status: 'active', items: [chip('t-a', 'total_amounts: Integer', 'new')] },
        }),
      ],
    },
    {
      id: 's5',
      title: '읽을 때는 convertToEntityAttribute()가 Money로 되돌린다',
      detail: [
        '`convertToEntityAttribute()`는 DB 칼럼 값을 밸류 타입으로 변환합니다. MoneyConverter는 Integer 값으로 새 Money를 만들어 돌려줍니다.',
        '저장할 때는 `convertToDatabaseColumn()`이, 읽을 때는 `convertToEntityAttribute()`가 실행되어 같은 컨버터가 두 방향의 변환을 모두 맡습니다.',
      ],
      code: '@Override\npublic Money convertToEntityAttribute(Integer value) {\n    return value == null ? null : new Money(value);\n}',
      enter: enter({
        value: { label: 'Money', sublabel: 'totalAmounts' },
        conv: { label: 'MoneyConverter', sublabel: 'autoApply = true', status: 'idle' },
        t1: { items: [chip('t-a', 'total_amounts: Integer', 'committed')] },
      }),
      events: [
        ev('1', 't1', 'jpa', 'data', 'Integer', 'JPA가 total_amounts 칼럼의 Integer 값을 읽는다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 'conv', 'data', 'Integer', 'JPA가 읽은 값을 MoneyConverter에 넘긴다', { conv: { status: 'active' } }),
        ev('3', 'conv', 'conv', 'control', 'convertToEntityAttribute()', 'MoneyConverter가 new Money(value)로 Money를 만든다', {
          conv: { status: 'active', items: [chip('c-v', 'new Money(value)', 'new')] },
        }),
        ev('4', 'conv', 'value', 'data', 'Money', 'MoneyConverter가 만든 Money가 Order의 totalAmounts에 들어간다', {
          value: { label: 'Money', sublabel: 'totalAmounts', status: 'active', items: [chip('v-m', 'Money', 'committed')] },
        }),
      ],
    },
    {
      id: 's6',
      title: 'OrderLine 목록은 order_line 테이블에 순서와 함께 저장된다',
      detail: [
        '주문 애그리거트는 OrderLine 목록을 `order_line`이라는 별도 테이블에 저장합니다. 밸류 컬렉션을 별도 테이블로 매핑할 때는 `@ElementCollection`과 `@CollectionTable`을 함께 사용합니다.',
        'OrderLine에는 List의 인덱스 값을 저장하기 위한 프로퍼티가 없습니다. List 타입 자체가 인덱스를 가지고 있기 때문이고, 인덱스 값은 `@OrderColumn`으로 지정한 `line_idx` 칼럼에 저장됩니다.',
      ],
      code: '@ElementCollection(fetch = FetchType.EAGER)\n@CollectionTable(name = "order_line",\n        joinColumns = @JoinColumn(name = "order_number"))\n@OrderColumn(name = "line_idx")\nprivate List<OrderLine> orderLines;',
      enter: enter({
        root: { items: [chip('r-l', 'List<OrderLine>', 'default')] },
        value: { label: 'OrderLine', sublabel: '@Embeddable 밸류', items: [chip('v-1', 'OrderLine', 'default'), chip('v-2', 'OrderLine', 'default')] },
        t2: { status: 'idle' },
      }),
      events: [
        ev('1', 'root', 'jpa', 'data', 'Order 저장', 'Order를 저장하면 JPA가 Order와 OrderLine 목록을 함께 다룬다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 't1', 'data', 'order_number', 'JPA가 Order를 purchase_order 테이블에 저장한다', {
          t1: { status: 'active', items: [chip('t-n', 'order_number', 'new')] },
        }),
        ev('3', 'jpa', 't2', 'data', 'OrderLine 목록', 'JPA가 OrderLine마다 order_number와 line_idx를 붙여 order_line 테이블에 저장한다', {
          t2: { status: 'active', items: [chip('t2-1', 'order_number · line_idx', 'new'), chip('t2-2', 'order_number · line_idx', 'new')] },
        }),
      ],
    },
    {
      id: 's7',
      title: 'EmailSet은 콤마로 이은 문자열 칼럼 하나가 된다',
      detail: [
        '도메인 모델에는 이메일 주소 목록을 Set으로 보관하고, DB에는 칼럼 한 개에 콤마로 구분해서 저장할 때도 AttributeConverter를 사용합니다. 단, 밸류 컬렉션을 표현하는 새로운 밸류 타입인 EmailSet을 추가해야 합니다.',
        'EmailSetConverter는 저장할 때 EmailSet을 콤마로 이은 문자열로 바꾸고, 읽을 때 문자열을 나눠 EmailSet으로 되돌립니다. EmailSet 타입 프로퍼티에는 `@Convert`로 이 컨버터를 지정합니다.',
      ],
      code: '@Column(name = "email")\n@Convert(converter = EmailSetConverter.class)\nprivate EmailSet emailSet;',
      enter: enter({
        root: { label: '엔티티', sublabel: 'emailSet 프로퍼티' },
        value: { label: 'EmailSet', sublabel: 'Set<Email>', items: [chip('v-e', 'Email 여러 개', 'default')] },
        conv: { label: 'EmailSetConverter', sublabel: '@Convert로 지정', status: 'idle' },
        t1: { label: '테이블', items: [] },
      }),
      events: [
        ev('1', 'value', 'conv', 'data', 'EmailSet', 'EmailSet이 EmailSetConverter로 넘어간다', { conv: { status: 'active' } }),
        ev('2', 'conv', 'jpa', 'data', '콤마로 이은 문자열', 'EmailSetConverter가 주소를 콤마로 이은 문자열로 바꿔 JPA에 넘긴다', { jpa: { status: 'active' } }),
        ev('3', 'jpa', 't1', 'data', 'email 칼럼', 'JPA가 문자열을 email 칼럼 하나에 저장한다', {
          t1: { label: '테이블', status: 'active', items: [chip('t-e', 'email: 콤마로 이은 문자열', 'new')] },
        }),
        ev('4', 't1', 'conv', 'data', 'split(",")', '읽을 때는 EmailSetConverter가 문자열을 콤마로 나눠 EmailSet으로 되돌린다', {
          value: { label: 'EmailSet', sublabel: 'Set<Email>', status: 'active', items: [chip('v-e', 'Email 여러 개', 'committed')] },
        }),
      ],
    },
    {
      id: 's8',
      title: '@SecondaryTable은 Article을 읽을 때마다 조인한다',
      detail: [
        'ArticleContent는 `article_content`라는 별도 테이블에 저장하지만 엔티티가 아니라 Article의 내용을 담은 밸류입니다. 밸류를 다른 테이블에 매핑하기 위해 `@SecondaryTable`과 `@AttributeOverride`를 사용하면, Article을 조회할 때 `article_content` 테이블을 조인해서 함께 읽어 옵니다.',
        '주의할 점은 게시글 목록 화면처럼 `article` 테이블의 데이터만 필요할 때도 `article_content` 테이블까지 조인한다는 것입니다. ArticleContent를 엔티티로 바꿔 지연 로딩할 수도 있지만, 밸류인 모델을 엔티티로 만드는 것이라 좋은 방법이 아닙니다.',
      ],
      code: '// @SecondaryTable로 매팽된 article_content 테이블을 조인\nArticle article = entityManager.find(Article.class, 1L);',
      enter: enter({
        root: { label: 'Article', sublabel: '@Entity' },
        value: { label: 'ArticleContent', sublabel: '@Embeddable 밸류' },
        t1: { label: 'article', sublabel: '테이블' },
        t2: { label: 'article_content', sublabel: '@SecondaryTable', status: 'idle' },
      }),
      events: [
        ev('1', 'svc', 'jpa', 'request', 'entityManager.find()', '응용 코드가 entityManager.find()로 Article을 조회한다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 't1', 'request', 'article', 'JPA가 article 테이블을 읽는다', { t1: { label: 'article', sublabel: '테이블', status: 'active' } }),
        ev('3', 'jpa', 't2', 'request', '조인', 'JPA가 article_content 테이블을 조인해서 함께 읽는다', {
          t2: { label: 'article_content', sublabel: '@SecondaryTable', status: 'active', items: [chip('t2-j', '항상 조인', 'warn')] },
        }),
        ev('4', 'jpa', 'root', 'data', 'Article + 내용', 'JPA가 ArticleContent까지 채운 Article을 만든다', {
          root: { label: 'Article', sublabel: '@Entity', status: 'active', items: [chip('r-c', 'content', 'committed')] },
          value: { label: 'ArticleContent', sublabel: '@Embeddable 밸류', status: 'active' },
        }),
      ],
    },
    {
      id: 's9',
      title: '@Entity 컬렉션의 clear()는 로딩한 뒤 하나씩 지운다',
      detail: [
        'JPA는 `@Embeddable` 타입의 클래스 상속 매핑을 지원하지 않아서, Image를 상속 구조로 만들려면 `@Entity`로 매핑하고 Product는 `@OneToMany`로 목록을 매핑합니다. 이미지를 교체하는 `changeImages()`는 `images.clear()`를 사용합니다.',
        '그런데 `@Entity`에 대한 `@OneToMany` 매핑에서 컬렉션의 `clear()` 메서드를 호출하면 select 쿼리로 대상 엔티티를 로딩하고, 각 엔티티마다 delete 쿼리를 실행합니다. 삭제 과정이 효율적이지 않습니다.',
      ],
      code: 'public void changeImages(List<Image> newImages) {\n    images.clear();\n    images.addAll(newImages);\n}',
      enter: enter({
        root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트' },
        value: { label: 'Image', sublabel: '@Entity · @OneToMany', items: [chip('v-1', 'Image', 'default'), chip('v-2', 'Image', 'default')] },
        t1: { label: 'product', sublabel: '테이블' },
        t2: { label: 'image', sublabel: '테이블', status: 'idle', items: [chip('t2-1', '이미지 행', 'committed'), chip('t2-2', '이미지 행', 'committed')] },
      }),
      events: [
        ev('1', 'svc', 'root', 'request', 'changeImages()', '응용 코드가 Product의 changeImages()를 호출한다', { root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트', status: 'active' } }),
        ev('2', 'root', 'jpa', 'command', 'images.clear()', 'Product가 Image 컬렉션의 clear()를 호출한다', { jpa: { status: 'active' } }),
        ev('3', 'jpa', 't2', 'request', 'select', 'JPA가 select 쿼리로 삭제할 Image 엔티티를 먼저 로딩한다', {
          t2: { label: 'image', sublabel: '테이블', status: 'active', items: [chip('t2-1', '이미지 행', 'cached'), chip('t2-2', '이미지 행', 'cached')] },
        }),
        ev('4', 'jpa', 't2', 'error', 'delete', 'JPA가 첫 번째 Image에 delete 쿼리를 실행한다', {
          t2: { label: 'image', sublabel: '테이블', status: 'active', items: [chip('t2-1', 'delete', 'expired'), chip('t2-2', '이미지 행', 'cached')] },
        }),
        ev('5', 'jpa', 't2', 'error', 'delete', 'JPA가 다음 Image에도 delete 쿼리를 실행해 개수만큼 반복한다', {
          t2: { label: 'image', sublabel: '테이블', status: 'active', items: [chip('t2-1', 'delete', 'expired'), chip('t2-2', 'delete', 'expired')] },
        }),
      ],
    },
    {
      id: 's10',
      title: '@Embeddable 컬렉션의 clear()는 delete 한 번이다',
      detail: [
        '`@Embeddable` 타입에 대한 컬렉션의 `clear()` 메서드를 호출하면 컬렉션에 속한 객체를 로딩하지 않고 한 번의 delete 쿼리로 삭제 처리를 수행합니다.',
        '그래서 애그리거트의 특성을 유지하면서 이 문제를 해결하려면 상속을 포기하고 `@Embeddable`로 매핑된 단일 클래스로 구현해야 합니다. 이때 썸네일 여부처럼 하위 클래스가 맡던 동작은 imageType 값을 보고 if-else로 나눕니다.',
      ],
      enter: enter({
        root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트' },
        value: { label: 'Image', sublabel: '@Embeddable 단일 클래스', items: [chip('v-1', 'Image', 'default'), chip('v-2', 'Image', 'default')] },
        t1: { label: 'product', sublabel: '테이블' },
        t2: { label: 'image', sublabel: '@ElementCollection', status: 'idle', items: [chip('t2-1', '이미지 행', 'committed'), chip('t2-2', '이미지 행', 'committed')] },
      }),
      events: [
        ev('1', 'root', 'jpa', 'command', 'images.clear()', 'Product가 Image 컬렉션의 clear()를 호출한다', {
          root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트', status: 'active' },
          jpa: { status: 'active' },
        }),
        ev('2', 'jpa', 't2', 'request', 'delete 한 번', 'JPA가 컬렉션을 로딩하지 않고 delete 쿼리 한 번으로 모두 지운다', {
          t2: { label: 'image', sublabel: '@ElementCollection', status: 'active', items: [chip('t2-d', '한 번에 삭제', 'expired')] },
        }),
      ],
    },
    {
      id: 's11',
      title: '두 컬렉션을 즉시 로딩하면 조인 결과가 곱으로 늘어난다',
      detail: [
        '조회 시점에 애그리거트를 완전한 상태로 만들려면 연관 매핑을 즉시 로딩으로 설정하면 되지만, 컬렉션에 EAGER를 쓰면 오히려 문제가 됩니다. Product가 `@Entity`인 Image와 `@Embeddable`인 Option 목록을 모두 즉시 로딩하면, `EntityManager#find()`로 조회할 때 하이버네이트가 product, image, product_option 테이블을 조인하는 쿼리를 실행합니다.',
        '이 쿼리는 카타시안 조인이라 결과에 중복이 생깁니다. 이미지가 2개, 옵션이 2개인 상품을 조회하면 결과 행은 2 × 2 = 4개가 됩니다. 하이버네이트가 중복을 제거해 메모리에는 Product 1개, Image 2개, Option 2개로 만들어 주지만, 애그리거트가 커지면 문제가 될 수 있습니다.',
      ],
      code: 'select\n      p.product_id, ... ,...\n  from \n      product p\n      left outer join image img on p.product_id = img.product_id\n      left outer join product_option opt on p.product_id = opt.product_id\n where p.product_id = ?',
      enter: enter({
        root: { label: 'Product', sublabel: 'FetchType.EAGER' },
        value: { label: 'Image · Option', sublabel: '컬렉션 두 개' },
        t1: { label: 'product', sublabel: '테이블' },
        t2: { label: 'image · product_option', sublabel: '테이블', status: 'idle' },
      }),
      events: [
        ev('1', 'svc', 'jpa', 'request', 'EntityManager#find()', '응용 코드가 Product를 조회한다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 't1', 'request', 'left outer join', '하이버네이트가 product 테이블에 image와 product_option을 조인하는 쿼리를 실행한다', {
          t1: { label: 'product', sublabel: '테이블', status: 'active' },
          t2: { label: 'image · product_option', sublabel: '테이블', status: 'active' },
        }),
        ev('3', 't1', 'jpa', 'error', '2 × 2 = 4행', 'DB가 이미지 수와 옵션 수를 곱한 만큼 중복된 행을 돌려준다', {
          jpa: { status: 'active', items: [chip('j-1', 'P1 · img1 · opt1', 'warn'), chip('j-2', 'P1 · img1 · opt2', 'warn'), chip('j-3', 'P1 · img2 · opt1', 'warn'), chip('j-4', 'P1 · img2 · opt2', 'warn')] },
        }),
        ev('4', 'jpa', 'root', 'data', '중복 제거', '하이버네이트가 중복을 제거해 Product 1개, Image 2개, Option 2개로 만든다', {
          jpa: { status: 'idle', items: [] },
          root: { label: 'Product', sublabel: 'FetchType.EAGER', status: 'active', items: [chip('r-1', 'Product 1개', 'committed')] },
          value: { label: 'Image · Option', sublabel: '컬렉션 두 개', status: 'active', items: [chip('v-1', 'Image 2개', 'committed'), chip('v-2', 'Option 2개', 'committed')] },
        }),
      ],
    },
    {
      id: 's12',
      title: '지연 로딩이어도 트랜잭션 안에서는 바꿀 때 로딩된다',
      detail: [
        '컬렉션을 지연 로딩으로 설정해도, 트랜잭션 범위 안에서는 상태를 변경하는 시점에 필요한 연관 객체를 로딩할 수 있습니다. Product를 로딩할 때는 Option을 읽지 않고, `product.removeOption(optIdxToBeDelete)`를 실행할 때 지연 로딩으로 설정한 연관을 로딩합니다.',
        '일반적인 애플리케이션은 상태 변경 기능보다 조회 기능을 훨씬 자주 실행합니다. 그래서 상태 변경을 위해 지연 로딩을 쓸 때 생기는 추가 쿼리로 인한 속도 저하는 보통 문제가 되지 않습니다.',
      ],
      code: '@Transactional\npublic void removeOptions(ProductId id, int optIdxToBeDelete) {\n    Product product = productRepository.findById(id);\n    product.removeOption(optIdxToBeDelete);\n}',
      enter: enter({
        svc: { status: 'active', items: [chip('s-tx', '@Transactional', 'cached')] },
        root: { label: 'Product', sublabel: '컬렉션은 지연 로딩' },
        value: { label: 'Option', sublabel: '@Embeddable 밸류', status: 'removed' },
        t1: { label: 'product', sublabel: '테이블' },
        t2: { label: 'product_option', sublabel: '테이블', status: 'idle' },
      }),
      events: [
        ev('1', 'svc', 'jpa', 'request', 'findById(id)', '응용 서비스가 productRepository.findById()로 Product를 조회한다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 't1', 'request', 'product만', 'JPA가 product 테이블만 읽고 Option은 로딩하지 않는다', { t1: { label: 'product', sublabel: '테이블', status: 'active' } }),
        ev('3', 'jpa', 'root', 'data', 'Product', 'JPA가 Option 목록을 채우지 않은 Product를 돌려준다', {
          root: { label: 'Product', sublabel: '컬렉션은 지연 로딩', status: 'active', items: [chip('r-o', 'Option 미로딩', 'default')] },
        }),
        ev('4', 'svc', 'root', 'request', 'removeOption()', '응용 서비스가 트랜잭션 안에서 Product의 removeOption()을 호출한다'),
        ev('5', 'jpa', 't2', 'request', '지연 로딩', 'JPA가 그 시점에 product_option 테이블에서 Option을 로딩한다', {
          t2: { label: 'product_option', sublabel: '테이블', status: 'active' },
          value: { label: 'Option', sublabel: '@Embeddable 밸류', status: 'active', items: [chip('v-o', '로딩됨', 'committed')] },
          root: { label: 'Product', sublabel: '컬렉션은 지연 로딩', status: 'active', items: [chip('r-o', 'Option 하나 제거', 'new')] },
        }),
      ],
    },
    {
      id: 's13',
      title: 'cascade로 구성요소를 함께 저장하고 삭제한다',
      detail: [
        '애그리거트가 완전한 상태여야 한다는 것은 저장하고 삭제할 때도 하나로 처리해야 한다는 뜻입니다. `@Embeddable` 매핑 타입은 함께 저장되고 삭제되므로 cascade 속성을 따로 설정하지 않아도 됩니다.',
        '반면 애그리거트에 속한 `@Entity` 타입 매핑은 cascade 속성으로 함께 처리되게 설정해야 합니다. `@OneToOne`, `@OneToMany`는 cascade 기본값이 없으므로 `CascadeType.PERSIST`, `CascadeType.REMOVE`를 지정하고, 리스트에서 뺀 Image가 DB에서도 지워지도록 `orphanRemoval`도 `true`로 둡니다.',
      ],
      code: '@OneToMany(cascade = {CascadeType.PERSIST, CascadeType.REMOVE},\n        orphanRemoval = true, fetch = FetchType.LAZY)\n@JoinColumn(name = "product_id")\n@OrderColumn(name = "list_idx")\nprivate List<Image> images = new ArrayList<>();',
      enter: enter({
        root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트' },
        value: { label: 'Image', sublabel: '@Entity · cascade', items: [chip('v-1', 'Image', 'default')] },
        t1: { label: 'product', sublabel: '테이블' },
        t2: { label: 'image', sublabel: '테이블', status: 'idle' },
      }),
      events: [
        ev('1', 'root', 'jpa', 'data', '저장', 'Product를 저장하면 JPA가 애그리거트 루트를 product 테이블에 넣는다', { jpa: { status: 'active' } }),
        ev('2', 'jpa', 't1', 'data', 'product', 'JPA가 product 행을 저장한다', { t1: { label: 'product', sublabel: '테이블', status: 'active', items: [chip('t-p', 'product', 'new')] } }),
        ev('3', 'jpa', 't2', 'data', 'CascadeType.PERSIST', 'JPA가 cascade 설정에 따라 Image도 함께 저장한다', {
          t2: { label: 'image', sublabel: '테이블', status: 'active', items: [chip('t2-1', 'image', 'new')] },
        }),
        ev('4', 'jpa', 't2', 'control', 'CascadeType.REMOVE', 'Product를 삭제하면 JPA가 Image도 함께 삭제한다', {
          t1: { label: 'product', sublabel: '테이블', status: 'idle', items: [chip('t-p', 'product 삭제', 'expired')] },
          t2: { label: 'image', sublabel: '테이블', status: 'active', items: [chip('t2-1', 'image 삭제', 'expired')] },
        }),
      ],
    },
    {
      id: 's14',
      title: '도메인 서비스로 식별자를 만들고 애그리거트를 저장한다',
      detail: [
        '식별자는 사용자가 직접 생성하거나, 도메인 로직으로 생성하거나, DB의 일련번호를 사용합니다. 식별자 생성 규칙이 있다면 식별자를 만드는 기능을 도메인 서비스로 분리하고, 응용 서비스는 이 도메인 서비스로 식별자를 구한 뒤 애그리거트를 생성합니다.',
        '주문자 ID와 현재 시각을 이어 주문 식별자를 만드는 것처럼 특정 값의 조합으로 식별자를 만드는 것도 같은 방식입니다. DB의 자동 증가 칼럼을 식별자로 쓸 때는 `@GeneratedValue`를 사용합니다.',
      ],
      code: '@Transactional\npublic ProductId createProduct(ProductCreationCommand cmd) {\n    ProductId id = productIdService.nextId();\n    Product product = new Product(id, cmd.getDetail(), cmd.getPrice(), ...);\n    productRepository.save(product);\n    return id;\n}',
      enter: enter({
        svc: { label: 'CreateProductService', sublabel: '응용 서비스', status: 'active' },
        idsvc: { status: 'idle' },
        root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트', status: 'removed' },
        value: { label: 'ProductId', sublabel: '식별자 밸류', status: 'removed' },
        t1: { label: 'product', sublabel: '테이블' },
      }),
      events: [
        ev('1', 'svc', 'idsvc', 'request', 'nextId()', '응용 서비스가 ProductIdService에 다음 식별자를 요청한다', { idsvc: { status: 'active' } }),
        ev('2', 'idsvc', 'svc', 'response', 'ProductId', 'ProductIdService가 정해진 규칙으로 만든 ProductId를 돌려준다', {
          svc: { label: 'CreateProductService', sublabel: '응용 서비스', status: 'active', items: [chip('s-id', 'ProductId', 'new')] },
        }),
        ev('3', 'svc', 'root', 'control', 'new Product(id, ...)', '응용 서비스가 식별자를 넣어 Product 애그리거트를 만든다', {
          root: { label: 'Product', sublabel: '@Entity · 애그리거트 루트', status: 'active', items: [chip('r-id', 'ProductId', 'committed')] },
        }),
        ev('4', 'svc', 'jpa', 'request', 'save(product)', '응용 서비스가 productRepository.save()로 Product를 저장한다', { jpa: { status: 'active' } }),
        ev('5', 'jpa', 't1', 'data', 'product', 'JPA가 Product를 product 테이블에 저장한다', {
          t1: { label: 'product', sublabel: '테이블', status: 'active', items: [chip('t-p', 'product', 'new')] },
        }),
      ],
    },
  ],
  summary: {
    points: [
      '한 테이블에 함께 있는 밸류는 `@Embeddable`과 `@Embedded`로 매핑하고, 칼럼 이름이 다르면 `@AttributeOverrides`로 바꿉니다. JPA가 객체를 만들 수 있도록 기본 생성자는 `protected`로 둡니다.',
      'AttributeConverter는 저장할 때 `convertToDatabaseColumn()`, 읽을 때 `convertToEntityAttribute()`로 밸류와 칼럼 값을 서로 바꿉니다. `autoApply`가 `true`면 같은 타입 프로퍼티에 자동으로 적용됩니다.',
      '밸류 컬렉션은 `@ElementCollection`과 `@CollectionTable`로 별도 테이블에, 콤마로 이은 문자열처럼 칼럼 하나에 담을 때는 컬렉션을 감싼 밸류와 컨버터로 매핑합니다.',
      '`@Entity` 컬렉션의 `clear()`는 select 뒤 엔티티마다 delete를 실행하고, `@Embeddable` 컬렉션은 delete 한 번으로 끝납니다.',
      '컬렉션 두 개를 즉시 로딩하면 카타시안 조인으로 행이 곱으로 늘어나고, 지연 로딩이어도 트랜잭션 안에서는 상태를 바꿀 때 연관을 로딩합니다.',
      '애그리거트에 속한 `@Entity`는 cascade로 함께 저장·삭제하고, 식별자 생성 규칙은 도메인 서비스로 분리합니다.',
    ],
  },
}

export default lesson
