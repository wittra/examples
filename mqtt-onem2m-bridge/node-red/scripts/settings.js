// Node-RED settings for the bridge, mounted read-only (see docker-compose.yml).
// Anything not set here keeps Node-RED's default.
const { timingSafeEqual } = require("crypto");

// The one editor login, from EDITOR_USER and EDITOR_PASS. Without both, nobody can log in.
const user = process.env.EDITOR_USER;
const pass = process.env.EDITOR_PASS;
function editor(name, password) {
    const given = Buffer.from(String(password));
    const known = Buffer.from(String(pass));
    const valid = user && pass && name === user &&
        (password === undefined || (given.length === known.length && timingSafeEqual(given, known)));
    return valid ? { username: user, permissions: "*" } : null;
}

module.exports = {
    // The flow file is set by FLOWS in docker-compose.yml: the image passes it on the command line.

    // flows_cred.json only holds ${MQTT_USER} and ${MQTT_PASS} placeholders, so it needs no encryption.
    credentialSecret: false,

    // A deploy writes scripts/flows.json, so keep it readable in git diffs.
    flowFilePretty: true,

    // The editor can change and deploy the flow, after logging in.
    adminAuth: {
        type: "credentials",
        users: async (name) => editor(name),
        authenticate: async (name, password) => editor(name, password),
    },
};
