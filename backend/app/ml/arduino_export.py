import re
from typing import Any

import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]", "_", name or "feature")
    if not cleaned:
        cleaned = "feature"
    if cleaned[0].isdigit():
        cleaned = f"f_{cleaned}"
    return cleaned


def _to_c_float(v: Any) -> str:
    try:
        f = float(v)
    except Exception:
        f = 0.0
    if not np.isfinite(f):
        f = 0.0
    return f"{f:.8f}f"


def _generate_tree_regressor_fn(tree_model: DecisionTreeRegressor, fn_name: str) -> str:
    t = tree_model.tree_
    lines: list[str] = [f"float {fn_name}(const float x[]) {{"]  # C++

    def emit(node: int, indent: int):
        sp = "  " * indent
        left = int(t.children_left[node])
        right = int(t.children_right[node])
        if left == -1 and right == -1:
            val = float(t.value[node][0][0])
            lines.append(f"{sp}return {_to_c_float(val)};")
            return
        feat = int(t.feature[node])
        thr = float(t.threshold[node])
        lines.append(f"{sp}if (x[{feat}] <= {_to_c_float(thr)}) {{")
        emit(left, indent + 1)
        lines.append(f"{sp}}} else {{")
        emit(right, indent + 1)
        lines.append(f"{sp}}}")

    emit(0, 1)
    lines.append("}")
    return "\n".join(lines)


def _generate_tree_classifier_index_fn(tree_model: DecisionTreeClassifier, fn_name: str) -> str:
    t = tree_model.tree_
    lines: list[str] = [f"int {fn_name}(const float x[]) {{"]  # C++

    def emit(node: int, indent: int):
        sp = "  " * indent
        left = int(t.children_left[node])
        right = int(t.children_right[node])
        if left == -1 and right == -1:
            counts = t.value[node][0]
            cls_idx = int(np.argmax(counts))
            lines.append(f"{sp}return {cls_idx};")
            return
        feat = int(t.feature[node])
        thr = float(t.threshold[node])
        lines.append(f"{sp}if (x[{feat}] <= {_to_c_float(thr)}) {{")
        emit(left, indent + 1)
        lines.append(f"{sp}}} else {{")
        emit(right, indent + 1)
        lines.append(f"{sp}}}")

    emit(0, 1)
    lines.append("}")
    return "\n".join(lines)


def _generate_model_code(model: Any, task: str):
    # Returns tuple (code, predict_call, classifier_labels)
    if isinstance(model, (LinearRegression, Ridge)):
        coef = np.asarray(model.coef_, dtype=float).ravel()
        intercept = float(np.asarray(model.intercept_, dtype=float).ravel()[0]) if np.asarray(model.intercept_).shape else float(model.intercept_)
        body = [
            "float predict_value(const float x[]) {",
            f"  float y = {_to_c_float(intercept)};",
        ]
        for i, c in enumerate(coef):
            body.append(f"  y += {_to_c_float(c)} * x[{i}];")
        body.append("  return y;")
        body.append("}")
        return "\n".join(body), "predict_value(x)", None

    if isinstance(model, DecisionTreeRegressor):
        code = _generate_tree_regressor_fn(model, "predict_value")
        return code, "predict_value(x)", None

    if isinstance(model, DecisionTreeClassifier):
        labels = [str(v) for v in model.classes_.tolist()]
        code = _generate_tree_classifier_index_fn(model, "predict_class_index")
        return code, "predict_class_index(x)", labels

    if isinstance(model, RandomForestRegressor):
        funcs = []
        calls = []
        for idx, est in enumerate(model.estimators_):
            fn = f"tree_reg_{idx}"
            funcs.append(_generate_tree_regressor_fn(est, fn))
            calls.append(f"{fn}(x)")
        code = "\n\n".join(funcs) + "\n\nfloat predict_value(const float x[]) {\n"
        if calls:
            code += f"  float sum = {' + '.join(calls)};\n"
            code += f"  return sum / {_to_c_float(len(calls))};\n"
        else:
            code += "  return 0.0f;\n"
        code += "}"
        return code, "predict_value(x)", None

    if isinstance(model, RandomForestClassifier):
        labels = [str(v) for v in model.classes_.tolist()]
        n_classes = len(labels)
        funcs = []
        for idx, est in enumerate(model.estimators_):
            fn = f"tree_cls_{idx}"
            funcs.append(_generate_tree_classifier_index_fn(est, fn))
        code = "\n\n".join(funcs)
        code += f"\n\nint predict_class_index(const float x[]) {{\n  int votes[{max(n_classes,1)}] = {{0}};\n"
        for idx, _ in enumerate(model.estimators_):
            code += f"  votes[tree_cls_{idx}(x)]++;\n"
        code += "  int best_idx = 0;\n  int best_votes = votes[0];\n"
        code += f"  for (int i = 1; i < {max(n_classes,1)}; i++) {{ if (votes[i] > best_votes) {{ best_votes = votes[i]; best_idx = i; }} }}\n"
        code += "  return best_idx;\n}"
        return code, "predict_class_index(x)", labels

    raise ValueError(f"Unsupported model type for Arduino export: {type(model).__name__}")


