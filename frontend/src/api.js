const API_BASE = "/api";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "API error");
  }
  return response.json();
}

export function listDevices() {
  return request("/devices");
}

export function createDevice(payload) {
  return request("/devices", { method: "POST", body: JSON.stringify(payload) });
}

export function createTelemetry(payload) {
  return request("/telemetry", { method: "POST", body: JSON.stringify(payload) });
}

export function getSummary() {
  return request("/dashboard/summary");
}

