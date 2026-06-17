"""workshop/main.py — CLI entry point."""

import click

from workshop.commands.exercise import sandwich
from workshop.commands.exercise_solution import sandwich_solution
from workshop.commands.config_cmd import config
from workshop.commands.checkin import checkin
from workshop.commands.quest import quest


@click.group()
@click.version_option("1.0.0")
def cli():
    """AI Engineer SF — Agentic CLI Workshop (Python)"""
    pass


# ── Register command groups ────────────────────────────────────
cli.add_command(sandwich,          name="sandwich")
cli.add_command(sandwich_solution, name="sandwich-solution")
cli.add_command(config,            name="config")
cli.add_command(checkin,           name="checkin")
cli.add_command(quest,             name="quest")
