import { useEffect, useState } from "react";
import { createDevice, createTelemetry, getSummary, listDevices } from "./api";

function App() {
  const [devices, setDevices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");

  async function refresh() {
    const [devicesData, summaryData] = await Promise.all([listDevices(), getSummary()]);
    setDevices(devicesData);
    setSummary(summaryData);
  }

  useEffect(() => {
    refresh().catch((err) => setError(err.message));
  }, []);

  async function handleDeviceSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: form.get("name"),
      type: form.get("type"),
      location: form.get("location")
    };
    await createDevice(payload);
    event.currentTarget.reset();
    await refresh();
  }

  async function handleTelemetrySubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      device_id: form.get("device_id"),
      metric: form.get("metric"),
      value: Number(form.get("value")),
      unit: form.get("unit"),
      metadata: { source: "manual-ui" }
    };
    await createTelemetry(payload);
    event.currentTarget.reset();
    await refresh();
  }

  return (
    <main className="layout">
      <header>
        <h1>IoT No-Code Platform Demo</h1>
        <p>Registra dispositivos y visualiza telemetría en tiempo real para una demo técnica.</p>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="card">
        <h2>Registrar dispositivo</h2>
        <form onSubmit={handleDeviceSubmit} className="form-grid">
          <input name="name" placeholder="Nombre" required />
          <input name="type" placeholder="Tipo" required />
          <input name="location" placeholder="Ubicación" required />
          <button type="submit">Guardar dispositivo</button>
        </form>
      </section>

      <section className="card">
        <h2>Enviar telemetría</h2>
        <form onSubmit={handleTelemetrySubmit} className="form-grid">
          <select name="device_id" required defaultValue="">
            <option value="" disabled>
              Selecciona un dispositivo
            </option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} ({device.type})
              </option>
            ))}
          </select>
          <input name="metric" placeholder="Métrica (ej. temperature)" required />
          <input name="value" type="number" step="0.01" placeholder="Valor" required />
          <input name="unit" placeholder="Unidad (ej. C)" required />
          <button type="submit">Enviar telemetría</button>
        </form>
      </section>

      <section className="card">
        <h2>Dashboard</h2>
        {summary ? (
          <>
            <div className="stats">
              <div>
                <strong>{summary.devices_total}</strong>
                <span>Dispositivos</span>
              </div>
              <div>
                <strong>{summary.telemetry_total}</strong>
                <span>Eventos de telemetría</span>
              </div>
            </div>
            <h3>Último dato por dispositivo</h3>
            <ul>
              {Object.entries(summary.latest_by_device).map(([deviceId, data]) => (
                <li key={deviceId}>
                  <code>{deviceId}</code>: {data.metric} = {data.value} {data.unit}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>Cargando dashboard...</p>
        )}
      </section>
    </main>
  );
}

export default App;

