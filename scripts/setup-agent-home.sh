#!/usr/bin/env bash
# 봇 에이전트 전용 HOME을 만든다.
# 실제 HOME의 항목을 모두 심볼릭 링크로 걸고, agy MCP 설정(~/.gemini/config/mcp_config.json)만 빈 설정으로 바꾼다.
# 로그인 정보·SSH 키·gh 인증은 링크로 그대로 쓴다. 다시 실행하면 새로 생긴 항목까지 맞춘다.
# 사용: scripts/setup-agent-home.sh [대상 경로, 기본 ~/.mody-bot-home] 후 .env에 AGENT_HOME=<대상 경로>
set -euo pipefail
shopt -s nullglob dotglob

REAL_HOME="${REAL_HOME:-$HOME}"
TARGET="${1:-$REAL_HOME/.mody-bot-home}"
TARGET_NAME="$(basename "$TARGET")"

link_children() {
  local source_dir="$1" target_dir="$2" skip="$3"
  mkdir -p "$target_dir"
  for entry in "$source_dir"/*; do
    local name
    name="$(basename "$entry")"
    [[ "$name" == "$skip" || "$name" == "$TARGET_NAME" ]] && continue
    ln -sfn "$entry" "$target_dir/$name"
  done
}

link_children "$REAL_HOME" "$TARGET" ".gemini"
link_children "$REAL_HOME/.gemini" "$TARGET/.gemini" "config"
link_children "$REAL_HOME/.gemini/config" "$TARGET/.gemini/config" "mcp_config.json"
printf '{"mcpServers":{}}\n' > "$TARGET/.gemini/config/mcp_config.json"

echo "agent home ready: $TARGET"
