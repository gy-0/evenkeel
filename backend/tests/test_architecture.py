"""Architecture rules, checked on every test run (docs/architecture/decisions.md).

The import graph of `plainsight` counts every import, including ones inside functions: an import moved into a
function to dodge a cycle is still a cycle. There are none, and there may be none.
"""
import ast
import pathlib
import re

PKG = pathlib.Path(__file__).resolve().parent.parent / "plainsight"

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


def test_no_import_cycles():
    found = _cycles(_graph())
    assert not found, f"import cycle(s) {found}: give the shared piece one owner below both (ADR-002)"


def test_http_entry_is_the_top():
    """ADR-004: app.py is the HTTP entry; no module imports it (routers are mounted by it, not the other way)."""
    g = _graph()
    assert not [m for m, deps in g.items() if "app" in deps], [m for m, deps in g.items() if "app" in deps]


def test_money_primitives_import_nothing_above_them():
    """ADR-002: money.py holds primitives; safe-to-spend and the overview sit above it, never the other way round."""
    assert _graph()["money"] <= {"logos"}, _graph()["money"]


def test_safe_to_spend_has_one_home():
    """AGENTS.md: one definition of safe to spend. It lives in safe.py and nowhere else defines it."""
    for p in PKG.glob("*.py"):
        defs = {n.name for n in ast.walk(ast.parse(p.read_text())) if isinstance(n, ast.FunctionDef)}
        if p.stem != "safe":
            assert not defs & {"safe_to_spend", "safe_for", "apply_safe"}, f"{p.name} defines safe to spend"


def test_category_names_in_chinese_have_one_source():
    """ADR-003: one Chinese name per category. The backend table (money.CATEGORY_NAMES_ZH) and the frontend's
    catName() table must say the same thing, so an alert and a screen never name a category two ways."""
    import re
    from plainsight.money import CATEGORY_NAMES, CATEGORY_NAMES_ZH
    ts = (PKG.parent.parent / "frontend" / "src" / "format.ts").read_text()
    block = ts[ts.index("const CAT_ZH"):]
    block = block[:block.index("};")]
    front = dict(re.findall(r'"?([A-Z][^":]*?)"?: "([^"]+)"', block))
    for cid, en in CATEGORY_NAMES.items():
        assert front.get(en) == CATEGORY_NAMES_ZH[cid], f"{en}: frontend {front.get(en)!r} vs backend {CATEGORY_NAMES_ZH[cid]!r}"
    assert set(CATEGORY_NAMES_ZH) == set(CATEGORY_NAMES)
    # and no second backend table: only money.py spells a category's Chinese name
    copies = [p.name for p in PKG.glob("*.py") if p.name != "money.py" and '"餐饮"' in p.read_text()]
    assert not copies, f"use money.CATEGORY_NAMES_ZH instead of a local table: {copies}"


def test_ask_entry_sits_above_its_engines():
    """ADR-003: ask.py picks the route; agent and rules are the engines and never import it."""
    g = _graph()
    assert "ask" not in g["agent"] | g["rules"] | g["widgets"]


def _layers() -> dict[str, tuple[int, str]]:
    """Module -> (position, layer name), read from the backend table of docs/architecture/map.md, bottom row first."""
    text = (PKG.parent.parent / "docs" / "architecture" / "map.md").read_text().split("## Frontend")[0]
    rows = [r.split("|") for r in text.splitlines() if r.startswith("| ") and "`" in r.split("|")[2]]
    out: dict[str, tuple[int, str]] = {}
    for i, cells in enumerate(rows):
        for name in re.findall(r"`(\w+)`", cells[2]):
            assert name not in out, f"{name} is on two rows of the map"
            out[name] = (i, cells[1].strip())
    return out


def test_every_module_is_on_the_map():
    """The architecture map names every backend module, so a new module arrives with its layer and its job."""
    layers = _layers()
    missing = [p.stem for p in PKG.glob("*.py") if p.stem != "__init__" and p.stem not in layers]
    assert not missing, f"add {missing} to docs/architecture/map.md (which layer, what it owns)"


