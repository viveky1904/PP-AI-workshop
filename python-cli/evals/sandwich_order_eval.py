#!/usr/bin/env python3
"""
evals/sandwich_order_eval.py

Eval suite for the Python sandwich:order command.
Mirrors the Node.js eval harness — same 7 tests, same leaderboard reporting.

Run:
  python evals/sandwich_order_eval.py
  WORKSHOP_NAME="Alice" python evals/sandwich_order_eval.py
"""

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

# ── Config ────────────────────────────────────────────────────────────────────
sys.path.insert(0, str(Path(__file__).parent.parent))
from workshop.utils.config import get_leaderboard_url, read_config

LEADERBOARD_URL = os.environ.get("LEADERBOARD_URL") or get_leaderboard_url()
_cfg            = read_config()
WORKSHOP_NAME   = os.environ.get("WORKSHOP_NAME") or _cfg.get("workshop_name")

_workshop_root = str(Path(__file__).parent.parent)
# Use -c with explicit path to ensure stderr is captured correctly
CLI = [
    sys.executable, "-u", "-c",
    f"import sys; sys.path.insert(0, {_workshop_root!r}); "
    "from workshop.main import cli; cli()",
]

# ── CLI Agent Simulator ───────────────────────────────────────────────────────

class CliAgentSim:
    """
    Spawns a CLI subprocess, reads stderr JSON events,
    responds to prompts via stdin, and records the interaction.

    strategies:
      use-defaults   — always pick the 'default' from the prompt envelope
      use-first      — always pick the first choice
      random         — pick randomly from valid choices
      adversarial    — send edge-case / malformed input
    """

    def __init__(self, strategy: str = "use-defaults", timeout_s: float = 12.0,
                 verbose: bool = False):
        self.strategy  = strategy
        self.timeout_s = timeout_s
        self.verbose   = verbose

    def run(self, command: list[str], env: dict | None = None) -> "SimResult":
        """
        Two-phase approach:
          1. Pre-run to collect all prompt events (by reading stderr after process exits)
          2. Build a stdin script from the prompts, then re-run with pre-fed answers

        This avoids the Python subprocess stderr buffering issue when using
        line-by-line threading readers.
        """
        # Clean stale state files before each run
        state_dir = Path.home() / ".paypal-workshop" / "state"
        if state_dir.exists():
            for f in state_dir.glob("*.json"):
                f.unlink(missing_ok=True)

        merged_env = {**os.environ, "WORKSHOP_AGENT_MODE": "1",
                      "PYTHONUNBUFFERED": "1", **(env or {})}

        # Phase 1: discover prompts by feeding empty lines (questionary accepts them)
        # Collect up to 10 empty lines worth of stdin to discover all prompts.
        stdin_probe = "\n" * 12
        try:
            result = subprocess.run(
                command,
                input=stdin_probe,
                capture_output=True,
                env=merged_env,
                text=True,
                timeout=self.timeout_s,
            )
        except subprocess.TimeoutExpired:
            return SimResult(exit_code=None, events=[], stdout="", hung=True)

        # Parse all stderr events
        all_events: list[dict] = []
        for line in result.stderr.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                evt = json.loads(line)
                all_events.append(evt)
                if self.verbose:
                    print(f"[CliAgentSim phase1 event] {line}", file=sys.stderr)
            except json.JSONDecodeError:
                pass

        # Build stdin answers for phase 2
        prompt_events = [e for e in all_events if e.get("event") == "prompt"]
        if not prompt_events:
            # No prompts emitted — broken command
            return SimResult(
                exit_code=result.returncode,
                events=all_events,
                stdout=result.stdout,
                hung=False,
            )

        # Phase 2: re-run with correct answers
        state_dir2 = Path.home() / ".paypal-workshop" / "state"
        if state_dir2.exists():
            for f in state_dir2.glob("*.json"):
                f.unlink(missing_ok=True)

        answers = [self._pick_answer(p) for p in prompt_events]
        stdin_answers = "\n".join(answers) + "\n"

        if self.verbose:
            print(f"[CliAgentSim] answers: {answers}", file=sys.stderr)

        try:
            result2 = subprocess.run(
                command,
                input=stdin_answers,
                capture_output=True,
                env=merged_env,
                text=True,
                timeout=self.timeout_s,
            )
        except subprocess.TimeoutExpired:
            return SimResult(exit_code=None, events=all_events, stdout="", hung=True)

        final_events: list[dict] = []
        for line in result2.stderr.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                final_events.append(json.loads(line))
            except json.JSONDecodeError:
                pass

        if self.verbose:
            for e in final_events:
                print(f"[CliAgentSim phase2 event] {e}", file=sys.stderr)

        return SimResult(
            exit_code=result2.returncode,
            events=final_events,
            stdout=result2.stdout,
            hung=False,
        )

    def _pick_answer(self, evt: dict) -> str:
        choices = evt.get("choices", [])
        default = evt.get("default")

        if self.strategy == "use-defaults":
            if default is not None:
                return str(default)
            return choices[0] if choices else ""

        if self.strategy == "use-first":
            return choices[0] if choices else (str(default) if default is not None else "")

        if self.strategy == "random":
            import random as _r
            if choices:
                return _r.choice(choices)
            if evt.get("type") == "confirm":
                return _r.choice(["y", "n"])
            return str(default) if default is not None else "random-input"

        if self.strategy == "adversarial":
            import random as _r
            return _r.choice(["", "   ", "<script>", "a" * 500, "\x00"])

        return str(default) if default is not None else ""


