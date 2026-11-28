"""Architecture rules, checked on every test run (docs/architecture/decisions.md).

The import graph of `plainsight` counts every import, including ones inside functions: an import moved into a
function to dodge a cycle is still a cycle. Known cycles are listed below as debt; the list may only shrink.
"""
import ast
import pathlib

PKG = pathlib.Path(__file__).resolve().parent.parent / "plainsight"

# ADR-002: cycles still being untangled. Remove an entry when its cycle is gone; never add one.
KNOWN_CYCLES: list[set[str]] = [
    {"agent", "ask", "widgets"},
    {"app", "jobs", "me"},
]


def _graph() -> dict[str, set[str]]:
    mods = {p.stem for p in PKG.glob("*.py") if p.stem != "__init__"}
    g: dict[str, set[str]] = {m: set() for m in mods}
    for m in mods:
        for node in ast.walk(ast.parse((PKG / f"{m}.py").read_text())):
            if isinstance(node, ast.ImportFrom) and node.level == 1:
                names = [node.module.split(".")[0]] if node.module else [a.name for a in node.names]
                g[m] |= {n for n in names if n in mods and n != m}
    return g


def _cycles(g: dict[str, set[str]]) -> list[set[str]]:
    index, low, stack, on, out, n = {}, {}, [], set(), [], [0]

    def visit(v):
        index[v] = low[v] = n[0]; n[0] += 1; stack.append(v); on.add(v)
        for w in g[v]:
            if w not in index:
                visit(w); low[v] = min(low[v], low[w])
            elif w in on:
                low[v] = min(low[v], index[w])
        if low[v] == index[v]:
            comp = set()
            while True:
                w = stack.pop(); on.discard(w); comp.add(w)
                if w == v:
                    break
            if len(comp) > 1:
                out.append(comp)

    for v in sorted(g):
        if v not in index:
            visit(v)
    return out


def test_no_new_import_cycles():
    found = _cycles(_graph())
    new = [c for c in found if c not in KNOWN_CYCLES]
    assert not new, f"new import cycle(s) {new}: give the shared piece one owner below both (ADR-002)"


def test_known_cycles_list_only_shrinks():
    found = _cycles(_graph())
    gone = [c for c in KNOWN_CYCLES if c not in found]
    assert not gone, f"cycle(s) {gone} are gone: delete them from KNOWN_CYCLES so they can't come back"


def test_money_primitives_import_nothing_above_them():
    """ADR-002: money.py holds primitives; safe-to-spend and the overview sit above it, never the other way round."""
    assert _graph()["money"] <= {"logos"}, _graph()["money"]


def test_safe_to_spend_has_one_home():
    """AGENTS.md: one definition of safe to spend. It lives in safe.py and nowhere else defines it."""
    for p in PKG.glob("*.py"):
        defs = {n.name for n in ast.walk(ast.parse(p.read_text())) if isinstance(n, ast.FunctionDef)}
        if p.stem != "safe":
            assert not defs & {"safe_to_spend", "safe_for", "apply_safe"}, f"{p.name} defines safe to spend"
