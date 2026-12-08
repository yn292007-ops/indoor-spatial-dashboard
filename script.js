
/* =====================================================
   ISDM - INDOOR SPATIAL DETECTION AND MONITORING
   ESP32 + HC-SR04 + SG90
===================================================== */


/* =====================================================
   1. ELEMENT REFERENCES
===================================================== */

const connectButton = document.getElementById("connectESP32");
const liveConnectButton = document.getElementById("liveConnectButton");

const connectionStatus = document.getElementById("connectionStatus");
const sensorStatus = document.getElementById("sensorStatus");
const liveLabel = document.getElementById("liveLabel");
const dataSource = document.getElementById("dataSource");

const scanMessage = document.getElementById("scanMessage");

const readingsTable = document.getElementById("readingsTable");
const liveReadingsTable = document.getElementById("liveReadingsTable");

const saveReferenceButton = document.getElementById("saveReference");
const compareButton = document.getElementById("compareScan");

const referenceStatus = document.getElementById("referenceStatus");
const changeCountElement = document.getElementById("changeCount");

const radarCanvas = document.getElementById("radarCanvas");
const ctx = radarCanvas.getContext("2d");

const historyTableBody = document.getElementById("historyTableBody");
const historyDetailsTable = document.getElementById("historyDetailsTable");

const clearHistoryButton = document.getElementById("clearHistory");

const detectionThresholdInput = document.getElementById("detectionThreshold");
const maximumRangeInput = document.getElementById("maximumRange");
const soundAlertsInput = document.getElementById("soundAlerts");

const saveSettingsButton = document.getElementById("saveSettings");
const resetSettingsButton = document.getElementById("resetSettings");

const settingsMessage = document.getElementById("settingsMessage");


/* =====================================================
   2. APPLICATION VARIABLES
===================================================== */

let serialPort = null;
let reader = null;
let keepReading = false;

let liveReadings = new Map();
let referenceReadings = new Map();

let detectedChanges = new Set();

let previousAngle = null;
let currentSweepId = 0;

let isReferenceSaved = false;
let isConnected = false;

let detectionThreshold = 0.15;
let maximumRange = 4;
let soundAlerts = false;

let history = loadHistory();

const EXPECTED_ANGLES = Array.from(
    { length: 13 },
    (_, index) => index * 15
);


/* =====================================================
   3. LOCAL STORAGE
===================================================== */

function loadHistory() {

    try {
        return JSON.parse(
            localStorage.getItem("isdm_scan_history")
        ) || [];
    } catch (error) {
        console.error("History loading error:", error);
        return [];
    }

}


function saveHistoryToStorage() {

    try {

        localStorage.setItem(
            "isdm_scan_history",
            JSON.stringify(history)
        );

        updateHistoryCount();

    } catch (error) {

        console.error("History storage error:", error);

        scanMessage.textContent =
            "Unable to save history. Browser storage may be full.";

    }

}


function updateHistoryCount() {

    document.getElementById("totalScans").textContent =
        history.length;

    if (history.length > 0) {

        const lastScan = history[history.length - 1];

        document.getElementById("lastScanTime").textContent =
            lastScan.time;

    }

}


/* =====================================================
   4. NAVIGATION
===================================================== */

const navigationButtons =
    document.querySelectorAll(".nav-link");

const pages =
    document.querySelectorAll(".page");


navigationButtons.forEach(button => {

    button.addEventListener("click", () => {

        const targetPage = button.dataset.page;

        navigationButtons.forEach(nav => {
            nav.classList.remove("active");
        });

        pages.forEach(page => {
            page.classList.remove("active");
        });

        button.classList.add("active");

        document.getElementById(targetPage)
            .classList.add("active");

        if (targetPage === "scanHistory") {
            renderHistory();
        }

        if (targetPage === "liveMonitoring") {
            renderLiveTable();
        }

        if (targetPage === "dashboard") {
            drawRadar();
        }

    });

});


/* =====================================================
   5. ESP32 CONNECTION
===================================================== */