class SimResult:
    def __init__(self, exit_code, events, stdout, hung):
        self.exit_code = exit_code
        self.events    = events
        self.stdout    = stdout
        self.hung      = hung

    def events_of_type(self, event_type: str) -> list[dict]:
        return [e for e in self.events if e.get("event") == event_type]

    def contains_event(self, matcher: dict) -> bool:
        return any(
            all(e.get(k) == v for k, v in matcher.items())
            for e in self.events
        )


# ── Eval runner ───────────────────────────────────────────────────────────────

def run_evals():
    passed = 0
    failed = 0
    passed_tasks: set[str] = set()

    TASK_MAP = {
        "broken: emits no prompt events (not instrumented)": None,
        "solution: use-defaults completes cleanly":       "todo_1",
        "solution: use-first completes cleanly":          "todo_2",
        "solution: random completes without hanging":     "todo_3",
        "solution: emits prompt events on stderr":        "todo_1",
        "solution: all prompt events have required fields": "todo_2",
        "solution: emits a flow_complete event":          "todo_4",
    }

    def test(name: str, fn):
        nonlocal passed, failed
        print(f"  {name} ... ", end="", flush=True)
        try:
            fn()
            print("✓ pass")
            passed += 1
            task_id = TASK_MAP.get(name)
            if task_id:
                passed_tasks.add(task_id)
        except AssertionError as e:
            print(f"✗ FAIL — {e}")
            failed += 1

    # ── Broken exercise ───────────────────────────────────────────────────────
    print("\n── Broken exercise (sandwich order) ─────────────────────────")
    print("   Expected: hangs without agent instrumentation\n")

    def test_broken_no_events():
        sim = CliAgentSim(strategy="use-defaults", timeout_s=5.0)
        r = sim.run(CLI + ["sandwich", "order"])
        prompts = r.events_of_type("prompt")
        assert len(prompts) == 0, (
            f"Expected 0 prompt events (no agent instrumentation), got {len(prompts)}"
        )

    test("broken: emits no prompt events (not instrumented)", test_broken_no_events)

    # ── Solution ─────────────────────────────────────────────────────────────
    print("\n── Solution (sandwich-solution order-solution) ───────────────")
    print("   Expected: all strategies complete without hanging\n")

    def test_use_defaults():
        sim = CliAgentSim(strategy="use-defaults", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        assert not r.hung,       "Expected CLI not to hang"
        assert r.exit_code == 0, f"Expected exit code 0, got {r.exit_code}"
        assert r.contains_event({"event": "complete"}), "Expected a complete event"

    def test_use_first():
        sim = CliAgentSim(strategy="use-first", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        assert not r.hung,       "Expected CLI not to hang"
        assert r.exit_code == 0, f"Expected exit code 0, got {r.exit_code}"

    def test_random():
        sim = CliAgentSim(strategy="random", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        assert not r.hung,           "Expected CLI not to hang"
        assert r.exit_code is not None, "Expected a clean exit"

    def test_prompt_events():
        sim = CliAgentSim(strategy="use-defaults", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        prompts = r.events_of_type("prompt")
        assert len(prompts) >= 4, f"Expected ≥4 prompt events, got {len(prompts)}"

    def test_prompt_fields():
        sim = CliAgentSim(strategy="use-defaults", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        for p in r.events_of_type("prompt"):
            assert p.get("field"), f"Prompt missing 'field': {p}"
            assert p.get("type"),  f"Prompt missing 'type': {p}"
            assert p.get("step"),  f"Prompt missing 'step': {p}"

    def test_complete_event():
        sim = CliAgentSim(strategy="use-defaults", timeout_s=12.0)
        r = sim.run(CLI + ["sandwich-solution", "order-solution"])
        assert r.contains_event({"event": "complete"}), "Missing complete event"

    test("solution: use-defaults completes cleanly",        test_use_defaults)
    test("solution: use-first completes cleanly",           test_use_first)
    test("solution: random completes without hanging",      test_random)
    test("solution: emits prompt events on stderr",         test_prompt_events)
    test("solution: all prompt events have required fields",test_prompt_fields)
    test("solution: emits a flow_complete event",           test_complete_event)

    # ── Results ───────────────────────────────────────────────────────────────
    print(f"\n  Results: {passed} passed, {failed} failed")

    solution_passed = passed - 1  # exclude the "broken hangs" meta-test
    if solution_passed == 6 and failed == 0:
        passed_tasks.add("eval_pass")
        print("  🎉 All solution tests pass!")

    # ── Auto-report to leaderboard ────────────────────────────────────────────
    if passed_tasks and WORKSHOP_NAME:
        _report_to_leaderboard(list(passed_tasks))
    elif WORKSHOP_NAME:
        print("\n  No tasks to report yet — keep going!")
    else:
        print('\n  Tip: set WORKSHOP_NAME="Your Name" to auto-report to the leaderboard.')
        print('  Or run: workshop config set --name "Your Name"')

    print()
    sys.exit(1 if failed > 0 else 0)


def _report_to_leaderboard(tasks: list[str]):
    try:
        import httpx
        httpx.post(f"{LEADERBOARD_URL}/api/checkin/batch",
                   json={"name": WORKSHOP_NAME, "tasks": tasks, "source": "eval"},
                   timeout=4.0)
        print(f"\n  ✓ Reported {len(tasks)} task(s) to leaderboard for {WORKSHOP_NAME}")
    except Exception:
        print("\n  (Leaderboard not running — checkin skipped. "
              "Start: cd leaderboard && node server.js)")


if __name__ == "__main__":
    run_evals()
