import logging
import sys
import json
from typing import Any

# Стандартные атрибуты LogRecord; всё остальное в record.__dict__ пришло из extra={...}.
_STD_ATTRS = frozenset(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {"message", "asctime", "taskName"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        log_obj: dict[str, Any] = {
            "timestamp": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "message": record.getMessage(),
            "logger": record.name,
        }
        if hasattr(record, "request_id"):
            log_obj["request_id"] = record.request_id
        if hasattr(record, "path"):
            log_obj["path"] = record.path
        if hasattr(record, "method"):
            log_obj["method"] = record.method
        if hasattr(record, "ip"):
            log_obj["ip"] = record.ip
        if record.exc_info:
            log_obj["exception"] = self.formatException(record.exc_info)
        for k, v in record.__dict__.items():
            if k in _STD_ATTRS or k in log_obj or k.startswith("_"):
                continue
            log_obj[k] = v if isinstance(v, (str, int, float, bool, type(None), list, dict)) else str(v)
        return json.dumps(log_obj, ensure_ascii=False, default=str)


def setup_logging(debug: bool = False) -> None:
    level = logging.DEBUG if debug else logging.INFO
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.setLevel(level)
    root.handlers.clear()
    root.addHandler(handler)
    logging.getLogger("uvicorn.access").handlers = []
    logging.getLogger("uvicorn.access").propagate = True
