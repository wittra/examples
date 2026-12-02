# MQTT to oneM2M bridge (Node-RED)

Sends Wittra telemetry from MQTT to a oneM2M CSE, such as C-DOT's CCSP. It reads the same feeds as the [OPC UA bridge](../../mqtt-opcua-bridge/node-red/): a Wittra MQTT publication from the cloud, or on-prem gateways on `onprem/#`.

In oneM2M terms the bridge is an IPE: an AE that registers with the CSE and writes Wittra data into it.

```
<CSE base>                  CSE_URL
  wittra                    AE_NAME: the bridge, registered on first use
    DEVICEID1234            a container per device
      wittra-tag-uptime     a container per message type
        cin_...             a contentInstance per reading
```

A contentInstance holds the reading as received, as JSON (`cnf` is `application/json:0`):

```json
{"timestamp": "2026-10-19T10:55:47.329Z", "uptime": {"value": 1026007, "unit": "SECOND"}}
```

Data only flows to the CSE. Nothing comes back to devices or gateways.

## Try it in the lab

ACME, an open-source oneM2M CSE, stands in for CCSP:

```sh
cp .env.example .env            # set EDITOR_USER and EDITOR_PASS
docker compose --profile lab up -d
docker compose exec node-red node /opt/bridge/check.js
```

`check.js` publishes one reading in each feed format and reads both back from ACME. It only runs against the lab's `mosquitto` and `acme`, so test data never reaches a real broker or CSE.

To look at what the bridge wrote, open ACME's web UI at http://localhost:8080/webui, or read a container with its readings:

```sh
curl -H 'X-M2M-Origin: Cwittra' -H 'X-M2M-RI: 1' -H 'X-M2M-RVI: 3' -H 'Accept: application/json' \
  'http://localhost:8080/cse-in/wittra/CHECK-ONPREM/wittra-tag-uptime?rcn=4'
```

To send your own test data: `docker compose exec mosquitto mosquitto_pub -t onprem/<device ID> -m '<reading JSON>'`.

## Editing the flow

The editor is at http://localhost:1881, from this machine only (the OPC UA bridge uses 1880). Log in with EDITOR_USER and EDITOR_PASS. Without both, nobody can open it.

Unlike the OPC UA bridge, the editor can change the flow, for example to add debug nodes. A deploy writes `scripts/flows.json`, so every change shows up in `git diff`. Commit what is worth keeping. The function code lives only in `flows.json`.

- After changing `flows.json` outside the editor (`git checkout`, `git pull`), run `docker compose restart node-red` before the next deploy. Otherwise the deploy writes the old flow back.
- The MQTT login comes from `.env`, through the placeholders in `scripts/flows_cred.json`, which is read-only. Changing credentials in the editor makes the deploy fail.
- On Linux, the container's user (uid 1000) must be able to write to `scripts/`.

## Settings

See `.env.example`. For CCSP, take CSE_URL, ORIGINATOR, APP_ID and ONEM2M_RVI from C-DOT's integration guidelines.

## How it handles the CSE

- The bridge remembers what it has created, so a reading for a known device and message type is one request. "Already exists" counts as success.
- If a parent resource is gone, for example because the CSE was reset, it registers and creates them again.
- If the CSE is unreachable or has a server error, the bridge retries after 2, 4, 8, 16 and 32 s, then drops the reading. Other errors, such as a bad request or a missing permission, go to the "failed" debug node and the log.

## Known limits

- No authentication or TLS towards the CSE yet. Add them to the "send" node once C-DOT's guidelines say what CCSP needs.
- Every gateway that hears a sensor forwards its own copy, and each copy becomes a contentInstance. That is fine with one gateway; with overlapping gateways, de-duplicate before "to oneM2M".
- A retried reading can land after newer ones. Each reading carries its own timestamp.
