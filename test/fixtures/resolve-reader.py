"""Exercise the actual Python adapter without starting Resolve or opening a project."""

from pathlib import Path
import runpy
from unittest.mock import Mock

reader = runpy.run_path(str(Path(__file__).resolve().parents[2] / "src/main/resolve-reader.py"))["Reader"]()
app = Mock()
app.GetCurrentPage.return_value = "fairlight"
timeline = app.GetProjectManager().GetCurrentProject().GetCurrentTimeline()
timeline.GetUniqueId.return_value = "A"
timeline.GetCurrentTimecode.return_value = "00:01:02;12"
assert reader.read(app) == {"timecode": "00:01:02;12", "motion": "unknown"}
assert reader.read(app)["motion"] == "still"
timeline.GetCurrentTimecode.return_value = "00:01:03;13"
assert reader.read(app)["motion"] == "changed"
timeline.GetUniqueId.return_value = "B"
assert reader.read(app)["motion"] == "unknown"
app.GetCurrentPage.return_value = "media"
assert reader.read(app) is None
app.GetCurrentPage.return_value = "edit"
timeline.GetCurrentTimecode.return_value = "invalid"
assert reader.read(app) is None
assert reader.read(None) is None
print("Resolve adapter verified with synthetic timelines")
