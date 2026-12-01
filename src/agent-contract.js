// formatForSlack이 2800자에서 한 번 더 자르므로 확인 ID 줄이 들어갈 자리를 남긴다.
const MAX_BODY_LENGTH = 2700;

const ENVIRONMENT_LABELS = {
  dev: '개발',
  prod: '운영',
  mixed: '개발·운영',
  local: '로컬 코드',
  none: '해당 없음',
};

export function inferEnvironment(text) {
  const hasProd = /(?:\bprod\b|\bprd\b|운영)/i.test(text);
  const hasDev = /(?:\bdev\b|데브|개발(?:\s*(?:서버|DB|디비|데이터베이스))?)/i.test(text);
  if (hasProd && hasDev) return 'mixed';
  if (hasProd) return 'prod';
  if (hasDev) return 'dev';
  return 'none';
}

// 환경을 적지 않은 요청('none')은 봇 설정의 기본 환경으로 보낸다. 운영 쓰기 제한은 prod-access가 그대로 막는다.
export function resolveRequestEnvironment(text, defaultEnvironment = 'dev') {
  const inferred = inferEnvironment(text);
  if (inferred !== 'none') {
    return { environment: inferred, defaulted: false };
  }
  return { environment: defaultEnvironment === 'prod' ? 'prod' : 'dev', defaulted: true };
}

export function parseAgentResult(value) {
  const parsed = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || typeof parsed.summary !== 'string') {
    throw new Error('invalid agent result');
  }
  return {
    status: parsed.status ?? 'completed',
    environment: parsed.environment ?? 'none',
    summary: parsed.summary.trim(),
    facts: Array.isArray(parsed.facts) ? parsed.facts : [],
    explanation: typeof parsed.explanation === 'string' ? parsed.explanation.trim() : '',
    actions: Array.isArray(parsed.actions) ? parsed.actions.filter(Boolean) : [],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings.filter(Boolean) : [],
  };
}

export function renderAgentResult(result, requestId) {
  // 결론을 맨 위에 두고, 사실은 굵은 라벨로 한 줄씩 보여준다. 환경은 맨 아래 확인 ID 옆에 둔다.
  const lines = [];
  if (result.status === 'failed') {
    lines.push('*처리하지 못했어요*');
  } else if (result.status === 'needs_input') {
    lines.push('*확인이 더 필요해요*');
  }
  lines.push(result.summary);

  const facts = result.facts
    .filter((fact) => fact && fact.label && fact.value)
    .slice(0, 8);
  if (facts.length > 0) {
    lines.push('');
    for (const fact of facts) {
      lines.push(`• *${fact.label}*  ${fact.value}`);
    }
  }

  if (result.explanation) {
    lines.push('', result.explanation);
  }
  if (result.actions.length > 0) {
    lines.push('', result.status === 'needs_input' ? '*필요한 정보*' : '*다음 할 일*');
    lines.push(...result.actions.slice(0, 5).map((action) => `• ${action}`));
  }
  if (result.warnings.length > 0) {
    lines.push('', ...result.warnings.slice(0, 3).map((warning) => `_참고: ${warning}_`));
  }

  // 본문이 길어도 확인 ID는 남긴다.
  let body = lines.join('\n');
  if (body.length > MAX_BODY_LENGTH) {
    body = `${body.slice(0, MAX_BODY_LENGTH)}\n...`;
  }
  const environment = result.environment !== 'none'
    ? `${ENVIRONMENT_LABELS[result.environment] ?? result.environment} · `
    : '';
  return `${body}\n\n_${environment}확인 ID: ${requestId}_`;
}
