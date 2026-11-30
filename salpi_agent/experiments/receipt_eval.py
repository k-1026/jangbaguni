"""영수증 읽기 정확도 시험 (V5 · 가설 H4): 가상 영수증 20장을 receipts.read() 로 읽혀 정답지와 줄 단위로 비교.

- 줄 단위 3지표: 품목(이름이 맞게 읽힘) · 양(수량) · 금액. 분모는 정답 줄 수. 통과 기준: 품목 90% · 금액 95%
- 읽기만 한다 (receipts.save 를 안 부름 → Supabase 시연 가게 데이터는 안 바뀜). 재료 목록 · 짝 조회만 Supabase 를 읽음
- 가상 영수증은 글자가 또렷해서 실제 영수증보다 점수가 높게 나올 수 있음 → 결과는 '가상 20장 기준'으로 읽을 것

실행:  salpi_agent 폴더에서  python -m experiments.receipt_eval
결과:  experiments/results/receipt_eval.json · receipt_eval.md
"""
import difflib
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "salpi_agent"))
load_dotenv(ROOT / ".env")

from store import receipts  # noqa: E402

DIR = ROOT / "salpi_agent" / "store" / "receipts_test"
OUT = Path(__file__).resolve().parent / "results"
GOAL = {"item": 90, "amount": 95}


def norm(s):
    return re.sub(r"\s+", "", str(s or "")).lower()


def same_amount(a, b):
    return a is not None and abs(float(a) - float(b)) < 0.5


def match_lines(expected, got):
    """정답 줄마다 읽은 줄 하나를 짝지음: 이름이 똑같은 것 먼저, 그다음 비슷한 것(0.8 이상)."""
    used, pairs = set(), {}
    for step in ("exact", "fuzzy"):
        for i, e in enumerate(expected):
            if i in pairs:
                continue
            best, best_r = None, 0
            for j, g in enumerate(got):
                if j in used:
                    continue
                r = 1.0 if norm(g["raw_name"]) == norm(e["raw_name"]) else difflib.SequenceMatcher(None, norm(g["raw_name"]), norm(e["raw_name"])).ratio()
                if (step == "exact" and r == 1.0 or step == "fuzzy" and r >= 0.8) and r > best_r:
                    best, best_r = j, r
            if best is not None:
                pairs[i] = best
                used.add(best)
    return pairs, [j for j in range(len(got)) if j not in used]


def grade(key):
    img = (DIR / key["file"]).read_bytes()
    t = time.time()
    r = receipts.read(img, "image/png")
    sec = round(time.time() - t, 1)
    pairs, extra = match_lines(key["items"], r["items"])
    lines = []
    for i, e in enumerate(key["items"]):
        g = r["items"][pairs[i]] if i in pairs else None
        lines.append({"expected": e["raw_name"], "read": g["raw_name"] if g else None,
                      "name_ok": bool(g) and norm(g["raw_name"]) == norm(e["raw_name"]),   # 이름 글자까지 똑같음
                      "found": bool(g),                                                    # 그 줄을 찾음
                      "qty_ok": bool(g) and same_amount(g["qty"], e["qty"]),
                      "amount_ok": bool(g) and same_amount(g["amount"], e["amount"]),
                      "exp_qty": e["qty"], "got_qty": g["qty"] if g else None, "exp_amount": e["amount"], "got_amount": g["amount"] if g else None})
    return {"file": key["file"], "style": key["style"], "seconds": sec, "model": r["model"], "lines": lines,
            "extra_lines": [r["items"][j]["raw_name"] for j in extra],
            "date_ok": r["date"] == key["date"], "supplier_ok": norm(r["supplier"]) == norm(key["supplier"]),
            "total_ok": same_amount(r["total"], key["total"]), "total_read": r["total"], "total_exp": key["total"]}


def pct(n, d):
    return round(n / d * 100, 1) if d else None


