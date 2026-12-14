import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'mods/board-history/history.py'

class HistoryTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('board_history', SCRIPT)
        self.m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.m)

    def test_codex_requests_pair_only_with_final_answers(self):
        def msg(role, text, phase=None):
            return {'type':'response_item', 'timestamp':'2026-12-14T01:00:00Z', 'payload':{
                'type':'message','role':role,'phase':phase,'content':[{'type':'input_text' if role=='user' else 'output_text','text':text}]}}
        tasks = self.m.parse_records([
            msg('user', '# AGENTS.md instructions\nsecret setup'),
            msg('user', '<environment_context>setup</environment_context>'),
            msg('user', 'fix clipboard'), msg('assistant', 'working', 'commentary'),
            msg('assistant', 'connected copy and paste', 'final_answer'),
            msg('user', 'add history'),
        ], 'Codex', 'session')
        self.assertEqual([x['request'] for x in tasks], ['fix clipboard', 'add history'])
        self.assertEqual(tasks[0]['result'], 'connected copy and paste')
        self.assertEqual(tasks[1]['result'], '')

    def test_claude_tool_results_and_intermediate_text_are_not_final(self):
        rows = [
            {'type':'user','message':{'content':'show history'}},
            {'type':'assistant','message':{'content':[{'type':'text','text':'checking'}], 'stop_reason':'tool_use'}},
            {'type':'user','message':{'content':[{'type':'tool_result','content':'private output'}]}},
            {'type':'assistant','message':{'content':[{'type':'text','text':'history added'}], 'stop_reason':'end_turn'}},
        ]
        tasks = self.m.parse_records(rows, 'Claude', 'c1')
        self.assertEqual(len(tasks), 1)
        self.assertEqual(tasks[0]['result'], 'history added')

    def test_collect_filters_exact_cwd_and_survives_partial_log(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp); (home/'.codex').mkdir()
            log = home/'events.jsonl'
            log.write_text(json.dumps({'type':'response_item','payload':{'type':'message','role':'user','content':[{'type':'input_text','text':'wanted'}]}})+'\n'+json.dumps({'type':'response_item','payload':{'type':'function_call_output','output':'x'*2_100_000}})+'\n{broken')
            db = sqlite3.connect(home/'.codex/state_5.sqlite')
            db.execute('CREATE TABLE threads (id TEXT, cwd TEXT, rollout_path TEXT, updated_at INTEGER, agent_role TEXT)')
            db.executemany('INSERT INTO threads VALUES (?,?,?,?,?)', [('s1','/repo',str(log),2,None),('s2','/repo-other',str(log),3,None),('sub','/repo',str(log),4,'worker')])
            db.commit(); db.close()
            data = self.m.collect(home, '/repo')
            self.assertEqual([x['session'] for x in data['tasks']], ['s1'])
            self.assertEqual(data['errors'], [])

    def test_unchanged_logs_are_cached_and_append_invalidates_cache(self):
        from unittest import mock
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp); (home/'.codex').mkdir()
            log = home/'events.jsonl'
            record = lambda text: json.dumps({'type':'response_item','payload':{'type':'message','role':'user','content':[{'type':'input_text','text':text}]}})+'\n'
            log.write_text(record('first'))
            db = sqlite3.connect(home/'.codex/state_5.sqlite')
            db.execute('CREATE TABLE threads (id TEXT, cwd TEXT, rollout_path TEXT, updated_at INTEGER, agent_role TEXT)')
            db.execute('INSERT INTO threads VALUES (?,?,?,?,?)', ('s1','/repo',str(log),2,None))
            db.commit(); db.close()
            initial = self.m.collect(home, '/repo')
            with mock.patch.object(self.m, 'read_records', side_effect=AssertionError('unchanged log was reread')):
                self.assertEqual(self.m.collect(home, '/repo'), initial)
            cache = next((home/'.cache/herdr-agent-board/history-v1').glob('*.json'))
            cache.write_text('{broken')
            self.assertEqual(self.m.collect(home, '/repo'), initial, '손상된 캐시는 원본에서 복구')
            with log.open('a') as stream: stream.write(record('second'))
            self.assertEqual([x['request'] for x in self.m.collect(home, '/repo')['tasks']], ['second', 'first'])

    def test_tail_does_not_attach_orphan_answer_to_next_request(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)/'log.jsonl'
            p.write_text('x'*1000+'\n'+json.dumps({'type':'user','message':{'content':'new request'}})+'\n')
            records, truncated = self.m.read_records(p, max_bytes=180)
            self.assertTrue(truncated)
            self.assertEqual(self.m.parse_records(records, 'Claude','c')[0]['request'], 'new request')
