from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
import requests
from app.core.config import settings
from typing import Optional
from app.api.auth import get_current_user
from app.db_models import User, IoTConfig, IoTEvent, Dataset, AutoTrainConfig, Model
from app.db import get_db
from sqlalchemy.orm import Session
import json
import os
import pandas as pd
from app.ml.trainer import train_and_persist
from datetime import datetime

router = APIRouter(redirect_slashes=False)


class NGSIOut(BaseModel):
    entity_id: str
    attrs: dict
    orion_url: Optional[str] = None
    fiware_service: Optional[str] = None
    fiware_servicepath: Optional[str] = None
    auth_token: Optional[str] = None


class SendToOrionIn(BaseModel):
    entity_id: str
    attrs: dict
    orion_url: Optional[str] = None
    fiware_service: Optional[str] = None
    fiware_servicepath: Optional[str] = None
    auth_token: Optional[str] = None


class IngestEventIn(BaseModel):
    entity_id: str
    attrs: dict
    source: Optional[str] = 'manual'


class StreamToDatasetIn(BaseModel):
    name: Optional[str] = None
    limit: int = 1000


class AutoTrainConfigIn(BaseModel):
    enabled: bool = True
    task: str = 'classification'  # classification | regression | clustering
    target: Optional[str] = None
    algorithm: Optional[str] = None
    feature_columns: Optional[list[str]] = None
    preprocess: Optional[dict] = None
    params: Optional[dict] = None
    test_size: float = 0.3
    min_new_events: int = 50
    sample_limit: int = 1000
    model_name_prefix: Optional[str] = None


class IoTConfigIn(BaseModel):
    mode: str = "local"
    orion_url: Optional[str] = None
    fiware_service: Optional[str] = None
    fiware_servicepath: Optional[str] = None
    auth_token: Optional[str] = None


class SubscriptionIn(BaseModel):
    entity_id: Optional[str] = None
    entity_type: str = 'Device'
    attrs: Optional[list[str]] = None
    id_pattern: Optional[str] = None
    notification_url: Optional[str] = None


def _get_user_iot_config(db: Session, user_id: int) -> IoTConfig | None:
    return db.query(IoTConfig).filter(IoTConfig.user_id == user_id).first()


def _resolve_iot_effective_config(db: Session, user: User, payload_orion_url: Optional[str], payload_service: Optional[str], payload_path: Optional[str], payload_token: Optional[str]):
    cfg = _get_user_iot_config(db, user.id)
    orion_url = (payload_orion_url or (cfg.orion_url if cfg else None) or settings.ORION_URL).strip()
    fiware_service = payload_service if payload_service is not None else (cfg.fiware_service if cfg else None)
    fiware_servicepath = payload_path if payload_path is not None else (cfg.fiware_servicepath if cfg else None)
    auth_token = payload_token if payload_token is not None else (cfg.auth_token if cfg else None)
    return orion_url, fiware_service, fiware_servicepath, auth_token


