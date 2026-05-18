import argparse
import math
import random
import sys
import time
from datetime import datetime, timezone

import requests


def iso_now():
    return datetime.now(timezone.utc).isoformat()


def login(base_url, email, password):
    response = requests.post(
        f"{base_url.rstrip('/')}/auth/login",
        json={"email": email, "password": password},
        timeout=20,
    )
    response.raise_for_status()
    data = response.json()
    token = data.get("access_token")
    if not token:
        raise RuntimeError("login response did not include access_token")
    return token


def ingest_event(base_url, token, entity_id, attrs, source):
    response = requests.post(
        f"{base_url.rstrip('/')}/iot/ingest",
        json={"entity_id": entity_id, "attrs": attrs, "source": source},
        headers={"Authorization": f"Bearer {token}"},
        timeout=20,
    )
    response.raise_for_status()
    return response.json()


def send_event(base_url, token, entity_id, attrs):
    response = requests.post(
        f"{base_url.rstrip('/')}/iot/send",
        json={"entity_id": entity_id, "attrs": attrs},
        headers={"Authorization": f"Bearer {token}"},
        timeout=20,
    )
    response.raise_for_status()
    return response.json()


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

    eto_mm_day = (
        0.12 * temperature_c
        - 0.035 * relative_humidity
        + 0.85 * wind_speed_m_s
        + 1.6
    )
    eto_mm_day = round(max(0.2, eto_mm_day + random.uniform(-0.15, 0.15)), 3)

    return {
        "timestamp": iso_now(),
        "temperature_c": temperature_c,
        "relative_humidity": relative_humidity,
        "wind_speed_m_s": wind_speed_m_s,
        "eto_mm_day": eto_mm_day,
    }


def main():
    parser = argparse.ArgumentParser(description="Simulate real-time IoT events for the platform.")
    parser.add_argument("--base-url", default="http://localhost:8000", help="Platform backend URL")
    parser.add_argument("--email", required=True, help="Registered user email")
    parser.add_argument("--password", required=True, help="User password")
    parser.add_argument(
        "--scenario",
        required=True,
        choices=["fall-detection", "eto"],
        help="Type of simulated stream",
    )
    parser.add_argument("--entity-id", required=True, help="Entity id stored in the live stream")
    parser.add_argument("--count", type=int, default=50, help="How many events to send")
    parser.add_argument("--interval", type=float, default=1.0, help="Seconds between events")
    parser.add_argument(
        "--delivery",
        choices=["both", "send", "ingest"],
        default="both",
        help="both=FIWARE+internal stream, send=FIWARE path only, ingest=internal stream only",
    )
    args = parser.parse_args()

    try:
        token = login(args.base_url, args.email, args.password)
    except Exception as exc:
        print(f"Login failed: {exc}", file=sys.stderr)
        sys.exit(1)

    generator = generate_fall_detection if args.scenario == "fall-detection" else generate_eto
    source = f"simulator_{args.scenario.replace('-', '_')}"

    print(
        f"Sending {args.count} events to {args.base_url} as entity '{args.entity_id}' "
        f"using delivery mode '{args.delivery}'"
    )
    for index in range(args.count):
        attrs = generator(index)
        try:
            if args.delivery == "ingest":
                result = ingest_event(args.base_url, token, args.entity_id, attrs, source)
            else:
                result = send_event(args.base_url, token, args.entity_id, attrs)
            print(
                f"[{index + 1}/{args.count}] "
                f"event_id={result.get('event_id')} mode={result.get('mode', args.delivery)} attrs={attrs}"
            )
        except Exception as exc:
            print(f"[{index + 1}/{args.count}] failed: {exc}", file=sys.stderr)
            sys.exit(1)
        if index < args.count - 1 and args.interval > 0:
            time.sleep(args.interval)

    print("Done.")


if __name__ == "__main__":
    main()
