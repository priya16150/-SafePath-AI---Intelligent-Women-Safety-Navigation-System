// Global variables
let map, userMarker, currentLocation, heatLayer, routeLayer;
let watchId;
const safePathModal = new bootstrap.Modal(document.getElementById('fakeCallModal'));

// Initialize map
function initMap() {
    map = L.map('map').setView([12.9716, 77.5946], 13);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
    }).addTo(map);
    
    // Get user location
    if (navigator.geolocation) {
        watchId = navigator.geolocation.watchPosition(updateLocation, error, {
            enableHighAccuracy: true,
            maximumAge: 5000
        });
    }
}

function updateLocation(position) {
    const { latitude, longitude } = position.coords;
    currentLocation = { lat: latitude, lng: longitude };
    
    if (!userMarker) {
        userMarker = L.marker([latitude, longitude], { icon: L.divIcon({ className: 'custom-div-icon', html: '📍' }) }).addTo(map);
        map.setView([latitude, longitude], 15);
    } else {
        userMarker.setLatLng([latitude, longitude]);
    }
    
    // Update safety score every time location changes
    refreshSafetyScore(latitude, longitude);
}

function error(err) {
    console.warn(`Geolocation error: ${err.message}`);
}

async function refreshSafetyScore(lat, lng) {
    try {
        const res = await fetch('/api/safety_score', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat, lng })
        });
        const data = await res.json();
        document.getElementById('safetyScore').innerText = data.safety_score;
        document.getElementById('crowdDensity').innerHTML = data.crowd_density;
        document.getElementById('lightingScore').innerHTML = data.lighting_score;
        document.getElementById('timeOfDay').innerHTML = data.time_of_day;
        const progressBar = document.getElementById('scoreProgress');
        progressBar.style.width = data.safety_score + '%';
        progressBar.className = `progress-bar ${data.safety_score < 40 ? 'bg-danger' : data.safety_score < 70 ? 'bg-warning' : 'bg-success'}`;
    } catch (err) {
        console.error("Safety score error:", err);
    }
}

async function triggerSOS(reason = "User triggered") {
    if (!currentLocation) {
        alert("Location not available");
        return;
    }
    try {
        await fetch('/api/sos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat: currentLocation.lat, lng: currentLocation.lng, reason })
        });
        alert("🚨 SOS Alert sent to your emergency contacts!");
    } catch (err) {
        console.error("SOS failed:", err);
        alert("Could not send SOS. Check network.");
    }
}

async function showHeatmap() {
    if (heatLayer) map.removeLayer(heatLayer);
    const res = await fetch('/api/heatmap_data');
    const data = await res.json();
    const points = data.features.map(f => [f.geometry.coordinates[1], f.geometry.coordinates[0], f.properties.intensity]);
    heatLayer = L.heatLayer(points, { radius: 30, blur: 15, maxZoom: 17 }).addTo(map);
}

async function startSafeNavigation() {
    if (!currentLocation) return;
    // Simulate route to a fixed point (nearby)
    const end = { lat: currentLocation.lat + 0.01, lng: currentLocation.lng + 0.01 };
    const res = await fetch('/api/route_safety', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start: currentLocation, end })
    });
    const routeData = await res.json();
    if (routeLayer) map.removeLayer(routeLayer);
    const latlngs = routeData.segments.map(s => [s.lat, s.lng]);
    routeLayer = L.polyline(latlngs, { color: routeData.overall_safety > 70 ? 'green' : routeData.overall_safety > 40 ? 'orange' : 'red', weight: 5 }).addTo(map);
    map.fitBounds(routeLayer.getBounds());
    alert(`Route safety: ${routeData.overall_safety}%`);
}

function shareLiveLocation() {
    if (!currentLocation) return;
    const url = `https://maps.google.com/?q=${currentLocation.lat},${currentLocation.lng}`;
    navigator.clipboard.writeText(url);
    alert("Live location link copied to clipboard! Share with your safety companion.");
}

// Fake call
document.getElementById('fakeCallBtn').onclick = () => safePathModal.show();

// SOS button
document.getElementById('sosBtn').onclick = () => triggerSOS("Manual SOS button");

// Refresh button
document.getElementById('refreshScoreBtn').onclick = () => {
    if (currentLocation) refreshSafetyScore(currentLocation.lat, currentLocation.lng);
};

// Heatmap button
document.getElementById('showHeatmapBtn').onclick = showHeatmap;

// Start navigation
document.getElementById('startNavBtn').onclick = startSafeNavigation;

// Share location
document.getElementById('shareLocationBtn').onclick = shareLiveLocation;

// Voice trigger (Web Speech API)
if ('webkitSpeechRecognition' in window) {
    const recognition = new webkitSpeechRecognition();
    recognition.continuous = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
        const word = event.results[0][0].transcript.toLowerCase();
        if (word.includes("help me") || word.includes("help")) {
            triggerSOS("Voice trigger: 'Help me' detected");
        }
    };
    recognition.onerror = (e) => console.log("Voice error", e);
    // Start listening continuously
    setInterval(() => {
        try { recognition.start(); } catch(e) {}
    }, 10000);
} else {
    console.warn("Speech recognition not supported");
}

// Shake detection (DeviceMotion)
let lastShake = 0;
window.addEventListener('devicemotion', (e) => {
    const acc = e.acceleration;
    if (!acc) return;
    const magnitude = Math.abs(acc.x) + Math.abs(acc.y) + Math.abs(acc.z);
    const now = Date.now();
    if (magnitude > 25 && now - lastShake > 2000) {
        lastShake = now;
        triggerSOS("Shake detection triggered");
    }
});

initMap();