def summarize(rows):
    ls = [l for r in rows for l in r["lines"]]
    n = len(ls)
    return {"receipts": len(rows), "lines": n,
            "item_pct": pct(sum(l["found"] for l in ls), n), "item_exact_name_pct": pct(sum(l["name_ok"] for l in ls), n),
            "qty_pct": pct(sum(l["qty_ok"] for l in ls), n), "amount_pct": pct(sum(l["amount_ok"] for l in ls), n),
            "extra_lines": sum(len(r["extra_lines"]) for r in rows),
            "date_pct": pct(sum(r["date_ok"] for r in rows), len(rows)), "supplier_pct": pct(sum(r["supplier_ok"] for r in rows), len(rows)),
            "total_pct": pct(sum(r["total_ok"] for r in rows), len(rows)),
            "all_lines_ok_pct": pct(sum(all(l["found"] and l["qty_ok"] and l["amount_ok"] for l in r["lines"]) and not r["extra_lines"] for r in rows), len(rows))}


def main():
    keys = json.loads((DIR / "answer_key.json").read_text(encoding="utf-8"))
    rows = []
    for k in keys:
        try:
            r = grade(k)
        except Exception as e:   # 읽기 실패 = 그 장은 전부 틀림으로 셈
            print(f"{k['file']} 읽기 실패: {e}", flush=True)
            r = {"file": k["file"], "style": k["style"], "error": str(e), "seconds": None, "model": None, "extra_lines": [], "date_ok": False,
                 "supplier_ok": False, "total_ok": False, "total_read": None, "total_exp": k["total"],
                 "lines": [{"expected": e_["raw_name"], "read": None, "name_ok": False, "found": False, "qty_ok": False, "amount_ok": False,
                            "exp_qty": e_["qty"], "got_qty": None, "exp_amount": e_["amount"], "got_amount": None} for e_ in k["items"]]}
        rows.append(r)
        s = summarize([r])
        print(f"{r['file']} [{r['style']}] 품목 {s['item_pct']}% · 양 {s['qty_pct']}% · 금액 {s['amount_pct']}% ({r.get('seconds')}초, {r.get('model')})", flush=True)
    total = summarize(rows)
    by_style = {st: summarize([r for r in rows if r["style"] == st]) for st in dict.fromkeys(r["style"] for r in rows)}
    verdict = {"item": total["item_pct"] >= GOAL["item"], "amount": total["amount_pct"] >= GOAL["amount"]}
    OUT.mkdir(exist_ok=True)
    (OUT / "receipt_eval.json").write_text(json.dumps({"goal": GOAL, "total": total, "by_style": by_style, "verdict": verdict, "receipts": rows},
                                                      ensure_ascii=False, indent=1), encoding="utf-8")
    md = ["# 영수증 읽기 정확도 (V5 · H4) — 가상 영수증 20장", "",
          f"목표: 품목 {GOAL['item']}% · 금액 {GOAL['amount']}% 이상. 줄 단위, 분모는 정답 줄 수({total['lines']}줄).", "",
          "| 구분 | 장 | 줄 | 품목 | 이름 글자까지 | 양 | 금액 | 없는 줄 추가 | 합계 | 한 장 전부 정답 |", "|---|---|---|---|---|---|---|---|---|---|"]
    for name, s in [("**전체**", total)] + list(by_style.items()):
        md.append(f"| {name} | {s['receipts']} | {s['lines']} | {s['item_pct']}% | {s['item_exact_name_pct']}% | {s['qty_pct']}% | {s['amount_pct']}% | {s['extra_lines']} | {s['total_pct']}% | {s['all_lines_ok_pct']}% |")
    md += ["", f"판정: 품목 {'✅' if verdict['item'] else '❌'} · 금액 {'✅' if verdict['amount'] else '❌'}", "", "## 틀린 줄", "",
           "| 파일 | 정답 | 읽은 것 | 양(정답→읽음) | 금액(정답→읽음) |", "|---|---|---|---|---|"]
    for r in rows:
        for l in r["lines"]:
            if not (l["found"] and l["qty_ok"] and l["amount_ok"]):
                md.append(f"| {r['file']} | {l['expected']} | {l['read'] or '(못 찾음)'} | {l['exp_qty']}→{l['got_qty']} | {l['exp_amount']:,}→{l['got_amount']} |")
        for x in r["extra_lines"]:
            md.append(f"| {r['file']} | (없는 줄) | {x} | | |")
    (OUT / "receipt_eval.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(json.dumps({"total": total, "verdict": verdict}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
