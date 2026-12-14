"""Read the active timeline on request. Only the timecode leaves this process."""

import json
import os
import re
import sys
import time
from pathlib import Path


def load_api():
    modules = Path(os.environ["PROGRAMDATA"]) / "Blackmagic Design/DaVinci Resolve/Support/Developer/Scripting/Modules"
    sys.path.append(str(modules))
    import DaVinciResolveScript
    return DaVinciResolveScript


class Reader:
    def __init__(self):
        self.previous = None

    def read(self, resolve):
        if not resolve or resolve.GetCurrentPage() not in ("cut", "edit", "color", "fairlight", "deliver"):
            self.previous = None
            return None
        project = resolve.GetProjectManager().GetCurrentProject()
        timeline = project and project.GetCurrentTimeline()
        code = timeline and timeline.GetCurrentTimecode()
        if not isinstance(code, str) or not re.fullmatch(r"[0-9]{2}:[0-5][0-9]:[0-5][0-9][:;][0-9]{2,3}", code):
            self.previous = None
            return None
        identity = timeline.GetUniqueId()
        now = time.monotonic()
        motion = "unknown"
        if identity and self.previous and self.previous[0] == identity and now - self.previous[2] <= 2:
            motion = "still" if code == self.previous[1] else "changed"
        self.previous = (identity, code, now)
        return {"timecode": code, "motion": motion}


def main():
    api = load_api()
    reader = Reader()
    app = None
    for line in sys.stdin:
        if line.strip() != "read":
            break
        try:
            if app is None:
                app = api.scriptapp("Resolve")
            result = reader.read(app)
        except Exception:
            app = None
            reader.previous = None
            result = None
        print(json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
