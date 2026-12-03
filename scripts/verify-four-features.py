#!/usr/bin/env python3
"""在独立 D 盘副本验收日期、统计、认领证据和匹配。依赖 PyMySQL 与 Pillow。"""

import argparse
import io
import json
import math
from pathlib import Path
import re
import secrets
import unittest
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


START = "2024-02-28"
END = "2024-02-29"
PNG = b"\x89PNG\r\n\x1a\n"
JPEG = b"\xff\xd8\xff"
PROOF = {"proof": "验收：钱包夹层有蓝色小熊贴纸", "answer": "蓝色小熊"}


class Client:
    def __init__(self, port, token=None):
        self.base = f"http://127.0.0.1:{port}"
        self.token = token

    def fetch(self, path, method="GET", body=None, headers=None):
        headers = dict(headers or {})
        if self.token:
            headers["Authorization"] = self.token
        request = Request(self.base + path, body, headers, method=method)
        try:
            response = urlopen(request, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            return response.status, response.headers.get_content_type(), response.read()

    def call(self, path, method="GET", data=None, **query):
        if query:
            path += "?" + urlencode(query, quote_via=quote)
        body = json.dumps(data).encode() if data is not None else None
        headers = {"Content-Type": "application/json"} if body is not None else None
        status, mime, content = self.fetch(path, method, body, headers)
        if mime == "application/json":
            result = json.loads(content)
            return result.get("code", status), result.get("data")
        return status, None

    def upload(self, contents, filename, mime):
        boundary = "SchoolFindingQA" + secrets.token_hex(12)
        part = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
                f'filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n').encode()
        body = part + contents + f"\r\n--{boundary}--\r\n".encode()
        return self.fetch("/api/claim-evidence", "POST", body,
                          {"Content-Type": f"multipart/form-data; boundary={boundary}"})


def image_bytes(kind):
    from PIL import Image

    output = io.BytesIO()
    Image.new("RGB", (8, 8), (24, 82, 62)).save(output, format=kind)
    return output.getvalue()


