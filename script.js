
/* ==================================================
   INDOOR SPATIAL DETECTION AND MONITORING
   ESP32 + HC-SR04 + SG90
   LIVE HARDWARE RADAR DASHBOARD
================================================== */


/* ==================================================
   1. HTML ELEMENTS
================================================== */

const canvas = document.getElementById("radarCanvas");
const ctx = canvas.getContext("2d");

const connectButton = document.getElementById("connectESP32");
const saveButton = document.getElementById("saveReference");
const compareButton = document.getElementById("compareScan");

const referenceStatus = document.getElementById("referenceStatus");
const changeCount = document.getElementById("changeCount");
const readingsTable = document.getElementById("readingsTable");
const scanMessage = document.getElementById("scanMessage");

const connectionStatus = document.getElementById("connectionStatus");
const sensorStatus = document.getElementById("sensorStatus");
const liveLabel = document.getElementById("liveLabel");
const dataSource = document.getElementById("dataSource");


/* ==================================================
   2. SCAN VARIABLES
================================================== */

let serialPort = null;
let serialReader = null;
let readTask = null;

let currentScan = [];
let referenceScan = [];
let completedScan = [];

let compared = false;

const liveReadings = new Map();

const detectionThreshold = 0.15; // metres
const maximumRange = 4;          // metres
const expectedReadings = 13;     // 0° to 180°, every 15°


/* ==================================================
   3. STATUS DISPLAY
================================================== */

function setStatus(state, message = "") {

    if (state === "connected") {

        connectionStatus.innerHTML =
            '<span class="status-dot"></span> ESP32 Connected';

        sensorStatus.textContent = "ONLINE";
        sensorStatus.className = "online";

        liveLabel.textContent = "● LIVE HARDWARE";
        dataSource.textContent = "ESP32 Live Serial Data";

    } else if (state === "waiting") {

        connectionStatus.innerHTML =
            '<span class="status-dot"></span> ESP32 Connected';

        sensorStatus.textContent = "WAITING";
        sensorStatus.className = "";

        liveLabel.textContent = "● WAITING FOR DATA";
        dataSource.textContent = "Waiting for sensor";

    } else {

        connectionStatus.innerHTML =
            '<span class="status-dot"></span> ESP32 Disconnected';

        sensorStatus.textContent = "OFFLINE";
        sensorStatus.className = "";

        liveLabel.textContent = "● HARDWARE OFFLINE";
        dataSource.textContent = "ESP32 Disconnected";
    }

    if (message) {
        scanMessage.textContent = message;
    }
}


/* ==================================================
   4. CONNECT ESP32
================================================== */

connectButton.addEventListener("click", async () => {

    // Check browser support

    if (!("serial" in navigator)) {

        scanMessage.textContent =
            "Web Serial is not supported. Please use Chrome or Edge.";

        return;
    }

    // Disconnect if already connected

    if (serialPort) {

        await disconnectESP32();
        return;
    }

    try {

        scanMessage.textContent =
            "Please select your ESP32 COM port.";

        // Open browser serial port selector

        const port = await navigator.serial.requestPort();

        scanMessage.textContent =
            "Connecting to ESP32...";

        // Open serial communication

        await port.open({
            baudRate: 115200
        });

        serialPort = port;

        connectButton.textContent = "Disconnect ESP32";

        setStatus(
            "waiting",
            "ESP32 connected. Waiting for ultrasonic readings..."
        );

        console.log("ESP32 serial connection established.");

        // Start receiving hardware data

        readTask = readSerialData(port);

    } catch (error) {

        console.error("ESP32 connection error:", error);

        serialPort = null;

        connectButton.textContent = "Connect ESP32";

        setStatus(
            "offline",
            "Connection failed: " + error.message
        );
    }

});


/* ==================================================
   5. READ SERIAL DATA
================================================== */

async function readSerialData(port) {

    let buffer = "";

    const decoder = new TextDecoder();

    try {

        if (!port.readable) {
            throw new Error("ESP32 serial stream is unavailable.");
        }

        serialReader = port.readable.getReader();

        console.log("ESP32 serial reader started.");

        while (true) {

            const { value, done } = await serialReader.read();

            if (done) {
                break;
            }

            if (!value) {
                continue;
            }

            // Combine incoming data chunks

            buffer += decoder.decode(value, {
                stream: true
            });

            // Split complete lines.
            // Supports both \n and \r\n line endings.

            const lines = buffer.split(/[\r\n]+/);

            // Preserve incomplete data for the next chunk

            buffer = lines.pop() || "";

            for (const line of lines) {

                const cleanLine = line.trim();

                if (cleanLine.length > 0) {

                    console.log("ESP32 RAW:", cleanLine);

                    processSerialLine(cleanLine);
                }
            }
        }

    } catch (error) {

        console.error("Serial reading error:", error);

        scanMessage.textContent =
            "Serial reading error: " + error.message;

    } finally {

        if (serialReader) {

            try {
                serialReader.releaseLock();
            } catch (error) {
                console.warn("Reader release:", error);
            }

            serialReader = null;
        }

        if (serialPort === port) {

            serialPort = null;

            connectButton.textContent = "Connect ESP32";

            setStatus(
                "offline",
                "ESP32 serial connection closed."
            );

            try {
                if (port.readable) {
                    await port.close();
                }
            } catch (error) {
                console.warn("Port close:", error);
            }
        }
    }
}


