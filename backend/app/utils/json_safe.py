import math
from typing import Any

import numpy as np


def to_json_safe(value: Any):
    if value is None:
        return None

    if isinstance(value, dict):
        return {str(k): to_json_safe(v) for k, v in value.items()}

    if isinstance(value, (list, tuple, set)):
        return [to_json_safe(v) for v in value]

    if isinstance(value, np.ndarray):
        return to_json_safe(value.tolist())

    if isinstance(value, (np.integer,)):
        return int(value)

    if isinstance(value, (np.floating, float)):
        v = float(value)
        return v if math.isfinite(v) else None

    if isinstance(value, (np.bool_,)):
        return bool(value)

    return value