async function connectESP32() {

    if (!("serial" in navigator)) {

        alert(
            "Web Serial API is not supported. Please use Chrome or Edge."
        );

        return;

    }

    try {

        // User selects the ESP32 serial port.
        serialPort = await navigator.serial.requestPort();

        // Baud rate must match ESP32 firmware.
        await serialPort.open({
            baudRate: 115200
        });

        isConnected = true;

        keepReading = true;

        updateConnectionUI();

        scanMessage.textContent =
            "ESP32 connected. Waiting for live sensor readings...";

        // Start receiving serial data.
        readSerialData();

    } catch (error) {

        console.error("ESP32 connection error:", error);

        scanMessage.textContent =
            "Connection failed: " + error.message;

    }

}


async function readSerialData() {

    const decoder = new TextDecoder();

    let receivedText = "";

    try {

        while (
            serialPort &&
            serialPort.readable &&
            keepReading
        ) {

            reader = serialPort.readable.getReader();

            try {

                while (keepReading) {

                    const { value, done } = await reader.read();

                    if (done) {
                        break;
                    }

                    if (value) {

                        receivedText += decoder.decode(
                            value,
                            { stream: true }
                        );

                        const lines = receivedText.split(/\r?\n/);

                        receivedText = lines.pop();

                        lines.forEach(line => {

                            processSerialLine(line.trim());

                        });

                    }

                }

            } finally {

                reader.releaseLock();
                reader = null;

            }

        }

    } catch (error) {

        if (keepReading) {

            console.error("Serial reading error:", error);

            scanMessage.textContent =
                "Serial reading stopped: " + error.message;

        }

    }

}


async function disconnectESP32() {

    keepReading = false;

    try {

        if (reader) {
            await reader.cancel();
        }

    } catch (error) {

        console.log("Reader already stopped.");

    }

    try {

        if (serialPort) {

            if (serialPort.readable) {
                await serialPort.close();
            }

        }

    } catch (error) {

        console.error("Port closing error:", error);

    }

    serialPort = null;
    reader = null;

    isConnected = false;

    updateConnectionUI();

    scanMessage.textContent =
        "ESP32 disconnected.";

}


function updateConnectionUI() {

    if (isConnected) {

        connectionStatus.textContent =
            "● ESP32 Connected";

        sensorStatus.textContent = "ONLINE";

        liveLabel.textContent =
            "● LIVE HARDWARE";

        dataSource.textContent =
            "ESP32 Live Serial Data";

        connectButton.textContent =
            "Disconnect ESP32";

        liveConnectButton.textContent =
            "Disconnect ESP32";

        document.getElementById("liveConnectionInfo")
            .textContent = "ESP32 is connected and receiving data.";

    } else {

        connectionStatus.textContent =
            "● ESP32 Disconnected";

        sensorStatus.textContent = "OFFLINE";

        liveLabel.textContent =
            "● HARDWARE OFFLINE";

        dataSource.textContent =
            "ESP32 Disconnected";

        connectButton.textContent =
            "Connect ESP32";

        liveConnectButton.textContent =
            "Connect ESP32";

        document.getElementById("liveConnectionInfo")
            .textContent = "ESP32 is currently disconnected.";

    }

}


connectButton.addEventListener("click", () => {

    if (isConnected) {
        disconnectESP32();
    } else {
        connectESP32();
    }

});


liveConnectButton.addEventListener("click", () => {

    if (isConnected) {
        disconnectESP32();
    } else {
        connectESP32();
    }

});


/* Detect physical USB disconnection */

if ("serial" in navigator) {

    navigator.serial.addEventListener(
        "disconnect",
        event => {

            if (
                serialPort &&
                event.target === serialPort
            ) {

                keepReading = false;

                serialPort = null;
                reader = null;

                isConnected = false;

                updateConnectionUI();

                scanMessage.textContent =
                    "ESP32 USB connection was disconnected.";

            }

        }
    );

}


