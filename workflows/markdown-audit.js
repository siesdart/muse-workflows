export const meta = { name: "markdown-audit", description: "관리 중인 마크다운 전수조사: 영역별 생산자 조사, 단일 생산자 수정, 독립 검증자 대조와 제한된 수정 루프", phases: ["범위 열거", "영역별 조사", "종합과 수정", "독립 검증", "보고"] };

const inputs = args ?? {};
const apply = inputs.apply === true;
const focus = typeof inputs.focus === "string" ? inputs.focus : "";

const commonRules = [
  "먼저 ~/workspace/custom-skills/markdown_audit/SKILL.md를 읽고 따른다. ~/AGENTS.md에 파일 배치·단일 원본 규약이 있으면 함께 따른다.",
  "일별 역사 기록 ~/memory/*.md는 원칙적으로 고치지 않는다. 오해될 항목은 정정 메모 후보로만 보고한다.",
  "시스템 문서 ~/docs/, 시스템 프롬프트, dreams, 자산, 자기개선 노트는 조사 범위에서 제외하고 제외 사실을 보고한다.",
  "정기 작업 지시는 투영 파일을 직접 고치지 않는다. 수정이 필요하면 cron 도구로 읽고 고친다. 피드 프롬프트도 전용 도구로 다룬다.",
  "삭제는 영구 삭제가 아니라 복구 가능한 휴지통 이동만 허용한다. 비밀 정보 값은 보고서에 옮기지 않는다.",
  focus ? "이번 실행의 중점: " + focus : "중점 지정 없이 전체 범위를 본다."
].join("\n");

const scopeSchema = {
  type: "object",
  properties: {
    targets: { type: "array", items: { type: "string" } },
    excluded: { type: "array", items: { type: "string" } },
    notes: { type: "string" }
  },
  required: ["targets", "excluded", "notes"]
};

const findingSchema = {
  type: "object",
  properties: {
    area: { type: "string" },
    checked: { type: "array", items: { type: "string" } },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          file: { type: "string" },
          issue: { type: "string" },
          evidence: { type: "string" },
          proposedFix: { type: "string" },
          severity: { type: "string" }
        },
        required: ["file", "issue", "evidence", "proposedFix", "severity"]
      }
    },
    keptOverlaps: { type: "array", items: { type: "string" } }
  },
  required: ["area", "checked", "findings", "keptOverlaps"]
};

const reportSchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    findings: { type: "array", items: { type: "string" } },
    changes: { type: "array", items: { type: "string" } },
    kept: { type: "array", items: { type: "string" } },
    unresolved: { type: "array", items: { type: "string" } }
  },
  required: ["summary", "findings", "changes", "kept", "unresolved"]
};

const verifySchema = {
  type: "object",
  properties: {
    passed: { type: "boolean" },
    retryable: { type: "boolean" },
    feedback: { type: "string" },
    blockers: { type: "array", items: { type: "string" } },
    checks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          item: { type: "string" },
          passed: { type: "boolean" },
          evidence: { type: "string" }
        },
        required: ["item", "passed", "evidence"]
      }
    }
  },
  required: ["passed", "retryable", "feedback", "blockers", "checks"]
};

phase("범위 열거");
const scope = await agent(
  "마크다운 전수조사의 조사 범위를 열거해줘. 아직 아무것도 고치지 마.\n" + commonRules +
  "\n루트 관리 파일, ~/workspace/goals/*/GOAL.md, 정기 작업 지시와 투영 파일, 커스텀 스킬 파일과 skill.yaml, 피드 프롬프트, 선제 메시지 선호 파일, 숨은 작업 폴더의 부산물 후보까지 대상 목록으로 적어줘. 정기 작업은 cron 목록으로 실제 지시를 확인할 수 있게 작업 id도 포함해줘.",
  { key: "scope", label: "조사 범위 열거", phase: "범위 열거", schema: scopeSchema, timeoutMs: 600000 }
);
log("범위 열거 완료: 대상 " + scope.targets.length + "건, 제외 " + scope.excluded.length + "건");