/* ==================================================
   6. DISCONNECT ESP32
================================================== */

async function disconnectESP32() {

    const port = serialPort;

    if (!port) {
        return;
    }

    // Prevent the reader from treating this as an unexpected disconnect

    serialPort = null;

    try {

        if (serialReader) {
            await serialReader.cancel();
        }

        if (readTask) {
            await readTask;
            readTask = null;
        }

        if (port.readable) {
            await port.close();
        }

        console.log("ESP32 disconnected.");

    } catch (error) {

        console.error("Disconnect error:", error);

    }

    connectButton.textContent = "Connect ESP32";

    setStatus(
        "offline",
        "ESP32 disconnected successfully."
    );
}


/* ==================================================
   7. PROCESS SENSOR DATA
================================================== */

function processSerialLine(line) {

    if (!line) {
        return;
    }

    // Ignore CSV headers and invalid messages

    if (/angle|distance|no echo/i.test(line)) {
        return;
    }

    // Expected format:
    // angle,distance
    // Example: 135,16.14

    const match = line.match(
        /^\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*$/
    );

    if (!match) {

        console.warn("Unrecognised ESP32 data:", line);
        return;
    }

    const angle = Number(match[1]);
    const distanceCm = Number(match[2]);

    // Validate readings

    if (
        !Number.isFinite(angle) ||
        !Number.isFinite(distanceCm) ||
        !Number.isInteger(angle) ||
        angle < 0 ||
        angle > 180 ||
        distanceCm <= 0 ||
        distanceCm > 400
    ) {

        console.warn("Invalid sensor reading:", line);
        return;
    }

    // A valid reading confirms sensor activity

    setStatus("connected");

    // Convert centimetres into metres

    const distanceMetres = Number(
        (distanceCm / 100).toFixed(2)
    );

    // Detect a completed sweep and the start of a new one

    if (
        angle === 0 &&
        liveReadings.has(180) &&
        liveReadings.size >= expectedReadings - 1
    ) {

        completedScan = Array.from(liveReadings.values())
            .sort((a, b) => a.angle - b.angle);

        liveReadings.clear();

        compared = false;

        console.log("Complete scan saved:", completedScan);
    }

    // Store current measurement by angle

    liveReadings.set(angle, {

        angle: angle,
        distance: distanceMetres

    });

    // Update current scan

    currentScan = Array.from(liveReadings.values())
        .sort((a, b) => a.angle - b.angle);

    // Update radar and measurement table

    drawRadar();
    updateTable();

    scanMessage.textContent =
        "LIVE READING: " +
        angle + "° | " +
        distanceMetres.toFixed(2) + " m | " +
        currentScan.length + " positions collected.";
}


/* ==================================================
   8. DRAW RADAR
================================================== */

function drawRadar() {

    const width = canvas.width;
    const height = canvas.height;

    const centerX = width / 2;
    const centerY = height - 30;

    const maxRadius = height - 65;

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#0d1729";

    ctx.fillRect(0, 0, width, height);


    // DISTANCE RINGS

    ctx.strokeStyle = "#294663";
    ctx.lineWidth = 1;

    for (let i = 1; i <= 4; i++) {

        const radius = maxRadius * i / 4;

        ctx.beginPath();

        ctx.arc(
            centerX,
            centerY,
            radius,
            Math.PI,
            0
        );

        ctx.stroke();

        ctx.fillStyle = "#8299b5";
        ctx.font = "11px Arial";
        ctx.textAlign = "left";

        ctx.fillText(
            i + "m",
            centerX + radius - 5,
            centerY - 7
        );
    }


    // ANGLE LINES

    for (let angle = 0; angle <= 180; angle += 30) {

        const radians =
            Math.PI - angle * Math.PI / 180;

        const x =
            centerX + maxRadius * Math.cos(radians);

        const y =
            centerY - maxRadius * Math.sin(radians);

        ctx.beginPath();

        ctx.moveTo(centerX, centerY);
        ctx.lineTo(x, y);

        ctx.stroke();

        const labelRadius = maxRadius + 20;

        ctx.fillStyle = "#a8b9cf";
        ctx.font = "12px Arial";
        ctx.textAlign = "center";

        ctx.fillText(
            angle + "°",
            centerX + labelRadius * Math.cos(radians),
            centerY - labelRadius * Math.sin(radians)
        );
    }


    // CURRENT SCAN POINTS

    currentScan.forEach(reading => {

        const radians =
            Math.PI - reading.angle * Math.PI / 180;

        const radius =
            (Math.min(reading.distance, maximumRange) /
            maximumRange) * maxRadius;

        const x =
            centerX + radius * Math.cos(radians);

        const y =
            centerY - radius * Math.sin(radians);

        let isChanged = false;

        if (compared) {

            const reference = referenceScan.find(
                item => item.angle === reading.angle
            );

            if (reference) {

                isChanged =
                    Math.abs(
                        reading.distance - reference.distance
                    ) > detectionThreshold;
            }
        }

        // Blue = normal
        // Orange = detected change

        ctx.fillStyle =
            isChanged ? "#ffb84d" : "#35b8f2";

        ctx.beginPath();

        ctx.arc(
            x,
            y,
            6,
            0,
            Math.PI * 2
        );

        ctx.fill();

        ctx.beginPath();

        ctx.arc(
            x,
            y,
            10,
            0,
            Math.PI * 2
        );

        ctx.strokeStyle = isChanged
            ? "rgba(255,184,77,0.25)"
            : "rgba(53,184,242,0.2)";

        ctx.stroke();
    });


    // SENSOR POSITION

    ctx.fillStyle = "#ffffff";

    ctx.beginPath();

    ctx.arc(
        centerX,
        centerY,
        5,
        0,
        Math.PI * 2
    );

    ctx.fill();
}