/* =====================================================
   6. PROCESS ESP32 SERIAL DATA
===================================================== */

/*
Expected ESP32 format:

Angle,Distance
0,46.20
15,45.10
30,40.50

Distance received in centimetres.
Dashboard displays metres.
*/

function processSerialLine(line) {

    if (!line) return;

    // Ignore CSV header.
    if (
        line.toLowerCase().includes("angle") ||
        line.toLowerCase().includes("distance")
    ) {
        return;
    }

    // Ignore invalid readings.
    if (line.toLowerCase().includes("no echo")) {
        return;
    }

    const values = line.split(",");

    if (values.length < 2) return;

    const angle = Number(values[0].trim());

    const distanceCM = Number(values[1].trim());

    if (
        !Number.isFinite(angle) ||
        !Number.isFinite(distanceCM)
    ) {
        return;
    }

    if (
        angle < 0 ||
        angle > 180 ||
        angle % 15 !== 0 ||
        distanceCM <= 0
    ) {
        return;
    }

    // Convert centimetres into metres.
    const distanceM = distanceCM / 100;

    // Detect the beginning of a new sweep.
    if (
        angle === 0 &&
        previousAngle !== null &&
        previousAngle > 0 &&
        liveReadings.size >= 3
    ) {

        finishCurrentSweep();

        liveReadings.clear();

        detectedChanges.clear();

    }

    previousAngle = angle;

    liveReadings.set(angle, distanceM);

    updateDashboard();

    updateLiveTable();

    drawRadar();

    updateScanMessage(angle, distanceM);

}


function updateScanMessage(angle, distance) {

    scanMessage.textContent =
        "LIVE READING: " +
        angle + "° | " +
        distance.toFixed(2) + " m | " +
        liveReadings.size +
        " positions collected.";

}


/* =====================================================
   7. COMPLETED SCAN HISTORY
===================================================== */

function isCompleteScan(scanMap) {

    return EXPECTED_ANGLES.every(
        angle => scanMap.has(angle)
    );

}


function finishCurrentSweep() {

    if (liveReadings.size < 3) return;

    const scanData = Array.from(
        liveReadings.entries()
    ).map(([angle, distance]) => {

        return {
            angle,
            distance
        };

    });

    const record = {

        id: ++currentSweepId,

        time: new Date().toLocaleString(),

        readings: scanData,

        changes: detectedChanges.size

    };

    history.push(record);

    // Keep the most recent 100 records.
    if (history.length > 100) {
        history.shift();
    }

    saveHistoryToStorage();

    console.log("Scan saved:", record);

}


/* =====================================================
   8. DASHBOARD TABLE
===================================================== */

function updateDashboard() {

    if (liveReadings.size === 0) return;

    const angles = [...liveReadings.keys()].sort(
        (a, b) => a - b
    );

    let html = "";

    detectedChanges.clear();

    let changeCount = 0;

    angles.forEach(angle => {

        const current = liveReadings.get(angle);

        const reference = referenceReadings.get(angle);

        let referenceText = "--";

        let deviationText = "--";

        let status = "WAITING";

        let statusClass = "";

        if (reference !== undefined) {

            const deviation = Math.abs(
                current - reference
            );

            referenceText = reference.toFixed(2);

            deviationText = deviation.toFixed(2);

            if (deviation > detectionThreshold) {

                status = "CHANGE";

                statusClass = "status-change";

                detectedChanges.add(angle);

                changeCount++;

            } else {

                status = "NORMAL";

                statusClass = "status-normal";

            }

        }

        html += `
            <tr>
                <td>${angle}°</td>
                <td>${referenceText}</td>
                <td>${current.toFixed(2)}</td>
                <td>${deviationText}</td>
                <td class="${statusClass}">${status}</td>
            </tr>
        `;

    });

    readingsTable.innerHTML = html;

    changeCountElement.textContent = changeCount;

}


/* =====================================================
   9. LIVE MONITORING TABLE
===================================================== */

function updateLiveTable() {

    renderLiveTable();

}


