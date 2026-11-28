"""Optional forecast support for the kiosk skin.

The kiosk skin always lists this class in its search_list_extensions. If the
forecast extension (user.forecast) is installed, this passes its
ForecastVariables through, so templates get $forecast exactly as if
user.forecast.ForecastVariables had been listed directly. If it is not
installed, or fails to load, this adds nothing: $forecast stays undefined, the
forecast template emits {"available": false}, and the rest of the skin still
renders. Listing user.forecast.ForecastVariables directly would instead make
the whole report fail when the forecast extension is missing.
"""

import logging

from weewx.cheetahgenerator import SearchList

log = logging.getLogger(__name__)

try:
    from user.forecast import ForecastVariables
    _import_error = None
except Exception as e:  # ImportError, or an error inside user.forecast itself
    ForecastVariables = None
    _import_error = e

# Report generation runs every archive interval; only log each problem once
# per process.
_logged = set()


def _log_once(level, msg):
    if msg not in _logged:
        _logged.add(msg)
        log.log(level, msg)


class KioskForecast(SearchList):
    """Pass through user.forecast.ForecastVariables if available."""

    def __init__(self, generator):
        super().__init__(generator)
        self._fv = None
        if ForecastVariables is None:
            _log_once(logging.INFO,
                      "forecast extension not available (%s); "
                      "kiosk forecast slide disabled" % _import_error)
            return
        try:
            self._fv = ForecastVariables(generator)
        except Exception as e:
            _log_once(logging.ERROR,
                      "could not initialize forecast variables: %s; "
                      "kiosk forecast slide disabled" % e)

    def get_extension_list(self, timespan, db_lookup):
        if self._fv is None:
            return []
        return self._fv.get_extension_list(timespan, db_lookup)
