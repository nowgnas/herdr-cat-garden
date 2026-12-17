// 상태의 최초 스냅샷은 기준점이며, 이후 새로 완료된 작업에만 알림을 보냅니다.
export function completionChanges(previous, agents) {
  const next = new Map(), completed = [], blocked = [];
  for (const agent of agents) {
    const prior = previous?.get(agent.address);
    next.set(agent.address, { status: agent.status, since: agent.since });
    if (!prior) continue;
    // 사용자가 완료된 세션을 보면 done → idle로 바뀌지만 실제 상태 시각은 그대로입니다.
    const newState = agent.since == null || prior.since == null || agent.since !== prior.since;
    if (newState && prior.status !== 'blocked' && agent.status === 'blocked') blocked.push(agent);
    if (newState && ((prior.status === 'working' && (agent.status === 'idle' || agent.status === 'done')) ||
        (prior.status === 'blocked' && agent.status === 'done'))) completed.push(agent);
  }
  return { next, completed, blocked };
}