def _save_event(db: Session, user_id: int, entity_id: str, attrs: dict, source: str = 'manual'):
    event = IoTEvent(
        user_id=user_id,
        entity_id=entity_id,
        source=source or 'manual',
        attrs_json=json.dumps(attrs or {}),
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


def _get_auto_train_config(db: Session, user_id: int, entity_id: str) -> AutoTrainConfig | None:
    return db.query(AutoTrainConfig).filter(AutoTrainConfig.user_id == user_id, AutoTrainConfig.entity_id == entity_id).first()


def _orion_base_url(orion_entities_url: str) -> str:
    url = (orion_entities_url or settings.ORION_URL).strip().rstrip('/')
    suffix = '/v2/entities'
    if url.endswith(suffix):
        return url[:-len(suffix)]
    return url


def _orion_headers(fiware_service: Optional[str], fiware_servicepath: Optional[str], auth_token: Optional[str]):
    headers = {'Content-Type': 'application/json'}
    if fiware_service:
        headers['Fiware-Service'] = fiware_service
    if fiware_servicepath:
        headers['Fiware-ServicePath'] = fiware_servicepath
    if auth_token:
        headers['X-Auth-Token'] = auth_token
    return headers


def _json_load_or_empty(value: str | None, default):
    if not value:
        return default
    try:
        parsed = json.loads(value)
        return parsed if parsed is not None else default
    except Exception:
        return default


def _run_auto_train(db: Session, cfg: AutoTrainConfig):
    if not cfg.enabled:
        return None

    last_event = (
        db.query(IoTEvent)
        .filter(IoTEvent.user_id == cfg.user_id, IoTEvent.entity_id == cfg.entity_id)
        .order_by(IoTEvent.id.desc())
        .first()
    )
    if not last_event:
        return None

    last_trained = cfg.last_trained_event_id or 0
    if (last_event.id - last_trained) < max(1, int(cfg.min_new_events or 1)):
        return None

    rows = (
        db.query(IoTEvent)
        .filter(IoTEvent.user_id == cfg.user_id, IoTEvent.entity_id == cfg.entity_id)
        .order_by(IoTEvent.id.desc())
        .limit(max(10, min(int(cfg.sample_limit or 1000), 20000)))
        .all()
    )
    if not rows:
        return None

    records = []
    for r in reversed(rows):
        try:
            attrs = json.loads(r.attrs_json or '{}')
        except Exception:
            attrs = {}
        flat = {}
        for k, v in attrs.items():
            if isinstance(v, (int, float, bool, str)) or v is None:
                flat[k] = v
            else:
                flat[k] = json.dumps(v)
        flat['_received_at'] = r.received_at.isoformat() if r.received_at else None
        records.append(flat)

    df = pd.DataFrame(records)
    if df.empty:
        return None

    feature_columns = _json_load_or_empty(cfg.feature_columns_json, [])
    target = cfg.target
    task = cfg.task or 'classification'
    preprocess = _json_load_or_empty(cfg.preprocess_json, {})
    params = _json_load_or_empty(cfg.params_json, {})
    test_size = float(cfg.test_size or '0.3')

    if feature_columns:
        missing = [c for c in feature_columns if c not in df.columns]
        if missing:
            raise ValueError(f'auto-train missing feature columns in stream: {missing}')

    if task in ('classification', 'regression'):
        if not target:
            raise ValueError('auto-train target is required for supervised task')
        if target not in df.columns:
            raise ValueError(f'auto-train target column not found: {target}')
        if feature_columns:
            selected_features = [c for c in feature_columns if c != target]
            if not selected_features:
                raise ValueError('auto-train selected feature columns are empty')
            df_for_train = df[selected_features + [target]].copy()
        else:
            df_for_train = df.copy()
    else:
        if feature_columns:
            df_for_train = df[feature_columns].copy()
        else:
            df_for_train = df.copy()

    metrics, model_path, train_meta = train_and_persist(
        df_for_train,
        task,
        target,
        test_size=test_size,
        params=params,
        preprocess_params=preprocess,
        algorithm=cfg.algorithm,
    )

    model_prefix = (cfg.model_name_prefix or '').strip() or f'auto_{cfg.entity_id}'
    model_name = f"{model_prefix}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}"
    model_row = Model(
        owner_id=cfg.user_id,
        name=model_name,
        dataset_id=None,
        model_type=task,
        path=model_path,
        public=False,
        metrics=str(metrics),
    )
    db.add(model_row)
    db.commit()
    db.refresh(model_row)

    meta_payload = {
        'task': task,
        'algorithm': cfg.algorithm,
        'target': target,
        'feature_columns': feature_columns,
        'preprocess': preprocess,
        'train_meta': train_meta,
        'auto_train': {
            'entity_id': cfg.entity_id,
            'sample_limit': int(cfg.sample_limit or 1000),
            'min_new_events': int(cfg.min_new_events or 50),
        },
    }
    try:
        with open(model_path + '.meta.json', 'w', encoding='utf-8') as f:
            json.dump(meta_payload, f)
    except Exception:
        pass

    cfg.last_trained_event_id = last_event.id
    cfg.last_model_id = model_row.id
    cfg.last_run_at = datetime.utcnow()
    cfg.last_error = None
    db.commit()
    return {'model_id': model_row.id, 'model_name': model_row.name, 'metrics': metrics}


@router.get('/config')
def get_iot_config(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    cfg = _get_user_iot_config(db, current_user.id)
    if not cfg:
        return {
            'mode': 'local',
            'orion_url': settings.ORION_URL,
            'fiware_service': None,
            'fiware_servicepath': None,
            'auth_token': None,
        }
    return {
        'mode': cfg.mode or 'local',
        'orion_url': cfg.orion_url or settings.ORION_URL,
        'fiware_service': cfg.fiware_service,
        'fiware_servicepath': cfg.fiware_servicepath,
        'auth_token': cfg.auth_token,
    }


@router.put('/config')
def upsert_iot_config(payload: IoTConfigIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    mode = (payload.mode or 'local').strip().lower()
    if mode not in ('local', 'cloud'):
        raise HTTPException(status_code=400, detail='mode must be local or cloud')

    cfg = _get_user_iot_config(db, current_user.id)
    if not cfg:
        cfg = IoTConfig(user_id=current_user.id)
        db.add(cfg)

    cfg.mode = mode
    cfg.orion_url = (payload.orion_url or '').strip() or settings.ORION_URL
    cfg.fiware_service = (payload.fiware_service or '').strip() or None
    cfg.fiware_servicepath = (payload.fiware_servicepath or '').strip() or None
    cfg.auth_token = payload.auth_token or None
    db.commit()
    db.refresh(cfg)

    return {
        'mode': cfg.mode,
        'orion_url': cfg.orion_url,
        'fiware_service': cfg.fiware_service,
        'fiware_servicepath': cfg.fiware_servicepath,
        'auth_token': cfg.auth_token,
    }


@router.post('/generate')
def generate_cpp(payload: NGSIOut, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    entity_id = payload.entity_id
    attrs = payload.attrs
    orion_url, fiware_service, fiware_servicepath, auth_token = _resolve_iot_effective_config(
        db, current_user, payload.orion_url, payload.fiware_service, payload.fiware_servicepath, payload.auth_token
    )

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
        template.replace('{ORION}', orion_url)
        .replace('{AUTH_COMMENT}', auth_comment)
        .replace('{HEADERS}', headers_lines)
        .replace('{PAYLOAD_PREFIX}', payload_prefix)
        .replace('{ATTRS}', attrs_payload)
    )
    return {'cpp': code}


@router.post('/send')
def send_to_orion(payload: SendToOrionIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    data = {'id': payload.entity_id, 'type': 'Device'}
    attrs_with_type = {}
    for k, v in payload.attrs.items():
        if isinstance(v, bool):
            attr_type = 'Boolean'
        elif isinstance(v, (int, float)):
            attr_type = 'Number'
        else:
            attr_type = 'Text'
        data[k] = {'value': v, 'type': attr_type}
        attrs_with_type[k] = {'value': v, 'type': attr_type}

    orion_url, fiware_service, fiware_servicepath, auth_token = _resolve_iot_effective_config(
        db, current_user, payload.orion_url, payload.fiware_service, payload.fiware_servicepath, payload.auth_token
    )

    headers = _orion_headers(fiware_service, fiware_servicepath, auth_token)

    # First try update (PATCH). If entity doesn't exist, create it (POST).
    patch_url = f"{orion_url.rstrip('/')}/{payload.entity_id}/attrs"
    try:
        r_patch = requests.patch(patch_url, json=attrs_with_type, headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion update failed: {exc}') from exc

    if r_patch.status_code < 400:
        event = _save_event(db, current_user.id, payload.entity_id, payload.attrs, source='send_to_orion')
        auto_info = None
        cfg = _get_auto_train_config(db, current_user.id, payload.entity_id)
        if cfg and cfg.enabled:
            try:
                auto_info = _run_auto_train(db, cfg)
            except Exception as e:
                cfg.last_error = str(e)
                cfg.last_run_at = datetime.utcnow()
                db.commit()
        return {'ok': True, 'status': r_patch.status_code, 'mode': 'update', 'event_id': event.id, 'auto_train': auto_info}

    # 404 means entity not found in Orion: create it.
    if r_patch.status_code != 404:
        raise HTTPException(status_code=502, detail=f'Orion update error: {r_patch.status_code} - {r_patch.text}')

    try:
        r = requests.post(orion_url, json=data, headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion request failed: {exc}') from exc

    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'Orion error: {r.status_code} - {r.text}')

    # Save sent sample as a live event so it can be used for live-training datasets.
    event = _save_event(db, current_user.id, payload.entity_id, payload.attrs, source='send_to_orion')
    auto_info = None
    cfg = _get_auto_train_config(db, current_user.id, payload.entity_id)
    if cfg and cfg.enabled:
        try:
            auto_info = _run_auto_train(db, cfg)
        except Exception as e:
            cfg.last_error = str(e)
            cfg.last_run_at = datetime.utcnow()
            db.commit()

    return {'ok': True, 'status': r.status_code, 'mode': 'create', 'event_id': event.id, 'auto_train': auto_info}


@router.get('/subscriptions')
def list_orion_subscriptions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    orion_url, fiware_service, fiware_servicepath, auth_token = _resolve_iot_effective_config(
        db, current_user, None, None, None, None
    )
    base_url = _orion_base_url(orion_url)
    headers = _orion_headers(fiware_service, fiware_servicepath, auth_token)
    try:
        r = requests.get(f'{base_url}/v2/subscriptions', headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion subscriptions request failed: {exc}') from exc
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'Orion subscriptions error: {r.status_code} - {r.text}')
    return r.json()


@router.post('/subscriptions')
def create_orion_subscription(payload: SubscriptionIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    orion_url, fiware_service, fiware_servicepath, auth_token = _resolve_iot_effective_config(
        db, current_user, None, None, None, None
    )
    base_url = _orion_base_url(orion_url)
    headers = _orion_headers(fiware_service, fiware_servicepath, auth_token)

    entity_selector = {
        'type': (payload.entity_type or 'Device').strip() or 'Device',
    }
    if payload.entity_id:
        entity_selector['id'] = payload.entity_id.strip()
    else:
        entity_selector['idPattern'] = (payload.id_pattern or '.*').strip() or '.*'

    attrs = [a.strip() for a in (payload.attrs or []) if (a or '').strip()]
    body = {
        'description': f"Platform subscription for {payload.entity_id or payload.id_pattern or 'all entities'}",
        'subject': {
            'entities': [entity_selector],
        },
        'notification': {
            'http': {
                'url': (payload.notification_url or settings.QUANTUMLEAP_NOTIFY_URL).strip(),
            },
        },
        'throttling': 1,
    }
    if attrs:
        body['subject']['condition'] = {'attrs': attrs}
        body['notification']['attrs'] = attrs

    try:
        r = requests.post(f'{base_url}/v2/subscriptions', json=body, headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion subscription create failed: {exc}') from exc
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'Orion subscription error: {r.status_code} - {r.text}')

    subscription_id = None
    location = r.headers.get('Location', '')
    if '/v2/subscriptions/' in location:
        subscription_id = location.rsplit('/', 1)[-1]
    return {'ok': True, 'subscription_id': subscription_id, 'status': r.status_code}


@router.delete('/subscriptions/{subscription_id}')
def delete_orion_subscription(subscription_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    orion_url, fiware_service, fiware_servicepath, auth_token = _resolve_iot_effective_config(
        db, current_user, None, None, None, None
    )
    base_url = _orion_base_url(orion_url)
    headers = _orion_headers(fiware_service, fiware_servicepath, auth_token)
    try:
        r = requests.delete(f'{base_url}/v2/subscriptions/{subscription_id}', headers=headers, timeout=15)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f'Orion subscription delete failed: {exc}') from exc
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'Orion subscription delete error: {r.status_code} - {r.text}')
    return {'ok': True, 'subscription_id': subscription_id}


@router.post('/ingest')
def ingest_event(payload: IngestEventIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    event = _save_event(db, current_user.id, payload.entity_id, payload.attrs, payload.source or 'manual')
    auto_info = None
    cfg = _get_auto_train_config(db, current_user.id, payload.entity_id)
    if cfg and cfg.enabled:
        try:
            auto_info = _run_auto_train(db, cfg)
        except Exception as e:
            cfg.last_error = str(e)
            cfg.last_run_at = datetime.utcnow()
            db.commit()
    return {'ok': True, 'event_id': event.id, 'entity_id': event.entity_id, 'auto_train': auto_info}


@router.get('/stream/entities')
def list_stream_entities(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.query(IoTEvent).filter(IoTEvent.user_id == current_user.id).all()
    agg = {}
    for r in rows:
        item = agg.setdefault(r.entity_id, {'entity_id': r.entity_id, 'count': 0, 'last_received_at': None})
        item['count'] += 1
        ts = r.received_at.isoformat() if r.received_at else None
        if ts and (not item['last_received_at'] or ts > item['last_received_at']):
            item['last_received_at'] = ts
    return list(agg.values())


@router.get('/stream/{entity_id}')
def get_stream_events(entity_id: str, limit: int = 100, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (
        db.query(IoTEvent)
        .filter(IoTEvent.user_id == current_user.id, IoTEvent.entity_id == entity_id)
        .order_by(IoTEvent.id.desc())
        .limit(max(1, min(limit, 5000)))
        .all()
    )
    out = []
    for r in rows:
        try:
            attrs = json.loads(r.attrs_json or '{}')
        except Exception:
            attrs = {}
        out.append({
            'id': r.id,
            'entity_id': r.entity_id,
            'source': r.source,
            'received_at': r.received_at.isoformat() if r.received_at else None,
            'attrs': attrs,
        })
    return list(reversed(out))


@router.post('/stream/{entity_id}/dataset')
def stream_to_dataset(entity_id: str, payload: StreamToDatasetIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (
        db.query(IoTEvent)
        .filter(IoTEvent.user_id == current_user.id, IoTEvent.entity_id == entity_id)
        .order_by(IoTEvent.id.desc())
        .limit(max(1, min(payload.limit, 20000)))
        .all()
    )
    if not rows:
        raise HTTPException(status_code=404, detail='No events found for entity')

    records = []
    for r in reversed(rows):
        try:
            attrs = json.loads(r.attrs_json or '{}')
        except Exception:
            attrs = {}
        flat = {}
        for k, v in attrs.items():
            if isinstance(v, (int, float, bool, str)) or v is None:
                flat[k] = v
            else:
                flat[k] = json.dumps(v)
        flat['_received_at'] = r.received_at.isoformat() if r.received_at else None
        records.append(flat)

    df = pd.DataFrame(records)
    storage_dir = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')
    os.makedirs(storage_dir, exist_ok=True)
    filename = f"{current_user.id}_{int(pd.Timestamp.now().timestamp())}_stream_{entity_id}.csv"
    path = os.path.join(storage_dir, filename)
    df.to_csv(path, index=False)

    ds_name = (payload.name or '').strip() or f"stream_{entity_id}_{pd.Timestamp.now().strftime('%Y%m%d_%H%M%S')}"
    ds = Dataset(owner_id=current_user.id, name=ds_name, filename=filename, public=False)
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return {'id': ds.id, 'name': ds.name, 'rows': int(len(df)), 'entity_id': entity_id}


@router.get('/autotrain')
def list_auto_train_configs(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.query(AutoTrainConfig).filter(AutoTrainConfig.user_id == current_user.id).all()
    out = []
    for r in rows:
        out.append({
            'entity_id': r.entity_id,
            'enabled': r.enabled,
            'task': r.task,
            'target': r.target,
            'algorithm': r.algorithm,
            'feature_columns': _json_load_or_empty(r.feature_columns_json, []),
            'preprocess': _json_load_or_empty(r.preprocess_json, {}),
            'params': _json_load_or_empty(r.params_json, {}),
            'test_size': float(r.test_size or '0.3'),
            'min_new_events': r.min_new_events,
            'sample_limit': r.sample_limit,
            'model_name_prefix': r.model_name_prefix,
            'last_trained_event_id': r.last_trained_event_id,
            'last_model_id': r.last_model_id,
            'last_run_at': r.last_run_at.isoformat() if r.last_run_at else None,
            'last_error': r.last_error,
        })
    return out


@router.get('/autotrain/{entity_id}')
def get_auto_train_config(entity_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    r = _get_auto_train_config(db, current_user.id, entity_id)
    if not r:
        return {'entity_id': entity_id, 'enabled': False}
    return {
        'entity_id': r.entity_id,
        'enabled': r.enabled,
        'task': r.task,
        'target': r.target,
        'algorithm': r.algorithm,
        'feature_columns': _json_load_or_empty(r.feature_columns_json, []),
        'preprocess': _json_load_or_empty(r.preprocess_json, {}),
        'params': _json_load_or_empty(r.params_json, {}),
        'test_size': float(r.test_size or '0.3'),
        'min_new_events': r.min_new_events,
        'sample_limit': r.sample_limit,
        'model_name_prefix': r.model_name_prefix,
        'last_trained_event_id': r.last_trained_event_id,
        'last_model_id': r.last_model_id,
        'last_run_at': r.last_run_at.isoformat() if r.last_run_at else None,
        'last_error': r.last_error,
    }


@router.put('/autotrain/{entity_id}')
def upsert_auto_train_config(entity_id: str, payload: AutoTrainConfigIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    task = (payload.task or 'classification').strip().lower()
    if task not in ('classification', 'regression', 'clustering'):
        raise HTTPException(status_code=400, detail='task must be classification/regression/clustering')

    cfg = _get_auto_train_config(db, current_user.id, entity_id)
    if not cfg:
        cfg = AutoTrainConfig(user_id=current_user.id, entity_id=entity_id)
        db.add(cfg)

    cfg.enabled = bool(payload.enabled)
    cfg.task = task
    cfg.target = payload.target
    cfg.algorithm = payload.algorithm
    cfg.feature_columns_json = json.dumps(payload.feature_columns or [])
    cfg.preprocess_json = json.dumps(payload.preprocess or {})
    cfg.params_json = json.dumps(payload.params or {})
    cfg.test_size = str(payload.test_size)
    cfg.min_new_events = max(1, int(payload.min_new_events))
    cfg.sample_limit = max(10, min(int(payload.sample_limit), 20000))
    cfg.model_name_prefix = payload.model_name_prefix
    db.commit()
    db.refresh(cfg)
    return {'ok': True, 'entity_id': entity_id, 'enabled': cfg.enabled}


@router.delete('/autotrain/{entity_id}')
def delete_auto_train_config(entity_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    cfg = _get_auto_train_config(db, current_user.id, entity_id)
    if not cfg:
        return {'ok': True}
    db.delete(cfg)
    db.commit()
    return {'ok': True}


@router.post('/autotrain/{entity_id}/run')
def run_auto_train_now(entity_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    cfg = _get_auto_train_config(db, current_user.id, entity_id)
    if not cfg:
        raise HTTPException(status_code=404, detail='Auto-train config not found')
    try:
        info = _run_auto_train(db, cfg)
    except Exception as e:
        cfg.last_error = str(e)
        cfg.last_run_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status_code=400, detail=f'auto-train failed: {e}')
    if not info:
        return {'ok': True, 'ran': False, 'detail': 'not enough new events yet'}
    return {'ok': True, 'ran': True, 'result': info}
