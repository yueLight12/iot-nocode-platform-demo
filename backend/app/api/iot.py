from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
import requests
from app.core.config import settings
from typing import Optional
from app.api.auth import get_current_user
from app.db_models import User

router = APIRouter(redirect_slashes=False)


class NGSIOut(BaseModel):
    entity_id: str
    attrs: dict
    fiware_service: Optional[str] = None
    fiware_servicepath: Optional[str] = None
    auth_token: Optional[str] = None


class SendToOrionIn(BaseModel):
    entity_id: str
    attrs: dict
    fiware_service: Optional[str] = None
    fiware_servicepath: Optional[str] = None
    auth_token: Optional[str] = None


@router.post('/generate')
def generate_cpp(payload: NGSIOut, current_user: User = Depends(get_current_user)):
    entity_id = payload.entity_id
    attrs = payload.attrs
    fiware_service = payload.fiware_service
    fiware_servicepath = payload.fiware_servicepath
    auth_token = payload.auth_token

    attrs_json_parts = []
    for k, v in attrs.items():
        if isinstance(v, bool):
            t = 'Boolean'
        elif isinstance(v, (int, float)):
            t = 'Number'
        else:
            t = 'Text'

        val = v if isinstance(v, (int, float, bool)) else f'\\"{v}\\"'
        attrs_json_parts.append(f'\\"{k}\\":{{\\"value\\":{val},\\"type\\":\\"{t}\\"}}')

    attrs_payload = ','.join(attrs_json_parts)
    headers_lines = ''
    if fiware_service:
        headers_lines += '  http.addHeader("Fiware-Service", "' + fiware_service + '");\\n'
    if fiware_servicepath:
        headers_lines += '  http.addHeader("Fiware-ServicePath", "' + fiware_servicepath + '");\\n'
    if auth_token:
        headers_lines += '  http.addHeader("X-Auth-Token", "' + auth_token + '");\\n'

    auth_comment = (
        '// If using FIWARE Keyrock/Keystone, obtain a token and set it as X-Auth-Token header.\\n'
        '// Example (Linux): curl -s -X POST http://keyrock:3000/v3/auth/tokens -H "Content-Type: application/json" -d "{...}" -i\\n'
    )

    template = """
#include <WiFi.h>
#include <HTTPClient.h>

const char* ssid = "<YOUR_SSID>";
const char* password = "<YOUR_PASS>";

{AUTH_COMMENT}
void sendContext() {{
  HTTPClient http;
  http.begin("{ORION}");
  http.addHeader("Content-Type", "application/json");
{HEADERS}
  // build payload: id, type and attributes
  String payload = "{PAYLOAD_PREFIX}" + String("{ATTRS}") + String("}");
  // payload fields need manual verification
  int httpCode = http.POST(payload);
  http.end();
}}

void setup() {{
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) delay(1000);
}}

void loop() {{
  sendContext();
  delay(10000);
}}
"""

    payload_prefix = '{"id":"' + entity_id + '","type":"Device",'
    code = (
        template.replace('{ORION}', settings.ORION_URL)
        .replace('{AUTH_COMMENT}', auth_comment)
        .replace('{HEADERS}', headers_lines)
        .replace('{PAYLOAD_PREFIX}', payload_prefix)
        .replace('{ATTRS}', attrs_payload)
    )
    return {'cpp': code}


@router.post('/send')
def send_to_orion(payload: SendToOrionIn, current_user: User = Depends(get_current_user)):
    data = {'id': payload.entity_id, 'type': 'Device'}
    for k, v in payload.attrs.items():
        data[k] = {'value': v}

    headers = {'Content-Type': 'application/json'}
    if payload.fiware_service:
        headers['Fiware-Service'] = payload.fiware_service
    if payload.fiware_servicepath:
        headers['Fiware-ServicePath'] = payload.fiware_servicepath
    if payload.auth_token:
        headers['X-Auth-Token'] = payload.auth_token

    try:
        r = requests.post(settings.ORION_URL, json=data, headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion request failed: {exc}') from exc

    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'Orion error: {r.status_code} - {r.text}')

    return {'ok': True, 'status': r.status_code}
