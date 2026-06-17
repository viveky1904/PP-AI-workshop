"""
workshop/commands/exercise.py — sandwich:order

This is the STARTING STATE for the hands-on exercise.
It's a deliberately non-agent-friendly CLI that attendees will fix.

PROBLEMS TO FIX (each marked with a TODO):
  TODO-1  Add emit_prompt() before each prompt  → dual-rendering contract
  TODO-2  Add is_agent() / NoopSpinner          → agent detection
  TODO-3  Add FlowState persistence             → resumable state machine
  TODO-4  Add emit_complete() on success        → explicit signals

Run the broken version:
  workshop sandwich order

Test in agent mode (will hang on TODO-1):
  WORKSHOP_AGENT_MODE=1 workshop sandwich order

See the solution: exercise_solution.py
"""

import time
import click
from rich.console import Console
from rich import print as rprint
import questionary

console = Console()

BREADS   = ["sourdough", "whole-wheat", "ciabatta", "gluten-free"]
FILLINGS = ["turkey", "ham", "veggie", "tuna", "chicken-pesto"]
EXTRAS   = ["extra-cheese", "avocado", "jalapeños", "sun-dried-tomatoes"]
SIZES    = ["6-inch", "footlong"]


@click.group()
def sandwich():
    """Sandwich ordering commands (exercise)."""
    pass


@sandwich.command("order")
def sandwich_order():
    """Order a custom sandwich (exercise — needs agent instrumentation)."""
    console.rule("[bold cyan]🥪  Sandwich Order[/bold cyan]")

    # ──────────────────────────────────────────────────────────────
    # TODO-2: Add agent detection here.
    #   agent = is_agent()
    #   Use get_spinner() context manager instead of console.status()
    # ──────────────────────────────────────────────────────────────

    # STEP 1 — bread
    # TODO-1: emit a prompt event before the questionary call
    #   emit_prompt(type="select", step=1, of=4, field="bread",
    #               message="Choose your bread", choices=BREADS, default="sourdough")
    bread = questionary.select(
        "Choose your bread", choices=BREADS, default="sourdough"
    ).ask()
    if not bread:
        return

    # TODO-3: persist step 1 to FlowState here
    #   state.set_step("step_1", bread=bread)

    # STEP 2 — filling
    # TODO-1: emit prompt event for step 2
    filling = questionary.select(
        "Choose your filling", choices=FILLINGS, default="turkey"
    ).ask()
    if not filling:
        return

    # TODO-3: persist step 2

    # STEP 3 — size
    # TODO-1: emit prompt event for step 3
    size = questionary.select(
        "Choose your size", choices=SIZES, default="6-inch"
    ).ask()
    if not size:
        return

    # TODO-3: persist step 3

    # STEP 4 — confirm order
    summary = f"{size} {bread} with {filling}"
    # TODO-1: emit a confirm event here
    #   emit_confirm("place_sandwich_order", severity="low", reversible=True)
    ok = questionary.confirm(f"Place order: {summary}?", default=True).ask()
    if not ok:
        rprint("[yellow]Order cancelled.[/yellow]")
        return

    # Processing spinner
    # TODO-2: replace console.status() with get_spinner()
    with console.status("Sending your order to the kitchen..."):
        time.sleep(1.0)

    import random
    order_id = random.randint(1000, 9999)
    rprint(f"\n[green]✓ Order #{order_id} confirmed: {summary}[/green]\n")

    # TODO-4: emit emit_complete(["order-confirmation.json"], ["workshop quest scaffold"])
    # TODO-3: call state.complete()
