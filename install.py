"""Installer for the kiosk WeeWX skin."""

import os

from setup import ExtensionInstaller

# Directory (relative to this install.py, i.e. the archive root) that holds the
# skin tree copied into WeeWX's SKIN_ROOT.
SKIN_SOURCE_DIR = "skins/kiosk"

# Editor/OS noise that should never be shipped.
_SKIP_NAMES = {".DS_Store", "Thumbs.db"}


def _skin_files():
    """Build the ExtensionInstaller file list by walking the skin tree.

    Returns a list of (destination_dir, [source_files]) tuples where every
    path is relative to the archive root, so new files added under
    skins/kiosk/ are picked up automatically and can't be forgotten.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    skin_root = os.path.join(here, SKIN_SOURCE_DIR)

    file_list = []
    for dirpath, dirnames, filenames in os.walk(skin_root):
        dirnames.sort()
        files = sorted(name for name in filenames if name not in _SKIP_NAMES)
        if not files:
            continue
        # Destination/source paths are relative to the archive root and use
        # forward slashes (WeeWX joins them as POSIX-style relative paths).
        rel_dir = os.path.relpath(dirpath, here).replace(os.sep, "/")
        sources = ["%s/%s" % (rel_dir, name) for name in files]
        file_list.append((rel_dir, sources))

    file_list.sort(key=lambda entry: entry[0])
    # Search list extension that makes the forecast extension optional.
    file_list.append(("bin/user", ["bin/user/kiosk_forecast.py"]))
    return file_list


def loader():
    return KioskInstaller()


class KioskInstaller(ExtensionInstaller):
    def __init__(self):
        super(KioskInstaller, self).__init__(
            version="0.1.1",
            name="kiosk",
            description="Big-screen weather display skin for WeeWX",
            author="Warren Gill",
            author_email="",
            files=_skin_files(),
            config={
                "StdReport": {
                    "kiosk": {
                        "skin": "kiosk",
                        "HTML_ROOT": "kiosk",
                        "enable": "true",
                        "Extras": {
                            "weather_link": "/",
                            "weather_data_url": "data/weather.json",
                            "curves_data_url": "data/curves.json",
                            "forecast_data_url": "data/forecast.json",
                        },
                    }
                }
            },
        )
