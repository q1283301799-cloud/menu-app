// v3.133 治理基线静态测试：规范、文档、审计脚本与回归清单必须可执行且齐全。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const results = [];
const ok = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(detail).slice(0, 240) : ''));
};
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const required = [
  'AI_DEVELOPMENT_RULES.md',
  'docs/ARCHITECTURE.md',
  'docs/API-CONTRACTS.md',
  'docs/DATABASE-SCHEMA.md',
  'docs/REGRESSION-CHECKLIST.md',
  'docs/CODE_AUDIT-v3.133.md',
  'scripts/code_audit.py'
];
for (const rel of required) {
  const p = path.join(root, rel);
  ok('required file exists: ' + rel, fs.existsSync(p) && fs.statSync(p).size > 1200, fs.existsSync(p) ? fs.statSync(p).size + ' bytes' : 'missing');
}

const rules = read('AI_DEVELOPMENT_RULES.md');
ok('AI rules cover data safety / test / release / rollback',
  ['数据不丢', '回归测试', 'SHA-256', '回滚方式', '修改前后差异'].every(k => rules.includes(k)));
ok('AI rules keep explicit forbidden features',
  ['回收站', '菜谱版本历史', '两级标签', '菜谱探索'].every(k => rules.includes(k)));
ok('AI rules require original v3.113 APK certificate and forbid regenerating',
  rules.includes('12844687c25f99a1822d46dac2282b60e248be693490985a4fdda50f6126c384') && rules.includes('禁止自动生成新证书'));
ok('AI rules require honest true-device reporting',
  rules.includes('真机未验收') && rules.includes('不得把无头模拟测试说成真机验收'));

const arch = read('docs/ARCHITECTURE.md');
ok('architecture records actual modules and boundary rules',
  ['menu-modules.js', 'kitchen-v4.js', 'MainActivity.java', 'desktop/main.js', '不应负责', '渐进目标结构'].every(k => arch.includes(k)));
const api = read('docs/API-CONTRACTS.md');
ok('API contracts record dedicated wall picker and conflict note',
  api.includes('pickWallImages') && api.includes('REQ_WALL_IMAGE = 1021') && api.includes('REQ_TORRENT'));
const schema = read('docs/DATABASE-SCHEMA.md');
ok('database schema records v6 state and media deletion rule',
  schema.includes('menu-app-v6') && schema.includes('wallImages') && schema.includes('删除记录不自动删磁盘文件'));
const checklist = read('docs/REGRESSION-CHECKLIST.md');
const checklistItems = ['菜品新增、编辑、删除', '菜品标签', '步骤配图上传', '成果墙上传单张', '成果墙上传多张', '日记添加照片', '备忘录保存', '图片删除后文件处理', '视频播放', '数据备份和恢复', '更换手机后的数据恢复', '应用升级后旧数据兼容'];
ok('permanent regression checklist covers 12 core flows', checklistItems.every(k => checklist.includes(k)));
ok('regression checklist keeps 10 Android real-device items',
  checklist.includes('真机验收清单') && ['系统相册与文件管理器', '重启应用后成果墙图片仍保留', '步骤配图上传仍正常'].every(k => checklist.includes(k)));

const audit = read('scripts/code_audit.py');
ok('audit script guards forbidden features and docs/tests',
  audit.includes('FORBIDDEN_CODE_PATTERNS') && audit.includes('REQUIRED_DOCS') && audit.includes('REQUIRED_TESTS') && audit.includes('EMPTY_CATCH_BUDGET'));
ok('audit script has line budgets for oversized files',
  ['index.html', 'MainActivity.java', 'menu-modules.js', 'kitchen-v4.js', 'desktop/main.js'].every(k => audit.includes(k)));

const py = process.env.PYTHON_EXE || (process.platform === 'win32' ? 'python' : 'python3');
const r = spawnSync(py, ['scripts/code_audit.py', '--check'], { cwd: root, encoding: 'utf8' });
ok('code audit --check passes', r.status === 0 && /PASS code audit/.test(r.stdout || ''), (r.stdout || '') + (r.stderr || ''));
const report = read('docs/CODE_AUDIT-v3.133.md');
ok('audit report contains inventory, bridge migration list and staged plan',
  report.includes('代码体检报告') && report.includes('平台桥与存储耦合点') && report.includes('Stage 2') && report.includes('已移除功能防回归'));

const failed = results.filter(x => !x.pass);
console.log(JSON.stringify({ suite: 'governance-3133-test.mjs', total: results.length, passed: results.length - failed.length, failed: failed.map(x => x.name) }, null, 2));
process.exit(failed.length ? 1 : 0);