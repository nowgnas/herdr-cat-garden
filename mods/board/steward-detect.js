// steward(집사) 보기를 보여 줄지: steward 스킬 파일이 있고 `steward version`이 성공할 때만.
import { exec, home, readTextFile } from "herdr";

export const SKILL_PATHS = [".claude/skills/cos/SKILL.md", ".claude/skills/steward/SKILL.md"];
export const DETECT_MS = 300000;

let available = false;
export const stewardAvailable = () => available;

export async function detectSteward() {
  let skill = false;
  for (const p of SKILL_PATHS) {
    try { if ((await readTextFile(`${home()}/${p}`)) != null) { skill = true; break; } } catch (_) { /* 없음으로 봅니다 */ }
  }
  if (!skill) return (available = false);
  try { available = (await exec("steward", ["version"], { timeout: 5000 })).code === 0; } catch (_) { available = false; }
  return available;
}