def test_dependencies_point_down_the_map():
    """The map's layers are the rule, not a description: a module imports only from its own row or the rows below."""
    layers = _layers()
    up = [f"{m} ({layers[m][1]}) imports {d} ({layers[d][1]})"
          for m, deps in _graph().items() for d in deps if layers[d][0] > layers[m][0]]
    assert not up, f"imports pointing up the map: {up}"


def test_error_responses_have_one_shape():
    """ADR-005: every error response is built by errors.error(); no module builds {"error": {...}} by hand."""
    import re
    hand = re.compile(r'JSONResponse\(\s*(?:status_code=\d+,\s*)?(?:content=)?\{\s*"error"')
    stray = [p.name for p in PKG.glob("*.py") if p.stem != "errors" and hand.search(p.read_text())]
    assert not stray, f"{stray} build an error response by hand; use errors.error()"


def test_settings_are_read_in_one_place():
    """ADR-006: only config.py reads the environment, and every name read is listed (with what it does) in
    config.SETTINGS."""
    from plainsight.config import SETTINGS
    for p in PKG.glob("*.py"):
        src = p.read_text()
        if p.stem != "config":
            assert "os.environ" not in src and "os.getenv" not in src, f"{p.name} reads the environment; use config.get"
        for node in ast.walk(ast.parse(src)):
            if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get"
                    and isinstance(node.func.value, ast.Name) and node.func.value.id == "config"
                    and node.args and isinstance(node.args[0], ast.Constant)):
                assert node.args[0].value in SETTINGS, f"{p.name}: {node.args[0].value} is not in config.SETTINGS"


def test_money_is_formatted_in_one_place():
    """ADR-007: explain.money is the one money formatter (it also defines what Ask's number guard reads). No other
    module formats cents as a display amount by hand (an f-string of cents / 100 with a thousands separator)."""
    stray = []
    for p in PKG.glob("*.py"):
        if p.stem == "explain":
            continue
        for node in ast.walk(ast.parse(p.read_text())):
            if (isinstance(node, ast.FormattedValue) and node.format_spec is not None and "," in ast.unparse(node.format_spec)
                    and isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.Div)
                    and isinstance(node.value.right, ast.Constant) and node.value.right.value == 100):
                stray.append(f"{p.name}:{node.lineno}")
    assert not stray, f"hand-formatted money at {stray}; use explain.money"


def test_today_comes_from_the_clock():
    """"Today" is the visitor's calendar day (clock.today) or, for accounting, the server's (clock.server_today).
    Nothing else reads the system date, so no screen can quietly show the server's UTC day."""
    readers = {"date": {"today"}, "datetime": {"now", "today", "utcnow"}}
    found = []
    for path in sorted(PKG.glob("*.py")):
        if path.name == "clock.py":
            continue
        for node in ast.walk(ast.parse(path.read_text())):
            if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name)
                    and node.func.attr in readers.get(node.func.value.id, ())):
                found.append(f"{path.name}:{node.lineno}")
    assert not found, f"read the date through clock.today() or clock.server_today(): {found}"


def test_dates_are_formatted_in_one_place():
    """ADR-011: explain.day / explain.month turn a date into text ("Nov 3", "11月3日", "November 2026", "2026年11月").
    No other module writes strftime patterns, f"{d:%b}" specs or f"{d.month}月{d.day}日" by hand."""
    def zh_day(values):
        return any(isinstance(a, ast.FormattedValue) and isinstance(a.value, ast.Attribute) and a.value.attr == "month"
                   and isinstance(b, ast.Constant) and str(b.value).startswith("月")
                   and isinstance(c, ast.FormattedValue) and isinstance(c.value, ast.Attribute) and c.value.attr == "day"
                   for a, b, c in zip(values, values[1:], values[2:]))
    found = []
    for path in sorted(PKG.glob("*.py")):
        if path.name == "explain.py":
            continue
        for node in ast.walk(ast.parse(path.read_text())):
            by_hand = (
                (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "strftime")
                or (isinstance(node, ast.FormattedValue) and node.format_spec is not None
                    and any(isinstance(v, ast.Constant) and str(v.value).startswith("%") for v in node.format_spec.values))
                or (isinstance(node, ast.JoinedStr) and zh_day(node.values)))
            if by_hand:
                found.append(f"{path.name}:{node.lineno}")
    assert not found, f"format dates with explain.day / explain.month: {sorted(set(found))}"


