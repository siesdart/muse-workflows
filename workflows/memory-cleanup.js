export const meta = { name: "memory-cleanup", description: "일별 기록 메모리 정리: 분류 조사, 백업 후 운영 로그·낮은 중요도 항목 삭제, 독립 검증과 제한된 수정 루프", phases: ["분류 조사", "종합과 정리", "독립 검증", "보고"] };

const inputs = args ?? {};
const apply = inputs.apply === true;
const focus = typeof inputs.focus === "string" ? inputs.focus : "";

const commonRules = [
  "먼저 ~/workspace/custom-skills/memory_cleanup/SKILL.md를 읽고 따른다. ~/AGENTS.md에 일별 기록 운영 로그 관련 규약이 있으면 함께 따른다.",
  "대상은 ~/memory/*.md 일별 기록뿐이다. MEMORY.md, USER.md, 사람·그룹 페이지, 주제 파일은 건드리지 않는다.",
  "선호(preference), 경계(boundary), 정정(correction) 항목은 어떤 경우에도 지우지 않는다. 원문 인용과 대체 표시는 근거다.",
  "결정이 담긴 기록은 운영 로그처럼 보여도 남긴다. 판단이 갈리면 지우지 말고 미해결로 보고한다.",
  "비밀 정보 값은 보고서에 옮기지 않는다.",
  focus ? "이번 실행의 중점: " + focus : "중점 지정 없이 전체 일별 기록을 본다."
].join("\n");

const classifySchema = {
  type: "object",
  properties: {
    files: { type: "array", items: { type: "string" } },
    totalItems: { type: "number" },
    byType: { type: "array", items: { type: "string" } },
    deleteCandidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          file: { type: "string" },
          item: { type: "string" },
          category: { type: "string" },
          reason: { type: "string" }
        },
        required: ["file", "item", "category", "reason"]
      }
    },
    keptNotes: { type: "array", items: { type: "string" } }
  },
  required: ["files", "totalItems", "byType", "deleteCandidates", "keptNotes"]
};

const reportSchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    before: { type: "string" },
    after: { type: "string" },
    changes: { type: "array", items: { type: "string" } },
    backup: { type: "string" },
    unresolved: { type: "array", items: { type: "string" } }
  },
  required: ["summary", "before", "after", "changes", "backup", "unresolved"]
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

phase("분류 조사");
const classification = await agent(
  "일별 기록 메모리 항목을 읽기 전용으로 분류해줘. 파일을 고치지 마.\n" + commonRules +
  "\n~/memory/*.md 전체에서 최상위 불릿 항목을 세고, 종류·중요도별 개수를 byType에 적어줘. 스킬의 분류 기준대로 지울 후보(운영 로그, 중요도 낮음 사실·사건)를 파일과 항목 첫 부분, 분류, 이유와 함께 deleteCandidates에 전부 적어줘. 결정이 담겨 남기는 운영 로그처럼 보이는 기록은 keptNotes에 이유와 함께 적어줘.",
  { key: "classify", label: "일별 기록 분류", phase: "분류 조사", schema: classifySchema, timeoutMs: 900000 }
);
log("분류 완료: 전체 " + classification.totalItems + "개, 지울 후보 " + classification.deleteCandidates.length + "개");

phase("종합과 정리");
const applyInstruction = apply
  ? "지울 후보를 실제로 지워줘. 지우기 전에 일별 기록 전체를 날짜 붙은 백업 폴더로 복사하고 그 위치를 backup에 적어줘. 항목의 하위 줄까지 함께 지우고, 항목이 남지 않은 추출 섹션 제목은 걷어내줘. 지운 뒤 같은 기준으로 다시 세어 before와 after에 정리 전후 항목 수와 분류별 개수를 적어줘. 판단이 갈리는 후보는 지우지 말고 unresolved에 남겨줘."
  : "읽기 전용 실행이다. 파일을 고치지 말고 분류 결과 보고서만 만들어줘. changes는 비우고 backup은 빈 문자열로 둬. after에는 지우면 몇 개가 남는지 예상치를 적어줘.";