phase("영역별 조사");
const areas = [
  { key: "root", label: "루트 관리 파일", detail: "AGENTS.md, SOUL.md, IDENTITY.md, USER.md, MEMORY.md, TOOLS.md와 선제 메시지 선호 파일. 역할에 맞지 않는 내용, 낡은 내용, 본문 중복을 찾는다." },
  { key: "goals-crons", label: "목표와 정기 작업 지시", detail: "~/workspace/goals/*/GOAL.md와 정기 작업 지시 본문. 지시 안에 본문으로 박힌 규칙·사실, 옛 시간·삭제된 코너 표기, 목표 설명과 실제 지시의 어긋남을 찾는다." },
  { key: "skills-feed", label: "스킬과 피드", detail: "~/workspace/custom-skills/ 아래 SKILL.md와 skill.yaml, trigger-evals.md, 피드 프롬프트. 설명과 본문의 어긋남, 규칙 본문 중복, 낡은 트리거를 찾는다." },
  { key: "byproducts", label: "부산물과 잔여물", detail: "숨은 작업 폴더의 스냅샷, 삭제된 목표·코너의 잔여 폴더와 데이터 파일, 더 이상 쓰지 않는 파일. 지우기 전 복구 가능 여부를 근거에 적는다." }
];

const areaResults = await parallel(areas.map((area) => () => agent(
  "마크다운 전수조사의 한 영역을 읽기 전용으로 조사해줘. 파일을 고치지 마.\n" + commonRules +
  "\n영역: " + area.label + "\n범위: " + area.detail +
  "\n전체 범위 열거 결과: " + JSON.stringify(scope) +
  "\n찾을 내용은 한 표기로만 검색하지 말고 핵심 표현, 고유 명칭, 옛 시간 표기, 삭제된 파일 이름, 일반 사실의 값 자체까지 변형으로 검색해줘. 검색 결과는 본문 중복, 포인터, 역사 기록, 역할이 달라 겹치는 것이 정상인 경우로 나눠줘. 발견마다 파일, 문제, 근거(검색 결과나 인용 위치), 제안 수정, 심각도를 적어줘. 문제가 없으면 findings를 비우고 checked에 실제로 확인한 것을 적어줘.",
  { key: "audit-" + area.key, label: area.label + " 조사", phase: "영역별 조사", schema: findingSchema, timeoutMs: 900000 }
)), { concurrency: 4 });

const audits = areaResults.filter((r) => r !== null);
if (audits.length < areas.length) {
  log("일부 영역 조사가 실패해 " + audits.length + "/" + areas.length + "개 영역만으로 진행한다");
}

phase("종합과 수정");
const applyInstruction = apply
  ? "발견을 종합한 뒤 안전한 수정까지 실제로 적용해줘. 중복은 원본 한 곳에만 본문을 남기고 나머지는 포인터로 바꾸고, 낡은 내용은 최신 기준으로 동기화해줘. 부산물은 복구 가능한 휴지통으로만 옮겨줘. 판단이 갈리거나 사용자 결정이 필요한 항목은 고치지 말고 unresolved에 남겨줘."
  : "읽기 전용 실행이다. 파일을 고치지 말고 발견을 종합한 보고서만 만들어줘. changes는 비워둬.";

let report = await agent(
  "영역별 조사 결과를 종합해줘.\n" + commonRules + "\n" + applyInstruction +
  "\n범위: " + JSON.stringify(scope) +
  "\n영역별 결과: " + JSON.stringify(audits) +
  "\n같은 발견이 여러 영역에서 겹치면 하나로 합치고, 역할이 달라 남기는 겹침은 kept에 이유와 함께 적어줘.",
  { key: "synthesize-1", label: apply ? "종합과 수정 적용" : "종합 보고서", phase: "종합과 수정", schema: reportSchema, timeoutMs: 900000 }
);