def test_modules_use_each_others_public_names():
    """ADR-012: a leading underscore means "only this module uses it". Another module that needs it gets a public
    name, so an interface can't hide behind a private one."""
    mods = {p.stem for p in PKG.glob("*.py")}
    found = []
    for path in sorted(PKG.glob("*.py")):
        tree = ast.parse(path.read_text())
        aliases = {a.asname or a.name for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.level == 1 and not n.module
                   for a in n.names if a.name in mods}
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.level == 1 and node.module:
                found += [f"{path.name}:{node.lineno} imports {node.module}.{a.name}" for a in node.names
                          if a.name.startswith("_") and not a.name.startswith("__")]
            elif (isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id in aliases
                  and node.attr.startswith("_") and not node.attr.startswith("__")):
                found.append(f"{path.name}:{node.lineno} uses {node.value.id}.{node.attr}")
    assert not found, f"give these a public name in their module: {found}"


def test_default_member_name_matches_the_frontend():
    """The name stored for a member who gives none is a contract: the frontend shows "no name" when it sees it."""
    from plainsight import auth
    brand = (PKG.parent.parent / "frontend" / "src" / "brand.ts").read_text()
    assert f'DEFAULT_MEMBER_NAME = "{auth.DEFAULT_NAME}"' in brand


def test_the_name_is_written_once():
    """ADR-016: user-visible text gets the product's name from brand.BRAND, so a rename is brand.py and brand.ts.
    Docstrings and comments may say it; auth.DEFAULT_NAME is stored on accounts and keeps it on purpose."""
    found = []
    for path in sorted(PKG.glob("*.py")):
        if path.name == "brand.py":
            continue
        tree = ast.parse(path.read_text())
        docs = {id(n.body[0].value) for n in ast.walk(tree)
                if isinstance(n, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and n.body
                and isinstance(n.body[0], ast.Expr) and isinstance(n.body[0].value, ast.Constant)}
        kept = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Assign)
                and any(isinstance(t, ast.Name) and t.id == "DEFAULT_NAME" for t in n.targets)}
        for node in ast.walk(tree):
            if (isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in docs | kept
                    and ("Plainsight" in node.value or "gaoyuan.work" in node.value)):
                found.append(f"{path.name}:{node.lineno}")
    assert not found, f"use brand.BRAND / brand.SITE: {found}"


def test_brand_matches_the_frontend():
    from plainsight import brand
    ts = (PKG.parent.parent / "frontend" / "src" / "brand.ts").read_text()
    assert f'export const BRAND = "{brand.BRAND}";' in ts and f'export const SITE = "{brand.SITE}";' in ts


def test_hourly_caps_have_one_implementation():
    """ADR-017: limits.HourlyLimit is the one in-memory rate limit; no module keeps its own list of timestamps per key."""
    found = [p.name for p in PKG.glob("*.py") if p.name != "limits.py" and "dict[str, list[float]]" in p.read_text()]
    assert not found, f"use limits.HourlyLimit: {found}"


def test_every_table_is_on_the_state_map():
    """docs/architecture/state.md names each table with what it holds and who writes it."""
    state = (PKG.parent.parent / "docs" / "architecture" / "state.md").read_text()
    tables = re.findall(r'Table\("(ps_\w+)"', (PKG / "store.py").read_text())
    assert tables and not [t for t in tables if f"`{t}`" not in state], "add the table to docs/architecture/state.md"


