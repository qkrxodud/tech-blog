// 인프라 흐름 학습 앱(flow 저장소, React+Vite)을 빌드해 learn/infra/app/에 넣는다.
// 앱은 해시 라우팅이라 상대 경로(--base=./)로 빌드하면 블로그 하위 주소에서도 그대로 돈다.
// flow 저장소의 설정은 건드리지 않고 빌드 옵션만 준다. 레슨을 고친 뒤 이 스크립트를 다시 돌린다.
// 레슨 목록(id·카테고리·순서·제목)은 learn/infra/lessons.json에 따로 적는다. build.js가 이것으로
// "인프라 흐름 공부" 글의 절과 앱 레슨을 짝지어 서로 오가는 링크를 단다.
//   node scripts/sync-flow.js            (flow 위치: ../../flow, 바꾸려면 FLOW_DIR)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const FLOW = path.resolve(process.env.FLOW_DIR || path.join(ROOT, '..', '..', 'flow'));
const DEST = path.join(ROOT, 'learn', 'infra');

(async () => {
  if (!fs.existsSync(path.join(FLOW, 'package.json'))) {
    console.error(`flow 저장소를 찾지 못함: ${FLOW}`);
    process.exit(1);
  }

  const run = cmd => execSync(cmd, { cwd: FLOW, stdio: 'inherit' });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-dist-'));
  run('npm run validate');
  run('npx tsc -b');
  run(`npx vite build --base=./ --outDir "${out}" --emptyOutDir`);

  fs.rmSync(path.join(DEST, 'app'), { recursive: true, force: true });
  fs.mkdirSync(DEST, { recursive: true });
  fs.cpSync(out, path.join(DEST, 'app'), { recursive: true });
  fs.rmSync(out, { recursive: true, force: true });

  // 레슨 파일은 타입만 import 하므로 Node가 바로 불러올 수 있다(flow의 validate와 같은 방식).
  const lessonsDir = path.join(FLOW, 'src', 'lessons');
  const lessons = [];
  for (const d of fs.readdirSync(lessonsDir, { withFileTypes: true }).filter(d => d.isDirectory())) {
    for (const f of fs.readdirSync(path.join(lessonsDir, d.name)).filter(f => f.endsWith('.ts')).sort()) {
      const { id, category, order, title } = (await import(pathToFileURL(path.join(lessonsDir, d.name, f)).href)).default;
      lessons.push({ id, category, order, title });
    }
  }
  fs.writeFileSync(path.join(DEST, 'lessons.json'), JSON.stringify(lessons, null, 1) + '\n');

  const commit = execSync('git rev-parse --short HEAD', { cwd: FLOW }).toString().trim();
  const dirty = execSync('git status --porcelain', { cwd: FLOW }).toString().trim() ? ' (커밋 안 된 변경 포함)' : '';
  console.log(`learn/infra/app/ ← flow ${commit}${dirty}, 레슨 ${lessons.length}개`);
})();
