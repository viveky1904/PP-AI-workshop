"""
workshop/commands/exercise_solution.py — sandwich:order-solution

Fully instrumented solution. Compare with exercise.py to see all 4 TODO completions.

Run (human):  workshop sandwich order-solution
Run (agent):  WORKSHOP_AGENT_MODE=1 workshop sandwich order-solution
"""

import time
import random
import click
from rich import print as rprint
from rich.console import Console

from workshop.utils.agent import (
    is_agent, emit_confirm, emit_complete, get_spinner, FlowState, emit_event,
)
from workshop.utils.prompts import agent_select, agent_confirm

console = Console()

BREADS   = ["sourdough", "whole-wheat", "ciabatta", "gluten-free"]
FILLINGS = ["turkey", "ham", "veggie", "tuna", "chicken-pesto"]
SIZES    = ["6-inch", "footlong"]

TOTAL_STEPS = 4


@click.group()
def sandwich_solution():
    """Sandwich ordering commands (solution)."""
    pass


@sandwich_solution.command("order-solution")
def sandwich_order_solution():
    """Order a sandwich — SOLUTION with full agent instrumentation."""

    # ── TODO-2 SOLUTION: agent detection ────────────────────────
    agent = is_agent()

    # ── TODO-3 SOLUTION: check for resumable state ───────────────
    state = FlowState("sandwich-order")
    existing = state.load()

    if existing and existing.current_step:
        emit_event({
            "event": "flow_resume_available",
            "flow_name": "sandwich-order",
            "current_step": existing.current_step,
            "completed_steps": existing.completed_steps,
            "data": existing.data,
        })
        resume = agent_confirm(
            message="Resume order from last step?",
            step=0, of=TOTAL_STEPS, field="resume", default=True,
        )
        if not resume:
            state.init()
    else:
        state.init()

    if not agent:
        console.rule("[bold]🥪  Sandwich Order (Solution)[/bold]")

    # ── STEP 1 — bread ───────────────────────────────────────────
    bread = state.get("bread")
    if not bread:
        # TODO-1 SOLUTION: emit_prompt before every prompt call
        bread = agent_select(
            message="Choose your bread",
            choices=BREADS, default="sourdough",
            step=1, of=TOTAL_STEPS, field="bread",
        )
        if not bread:
            rprint("[yellow]Order cancelled.[/yellow]")
            return
        # TODO-3 SOLUTION: persist after each step
        state.set_step("step_1", bread=bread)

    # ── STEP 2 — filling ─────────────────────────────────────────
    filling = state.get("filling")
    if not filling:
        filling = agent_select(
            message="Choose your filling",
            choices=FILLINGS, default="turkey",
            step=2, of=TOTAL_STEPS, field="filling",
        )
        if not filling:
            rprint("[yellow]Order cancelled.[/yellow]")
            return
        state.set_step("step_2", filling=filling)

    # ── STEP 3 — size ────────────────────────────────────────────
    size = state.get("size")
    if not size:
        size = agent_select(
            message="Choose your size",
            choices=SIZES, default="6-inch",
            step=3, of=TOTAL_STEPS, field="size",
        )
        if not size:
            rprint("[yellow]Order cancelled.[/yellow]")
            return
        state.set_step("step_3", size=size)

    # ── STEP 4 — confirm ─────────────────────────────────────────
    summary = f"{size} {bread} with {filling}"
    # TODO-1 SOLUTION: emit confirm event before important confirms
    emit_confirm("place_sandwich_order", severity="low", reversible=True)
    ok = agent_confirm(
        message=f"Place order: {summary}?",
        step=4, of=TOTAL_STEPS, field="confirm_order", default=True,
    )
    if not ok:
        rprint("[yellow]Order cancelled.[/yellow]")
        return

    # ── TODO-2 SOLUTION: use get_spinner() ───────────────────────
    with get_spinner("Sending your order to the kitchen...") as sp:
        time.sleep(0.8)
        sp.succeed("Order placed!")

    order_id = random.randint(1000, 9999)
    output_file = f"order-{order_id}.json"

    if not agent:
        rprint(f"\n[green]✓ Order #{order_id} confirmed: {summary}[/green]\n")

    # ── TODO-4 SOLUTION: emit completion signal ───────────────────
    emit_complete(
        outputs=[output_file],
        next_steps=["workshop quest scaffold", "workshop quest play"],
    )

    # ── TODO-3 SOLUTION: clean up state on success ────────────────
    state.complete(outputs=[output_file])