def test_every_cadence_has_chinese_in_the_frontend():
    """A recurring item's cadence is a fixed value the server sends; frontend/src/lib/zh.ts names each in Chinese.
    A new cadence without an entry would show English in a Chinese screen."""
    from plainsight import money
    produced = {c[0] for c in money.CADENCES} | {money.TWICE_A_MONTH[0], "estimated tax"} | {f[0] for f in money.PLAID_FREQ.values()}
    zh_ts = (PKG.parent.parent / "frontend" / "src" / "lib" / "zh.ts").read_text()
    table = zh_ts.split("CADENCE_ZH", 1)[1].split("};", 1)[0]
    named = set(re.findall(r'"([^"]+)":', table)) | set(re.findall(r"\b([a-z]+):", table))
    assert not produced - named, f"add Chinese for {sorted(produced - named)} to CADENCE_ZH in frontend/src/lib/zh.ts"


def test_advisor_facts_are_written_in_both_languages():
    """ADR-023: a fact's Chinese is written beside its English where the fact is made; nothing translates English
    back by matching it (that broke silently whenever the English was reworded)."""
    tree = ast.parse((PKG / "advisor.py").read_text())
    bare = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Dict)
            and {"label", "value"} <= {k.value for k in n.keys if isinstance(k, ast.Constant)}
            and "label_zh" not in {k.value for k in n.keys if isinstance(k, ast.Constant)}
            and not any(isinstance(v, ast.Subscript) for v in n.values)]   # _split's own output reads f["label"]
    assert not bare, f"advisor.py facts without label_zh at lines {bare}"


def test_no_constant_is_left_unused():
    """ADR-014 for the backend: a module-level constant nothing reads is deleted (ruff can't see these). Two Chinese
    category tables and a logo allow-list outlived their callers before this check existed."""
    sources = [p.read_text() for p in PKG.glob("*.py")] + [p.read_text() for p in (PKG.parent / "tests").glob("*.py")]
    everything = "\n".join(sources)
    unused = []
    for path in sorted(PKG.glob("*.py")):
        for node in ast.parse(path.read_text()).body:
            targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, ast.AnnAssign) else []
            for t in targets:
                if isinstance(t, ast.Name) and t.id.lstrip("_")[:1].isupper() and len(re.findall(rf"\b{re.escape(t.id)}\b", everything)) <= 1:
                    unused.append(f"{path.name}:{node.lineno} {t.id}")
    assert not unused, f"delete constants nothing reads: {unused}"


def test_no_block_is_copied():
    """Canonical implementation, enforced: no six meaningful lines (200+ characters, imports and comments aside) appear
    twice anywhere in the backend, the frontend or their tests. A repeated block becomes a function both places
    call (shared test fixtures live in tests/conftest.py and tests/fakes.py)."""
    root = PKG.parent.parent
    files = [p for p in list(PKG.glob("*.py")) + list((PKG.parent / "tests").glob("*.py")) + list((root / "frontend" / "src").rglob("*.ts*"))
             + list((root / "frontend" / "e2e").glob("*.ts")) if "components/ui/" not in p.as_posix()]
    trivial = {"}", ")", "});", "};", "</div>", ")}", "</>", "]", "],", "},"}
    seen: dict[tuple, str] = {}
    copies = []
    for path in files:
        lines = [re.sub(r"\s+", " ", raw).strip() for raw in path.read_text().split("\n")]
        keep = [(n, line) for n, line in enumerate(lines, 1) if len(line) > 3 and line not in trivial
                and not line.startswith(("import ", "from ", "#", "//", "*", "/*", '"""'))]
        for k in range(len(keep) - 5):
            block = tuple(line for _, line in keep[k:k + 6])
            if sum(map(len, block)) < 200:
                continue
            here = f"{path.relative_to(root)}:{keep[k][0]}"
            if block in seen:
                copies.append(f"{seen[block]} = {here}")
            seen.setdefault(block, here)
    assert not copies, f"repeated blocks: {copies[:5]}"
