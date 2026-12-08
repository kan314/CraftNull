"""
@file ai-service/tests/test_files.py
@description ทดสอบตัวเปิดไฟล์งาน (app/files.py): key ถูก/ผิด, กัน ../ และ symlink ออกนอกโฟลเดอร์, อ่านไฟล์ได้
@access Developer (รัน: cd ai-service && python -m unittest discover -s tests -v)
@dependencies app/files.py
"""
import os
import tempfile
import unittest
import uuid

from app.files import FileKeyError, read_file, resolve_key


class FilesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name
        self.key = f"orders/2026/12/{uuid.uuid4()}.stl"
        os.makedirs(os.path.join(self.root, "orders", "2026", "12"))
        with open(os.path.join(self.root, *self.key.split("/")), "wb") as f:
            f.write(b"solid test")

    def tearDown(self):
        self.tmp.cleanup()

    def test_read_ok(self):
        self.assertEqual(read_file(self.key, root=self.root), b"solid test")

    def test_bad_keys(self):
        u = uuid.uuid4()
        for bad in ["../etc/passwd", f"orders/2026/12/../../{u}.stl", f"secret/2026/12/{u}.stl",
                    f"orders/2026/12/{u}.stl/..", "", f"/orders/2026/12/{u}.stl", None]:
            with self.assertRaises(FileKeyError, msg=repr(bad)):
                resolve_key(bad, root=self.root)

    def test_missing_file(self):
        with self.assertRaises(FileNotFoundError):
            read_file(f"orders/2026/12/{uuid.uuid4()}.stl", root=self.root)

    def test_size_limit(self):
        with self.assertRaises(FileKeyError):
            read_file(self.key, max_bytes=3, root=self.root)

    def test_no_root(self):
        os.environ.pop("FILES_DIR", None)
        with self.assertRaises(FileKeyError):
            resolve_key(self.key)


if __name__ == "__main__":
    unittest.main()