/* ==================================================
   9. UPDATE MEASUREMENT TABLE
================================================== */

function updateTable() {

    if (currentScan.length === 0) {
        return;
    }

    readingsTable.innerHTML = "";

    currentScan.forEach(reading => {

        const reference = referenceScan.find(
            item => item.angle === reading.angle
        );

        const referenceDistance = reference
            ? reference.distance
            : null;

        const deviation = reference
            ? Math.abs(
                reading.distance - referenceDistance
            )
            : null;

        const changed =
            deviation !== null &&
            deviation > detectionThreshold;

        const row = document.createElement("tr");

        row.innerHTML = `

            <td>${reading.angle}°</td>

            <td>
                ${referenceDistance !== null
                    ? referenceDistance.toFixed(2)
                    : "--"}
            </td>

            <td>
                ${reading.distance.toFixed(2)}
            </td>

            <td>
                ${deviation !== null
                    ? deviation.toFixed(2)
                    : "--"}
            </td>

            <td>
                ${reference
                    ? (changed ? "CHANGE" : "NORMAL")
                    : "PENDING"}
            </td>

        `;

        if (changed) {

            row.lastElementChild.style.color = "#ffb84d";

        } else if (reference) {

            row.lastElementChild.style.color = "#4adea1";
        }

        readingsTable.appendChild(row);
    });
}


/* ==================================================
   10. SAVE REFERENCE SCAN
================================================== */

saveButton.addEventListener("click", () => {

    // Use the current scan if complete.
    // Otherwise use the most recently completed scan.

    const scanToSave =
        currentScan.length >= expectedReadings
            ? currentScan
            : completedScan;

    if (scanToSave.length < expectedReadings) {

        scanMessage.textContent =
            "Please wait until a complete 180° sweep is collected.";

        return;
    }

    // Save a copy of the reference readings

    referenceScan = scanToSave.map(
        item => ({ ...item })
    );

    referenceStatus.textContent = "Saved";

    compared = false;

    changeCount.textContent = "0";

    drawRadar();
    updateTable();

    scanMessage.textContent =
        "Reference environment saved successfully.";

    console.log("Reference scan saved:", referenceScan);
});


/* ==================================================
   11. COMPARE SCANS
================================================== */

compareButton.addEventListener("click", () => {

    if (referenceScan.length === 0) {

        scanMessage.textContent =
            "Please save a reference scan first.";

        return;
    }

    const scanToCompare =
        currentScan.length >= expectedReadings
            ? currentScan
            : completedScan;

    if (scanToCompare.length < expectedReadings) {

        scanMessage.textContent =
            "Please wait for a complete sweep before comparing.";

        return;
    }

    // Display the scan being compared

    currentScan = scanToCompare.map(
        item => ({ ...item })
    );

    compared = true;

    let changes = 0;

    scanToCompare.forEach(reading => {

        const reference = referenceScan.find(
            item => item.angle === reading.angle
        );

        if (
            reference &&
            Math.abs(
                reading.distance - reference.distance
            ) > detectionThreshold
        ) {

            changes++;
        }
    });

    changeCount.textContent = changes;

    drawRadar();
    updateTable();

    scanMessage.textContent =
        changes + " spatial changes detected.";

    console.log("Scan comparison completed. Changes:", changes);
});


/* ==================================================
   12. BROWSER SERIAL DISCONNECT EVENT
================================================== */

if ("serial" in navigator) {

    navigator.serial.addEventListener("disconnect", event => {

        if (serialPort === event.target) {

            serialPort = null;

            connectButton.textContent = "Connect ESP32";

            setStatus(
                "offline",
                "ESP32 USB connection was disconnected."
            );
        }
    });
}


/* ==================================================
   13. INITIAL DISPLAY
================================================== */

drawRadar();

setStatus(
    "offline",
    "Connect your ESP32 to begin receiving live sensor readings."
);

console.log("ISDM Dashboard JavaScript loaded successfully.");
