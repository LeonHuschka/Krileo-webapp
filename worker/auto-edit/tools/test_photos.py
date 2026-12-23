"""Run with python -m unittest discover -s worker/auto-edit/tools."""
from pathlib import Path
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

import photos


class PhotoTiming(unittest.TestCase):
    def setUp(self):
        labels = ["Reinigung", "Massage", "Pflege"]
        self.items = [dict(first=i, last=i, label=label, photo="take", take=1, at=i)
                      for i, label in enumerate(labels)]
        self.plan = {"lists": [{"position": "above", "items": self.items}]}
        self.spans = {0: (1., 2.4), 1: (2.5, 3.1), 2: (3.4, 4.)}
        self.frame = Image.new("RGB", (1080, 1920))

    def test_onsets_and_common_exit(self):
        samples = np.full(8000*6, 800, dtype="<i2")
        samples[9200:13600] = 0  # pause between the previous syllable and word
        art = Image.new("RGBA", (60, 60), "white")
        with patch.object(photos.subprocess, "check_output", return_value=samples.tobytes()), \
             patch.object(photos, "photograph", return_value=(self.frame, "Take 1")), \
             patch.object(photos, "card", return_value=art):
            groups, _ = photos.prepare(Path("."), self.plan, [], self.spans, 6, None)
        self.assertAlmostEqual(self.spans[0][0], 1.7, places=1)
        for t, count in [(1.4, 0), (2., 1), (2.9, 2), (3.8, 3), (4.9, 0)]:
            rendered = self.frame.copy()
            photos.paint(rendered, t, groups)
            visible = sum(bool(rendered.getpixel(p)[0]) for p in [(223,368),(540,340),(857,368)])
            self.assertEqual(visible, count)

    def test_text_suppression(self):
        for mode in ["introOnly", "none"]:
            plan = dict(self.plan, textMode=mode)
            self.assertEqual(photos.prepare(Path("."), plan, [], self.spans, 6, None), ([], []))

    def test_unlisted_source_is_never_fetched(self):
        with patch.object(photos.subprocess, "run") as fetch:
            with self.assertRaises(ValueError):
                photos.photograph(Path("."), [], {"photo": "missing"}, set())
            fetch.assert_not_called()
