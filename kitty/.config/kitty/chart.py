#!/usr/bin/env -S uv run --quiet --script
# /// script
# dependencies = ["matplotlib"]
# ///
import glob
import os
import runpy
import subprocess
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

KITTEN = "/Applications/kitty.app/Contents/MacOS/kitten"

THEME = {
    "figure.facecolor": "#2b2c2e",
    "axes.facecolor": "#2b2c2e",
    "savefig.facecolor": "#2b2c2e",
    "text.color": "#d2d8d9",
    "axes.labelcolor": "#d2d8d9",
    "axes.edgecolor": "#7c8a8f",
    "xtick.color": "#d2d8d9",
    "ytick.color": "#d2d8d9",
    "grid.color": "#444444",
    "axes.grid": True,
    "axes.grid.axis": "y",
    "axes.axisbelow": True,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.prop_cycle": matplotlib.cycler(
        color=["#4095ff", "#80c46f", "#ffeb62", "#fb5175", "#52ccbd", "#b9ab4a"]
    ),
    "font.size": 12,
}


def render(figure_script):
    """Run the figure script under the theme and save its PNG."""
    png = os.path.splitext(figure_script)[0] + ".png"
    with plt.rc_context(THEME):
        runpy.run_path(figure_script, run_name="__main__")
        plt.savefig(png, dpi=160, bbox_inches="tight")
    return png


def find_socket():
    """The remote control socket of the running kitty, if it has one."""
    sockets = glob.glob("/tmp/kitty-*")
    if not sockets:
        return None
    return "unix:" + max(sockets, key=os.path.getmtime)


def show_in_split(png, socket):
    """Replace the chart split with one showing the PNG."""
    remote = [KITTEN, "@", "--to", socket]
    subprocess.run([*remote, "close-window", "--match", "var:chart"], capture_output=True)
    subprocess.run(
        [
            *remote, "launch", "--location=vsplit", "--keep-focus", "--var", "chart=1",
            "--title", "chart", KITTEN, "icat", "--hold", "--scale-up", png,
        ],
        check=True,
        capture_output=True,
    )


def show_in_window(png):
    """Show the PNG in a new kitty instance of its own."""
    subprocess.run(
        [
            "open", "-n", "-a", "kitty", "--args", "-o", "allow_remote_control=no",
            "--title", "chart", KITTEN, "icat", "--hold", "--scale-up", png,
        ],
        check=True,
    )


png = render(sys.argv[1])
socket = find_socket()
if socket:
    show_in_split(png, socket)
else:
    show_in_window(png)
print(png)