function renderLiveTable() {

    if (liveReadings.size === 0) {

        liveReadingsTable.innerHTML = `
            <tr>
                <td colspan="3">Waiting for sensor data...</td>
            </tr>
        `;

        return;

    }

    let html = "";

    const angles = [...liveReadings.keys()].sort(
        (a, b) => a - b
    );

    angles.forEach(angle => {

        const distance = liveReadings.get(angle);

        let status = "NORMAL";
        let statusClass = "status-normal";

        if (referenceReadings.has(angle)) {

            const deviation = Math.abs(
                distance - referenceReadings.get(angle)
            );

            if (deviation > detectionThreshold) {

                status = "CHANGE";

                statusClass = "status-change";

            }

        }

        html += `
            <tr>
                <td>${angle}°</td>
                <td>${distance.toFixed(2)}</td>
                <td class="${statusClass}">${status}</td>
            </tr>
        `;

    });

    liveReadingsTable.innerHTML = html;

}


/* =====================================================
   10. SAVE REFERENCE SCAN
===================================================== */

saveReferenceButton.addEventListener("click", () => {

    if (!isCompleteScan(liveReadings)) {

        scanMessage.textContent =
            "Wait until all 13 positions (0° to 180°) are collected before saving the reference.";

        return;

    }

    referenceReadings = new Map(liveReadings);

    isReferenceSaved = true;

    localStorage.setItem(
        "isdm_reference_scan",
        JSON.stringify([...referenceReadings.entries()])
    );

    referenceStatus.textContent = "Saved";

    scanMessage.textContent =
        "Reference scan saved successfully!";

    updateDashboard();

    drawRadar();

});


/* Load previously saved reference scan */

function loadReference() {

    try {

        const saved = JSON.parse(
            localStorage.getItem("isdm_reference_scan")
        );

        if (saved) {

            referenceReadings = new Map(saved);

            isReferenceSaved = true;

            referenceStatus.textContent = "Saved";

        }

    } catch (error) {

        console.error("Reference loading error:", error);

    }

}


/* =====================================================
   11. COMPARE SCANS
===================================================== */

compareButton.addEventListener("click", () => {

    if (!isReferenceSaved) {

        scanMessage.textContent =
            "Save a reference scan before comparing.";

        return;

    }

    if (!isCompleteScan(liveReadings)) {

        scanMessage.textContent =
            "Wait until all 13 positions are collected before comparing.";

        return;

    }

    let changes = 0;

    liveReadings.forEach((current, angle) => {

        const reference = referenceReadings.get(angle);

        if (reference === undefined) return;

        const deviation = Math.abs(
            current - reference
        );

        if (deviation > detectionThreshold) {
            changes++;
        }

    });

    changeCountElement.textContent = changes;

    scanMessage.textContent =
        changes + " spatial changes detected.";

    updateDashboard();

    drawRadar();

    saveComparisonToHistory(changes);

    if (soundAlerts && changes > 0) {
        playAlert();
    }

});


function saveComparisonToHistory(changes) {

    const record = {

        id: ++currentSweepId,

        time: new Date().toLocaleString(),

        readings: Array.from(
            liveReadings.entries()
        ).map(([angle, distance]) => ({
            angle,
            distance
        })),

        changes

    };

    history.push(record);

    if (history.length > 100) {
        history.shift();
    }

    saveHistoryToStorage();

}


/* =====================================================
   12. RADAR VISUALIZATION
===================================================== */

