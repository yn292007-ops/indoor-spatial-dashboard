
// =============================================
// INDOOR SPATIAL DETECTION AND MONITORING
// SIMULATED RADAR SYSTEM
// =============================================


// GET HTML ELEMENTS

const canvas = document.getElementById("radarCanvas");
const ctx = canvas.getContext("2d");

const startButton = document.getElementById("startScan");
const saveButton = document.getElementById("saveReference");
const compareButton = document.getElementById("compareScan");

const referenceStatus = document.getElementById("referenceStatus");
const changeCount = document.getElementById("changeCount");
const readingsTable = document.getElementById("readingsTable");
const scanMessage = document.getElementById("scanMessage");


// SCAN VARIABLES

const angles = [];

for (let angle = 0; angle <= 180; angle += 15) {
    angles.push(angle);
}

const baseDistances = [
    2.4, 2.2, 2.1, 1.9, 1.8,
    2.0, 2.3, 2.5, 2.6, 2.4,
    2.2, 2.1, 2.3
];

let currentScan = [];
let referenceScan = [];
let compared = false;

const detectionThreshold = 0.15;


// =============================================
// GENERATE SIMULATED SENSOR DATA
// =============================================

function generateScan() {

    return angles.map((angle, index) => {

        let distance = baseDistances[index];

        // Small simulated measurement variation
        distance += (Math.random() - 0.5) * 0.04;

        // Simulate environmental changes after
        // a reference scan has been saved

        if (referenceScan.length > 0) {

            if (index === 4) {
                distance += 0.45;
            }

            if (index === 7) {
                distance -= 0.40;
            }

            if (index === 10) {
                distance += 0.35;
            }
        }

        distance = Math.max(0.2, Math.min(4, distance));

        return {
            angle: angle,
            distance: Number(distance.toFixed(2))
        };

    });
}


// =============================================
// DRAW RADAR BACKGROUND
// =============================================

function drawRadar() {

    const width = canvas.width;
    const height = canvas.height;

    const centerX = width / 2;
    const centerY = height - 30;
    const maxRadius = height - 65;

    ctx.clearRect(0, 0, width, height);

    // Radar background
    ctx.fillStyle = "#0d1729";
    ctx.fillRect(0, 0, width, height);


    // DRAW DISTANCE RINGS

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


    // DRAW ANGLE LINES

    for (let angle = 0; angle <= 180; angle += 30) {

        const radians = Math.PI - angle * Math.PI / 180;

        const x = centerX + maxRadius * Math.cos(radians);
        const y = centerY - maxRadius * Math.sin(radians);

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


    // DRAW CURRENT SCAN POINTS

    currentScan.forEach(reading => {

        const radians = Math.PI - reading.angle * Math.PI / 180;

        const radius = (reading.distance / 4) * maxRadius;

        const x = centerX + radius * Math.cos(radians);
        const y = centerY - radius * Math.sin(radians);

        let isChanged = false;

        if (compared) {

            const reference = referenceScan.find(
                item => item.angle === reading.angle
            );

            if (reference) {

                isChanged =
                    Math.abs(reading.distance - reference.distance)
                    > detectionThreshold;
            }
        }

        // Orange = changed reading
        // Blue = normal reading

        ctx.fillStyle = isChanged ? "#ffb84d" : "#35b8f2";

        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();

        // Small glow around measurement points

        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.strokeStyle = isChanged
            ? "rgba(255,184,77,0.25)"
            : "rgba(53,184,242,0.2)";

        ctx.stroke();
    });


    // SENSOR POSITION

    ctx.fillStyle = "#ffffff";

    ctx.beginPath();
    ctx.arc(centerX, centerY, 5, 0, Math.PI * 2);
    ctx.fill();

}


// =============================================
// UPDATE DISTANCE TABLE
// =============================================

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
            ? Math.abs(reading.distance - referenceDistance)
            : null;

        const changed = deviation !== null &&
            deviation > detectionThreshold;

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${reading.angle}°</td>

            <td>
                ${referenceDistance !== null
                    ? referenceDistance.toFixed(2)
                    : "--"}
            </td>

            <td>${reading.distance.toFixed(2)}</td>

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


// =============================================
// START SCAN BUTTON
// =============================================

startButton.addEventListener("click", () => {

    currentScan = generateScan();

    compared = false;

    drawRadar();
    updateTable();

    changeCount.textContent = "0";

    startButton.textContent = "Scan Again";

    scanMessage.textContent =
        "Scan completed successfully. " +
        currentScan.length +
        " angle measurements collected.";

});


// =============================================
// SAVE REFERENCE SCAN BUTTON
// =============================================

saveButton.addEventListener("click", () => {

    if (currentScan.length === 0) {

        scanMessage.textContent =
            "Please perform a scan before saving a reference.";

        return;
    }

    referenceScan = currentScan.map(item => ({ ...item }));

    referenceStatus.textContent = "Saved";

    compared = false;

    changeCount.textContent = "0";

    drawRadar();
    updateTable();

    scanMessage.textContent =
        "Reference environment saved successfully.";

});


// =============================================
// COMPARE SCANS BUTTON
// =============================================

compareButton.addEventListener("click", () => {

    if (referenceScan.length === 0) {

        scanMessage.textContent =
            "Please save a reference scan first.";

        return;
    }

    if (currentScan.length === 0) {

        scanMessage.textContent =
            "Please perform a new scan first.";

        return;
    }

    compared = true;

    let changes = 0;

    currentScan.forEach(reading => {

        const reference = referenceScan.find(
            item => item.angle === reading.angle
        );

        if (
            reference &&
            Math.abs(reading.distance - reference.distance)
            > detectionThreshold
        ) {
            changes++;
        }

    });

    changeCount.textContent = changes;

    drawRadar();
    updateTable();

    scanMessage.textContent =
        changes +
        " spatial changes detected. " +
        "Orange points indicate deviations.";

});


// =============================================
// INITIAL DISPLAY
// =============================================

drawRadar();