def generate_arduino_sketch(
    model: Any,
    task: str,
    feature_names: list[str],
    board: str,
    entity_id: str,
    predicted_attr: str,
    orion_url: str,
    fiware_service: str | None,
    fiware_servicepath: str | None,
    auth_token: str | None,
    wifi_ssid: str,
    wifi_password: str,
) -> str:
    board_normalized = (board or "esp32").strip().lower()
    wifi_include = "<WiFiNINA.h>" if "nano" in board_normalized else "<WiFi.h>"

    safe_features = [_safe_name(n) for n in (feature_names or [])]
    if not safe_features:
        safe_features = ["f0"]

    model_code, predict_call, class_labels = _generate_model_code(model, task)

    header_lines = []
    if fiware_service:
        header_lines.append('  http.addHeader("Fiware-Service", FIWARE_SERVICE);')
    if fiware_servicepath:
        header_lines.append('  http.addHeader("Fiware-ServicePath", FIWARE_SERVICEPATH);')
    if auth_token:
        header_lines.append('  http.addHeader("X-Auth-Token", AUTH_TOKEN);')
    headers_block = "\n".join(header_lines) if header_lines else "  // Optional FIWARE headers can be added here."

    sensor_readers = []
    for idx, feat in enumerate(safe_features):
        sensor_readers.append(
            f"float read_{feat}() {{\n"
            f"  // TODO: replace with real sensor read for '{feature_names[idx] if idx < len(feature_names) else feat}'.\n"
            f"  // Example: return analogRead(A{idx}) * (3.3f / 1023.0f);\n"
            f"  return 0.0f;\n"
            f"}}"
        )

    read_features_lines = ["void readFeatures(float x[]) {"]
    for idx, feat in enumerate(safe_features):
        read_features_lines.append(f"  x[{idx}] = read_{feat}();")
    read_features_lines.append("}")

    labels_block = ""
    label_lookup = ""
    prediction_block = ""
    if class_labels:
        escaped_labels = []
        for lbl in class_labels:
            safe_lbl = str(lbl).replace('"', '\\"')
            escaped_labels.append(f'"{safe_lbl}"')
        escaped = ', '.join(escaped_labels)
        labels_block = f"const char* CLASS_LABELS[] = {{{escaped}}};\nconst int CLASS_COUNT = {len(class_labels)};\n"
        label_lookup = "  const char* predLabel = CLASS_LABELS[predClassIdx];\n"
        prediction_block = (
            f"  int predClassIdx = {predict_call};\n"
            f"{label_lookup}"
            f"  String predictionValue = String(predLabel);\n"
        )
    else:
        prediction_block = (
            f"  float predValue = {predict_call};\n"
            f"  String predictionValue = String(predValue, 6);\n"
        )

    attrs_lines = []
    for idx, feat in enumerate(safe_features):
        raw = feature_names[idx] if idx < len(feature_names) else feat
        raw = raw.replace('"', '')
        attrs_lines.append(
            f'  payload += "\\\"{raw}\\\":{{\\\"type\\\":\\\"Number\\\",\\\"value\\\":" + String(x[{idx}], 6) + "}},\";'
        )
    predicted_attr_clean = (predicted_attr or "prediction").replace('"', '')
    attrs_lines.append(
        f'  payload += "\\\"{predicted_attr_clean}\\\":{{\\\"type\\\":\\\"Text\\\",\\\"value\\\":\\\"" + predictionValue + "\\\"}}";'
    )
    attrs_block = "\n".join(attrs_lines)

    orion_update_url = orion_url.rsplit("/v2/entities", 1)[0] + "/v2/op/update" if "/v2/entities" in orion_url else orion_url
    code = f"""#include {wifi_include}
#include <HTTPClient.h>

const char* WIFI_SSID = "{wifi_ssid}";
const char* WIFI_PASSWORD = "{wifi_password}";
const char* ORION_UPDATE_URL = "{orion_update_url}";
const char* ENTITY_ID = "{entity_id}";
const char* ENTITY_TYPE = "Device";
const char* FIWARE_SERVICE = "{(fiware_service or '').replace('"', '')}";
const char* FIWARE_SERVICEPATH = "{(fiware_servicepath or '').replace('"', '')}";
const char* AUTH_TOKEN = "{(auth_token or '').replace('"', '')}";
const int FEATURE_COUNT = {len(safe_features)};

{labels_block}
{model_code}

{chr(10).join(sensor_readers)}

{chr(10).join(read_features_lines)}

void sendPredictionToFiware(const float x[]) {{
  {prediction_block}
  String payload = "{{\\\"actionType\\\":\\\"append\\\",\\\"entities\\\":[{{\\\"id\\\":\\\"" + String(ENTITY_ID) + "\\\",\\\"type\\\":\\\"" + String(ENTITY_TYPE) + "\\\",";
{attrs_block}
  payload += "}}]}}";

  HTTPClient http;
  http.begin(ORION_UPDATE_URL);
  http.addHeader("Content-Type", "application/json");
{headers_block}

  int httpCode = http.POST(payload);
  String response = http.getString();
  Serial.print("FIWARE status: ");
  Serial.println(httpCode);
  if (response.length() > 0) {{
    Serial.println(response);
  }}
  http.end();
}}

void setup() {{
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {{
    delay(1000);
    Serial.println("Connecting WiFi...");
  }}
  Serial.println("WiFi connected");
}}

void loop() {{
  float x[FEATURE_COUNT];
  readFeatures(x);
  sendPredictionToFiware(x);
  delay(10000);
}}
"""
    return code