function drawRadar() {

    const width = radarCanvas.width;

    const height = radarCanvas.height;

    ctx.clearRect(0, 0, width, height);

    const centerX = width / 2;

    const centerY = height - 55;

    const radius = Math.min(
        width * 0.43,
        height - 100
    );

    const scale = radius / maximumRange;

    ctx.strokeStyle = "#29415e";

    ctx.lineWidth = 2;

    // Draw semicircular distance rings.
    for (let metre = 1; metre <= maximumRange; metre++) {

        ctx.beginPath();

        ctx.arc(
            centerX,
            centerY,
            metre * scale,
            Math.PI,
            2 * Math.PI
        );

        ctx.stroke();

        ctx.fillStyle = "#91a2bd";

        ctx.font = "13px Arial";

        ctx.fillText(
            metre + "m",
            centerX + metre * scale - 18,
            centerY - 8
        );

    }

    // Draw angle lines.
    for (let angle = 0; angle <= 180; angle += 30) {

        const radians = Math.PI - angle * Math.PI / 180;

        const x = centerX + radius * Math.cos(radians);

        const y = centerY - radius * Math.sin(radians);

        ctx.beginPath();

        ctx.moveTo(centerX, centerY);

        ctx.lineTo(x, y);

        ctx.stroke();

        ctx.fillStyle = "#91a2bd";

        ctx.font = "12px Arial";

        ctx.fillText(
            angle + "°",
            centerX + (radius + 25) * Math.cos(radians) - 12,
            centerY - (radius + 25) * Math.sin(radians)
        );

    }

    // Draw reference readings.
    if (isReferenceSaved) {

        referenceReadings.forEach((distance, angle) => {

            const radians = Math.PI - angle * Math.PI / 180;

            const x = centerX + Math.min(distance, maximumRange) * scale * Math.cos(radians);

            const y = centerY - Math.min(distance, maximumRange) * scale * Math.sin(radians);

            ctx.beginPath();

            ctx.arc(x, y, 5, 0, Math.PI * 2);

            ctx.fillStyle = "#ffb84d";

            ctx.fill();

        });

    }

    // Draw current readings.
    liveReadings.forEach((distance, angle) => {

        const radians = Math.PI - angle * Math.PI / 180;

        const displayedDistance = Math.min(
            distance,
            maximumRange
        );

        const x = centerX + displayedDistance * scale * Math.cos(radians);

        const y = centerY - displayedDistance * scale * Math.sin(radians);

        const reference = referenceReadings.get(angle);

        const hasChanged =
            reference !== undefined &&
            Math.abs(distance - reference) > detectionThreshold;

        ctx.beginPath();

        ctx.arc(x, y, 7, 0, Math.PI * 2);

        ctx.fillStyle = hasChanged
            ? "#ffb84d"
            : "#22b8ed";

        ctx.fill();

    });

    // Draw sensor position.
    ctx.beginPath();

    ctx.arc(centerX, centerY, 6, 0, Math.PI * 2);

    ctx.fillStyle = "#ffffff";

    ctx.fill();

}


/* =====================================================
   13. SCAN HISTORY PAGE
===================================================== */

function renderHistory() {

    updateHistoryCount();

    if (history.length === 0) {

        historyTableBody.innerHTML = `
            <tr>
                <td colspan="5">No saved scan history yet.</td>
            </tr>
        `;

        return;

    }

    let html = "";

    history.slice().reverse().forEach((record, index) => {

        const actualIndex = history.length - 1 - index;

        html += `
            <tr>
                <td>${record.id}</td>
                <td>${record.time}</td>
                <td>${record.readings.length}</td>
                <td>${record.changes}</td>
                <td>
                    <button
                        class="status-button"
                        data-history-index="${actualIndex}">
                        View
                    </button>
                </td>
            </tr>
        `;

    });

    historyTableBody.innerHTML = html;

    historyTableBody
        .querySelectorAll("[data-history-index]")
        .forEach(button => {

            button.addEventListener("click", () => {

                const index = Number(
                    button.dataset.historyIndex
                );

                showHistoryDetails(index);

            });

        });

}


function showHistoryDetails(index) {

    const record = history[index];

    if (!record) return;

    document.getElementById("historyDetailsMessage")
        .textContent =
        "Scan #" + record.id + " | " + record.time;

    let html = "";

    record.readings.forEach(reading => {

        const changed =
            record.changes > 0;

        html += `
            <tr>
                <td>${reading.angle}°</td>
                <td>${Number(reading.distance).toFixed(2)}</td>
                <td class="${changed ? "status-change" : "status-normal"}">
                    SAVED
                </td>
            </tr>
        `;

    });

    historyDetailsTable.innerHTML = html;

}