phase("독립 검증");
async function verify(attempt) {
  return agent(
    "너는 독립 검증자다. 생산자의 결론을 믿지 말고 원본 파일과 아래 기준으로 결과물을 다시 대조해줘. 파일을 고치지 마.\n" + commonRules +
    "\n실행 모드: " + (apply ? "수정 적용" : "읽기 전용") +
    "\n범위: " + JSON.stringify(scope) +
    "\n영역별 조사: " + JSON.stringify(audits) +
    "\n생산자 보고서: " + JSON.stringify(report) +
    "\n체크리스트를 하나씩 예/아니오로 판정하고 근거를 적어줘: (1) 조사 범위에 루트 파일, 목표 파일, 정기 작업 지시, 스킬, 피드 프롬프트, 선제 선호, 부산물이 모두 들어갔는가. (2) 제외한 것과 그 이유가 보고됐는가. (3) 발견마다 파일과 근거가 있는가. (4) " +
    (apply
      ? "적용한 수정이 실제로 파일에 반영됐고, 같은 검색을 다시 돌렸을 때 남은 것이 포인터와 역사 기록뿐인가. 삭제가 복구 가능한 방식이었는가."
      : "읽기 전용인데 파일이 바뀌지 않았는가.") +
    " (5) 남긴 겹침마다 이유가 있는가. (6) 보고서가 확인한 범위 밖까지 전부 정리됐다고 주장하지 않는가." +
    "\n하나라도 아니오면 passed를 false로 하고, 생산자가 고쳐서 다시 제출할 수 있으면 retryable을 true로 해줘.",
    { key: "verify-" + attempt, label: "독립 검증 " + attempt, phase: "독립 검증", schema: verifySchema, timeoutMs: 900000 }
  );
}

let verdict = await verify(1);
let repairs = 0;
while (!verdict.passed && verdict.retryable && repairs < 2) {
  repairs += 1;
  phase("종합과 수정");
  report = await agent(
    "독립 검증자가 아래 지적을 했다. 지적된 것만 고쳐서 보고서를 다시 제출해줘.\n" + commonRules + "\n" + applyInstruction +
    "\n이전 보고서: " + JSON.stringify(report) +
    "\n검증 지적: " + verdict.feedback +
    "\n막힌 항목: " + JSON.stringify(verdict.blockers) +
    "\n체크 결과: " + JSON.stringify(verdict.checks),
    { key: "repair-" + repairs, label: "검증 지적 수정 " + repairs, phase: "종합과 수정", schema: reportSchema, timeoutMs: 900000 }
  );
  phase("독립 검증");
  verdict = await verify(repairs + 1);
}

phase("보고");
if (!verdict.passed) {
  return {
    __hatchWorkflowControl: "blocked",
    result: {
      blocked_reason: "독립 검증을 통과하지 못함",
      message: "마크다운 전수조사(" + (apply ? "수정 적용" : "읽기 전용") + ")가 독립 검증을 통과하지 못했어. 지적: " + verdict.feedback + " 막힌 항목: " + verdict.blockers.join("; ")
    }
  };
}

const lines = [];
lines.push("마크다운 전수조사 완료 (" + (apply ? "수정 적용" : "읽기 전용") + ", 독립 검증 통과, 수정 루프 " + repairs + "회)");
lines.push(report.summary);
if (report.findings.length) lines.push("발견:\n- " + report.findings.join("\n- "));
if (report.changes.length) lines.push("바꾼 것:\n- " + report.changes.join("\n- "));
if (report.kept.length) lines.push("남긴 것과 이유:\n- " + report.kept.join("\n- "));
if (report.unresolved.length) lines.push("미해결:\n- " + report.unresolved.join("\n- "));
lines.push("검증 근거:\n- " + verdict.checks.map((c) => c.item + ": " + (c.passed ? "통과" : "실패") + " (" + c.evidence + ")").join("\n- "));
return lines.join("\n\n");