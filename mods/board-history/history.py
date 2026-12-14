"""Read-only request/final-answer history from local agent session logs."""
import argparse
from collections import deque
from contextlib import closing
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile

SESSION_LIMIT = 20
TEXT_LIMIT = 12_000


def text_content(content):
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ''
    return '\n'.join(x.get('text', '') for x in content if isinstance(x, dict) and x.get('type') in ('text', 'input_text', 'output_text'))


def user_text(value):
    value = re.sub(r'<environment_context>.*?</environment_context>', '', value, flags=re.S).strip()
    if value.startswith(('# AGENTS.md', '<INSTRUCTIONS>', '<turn_aborted>', '<system-reminder>', '<local-command', '<command-name>', '<task-notification>', 'This session is being continued from a previous conversation', 'The user requests a quick end-of-turn recap')):
        return ''
    return value


def stamp(value):
    if isinstance(value, (float, int)):
        return value / 1000 if value > 10**11 else value
    try:
        return datetime.fromisoformat(str(value).replace('Z', '+00:00')).timestamp()
    except (ValueError, TypeError):
        return 0


def parse_records(records, kind, session):
    tasks, current = deque(maxlen=200), None
    for index, item in enumerate(records):
        timestamp = item.get('timestamp')
        request = result = ''
        if kind == 'Codex':
            if item.get('type') == 'event_msg' and (item.get('payload') or {}).get('type') == 'task_complete':
                final = (item.get('payload') or {}).get('last_agent_message')
                if current is not None and isinstance(final, str) and final.strip():
                    current['result'] = final[:TEXT_LIMIT]
                continue
            if item.get('type') != 'response_item':
                continue
            message = item.get('payload') or {}
            if message.get('type') != 'message':
                continue
            if message.get('role') == 'user':
                request = user_text(text_content(message.get('content')))
            elif message.get('role') == 'assistant' and message.get('phase') in ('final_answer', 'final'):
                result = text_content(message.get('content'))
        else:
            if item.get('isMeta') or item.get('isSidechain'):
                continue
            message = item.get('message') or {}
            if not isinstance(message, dict):
                continue
            if item.get('type') == 'user':
                request = user_text(text_content(message.get('content')))
            elif item.get('type') == 'assistant' and message.get('stop_reason') == 'end_turn':
                result = text_content(message.get('content'))
        if request:
            current = {'id': f'{kind}:{session}:{item.get("uuid") or timestamp or index}', 'kind': kind,
                       'session': session, 'request': request[:TEXT_LIMIT], 'result': '', 'updated': stamp(timestamp)}
            tasks.append(current)
        if result and current is not None:
            current['result'] = result[:TEXT_LIMIT]
    return list(tasks)


def read_records(path, max_bytes=None):
    size = Path(path).stat().st_size
    truncated = max_bytes is not None and size > max_bytes

    def rows():
        with Path(path).open('rb') as stream:
            if truncated:
                stream.seek(size - max_bytes)
                stream.readline()
            while True:
                line = stream.readline(1_000_001)
                if not line:
                    break
                if len(line) > 1_000_000:
                    # Skip oversized tool/image payloads without retaining them.
                    while line and not line.endswith(b"\n"):
                        line = stream.readline(1_000_001)
                    continue
                try:
                    item = json.loads(line)
                    if isinstance(item, dict):
                        yield item
                except (ValueError, UnicodeError):
                    continue  # The writer's latest record may be incomplete.
    return rows(), truncated


def same_path(a, b):
    return os.path.normcase(os.path.abspath(a)) == os.path.normcase(os.path.abspath(b))


def session_tasks(path, kind, sid, cwd, cache_dir):
    stat = path.stat()
    fingerprint = [stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns]
    cache_key = hashlib.sha256(f'{kind}\0{sid}\0{path}\0{cwd}'.encode()).hexdigest()
    cache_file = cache_dir / (cache_key + '.json')
    try:
        cached = json.loads(cache_file.read_text(encoding='utf-8'))
        tasks = cached.get('tasks')
        if cached.get('fingerprint') == fingerprint and isinstance(tasks, list) and len(tasks) <= 200 and all(
            isinstance(t, dict) and isinstance(t.get('request'), str) and isinstance(t.get('result'), str)
            and t.get('session') == sid and t.get('kind') == kind for t in tasks
        ):
            return tasks
    except (OSError, ValueError, AttributeError):
        pass
    records, _ = read_records(path)
    if kind == 'Claude':
        records = (r for r in records if r.get('cwd') and same_path(r['cwd'], cwd))
    tasks = parse_records(records, kind, sid)
    temporary = None
    try:
        cache_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=cache_dir, delete=False) as stream:
            temporary = Path(stream.name)
            json.dump({'fingerprint': fingerprint, 'tasks': tasks}, stream, ensure_ascii=False)
        os.replace(temporary, cache_file)
    except OSError:
        pass  # Cache failures must not hide readable source history.
    finally:
        if temporary is not None:
            try: temporary.unlink(missing_ok=True)
            except OSError: pass
    return tasks


def collect(home, cwd, limit=50):
    home = Path(home)
    tasks, errors, partial = [], [], False
    sources = []
    cache_dir = home / ".cache/herdr-agent-board/history-v1"
    db_path = home/'.codex/state_5.sqlite'
    if db_path.is_file():
        try:
            with closing(sqlite3.connect(db_path.as_uri() + '?mode=ro', uri=True, timeout=3)) as db:
                rows = db.execute('SELECT id, rollout_path, updated_at FROM threads WHERE cwd = ? AND agent_role IS NULL ORDER BY updated_at DESC LIMIT ?', (cwd, SESSION_LIMIT + 1)).fetchall()
            partial |= len(rows) > SESSION_LIMIT
            sources.extend(('Codex', sid, Path(path), updated) for sid, path, updated in rows[:SESSION_LIMIT] if path)
        except (sqlite3.Error, OSError) as exc:
            errors.append('Codex: ' + str(exc))
    # Claude project folders are its encoded absolute cwd. Also check cwd in
    # records so an encoding collision cannot expose another project's tasks.
    project = home/'.claude/projects'/re.sub(r'[^a-zA-Z0-9]', '-', cwd)
    try:
        files = sorted(project.glob('*.jsonl'), key=lambda p: p.stat().st_mtime, reverse=True)
        partial |= len(files) > SESSION_LIMIT
        sources.extend(('Claude', p.stem, p, p.stat().st_mtime) for p in files[:SESSION_LIMIT])
    except OSError as exc:
        errors.append('Claude: ' + str(exc))
    for kind, sid, path, updated in sources:
        try:
            parsed = session_tasks(path, kind, sid, cwd, cache_dir)
            partial |= len(parsed) >= 200
            for index, task in enumerate(parsed):
                task['updated'] = task['updated'] or stamp(updated) + index / 1000
            tasks.extend(parsed)
        except (OSError, ValueError) as exc:
            errors.append(kind + ': ' + str(exc))
    tasks.sort(key=lambda t: t['updated'], reverse=True)
    return {'tasks': tasks[:limit], 'more': partial or len(tasks) > limit, 'errors': errors}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cwd', required=True)
    parser.add_argument('--limit', type=int, default=50)
    args = parser.parse_args()
    print(json.dumps(collect(Path.home(), args.cwd, max(1, min(args.limit, 200))), ensure_ascii=False))
