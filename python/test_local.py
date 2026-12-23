import os, tempfile, unittest, asyncio
from pathlib import Path
import researchspace as rs
import analysis_tools as at


class Test(unittest.TestCase):
    def setUp(self):
        self.sandbox = tempfile.TemporaryDirectory()
        rs.HOME = Path(self.sandbox.name)
        os.environ["RS_HOME"] = str(rs.HOME)

    def tearDown(self):
        self.sandbox.cleanup()

    def test_sdk(self):
        run = rs.init(
            "Test",
            "baseline",
            config={"seed": 42},
            dataset="sim",
            split="test",
            protocol="fixed",
        )
        run.log({"epoch": 1, "IDF1": 28})
        run.log({"epoch": 2, "IDF1": 32})
        run.finish()
        self.assertEqual(rs.read(run.id)["metrics"]["IDF1"], 32)
        self.assertEqual(len(rs.read(run.id)["series"]), 2)
        with self.assertRaises(ValueError):
            with rs.init("Test", "bad") as trial:
                raise ValueError("failed")
        self.assertEqual(len(list(rs.records("failure"))), 1)

    def test_leak(self):
        for x in ["train", "val"]:
            folder = rs.HOME / x
            folder.mkdir()
            (folder / "1.jpg").write_bytes(b"duplicate")
        result = at.inspect(rs.HOME)
        self.assertEqual(len(result["leakage"]), 1)
        self.assertEqual(len(result["counts"]), 1)

    def test_tracks(self):
        a = rs.HOME / "gt.txt"
        b = rs.HOME / "pred.txt"
        a.write_text("1,1,1,1,20,20\n2,1,1,1,20,20")
        b.write_text("1,1,1,1,20,20\n2,2,1,1,20,20")
        self.assertEqual(at.diagnose(a, b)[0]["IDSW"], [[1, 1, 2]])
        self.assertEqual(at.trajectory(a, a)["ADE"], 0)

    def test_mcp(self):
        from mcp_client import connect

        self.assertIn("search_papers", asyncio.run(connect()))
        asyncio.run(connect("create_task", dict(title="Test", date="2026-12-01")))
        self.assertEqual(next(rs.records("task"))["title"], "Test")

    def test_paper(self):
        import pymupdf

        f = rs.HOME / "test.pdf"
        with pymupdf.open() as doc:
            doc.new_page().insert_text((60, 100), "A Test Paper on Motion and Tracking")
            doc.save(f)
        self.assertEqual(rs.import_pdf(f)["id"], rs.import_pdf(f)["id"])
        self.assertIn("Motion", next(rs.records("paper"))["pages"][0])


if __name__ == "__main__":
    unittest.main()
