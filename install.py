"""Installer for the kiosk WeeWX skin."""

from setup import ExtensionInstaller


def loader():
    return KioskInstaller()


def _skin_files():
    return [
        ("skins/kiosk", [
            "skin.conf",
            "index.html.tmpl",
        ]),
        ("skins/kiosk/assets", [
            "assets/weather.json.tmpl",
            "assets/curves.json.tmpl",
            "assets/forecast.json.tmpl",
        ]),
        ("skins/kiosk/css", [
            "css/carousel.css",
            "css/weather-icons.css",
            "css/weather-icons.min.css",
            "css/weather-icons-wind.css",
            "css/weather-icons-wind.min.css",
        ]),
        ("skins/kiosk/font", [
            "font/weathericons-regular-webfont.eot",
            "font/weathericons-regular-webfont.svg",
            "font/weathericons-regular-webfont.ttf",
            "font/weathericons-regular-webfont.woff",
            "font/weathericons-regular-webfont.woff2",
        ]),
        ("skins/kiosk/js", [
            "js/charts.js",
            "js/appConfig.js.tmpl",
        ]),
    ]


class KioskInstaller(ExtensionInstaller):
    def __init__(self):
        super(KioskInstaller, self).__init__(
            version="0.1.0",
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
                            "weather_data_url": "assets/weather.json",
                            "curves_data_url": "assets/curves.json",
                            "forecast_data_url": "assets/forecast.json",
                        },
                    }
                }
            },
        )