clearHistoryButton.addEventListener("click", () => {

    const confirmed = confirm(
        "Are you sure you want to delete all saved scan history?"
    );

    if (!confirmed) return;

    history = [];

    saveHistoryToStorage();

    renderHistory();

    historyDetailsTable.innerHTML = `
        <tr>
            <td colspan="3">No scan selected.</td>
        </tr>
    `;

    document.getElementById("historyDetailsMessage")
        .textContent = "History cleared.";

});


/* =====================================================
   14. SETTINGS
===================================================== */

saveSettingsButton.addEventListener("click", () => {

    const threshold = Number(
        detectionThresholdInput.value
    );

    const range = Number(
        maximumRangeInput.value
    );

    if (
        !Number.isFinite(threshold) ||
        threshold < 0.01 ||
        threshold > 2
    ) {

        settingsMessage.textContent =
            "Enter a threshold between 0.01 and 2 metres.";

        return;

    }

    if (![2, 3, 4].includes(range)) {

        settingsMessage.textContent =
            "Select a valid radar range.";

        return;

    }

    detectionThreshold = threshold;

    maximumRange = range;

    soundAlerts = soundAlertsInput.checked;

    const settings = {

        detectionThreshold,

        maximumRange,

        soundAlerts

    };

    localStorage.setItem(
        "isdm_settings",
        JSON.stringify(settings)
    );

    settingsMessage.textContent =
        "Settings saved successfully!";

    document.getElementById("rangeDisplay")
        .textContent = maximumRange;

    updateDashboard();

    drawRadar();

});


resetSettingsButton.addEventListener("click", () => {

    detectionThreshold = 0.15;

    maximumRange = 4;

    soundAlerts = false;

    detectionThresholdInput.value = 0.15;

    maximumRangeInput.value = 4;

    soundAlertsInput.checked = false;

    localStorage.removeItem("isdm_settings");

    document.getElementById("rangeDisplay")
        .textContent = 4;

    settingsMessage.textContent =
        "Default settings restored.";

    updateDashboard();

    drawRadar();

});


function loadSettings() {

    try {

        const saved = JSON.parse(
            localStorage.getItem("isdm_settings")
        );

        if (!saved) return;

        detectionThreshold =
            saved.detectionThreshold ?? 0.15;

        maximumRange =
            saved.maximumRange ?? 4;

        soundAlerts =
            saved.soundAlerts ?? false;

        detectionThresholdInput.value =
            detectionThreshold;

        maximumRangeInput.value =
            maximumRange;

        soundAlertsInput.checked =
            soundAlerts;

        document.getElementById("rangeDisplay")
            .textContent = maximumRange;

    } catch (error) {

        console.error("Settings loading error:", error);

    }

}


/* =====================================================
   15. SOUND ALERT
===================================================== */

function playAlert() {

    try {

        const AudioContext =
            window.AudioContext ||
            window.webkitAudioContext;

        const audioContext = new AudioContext();

        const oscillator =
            audioContext.createOscillator();

        const gain =
            audioContext.createGain();

        oscillator.connect(gain);

        gain.connect(audioContext.destination);

        oscillator.frequency.value = 850;

        gain.gain.value = 0.08;

        oscillator.start();

        oscillator.stop(
            audioContext.currentTime + 0.2
        );

        oscillator.onended = () => {
            audioContext.close();
        };

    } catch (error) {

        console.error("Audio alert error:", error);

    }

}


/* =====================================================
   16. INITIALIZE DASHBOARD
===================================================== */

function initializeDashboard() {

    loadHistory();

    loadReference();

    loadSettings();

    updateHistoryCount();

    updateConnectionUI();

    renderHistory();

    drawRadar();

    console.log(
        "ISDM Dashboard initialized successfully."
    );

}


initializeDashboard();