let report = await agent(
  "분류 결과를 종합해줘.\n" + commonRules + "\n" + applyInstruction +
  "\n분류 결과: " + JSON.stringify(classification),
  { key: "synthesize-1", label: apply ? "백업 후 정리 적용" : "분류 보고서", phase: "종합과 정리", schema: reportSchema, timeoutMs: 900000 }
);

phase("독립 검증");
async function verify(attempt) {
  return agent(
    "너는 독립 검증자다. 생산자의 결론을 믿지 말고 일별 기록 원본을 다시 세어 대조해줘. 파일을 고치지 마.\n" + commonRules +
    "\n실행 모드: " + (apply ? "정리 적용" : "읽기 전용") +
    "\n분류 결과: " + JSON.stringify(classification) +
    "\n생산자 보고서: " + JSON.stringify(report) +
    "\n체크리스트를 하나씩 예/아니오로 판정하고 근거를 적어줘: (1) 전체 항목 수와 종류·중요도별 개수가 실제 파일과 맞는가. (2) 선호·경계·정정 항목이 " +
    (apply ? "정리 전후로 같은 개수인가." : "지울 후보에 하나도 들어가지 않았는가.") +
    " (3) 지울 후보마다 파일과 이유가 있고, 결정 기록이 후보에 섞이지 않았는가. (4) " +
    (apply
      ? "백업 폴더가 실제로 있고, 지운 항목이 파일에서 사라졌으며, 남은 항목 수가 보고서와 맞는가."
      : "읽기 전용인데 파일이 바뀌지 않았는가.") +
    " (5) 보고서가 확인한 범위 밖까지 전부 정리됐다고 주장하지 않는가." +
    "\n하나라도 아니오면 passed를 false로 하고, 생산자가 고쳐서 다시 제출할 수 있으면 retryable을 true로 해줘.",
    { key: "verify-" + attempt, label: "독립 검증 " + attempt, phase: "독립 검증", schema: verifySchema, timeoutMs: 900000 }
  );
}

let verdict = await verify(1);
let repairs = 0;
while (!verdict.passed && verdict.retryable && repairs < 2) {
  repairs += 1;
  phase("종합과 정리");
  report = await agent(
    "독립 검증자가 아래 지적을 했다. 지적된 것만 고쳐서 보고서를 다시 제출해줘. 이미 지운 항목을 되돌릴 일이 있으면 백업에서 복원해줘.\n" + commonRules + "\n" + applyInstruction +
    "\n분류 결과: " + JSON.stringify(classification) +
    "\n이전 보고서: " + JSON.stringify(report) +
    "\n검증 지적: " + verdict.feedback +
    "\n막힌 항목: " + JSON.stringify(verdict.blockers) +
    "\n체크 결과: " + JSON.stringify(verdict.checks),
    { key: "repair-" + repairs, label: "검증 지적 수정 " + repairs, phase: "종합과 정리", schema: reportSchema, timeoutMs: 900000 }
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
      message: "메모리 정리(" + (apply ? "정리 적용" : "읽기 전용") + ")가 독립 검증을 통과하지 못했어. 지적: " + verdict.feedback + " 막힌 항목: " + verdict.blockers.join("; ")
    }
  };
}

const lines = [];
lines.push("메모리 정리 완료 (" + (apply ? "정리 적용" : "읽기 전용") + ", 독립 검증 통과, 수정 루프 " + repairs + "회)");
lines.push(report.summary);
lines.push("정리 전: " + report.before);
lines.push("정리 후: " + report.after);
if (report.changes.length) lines.push("바꾼 것:\n- " + report.changes.join("\n- "));
if (report.backup) lines.push("백업: " + report.backup);
if (report.unresolved.length) lines.push("미해결:\n- " + report.unresolved.join("\n- "));
lines.push("검증 근거:\n- " + verdict.checks.map((c) => c.item + ": " + (c.passed ? "통과" : "실패") + " (" + c.evidence + ")").join("\n- "));
return lines.join("\n\n");