class Acceptance(unittest.TestCase):
    def setUp(self):
        self.port = self.args.app_port
        self.guest = Client(self.port)
        self.admin = self.login(self.credentials["username"], self.credentials["password"])
        self.prefix = "qa" + secrets.token_hex(4)

    def ok(self, client, path, method="GET", data=None, **query):
        code, result = client.call(path, method, data, **query)
        self.assertEqual(code, 0, f"{method} {path} 返回 {code}")
        return result

    def login(self, username, password):
        auth = self.ok(self.guest, "/api/auth/login", "POST", {"username": username, "password": password})
        return Client(self.port, auth["token"])

    def student(self, name):
        credentials = {"username": self.prefix + name, "password": secrets.token_urlsafe(16)}
        auth = self.ok(self.guest, "/api/auth/register", "POST", credentials)
        return Client(self.port, auth["token"]), credentials

    def item(self, owner, label, *, kind="FOUND", time=f"{START} 12:00:00", **fields):
        payload = {"type": kind, "title": f"{self.prefix} {label}", "category": "生活用品",
                   "location": "图书馆", "description": "验收测试物品", "happenTime": time,
                   "contact": "qa-campus-contact", "color": "棕色", "verifyQuestion": "贴纸是什么？",
                   "verifyAnswer": "蓝色小熊"}
        return self.ok(owner, "/api/items", "POST", payload | fields)["id"]

    def approve(self, item_id, passed=True):
        self.ok(self.admin, f"/api/admin/items/{item_id}/review", "POST",
                {"pass": passed, "opinion": "四项功能验收"})

    def claim(self, student, item_id, **fields):
        return self.ok(student, f"/api/items/{item_id}/claims", "POST", PROOF | fields)

    def db(self):
        import pymysql

        credentials = read_json(self.args.sandbox / ".local/mysql/credentials.json")
        return pymysql.connect(host="127.0.0.1", port=self.args.database_port, user="root",
                               password=credentials["RootPassword"], database="school_finding_test",
                               charset="utf8mb4", autocommit=True)

    def stamp(self, stamps, legacy_id):
        with self.db() as database, database.cursor() as cursor:
            for item_id, timestamp in stamps.items():
                cursor.execute("UPDATE item SET created_at=%s, updated_at=%s WHERE id=%s",
                               (timestamp, timestamp, item_id))
                cursor.execute("UPDATE op_log SET created_at=DATE_ADD(%s, INTERVAL 3 DAY) "
                               "WHERE target_type='ITEM' AND target_id=%s",
                               (timestamp, item_id))
            cursor.execute("DELETE FROM op_log WHERE target_type='ITEM' AND target_id=%s AND action='ITEM_REVIEW'",
                           (legacy_id,))

    def test_date_boundaries_and_pagination(self):
        owner, _ = self.student("dates")
        timestamps = ["2024-02-27 23:59:59", f"{START} 00:00:00", f"{END} 23:59:59", "2024-03-01 00:00:00"]
        ids = [self.item(owner, "日期边界", time=timestamp) for timestamp in timestamps]
        for item_id in ids:
            self.approve(item_id)
        for dates, expected in [({}, ids), ({"startDate": START}, ids[1:]),
                                ({"endDate": END}, ids[:3]),
                                ({"startDate": END, "endDate": END}, ids[2:3])]:
            with self.subTest(dates=dates):
                result = self.ok(owner, "/api/items", keyword=self.prefix, **dates)
                self.assertEqual({row["id"] for row in result["records"]}, set(expected))
                self.assertEqual(result["total"], len(expected))
        with self.subTest(case="先按日期筛选，再分页"):
            result = [self.ok(owner, "/api/items", keyword=self.prefix, startDate=START, endDate=END,
                              page=page, size=1) for page in (1, 2, 3)]
            self.assertEqual([page["total"] for page in result], [2, 2, 2])
            self.assertEqual([len(page["records"]) for page in result], [1, 1, 0])
            self.assertEqual({page["records"][0]["id"] for page in result[:2]}, set(ids[1:3]))
        for path, client in [("/api/items", owner), ("/api/admin/statistics", self.admin)]:
            for dates in ({"startDate": END, "endDate": START}, {"startDate": "2023-02-29"},
                          {"endDate": "2024-2-29"}):
                with self.subTest(path=path, invalid=dates):
                    self.assertEqual(client.call(path, **dates)[0], 400)

    def test_publication_stats(self):
        owner, _ = self.student("statowner")
        applicant, _ = self.student("statapp")
        stamps, ids = {}, {}
        records = [("handed", START, "FOUND"), ("legacy", START, "FOUND"), ("closed", END, "FOUND"),
                   ("reopened", END, "FOUND"), ("pending", END, "FOUND"), ("rejected", END, "FOUND"),
                   ("lost", END, "LOST")]
        for label, day, kind in records:
            item_id = self.item(owner, label, kind=kind, time="2023-11-20 10:00:00")
            ids[label] = item_id
            stamps[item_id] = f"{day} {'00:00:00' if day == START else '23:59:59'}"
            if label != "pending":
                self.approve(item_id, passed=label != "rejected")
        for label in ("handed", "closed"):
            claim_id = self.claim(applicant, ids[label])["id"]
            self.ok(self.admin, f"/api/admin/claims/{claim_id}/review", "POST", {"pass": True})
            if label == "handed":
                self.ok(self.admin, f"/api/admin/claims/{claim_id}/handover", "POST")
            else:
                self.ok(self.admin, f"/api/admin/claims/{claim_id}/revoke", "POST", opinion="验收撤销")
        for label in ("closed", "reopened"):
            self.ok(owner, f"/api/items/{ids[label]}/close", "POST")
        self.ok(owner, f"/api/items/{ids['reopened']}/reopen", "POST")
        self.approve(ids["reopened"])
        self.ok(owner, f"/api/items/{ids['reopened']}/close", "POST")
        self.ok(owner, f"/api/items/{ids['reopened']}/reopen", "POST")
        self.stamp(stamps, ids["legacy"])
        for dates, counts in [({"startDate": START, "endDate": END}, (4, 1, 25)),
                              ({"endDate": START}, (2, 1, 50)),
                              ({"startDate": END, "endDate": END}, (2, 0, 0)),
                              ({"startDate": "2099-01-01"}, (0, 0, None))]:
            with self.subTest(dates=dates):
                self.expect_stats(self.ok(self.admin, "/api/admin/statistics", **dates), counts)
        with self.subTest(case="趋势按发布日归组，交接在查询时点计入"):
            stats = self.ok(self.admin, "/api/admin/statistics", startDate=START, endDate=END)
            self.assertEqual(stats.get("trend"), [{"date": START, "publishedCount": 2, "completedCount": 1},
                                                  {"date": END, "publishedCount": 2, "completedCount": 0}])

    def expect_stats(self, stats, counts):
        legacy_fields = {"publicFoundCount", "claimedFoundCount", "pendingClaimCount", "categoryCounts", "locationCounts"}
        self.assertTrue(legacy_fields.issubset(stats), "原统计字段缺失")
        self.assertEqual(stats.get("eligibleFoundCount"), counts[0])
        self.assertEqual(stats.get("completedFoundCount"), counts[1])
        self.assertIn("completionRate", stats)
        if counts[2] is None:
            self.assertIsNone(stats["completionRate"])
        else:
            self.assertTrue(math.isclose(stats["completionRate"], counts[2], abs_tol=0.01), stats["completionRate"])

    def test_text_claim_compatibility_and_evidence(self):
        owner, _ = self.student("owner")
        applicant, applicant_credentials = self.student("applicant")
        other, _ = self.student("other")
        borrower, _ = self.student("borrower")
        item_id = self.item(owner, "证据测试")
        self.approve(item_id)
        with self.subTest(case="文本申请向后兼容，evidenceId 可空"):
            text = self.claim(other, item_id)
            self.assertEqual(text.get("proof"), PROOF["proof"])
            self.assertIsNone(text.get("evidenceId"))
        for payload, name, mime in [(b"not an image", "fake.png", "image/png"),
                                    (b"", "empty.png", "image/png"),
                                    (image_bytes("GIF"), "real.gif", "image/gif"),
                                    (image_bytes("PNG") + bytes(5 * 1024 * 1024), "large.png", "image/png")]:
            with self.subTest(invalid=name):
                status, reply_mime, body = applicant.upload(payload, name, mime)
                code = json.loads(body).get("code", status) if reply_mime == "application/json" else status
                self.assertIn(code, {400, 413, 415, 422})
        png_id, jpeg_id = None, None
        for kind in ("PNG", "JPEG"):
            with self.subTest(accepted=kind):
                ext = "png" if kind == "PNG" else "jpg"
                status, mime, body = applicant.upload(image_bytes(kind), f"wallet.{ext}", f"image/{kind.lower()}")
                self.assertEqual((status, mime), (200, "application/json"))
                result = json.loads(body)
                self.assertEqual(result.get("code"), 0)
                evidence = result["data"]
                self.assertIsNotNone(evidence.get("evidenceId"))
                self.assertFalse(set(evidence) & {"url", "path", "imageUrl", "filePath"})
                if kind == "PNG":
                    png_id = evidence["evidenceId"]
                else:
                    jpeg_id = evidence["evidenceId"]
        if png_id is None or jpeg_id is None:
            self.skipTest("缺少上传证据 ID；其余访问和关联断言等待上传接口")
        with self.subTest(case="上传需登录，管理员只能查看已关联证据"):
            status, mime, body = self.guest.upload(image_bytes("PNG"), "wallet.png", "image/png")
            code = json.loads(body).get("code", status) if mime == "application/json" else status
            self.assertEqual(code, 401)
            self.expect_denied(self.admin, f"/api/claim-evidence/{jpeg_id}")
        with self.subTest(case="申请不能关联他人证据"):
            code, _ = borrower.call(f"/api/items/{item_id}/claims", "POST", PROOF | {"evidenceId": jpeg_id})
            self.assertIn(code, {400, 403, 404, 422})
        claim = self.claim(applicant, item_id, evidenceId=png_id)
        with self.subTest(case="申请人和管理员 VO 返回证据 ID"):
            self.assertEqual(claim.get("evidenceId"), png_id)
            claim_id = claim["id"]
            self.assertEqual(self.ok(self.admin, f"/api/admin/claims/{claim_id}").get("evidenceId"), png_id)
            mine = next(row for row in self.ok(applicant, "/api/me/claims") if row["id"] == claim_id)
            self.assertEqual(mine.get("evidenceId"), png_id)
        with self.subTest(case="申请人和管理员可读取，其他用户及发布者不可读"):
            for client in (applicant, self.admin):
                self.expect_image(client, png_id, PNG, "image/png")
            for client in (self.guest, other, owner):
                self.expect_denied(client, f"/api/claim-evidence/{png_id}")
            self.expect_image(applicant, jpeg_id, JPEG, "image/jpeg")
            status, mime, body = self.guest.fetch(f"/uploads/{png_id}.png")
            self.assertFalse(mime.startswith("image/") or body.startswith(PNG))
            if status < 400:
                self.assertEqual(mime, "application/json")
                result = json.loads(body)
                self.assertGreaterEqual(result["code"], 400)
                self.assertIsNone(result.get("data"))
        self.state["evidence"] = {"applicant": applicant_credentials, "id": png_id, "claim": claim["id"]}

    def expect_denied(self, client, path):
        status, mime, body = client.fetch(path)
        code = json.loads(body).get("code", status) if mime == "application/json" else status
        self.assertIn(code, {401, 403, 404}, f"{path} 未拒绝读取")

    def expect_image(self, client, evidence_id, signature, content_type):
        status, mime, body = client.fetch(f"/api/claim-evidence/{evidence_id}")
        self.assertEqual((status, mime), (200, content_type))
        self.assertTrue(body.startswith(signature))

    def test_color_scores(self):
        student, credentials = self.student("match")
        source = self.item(student, "特征光斑", kind="LOST", location=self.prefix)
        unknown_source = self.item(student, "特征光斑", kind="LOST", location=self.prefix, color="未知")
        candidates = {label: self.item(student, "特征光斑", location=self.prefix, color=color)
                      for label, color in [("same", "棕色"), ("different", "蓝色"), ("missing", None), ("unknown", "未知")]}
        boundary = self.item(student, "阈值边界", title="thresholdbeacon", location=self.prefix, color="蓝色")
        below = self.item(student, "低于阈值", title="thresholdsignal", location=self.prefix, color="蓝色",
                          time="2024-02-26 12:00:00")
        for candidate in candidates.values():
            self.approve(candidate)
        for candidate in (boundary, below):
            self.approve(candidate)
        scores = self.scores(student, source)
        with self.subTest(case="匹配列表兼容且颜色改变实质分数"):
            self.assertGreater(scores[candidates["same"]], scores[candidates["different"]])
            self.assertGreater(scores[candidates["same"]], scores[candidates["missing"]])
            self.assertGreater(scores[candidates["same"]], scores[candidates["unknown"]])
        with self.subTest(case="两边均未知也不加颜色分"):
            unknown_scores = self.scores(student, unknown_source)
            self.assertEqual(unknown_scores[candidates["unknown"]], unknown_scores[candidates["missing"]])
        with self.subTest(case="默认阈值包含 60 分，低于 60 分排除"):
            self.assertEqual(scores.get(boundary), 60)
            self.assertNotIn(below, scores)
        self.state["match"] = {"credentials": credentials, "source": source, "scores": scores, "candidates": candidates}

    def scores(self, student, item_id):
        matches = self.ok(student, f"/api/items/{item_id}/matches")
        self.assertIsInstance(matches, list)
        self.assertLessEqual(len(matches), 5)
        self.assertEqual([row["score"] for row in matches], sorted((row["score"] for row in matches), reverse=True))
        self.assertTrue(all({"itemId", "title", "type", "score", "reasons"}.issubset(row) for row in matches))
        return {row["itemId"]: row["score"] for row in matches}

    def test_restarted_configured_threshold(self):
        match = self.state["match"]
        client = self.login(**match["credentials"])
        scores = self.scores(client, match["source"])
        threshold = self.args.expected_threshold
        self.assertTrue(any(score < threshold for score in match["scores"].values()))
        self.assertTrue(any(score >= threshold for score in match["scores"].values()))
        for candidate in match["candidates"].values():
            previous = match["scores"][str(candidate)]
            with self.subTest(candidate=candidate, previous_score=previous):
                self.assertEqual(scores.get(candidate), previous if previous >= threshold else None)
        code, data = client.call("/api/items/match-config")
        if code == 0:
            self.assertEqual(data.get("minScore"), threshold)

    def test_restarted_database_and_evidence(self):
        evidence = self.state["evidence"]
        applicant = self.login(**evidence["applicant"])
        with self.subTest(case="重启后证据关联、二进制图片和鉴权持久化"):
            claim = self.ok(self.admin, f"/api/admin/claims/{evidence['claim']}")
            self.assertEqual(claim.get("evidenceId"), evidence["id"])
            self.expect_image(applicant, evidence["id"], PNG, "image/png")
            self.expect_image(self.admin, evidence["id"], PNG, "image/png")
            self.expect_denied(self.guest, f"/api/claim-evidence/{evidence['id']}")
        with self.subTest(case="重启后历史统计持久化"):
            self.expect_stats(self.ok(self.admin, "/api/admin/statistics", startDate=START, endDate=END), (4, 1, 25))

    def test_browser_flow(self):
        from playwright.sync_api import expect, sync_playwright

        owner, _ = self.student("uiowner")
        _, credentials = self.student("uiapp")
        first = self.item(owner, "浏览器签到钱包", time=f"{START} 00:00:00")
        second = self.item(owner, "浏览器超期钱包", time="2024-03-01 00:00:00")
        for item_id in (first, second):
            self.approve(item_id)

        def go(page, route):
            page.goto(f"{self.guest.base}/#{route}")
            page.wait_for_load_state("networkidle")

        def login(page, account):
            go(page, "/login")
            form = page.locator("#login-form")
            form.locator('[name="username"]').fill(account["username"])
            form.locator('[name="password"]').fill(account["password"])
            form.locator('button[type="submit"]').click()
            page.wait_for_url("**/#/items")

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            student_page, admin_page = browser.new_page(), browser.new_page()
            login(student_page, credentials)
            login(admin_page, self.credentials)
            go(student_page, "/items")
            form = student_page.locator("#filter-form")
            form.locator('[name="keyword"]').fill(self.prefix)
            form.locator('[name="startDate"]').fill(START)
            form.locator('[name="endDate"]').fill(END)
            form.locator('button[type="submit"]').click()
            student_page.wait_for_url(re.compile(r"[?&]endDate=" + END))
            expect(student_page.get_by_role("link", name=f"{self.prefix} 浏览器签到钱包", exact=True)).to_be_visible()
            expect(student_page.get_by_role("link", name=f"{self.prefix} 浏览器超期钱包", exact=True)).to_have_count(0)
            go(admin_page, "/admin")
            dashboard = admin_page.locator("#dashboard-filter")
            dashboard.locator('[name="startDate"]').fill(START)
            dashboard.locator('[name="endDate"]').fill(END)
            dashboard.locator('button[type="submit"]').click()
            expect(admin_page.locator(".completion-kpi strong")).to_have_text("25%")
            expect(admin_page.get_by_role("region", name="每日发布和已交接趋势")).to_contain_text(END)

            go(student_page, f"/items/{first}")
            student_page.locator('[data-act="claim"]').click()
            student_page.locator('[name="proof"]').fill(PROOF["proof"])
            student_page.locator('[name="answer"]').fill(PROOF["answer"])
            student_page.locator("#claim-evidence").set_input_files({"name": "wallet.png", "mimeType": "image/png",
                                                                     "buffer": image_bytes("PNG")})
            with student_page.expect_response(lambda response: response.url.endswith(f"/api/items/{first}/claims")) as sent:
                student_page.locator("[data-submit]").click()
            self.assertEqual(sent.value.json().get("code"), 0)
            evidence_id = sent.value.json()["data"]["evidenceId"]
            go(student_page, "/my/claims")
            student_page.locator(".claim-disclosure summary").click()
            with student_page.expect_response(lambda response: response.url.endswith(f"/api/claim-evidence/{evidence_id}")) as preview:
                student_page.locator(f'[data-evidence-id="{evidence_id}"]').click()
            token = student_page.evaluate("localStorage.getItem('sf.token')")
            self.assertTrue(token)
            self.assertTrue(preview.value.request.header_value("Authorization") == token, "凭证请求未携带当前会话令牌")
            image = student_page.get_by_role("img", name="认领凭证图片")
            expect(image).to_have_attribute("src", re.compile(r"^blob:"))
            student_page.wait_for_function("document.querySelector('.evidence-preview img')?.naturalWidth > 0")

            match = self.state["match"]
            match_page = browser.new_page()
            login(match_page, match["credentials"])
            go(match_page, f"/items/{match['source']}")
            expect(match_page.locator(".match-list .reason-color").first).to_contain_text("颜色")
            browser.close()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sandbox", type=Path, required=True, help="隔离运行副本根目录，包含 .local")
    parser.add_argument("--app-port", type=int, required=True)
    parser.add_argument("--database-port", type=int, required=True)
    parser.add_argument("--phase", choices=("features", "browser", "restarted"), default="features")
    parser.add_argument("--expected-threshold", type=int, help="重启后配置的最低匹配分，必须跨过部分原候选")
    args = parser.parse_args()
    args.sandbox = args.sandbox.resolve()
    if args.sandbox.drive.upper() != "D:" or not any(part.startswith("School-Finding-qa-") for part in args.sandbox.parts):
        parser.error("只允许 D 盘独立 School-Finding-qa- 目录")
    if args.app_port in {8080, 8083, 8084} or args.database_port == 3307:
        parser.error("不可连接日常应用、预览端口或现有 MySQL")
    local = args.sandbox / ".local"
    for path, port in [(local / f"app-{args.app_port}-process.json", args.app_port),
                       (local / "mysql/process.json", args.database_port)]:
        if read_json(path)["Port"] != port:
            parser.error(f"端口与隔离副本进程状态不一致：{path.name}")
    Acceptance.args = args
    Acceptance.credentials = dict(line.split("=", 1) for line in
                                  (local / "admin-credentials.txt").read_text(encoding="utf-8-sig").splitlines()
                                  if line.startswith(("username=", "password=")))
    state_path = local / "qa-four-features-state.json"
    if args.phase == "features":
        Acceptance.state = {}
        names = ("test_date_boundaries_and_pagination", "test_publication_stats",
                 "test_text_claim_compatibility_and_evidence", "test_color_scores")
    elif args.phase == "browser":
        Acceptance.state = read_json(state_path)
        names = ("test_browser_flow",)
    else:
        Acceptance.state = read_json(state_path)
        names = ("test_restarted_database_and_evidence",)
        if args.expected_threshold is not None:
            names += ("test_restarted_configured_threshold",)
    result = unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(Acceptance(name) for name in names))
    if args.phase == "features":
        state_path.write_text(json.dumps(Acceptance.state), encoding="utf-8")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
