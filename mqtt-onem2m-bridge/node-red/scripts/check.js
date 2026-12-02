// Lab check. With docker compose --profile lab up -d running:
//   docker compose exec node-red node /opt/bridge/check.js
// Publishes one reading in each feed format and reads both back from the CSE.
// It only runs against the lab's broker and CSE, so test data never reaches a real one.
const mqtt = require("mqtt");

const { MQTT_URL, MQTT_TOPIC, CSE_URL, ORIGINATOR, AE_NAME, ONEM2M_RVI } = process.env;
if (new URL(MQTT_URL).hostname !== "mosquitto" || new URL(CSE_URL).hostname !== "acme") {
    console.error("check.js only runs against the lab profile: MQTT_URL on host mosquitto, CSE_URL on host acme");
    process.exit(2);
}

const value = Date.now();
const reading = { timestamp: new Date(value).toISOString(), uptime: { value, unit: "SECOND" } };
// A topic MQTT_TOPIC matches, ending in the device ID like an on-prem gateway's
const topicFor = (device) => MQTT_TOPIC.replace(/#$/, device).replace(/\+/g, device);
const cases = [
    { device: "CHECK-ONPREM", message: { "wittra-tag-uptime": reading } },
    { device: "CHECK-CLOUD", message: { projectId: "check", deviceId: "CHECK-CLOUD", payload: { "wittra-tag-uptime": reading } } },
];

// The latest reading stored for a device, once it is this run's; null after 20 s
async function latest(device) {
    const url = `${CSE_URL.replace(/\/+$/, "")}/${AE_NAME}/${device}/wittra-tag-uptime/la`;
    for (let i = 0; i < 20; i++) {
        const res = await fetch(url, {
            headers: { "X-M2M-Origin": ORIGINATOR, "X-M2M-RI": `check-${device}-${i}`, "X-M2M-RVI": ONEM2M_RVI, Accept: "application/json" },
        });
        if (res.ok) {
            const con = JSON.parse((await res.json())["m2m:cin"].con);
            if (con.uptime && con.uptime.value === value) {
                return con;
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return null;
}

const client = mqtt.connect(MQTT_URL);
client.on("error", (err) => {
    console.error(err.message);
    process.exit(1);
});
client.on("connect", async () => {
    for (const c of cases) {
        // The cloud envelope names its device, so its topic doesn't matter as long as MQTT_TOPIC matches it.
        await client.publishAsync(topicFor(c.device), JSON.stringify(c.message));
    }
    let failed = 0;
    for (const c of cases) {
        const got = await latest(c.device);
        const pass = JSON.stringify(got) === JSON.stringify(reading);
        console.log(`${pass ? "PASS" : "FAIL"} ${c.device}: ${JSON.stringify(got)}`);
        failed += pass ? 0 : 1;
    }
    await client.endAsync();
    process.exit(failed ? 1 : 0);
});
