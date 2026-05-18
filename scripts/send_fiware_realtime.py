import argparse
import json
import math
import random
import sys
import time
from datetime import datetime, timezone

import requests
from requests import HTTPError


def iso_now():
    return datetime.now(timezone.utc).isoformat()


def headers(service, service_path, include_content_type=True):
    h = {}
    if include_content_type:
        h["Content-Type"] = "application/json"
    if service:
        h["fiware-service"] = service
    if service_path:
        h["fiware-servicepath"] = service_path
    return h


def build_subscription_body(entity_id, entity_type, attrs, notify_url):
    body = {
        "description": f"Historical subscription for {entity_id}",
        "subject": {
            "entities": [
                {
                    "id": entity_id,
                    "type": entity_type,
                }
            ],
            "condition": {
                "attrs": attrs,
            },
        },
        "notification": {
            "http": {
                "url": notify_url,
            },
            "attrs": attrs,
        },
        "throttling": 1,
    }
    return body


def ensure_subscription(orion_base_url, entity_id, entity_type, attrs, notify_url, service, service_path):
    h = headers(service, service_path, include_content_type=False)
    response = requests.get(f"{orion_base_url}/v2/subscriptions", headers=h, timeout=20)
    response.raise_for_status()
    existing = response.json()
    for sub in existing:
        entities = sub.get("subject", {}).get("entities", [])
        notification_url = sub.get("notification", {}).get("http", {}).get("url")
        for entity in entities:
            if entity.get("id") == entity_id and entity.get("type") == entity_type and notification_url == notify_url:
                return {"created": False, "id": sub.get("id")}

    body = build_subscription_body(entity_id, entity_type, attrs, notify_url)
    response = requests.post(
        f"{orion_base_url}/v2/subscriptions",
        json=body,
        headers=headers(service, service_path, include_content_type=True),
        timeout=20,
    )
    response.raise_for_status()
    location = response.headers.get("Location", "")
    subscription_id = location.rsplit("/", 1)[-1] if "/v2/subscriptions/" in location else None
    return {"created": True, "id": subscription_id}


def create_entity(orion_entities_url, entity_id, entity_type, attrs, service, service_path):
    body = {"id": entity_id, "type": entity_type}
    for key, value in attrs.items():
        body[key] = infer_attr(value)
    response = requests.post(orion_entities_url, json=body, headers=headers(service, service_path), timeout=20)
    if response.status_code == 201:
        return "created"
    if response.status_code == 422 and "Already Exists" in response.text:
        return "exists"
    response.raise_for_status()
    return "created"


def update_entity(orion_entities_url, entity_id, attrs, service, service_path):
    body = {key: infer_attr(value) for key, value in attrs.items()}
    response = requests.patch(
        f"{orion_entities_url.rstrip('/')}/{entity_id}/attrs",
        json=body,
        headers=headers(service, service_path),
        timeout=20,
    )
    response.raise_for_status()


def infer_attr(value):
    if isinstance(value, bool):
        attr_type = "Boolean"
    elif isinstance(value, (int, float)):
        attr_type = "Number"
    else:
        attr_type = "Text"
    return {"type": attr_type, "value": value}


def generate_fall_detection(index):
    phase = index % 40
    if phase in (18, 19, 20):
        accel_x = round(random.uniform(-3.5, 3.5), 4)
        accel_y = round(random.uniform(-4.5, 4.5), 4)
        accel_z = round(random.uniform(2.6, 5.8), 4)
        fall_detected = 1
    else:
        accel_x = round(random.uniform(-0.6, 0.6), 4)
        accel_y = round(random.uniform(-0.6, 0.6), 4)
        accel_z = round(random.uniform(0.7, 1.3), 4)
        fall_detected = 0
    return {
        "timestamp": iso_now(),
        "accel_x": accel_x,
        "accel_y": accel_y,
        "accel_z": accel_z,
        "fall_detected": fall_detected,
    }


def generate_eto(index):
    base_temp = 24 + 6 * math.sin(index / 20)
    temperature_c = round(base_temp + random.uniform(-1.2, 1.2), 3)
    relative_humidity = round(max(20, min(95, 58 + 18 * math.cos(index / 18) + random.uniform(-4, 4))), 3)
    wind_speed_m_s = round(max(0.2, 2.5 + 1.5 * math.sin(index / 15) + random.uniform(-0.5, 0.5)), 3)
    eto_mm_day = 0.12 * temperature_c - 0.035 * relative_humidity + 0.85 * wind_speed_m_s + 1.6
    eto_mm_day = round(max(0.2, eto_mm_day + random.uniform(-0.15, 0.15)), 3)
    return {
        "timestamp": iso_now(),
        "temperature_c": temperature_c,
        "relative_humidity": relative_humidity,
        "wind_speed_m_s": wind_speed_m_s,
        "eto_mm_day": eto_mm_day,
    }


def main():
    parser = argparse.ArgumentParser(description="Send synthetic real-time data directly to FIWARE Orion.")
    parser.add_argument("--orion-url", default="http://localhost:1026/v2/entities", help="Orion entities base URL")
    parser.add_argument("--service", default="openiot", help="Fiware service")
    parser.add_argument("--service-path", default="/", help="Fiware service path")
    parser.add_argument("--scenario", choices=["fall-detection", "eto"], required=True, help="Synthetic stream type")
    parser.add_argument("--entity-id", required=True, help="Entity id to create/update in Orion")
    parser.add_argument("--entity-type", default="Device", help="Entity type")
    parser.add_argument("--count", type=int, default=120, help="Number of events")
    parser.add_argument("--interval", type=float, default=1.0, help="Seconds between events")
    parser.add_argument("--create-subscription", action="store_true", help="Create Orion -> QuantumLeap subscription")
    parser.add_argument("--notify-url", default="http://quantumleap:8668/v2/notify", help="QuantumLeap notify URL")
    args = parser.parse_args()

    generator = generate_fall_detection if args.scenario == "fall-detection" else generate_eto
    first_attrs = generator(0)
    attr_names = list(first_attrs.keys())

    try:
        state = create_entity(args.orion_url, args.entity_id, args.entity_type, first_attrs, args.service, args.service_path)
        print(f"Entity {args.entity_id}: {state}")
        if args.create_subscription:
            orion_base_url = args.orion_url.rstrip("/")
            if orion_base_url.endswith("/v2/entities"):
                orion_base_url = orion_base_url[:-12]
            result = ensure_subscription(
                orion_base_url=orion_base_url,
                entity_id=args.entity_id,
                entity_type=args.entity_type,
                attrs=attr_names,
                notify_url=args.notify_url,
                service=args.service,
                service_path=args.service_path,
            )
            print(f"Subscription: {json.dumps(result)}")
        update_entity(args.orion_url, args.entity_id, first_attrs, args.service, args.service_path)
        print(f"[1/{args.count}] {json.dumps(first_attrs)}")
        for index in range(1, args.count):
            attrs = generator(index)
            update_entity(args.orion_url, args.entity_id, attrs, args.service, args.service_path)
            print(f"[{index + 1}/{args.count}] {json.dumps(attrs)}")
            if args.interval > 0:
                time.sleep(args.interval)
    except HTTPError as exc:
        response = exc.response
        body = response.text if response is not None else str(exc)
        print(f"HTTP error: {body}", file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
