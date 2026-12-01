import test from 'node:test';
import assert from 'node:assert/strict';
import { inferEnvironment, parseAgentResult, renderAgentResult, resolveRequestEnvironment } from '../src/agent-contract.js';

test('infers explicitly requested environments', () => {
  assert.equal(inferEnvironment('운영 DB와 dev DB 비교해줘'), 'mixed');
  assert.equal(inferEnvironment('prod 회원 상태 확인'), 'prod');
  assert.equal(inferEnvironment('개발 서버 확인'), 'dev');
  assert.equal(inferEnvironment('이 코드 어디서 써?'), 'none');
});

test('renders a consistent Slack response', () => {
  const result = parseAgentResult(JSON.stringify({
    status: 'completed',
    environment: 'prod',
    summary: '회원 상태는 정상입니다.',
    facts: [{ label: '회원', value: '1234' }],
    explanation: '활성 상태로 확인됐습니다.',
    actions: [],
    warnings: [],
  }));

  const rendered = renderAgentResult(result, 'MODY-20260920-0001');
  assert.ok(rendered.startsWith('회원 상태는 정상입니다.'));
  assert.match(rendered, /• \*회원\*  1234/);
  assert.match(rendered, /_운영 · 확인 ID: MODY-20260920-0001_$/);
});

test('keeps the request id when a long result is cut', () => {
  const longValue = 'a'.repeat(5000);
  const raw = JSON.stringify({ status: 'completed', environment: 'prod', summary: '추출했습니다.', explanation: longValue });
  assert.ok(raw.length > 2800);

  const rendered = renderAgentResult(parseAgentResult(raw), 'MODY-20261020-0001');
  assert.ok(rendered.length < 3000);
  assert.match(rendered, /\n\.\.\.\n\n_운영 · 확인 ID: MODY-20261020-0001_$/);
});

test('환경을 적지 않은 요청은 기본 환경으로 보낸다', () => {
  assert.deepEqual(resolveRequestEnvironment('신규 가입자 정리해줘', 'prod'), { environment: 'prod', defaulted: true });
  assert.deepEqual(resolveRequestEnvironment('신규 가입자 정리해줘'), { environment: 'dev', defaulted: true });
  assert.deepEqual(resolveRequestEnvironment('dev 회원 수 알려줘', 'prod'), { environment: 'dev', defaulted: false });
  assert.deepEqual(resolveRequestEnvironment('운영 회원 수 알려줘', 'dev'), { environment: 'prod', defaulted: false });
});
